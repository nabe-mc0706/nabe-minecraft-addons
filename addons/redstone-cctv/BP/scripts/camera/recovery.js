import { world, system, InputPermissionCategory } from '@minecraft/server';
import { cleanupCameraStep } from './program.js';
import { CAMERA_STEPS, DISABLED_INPUT, inspectRecoveryRecord, movementKey } from './recovery-record.js';
import { msg } from '../runtime/state.js';

export const RECOVERY = 'cctv:recovery';
export const RECOVERY_COPY = 'cctv:recovery_copy';
export const RECOVERY_BACKUP = 'cctv:recovery_backup';
const RETRY_TICKS = [20, 40, 80, 160, 320];
const DIMENSION_SETTLE_TICKS = 32;
const ORIENTATION_CHECK_TICKS = 10;
const attempts = new Map();
const settling = new Map();
// A spawn or script reload can reset input permissions to their game defaults.
const localSessions = new Set();
export const CAMERA_INPUTS = [InputPermissionCategory.LateralMovement, InputPermissionCategory.Jump, InputPermissionCategory.Sneak];

const unsupportedMessage = 'この視点の復帰記録を元のまま保管しています。新しい版の防犯カメラを有効にして、このワールドに入り直してね。';
const pausedMessage = '元の視点に戻す処理を一時停止しました。カメラかリモコンをもう一度使うか、ワールドに入り直してね。';

export function forgetRecovery(playerId) {
  attempts.delete(playerId);
  settling.delete(playerId);
  localSessions.delete(playerId);
}

export function hasRecovery(player) {
  return player.getDynamicProperty(RECOVERY) !== undefined || player.getDynamicProperty(RECOVERY_COPY) !== undefined;
}

function sameRaw(a, b) {
  return a === b || (a && b && typeof a === 'object' && typeof b === 'object' &&
    a.x === b.x && a.y === b.y && a.z === b.z);
}

function archive(player, raw) {
  for (let index = 0; ; index++) {
    const key = index ? RECOVERY_BACKUP + '_' + index : RECOVERY_BACKUP;
    const stored = player.getDynamicProperty(key);
    if (sameRaw(stored, raw)) return;
    if (stored !== undefined) continue;
    player.setDynamicProperty(key, raw);
    if (!sameRaw(player.getDynamicProperty(key), raw)) throw Error('Recovery backup could not be verified');
    return;
  }
}

function writePending(player, pending) {
  // Older add-ons must keep the entire record until this version can also
  // restore pre-existing restrictions after a Bedrock login.
  const tracksDisabled = Object.keys(pending).some(key => key.startsWith(DISABLED_INPUT));
  const value = JSON.stringify(tracksDisabled ? {version:3,inputPolicy:'preserve-disabled',pending} : {version:2,pending});
  // Finish both writes before changing the player's input, body or camera.
  player.setDynamicProperty(RECOVERY, value);
  player.setDynamicProperty(RECOVERY_COPY, value);
}

export function beginRecovery(player, pending, preserveInput = false) {
  if (hasRecovery(player)) throw Error('CCTV recovery still pending');
  forgetRecovery(player.id);
  if (preserveInput) {
    pending = {...pending};
    for (const category of CAMERA_INPUTS) {
      if (!player.inputPermissions.isPermissionCategoryEnabled(category)) pending[DISABLED_INPUT + category] = true;
    }
  }
  writePending(player, pending);
  localSessions.add(player.id);
}

function readPending(player) {
  const raw = player.getDynamicProperty(RECOVERY);
  if (raw === undefined) throw Error('CCTV recovery missing');
  const record = inspectRecoveryRecord(raw);
  const copy = player.getDynamicProperty(RECOVERY_COPY);
  if (record.kind !== 'known' || (copy !== undefined && copy !== raw && inspectRecoveryRecord(copy).kind !== 'known')) {
    throw Error('CCTV recovery record changed');
  }
  return record.pending;
}

