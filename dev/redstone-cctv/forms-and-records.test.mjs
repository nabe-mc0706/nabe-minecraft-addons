import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {register} from 'node:module';
import test from 'node:test';

const dimensionId = 'minecraft:overworld';
const store = new Map();
const queued = [];
const io = {scans:0, reads:[], rejectRead:'', rejectWrite:''};
const dimension = {
  id:dimensionId,
  getEntities:() => [],
  getBlock(pos) {
    return {typeId:pos.x === 0 ? 'cctv:receiver' : 'cctv:camera', location:pos, dimension,
      permutation:{getState:() => true}};
  },
};
const world = {
  afterEvents:{playerLeave:{subscribe() {}}, playerInventoryItemChange:{subscribe() {}}},
  getDimension:() => dimension,
  getDynamicPropertyIds() { io.scans++; return [...store.keys()]; },
  getDynamicProperty(key) {
    io.reads.push(key);
    if (io.rejectRead === key) throw Error('Read unavailable');
    return store.get(key);
  },
  setDynamicProperty(key, value) {
    if (io.rejectWrite === key) throw Error('Write unavailable');
    if (value === undefined) store.delete(key);
    else store.set(key, value);
  },
};
const system = {currentTick:0, run:fn => queued.push(fn), waitTicks:async () => {}};
class Form {
  buttons = [];
  fields = [];
  title(text) { this.heading = text; return this; }
  body(text) { this.description = text; return this; }
  button(label, texture) { this.buttons.push({label, texture}); return this; }
  dropdown(label, options, {defaultValueIndex}) { this.fields.push({label, initial:defaultValueIndex, options}); return this; }
  slider(label, min, max, {defaultValue}) { this.fields.push({label, initial:defaultValue, min, max}); return this; }
  textField(label, hint, {defaultValue}) { this.fields.push({label, initial:defaultValue, hint}); return this; }
  toggle(label, {defaultValue}) { this.fields.push({label, initial:defaultValue}); return this; }
  submitButton(label) { this.submit = label; return this; }
  show(player) { return player.respond(this); }
}

globalThis.cctvFormHost = {world, system, Form};
const moduleUrl = source => 'data:text/javascript,' + encodeURIComponent(source);
const moduleMap = {
  '@minecraft/server': moduleUrl([
    'export const {world,system} = globalThis.cctvFormHost;',
    "export const GameMode={Spectator:'spectator'}, InputPermissionCategory={LateralMovement:2,Jump:3,Sneak:4};",
    "export const HudElement={Crosshair:1}, HudVisibility={Hide:0,Reset:1}, ButtonState={}, InputButton={}, EasingType={}, InputMode={KeyboardAndMouse:'keyboard'};",
    'export class ItemStack {}',
  ].join('\n')),
  '@minecraft/server-ui': moduleUrl('export const {Form:ActionFormData,Form:ModalFormData}=globalThis.cctvFormHost; export const FormCancelationReason={UserBusy:1}, uiManager={};'),
};
register(moduleUrl('const modules=' + JSON.stringify(moduleMap) + '; export function resolve(id,ctx,next) { return modules[id] ? {url:modules[id],shortCircuit:true} : next(id,ctx); }'), import.meta.url);
const base = new URL('../../addons/redstone-cctv/', import.meta.url);
const load = path => import(new URL('BP/scripts/' + path + '.js', base));
const ui = name => JSON.parse(readFileSync(new URL('RP/ui/' + name + '.json', base), 'utf8'));
const {receiverListForm, decodeReceiverAction, INTERVAL_STEPS, CAMERAS_PER_PAGE} = await load('receiver/list');
const {CAMERA_DESIGNS} = await load('camera/appearance');
const {designStudio, DESIGN_ACTIONS} = await load('camera/menu');
const {PALETTE_ACTIONS, MC_ACTIONS, openRgbColorPicker} = await load('ui/makecode-ui');
const {RGB_GRID, QUICK_RGB_SWATCHES, CAMERA_SWITCH_PRESETS, PRISON_TEMPLATES, PROGRAM_FADE_PRESETS, getReceiverProgram} = await load('camera/program');
const {receiverFadeColor, receiverFadeRgb} = await load('receiver/fade-colors');
const {registerComponents} = await load('runtime/blocks');
const {read, write, records, invalidateRecord, PFX, RPFX} = await load('storage/records');
const {migrateWorldRecords} = await load('storage/migration');
const {saveTargets, readTargets} = await load('receiver/targets');
const {selectCamera} = await load('receiver/monitor');

