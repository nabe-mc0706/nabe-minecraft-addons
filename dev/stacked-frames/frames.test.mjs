import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';

// The mocks implement only the native operations invoked by the shipped pack.
// Vanilla map pixels and disk persistence are checked separately in Bedrock.
class ItemStack {
    constructor(typeId, amount = 1) { this.typeId = typeId; this.amount = amount; }
    clone() { return Object.assign(new ItemStack(this.typeId), structuredClone(this)); }
    getComponent() { return undefined; }
}

class Inventory {
    constructor(size, items = []) { this.size = size; this.slots = Array.from({ length: size }, (_, i) => items[i]); }
    getItem(i) { return this.slots[i]; }
    setItem(i, item) { this.slots[i] = item; }
    getSlot(i) {
        return { getItem: () => this.getItem(i), get amount() { return this.getItem()?.amount; }, setItem: item => this.setItem(i, item) };
    }
    moveItem(from, to, other) {
        assert.ok(this.getItem(from));
        assert.ok(Number.isInteger(to) && !other.getItem(to));
        other.setItem(to, this.getItem(from));
        this.setItem(from, undefined);
    }
}

class Actor {
    constructor(id, typeId, dimension, location, inventory = new Inventory(1)) {
        Object.assign(this, { id, typeId, dimension, location, inventory, isValid: true, nameTag: '' });
        this.dynamic = new Map(); this.properties = new Map(); this.events = [];
        dimension.actors.push(this);
    }
    getDynamicProperty(key) { return this.dynamic.get(key); }
    setDynamicProperty(key, value) { if (value === undefined) this.dynamic.delete(key); else this.dynamic.set(key, value); }
    getProperty(key) { return this.properties.get(key); }
    setProperty(key, value) { this.properties.set(key, value); }
    getComponent(key) { if (key === 'minecraft:inventory') return { container: this.inventory }; }
    triggerEvent(name) { this.events.push(name); }
    setRotation() {}
    remove() { this.isValid = false; }
}

class Permutation {
    constructor(id, states = {}) { this.type = { id }; this.states = states; }
    getState(key) { return this.states[key]; }
    withState(key, value) { return new Permutation(this.type.id, {...this.states, [key]:value}); }
    static resolve(id, states) { return new Permutation(id, states); }
}

const keyOf = ({x, y, z}) => [x, y, z].join(',');
class Dimension {
    constructor(id) { this.id = id; this.blocks = new Map(); this.actors = []; this.loaded = true; }
    getBlock(location) {
        const key = keyOf(location);
        if (!this.loaded) return;
        if (!this.blocks.has(key)) {
            const block = {
                dimension: this, location, permutation: new Permutation('minecraft:air'),
                get typeId() { return this.permutation.type.id; }, get isAir() { return this.typeId === 'minecraft:air'; },
                get isLiquid() { return this.typeId === 'minecraft:water'; },
                setType(type) { this.permutation = new Permutation(type); }, setPermutation(value) { this.permutation = value; },
                center() { return {x:location.x + 0.5, y:location.y + 0.5, z:location.z + 0.5}; },
                isLiquidBlocking() { return !this.isAir && !this.isLiquid; }, getLightLevel() { return 15; },
                getRedstonePower() { return this.typeId === 'minecraft:redstone_wire' ? 4 : 0; },
            };
            this.blocks.set(key, block);
        }
        return this.blocks.get(key);
    }
    isChunkLoaded() { return this.loaded; }
    getPlayers() { return this.actors.filter(a => a.typeId === 'minecraft:player'); }
    get heightRange() { return {min:-64,max:320}; }
    containsBlock() { return false; }
    setBlockType(location, type) { this.getBlock(location).setType(type); }
    setBlockPermutation(location, perm) { this.getBlock(location).setPermutation(perm); }
    getEntities({type, location, maxDistance}) {
        return this.actors.filter(actor => actor.isValid && actor.typeId === type && (!location ||
            Math.hypot(actor.location.x - location.x, actor.location.y - location.y, actor.location.z - location.z) <= maxDistance));
    }
    spawnEntity(type, location, options) {
        const actor = new Actor(`${this.id}-${this.actors.length}`, type, this, location);
        if (options.spawnEvent) actor.triggerEvent(options.spawnEvent);
        return actor;
    }
}

