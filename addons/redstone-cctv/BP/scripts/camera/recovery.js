import { world, system, GameMode, InputPermissionCategory } from '@minecraft/server';
import { cleanupCameraStep } from './program.js';

export const RECOVERY = 'cctv:recovery';
const movementKey = category => 'movement:' + category;
const settling = new Map();

function readPending(player) {
  const raw = player.getDynamicProperty(RECOVERY);
  if (raw === undefined) return undefined;
  if (raw === 'camera') return {camera:true};
  if (raw === 'lateral') return {camera:true, [movementKey(InputPermissionCategory.LateralMovement)]:true};
  if (raw === 'monitor') return {legacyAttach:true, legacyTarget:true, fov:true, camera:true};
  const saved = JSON.parse(raw);
  if (saved.version === 2 && saved.pending && typeof saved.pending === 'object' && !Array.isArray(saved.pending)) {
    return saved.pending;
  }
  // Older position-based saves used no version (or version 1). Leave future
  // formats intact, even when they still contain similar location fields.
  if (saved.version !== undefined && saved.version !== 1) throw Error('Unknown CCTV recovery version');
  if (!saved.location || !saved.rotation || !saved.dimension || !saved.mode || !Array.isArray(saved.movement)) {
    throw Error('Unknown CCTV recovery record');
  }
  const pending = {position:{location:saved.location, rotation:saved.rotation, dimension:saved.dimension}, camera:true};
  if (saved.mode !== GameMode.Spectator) pending.mode = saved.mode;
  for (const category of saved.movement) pending[movementKey(category)] = true;
  return pending;
}

function writePending(player, pending) {
  player.setDynamicProperty(RECOVERY, JSON.stringify({version:2, pending}));
}

export function beginRecovery(player, pending) {
  if (player.getDynamicProperty(RECOVERY) !== undefined) throw Error('CCTV recovery still pending');
  writePending(player, pending);
}

// Persist the obligation before changing the game state, including changes made
// near the end of a session (e.g. locking jump only for the capture frame).
function requireStep(player, key) {
  const pending = readPending(player);
  if (!pending) throw Error('CCTV recovery missing');
  if (Object.prototype.hasOwnProperty.call(pending, key)) return false;
  pending[key] = true;
  writePending(player, pending);
  return true;
}

export function lockMovement(player, category) {
  if (!player.inputPermissions.isPermissionCategoryEnabled(category)) return;
  requireStep(player, movementKey(category));
  player.inputPermissions.setPermissionCategory(category, false);
}

export function runProgramCommand(player, args, run) {
  const verb = args.split(' ', 1)[0];
  const key = {fov_set:'fov', attach_to_entity:'attach', target_entity:'target', set:'camera'}[verb];
  const added = key && requireStep(player, key);
  const success = run(player, args);
  // A rejected command did not acquire this effect. Keep an older obligation
  // if an earlier command already acquired it.
  const released = args === 'fov_clear' ? 'fov' : {detach_from_entity:'attach', remove_target:'target'}[verb];
  if ((added && !success) || (released && success)) {
    const pending = readPending(player);
    delete pending[released || key];
    writePending(player, pending);
  }
  return success;
}

function returnPosition(player, origin) {
  const {dimension, location, rotation} = origin;
  player.teleport(location, {dimension:world.getDimension(dimension), rotation,
    keepVelocity:false, forceProvidedPositionOnDimensionChange:true});
  const actual = player.location;
  if (player.dimension.id !== dimension || Math.hypot(actual.x-location.x, actual.y-location.y, actual.z-location.z) > 0.05) {
    throw Error('Return teleport not yet confirmed');
  }
}

function rotationMatches(player, rotation) {
  const actual = player.getRotation();
  const yawError = Math.abs(((actual.y - rotation.y + 540) % 360) - 180);
  return Math.abs(actual.x - rotation.x) <= 0.025 && yawError <= 0.025;
}

function scheduleRotationCheck(player, delay, verification) {
  const id = player.id;
  const next = {tick:system.currentTick + delay, verification};
  settling.set(id, next);
  system.runTimeout(() => {
    if (settling.get(id) !== next) return;
    if (player.isValid) recoverCamera(player);
    else settling.delete(id);
  }, delay);
}

function returnRotation(player, orientation) {
  const next = settling.get(player.id);
  if (orientation.crossDimension) {
    if (!next) {
      // The dimension loading screen can send a stale pitch after 20 ticks.
      scheduleRotationCheck(player, 32, false);
      throw Error('Waiting for dimension change');
    }
    if (system.currentTick < next.tick) throw Error('Awaiting client rotation');
  }
  const matched = rotationMatches(player, orientation.rotation);
  if (!matched) {
    const {x:pitch, y:yaw} = orientation.rotation;
    if (!Number.isFinite(pitch) || !Number.isFinite(yaw)) throw Error('Invalid return rotation');
    // The client can discard a small rotation-only Script API update during
    // a dimension change. A teleport command supplies an explicit client ack.
    try {
      if (!(player.runCommand(`tp @s ~ ~ ~ ${yaw} ${pitch}`).successCount > 0)) throw Error('Rotation command rejected');
    } catch {
      player.teleport(player.location, {rotation:orientation.rotation});
    }
  }
  if (orientation.crossDimension && (!matched || !next.verification)) {
    scheduleRotationCheck(player, 10, true);
    throw Error('Awaiting client rotation');
  }
  if (!rotationMatches(player, orientation.rotation)) throw Error('Rotation change pending');
}

function recover(player, cameraOnly) {
  try {
    const pending = readPending(player);
    if (!pending) return true;
    const attempt = (key, action) => {
      if (!Object.prototype.hasOwnProperty.call(pending, key)) return;
      try { action(); }
      catch { return; }
      delete pending[key];
      writePending(player, pending);
    };
    if (!cameraOnly) {
      if (pending.position && !pending.orientation) {
        pending.orientation = {rotation:pending.position.rotation, crossDimension:player.dimension.id !== pending.position.dimension};
        writePending(player, pending);
      }
      attempt('position', () => returnPosition(player, pending.position));
      // Keep the player in spectator until clear of the camera block.
      if (!pending.position) attempt('mode', () => {
        if (player.getGameMode() !== pending.mode) player.setGameMode(pending.mode);
        if (player.getGameMode() !== pending.mode) throw Error('Game mode change pending');
      });
      for (const key of Object.keys(pending).filter(key => key.startsWith('movement:'))) {
        attempt(key, () => {
          const category = Number(key.slice('movement:'.length));
          player.inputPermissions.setPermissionCategory(category, true);
          if (!player.inputPermissions.isPermissionCategoryEnabled(category)) throw Error('Input change pending');
        });
      }
    }
    for (const key of ['attach','legacyAttach','target','legacyTarget','fov','camera']) {
      attempt(key, () => cleanupCameraStep(player, key));
    }
    if (!cameraOnly && !pending.position && !pending.mode && !pending.camera && pending.orientation) {
      attempt('orientation', () => returnRotation(player, pending.orientation));
      if (!pending.orientation) settling.delete(player.id);
    }
    if (Object.keys(pending).length) return false;
    // A reset block may be followed by another camera action in this session.
    if (!cameraOnly) player.setDynamicProperty(RECOVERY, undefined);
    return true;
  } catch (error) {
    console.warn('[CCTV recovery] ' + String(error));
    return false;
  }
}

export function resetProgramCamera(player) { return recover(player, true); }
export function recoverCamera(player) { return recover(player, false); }