const rxKey = RPFX + dimensionId + ':0:64:0';
const camKey = id => PFX + dimensionId + ':' + id + ':64:0';
const camera = id => ({id, owner:'owner', dim:dimensionId, pos:{x:id,y:64,z:0}, pitch:0, yaw:0});
const receiver = {owner:'owner', dim:dimensionId, pos:{x:0,y:64,z:0}, cameraId:1, mode:0, seconds:13, interval:7, multiView:true};
function resetWorld() {
  store.clear();
  io.rejectRead = io.rejectWrite = '';
  io.reads = [];
  io.scans = 0;
  system.currentTick += 201;
}

function actor(steps = []) {
  const props = new Map();
  return {
    id:'owner', dimension, isValid:true, isSneaking:false, location:{x:0,y:64,z:0},
    inputInfo:{lastInputModeUsed:'touch'}, messages:[], steps,
    getDynamicProperty:key => props.get(key),
    setDynamicProperty:(key,value) => value === undefined ? props.delete(key) : props.set(key,value),
    sendMessage(text) { this.messages.push(text); },
    onScreenDisplay:{getHiddenHudElements:() => [], setHudVisibility() {}}, playSound() {},
    respond(form) {
      assert.ok(steps.length, 'Unexpected form ' + form.heading);
      return steps.shift()(form);
    },
  };
}
const choose = label => form => {
  const selection = form.buttons.findIndex(b => typeof b.label === 'string' && b.label.includes(label));
  assert.notEqual(selection, -1, form.heading + ' has no button named ' + label);
  return {selection};
};

// Bedrock maps a grid position to the zero-based server button in row-major order.
function gridSlots(control, path = '', columns = 0) {
  const found = new Map();
  if (control.grid_position) {
    const [x,y] = control.grid_position;
    assert.ok(columns > x && x >= 0 && y >= 0, path);
    found.set(path, x + y * columns);
  }
  for (const row of control.controls ?? []) {
    for (const [name, child] of Object.entries(row)) {
      const key = path + '/' + name.split('@')[0];
      for (const pair of gridSlots(child, key, control.grid_dimensions?.[0] ?? columns)) found.set(...pair);
    }
  }
  return found;
}

test('native monitor buttons submit the BP action, patrol state, interval and all 32 camera rows', () => {
  resetWorld();
  const rp = ui('cctv_receiver');
  const slots = gridSlots(rp.receiver_gallery);
  const all = Array.from({length:CAMERAS_PER_PAGE}, (_, i) => camera(i + 1));
  const form = receiverListForm(all, all[0], new Set([1,2]), true, undefined, undefined, 1, 100, 2, receiver);
  const groups = {save:'save', watch:'watch', design:'design_button', previous:'page_navigation/previous', next:'page_navigation/next', program:'program_button'};
  const markers = {save:'S', watch:'W', design:'D', previous:'P', next:'N', program:'C'};
  for (const [action, control] of Object.entries(groups)) {
    const seen = new Set();
    for (const [path, slot] of slots) {
      if (!path.startsWith('/window/' + control + '/encoded_hits/')) continue;
      const state = /\/m_(on|off)\/.*\/hi_(\d+)\//.exec(path);
      assert.ok(state, path);
      assert.deepEqual(decodeReceiverAction(slot), {action, multiView:state[1] === 'on', interval:INTERVAL_STEPS[Number(state[2])]});
      assert.equal(form.buttons[slot].label, markers[action]);
      seen.add(slot);
    }
    assert.equal(seen.size, 12, action);
  }
  assert.equal(form.buttons.length, 78 + CAMERAS_PER_PAGE * 3);
  for (const [i, c] of all.entries()) {
    for (const [column, role] of ['photo','name','check'].entries()) {
      const index = 78 + 3 * i + column;
      assert.deepEqual(decodeReceiverAction(index), {action:'camera',cameraIndex:i,column:role});
      const tag = form.buttons[index].label.slice(0, 4);
      assert.ok(rp['gallery_' + role].bindings.some(b => b.source_property_name?.includes(tag)), 'row ' + c.id + ' ' + role);
    }
  }
  const settings = slots.get('/window/settings/grid/item');
  assert.equal(decodeReceiverAction(settings).action, 'settings');
  assert.match(form.buttons[settings].label, /受信機の設定/);
  assert.equal(slots.get('/window/viewport/saved_image/item'), settings);
  assert.match(form.buttons[settings].label, /§r§f§f§r/);
  assert.equal(slots.get('/window/design_button/disabled_overlay/meta_grid/item'), 30);
  assert.equal(decodeReceiverAction(slots.get('/window/cancel/item')).action, 'cancel');
  for (const bad of [-1, 6.1, form.buttons.length, NaN, undefined]) assert.equal(decodeReceiverAction(bad).action, 'none');
});

