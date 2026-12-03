import { ItemStack } from '@minecraft/server';

export const PLACED_BY = 'wallframe:placed_by';
export const PACKING = 'wallframe:packing';
export const RECOVERY_RADIUS = 8;
const RECIPIENT = 'wallframe:packing_player';

// The recovery stage and private slot are both saved on the frame.
// After a native slot move an empty source shows that this delivery has finished.
export function packFrame(frame, destination, playerId, frameType, remove) {
    const source = frame.getComponent('minecraft:inventory')?.container;
    if (!source || !destination) throw new Error('Frame or player inventory unavailable');
    let stage = frame.getDynamicProperty(PACKING);
    const owner = frame.getDynamicProperty(PLACED_BY) ?? frame.getDynamicProperty(RECIPIENT);
    if (owner !== undefined && owner !== playerId) return 'denied';
    if (stage !== undefined && !['contents', 'prepare', 'frame'].includes(stage)) {
        throw new Error('Unrecognized frame recovery stage');
    }

    const item = source.getItem(0);
    const needed = stage === 'frame' ? Number(!!item) : 1 + Number(!!item && stage !== 'prepare');
    const free = [];
    for (let i = 0; i < destination.size && free.length < needed; i++) {
        if (!destination.getItem(i)) free.push(i);
    }
    if (free.length < needed) return 'full';
    if (owner === undefined) frame.setDynamicProperty(RECIPIENT, playerId);
    if (stage === undefined) {
        frame.setDynamicProperty(PACKING, 'contents');
        stage = 'contents';
    }
    if (stage === 'contents') {
        if (item) source.moveItem(0, free.shift(), destination);
        frame.setDynamicProperty(PACKING, 'prepare');
        stage = 'prepare';
    }
    if (stage === 'prepare') {
        // A failure just after setItem leaves the already prepared frame here.
        const prepared = source.getItem(0);
        if (prepared && (prepared.typeId !== frameType || prepared.amount !== 1)) throw new Error('Unexpected item in recovery slot');
        if (!prepared) source.setItem(0, new ItemStack(frameType, 1));
        frame.setDynamicProperty(PACKING, 'frame');
    }
    const remaining = source.getItem(0);
    if (remaining) {
        if (remaining.typeId !== frameType || remaining.amount !== 1) throw new Error('Unexpected frame item in recovery slot');
        source.moveItem(0, free.shift(), destination);
    }
    remove(frame);
    return 'recovered';
}