function signals() {
    const handlers = new Map();
    return new Proxy({}, {get(_, key) {
        if (!handlers.has(key)) handlers.set(key, []);
        const group = handlers.get(key);
        return {subscribe(fn) { group.push(fn); }, emit(e) { for (const fn of group) fn(e); }};
    }});
}
const intervals = [], queue = [], properties = new Map(), dimensions = new Map();
const system = {
    currentTick: 0, run: fn => queue.push(fn), runTimeout: fn => queue.push(fn),
    runInterval(fn, period) { intervals.push({ fn, period }); },
};
function nextTick() { system.currentTick++; for (const fn of queue.splice(0)) fn(); }
const world = {
    beforeEvents: signals(), afterEvents: signals(), gameRules: {doEntityDrops: true},
    structureManager: {
        getWorldStructureIds: () => [],
        createFromWorld(_, dim, cell) { return dim.getBlock(cell); },
        place(template, dim, cell) { const block = dim.getBlock(cell); block.setPermutation(template.permutation); block.getItemStack = template.getItemStack; },
        delete() {},
    },
    getDynamicProperty: key => properties.get(key),
    setDynamicProperty(key, value) { if (value === undefined) properties.delete(key); else properties.set(key, value); },
    getEntity(id) { for (const d of dimensions.values()) { const a = d.actors.find(e => e.id === id && e.isValid); if (a) return a; } },
    getDimension(id) { if (!dimensions.has(id)) dimensions.set(id, new Dimension(id)); return dimensions.get(id); },
};
class Player extends Actor {
    constructor(id, dimension, items = [], size = 9) {
        super(id, 'minecraft:player', dimension, {x:0.5,y:8,z:0.5}, new Inventory(size, items));
        this.messages = []; this.selectedSlotIndex = 0; this.playerPermissionLevel = 'member'; this.isSneaking = false;
        this.onScreenDisplay = {setActionBar: msg => this.messages.push(msg)};
    }
    getGameMode() { return 'survival'; }
    sendMessage(msg) { this.messages.push(msg); }
    getEntitiesFromViewDirection() { return this.aim ? [{entity:this.aim}] : []; }
}
const api = {
    world, system, ItemStack, BlockPermutation: Permutation, Player, LiquidType:{Water:'water'}, EquipmentSlot:{Mainhand:'mainhand'},
    Direction:{North:'North',South:'South',Up:'Up',Down:'Down',East:'East',West:'West'}, GameMode:{Survival:'survival',Creative:'creative'},
    PlayerPermissionLevel:{Member:'member',Operator:'operator'}, BlockVolume:class {}, StructureSaveMode:{Memory:'memory'},
};
globalThis.stackedFramesTestApi = api;
const toUrl = code => 'data:text/javascript,' + encodeURIComponent(code);
const moduleUrl = toUrl(`export const {${Object.keys(api).join(',')}} = globalThis.stackedFramesTestApi;`);
register(toUrl(`export function resolve(id, context, next) { return id === '@minecraft/server' ? {url:${JSON.stringify(moduleUrl)},shortCircuit:true} : next(id,context); }`), import.meta.url);
const dir = '../../addons/stacked-frames/BP/scripts/';
const {packFrame, PACKING, PLACED_BY} = await import(dir + 'frame-recovery.js');
const {occupiesCell} = await import(dir + 'frame-surfaces.js');
const {recoverNearbyFrames} = await import(dir + 'main.js');

const FRAME = 'wallframe:frame', HOLDER = 'wallframe:item_display', NATIVE = 'minecraft:frame', GLOW = 'minecraft:glow_frame';
function decorated() {
    return Object.assign(new ItemStack('minecraft:diamond_sword'), {nameTag:'展示の剣', lore:['一行目','二行目'], damage:137, enchantments:[{id:'sharpness',level:4}], custom:{edition:2}});
}
function customFrame(dim, id, where, owner, item) {
    const frame = new Actor(id, FRAME, dim, where, new Inventory(1, [item]));
    frame.setDynamicProperty(PLACED_BY, owner);
    return frame;
}