test('the native design grid applies its selected tile and its back and target controls match the form', async () => {
  resetWorld();
  const slots = gridSlots(ui('cctv_design').cctv_design_studio);
  write(camKey(1), camera(1));
  for (const [path, slot] of slots) {
    const match = /\/apply_i(\d+)\//.exec(path);
    if (match) assert.equal(slot, Number(match[1]), path);
  }
  const target = slots.get('/target_switch/grid/cell');
  const back = slots.get('/back_button/grid/cell');
  assert.deepEqual({back,target}, DESIGN_ACTIONS);
  const finalDesign = CAMERA_DESIGNS.at(-1);
  const actor1 = actor([
    form => { assert.deepEqual(form.buttons.slice(0,-2).map(b => b.label), CAMERA_DESIGNS.map(d => d.label)); return {selection:target}; },
    choose('すべてのカメラ'),
    form => { assert.equal(form.buttons[back].label, '戻る'); return {selection:back}; },
  ]);
  assert.equal(await designStudio(actor1), 'back');
  assert.equal(read(camKey(1)).finish, 'white');
  const applied = actor([choose(finalDesign.label)]);
  assert.equal(await designStudio(applied), 'applied');
  assert.equal(read(camKey(1)).finish, finalDesign.id);
});

test('every palette control maps to the intended RGB channel or action, including numeric entry and cancel', async () => {
  const slots = gridSlots(ui('cctv_palette').cctv_rgb_picker);
  const slot = name => slots.get('/' + name + '/grid/cell');
  for (let i = 0; i < RGB_GRID.length; i++) assert.equal(slot('point_' + i), i);
  for (let i = 0; i < QUICK_RGB_SWATCHES.length; i++) assert.equal(slot('sample_' + i), PALETTE_ACTIONS.swatches + i);
  for (let i = 0; i < 3; i++) {
    assert.equal(slot('minus_' + i), PALETTE_ACTIONS.adjustments + 2*i);
    assert.equal(slot('plus_' + i), PALETTE_ACTIONS.adjustments + 2*i + 1);
  }
  for (const name of ['numbers','done','back']) assert.equal(slot(name), PALETTE_ACTIONS[name]);
  const pick = (start, steps) => openRgbColorPicker(actor(steps), start, true, (p,f) => f.show(p), () => true);
  for (const [i, swatch] of QUICK_RGB_SWATCHES.entries()) {
    const picked = await pick(undefined, [() => ({selection:slot('sample_' + i)}), choose('この色に決定')]);
    assert.deepEqual([picked.r, picked.g, picked.b], [swatch.r, swatch.g, swatch.b]);
  }
  const adjusted = await pick({r:12,g:200,b:245}, [() => ({selection:slot('minus_0')}), () => ({selection:slot('plus_1')}),
    () => ({selection:slot('plus_2')}), choose('この色に決定')]);
  assert.deepEqual(adjusted, {r:0,g:215,b:255,colorId:'custom'});
  const entered = await pick(undefined, [choose('数値を入力'), () => ({formValues:['20','38','78']}), choose('この色に決定')]);
  assert.deepEqual(entered, {r:20,g:38,b:78,colorId:'blue'});
  assert.equal(await pick(undefined, [choose('戻る')]), undefined);
});

