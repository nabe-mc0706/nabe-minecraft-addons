import { system, world } from '@minecraft/server';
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

// 通常の保存・削除では該当するキーだけを読み直す。ワールドから取り込まれた変更は次の定期照合で拾う。
const INDEX_SCAN_TICKS = 200;
const snapshots = new Map();
const pending = new Set();
let recordKeys;
let scannedAt;

function isRecordKey(key) {
  return key.startsWith(PFX) || key.startsWith(RPFX);
}

export function invalidateRecord(key) {
  if (recordKeys && isRecordKey(key)) {
    recordKeys.add(key);
    pending.add(key);
  }
}

// 一覧の呼び出し元がプログラムや写真の項目を変更しても、保存前の変更がほかの画面に漏れないようにする。
function copyFields(value) {
  if (Array.isArray(value)) return value.map(copyFields);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([name, field]) => [name, copyFields(field)]));
  }
  return value;
}

function loadRecord(key) {
  let raw;
  try {
    raw = world.getDynamicProperty(key);
  } catch (error) {
    invalidateRecord(key);
    throw error;
  }
  pending.delete(key);
  if (raw === undefined) {
    recordKeys?.delete(key);
    snapshots.delete(key);
    return undefined;
  }
  const cached = snapshots.get(key);
  if (cached?.raw === raw) return cached.record;
  snapshots.delete(key);
  if (typeof raw !== 'string') throw Error('Invalid CCTV record: ' + key);
  const record = upgradeRecord(key, JSON.parse(raw));
  if (recordKeys) {
    recordKeys.add(key);
    snapshots.set(key, {raw, record});
  }
  return record;
}

export function read(key) {
  if (typeof key !== 'string') return undefined;
  const record = loadRecord(key);
  return recordKeys ? copyFields(record) : record;
}

export function write(key, record) {
  // 新しい形式を上書きしないよう、保存直前にはワールドにある版を検査する。
  try {
    writeStoredRecord(world, key, record);
  } finally {
    invalidateRecord(key);
  }
}

function matchingRecords(prefix, accept) {
  const tick = system.currentTick;
  if (!recordKeys || tick - scannedAt >= INDEX_SCAN_TICKS) {
    const keys = new Set(world.getDynamicPropertyIds().filter(isRecordKey));
    for (const key of snapshots.keys()) if (!keys.has(key)) snapshots.delete(key);
    pending.clear();
    for (const key of keys) pending.add(key);
    recordKeys = keys;
    scannedAt = tick;
  }
  const result = [];
  for (const key of recordKeys) {
    if (!key.startsWith(prefix)) continue;
    let record;
    try {
      record = pending.has(key) ? loadRecord(key) : snapshots.get(key)?.record;
    } catch {
      // 未対応の形式はワールドに残す。読み出し自体の失敗は次の一覧で再試行する。
      continue;
    }
    if (record && accept(record)) result.push({...copyFields(record), k:key});
  }
  return result;
}

export function records(prefix) {
  return matchingRecords(prefix, () => true);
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
  return matchingRecords(PFX, camera => camera.owner === player.id && camera.dim === player.dimension.id &&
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
