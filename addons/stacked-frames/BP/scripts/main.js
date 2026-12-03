import { blockModels, weaponSprites } from './block-models.js';
import { heldSprites, itemShapes, itemSprites, itemCompounds } from './item-sprites.js';
import { bannerTint, displayKey, spriteTint } from './frame-item-variants.js';
import { BlockPermutation, Direction, EquipmentSlot, GameMode, ItemStack, Player, PlayerPermissionLevel, system, world } from '@minecraft/server';
import { startExistingFrameMigration } from './migration.js';
import { PACKING, PLACED_BY, RECOVERY_RADIUS, packFrame } from './frame-recovery.js';
import { isBannerBlock, isSign, occupiesCell } from './frame-surfaces.js';

const FRAME = 'wallframe:frame';
const HOLDER = 'wallframe:item_display';
const HOLDER_ID = 'wallframe:holder_id';
const OWNER_ID = 'wallframe:owner_id';
const DISPLAY_REVISION = 'wallframe:display_revision';
const RENDER_REVISION = 6;
const FACE = 'wallframe:face';
const MOUNT = 'wallframe:mount';
const THIN_HITBOX = 'wallframe:thin_hitbox';
const GLOW = 'wallframe:glow';
const ROTATION = 'wallframe:rotation';
const DISPLAY = 'wallframe:display';
const ORIGINAL_SUPPORT = 'wallframe:original_support';
const RECOVERY_ONLY = 'wallframe:needs_recovery';
const REPAIR_LABEL = '額縁を回収：しゃがんでハサミを使う';
const SHEARS = 'minecraft:shears';
const WEAPON = 'wallframe:weapon';
const WEAPON_GLINT = 'wallframe:weapon_glint';
const AMBIENT = 'wallframe:ambient';
const NORMAL_FRAME = 'minecraft:frame';
const GLOW_FRAME = 'minecraft:glow_frame';
const FILLED_MAP = 'minecraft:filled_map';
const savedMapSurfaces = new Map();
world.afterEvents.worldLoad.subscribe(() => {
    for (const key of world.structureManager.getWorldStructureIds()) {
        const record = /^wallframe_maps:frame_(-?\d+)(_button_top)?$/.exec(key);
        if (record) savedMapSurfaces.set(record[1], { key, moveButton: !!record[2] });
    }
});
// Levels 0 through 15, calibrated against Bedrock's standard entity lighting.
const ambientPercent = [10, 15, 20, 27, 35, 41, 48, 55, 63, 71, 79, 87, 91, 93, 94, 95];

const faces = {
    north: { x: 0, y: 0, z: -1 },
    east: { x: 1, y: 0, z: 0 },
    south: { x: 0, y: 0, z: 1 },
    west: { x: -1, y: 0, z: 0 },
    up: { x: 0, y: 1, z: 0 },
    down: { x: 0, y: -1, z: 0 },
};

const directionNames = {
    [Direction.North]: 'north', [Direction.East]: 'east', [Direction.South]: 'south',
    [Direction.West]: 'west', [Direction.Up]: 'up', [Direction.Down]: 'down',
};
const wallSignFaces = ['down', 'up', 'north', 'south', 'west', 'east'];
const lastInteraction = new Map();
const lastRecovery = new Map();
const fixedDisplays = {
    'minecraft:white_carpet': 'carpet',
    'minecraft:quartz_slab': 'slab',
    'minecraft:white_banner': 'banner',
    'minecraft:skeleton_skull': 'skull',
};


function add(origin, offset, factor = 1) {
    return { x: origin.x + offset.x * factor, y: origin.y + offset.y * factor,
        z: origin.z + offset.z * factor };
}

function cellOf(position) {
    return { x: Math.floor(position.x), y: Math.floor(position.y), z: Math.floor(position.z) };
}

function sameCell(a, b) {
    return a.x === b.x && a.y === b.y && a.z === b.z;
}

function loadedBlock(dimension, location) {
    try {
        return dimension.getBlock(location);
    } catch (error) {
        if (error.name === 'LocationOutOfWorldBoundariesError' || error.name === 'LocationInUnloadedChunkError') {
            return undefined;
        }
        throw error;
    }
}

function frameItem(type) {
    return type === NORMAL_FRAME || type === GLOW_FRAME;
}

function canEdit(player) {
    const level = player.playerPermissionLevel;
    if (level !== PlayerPermissionLevel.Member && level !== PlayerPermissionLevel.Operator) return false;
    const mode = player.getGameMode();
    return mode === GameMode.Survival || mode === GameMode.Creative;
}

function framesAt(dimension, cell) {
    const center = add(cell, { x: 0.5, y: 0.5, z: 0.5 });
    return dimension.getEntities({ type: FRAME, location: center, maxDistance: 1.0 })
        .filter(entity => {
            const occupied = frameCell(entity);
            return occupied && sameCell(occupied, cell);
        });
}

function mountOf(entity) {
    const face = entity.getDynamicProperty(MOUNT);
    return typeof face === 'string' && Object.hasOwn(faces, face) ? face : undefined;
}

function frameCell(frame) {
    const normal = faces[mountOf(frame)];
    return normal && add(cellOf(frame.location), normal);
}

