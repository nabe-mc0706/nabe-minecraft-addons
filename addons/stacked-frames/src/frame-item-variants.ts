const leather = /^minecraft:leather_(helmet|chestplate|leggings|boots|horse_armor)$/;
const dyeable = new Set(['minecraft:wolf_armor', ...[
    'helmet', 'chestplate', 'leggings', 'boots', 'horse_armor',
].map(part => `minecraft:leather_${part}`)]);
const potions = new Set(['minecraft:potion', 'minecraft:splash_potion', 'minecraft:lingering_potion']);
const dyeColors: Record<string, number> = {
    white: 0xf9fffe, orange: 0xf9801d, magenta: 0xc74ebd, light_blue: 0x3ab3da,
    yellow: 0xfed83d, lime: 0x80c71f, pink: 0xf38baa, gray: 0x474f52,
    light_gray: 0x9d9d97, cyan: 0x169c9c, purple: 0x8932b8, blue: 0x3c44aa,
    brown: 0x835432, green: 0x5e7c16, red: 0xb02e26, black: 0x1d1d21,
};
const effectAliases: Record<string, string> = {
    speed: 'movespeed', swiftness: 'movespeed', move_speed: 'movespeed',
    slowness: 'moveslowdown', move_slowdown: 'moveslowdown', haste: 'digspeed',
    mining_fatigue: 'digslowdown', strength: 'damageboost',
    instant_health: 'heal', healing: 'heal', instant_damage: 'harm', harming: 'harm',
    jump_boost: 'jump', leaping: 'jump', jumpboost: 'jump', fire_resistance: 'fireresistance',
    water_breathing: 'waterbreathing', night_vision: 'nightvision',
    slow_falling: 'slowfall', slowfalling: 'slowfall', turtle_master: 'turtlemaster',
    wind_charged: 'windcharged', health_boost: 'healthboost',
    water: 'base', water_bottle: 'base', waterbottle: 'base',
    empty: 'base', emptypotion: 'base', mundane: 'base', thick: 'base', awkward: 'base',
};
import type { ItemStack } from '@minecraft/server';
function dyeName(item: ItemStack, category: string) {
    const parts = item.localizationKey?.toLowerCase().split('.');
    if (parts?.[1] !== category) return undefined;
    const key = parts[2]?.replace('lightblue', 'light_blue').replace('lightgray', 'light_gray');
    return key === 'silver' ? 'light_gray' : key;
}

function dyeComponent(item: ItemStack) {
    try {
        return item.getComponent('minecraft:dyeable');
    } catch {
        return undefined;
    }
}

function effectId(item: ItemStack) {
    try {
        const component = item.getComponent('minecraft:potion');
        const effect = component && 'potionEffectType' in component ? component.potionEffectType : undefined;
        const id = effect && typeof effect === 'object' && 'id' in effect ? effect.id : undefined;
        if (id && typeof id === 'string') {
            const token = id.slice(id.lastIndexOf(':') + 1).toLowerCase().replace(/^(strong|long)_/, '');
            return effectAliases[token] ?? token;
        }
    } catch { /* Earlier stable builds can use the localization key. */ }
    const token = item.localizationKey?.match(/(?:potion\.|tipped_arrow\.effect\.)([a-z_]+)/i)?.[1]?.toLowerCase();
    return token ? (effectAliases[token] ?? token) : token;
}

export function displayKey(item: ItemStack | undefined) {
    if (!item) return undefined;
    const id = item.typeId;
    if (id === 'minecraft:bed') return `minecraft:bed.${dyeName(item, 'bed') ?? 'white'}`;
    if (id === 'minecraft:elytra') {
        const durability = item.getComponent('minecraft:durability');
        if (durability && durability.damage >= durability.maxDurability - 1) return 'minecraft:elytra.broken';
    }
    if (id === 'minecraft:wolf_armor' && dyeComponent(item)?.color) return 'minecraft:wolf_armor.dyed';
    if (potions.has(id)) return `${id}.${effectId(item) ?? 'base'}`;
    if (id === 'minecraft:arrow') {
        const effect = effectId(item);
        if (effect && effect !== 'base') return `minecraft:tipped_arrow.${effect}`;
    }
    return id;
}

export function spriteTint(item: ItemStack) {
    if (!dyeable.has(item.typeId)) return 0xffffff;
    const color = dyeComponent(item)?.color;
    if (!color) return leather.test(item.typeId) ? 0xa06540 : 0xffffff;
    const channels = [color.red, color.green, color.blue];
    const units = channels.some(channel => channel > 1) ? 1 : 255;
    return channels.reduce((rgb, channel) => rgb * 256 + Math.max(0, Math.min(255, Math.round(channel * units))), 0);
}

export function bannerTint(item: ItemStack) {
    const color = item.typeId === 'minecraft:banner' ? dyeName(item, 'banner') : undefined;
    return color ? (dyeColors[color] ?? 0xffffff) : 0xffffff;
}