// Native container moves are indivisible in this fixture. Fail both before and after each
// script operation, then continue from the saved properties, private slot and player slots.
test('every persistent recovery stage resumes without duplicating the display or the glow frame', () => {
    for (const failAt of ['recipient', 'contents', 'move-display', 'prepare', 'create-frame', 'frame', 'move-frame', 'remove']) {
        for (const after of [false, true]) {
            const context = new Dimension('retry');
            const frame = customFrame(context, 'retry-frame', {x:0,y:0,z:0}, undefined, decorated());
            const dst = new Inventory(2);
            const intercept = (label, fn) => {
                if (label === failAt && !after) throw new Error('pause');
                fn();
                if (label === failAt && after) throw new Error('pause');
            };
            const nativeSet = frame.setDynamicProperty.bind(frame);
            frame.setDynamicProperty = (key, value) => intercept(key === PACKING ? value : 'recipient', () => nativeSet(key, value));
            const nativeMove = frame.inventory.moveItem.bind(frame.inventory);
            frame.inventory.moveItem = (from, to, dest) => intercept(frame.inventory.getItem(0).typeId === GLOW ? 'move-frame' : 'move-display', () => nativeMove(from, to, dest));
            const nativeSlot = frame.inventory.setItem.bind(frame.inventory);
            frame.inventory.setItem = (i, item) => item?.typeId === GLOW ? intercept('create-frame', () => nativeSlot(i, item)) : nativeSlot(i, item);
            assert.throws(() => packFrame(frame, dst, 'owner', GLOW, e => intercept('remove', () => e.remove())), /pause/);
            const restored = customFrame(context, 'restored', frame.location, undefined, frame.inventory.getItem(0));
            restored.dynamic = new Map(frame.dynamic);
            const restoredDst = new Inventory(2, dst.slots);
            if (frame.isValid) assert.equal(packFrame(restored, restoredDst, 'owner', GLOW, e => e.remove()), 'recovered');
            assert.deepEqual(restoredDst.slots, [decorated(), new ItemStack(GLOW)], `${failAt} after=${after}`);
        }
    }
});

test('a full inventory and a second player preserve every authoritative item in place', () => {
    const dim = new Dimension('full');
    const frame = customFrame(dim,'f',{x:0,y:0,z:0},'owner',decorated());
    const inventory = new Inventory(1);
    assert.equal(packFrame(frame,inventory,'intruder',NATIVE,()=>assert.fail()), 'denied');
    assert.equal(packFrame(frame,inventory,'owner',NATIVE,()=>assert.fail()), 'full');
    assert.equal(frame.getDynamicProperty(PACKING), undefined);
    assert.deepEqual(frame.inventory.getItem(0), decorated());
    assert.deepEqual(inventory.slots,[undefined]);
});

test('only owned loaded frames in range are packed as a group; an unclaimed legacy frame requires direct selection', () => {
    const dim = world.getDimension('scope');
    const p = new Player('builder', dim, [new ItemStack('minecraft:shears')]);
    const where = dx => ({...p.location, x:p.location.x + dx});
    const target = customFrame(dim,'target',where(1),p.id,decorated());
    const second = customFrame(dim,'second',where(8),p.id);
    const far = customFrame(dim,'far',where(8.01),p.id);
    const foreign = customFrame(dim,'foreign',where(1),'another');
    const otherWorld = customFrame(world.getDimension('other'),'other-world',where(0),p.id);
    const legacy1 = customFrame(dim,'old-1',where(2),undefined,new ItemStack(GLOW));
    const legacy2 = customFrame(dim,'old-2',where(2),undefined);
    assert.equal(recoverNearbyFrames(p,foreign).denied,1);
    assert.equal(recoverNearbyFrames(p,target).recovered,2);
    assert.equal(recoverNearbyFrames(p,target).recovered,0);
    assert.equal(second.isValid,false);
    assert.equal(recoverNearbyFrames(p,legacy1).legacy,true);
    assert.deepEqual([legacy2,far,foreign,otherWorld].map(f=>f.isValid),[true,true,true,true]);
    assert.equal(p.inventory.slots.filter(i=>i?.typeId===NATIVE).length,3);
    assert.equal(p.inventory.slots.filter(i=>i?.typeId===GLOW).length,1);
    assert.deepEqual(p.inventory.slots.find(i=>i?.typeId==='minecraft:diamond_sword'),decorated());
    assert.ok(p.messages.some(msg=>msg.includes('遠くの場所や別の次元')));
});

function blockUse(player, block, item = player.inventory.getItem(player.selectedSlotIndex)) {
    const event = {player,block,itemStack:item,blockFace:'North',faceLocation:{x:0.5,y:0.5,z:0},isFirstEvent:true,cancel:false};
    world.beforeEvents.playerInteractWithBlock.emit(event); nextTick();
    return event;
}
function entityUse(player, frame) {
    player.aim = frame;
    const event = {player,target:frame,itemStack:player.inventory.getItem(player.selectedSlotIndex),cancel:false};
    world.beforeEvents.playerInteractWithEntity.emit(event); nextTick();
    return event;
}
function sweep(period) { for (const timer of intervals.filter(t => t.period === period)) timer.fn(); nextTick(); }