function siteWithSupport(dimension, cell, face) {
    const support = loadedBlock(dimension, add(cell, faces[face], -1));
    const destination = loadedBlock(dimension, cell);
    if (!support || !destination || !occupiesCell(support) || occupiesCell(destination)) return undefined;
    return { cell, face };
}

function placementSite(block, face) {
    const { dimension, location, typeId } = block;
    if (occupiesCell(block)) return siteWithSupport(dimension, add(location, faces[face]), face);

    if (isSign(typeId) || isBannerBlock(typeId)) {
        const wallFace = wallSignFaces[block.permutation.getState('facing_direction')];
        const mountFace = typeId.includes('hanging_sign') ? undefined : wallFace ?? 'up';
        const site = mountFace && siteWithSupport(dimension, location, mountFace);
        if (site) return site;
    }
    return siteWithSupport(dimension, location, face);
}

function slotFor(player, slotIndex, expectedType) {
    if (!player.isValid || !canEdit(player) || player.selectedSlotIndex !== slotIndex) return undefined;
    const slot = player.getComponent('minecraft:inventory')?.container?.getSlot(slotIndex);
    return slot && slot.getItem()?.typeId === expectedType ? slot : undefined;
}

function consume(player, slot) {
    if (player.getGameMode() === GameMode.Creative) return;
    if (slot.amount === 1) slot.setItem(undefined);
    else slot.amount -= 1;
}

function framePosition(cell, face) {
    const flat = faces[face].y !== 0;
    const center = add(cell, { x: 0.5, y: flat ? 0.5 : 0.18, z: 0.5 });
    // Bedrock checks the actor's origin when placing a block, even with a zero-size collider.
    return add(center, faces[face], -0.525);
}

function spawnFrame(dimension, cell, face, itemType, playerId) {
    const location = framePosition(cell, face);
    const frame = dimension.spawnEntity(FRAME, location, {
        spawnEvent: `wallframe:hitbox_${face}`, initialRotation: 0,
    });
    try {
        frame.setRotation({ x: 0, y: 0 });
        frame.setDynamicProperty(MOUNT, face);
        frame.setDynamicProperty(PLACED_BY, playerId);
        frame.setDynamicProperty(THIN_HITBOX, true);
        frame.setProperty(FACE, face);
        frame.setProperty(GLOW, itemType === GLOW_FRAME);
        frame.setProperty(DISPLAY, 'held');
        return frame;
    } catch (error) {
        if (frame.isValid && frame.typeId === FRAME) frame.remove();
        throw error;
    }
}

function placeFrame(player, slotIndex, itemType, cell, face) {
    const slot = slotFor(player, slotIndex, itemType);
    if (!slot) return;
    const { dimension } = player;
    if (!siteWithSupport(dimension, cell, face)) return;
    if (framesAt(dimension, cell).some(frame => mountOf(frame) === face)) return;
    const block = loadedBlock(dimension, cell);
    if (frameItem(block.typeId) && wallSignFaces[block.permutation.getState('facing_direction')] === face) return;
    const frame = spawnFrame(dimension, cell, face, itemType, player.id);
    try {
        consume(player, slot);
    } catch (error) {
        frame.remove();
        throw error;
    }
}

function contents(frame) {
    return frame.getComponent('minecraft:inventory')?.container;
}

function setNativeFrame(block, face, type) {
    block.setPermutation(BlockPermutation.resolve(type, { facing_direction: wallSignFaces.indexOf(face) }));
}

function mapSurface(frame) {
    const cell = frameCell(frame);
    if (!cell) return;
    const block = loadedBlock(frame.dimension, cell);
    // A native frame needs one block of space. Keep signs, other maps, and flowing water intact.
    if (block?.isAir || (block?.typeId === 'minecraft:water' && block.permutation.getState('liquid_depth') === 0)) return block;
}

function makeMapFrame(frame, block) {
    const water = block.typeId === 'minecraft:water';
    const type = frame.getProperty(GLOW) ? GLOW_FRAME : NORMAL_FRAME;
    const before = block.permutation;
    try {
        setNativeFrame(block, mountOf(frame), type);
        if (water) block.setWaterlogged(true);
    } catch (error) {
        block.setPermutation(before);
        throw error;
    }
    return before;
}

function openMapFrame(frame, block) {
    const before = makeMapFrame(frame, block);
    try { removeFrame(frame, false); }
    catch (error) { block.setPermutation(before); throw error; }
}

// Only an individually approved saved-world migration can request moving a button.
function emptyFaceAboveButton(block) {
    if (block.typeId !== 'minecraft:stone_button' || block.permutation.getState('button_pressed_bit')) return;
    const normal = faces[wallSignFaces[block.permutation.getState('facing_direction')]];
    if (!normal || normal.y) return;
    const support = loadedBlock(block.dimension, add(block.location, normal, -1));
    if (!support || !occupiesCell(support)) return;
    const above = loadedBlock(block.dimension, add(support.location, faces.up));
    if (above?.isAir && !framesAt(block.dimension, above.location).length) return above;
}

