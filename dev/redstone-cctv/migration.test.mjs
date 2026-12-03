import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';
import {getReceiverProgram} from '../../addons/redstone-cctv/BP/scripts/camera/program.js';
import {savedPhoto} from '../../addons/redstone-cctv/BP/scripts/photo/saved-photos.js';
import {
  CAMERA_PREFIX, RECEIVER_PREFIX, RECORD_VERSION, createCameraIdAllocator, migrateWorldRecords,
  upgradeRecord, writeStoredRecord,
} from '../../addons/redstone-cctv/BP/scripts/storage/migration.js';

const dimension = 'minecraft:overworld';
const cameraKey = CAMERA_PREFIX + dimension + ':0:-60:2';
const receiverKey = RECEIVER_PREFIX + dimension + ':1:-60:2';
const counter = 'cctv:next_id';
const camera = {
  id:1, owner:'-4294967295', dim:dimension, pos:{x:0,y:-60,z:2}, pitch:3, yaw:136,
  photoSlot:'592a8a8df8544556837a0bc7750ef14d', captureCheck:{sequence:62, sight:'block'},
  previewRevision:4, mountFace:'west', name:'地下の入口', extension:{enabled:false, values:[0, 3]},
};
const receiver = {
  owner:camera.owner, dim:dimension, pos:{x:1,y:-60,z:2}, cameraId:1, mode:0, seconds:10,
  transition:1, fadeIn:0.25, hold:0.15, fadeOut:0.25, color:0, lastTarget:1,
  program:{enabled:true, blocks:[{type:'wait', seconds:4}], detached:[{type:'hud', visible:false}],
    exit:{cancelPowerOff:true}, customVariable:'あ 📷'},
};
const entry = record => JSON.stringify(record);
const from = (store, key) => JSON.parse(store.getDynamicProperty(key));

class WorldSave {
  constructor(entries = []) {
    this.properties = new Map(entries);
    this.writes = [];
    this.reject = () => false;
  }

  getDynamicPropertyIds() { return [...this.properties.keys()]; }
  getDimension(id) { return {id}; }
  getDynamicProperty(key) { return this.properties.get(key); }
  setDynamicProperty(key, value) {
    if (this.reject(key, value)) throw Error('Injected write failure');
    this.writes.push(key);
    if (value === undefined) this.properties.delete(key);
    else this.properties.set(key, value);
  }
}

function migrate(store) {
  const errors = [];
  for (const _ of migrateWorldRecords(store, (key, error) => errors.push([key, String(error)]))) {
    // Consume one Bedrock job step per iteration.
  }
  return errors;
}

// Exercise the shipped world-facing adapters with a deterministic property store.
const serverModule = 'data:text/javascript,' + encodeURIComponent(`
  export const world = globalThis.cctvTestWorld;
  export const system = {currentTick:0};
  export const GameMode = {Spectator:'spectator'};
  export const InputPermissionCategory = {LateralMovement:2};
`);
const loader = `export function resolve(id, context, next) {
  if (id === '@minecraft/server') return {url: ${JSON.stringify(serverModule)}, shortCircuit:true};
  return next(id, context);
}`;
register('data:text/javascript,' + encodeURIComponent(loader), import.meta.url);
globalThis.cctvTestWorld = new WorldSave();
const {RECOVERY, recoverCamera} = await import('../../addons/redstone-cctv/BP/scripts/camera/recovery.js');
const {read, records, write} = await import('../../addons/redstone-cctv/BP/scripts/storage/records.js');
const {readTargets, saveTargets} = await import('../../addons/redstone-cctv/BP/scripts/receiver/targets.js');

test('unversioned cameras and receivers keep photos, authored programs, selections and IDs', () => {
  const firstPicture = savedPhoto(camera);
  assert.ok(firstPicture);
  const oldProgram = getReceiverProgram(receiver, 1);
  const originalCamera = entry(camera);
  const originalReceiver = entry(receiver);
  const store = new WorldSave([[cameraKey, originalCamera], [receiverKey, originalReceiver], [counter, 17]]);
  assert.deepEqual(migrate(store), []);
  const currentCamera = from(store, cameraKey);
  const currentReceiver = from(store, receiverKey);
  assert.deepEqual(currentCamera, {finish:'white', ...camera, schemaVersion:RECORD_VERSION});
  assert.deepEqual(currentReceiver, {interval:5, multiView:true, ...receiver, schemaVersion:RECORD_VERSION});
  assert.equal(savedPhoto(currentCamera), firstPicture);
  assert.deepEqual(getReceiverProgram(currentReceiver, 1), oldProgram);
  assert.equal(entry(currentReceiver.program), entry(receiver.program));
  assert.deepEqual(readTargets(receiverKey, currentReceiver), [camera.id]);
  const snapshot = [...store.properties];
  store.writes.length = 0;
  assert.deepEqual(migrate(store), []);
  assert.deepEqual(store.writes, []);
  assert.deepEqual([...store.properties], snapshot);
  assert.equal(store.getDynamicProperty(counter), 17);
});

