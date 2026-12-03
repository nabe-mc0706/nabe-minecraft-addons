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
  export const system = globalThis.cctvTestSystem;
  export const GameMode = {Spectator:'Spectator', Survival:'Survival', Creative:'Creative', Adventure:'Adventure'};
  export const InputPermissionCategory = {LateralMovement:4, Jump:6, Sneak:5};
  export const ButtonState = {Pressed:'Pressed', Released:'Released'};
  export const InputButton = {Jump:'Jump', Sneak:'Sneak'};
  export const InputMode = {KeyboardAndMouse:'KeyboardAndMouse'};
  export const HudElement = {Hotbar:1};
  export const HudVisibility = {Hide:0, Reset:1};
  export const EasingType = {};
  export class ItemStack {}
`);
const uiModule = 'data:text/javascript,' + encodeURIComponent(`
  export class ActionFormData {}
  export class ModalFormData {}
  export class MessageFormData {}
  export const FormCancelationReason = {};
`);
const loader = `export function resolve(id, context, next) {
  if (id === '@minecraft/server-ui') return {url: ${JSON.stringify(uiModule)}, shortCircuit:true};
  if (id === '@minecraft/server') return {url: ${JSON.stringify(serverModule)}, shortCircuit:true};
  return next(id, context);
}`;
register('data:text/javascript,' + encodeURIComponent(loader), import.meta.url);
globalThis.cctvTestWorld = new WorldSave();
globalThis.cctvTestWorld.afterEvents = {playerInventoryItemChange:{subscribe() {}}};
globalThis.cctvTestSystem = {
  currentTick:0, timers:[],
  runTimeout(callback, delay) { this.timers.push({tick:this.currentTick + delay, callback}); },
  tick(count) {
    for (let i = 0; i < count; i++) {
      this.currentTick++;
      const due = this.timers.filter(timer => timer.tick <= this.currentTick);
      this.timers = this.timers.filter(timer => timer.tick > this.currentTick);
      for (const {callback} of due) callback();
    }
  },
};
const {
  RECOVERY, RECOVERY_COPY, RECOVERY_BACKUP, beginRecovery, forgetRecovery,
  hasRecovery, lockMovement, recoverCamera, recoveryHint, runProgramCommand,
} = await import('../../addons/redstone-cctv/BP/scripts/camera/recovery.js');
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
  assert.equal(permissions.get(4), true);
  const pose = {dimension, location:{x:3.125, y:61, z:-8.5}, rotation:{x:-17, y:127}, mode:'creative', movement:[4]};
  for (const record of [pose, {...pose, version:1}]) {
    player.setDynamicProperty(RECOVERY, entry(record));
    assert.ok(recoverCamera(player));
    assert.deepEqual(player.location, pose.location);
    assert.deepEqual(player.rotation, pose.rotation);
    assert.equal(player.mode, 'Creative');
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

const {runCameraProgram} = await import('../../addons/redstone-cctv/BP/scripts/camera/playback.js');
const {returnWithRemote} = await import('../../addons/redstone-cctv/BP/scripts/camera/session.js');
const {directExitAction, sessionRules} = await import('../../addons/redstone-cctv/BP/scripts/camera/session-rules.js');
const {onPower, recheckReceiverPower} = await import('../../addons/redstone-cctv/BP/scripts/receiver/redstone.js');
const {sessions} = await import('../../addons/redstone-cctv/BP/scripts/runtime/state.js');

function makePlayer(id) {
  const store = new WorldSave();
  const permissions = new Map([[4,true], [5,false], [6,false]]);
  const history = {permissions:[], messages:[], commands:[], clears:0, fovClears:0, teleports:0};
  const player = {
    id, isValid:true, dimension:{id:dimension}, location:{x:1,y:63,z:-6},
    rotation:{x:-15,y:159}, mode:'Adventure', store, history, permissions, selectedSlotIndex:0,
    getDynamicProperty: key => store.getDynamicProperty(key),
    setDynamicProperty: (key, value) => store.setDynamicProperty(key, value),
    getGameMode() { return this.mode; },
    setGameMode(value) { this.mode = value; },
    getRotation() { return {...this.rotation}; },
    teleport(location, options) {
      history.teleports++;
      this.location = {...location};
      if (options.dimension) this.dimension = options.dimension;
      if (options.rotation) this.rotation = {...options.rotation};
    },
    inputInfo:{lastInputModeUsed:'KeyboardAndMouse', getButtonState() { return 'Released'; }},
    inputPermissions:{
      isPermissionCategoryEnabled: category => permissions.get(category),
      setPermissionCategory(category, enabled) {
        history.permissions.push([category,enabled]);
        permissions.set(category,enabled);
      },
    },
    camera:{clear() { history.clears++; }, setFov() { history.fovClears++; }},
    runCommand(command) {
      history.commands.push(command);
      if (command.startsWith('tp @s')) {
        const [yaw, pitch] = command.split(' ').slice(-2).map(Number);
        this.rotation = {x:pitch,y:yaw};
      }
      return {successCount:1};
    },
    onScreenDisplay:{setActionBar() {}, setTitle() {}},
    sendMessage(message) { history.messages.push(message); },
    getComponent() { return {container:{size:1, getItem:() => ({typeId:'cctv:return_remote'})}}; },
  };
  return player;
}

test('a corrupt primary is archived and the independent copy restores the original pose after a delayed dimension turn', () => {
  const player = makePlayer('dimensional-recovery');
  const original = {dimension, location:player.location, rotation:player.getRotation()};
  beginRecovery(player, {position:original, mode:player.mode, camera:true});
  lockMovement(player, 4);
  lockMovement(player, 5);
  lockMovement(player, 6);
  const mirror = from(player.store, RECOVERY_COPY).pending;
  assert.equal(mirror['movement:4'], true);
  assert.ok(!('movement:5' in mirror) && !('movement:6' in mirror));
  player.mode = 'Spectator';
  player.teleport({x:12,y:78,z:3}, {dimension:{id:'minecraft:nether'}, rotation:{x:0,y:20}});
  player.setDynamicProperty(RECOVERY, 'truncated{');
  assert.equal(recoverCamera(player), false);
  assert.equal(player.getDynamicProperty(RECOVERY_BACKUP), 'truncated{');
  assert.equal(player.mode, 'Adventure');
  assert.equal(player.dimension.id, dimension);
  assert.deepEqual(player.location, original.location);
  assert.deepEqual([...player.permissions], [[4,true],[5,false],[6,false]]);
  assert.deepEqual(player.history.permissions, [[4,false],[4,true]]);
  const clock = globalThis.cctvTestSystem;
  clock.tick(24);
  player.rotation = {x:0,y:20}; // A late client packet from the loading screen.
  clock.tick(7);
  assert.equal(recoverCamera(player), false);
  assert.deepEqual(player.rotation, {x:0,y:20});
  clock.tick(1);
  assert.deepEqual(player.rotation, original.rotation);
  assert.ok(hasRecovery(player));
  clock.tick(10);
  assert.ok(!hasRecovery(player));
  assert.equal(player.history.clears, 1);
  assert.deepEqual(player.history.commands, ['tp @s ~ ~ ~ 159 -15']);
});

test('future envelope, pending operation or nested pose stays byte-for-byte intact before touching any known step', t => {
  const warning = t.mock.method(console, 'warn', () => {});
  const extended = [
    {version:8, pending:{camera:true}, future:[]},
    {version:2, pending:{camera:true}, nextVersionMetadata:[1]},
    {version:2, pending:{camera:true, nextOperation:{enabled:true}}},
    {version:2, pending:{camera:true, position:{dimension, location:{x:0,y:0,z:0,height:24}, rotation:{x:0,y:0}}}},
    {version:2, pending:{camera:true, 'movement:999':true}},
  ];
  for (const [id, record] of extended.entries()) {
    const player = makePlayer('future-' + id);
    const raw = JSON.stringify(record, null, 2);
    const previous = entry({version:2, pending:{camera:true}});
    player.setDynamicProperty(RECOVERY, raw);
    player.setDynamicProperty(RECOVERY_COPY, previous);
    player.store.writes.length = 0;
    for (let attempt = 0; attempt < 12; attempt++) assert.equal(recoverCamera(player, true), false);
    assert.deepEqual(player.store.writes, []);
    assert.equal(player.getDynamicProperty(RECOVERY), raw);
    assert.equal(player.getDynamicProperty(RECOVERY_COPY), previous);
    assert.equal(player.history.clears, 0);
    assert.match(player.history.messages[0], /新しい版/);
    assert.equal(player.history.messages.length, 1);
    assert.throws(() => beginRecovery(player, {}), /pending/);
  }
  assert.equal(warning.mock.callCount(), extended.length);
});

test('old damaged data is retained before resuming, reports a partial return, and only changes documented permissions', t => {
  t.mock.method(console, 'warn', () => {});
  const player = makePlayer('legacy-damage');
  const existingBackup = 'first broken record';
  player.setDynamicProperty(RECOVERY_BACKUP, existingBackup);
  const bad = entry({version:2, pending:{camera:true, mode:null, 'movement:5':false, 'movement:6':true}});
  player.setDynamicProperty(RECOVERY, bad);
  player.store.reject = key => key.startsWith(RECOVERY_BACKUP);
  assert.equal(recoverCamera(player), false);
  assert.equal(player.getDynamicProperty(RECOVERY), bad);
  assert.equal(player.history.clears, 0);
  assert.deepEqual(player.history.permissions, []);
  player.store.reject = () => false;
  globalThis.cctvTestSystem.tick(20);
  assert.equal(recoverCamera(player), false); // Original mode cannot be confirmed.
  assert.ok(!hasRecovery(player));
  assert.equal(player.getDynamicProperty(RECOVERY_BACKUP), existingBackup);
  assert.equal(player.getDynamicProperty(RECOVERY_BACKUP + '_1'), bad);
  assert.equal(player.history.clears, 1);
  assert.deepEqual(player.history.permissions, [[6,true]]);
  assert.equal(player.mode, 'Adventure');
  assert.equal(player.history.teleports, 0);
  assert.ok(player.history.messages.some(message => message.includes('すべて確認できない')));
  beginRecovery(player, {});
  assert.ok(recoverCamera(player));
});

test('failed restoration pauses after bounded retries and can be resumed without discarding the remaining duty', t => {
  const warning = t.mock.method(console, 'warn', () => {});
  const player = makePlayer('paused-recovery');
  let changes = 0;
  const set = player.inputPermissions.setPermissionCategory;
  player.inputPermissions.setPermissionCategory = () => { changes++; throw Error('Not loaded'); };
  beginRecovery(player, {camera:true, 'movement:4':true});
  for (let i = 0; i < 130; i++) {
    assert.equal(recoverCamera(player), false);
    globalThis.cctvTestSystem.tick(20);
  }
  assert.equal(changes, 6);
  assert.equal(warning.mock.callCount(), 1);
  assert.equal(player.history.messages.length, 1);
  assert.match(recoveryHint(player), /一時停止/);
  assert.deepEqual(from(player.store, RECOVERY).pending, {'movement:4':true});
  assert.deepEqual(from(player.store, RECOVERY_COPY).pending, {'movement:4':true});
  player.inputPermissions.setPermissionCategory = set;
  assert.ok(recoverCamera(player, true));
  assert.equal(player.history.clears, 1);
  assert.ok(!hasRecovery(player));
});

test('session kinds route remote, input, redstone restart and manual/timed patrol exits', () => {
  const expectations = {
    edit:['angle', false, false], capture:['none', false, false],
    preview:['view', true, false], red:['view', true, true], pick:['view', true, true],
    inspect:['view', true, false], program:['program', true, true],
  };
  for (const [kind, expected] of Object.entries(expectations)) {
    const rules = sessionRules(kind);
    assert.deepEqual([rules.input, rules.remote, rules.signalRestart], expected);
  }
  for (const [kind, patrol, manual, timed] of [
    ['red',false,'endRed','endRed'], ['red',true,'captureAndStop','endRed'],
    ['pick',false,'grid','grid'], ['pick',true,'captureAndGrid','captureAndFinish'],
    ['inspect',false,'finishQuietly','finishQuietly'], ['inspect',true,'captureAndStopQuietly','captureAndStopQuietly'],
    ['capture',false,'stopQuietly','stopQuietly'], ['preview',false,'captureAndStop','captureAndStop'],
  ]) {
    const session = {kind, receiverKey, queue:patrol ? [{},{}] : undefined};
    assert.equal(directExitAction(session, false), manual);
    assert.equal(directExitAction(session, true), timed);
  }
});

function makeReceiverBlock() {
  let powered = false;
  let reads = 0;
  let power = 0;
  return {
    dimension:{id:dimension}, location:receiver.pos,
    permutation:{getState:() => powered, withState:(_key, next) => next},
    setPermutation(next) { powered = next; },
    getRedstonePower() { reads++; return power; },
    supply(level) { power = level; },
    get reads() { return reads; },
  };
}

test('redstone awaits failed selection, never owns a session on preparation errors, and catches a rejected scheduler after acquiring FOV', async t => {
  const warning = t.mock.method(console, 'warn', () => {});
  const world = globalThis.cctvTestWorld;
  const player = makePlayer(receiver.owner);
  player.location = receiver.pos;
  world.getAllPlayers = () => [player];
  const block = makeReceiverBlock();
  const zoom = {enabled:true, blocks:[{type:'zoom', mode:'set', easeTime:0}], exit:{exitFade:false, autoEndAtFinish:true}};
  write(receiverKey, {...receiver, targets:{revision:20,pages:1}, program:zoom});
  await onPower({block, previousPowerLevel:0, powerLevel:12});
  assert.match(warning.mock.calls[0].arguments[0], /Missing CCTV target page/);
  assert.ok(!sessions.has(player.id) && !hasRecovery(player));
  assert.equal(player.history.clears, 0);

  write(receiverKey, {...receiver, program:zoom});
  await onPower({block, previousPowerLevel:12, powerLevel:0});
  globalThis.cctvTestSystem.waitTicks = () => Promise.reject(Error('Timer rejected'));
  const task = onPower({block, previousPowerLevel:0, powerLevel:12});
  assert.equal(sessions.get(player.id)?.kind, 'program');
  assert.deepEqual(from(player.store, RECOVERY_COPY).pending, {fov:true, 'keepDisabled:6':true, 'keepDisabled:5':true});
  await task;
  assert.ok(!sessions.has(player.id) && !hasRecovery(player));
  assert.equal(player.history.fovClears, 1);
  assert.equal(player.history.clears, 0);
  assert.equal(warning.mock.callCount(), 2);
  assert.match(warning.mock.calls[1].arguments[0], /Timer rejected/);
});

test('a stale playback rejection cannot stop the replacement session', async t => {
  t.mock.method(console, 'warn', () => {});
  const player = makePlayer('replacement-program');
  let rejectTimer;
  globalThis.cctvTestSystem.waitTicks = () => new Promise((_resolve, reject) => { rejectTimer = reject; });
  const program = {blocks:[{type:'zoom',mode:'set',easeTime:0}], exit:{exitFade:false}};
  const old = runCameraProgram(player, '', program, true);
  assert.ok(sessions.has(player.id));
  returnWithRemote(player);
  const replacement = {kind:'preview'};
  beginRecovery(player, {camera:true});
  sessions.set(player.id, replacement);
  rejectTimer(Error('Late timer'));
  await old;
  assert.equal(sessions.get(player.id), replacement);
  assert.deepEqual(from(player.store, RECOVERY).pending, {camera:true});
  returnWithRemote(player);
});

test('powered-only polling reconciles a missed fall, and distinct short pulses start exactly once', async t => {
  const world = globalThis.cctvTestWorld;
  const player = makePlayer(receiver.owner);
  player.location = receiver.pos;
  world.getAllPlayers = () => [player];
  const block = makeReceiverBlock();
  // Count preparation attempts through a missing selection page. No view or item changes.
  const warning = t.mock.method(console, 'warn', () => {});
  const program = {enabled:true, blocks:[{type:'wait',seconds:2}]};
  write(receiverKey, {...receiver, targets:{revision:28,pages:1}, program});
  for (let i = 0; i < 100; i++) recheckReceiverPower(block);
  assert.equal(block.reads, 0);
  globalThis.cctvTestSystem.tick(1);
  block.supply(15);
  await onPower({block, previousPowerLevel:0, powerLevel:15});
  await onPower({block, previousPowerLevel:0, powerLevel:15});
  await onPower({block, previousPowerLevel:15, powerLevel:8});
  assert.equal(warning.mock.callCount(), 1);
  globalThis.cctvTestSystem.tick(1);
  await onPower({block, previousPowerLevel:0, powerLevel:15}); // Brief low between scheduled checks.
  assert.equal(warning.mock.callCount(), 2);
  block.supply(0);
  recheckReceiverPower(block);
  assert.equal(block.reads, 1);
  assert.equal(block.permutation.getState(), false);
  recheckReceiverPower(block);
  assert.equal(block.reads, 1);
});

test('only acquired effects remain journalled across rejected commands and an in-progress FOV clear', () => {
  const player = makePlayer('camera-effect-ownership');
  beginRecovery(player, {});
  assert.equal(runProgramCommand(player,'attach_to_entity @e', () => false), false);
  assert.deepEqual(from(player.store, RECOVERY).pending, {});
  assert.equal(runProgramCommand(player,'fov_set 45', () => true), true);
  assert.equal(runProgramCommand(player,'fov_set 25', () => false), false);
  assert.equal(runProgramCommand(player,'fov_clear ease 3 in_out_sine', () => true), true);
  assert.deepEqual(from(player.store, RECOVERY_COPY).pending, {fov:true});
  assert.ok(recoverCamera(player));
  assert.equal(player.history.fovClears, 1);
  assert.equal(player.history.clears, 0);
});

test('only login recovery reinstates previously disabled camera input categories when Bedrock resets them', () => {
  for (const rejoin of [false, true]) {
    const player = makePlayer('input-login-' + rejoin);
    beginRecovery(player, {camera:true}, true);
    const record = from(player.store, RECOVERY);
    assert.equal(record.version, 3);
    assert.equal(record.inputPolicy,'preserve-disabled');
    assert.deepEqual(record.pending, {camera:true,'keepDisabled:6':true,'keepDisabled:5':true});
    lockMovement(player, 4);
    // In an uninterrupted session an external system may grant its own keys.
    // Bedrock also re-enables the same keys automatically at the next login.
    player.permissions.set(5, true);
    player.permissions.set(6, true);
    if (rejoin) forgetRecovery(player.id);
    player.setDynamicProperty(RECOVERY,'damaged at logout');
    assert.ok(recoverCamera(player));
    assert.equal(player.permissions.get(4), true);
    assert.equal(player.permissions.get(5), !rejoin);
    assert.equal(player.permissions.get(6), !rejoin);
    assert.equal(player.getDynamicProperty(RECOVERY_BACKUP), 'damaged at logout');
    assert.ok(!hasRecovery(player));
  }
});
