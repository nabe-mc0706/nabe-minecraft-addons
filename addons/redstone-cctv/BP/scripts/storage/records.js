import { world } from '@minecraft/server';
import {
  CAMERA_PREFIX, RECEIVER_PREFIX, createCameraIdAllocator, upgradeRecord, writeStoredRecord,
} from './migration.js';

export const CAM = 'cctv:camera';
export const RX = 'cctv:receiver';
export const PFX = CAMERA_PREFIX;
export const RPFX = RECEIVER_PREFIX;
export const reserveCameraId = createCameraIdAllocator(world);

export function key(prefix, block) {
  const {x, y, z} = block.location;
  return `${prefix}${block.dimension.id}:${x}:${y}:${z}`;
}

export function read(key) {
  if (typeof key !== 'string') return undefined;
  const raw = world.getDynamicProperty(key);
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string') throw Error('Invalid CCTV record: ' + key);
  return upgradeRecord(key, JSON.parse(raw));
}

export function write(key, record) {
  writeStoredRecord(world, key, record);
}

export function records(prefix) {
  const result = [];
  for (const key of world.getDynamicPropertyIds()) {
    if (!key.startsWith(prefix)) continue;
    try {
      const record = read(key);
      if (record) result.push({...record, k: key});
    } catch {
      // Keep future or unreadable records for their originating pack version.
    }
  }
  return result;
}

export function blockStatus(record, type) {
  try {
    const block = world.getDimension(record.dim).getBlock(record.pos);
    return block ? block.typeId === type : null;
  } catch {
    return null;
  }
}

export function cameraList(player) {
  return records(PFX).filter(camera => camera.owner === player.id && camera.dim === player.dimension.id &&
    blockStatus(camera, CAM) !== false).sort((a, b) => a.id - b.id);
}

export function stillOwn(player, key, id) {
  const camera = read(key);
  return camera && camera.id === id && camera.owner === player.id && blockStatus(camera, CAM) === true
    ? camera : undefined;
}

export function rxOwned(player, key) {
  const receiver = read(key);
  return receiver && receiver.owner === player.id && blockStatus(receiver, RX) === true ? receiver : undefined;
}