// This test deliberately gives the original frame separate pick-block and data-bearing stacks.
test('without any opt-in, old probes are cleaned on chunk load and existing exhibits remain; a brush converts one explicitly selected exhibit', () => {
    const journal = 'wallframe:rotation_probes';
    const dim = world.getDimension('brush'), old = world.getDimension('old-probe');
    const record = {dimension:old.id,position:{x:5,y:100,z:5},normal:{x:0,y:0,z:-1},type:NATIVE};
    const marker = old.getBlock({x:7,y:100,z:7}); marker.setType('minecraft:structure_void');
    const copy = old.getBlock(record.position); copy.setType(NATIVE);
    const unknown = {futureFormat:2};
    properties.set(journal,JSON.stringify([unknown,record])); old.loaded = false;
    const player = new Player('restorer',dim);
    const native = dim.getBlock({x:0,y:8,z:0});
    native.setPermutation(new Permutation(NATIVE,{facing_direction:2}));
    const selected = decorated(); native.getItemStack = (_, data) => data ? selected : new ItemStack(selected.typeId);
    dim.getBlock({x:0,y:8,z:1}).setType('minecraft:stone');
    world.afterEvents.worldLoad.emit(); sweep(20);
    assert.equal(copy.typeId,NATIVE);
    old.loaded = true; sweep(20);
    assert.equal(marker.isAir,true); assert.equal(copy.isAir,true);
    assert.deepEqual(JSON.parse(properties.get(journal)),[unknown]);
    const brush = new ItemStack('minecraft:brush');
    assert.equal(blockUse(player,native,brush).cancel,false);
    player.isSneaking = true;
    assert.equal(blockUse(player,native,new ItemStack('minecraft:stick')).cancel,false);
    assert.equal(native.typeId,NATIVE);
    const protectedMap = dim.getBlock({x:1,y:8,z:0}); protectedMap.setPermutation(new Permutation(NATIVE,{facing_direction:2,item_frame_map_bit:true}));
    assert.equal(blockUse(player,protectedMap,brush).cancel,true);
    assert.equal(protectedMap.typeId,NATIVE);
    assert.equal(blockUse(player,native,brush).cancel,true); nextTick();
    const [migrated] = dim.getEntities({type:FRAME});
    assert.equal(native.isAir,true); assert.equal(migrated.getDynamicProperty(PLACED_BY),player.id);
    assert.equal(migrated.getProperty('wallframe:rotation'),3); assert.deepEqual(migrated.inventory.getItem(0),selected);
    assert.deepEqual(JSON.parse(properties.get(journal)),[unknown]); assert.equal(protectedMap.typeId,NATIVE);
});

test('hotbar contents, a selected map and looking preserve the custom frame; explicit use prepares a native surface and leaves the second use to Bedrock', () => {
    const dim = world.getDimension('overworld');
    const originalMap = Object.assign(new ItemStack('minecraft:filled_map'),{worldMapId:'9876543210123'});
    const player = new Player('cartographer',dim,[new ItemStack(NATIVE),originalMap]);
    const support = dim.getBlock({x:8,y:8,z:1}); support.setType('minecraft:stone');
    const surface = dim.getBlock({x:8,y:8,z:0});
    assert.equal(blockUse(player,support).cancel,true);
    const [frame] = dim.getEntities({type:FRAME});
    assert.ok(frame); assert.equal(surface.isAir,true); assert.equal(frame.getDynamicProperty(PLACED_BY),player.id);
    player.selectedSlotIndex = 1; player.aim = frame;
    world.afterEvents.playerHotbarSelectedSlotChange.emit({player});
    world.afterEvents.playerInventoryItemChange.emit({player,slot:1,itemStack:originalMap});
    for (let i = 0; i < 7; i++) { sweep(4); sweep(5); }
    assert.ok(frame.isValid && surface.isAir);
    assert.equal(entityUse(player,frame).cancel,true);
    assert.equal(frame.isValid,false); assert.equal(surface.typeId,NATIVE); assert.equal(surface.permutation.getState('facing_direction'),2);
    assert.equal(player.inventory.getItem(1),originalMap); assert.ok(player.messages.some(line=>line.includes('もう一度')));
    assert.equal(blockUse(player,surface).cancel,false);
});