// Record each effect before acquiring it, including jump/sneak at the capture frame.
function requireStep(player, key) {
  const pending = readPending(player);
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
  // An eased clear can still be active when a player uses the remote.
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
  player.teleport(location, {dimension:world.getDimension(dimension), ...(rotation && {rotation}),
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
  system.runTimeout(() => {
    if (settling.get(id) !== next) return;
    if (player.isValid) recoverCamera(player);
    else forgetRecovery(id);
  }, delay);
  settling.set(id, next);
}

function returnRotation(player, orientation) {
  const next = settling.get(player.id);
  if (orientation.crossDimension) {
    if (!next) {
      // The loading screen can send the old pitch after the body has arrived.
      scheduleRotationCheck(player, DIMENSION_SETTLE_TICKS, false);
      return false;
    }
    if (system.currentTick < next.tick) return false;
  }
  const matched = rotationMatches(player, orientation.rotation);
  if (!matched) {
    const {x:pitch, y:yaw} = orientation.rotation;
    try {
      if (!(player.runCommand('tp @s ~ ~ ~ ' + yaw + ' ' + pitch).successCount > 0)) throw Error('Rotation command rejected');
    } catch {
      player.teleport(player.location, {rotation:orientation.rotation});
    }
  }
  if (orientation.crossDimension && !next.verification) {
    scheduleRotationCheck(player, ORIENTATION_CHECK_TICKS, true);
    return false;
  }
  // A client still sending stale angles goes through the bounded retry policy.
  if ((orientation.crossDimension && !matched) || !rotationMatches(player, orientation.rotation)) throw Error('Rotation change pending');
  return true;
}

function recordFailure(player, raw, copy, failure, readFailed) {
  const old = attempts.get(player.id);
  const count = old && sameRaw(old.raw, raw) && sameRaw(old.copy, copy) ? old.count + 1 : 1;
  const delay = RETRY_TICKS[count - 1];
  attempts.set(player.id, {raw, copy, count, readFailed, after:delay ? system.currentTick + delay : Infinity});
  if (count === 1) console.warn('[CCTV recovery] ' + String(failure));
  if (count === RETRY_TICKS.length + 1) msg(player, pausedMessage);
}

export function recoveryHint(player) {
  const state = attempts.get(player.id);
  if (state?.unsupported) return unsupportedMessage;
  if (state?.after === Infinity) return pausedMessage;
  return '元の視点に戻しています。少し待ってね。';
}

function performRecovery(player, pending, cameraOnly) {
  let failure;
  let waitingForRotation = false;
  const attempt = (key, action) => {
    if (!Object.prototype.hasOwnProperty.call(pending, key)) return;
    try {
      if (action() === false) { waitingForRotation = true; return; }
    } catch (error) { failure ??= error; return; }
    delete pending[key];
    writePending(player, pending);
  };
  if (!cameraOnly) {
    if (pending.position?.rotation && !pending.orientation) {
      pending.orientation = {rotation:pending.position.rotation, crossDimension:player.dimension.id !== pending.position.dimension};
      writePending(player, pending);
    }
    attempt('position', () => returnPosition(player, pending.position));
    // Leave spectator only after reaching the saved location outside the camera.
    if (!pending.position) attempt('mode', () => {
      if (player.getGameMode() !== pending.mode) player.setGameMode(pending.mode);
      if (player.getGameMode() !== pending.mode) throw Error('Game mode change pending');
    });
    if (!pending.position && !pending.mode) {
      for (const key of Object.keys(pending).filter(key => key.startsWith(DISABLED_INPUT))) {
        attempt(key, () => {
          const category = Number(key.slice(DISABLED_INPUT.length));
          // During an uninterrupted session, another system may legitimately
          // change its own input policy. Only repair the Bedrock join/reset case.
          if (!localSessions.has(player.id) && player.inputPermissions.isPermissionCategoryEnabled(category)) {
            player.inputPermissions.setPermissionCategory(category, false);
            if (player.inputPermissions.isPermissionCategoryEnabled(category)) throw Error('Input restriction change pending');
          }
        });
      }
    }
    for (const key of Object.keys(pending).filter(key => key.startsWith('movement:'))) {
      attempt(key, () => {
        const category = Number(key.slice('movement:'.length));
        player.inputPermissions.setPermissionCategory(category, true);
        if (!player.inputPermissions.isPermissionCategoryEnabled(category)) throw Error('Input change pending');
      });
    }
  }
  for (const key of CAMERA_STEPS) attempt(key, () => cleanupCameraStep(player, key));
  if (!cameraOnly && !pending.position && !pending.mode && !pending.camera && pending.orientation) {
    attempt('orientation', () => returnRotation(player, pending.orientation));
    if (!pending.orientation) settling.delete(player.id);
  }
  if (failure) throw failure;
  if (cameraOnly) return CAMERA_STEPS.every(key => !Object.prototype.hasOwnProperty.call(pending, key));
  return !waitingForRotation && Object.keys(pending).length === 0;
}

function recover(player, cameraOnly, manualRetry = false) {
  let raw, copy;
  let readFailed = true;
  try {
    const last = attempts.get(player.id);
    if (last?.readFailed && last.after > system.currentTick && !(manualRetry && last.after === Infinity)) return false;
    raw = player.getDynamicProperty(RECOVERY);
    copy = player.getDynamicProperty(RECOVERY_COPY);
    readFailed = false;
    if (raw === undefined && copy === undefined) { forgetRecovery(player.id); return true; }
    const old = attempts.get(player.id);
    if (old && sameRaw(old.raw, raw) && sameRaw(old.copy, copy)) {
      if (old.unsupported) return false;
      if (old.after > system.currentTick) {
        if (!(manualRetry && old.after === Infinity)) return false;
        attempts.delete(player.id);
      }
    }

    const record = raw === undefined ? undefined : inspectRecoveryRecord(raw);
    const mirror = copy === undefined ? undefined : inspectRecoveryRecord(copy);
    if (record?.kind === 'unsupported' || mirror?.kind === 'unsupported') {
      attempts.set(player.id, {raw, copy, unsupported:true});
      console.warn('[CCTV recovery] Unsupported recovery format retained');
      msg(player, unsupportedMessage);
      return false;
    }
    const damaged = record?.kind === 'damaged' || mirror?.kind === 'damaged';
    const partial = record?.kind !== 'known' && mirror?.kind !== 'known';
    if (record?.kind === 'damaged') archive(player, raw);
    if (mirror?.kind === 'damaged') archive(player, copy);
    // The primary is committed first. A good primary takes precedence over a
    // stale mirror after an interrupted second write.
    const pending = record?.kind === 'known' ? record.pending : {...record?.pending, ...mirror?.pending};
    if (damaged || !record) {
      writePending(player, pending);
      if (partial) msg(player, '壊れた復帰記録を退避しました。読み取れた項目だけを復帰します。元の位置・向き・操作をすべて確認できないので、現在の状態を確かめてね。');
      else msg(player, '視点の復帰用コピーを使って記録を修復しました。');
    }
    if (!performRecovery(player, pending, cameraOnly)) return false;
    if (!cameraOnly) {
      // A crash between these deletions leaves a valid, empty primary record.
      player.setDynamicProperty(RECOVERY_COPY, undefined);
      player.setDynamicProperty(RECOVERY, undefined);
      forgetRecovery(player.id);
    }
    return !partial;
  } catch (failure) {
    try {
      raw = player.getDynamicProperty(RECOVERY);
      copy = player.getDynamicProperty(RECOVERY_COPY);
    } catch {}
    recordFailure(player, raw, copy, failure, readFailed);
    return false;
  }
}

export function resetProgramCamera(player) { return recover(player, true); }
export function recoverCamera(player, manualRetry = false) { return recover(player, false, manualRetry); }