function restoreSavedMap(frame, item, block) {
    const owner = frame.id;
    const record = savedMapSurfaces.get(owner);
    if (!record) return false;
    let destination;
    if (!mapSurface(frame)) {
        destination = record.moveButton && emptyFaceAboveButton(block);
        if (!destination) return false;
    }
    const type = frame.getProperty(GLOW) ? GLOW_FRAME : NORMAL_FRAME;
    const facing = wallSignFaces.indexOf(mountOf(frame));
    const before = block.permutation;
    const oldDestination = destination?.permutation;
    try {
        if (destination) {
            destination.setPermutation(before.withState('facing_direction', 1));
            if (destination.typeId !== 'minecraft:stone_button' || destination.permutation.getState('facing_direction') !== 1)
                throw new Error('The new button is not attached to the original support');
        }
        world.structureManager.place(record.key, frame.dimension, block.location, { includeEntities: false });
        const placed = block.getItemStack(1);
        if (block.typeId !== type || block.permutation.getState('facing_direction') !== facing ||
            !block.permutation.getState('item_frame_map_bit') || placed?.typeId !== FILLED_MAP ||
            !placed.isStackableWith(item)) throw new Error('Saved map no longer matches the original');
        if (before.type.id === 'minecraft:water') block.setWaterlogged(true);
        removeFrame(frame, false);
    } catch (error) {
        if (frame.isValid) {
            block.setPermutation(before);
            if (destination) destination.setPermutation(oldDestination);
        }
        savedMapSurfaces.delete(owner);
        console.warn('[WallFrame] 元の地図を額縁に残しました。' + error);
        return false;
    }
    savedMapSurfaces.delete(owner);
    world.structureManager.delete(record.key);
    return true;
}

// Older releases kept the original map, including its world map ID, in inventory slot zero.
function returnOldMap(player, frame, slotIndex, itemType, item) {
    const block = mapSurface(frame);
    if (!block) {
        player.onScreenDisplay.setActionBar('ここには看板などがあります。地図は、前があいている額縁に貼れます。');
        return;
    }
    const slot = slotFor(player, slotIndex, undefined);
    if (itemType || !slot) {
        player.onScreenDisplay.setActionBar('手を空にして額縁を押すと、前に貼った地図を取り出せます。');
        return;
    }
    const before = makeMapFrame(frame, block);
    try {
        slot.setItem(item);
        removeFrame(frame, false);
    } catch (error) {
        if (frame.isValid) { slot.setItem(undefined); block.setPermutation(before); }
        throw error;
    }
    player.onScreenDisplay.setActionBar('同じ額縁をもう一度押すと、この地図を貼れます。');
}

function migrateFrame(block, readOriginal, player) {
    const { dimension, location: cell, permutation, typeId } = block;
    if (!frameItem(typeId)) return;
    // The vanilla map and photo surfaces have their own renderer and associated world data.
    if (permutation.getState('item_frame_map_bit') || permutation.getState('item_frame_photo_bit')) return;
    const face = wallSignFaces[permutation.getState('facing_direction')];
    if (!face) return;
    const support = loadedBlock(dimension, add(cell, faces[face], -1));
    if (!support || support.isAir || support.isLiquid) return;
    if (framesAt(dimension, cell).some(frame => mountOf(frame) === face)) return;

    const original = readOriginal(block);
    if (!original) return;
    const { item, rotation } = original;
    const replacement = block.isWaterlogged ? 'minecraft:water' : 'minecraft:air';

    const frame = spawnFrame(dimension, cell, face, typeId, player.id);
    try {
        // Retain the same ItemStack, including data that cannot be reconstructed from its item ID.
        if (item) contents(frame).setItem(0, item);
        frame.setProperty(ROTATION, rotation);
        if (!occupiesCell(support)) frame.setDynamicProperty(ORIGINAL_SUPPORT, support.typeId);
        // setType changes terrain without the normal block-breaking drops.
        block.setType(replacement);
    } catch (error) {
        frame.remove();
        throw error;
    }
    renderItem(frame, item);
    return frame;
}

// The private inventory is the only authoritative copy. The holder is a visual proxy.
function fixedDisplay(item) {
    if (!item) return 'held';
    if (item.typeId === 'minecraft:banner') return 'banner';
    return fixedDisplays[item.typeId] ?? 'held';
}

function entityById(id) {
    if (typeof id !== 'string') return undefined;
    try {
        const entity = world.getEntity(id);
        return entity?.isValid ? entity : undefined;
    } catch { return undefined; }
}

function holderFor(frame) {
    const linked = entityById(frame.getDynamicProperty(HOLDER_ID));
    if (linked?.typeId === HOLDER) {
        const owner = linked.getDynamicProperty(OWNER_ID);
        if (owner === frame.id) return linked;
        if (!owner && linked.dimension.id === frame.dimension.id) {
            const a = linked.location, b = frame.location;
            if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) <= 0.5) {
                linked.setDynamicProperty(OWNER_ID, frame.id);
                return linked;
            }
        }
    }
    // A reloaded chunk may contain the holder before its stored link has resolved.
    return frame.dimension.getEntities({ type: HOLDER, location: frame.location, maxDistance: 0.5 })
        .find(entity => entity.getDynamicProperty(OWNER_ID) === frame.id);
}

function removeHolder(frame) {
    const candidates = frame.dimension.getEntities({ type: HOLDER, location: frame.location, maxDistance: 0.5 });
    for (const entity of candidates) {
        if (entity.getDynamicProperty(OWNER_ID) === frame.id) entity.remove();
    }
    frame.setDynamicProperty(HOLDER_ID, undefined);
}