test('explicit v0 keeps nondefault choices and leaves multi-page selections byte-identical', () => {
  const ids = Array.from({length:700}, (_, i) => i + 1);
  const page = n => 'cctv:targets:' + receiverKey + ':6:' + n;
  const source = {...receiver, schemaVersion:0, interval:30, multiView:false, targets:{revision:6,pages:2}};
  const store = globalThis.cctvTestWorld;
  store.properties = new Map([[receiverKey, entry(source)], [page(0), entry(ids.slice(0,512))], [page(1), entry(ids.slice(512))]]);
  store.writes.length = 0;
  assert.equal(upgradeRecord(cameraKey, {...camera, schemaVersion:0, finish:'transparent'}).finish, 'transparent');
  assert.deepEqual(migrate(store), []);
  const migrated = read(receiverKey);
  assert.equal(migrated.interval, 30);
  assert.equal(migrated.multiView, false);
  assert.deepEqual(migrated.targets, source.targets);
  assert.deepEqual(readTargets(receiverKey, migrated), ids);
  assert.equal(new Set(readTargets(receiverKey, migrated)).size, ids.length);
  assert.deepEqual(store.writes, [receiverKey]);
  assert.equal(store.getDynamicProperty(page(0)), entry(ids.slice(0,512)));
  assert.equal(store.getDynamicProperty(page(1)), entry(ids.slice(512)));
});

test('unrecognized or corrupt data survives scanning, normal writes, deletion and unrelated valid updates', () => {
  const future = entry({...camera, schemaVersion:4, nextData:{nestedCameraId:32}});
  const badProperties = [
    [cameraKey, future],
    [CAMERA_PREFIX + 'corrupt', 'truncated{'],
    [CAMERA_PREFIX + 'wrong-type', 24],
    [CAMERA_PREFIX + 'empty', 'null'],
    [CAMERA_PREFIX + 'missing-owner', entry({id:1})],
    [CAMERA_PREFIX + 'invalid-version', entry({...camera, schemaVersion:null})],
    [RECEIVER_PREFIX + 'new-program', entry({...receiver, program:{schemaVersion:15,instructions:[]}})],
    [RECEIVER_PREFIX + 'new-targets', entry({...receiver, targets:{nextVersion:true}})],
  ];
  const store = globalThis.cctvTestWorld;
  store.properties = new Map([...badProperties, [receiverKey, entry(receiver)], ['other:entry', 'outside']]);
  store.writes.length = 0;
  assert.deepEqual(migrate(store).map(([k]) => k), badProperties.map(([k]) => k));
  assert.deepEqual(store.writes, [receiverKey]);
  assert.deepEqual(records(CAMERA_PREFIX), []);
  for (const [key, original] of badProperties) {
    assert.throws(() => read(key));
    assert.throws(() => write(key, camera));
    assert.throws(() => write(key, undefined));
    assert.equal(store.getDynamicProperty(key), original);
  }
  const updated = {...read(receiverKey), seconds:47};
  write(receiverKey, updated);
  assert.deepEqual(from(store, receiverKey), updated);
  assert.equal(store.getDynamicProperty('other:entry'), 'outside');
});

test('partial migration retries only failed entries and preserves newer edits or a deletion between ticks', () => {
  const raw = entry(camera);
  const store = new WorldSave([[cameraKey, raw], [receiverKey, entry(receiver)]]);
  store.reject = key => key === cameraKey;
  assert.deepEqual(migrate(store).map(([key]) => key), [cameraKey]);
  assert.equal(store.getDynamicProperty(cameraKey), raw);
  assert.equal(from(store, receiverKey).schemaVersion, RECORD_VERSION);
  store.reject = () => false;
  store.writes.length = 0;
  assert.deepEqual(migrate(store), []);
  assert.deepEqual(store.writes, [cameraKey]);
  for (const removed of [false, true]) {
    const live = new WorldSave([[cameraKey, entry(camera)], [receiverKey, entry(receiver)]]);
    const job = migrateWorldRecords(live, (key, error) => assert.fail(key + ': ' + error));
    job.next();
    if (removed) writeStoredRecord(live, receiverKey, undefined);
    else writeStoredRecord(live, receiverKey, {...receiver, seconds:93});
    assert.equal(job.next().done, false);
    assert.equal(job.next().done, true);
    if (removed) assert.equal(live.getDynamicProperty(receiverKey), undefined);
    else assert.equal(from(live, receiverKey).seconds, 93);
    assert.equal(live.writes.filter(key => key === receiverKey).length, 1);
  }
});

test('camera ID reservation recovers stale counters, includes future IDs and tolerates retried saves', () => {
  const futureKey = CAMERA_PREFIX + dimension + ':12:10:6';
  const store = new WorldSave([[cameraKey, entry({...camera, id:48})],
    [futureKey, entry({...camera, id:72, schemaVersion:9})], [counter, 3]]);
  const reserve = createCameraIdAllocator(store);
  store.reject = key => key === counter;
  assert.throws(reserve);
  assert.equal(store.getDynamicProperty(counter), 3);
  store.reject = () => false;
  assert.equal(reserve(), 73);
  assert.equal(reserve(), 74);
  store.setDynamicProperty(counter, 100);
  assert.equal(reserve(), 101);
  assert.equal(from(store, cameraKey).id, 48);
  assert.equal(from(store, futureKey).id, 72);
  const empty = new WorldSave([[cameraKey, entry({...camera, id:21})]]);
  assert.equal(createCameraIdAllocator(empty)(), 22);
  empty.setDynamicProperty(counter, Number.MAX_SAFE_INTEGER);
  assert.throws(createCameraIdAllocator(empty));
});

