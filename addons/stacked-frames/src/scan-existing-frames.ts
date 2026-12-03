import { type Block, type Player, BlockVolume, system, world } from '@minecraft/server';

const CHUNK_SIZE = 16;
const SECTION_HEIGHT = 32;
const CHUNK_RADIUS = 2;
const RESCAN_INTERVAL = 1200;

function* nearbyChunks(players: Pick<Player, 'dimension' | 'location'>[]) {
    // Visit each player's current chunk first, then work outward.
    const seen = new Set();
    for (let radius = 0; radius <= CHUNK_RADIUS; radius++) {
        for (const { dimension, location } of players) {
            const chunkX = Math.floor(location.x / CHUNK_SIZE);
            const chunkZ = Math.floor(location.z / CHUNK_SIZE);
            for (let dx = -radius; dx <= radius; dx++) {
                for (let dz = -radius; dz <= radius; dz++) {
                    if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue;
                    const x = (chunkX + dx) * CHUNK_SIZE;
                    const z = (chunkZ + dz) * CHUNK_SIZE;
                    const key = `${dimension.id}:${x},${z}`;
                    if (seen.has(key)) continue;
                    seen.add(key);
                    yield { dimension, x, z, key };
                }
            }
        }
    }
}

export function scanForFrames(types: string[], migrate: (block: Block) => void) {
    const query = { includeTypes: types };
    const scanned = new Map<string, number>();
    let running = false;

    function* scan(players: Pick<Player, 'dimension' | 'location'>[]) {
        try {
            for (const { dimension, x, z, key } of nearbyChunks(players)) {
                if (scanned.has(key)) continue;
                const { min, max } = dimension.heightRange;
                for (let y = min; y < max; y += SECTION_HEIGHT) {
                    const start = { x, y, z };
                    if (!dimension.isChunkLoaded(start)) break;
                    const end = { x: x + CHUNK_SIZE - 1, y: Math.min(y + SECTION_HEIGHT, max) - 1, z: z + CHUNK_SIZE - 1 };
                    const found = dimension.getBlocks(new BlockVolume(start, end), query, true);
                    for (const location of found.getBlockLocationIterator()) {
                        try {
                            const block = dimension.getBlock(location);
                            if (block) migrate(block);
                        } catch (error) {
                            if (!(error instanceof Error && error.name === 'LocationInUnloadedChunkError')) console.warn(`[WallFrame] Existing frame: ${error}`);
                        }
                        yield;
                    }
                    if (end.y === max - 1) scanned.set(key, system.currentTick + RESCAN_INTERVAL);
                    yield;
                }
            }
        } finally {
            running = false;
        }
    }

    system.runInterval(() => {
        if (running) return;
        for (const [key, deadline] of scanned) {
            if (deadline <= system.currentTick) scanned.delete(key);
        }
        const players = world.getAllPlayers().map(({ dimension, location }) => ({ dimension, location }));
        if (!players.length) return;
        running = true;
        system.runJob(scan(players));
    }, 20);
}