test('studio controls retain their native slots and both saved color formats retain their original channels', () => {
  const slots = gridSlots(ui('cctv_studio').cctv_makecode_studio);
  const expected = {examples:'templates', language:'toggleKanji', end_rules:'exitRules', run:'testPlay', save:'saveAndClose', clear:'clearAll',
    back:'back', remove:'trashDrop', cancel:'cancelGrab', append:'bottomDropSlot', previous:'previous', next:'next', drag:'drag', shelf:'shelf', category_hud:'hudCategory'};
  for (const [control, action] of Object.entries(expected)) assert.equal(slots.get('/' + control + '/grid/cell'), MC_ACTIONS[action]);
  for (const [i, name] of ['camera','fade','zoom','wait','target','offset','reset'].entries()) {
    assert.equal(slots.get('/category_' + name + '/grid/cell'), MC_ACTIONS.categories + i);
  }
  for (let i = 0; i < 6; i++) assert.equal(slots.get('/choice_' + i + '/grid/cell'), MC_ACTIONS.flyoutStart + i);
  for (let i = 0; i < 4; i++) for (const [field, name] of ['step','field1','field2','insert'].entries()) {
    assert.equal(slots.get('/' + name + '_' + i + '/grid/cell'), MC_ACTIONS.firstBlockSlot + MC_ACTIONS.slotsPerBlock*i + field);
  }
  const expectedRgb = [[0,0,0],[255,255,255],[26,38,51]];
  for (const [color, rgb] of expectedRgb.entries()) {
    assert.deepEqual(receiverFadeRgb(receiverFadeColor(color)), rgb);
    const fade = getReceiverProgram({...receiver, color, transition:1}, 1).blocks.find(b => b.type === 'fade');
    assert.deepEqual([fade.r,fade.g,fade.b], rgb);
  }
  assert.deepEqual(receiverFadeColor(2).api, {red:0.1,green:0.15,blue:0.2});
  const preset = PROGRAM_FADE_PRESETS.find(p => p.id === 'blue');
  assert.deepEqual([preset.r,preset.g,preset.b], [20,38,78]);
  const saved = getReceiverProgram({...receiver, mode:1, program:{blocks:[{type:'zoom', mode:'clear'},{type:'target', mode:'detach'}]}},1);
  assert.deepEqual(saved.blocks.filter(b => b.mode).map(b => b.mode), ['clear','detach']);
  assert.equal(getReceiverProgram({...receiver,mode:1}, 1).exit.cancelPowerOff, true);
});

test('interacting with a receiver opens details and effects, saves the return condition and preserves the exact custom interval', async () => {
  resetWorld();
  const originalProgram = {enabled:false, blocks:[{type:'zoom',mode:'clear'}], extension:'作者の記録'};
  write(rxKey, {...receiver, program:originalProgram});
  write(camKey(1), camera(1));
  const player = actor([
    choose('受信機の設定'), choose('詳細設定'),
    form => {
      assert.match(form.heading, /受信機の詳細設定/);
      const formValues = form.fields.map(field => field.initial);
      const returnRule = form.fields.findIndex(f => f.label.includes('戻るタイミング'));
      const interval = form.fields.findIndex(f => f.label.includes('切替の間隔'));
      assert.equal(form.fields[returnRule].options[1], '信号が切れたとき（最長120秒）');
      formValues[returnRule] = 1;
      formValues[interval] = 9;
      return {formValues};
    },
    choose('演出プログラムを選ぶ'), form => {
      assert.equal(form.buttons.length, CAMERA_SWITCH_PRESETS.length + PRISON_TEMPLATES.length + 1);
      return {selection:0};
    },
    choose('演出プログラムを選ぶ'), form => {
      assert.equal(read(rxKey).program.enabled, true);
      return choose('まえに もどす')(form);
    },
    choose('監視モニターに戻る'), form => {
      // The monitor displays the nearest preset (10s) for the saved custom value (9s).
      assert.match(form.heading, /§i3§r/);
      return {selection:6 + INTERVAL_STEPS.length + 3};
    },
  ]);
  const registered = new Map();
  registerComponents({blockComponentRegistry:{registerCustomComponent:(key, value) => registered.set(key,value)},
    itemComponentRegistry:{registerCustomComponent() {}}});
  registered.get('cctv:receiver_interact').onPlayerInteract({block:dimension.getBlock(receiver.pos), player});
  await queued.shift()();
  assert.equal(player.steps.length, 0);
  assert.equal(read(rxKey).mode, 1);
  assert.equal(read(rxKey).interval, 9);
  assert.deepEqual(read(rxKey).program, originalProgram);
  assert.equal(player.getDynamicProperty('cctv:receiver_list_hud'), undefined);
});