test('torn or failed page updates retain the previously committed selection', () => {
  const store = globalThis.cctvTestWorld;
  store.properties = new Map([[receiverKey, entry(receiver)]]);
  store.writes.length = 0;
  const ids = Array.from({length:700}, (_, i) => i + 1);
  const previous = read(receiverKey);
  store.reject = k => k.includes(':1:1');
  assert.throws(() => saveTargets(receiverKey, previous, ids, write));
  assert.deepEqual(readTargets(receiverKey, read(receiverKey)), [1]);
  store.reject = k => k === receiverKey;
  assert.throws(() => saveTargets(receiverKey, previous, ids, write));
  assert.deepEqual(readTargets(receiverKey, read(receiverKey)), [1]);
  store.reject = () => false;
  const selected = saveTargets(receiverKey, previous, [...ids, 3, 8], write);
  assert.deepEqual(readTargets(receiverKey, selected), ids);
  const page = 'cctv:targets:' + receiverKey + ':1:1';
  store.properties.delete(page);
  const before = [...store.properties];
  assert.throws(() => saveTargets(receiverKey, selected, [1], write), /Missing CCTV target page/);
  assert.deepEqual([...store.properties], before);
});


test('a stale form cannot overwrite a newer selection, a future schema, or a deletion', () => {
  const store = globalThis.cctvTestWorld;
  store.properties = new Map([[receiverKey, entry(receiver)]]);
  const initial = read(receiverKey);
  write(receiverKey, {...initial, seconds:44});
  const current = saveTargets(receiverKey, initial, [1, 2], write);
  assert.equal(current.seconds, 44);
  const committed = [...store.properties];
  assert.throws(() => saveTargets(receiverKey, initial, [8, 9], write), /selection changed/);
  assert.deepEqual([...store.properties], committed);
  store.properties.set(receiverKey, entry({...current, schemaVersion:12}));
  const future = [...store.properties];
  assert.throws(() => saveTargets(receiverKey, current, [3], write), /Unknown CCTV record version/);
  assert.deepEqual([...store.properties], future);
  store.properties.delete(receiverKey);
  assert.throws(() => saveTargets(receiverKey, current, [1], write), /selection changed/);
  assert.equal(store.getDynamicProperty(receiverKey), undefined);
});

test('camera recovery accepts the old markers, old pose and v2, and retains a future pose verbatim', t => {
  const store = new WorldSave();
  const permissions = new Map();
  const player = {
    id:'traveller', isValid:true, location:{x:12, y:70, z:8}, rotation:{x:0, y:-32},
    dimension:{id:dimension}, mode:'spectator',
    getDynamicProperty: key => store.getDynamicProperty(key),
    setDynamicProperty: (key, value) => store.setDynamicProperty(key, value),
    camera:{clear() {}, setFov() {}},
    runCommand() { return {successCount:1}; },
    getGameMode() { return this.mode; },
    setGameMode(mode) { this.mode = mode; },
    getRotation() { return this.rotation; },
    teleport(position, options) {
      this.location = position;
      this.dimension = options.dimension;
      this.rotation = options.rotation;
    },
    inputPermissions:{
      setPermissionCategory: (key, value) => permissions.set(key, value),
      isPermissionCategoryEnabled: key => permissions.get(key),
    },
  };
  for (const marker of ['camera', 'lateral', 'monitor', entry({version:2, pending:{fov:true, camera:true}})]) {
    player.setDynamicProperty(RECOVERY, marker);
    assert.ok(recoverCamera(player));
    assert.equal(player.getDynamicProperty(RECOVERY), undefined);
  }
  assert.equal(permissions.get(2), true);
  const pose = {dimension, location:{x:3.125, y:61, z:-8.5}, rotation:{x:-17, y:127}, mode:'creative', movement:[4]};
  for (const record of [pose, {...pose, version:1}]) {
    player.setDynamicProperty(RECOVERY, entry(record));
    assert.ok(recoverCamera(player));
    assert.deepEqual(player.location, pose.location);
    assert.deepEqual(player.rotation, pose.rotation);
    assert.equal(player.mode, 'creative');
    assert.equal(permissions.get(4), true);
    assert.equal(player.getDynamicProperty(RECOVERY), undefined);
  }
  const warning = t.mock.method(console, 'warn', () => {});
  const future = entry({...pose, version:8, futureReturnPlan:['new operation']});
  player.setDynamicProperty(RECOVERY, future);
  assert.equal(recoverCamera(player), false);
  assert.equal(warning.mock.callCount(), 1);
  assert.equal(player.getDynamicProperty(RECOVERY), future);
});
