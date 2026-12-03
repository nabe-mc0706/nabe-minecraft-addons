import { LiquidType } from '@minecraft/server';

export function isSign(type) {
    return type === 'minecraft:sign' || type.endsWith('_sign');
}

export function isBannerBlock(type) {
    return /^minecraft:(?:\w+_)?(?:wall|standing)_banner$/.test(type);
}

// Bedrock's older numbered slabs and its current wood/stone names coexist in saved worlds.
const slabName = /(?:^|_)slab\d*(?:_|$)/;
const doubleName = /(?:^|_)double(?:_|$)/;
const partialShape = /(?:slab\d*|stairs|trapdoor|door|fence|fence_gate|wall|glass_pane|chest|carpet|soul_sand|lily_pad|waterlily|button|lever|pressure_plate|torch)$/;
const solidShape = /(?:^|_)(?:glass|leaves2?|ice|slime|honey_block)$/;

export function occupiesCell(block) {
    const type = block.typeId;
    if (block.isAir || block.isLiquid || isSign(type) || isBannerBlock(type) ||
        type === 'minecraft:frame' || type === 'minecraft:glow_frame') return false;
    if (type.startsWith('minecraft:')) {
        const name = type.slice('minecraft:'.length);
        if (slabName.test(name) && doubleName.test(name)) return true;
        if (partialShape.test(name)) return false;
        if (solidShape.test(name)) return true;
    }
    return block.isLiquidBlocking(LiquidType.Water);
}