test('missing mount is recovered from geometry, damaged displays remain selectable, and real items survive a disabled entity-drop rule', () => {
    const dim = world.getDimension('overworld');
    const support = dim.getBlock({x:0,y:12,z:1}); support.setType('minecraft:stone');
    const expected = customFrame(dim,'fixable',{x:0.5,y:12.18,z:1.025},undefined,decorated());
    expected.setProperty('wallframe:face','up');
    world.afterEvents.playerBreakBlock.emit({block:support});
    assert.equal(expected.getDynamicProperty('wallframe:mount'),'north');
    assert.equal(expected.getProperty('wallframe:face'),'north'); assert.deepEqual(expected.inventory.getItem(0),decorated());
    const damaged = customFrame(dim,'displaced',{x:3.5,y:8.5,z:0.5},undefined,decorated());
    world.gameRules.doEntityDrops = false;
    world.afterEvents.playerBreakBlock.emit({block:dim.getBlock({x:3,y:8,z:0})});
    assert.equal(damaged.getDynamicProperty('wallframe:needs_recovery'),true);
    assert.ok(damaged.events.includes('wallframe:hitbox_north')); assert.deepEqual(damaged.inventory.getItem(0),decorated());
    const player = new Player('rescue',dim,[new ItemStack('minecraft:shears')]); player.isSneaking = true;
    assert.equal(entityUse(player,damaged).cancel,true);
    assert.equal(damaged.isValid,false); assert.deepEqual(player.inventory.getItem(1),decorated());
    assert.equal(player.inventory.getItem(2).typeId,NATIVE); world.gameRules.doEntityDrops = true;
});

test('an orphan visual is retired without producing a copy of the real item', () => {
    const dim = world.getDimension('overworld');
    const holder = new Actor('visual',HOLDER,dim,{x:3,y:9,z:2});
    holder.setDynamicProperty('wallframe:owner_id','missing'); holder.setProperty('wallframe:face','north');
    for (let i=0;i<6;i++) sweep(5);
    assert.equal(holder.isValid,false);
});

test('double slabs occupy their cell, single slabs and signs accept overlays, unknown blocks use their own liquid behavior', () => {
    const cases = {
        'minecraft:double_stone_block_slab3':true, 'minecraft:oak_double_slab':true, 'minecraft:cut_copper_slab_double':true,
        'minecraft:stone_block_slab3':false, 'minecraft:future_wood_stairs':false, 'minecraft:oak_hanging_sign':false,
        'minecraft:wall_sign':false, 'minecraft:sign':false,'minecraft:standing_banner':false,
        'minecraft:stone_button':false, 'minecraft:glass_pane':false, 'minecraft:ice':true, 'minecraft:oak_leaves':true,
    };
    for (const [typeId,expected] of Object.entries(cases)) {
        assert.equal(occupiesCell({typeId,isLiquidBlocking(){assert.fail(typeId);}}),expected,typeId);
    }
    for (const defaultValue of [false,true]) {
        assert.equal(occupiesCell({typeId:'another:double_stone_slab',isLiquidBlocking:()=>defaultValue}),defaultValue);
        assert.equal(occupiesCell({typeId:'minecraft:future_full_block',isLiquidBlocking:()=>defaultValue}),defaultValue);
    }
});

test('itemUse-only clients recover through the first visible face but cannot select a frame behind a wall or deliver one press twice', () => {
    const dim = world.getDimension('item-use');
    const support = dim.getBlock({x:0,y:8,z:2}); support.setType('minecraft:stone');
    const target = customFrame(dim,'behind-wall',{x:0.5,y:8.18,z:2.025},'owner',decorated());
    target.setDynamicProperty('wallframe:mount','north');
    const player = new Player('owner',dim,[new ItemStack('minecraft:shears')],2);
    player.isSneaking=true; player.aim=target;
    const obstruction=dim.getBlock({x:0,y:8,z:1}); obstruction.setType('minecraft:stone');
    let first=obstruction;
    player.getBlockFromViewDirection=({maxDistance,includePassableBlocks})=>{
        assert.equal(maxDistance,8); assert.equal(includePassableBlocks,true);
        return {block:first,face:'North',faceLocation:{x:0.5,y:0.5,z:0}};
    };
    const use=()=>world.afterEvents.itemUse.emit({source:player,itemStack:new ItemStack('minecraft:shears')});
    use(); assert.ok(target.isValid); assert.deepEqual(player.messages,[]);
    first=support; obstruction.setType('minecraft:air'); use();
    const count=player.messages.length; assert.ok(player.messages.some(m=>m.includes('残り1個')));
    entityUse(player,target); use(); assert.equal(player.messages.length,count);
    player.inventory=new Inventory(3,[new ItemStack('minecraft:shears')]);
    for(let i=0;i<3;i++)nextTick(); use(); assert.equal(target.isValid,false);
    assert.deepEqual(player.inventory.getItem(1),decorated()); assert.equal(player.inventory.getItem(2).typeId,NATIVE);
});
