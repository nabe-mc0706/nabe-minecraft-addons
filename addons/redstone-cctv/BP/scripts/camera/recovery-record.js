import { GameMode, InputPermissionCategory } from '@minecraft/server';

export const CAMERA_STEPS = ['attach', 'legacyAttach', 'target', 'legacyTarget', 'fov', 'camera'];
export const movementKey = category => 'movement:' + category;
const movementCategories = new Set(Object.values(InputPermissionCategory).filter(Number.isInteger));
export const DISABLED_INPUT = 'keepDisabled:';
const movementPrefix = 'movement:';
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const extra = (value, names) => object(value) && Object.keys(value).some(key => !names.includes(key));
const rotationOK = value => object(value) && Number.isFinite(value.x) && Math.abs(value.x) <= 90 && Number.isFinite(value.y);
const locationOK = value => object(value) && [value.x, value.y, value.z].every(Number.isFinite);
const gameMode = value => typeof value === 'string'
  ? Object.values(GameMode).find(mode => mode.toLowerCase() === value.toLowerCase()) : undefined;

function positionExtension(value) {
  return extra(value, ['dimension','location','rotation']) || extra(value?.location, ['x','y','z']) ||
    extra(value?.rotation, ['x','y']);
}

function pendingExtension(entries, withDisabledInputs) {
  return Object.entries(entries).some(([key, value]) => {
    if (CAMERA_STEPS.includes(key) || key === 'mode') return false;
    if (key === 'position') return positionExtension(value);
    if (key === 'orientation') return extra(value, ['rotation','crossDimension']) || extra(value?.rotation, ['x','y']);
    const prefix = key.startsWith(movementPrefix) ? movementPrefix :
      withDisabledInputs && key.startsWith(DISABLED_INPUT) ? DISABLED_INPUT : undefined;
    if (prefix) {
      const category = Number(key.slice(prefix.length));
      return Number.isSafeInteger(category) && category > 0 && !movementCategories.has(category);
    }
    return true;
  });
}

function inspectPending(entries, legacyDamaged = false, withDisabledInputs = false) {
  if (!object(entries)) return {kind:'damaged', pending:{}};
  if (pendingExtension(entries, withDisabledInputs)) return {kind:'unsupported'};
  const pending = {};
  let damaged = legacyDamaged;
  for (const [key, value] of Object.entries(entries)) {
    if (key === 'position') {
      const hasLocation = typeof value?.dimension === 'string' && value.dimension.length > 0 && locationOK(value.location);
      const hasRotation = rotationOK(value?.rotation);
      if (hasLocation) {
        pending.position = {dimension:value.dimension, location:value.location};
        if (hasRotation) pending.position.rotation = value.rotation;
      } else if (hasRotation && !entries.orientation) {
        pending.orientation = {rotation:value.rotation, crossDimension:true};
      }
      if (!hasLocation || (value?.rotation !== undefined && !hasRotation)) damaged = true;
    } else if (key === 'orientation') {
      if (rotationOK(value?.rotation)) {
        pending.orientation = {rotation:value.rotation, crossDimension:value.crossDimension !== false};
        if (typeof value.crossDimension !== 'boolean') damaged = true;
      } else damaged = true;
    } else if (key === 'mode') {
      const mode = gameMode(value);
      if (mode) pending.mode = mode;
      else damaged = true;
    } else if (CAMERA_STEPS.includes(key) ||
        [...movementCategories].some(category => movementKey(category) === key ||
          (withDisabledInputs && DISABLED_INPUT + category === key))) {
      if (value === true) pending[key] = true;
      else damaged = true;
    } else damaged = true;
  }
  return {kind:damaged ? 'damaged' : 'known', pending};
}

// Inspect the entire record before changing a single step. An extended pending
// list or envelope may describe how even the familiar fields should be used.
export function inspectRecoveryRecord(raw) {
  if (raw === 'camera') return {kind:'known', pending:{camera:true}};
  if (raw === 'lateral') return {kind:'known', pending:{camera:true, [movementKey(InputPermissionCategory.LateralMovement)]:true}};
  if (raw === 'monitor') return {kind:'known', pending:{legacyAttach:true, legacyTarget:true, fov:true, camera:true}};
  let saved;
  try { if (typeof raw === 'string') saved = JSON.parse(raw); } catch {}
  if (!object(saved)) return {kind:'damaged', pending:{}};
  if (saved.version === 3 && saved.inputPolicy === 'preserve-disabled') {
    if (extra(saved, ['version','inputPolicy','pending'])) return {kind:'unsupported'};
    return inspectPending(saved.pending, false, true);
  }
  if (saved.version === 2) {
    if (extra(saved, ['version','pending'])) return {kind:'unsupported'};
    return inspectPending(saved.pending);
  }
  if (saved.version !== undefined && saved.version !== 1) return {kind:'unsupported'};
  if (extra(saved, ['version','location','rotation','dimension','mode','movement'])) return {kind:'unsupported'};
  const {location, rotation, dimension, mode, movement} = saved;
  const position = {location, rotation, dimension};
  if (positionExtension(position)) return {kind:'unsupported'};
  // A recognized legacy pose owned the free camera. Do not infer any input
  // permission from a missing or malformed movement list.
  const entries = {};
  if (['location','rotation','dimension','mode','movement'].some(key => Object.prototype.hasOwnProperty.call(saved, key))) entries.camera = true;
  entries.position = position;
  const originalMode = gameMode(mode);
  if (originalMode && originalMode !== GameMode.Spectator) entries.mode = originalMode;
  let damaged = !originalMode || !rotationOK(rotation) || !Array.isArray(movement);
  if (Array.isArray(movement)) {
    for (const category of movement) {
      if (movementCategories.has(category)) entries[movementKey(category)] = true;
      else if (Number.isSafeInteger(category) && category > 0) return {kind:'unsupported'};
      else damaged = true;
    }
  }
  return inspectPending(entries, damaged);
}