function syncHolder(frame, holder, rotation = frame.getProperty(ROTATION)) {
    const face = mountOf(frame);
    if (holder.getProperty(FACE) !== face) holder.setProperty(FACE, face);
    if (holder.getProperty(ROTATION) !== rotation) holder.setProperty(ROTATION, rotation);
    const glow = frame.getProperty(GLOW);
    if (holder.getProperty(GLOW) !== glow) holder.setProperty(GLOW, glow);
}

function holderPosition(frame) {
    return add(frame.location, faces[mountOf(frame)], 0.25);
}

function ensureHolder(frame, item) {
    let holder = holderFor(frame);
    if (!holder) {
        holder = frame.dimension.spawnEntity(HOLDER, holderPosition(frame), { initialRotation: 0 });
        try {
            holder.setDynamicProperty(OWNER_ID, frame.id);
            holder.setRotation({ x: 0, y: 0 });
        } catch (error) {
            if (holder.isValid) holder.remove();
            throw error;
        }
    }
    const position = holderPosition(frame);
    if (!sameCell(cellOf(holder.location), cellOf(position))) holder.teleport(position);
    const pose = item.typeId === 'minecraft:shield' ? 'shield' : heldSprites.has(item.typeId) ? 'sprite' : 'model';
    holder.setProperty('wallframe:held_pose', pose);
    frame.setDynamicProperty(HOLDER_ID, holder.id);
    syncHolder(frame, holder);
    return holder;
}

