import { BlockPermutation, BlockVolume, StructureSaveMode, system, world } from '@minecraft/server';

const AIR = 'minecraft:air';
const MARKER = 'minecraft:structure_void';
const SUPPORT = 'minecraft:stone';
const COMPARATOR = 'minecraft:unpowered_comparator';
const WIRE = 'minecraft:redstone_wire';
const CALIBRATION = 'wallframe:rotation_calibration';
const TEMPLATE = 'wallframe:rotation_sample';
const RECOVERY = 'wallframe:rotation_probes';
const offset = (cell, x = 0, y = 0, z = 0) => ({ x: cell.x + x, y: cell.y + y, z: cell.z + z });
const locationKey = (dimension, cell) => `${dimension}:${cell.x},${cell.y},${cell.z}`;

function probeParts({ position, normal }) {
    return {
        source: position,
        marked: offset(position, 2, 0, 2),
        attached: offset(position, -normal.x, -normal.y, -normal.z),
        backing: offset(position, 0, 0, 1),
        comparator: offset(position, 0, 0, 2),
        wire: offset(position, 0, 0, 3),
        comparatorFloor: offset(position, 0, -1, 2),
        wireFloor: offset(position, 0, -1, 3),
    };
}

function findClearSpace(dimension, source) {
    const x = Math.floor(source.x / 16) * 16;
    const z = Math.floor(source.z / 16) * 16;
    const { min, max } = dimension.heightRange;
    const players = dimension.getPlayers().map(player => player.location);
    for (const section of [8, 4, 10]) {
        for (let y = max - 3; y >= min + 2; y -= 6) {
            const cell = { x: x + section, y, z: z + section };
            if (Math.abs(y - source.y) < 5 || players.some(p => Math.hypot(p.x - cell.x, p.y - y, p.z - cell.z) < 16)) continue;
            const volume = new BlockVolume(offset(cell, -2, -2, -2), offset(cell, 2, 2, 4));
            if (!dimension.containsBlock(volume, { excludeTypes: [AIR] })) return cell;
        }
    }
}

function buildProbe(dimension, original, probe) {
    const { source, marked, attached, backing, comparator, wire, comparatorFloor, wireFloor } = probeParts(probe);
    dimension.setBlockType(marked, MARKER);
    for (const position of [attached, backing, comparatorFloor, wireFloor]) dimension.setBlockType(position, SUPPORT);
    const template = world.structureManager.createFromWorld(TEMPLATE, dimension, original.location, original.location,
        { includeEntities: false, saveMode: StructureSaveMode.Memory });
    try { world.structureManager.place(template, dimension, source, { includeEntities: false }); }
    finally { world.structureManager.delete(template); }
    const copy = dimension.getBlock(source);
    if (copy?.typeId !== probe.type) throw new Error('Could not copy the original item frame');
    if (copy.isWaterlogged) copy.setWaterlogged(false);
    // A comparator reads an item frame through its support. Normalize only the copy to a wall mount.
    copy.setPermutation(copy.permutation.withState('facing_direction', 2));
    dimension.setBlockPermutation(comparator, BlockPermutation.resolve(COMPARATOR, { 'minecraft:cardinal_direction': 'north' }));
    dimension.setBlockType(wire, WIRE);
}

function clearProbe(dimension, probe) {
    if (!dimension.isChunkLoaded(probe.position)) return false;
    const { source, marked, attached, backing, comparator, wire, comparatorFloor, wireFloor } = probeParts(probe);
    if (dimension.getBlock(marked)?.typeId !== MARKER) return true;
    const clear = (position, ...types) => {
        const block = dimension.getBlock(position);
        if (block && types.includes(block.typeId)) block.setType(AIR);
    };
    // Remove the temporary frame before removing its support, so it cannot drop a copy.
    clear(source, probe.type, 'minecraft:frame');
    clear(wire, WIRE);
    clear(comparator, COMPARATOR, 'minecraft:powered_comparator');
    for (const position of [attached, backing, comparatorFloor, wireFloor]) clear(position, SUPPORT);
    clear(marked, MARKER);
    return true;
}