test('an open monitor refreshes a concurrently replaced selection and cannot re-create a deleted receiver', async () => {
  resetWorld();
  write(rxKey, receiver);
  write(camKey(1), camera(1));
  write(camKey(2), camera(2));
  const player = actor([
    () => { saveTargets(rxKey, read(rxKey), [2], write); return {selection:14}; },
    form => { assert.match(form.description, /選択 1/); return {selection:0}; },
  ]);
  await selectCamera(player, rxKey);
  assert.match(player.messages.join(' '), /最新のチェック/);
  assert.deepEqual(readTargets(rxKey, read(rxKey)), [2]);
  const afterDeletion = actor([() => { write(rxKey, undefined); return {selection:14}; }]);
  await selectCamera(afterDeletion, rxKey);
  assert.equal(read(rxKey), undefined);
});

test('the record index avoids repeated property I/O, retries failures and preserves new writes, deletions and unknown schemas', () => {
  resetWorld();
  const count = 96;
  for (let id=1; id<=count; id++) store.set(camKey(id), JSON.stringify({...camera(id), detail:{nested:[id]}}));
  store.set('other:entry', 42);
  store.set(rxKey, JSON.stringify(receiver));
  const first = records(PFX);
  assert.equal(first.length, count);
  assert.equal(io.scans, 1);
  assert.equal(io.reads.length, count);
  first[0].detail.nested[0] = 999;
  const next = records(PFX);
  assert.equal(next[0].detail.nested[0], 1);
  assert.equal(records(RPFX).length, 1);
  assert.equal(io.scans, 1);
  assert.equal(io.reads.length, count + 1);
  io.reads = [];
  write(camKey(1), {...camera(1), name:'変更'});
  const updated = records(PFX);
  assert.equal(updated.find(c => c.id === 1).name, '変更');
  assert.deepEqual(io.reads, [camKey(1), camKey(1)]);
  io.rejectWrite = camKey(1);
  assert.throws(() => write(camKey(1), undefined), /unavailable/);
  io.rejectWrite = '';
  io.rejectRead = camKey(1);
  assert.equal(records(PFX).length, count - 1);
  io.rejectRead = '';
  assert.equal(records(PFX).length, count);
  write(camKey(2), undefined);
  assert.ok(!records(PFX).some(c => c.id === 2));
  const future = JSON.stringify({...camera(3),schemaVersion:9});
  store.set(camKey(3), future);
  assert.throws(() => write(camKey(3), undefined), /Unknown/);
  assert.ok(!records(PFX).some(c => c.id === 3));
  assert.equal(store.get(camKey(3)), future);
  store.set(camKey(200), JSON.stringify(camera(200)));
  system.currentTick += 200;
  assert.ok(records(PFX).some(c => c.id === 200));
  assert.equal(io.scans, 2);
});

test('a yielding migration invalidates only the touched keys and keeps intervening changes and deletions', () => {
  resetWorld();
  store.set(camKey(1), JSON.stringify(camera(1)));
  store.set(camKey(2), JSON.stringify(camera(2)));
  store.set(rxKey, JSON.stringify(receiver));
  records(PFX);
  const errors = [];
  const job = migrateWorldRecords(world, (key, error) => errors.push([key,error]), invalidateRecord);
  assert.equal(job.next().done, false);
  store.delete(camKey(2));
  store.set(rxKey, JSON.stringify({...receiver, mode:1, interval:11}));
  for (const _step of job) { /* advance through the remaining keys */ }
  io.reads = [];
  assert.deepEqual(records(PFX).map(c => c.id), [1]);
  assert.deepEqual(records(RPFX).map(r => [r.mode,r.interval]), [[1,11]]);
  assert.deepEqual(errors, []);
  assert.equal(io.scans, 2);
});
