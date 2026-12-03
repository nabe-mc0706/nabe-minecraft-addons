import type { World } from '@minecraft/server';

export const CAMERA_PREFIX = 'cctv:cam:';
export const RECEIVER_PREFIX = 'cctv:rx:';
export const RECORD_VERSION = 1;
const CAMERA_COUNTER = 'cctv:next_id';

type PropertyStore = Pick<World, 'getDynamicPropertyIds' | 'getDynamicProperty' | 'setDynamicProperty'>;
type Fields = Record<string, unknown>;

function isObject(value: unknown): value is Fields {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isCameraId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function isRecordKey(key: string): boolean {
  return key.startsWith(CAMERA_PREFIX) || key.startsWith(RECEIVER_PREFIX);
}

/**
 * Schema 0 is the unversioned release format. Old cameras rendered white when
 * finish was absent. Old receivers used a five-second interval with multi-view
 * on. Materialize those settings without replacing explicit player choices.
 * The program, selection pages, photo slots and all extension fields stay intact.
 */
export function upgradeRecord<T extends Fields>(key: string, record: T): T & {schemaVersion: number} {
  if (!isRecordKey(key) || !isObject(record)) throw Error('Invalid CCTV record: ' + key);
  const version = Object.prototype.hasOwnProperty.call(record, 'schemaVersion') ? record.schemaVersion : 0;
  if (version !== 0 && version !== RECORD_VERSION) throw Error('Unknown CCTV record version: ' + key);
  const position = record.pos;
  const camera = key.startsWith(CAMERA_PREFIX);
  if (typeof record.owner !== 'string' || typeof record.dim !== 'string' || !isObject(position) ||
      !Number.isInteger(position.x) || !Number.isInteger(position.y) || !Number.isInteger(position.z) ||
      (camera && !isCameraId(record.id))) {
    throw Error('Incomplete CCTV record: ' + key);
  }
  if (!camera && record.targets != null) {
    const targets = record.targets;
    if (!isObject(targets) || !isCameraId(targets.revision) || typeof targets.pages !== 'number' ||
        !Number.isSafeInteger(targets.pages) || targets.pages < 0) {
      throw Error('Unknown CCTV selection format: ' + key);
    }
  }
  // Published programs are unversioned. A newer editor can introduce its
  // own schema independently of the enclosing receiver.
  if (!camera && isObject(record.program) && Object.prototype.hasOwnProperty.call(record.program, 'schemaVersion') &&
      record.program.schemaVersion !== 0) throw Error('Unknown CCTV program version: ' + key);
  if (version === RECORD_VERSION) return record as T & {schemaVersion: number};
  const defaults = camera ? {finish: 'white'} : {interval: 5, multiView: true};
  return {...defaults, ...record, schemaVersion: RECORD_VERSION};
}

function parseRecord(key: string, raw: unknown): Fields {
  if (typeof raw !== 'string') throw Error('Invalid CCTV property: ' + key);
  const value: unknown = JSON.parse(raw);
  if (!isObject(value)) throw Error('Invalid CCTV record: ' + key);
  return value;
}

/** An occupied key with an unknown or corrupt format must never be reused or deleted. */
export function writeStoredRecord(store: PropertyStore, key: string, record: Fields | undefined): void {
  const previous = store.getDynamicProperty(key);
  if (previous !== undefined) upgradeRecord(key, parseRecord(key, previous));
  const next = record === undefined ? undefined : JSON.stringify(upgradeRecord(key, record));
  store.setDynamicProperty(key, next);
}

/**
 * Each record and its version are committed in one dynamic-property write.
 * There is no global "finished" flag. A failed write leaves the old entry
 * readable, and a restart resumes from the remaining unversioned entries.
 */
export function* migrateWorldRecords(store: PropertyStore, report: (key: string, error: unknown) => void, invalidate?: (key: string) => void): Generator<void> {
  for (const key of store.getDynamicPropertyIds()) {
    if (!isRecordKey(key)) continue;
    try {
      // Fetch immediately before conversion. The record may have changed since
      // the preceding tick, including legitimate deletion by the player.
      const raw = store.getDynamicProperty(key);
      if (raw !== undefined) {
        const original = parseRecord(key, raw);
        const next = upgradeRecord(key, original);
        if (next !== original) store.setDynamicProperty(key, JSON.stringify(next));
      }
    } catch (error) {
      report(key, error);
    }
    invalidate?.(key);
    yield;
  }
}

/** Recover a missing/stale legacy counter once per load, without renumbering cameras. */
export function createCameraIdAllocator(store: PropertyStore): () => number {
  let highestUsed: number | undefined;
  return function reserveCameraId() {
    if (highestUsed === undefined) {
      let maximum = 0;
      for (const key of store.getDynamicPropertyIds()) {
        if (!key.startsWith(CAMERA_PREFIX)) continue;
        const raw = store.getDynamicProperty(key);
        if (typeof raw !== 'string') continue;
        try {
          const entry: unknown = JSON.parse(raw);
          // Future records also reserve their existing numeric identity.
          if (isObject(entry) && isCameraId(entry.id)) maximum = Math.max(maximum, entry.id);
        } catch {
          // The original property stays intact. Its saved counter still applies.
        }
      }
      highestUsed = maximum;
    }
    const recorded = Number(store.getDynamicProperty(CAMERA_COUNTER) ?? 0);
    if (!Number.isSafeInteger(recorded) || recorded < 0) throw Error('Invalid CCTV camera counter');
    const next = Math.max(recorded, highestUsed) + 1;
    if (!Number.isSafeInteger(next)) throw Error('CCTV camera numbers are exhausted');
    store.setDynamicProperty(CAMERA_COUNTER, next);
    highestUsed = next;
    return next;
  };
}