export function startExistingFrameMigration(types, migrate, normalOf, canEdit) {
    const probes = new Map();
    const unrecognized = [];
    let ready = false;
    let active;

    function save() {
        const entries = [...unrecognized, ...probes.values()];
        world.setDynamicProperty(RECOVERY, entries.length ? JSON.stringify(entries) : undefined);
    }

    function cleanup(key, probe) {
        try {
            if (!clearProbe(world.getDimension(probe.dimension), probe)) return;
            probes.delete(key);
            try { save(); }
            catch (error) { probes.set(key, probe); throw error; }
        } catch (error) {
            if (error.name !== 'LocationInUnloadedChunkError') console.warn(`[WallFrame] Rotation probe cleanup: ${error}`);
        }
    }

    function eligibleNormal(block) {
        if (!block || !types.includes(block.typeId)) return;
        const { dimension, location, permutation } = block;
        if (permutation.getState('item_frame_map_bit') || permutation.getState('item_frame_photo_bit')) return;
        const normal = normalOf(block);
        if (!normal || normal.y) return normal;
        const position = offset(location, -2 * normal.x, 0, -2 * normal.z);
        if (!dimension.isChunkLoaded(position)) return;
        const reader = dimension.getBlock(position);
        if (reader?.typeId === COMPARATOR || reader?.typeId === 'minecraft:powered_comparator') {
            const facing = normal.x ? (normal.x > 0 ? 'east' : 'west') : (normal.z > 0 ? 'south' : 'north');
            if (reader.permutation.getState('minecraft:cardinal_direction') === facing) return;
        }
        return normal;
    }

    function nearby(player, dimension, cell) {
        if (!player.isValid || !canEdit(player) || player.dimension.id !== dimension.id) return false;
        const { x, y, z } = player.location;
        return Math.hypot(x - cell.x - 0.5, y - cell.y - 0.5, z - cell.z - 0.5) <= 8;
    }

    function finishProbe(job, checkingEmpty = false) {
        const { dimension, cell, probe, probeKey, facing, player } = job;
        let calibrating = false;
        let converted;
        try {
            if (!nearby(player, dimension, cell)) return;
            const original = dimension.getBlock(cell);
            if (original?.typeId !== probe.type || original.permutation.getState('facing_direction') !== facing ||
                !eligibleNormal(original)) return;
            const { source, wire } = probeParts(probe);
            const copy = dimension.getBlock(source);
            const strength = dimension.getBlock(wire)?.getRedstonePower();
            if (!Number.isInteger(strength) || strength < 0 || strength > 8) return;
            const picked = original.getItemStack(1);
            if (checkingEmpty) {
                if (strength !== 4 || copy?.getItemStack(1)?.typeId !== 'minecraft:paper') return;
                if (!picked || picked.typeId === probe.type) converted = migrate(original, () => ({ rotation: 0 }), player);
                return;
            }
            if (copy?.typeId !== probe.type || (strength > 0 ? !picked : picked && picked.typeId !== probe.type)) return;
            if (strength === 0) {
                // An empty frame and a frame displaying its own type have the same pick-block result.
                copy.setType(AIR);
                world.structureManager.place(CALIBRATION, dimension, source, { includeEntities: false });
                system.runTimeout(() => finishProbe(job, true), 6);
                calibrating = true;
                return;
            }
            const withData = strength > 0 ? original.getItemStack(1, true) : undefined;
            const item = strength > 0 ? (withData?.typeId === picked.typeId ? withData : picked) : undefined;
            converted = migrate(original, () => ({ item, rotation: Math.max(0, strength - 1) }), player);
        } catch (error) {
            if (error.name !== 'LocationInUnloadedChunkError') console.warn(`[WallFrame] Could not convert selected frame: ${error}`);
        } finally {
            if (!calibrating) {
                cleanup(probeKey, probe);
                active = undefined;
                if (player.isValid) player.sendMessage(converted ? '選んだ1個を専用額縁に移しました。' : 'この額縁はそのままです。近くで状態を確かめてから、もう一度操作できます。');
            }
        }
    }

    function request(player, original) {
        const { dimension, location: cell } = original;
        if (!nearby(player, dimension, cell)) return;
        if (!ready || active) {
            player.sendMessage('今は額縁を移せません。少し待ってから、もう一度操作してください。');
            return;
        }
        const sourceKey = locationKey(dimension.id, cell);
        const normal = eligibleNormal(original);
        if (!normal || probes.has(sourceKey)) {
            player.sendMessage('この額縁はそのままです。地図・写真や、コンパレーターに信号を送る額縁は移せません。');
            return;
        }
        try {
            const position = findClearSpace(dimension, cell);
            if (!position) {
                player.sendMessage('このチャンクには額縁の向きを確かめる空間がありません。元の額縁はそのままです。');
                return;
            }
            const facing = original.permutation.getState('facing_direction');
            const probe = { dimension: dimension.id, position, normal, type: original.typeId };
            const probeKey = locationKey(dimension.id, position);
            probes.set(probeKey, probe);
            save();
            const job = { player, dimension, cell, sourceKey, facing, probe, probeKey };
            try {
                buildProbe(dimension, original, probe);
                active = job;
                system.runTimeout(() => finishProbe(job), 6);
            } catch (error) {
                active = undefined;
                cleanup(probeKey, probe);
                throw error;
            }
        } catch (error) {
            console.warn(`[WallFrame] Could not inspect selected frame: ${error}`);
            if (player.isValid) player.sendMessage('額縁の向きを読み取れませんでした。元の額縁はそのままです。');
        }
    }

    world.afterEvents.worldLoad.subscribe(() => {
        try {
            const saved = world.getDynamicProperty(RECOVERY);
            const entries = saved === undefined ? [] : JSON.parse(String(saved));
            if (!Array.isArray(entries)) throw new Error('Expected a list of rotation probes');
            for (const probe of entries) {
                const vector = v => ['x', 'y', 'z'].every(axis => Number.isInteger(v?.[axis]));
                if (typeof probe?.dimension !== 'string' || !types.includes(probe.type) || !vector(probe.position) ||
                    !vector(probe.normal) || Math.abs(probe.normal.x) + Math.abs(probe.normal.y) + Math.abs(probe.normal.z) !== 1) {
                    unrecognized.push(probe);
                    continue;
                }
                probes.set(locationKey(probe.dimension, probe.position), probe);
            }
            ready = true;
        } catch (error) {
            // Retain an unrecognized journal on disk and avoid overwriting it with a new probe.
            console.warn(`[WallFrame] Cannot read rotation probe journal: ${error}`);
        }
    });
    system.runInterval(() => {
        if (ready) for (const [key, probe] of [...probes]) if (key !== active?.probeKey) cleanup(key, probe);
    }, 20);
    const isCurrent = block => active?.sourceKey === locationKey(block.dimension.id, block.location);
    world.beforeEvents.playerBreakBlock.subscribe(event => { if (isCurrent(event.block)) event.cancel = true; });
    world.beforeEvents.playerInteractWithBlock.subscribe(event => {
        const { player, block, itemStack } = event;
        if (isCurrent(block)) { event.cancel = true; return; }
        if (!types.includes(block.typeId) || !player.isSneaking || itemStack?.typeId !== 'minecraft:brush' || !canEdit(player)) return;
        event.cancel = true;
        if (!event.isFirstEvent) return;
        const { dimension, location, typeId } = block;
        const facing = block.permutation.getState('facing_direction');
        system.run(() => {
            if (!nearby(player, dimension, location) || !dimension.isChunkLoaded(location)) return;
            const current = dimension.getBlock(location);
            if (current?.typeId === typeId && current.permutation.getState('facing_direction') === facing) request(player, current);
        });
    });
    return request;
}
