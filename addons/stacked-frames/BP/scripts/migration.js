import { BlockPermutation, BlockVolume, StructureSaveMode, system, world } from '@minecraft/server';
import { scanForFrames } from './scan-existing-frames.js';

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

export function startExistingFrameMigration(types, migrate, normalOf, preparingMap) {
    world.afterEvents.worldLoad.subscribe(() => {
        const recover = world.getDynamicProperty(RECOVERY);
        const probes = new Map((typeof recover === 'string' ? JSON.parse(recover) : [])
            .map(probe => [locationKey(probe.dimension, probe.position), probe]));
        const queue = new Map();
        const calibrated = new Set();
        let active;

        function save() {
            world.setDynamicProperty(RECOVERY, probes.size ? JSON.stringify([...probes.values()]) : undefined);
        }

        function cleanup(key, probe) {
            try {
                if (!clearProbe(world.getDimension(probe.dimension), probe)) return;
                probes.delete(key);
                save();
            } catch (error) {
                if (error.name !== 'LocationInUnloadedChunkError') console.warn(`[WallFrame] Rotation probe cleanup: ${error}`);
            }
        }

        function eligibleNormal(block) {
            if (!block || !types.includes(block.typeId)) return;
            const { dimension, location, permutation } = block;
            if (permutation.getState('item_frame_map_bit') || permutation.getState('item_frame_photo_bit')) return;
            if (preparingMap(block)) {
                const stack = block.getItemStack(1);
                if (!stack || stack.typeId === block.typeId) return;
            }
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

        function enqueue(block) {
            if (!types.includes(block.typeId)) return;
            const { dimension, location: cell } = block;
            const key = locationKey(dimension.id, cell);
            if (probes.has(key) || active?.sourceKey === key || queue.has(key) || queue.size >= 4096) return;
            if (!eligibleNormal(block)) return;
            queue.set(key, { dimension, cell });
        }

        function finishProbe(job, checkingEmpty = false) {
            const { dimension, cell, probe, probeKey, facing } = job;
            let calibrating = false;
            try {
                const original = dimension.getBlock(cell);
                if (original?.typeId !== probe.type || original.permutation.getState('facing_direction') !== facing ||
                    !eligibleNormal(original)) return;
                const { source, wire } = probeParts(probe);
                const copy = dimension.getBlock(source);
                const strength = dimension.getBlock(wire)?.getRedstonePower();
                if (!Number.isInteger(strength) || strength < 0 || strength > 8) return;
                const stack = original.getItemStack(1);
                if (checkingEmpty) {
                    if (strength !== 4 || copy?.getItemStack(1)?.typeId !== 'minecraft:paper') return;
                    calibrated.add(dimension.id);
                    if (!stack || stack.typeId === probe.type) migrate(original, () => ({ rotation: 0 }));
                    return;
                }
                if (copy?.typeId !== probe.type) return;
                if (strength > 0 ? !stack : stack && stack.typeId !== probe.type) return;
                if (strength === 0 && !calibrated.has(dimension.id)) {
                    // A frame containing its own item type resembles an empty frame. Verify the circuit first.
                    copy.setType(AIR);
                    world.structureManager.place(CALIBRATION, dimension, source, { includeEntities: false });
                    system.runTimeout(() => finishProbe(job, true), 6);
                    calibrating = true;
                    return;
                }
                if (strength > 0) calibrated.add(dimension.id);
                migrate(original, () => ({ item: strength > 0 ? stack : undefined, rotation: Math.max(0, strength - 1) }));
            } catch (error) {
                if (error.name !== 'LocationInUnloadedChunkError') console.warn(`[WallFrame] Could not convert existing item frame: ${error}`);
            } finally {
                if (!calibrating) {
                    cleanup(probeKey, probe);
                    active = undefined;
                }
            }
        }

        function startProbe(sourceKey, { dimension, cell }) {
            const original = dimension.getBlock(cell);
            const normal = eligibleNormal(original);
            if (!normal) return;
            const position = findClearSpace(dimension, cell);
            if (!position) return;
            const facing = original.permutation.getState('facing_direction');
            const probe = { dimension: dimension.id, position, normal, type: original.typeId };
            const probeKey = locationKey(dimension.id, position);
            probes.set(probeKey, probe);
            save();
            try {
                buildProbe(dimension, original, probe);
                active = { dimension, cell, sourceKey, facing, probe, probeKey };
                const job = active;
                system.runTimeout(() => finishProbe(job), 6);
            } catch (error) {
                cleanup(probeKey, probe);
                active = undefined;
                throw error;
            }
        }

        const isCurrent = block => active?.sourceKey === locationKey(block.dimension.id, block.location);
        world.beforeEvents.playerInteractWithBlock.subscribe(event => {
            if (event.itemStack?.typeId !== 'minecraft:filled_map' && isCurrent(event.block)) event.cancel = true;
        });
        world.beforeEvents.playerBreakBlock.subscribe(event => { if (isCurrent(event.block)) event.cancel = true; });
        world.afterEvents.playerInteractWithBlock.subscribe(({ block, isFirstEvent }) => { if (isFirstEvent) enqueue(block); });

        system.runInterval(() => {
            if (active || !queue.size) return;
            const [sourceKey, site] = queue.entries().next().value;
            queue.delete(sourceKey);
            try {
                if (site.dimension.isChunkLoaded(site.cell)) startProbe(sourceKey, site);
            } catch (error) {
                if (error.name !== 'LocationInUnloadedChunkError') console.warn(`[WallFrame] Could not inspect existing item frame: ${error}`);
            }
        }, 1);
        system.runInterval(() => {
            for (const [key, probe] of probes) if (key !== active?.probeKey) cleanup(key, probe);
        }, 20);
        scanForFrames(types, enqueue);
    });
}