function equipVisual(holder, item) {
    // Prefer the complete stack (variants, enchantments and custom item data).
    // Not every Bedrock mob exposes the equippable Script API component.
    try {
        const equipment = holder.getComponent('minecraft:equippable');
        if (equipment?.setEquipment(EquipmentSlot.Mainhand, item.clone())) return true;
    } catch { /* Use the command path on engines without mob equippable support. */ }
    // Use the item registry identifier, never an allowlist or player-provided name.
    try {
        return holder.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${item.typeId} 1`).successCount > 0;
    } catch { return false; }
}

function renderItem(frame, item, player) {
    try {
        const weapon = weaponSprites.get(item?.typeId);
        const block = blockModels.get(item?.typeId);
        const shape = itemShapes.get(item?.typeId);
        const key = displayKey(item);
        const compound = itemCompounds.get(key);
        const sprite = itemSprites.get(key) ?? itemSprites.get(item?.typeId);
        let mode = fixedDisplay(item);
        if (block) mode = 'block';
        else if (weapon !== undefined) mode = 'weapon';
        else if (compound && mode === 'held') mode = 'compound';
        else if (shape && mode === 'held') mode = 'shape';
        else if (sprite && mode === 'held') mode = 'sprite';
        if (block) {
            const [model, shape, blend] = block;
            frame.setProperty('wallframe:block_model', model);
            frame.setProperty('wallframe:block_shape', shape);
            frame.setProperty('wallframe:block_blend', blend);
        }
        if (mode === 'weapon') frame.setProperty(WEAPON, weapon);
        if (mode === 'sprite' || mode === 'shape') {
            const [index, turn] = shape ?? sprite;
            frame.setProperty('wallframe:sprite', index);
            frame.setProperty('wallframe:sprite_turn', turn);
        }
        if (mode === 'compound') {
            const [index, layers, blend] = compound;
            frame.setProperty('wallframe:compound', index);
            frame.setProperty('wallframe:compound_layers', layers);
            frame.setProperty('wallframe:compound_blend', blend);
        }
        if (mode === 'sprite' || mode === 'banner') {
            frame.setProperty('wallframe:item_color', mode === 'sprite' ? spriteTint(item) : bannerTint(item));
        }
        if (mode === 'weapon' || mode === 'sprite') {
            const enchantments = item.getComponent('minecraft:enchantable')?.getEnchantments();
            const intrinsic = ['minecraft:enchanted_book', 'minecraft:enchanted_golden_apple',
                'minecraft:appleenchanted', 'minecraft:experience_bottle', 'minecraft:nether_star'];
            frame.setProperty(WEAPON_GLINT, !!enchantments?.length || intrinsic.includes(item.typeId));
        }
        frame.setProperty(DISPLAY, mode);
        if (!item || mode !== 'held') {
            removeHolder(frame);
        } else {
            const holder = ensureHolder(frame, item);
            if (!equipVisual(holder, item)) {
                // Do not block insertion or removal because a visual cannot be equipped.
                // The barrier is a visible placeholder, not the stored item.
                equipVisual(holder, new ItemStack('minecraft:barrier', 1));
                console.warn(`[WallFrame] Cannot render ${item.typeId}; original stack retained.`);
                if (player?.isValid) player.sendMessage('§e額縁に保存しましたが、このアイテムの表示は代替マークになります。');
            }
        }
        frame.setDynamicProperty(DISPLAY_REVISION, RENDER_REVISION);
    } catch (error) {
        // Keep saved contents intact; checkFrame can retry on the next update.
        console.warn(`[WallFrame] Visual update failed: ${error}`);
        try { frame.setDynamicProperty(DISPLAY_REVISION, undefined); } catch { /* Unloaded frame. */ }
    }
}

function useFrame(player, frame, slotIndex, itemType) {
    if (!player.isValid || !canEdit(player) || !frame.isValid || player.isSneaking) return;
    if (lastInteraction.get(player.id) === system.currentTick) return;
    lastInteraction.set(player.id, system.currentTick);
    if (frame.getDynamicProperty(PACKING) || frame.getDynamicProperty(RECOVERY_ONLY)) {
        player.onScreenDisplay.setActionBar('しゃがんでこの額縁にハサミを使うと、中身と額縁を持ち物に回収できます。');
        return;
    }
    const items = contents(frame);
    if (!items) return;
    const stored = items.getItem(0);
    if (stored?.typeId === FILLED_MAP) {
        returnOldMap(player, frame, slotIndex, itemType, stored);
        return;
    }
    if (stored) {
        const rotation = (frame.getProperty(ROTATION) + 1) % 8;
        frame.setProperty(ROTATION, rotation);
        try {
            const holder = holderFor(frame);
            if (holder) syncHolder(frame, holder, rotation);
        } catch { /* Periodic synchronization will retry. */ }
        return;
    }
    const slot = itemType && slotFor(player, slotIndex, itemType);
    if (!slot) return;
    if (itemType === FILLED_MAP) {
        const block = mapSurface(frame);
        if (block) {
            openMapFrame(frame, block);
            player.onScreenDisplay.setActionBar('地図を貼る準備ができました。同じ額縁をもう一度押してください。');
            return;
        }
        player.onScreenDisplay.setActionBar('ここには看板などがあります。地図は、前があいている額縁に貼れます。');
        return;
    }
    const display = slot.getItem().clone();
    display.amount = 1;
    try {
        items.setItem(0, display);
        consume(player, slot);
    } catch (error) {
        items.setItem(0, undefined);
        throw error;
    }
    // Rendering is deliberately outside the inventory transaction.
    renderItem(frame, display, player);
}

function hitOnFace(location, normal) {
    const within = value => Math.abs(value - 0.5) <= 0.375;
    return (normal.x || within(location.x)) && (normal.y || within(location.y)) && (normal.z || within(location.z));
}

function aimsAtFrame(player, frame) {
    // Some thin custom hitboxes are not reported by the entity raycast. Check the actual plane too.
    if (player.getEntitiesFromViewDirection({ type: FRAME, maxDistance: 8, ignoreBlockCollision: true })
        .some(hit => hit.entity.id === frame.id)) return true;
    const normal = faces[mountOf(frame)];
    const cell = frameCell(frame);
    if (!normal || !cell) return false;
    const center = add(add(cell, { x: 0.5, y: 0.5, z: 0.5 }), normal, -0.46);
    const eye = player.getHeadLocation(), direction = player.getViewDirection();
    const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
    const delta = { x: center.x - eye.x, y: center.y - eye.y, z: center.z - eye.z };
    const denominator = dot(direction, normal);
    if (denominator >= -0.00001) return false;
    const distance = dot(delta, normal) / denominator;
    if (distance < 0 || distance > 8) return false;
    const hit = add(eye, direction, distance);
    const within = axis => normal[axis] || Math.abs(hit[axis] - center[axis]) <= 0.375;
    return within('x') && within('y') && within('z');
}

function dropPosition(frame) {
    const cell = frameCell(frame) ?? cellOf(frame.location);
    return add(cell, { x: 0.5, y: 0.35, z: 0.5 });
}

function removeFrame(frame, drops) {
    if (!frame.isValid) return;
    const { dimension } = frame;
    const staged = [];
    try {
        if (drops && world.gameRules.doEntityDrops) {
            // Read the private slot before committing. A missing container is not an empty slot.
            const inventory = contents(frame);
            if (!inventory) throw new Error('Frame inventory unavailable');
            const display = inventory.getItem(0);
            const location = dropPosition(frame);
            const block = loadedBlock(dimension, cellOf(location));
            if (!block) throw new Error('Frame drop location unavailable');
            const safeDrop = occupiesCell(block) ? add(location, { x: 0, y: 0.8, z: 0 }) : location;
            const itemType = frame.getProperty(GLOW) ? GLOW_FRAME : NORMAL_FRAME;
            staged.push(dimension.spawnItem(new ItemStack(itemType), safeDrop));
            if (display) staged.push(dimension.spawnItem(display, safeDrop));
        }
        try { removeHolder(frame); } catch { /* Orphan cleanup will remove the visual copy. */ }
        frame.remove();
    } catch (error) {
        // The original slot is untouched until removal succeeds. Undo only this attempt's drops.
        if (frame.isValid) {
            for (const item of staged) {
                if (item.isValid) item.remove();
            }
        }
        throw error;
    }
}

function removeRecoveredFrame(frame) {
    const id = frame.id;
    removeFrame(frame, false);
    const record = savedMapSurfaces.get(id);
    if (record) {
        savedMapSurfaces.delete(id);
        try { world.structureManager.delete(record.key); }
        catch (error) { console.warn(`[WallFrame] Could not remove recovered map backup: ${error}`); }
    }
}

export function recoverNearbyFrames(player, target) {
    const result = { recovered: 0, remaining: 0, full: 0, failed: 0, denied: 0, legacy: false };
    if (!player.isValid || !canEdit(player) || !target?.isValid || target.typeId !== FRAME) return result;
    const { dimension, location } = player;
    const p = target.location;
    if (target.dimension.id !== dimension.id || Math.hypot(p.x - location.x, p.y - location.y, p.z - location.z) > RECOVERY_RADIUS) return result;
    const owner = target.getDynamicProperty(PLACED_BY);
    if (owner !== undefined && owner !== player.id) {
        player.sendMessage('この額縁は設置したプレイヤーが回収できます。');
        result.denied++;
        return result;
    }
    result.legacy = owner === undefined;
    const targets = [target];
    if (!result.legacy) {
        for (const frame of dimension.getEntities({ type: FRAME, location, maxDistance: RECOVERY_RADIUS })) {
            if (frame.id !== target.id && frame.getDynamicProperty(PLACED_BY) === player.id) targets.push(frame);
        }
    }
    const inventory = player.getComponent('minecraft:inventory')?.container;
    for (const frame of targets) {
        try {
            if (!frame.isValid) continue;
            const type = frame.getProperty(GLOW) ? GLOW_FRAME : NORMAL_FRAME;
            const status = packFrame(frame, inventory, player.id, type, removeRecoveredFrame);
            result[status]++;
        } catch (error) {
            result.failed++;
            console.warn(`[WallFrame] Frame recovery: ${error}`);
        }
    }
    result.remaining = result.full + result.failed + result.denied;
    const scope = result.legacy ? '設置者の記録がないため、指定した1個' : 'この次元で8ブロック以内の、読み込み済みの自分の額縁';
    player.sendMessage(`${scope}：${result.recovered}個回収、残り${result.remaining}個。`);
    if (result.full) player.sendMessage('持ち物を空けて、残った額縁にもう一度ハサミを使ってください。中身がある額縁は空き2枠、空の額縁は1枠使います。');
    if (result.failed) player.sendMessage('途中の額縁があります。受け取った分は手元にあります。同じ額縁で続けられます。');
    if (result.denied) player.sendMessage('別のプレイヤーが回収を始めた額縁は、そのプレイヤーが続きを行えます。');
    player.sendMessage('遠くの場所や別の次元にも移動して回収し、持ち物を確認して保存してからパックを外してください。');
    return result;
}

function recoverWithShears(player, frame, slotIndex) {
    if (!player.isValid || !player.isSneaking || !slotFor(player, slotIndex, SHEARS) || !frame.isValid) return;
    const tick = system.currentTick;
    if (tick - (lastRecovery.get(player.id) ?? -10) < 3) return;
    lastRecovery.set(player.id, tick);
    recoverNearbyFrames(player, frame);
}

function repairMount(frame) {
    const { dimension, location } = frame;
    const supportCell = cellOf(location);
    const support = loadedBlock(dimension, supportCell);
    if (!support) return;
    for (const [face, normal] of Object.entries(faces)) {
        const cell = add(supportCell, normal);
        const expected = framePosition(cell, face);
        if (Math.hypot(expected.x - location.x, expected.y - location.y, expected.z - location.z) > 0.045) continue;
        const block = loadedBlock(dimension, cell);
        if (!block) return;
        if (occupiesCell(block) || (!occupiesCell(support) && support.typeId !== frame.getDynamicProperty(ORIGINAL_SUPPORT))) break;
        frame.setDynamicProperty(MOUNT, face);
        frame.setProperty(FACE, face);
        frame.triggerEvent(`wallframe:hitbox_${face}`);
        frame.setDynamicProperty(THIN_HITBOX, true);
        frame.setDynamicProperty(RECOVERY_ONLY, undefined);
        if (frame.nameTag === REPAIR_LABEL) frame.nameTag = '';
        return face;
    }
    // A summoned or displaced actor may not match any of the six saved anchor positions.
    // Keep its actual inventory and give it a selectable hitbox for explicit recovery.
    if (!frame.getDynamicProperty(RECOVERY_ONLY)) {
        const face = frame.getProperty(FACE);
        frame.triggerEvent(`wallframe:hitbox_${faces[face] ? face : 'north'}`);
        if (!frame.nameTag) frame.nameTag = REPAIR_LABEL;
        frame.setDynamicProperty(RECOVERY_ONLY, true);
    }
}

function checkFrame(frame) {
    if (frame.getDynamicProperty(PACKING)) return;
    const savedFace = mountOf(frame);
    const face = faces[savedFace] ? savedFace : repairMount(frame);
    if (!face) return;
    const { dimension } = frame;
    const cell = frameCell(frame);
    const block = loadedBlock(dimension, cell);
    const support = loadedBlock(dimension, add(cell, faces[face], -1));
    const supportLost = support && !occupiesCell(support) && support.typeId !== frame.getDynamicProperty(ORIGINAL_SUPPORT);
    if ((block && occupiesCell(block)) || supportLost) {
        removeFrame(frame, true);
        return;
    }
    if (!frame.getDynamicProperty(THIN_HITBOX)) {
        frame.triggerEvent(`wallframe:hitbox_${face}`);
        frame.setDynamicProperty(THIN_HITBOX, true);
    }
    if (block && !frame.getProperty(GLOW)) {
        // The actor stays inside its support to leave the display cell available to blocks.
        const light = ambientPercent[block.getLightLevel()] ?? ambientPercent[0];
        if (frame.getProperty(AMBIENT) !== light) frame.setProperty(AMBIENT, light);
    }
    const inventory = contents(frame);
    if (!inventory) return;
    const item = inventory.getItem(0);
    if (item?.typeId === FILLED_MAP && block && restoreSavedMap(frame, item, block)) return;
    const needsHolder = !!item && frame.getProperty(DISPLAY) === 'held';
    const holder = needsHolder ? holderFor(frame) : undefined;
    if (frame.getDynamicProperty(DISPLAY_REVISION) !== RENDER_REVISION ||
        frame.getProperty(DISPLAY) === 'auto' || (needsHolder && !holder)) {
        renderItem(frame, item);
    } else if (holder) {
        syncHolder(frame, holder);
    }
}

function selectedType(player, eventItem) {
    return eventItem?.typeId ?? player.getComponent('minecraft:inventory')?.container?.getItem(player.selectedSlotIndex)?.typeId;
}

world.beforeEvents.playerInteractWithBlock.subscribe(event => {
    const { block, player, itemStack, faceLocation } = event;
    const face = directionNames[event.blockFace];
    if (!face || !canEdit(player)) return;
    if (frameItem(block.typeId)) return;
    const item = selectedType(player, itemStack);
    const slotIndex = player.selectedSlotIndex;
    const recover = player.isSneaking && item === SHEARS;

    // Also route a click on the supporting block when Bedrock misses a frame's thin hitbox.
    if ((recover || (!player.isSneaking && !isSign(block.typeId))) && faceLocation && hitOnFace(faceLocation, faces[face])) {
        const site = isBannerBlock(block.typeId) || isSign(block.typeId)
            ? placementSite(block, face)
            : { cell: add(block.location, faces[face]), face };
        let target = site && framesAt(block.dimension, site.cell).find(frame => mountOf(frame) === site.face);
        if (!target && recover) {
            target = block.dimension.getEntities({ type: FRAME, location: block.center(), maxDistance: 1 })
                .find(frame => frame.getDynamicProperty(RECOVERY_ONLY) && sameCell(cellOf(frame.location), block.location));
        }
        if (target) {
            event.cancel = true;
            if (event.isFirstEvent) system.run(() => {
                if (recover) recoverWithShears(player, target, slotIndex);
                else useFrame(player, target, slotIndex, item);
            });
            return;
        }
    }
    if (frameItem(item)) {
        event.cancel = true;
        if (!event.isFirstEvent) return;
        const site = placementSite(block, face);
        if (site) system.run(() => placeFrame(player, slotIndex, item, site.cell, site.face));
    }
});

function resolveFrame(target) {
    if (target.typeId === FRAME) return target;
    if (target.typeId === HOLDER) {
        const owner = entityById(target.getDynamicProperty(OWNER_ID));
        if (owner?.typeId === FRAME) return owner;
    }
    return undefined;
}

world.beforeEvents.playerInteractWithEntity.subscribe(event => {
    const { player, target, itemStack } = event;
    const frame = resolveFrame(target);
    if (!frame || !canEdit(player)) return;
    const slotIndex = player.selectedSlotIndex;
    const item = selectedType(player, itemStack);
    const recover = player.isSneaking && item === SHEARS;
    if (player.isSneaking && !recover) return;
    if (!frame.getDynamicProperty(RECOVERY_ONLY) && !aimsAtFrame(player, frame)) return;
    event.cancel = true;
    system.run(() => {
        if (recover) recoverWithShears(player, frame, slotIndex);
        else useFrame(player, frame, slotIndex, item);
    });
});

world.afterEvents.entityHitEntity.subscribe(({ damagingEntity: player, hitEntity }) => {
    const frame = resolveFrame(hitEntity);
    if (!frame || !(player instanceof Player) || !canEdit(player)) return;
    if (frame.getDynamicProperty(PACKING) || frame.getDynamicProperty(RECOVERY_ONLY)) {
        player.onScreenDisplay.setActionBar('しゃがんでハサミを使うと、中身を守って回収できます。');
        return;
    }
    if (!aimsAtFrame(player, frame)) return;
    const items = contents(frame);
    if (!items) return;
    const display = items.getItem(0);
    if (display) {
        // Drop the original stack, not the holder's visual copy.
        const dropped = world.gameRules.doEntityDrops ? frame.dimension.spawnItem(display, dropPosition(frame)) : undefined;
        try { items.setItem(0, undefined); }
        catch (error) {
            if (dropped?.isValid) dropped.remove();
            throw error;
        }
        const record = savedMapSurfaces.get(frame.id);
        if (record) {
            savedMapSurfaces.delete(frame.id);
            world.structureManager.delete(record.key);
        }
        frame.setProperty(ROTATION, 0);
        renderItem(frame, undefined);
    } else {
        removeFrame(frame, player.getGameMode() === GameMode.Survival);
    }
});

function updateFrame(frame) {
    if (!frame.isValid) return;
    try { checkFrame(frame); } catch (error) { console.warn(`[WallFrame] Frame update: ${error}`); }
}

function updateAtChangedBlock({ block }) {
    const cell = block.location;
    // The actor origin is inside its support, up to 0.525 blocks from the display cell's center.
    const nearby = block.dimension.getEntities({ type: FRAME, location: block.center(), maxDistance: 1 });
    for (const frame of nearby) {
        const displayCell = frameCell(frame);
        if (sameCell(cellOf(frame.location), cell) || (displayCell && sameCell(displayCell, cell))) updateFrame(frame);
    }
}

world.afterEvents.playerBreakBlock.subscribe(updateAtChangedBlock);
world.afterEvents.playerPlaceBlock.subscribe(updateAtChangedBlock);
world.afterEvents.playerLeave.subscribe(({ playerId }) => {
    lastInteraction.delete(playerId);
    lastRecovery.delete(playerId);
});

export const requestFrameMigration = startExistingFrameMigration([NORMAL_FRAME, GLOW_FRAME], migrateFrame,
    block => faces[wallSignFaces[block.permutation.getState('facing_direction')]], canEdit);

function frameAtFirstSurface(player, hit) {
    if (!hit) {
        // A displaced frame can stand in open space with no supporting block behind it.
        const direct = player.getEntitiesFromViewDirection({ type: FRAME, maxDistance: RECOVERY_RADIUS, ignoreBlockCollision: false })[0]?.entity;
        return direct?.getDynamicProperty(RECOVERY_ONLY) ? direct : undefined;
    }
    const { block, faceLocation } = hit;
    const face = directionNames[hit.face];
    if (!face || frameItem(block.typeId) || !hitOnFace(faceLocation, faces[face])) return;
    const matches = frame => mountOf(frame) === face && aimsAtFrame(player, frame);
    const inFront = framesAt(block.dimension, add(block.location, faces[face])).find(matches);
    if (inFront) return inFront;
    if (!occupiesCell(block)) {
        const overlay = framesAt(block.dimension, block.location).find(matches);
        if (overlay) return overlay;
    }
    return block.dimension.getEntities({ type: FRAME, location: block.center(), maxDistance: 1 })
        .find(frame => frame.getDynamicProperty(RECOVERY_ONLY) && sameCell(cellOf(frame.location), block.location));
}

// Some input modes report a tool use without reporting a block or entity interaction.
world.afterEvents.itemUse.subscribe(({ source: player, itemStack }) => {
    const type = itemStack.typeId;
    const recover = type === SHEARS && player.isSneaking;
    if (!recover && (type !== FILLED_MAP || player.isSneaking)) return;
    const slotIndex = player.selectedSlotIndex;
    if (!slotFor(player, slotIndex, type)) return;
    const hit = player.getBlockFromViewDirection({ maxDistance: RECOVERY_RADIUS, includePassableBlocks: true });
    const frame = frameAtFirstSurface(player, hit);
    if (!frame) return;
    if (recover) recoverWithShears(player, frame, slotIndex);
    else if (!contents(frame)?.getItem(0)) useFrame(player, frame, slotIndex, type);
});

function checkHolder(holder) {
    if (!holder.isValid) return;
    try {
        let owner = entityById(holder.getDynamicProperty(OWNER_ID));
        if (owner?.typeId !== FRAME) {
            const near = holder.dimension.getEntities({ type: FRAME, location: holder.location, maxDistance: 0.5 });
            owner = near.find(frame => frame.getDynamicProperty(HOLDER_ID) === holder.id);
            if (!owner) {
                const normal = faces[holder.getProperty(FACE)];
                const parentCell = cellOf(normal ? add(holder.location, normal, -0.25) : holder.location);
                if (loadedBlock(holder.dimension, parentCell)) holder.remove();
                return;
            }
            holder.setDynamicProperty(OWNER_ID, owner.id);
        }
        const inventory = contents(owner);
        if (!inventory) return;
        const linked = entityById(owner.getDynamicProperty(HOLDER_ID));
        if (owner.getDynamicProperty(PACKING) || !inventory.getItem(0) || owner.getProperty(DISPLAY) !== 'held' ||
            (linked?.typeId === HOLDER && linked.id !== holder.id && linked.getDynamicProperty(OWNER_ID) === owner.id)) {
            holder.remove();
        } else if (owner.getDynamicProperty(HOLDER_ID) !== holder.id) {
            owner.setDynamicProperty(HOLDER_ID, holder.id);
        }
    } catch (error) { console.warn(`[WallFrame] Holder cleanup: ${error}`); }
}

// Commands, explosions, chunk loads and lighting changes still need a periodic reconciliation.
// Query one entity type in one dimension per pass and bound the work on crowded worlds.
const sweepDimensions = ['overworld', 'nether', 'the_end'];
let sweepPhase = 0;
let sweepActive = false;
system.runInterval(() => {
    if (sweepActive) return;
    const dimension = world.getDimension(sweepDimensions[sweepPhase % sweepDimensions.length]);
    const frames = sweepPhase < sweepDimensions.length;
    sweepPhase = (sweepPhase + 1) % (sweepDimensions.length * 2);
    const entities = dimension.getEntities({ type: frames ? FRAME : HOLDER });
    const update = frames ? updateFrame : checkHolder;
    let index = 0;
    function batch() {
        const end = Math.min(index + 24, entities.length);
        while (index < end) update(entities[index++]);
        if (index < entities.length) system.run(batch);
        else sweepActive = false;
    }
    sweepActive = true;
    batch();
}, 5);
