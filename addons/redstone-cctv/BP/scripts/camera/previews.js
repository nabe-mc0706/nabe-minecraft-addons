import { HudElement, HudVisibility, system, world } from '@minecraft/server';

const CACHE_SCOPE = 'cctv:preview_scope';
const OLD_SCAN_RECOVERY = 'cctv:snapshot_hud';
const PREVIEW_HUD = 'cctv:preview_hud';
const HUD_ELEMENTS = Object.values(HudElement).filter(element => typeof element === 'number');
const HUD_SETTLE_TICKS = 5;
const DIGITS = '012345689abcde';
const TAG_START = '§r§f§f§r';
export const PREVIEW_MARKER_TICKS = HUD_SETTLE_TICKS + 15;
const activeMarkers = new Map();
let scope;

function worldScope() {
  if (scope) return scope;
  const stored = world.getDynamicProperty(CACHE_SCOPE);
  if (typeof stored === 'string' && stored.length) {
    scope = stored;
  } else {
    scope = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    world.setDynamicProperty(CACHE_SCOPE, scope);
  }
  return scope;
}

function thumbnailKey(camera) {
  const { x, y, z } = camera.pos;
  const identity = `${worldScope()}|${camera.dim}|${camera.id}|${x},${y},${z}`;
  let high = 0x811c9dc5;
  let low = 0x85ebca6b;
  for (let index = 0; index < identity.length; index++) {
    const code = identity.charCodeAt(index);
    high = Math.imul(high ^ code, 0x01000193);
    low = Math.imul(low ^ code, 0x27d4eb2d) ^ (low >>> 13);
  }
  return (high >>> 0).toString(16).padStart(8, '0') + (low & 0xffff).toString(16).padStart(4, '0');
}

function setBits(camera) {
  const key = thumbnailKey(camera);
  const bits = [];
  for (let nibble = 0; nibble < key.length; nibble++) {
    const value = Number.parseInt(key[nibble], 16);
    for (let bit = 0; bit < 4; bit++) {
      if (value & (8 >> bit)) bits.push(nibble * 4 + bit);
    }
  }
  return bits;
}

export function previewCaption(camera, label) {
  // Minecraft formatting codes carry the lookup key without adding visible caption text.
  const tags = setBits(camera).map(bit => `§f§${DIGITS[Math.floor(bit / DIGITS.length)]}§${DIGITS[bit % DIGITS.length]}`);
  return `${label}${TAG_START}${tags.join('')}§r`;
}

export function markCameraView(player, camera, onComplete = undefined) {
  const playerId = player.id;
  const bits = setBits(camera).map(bit => `[${bit}]`).join('');
  endCameraPreview(player);
  try {
    const display = player.onScreenDisplay;
    const previous = display.getHiddenHudElements();
    const hide = HUD_ELEMENTS.filter(element => !previous.includes(element));
    player.setDynamicProperty(PREVIEW_HUD, JSON.stringify(hide));
    if (hide.length) display.setHudVisibility(HudVisibility.Hide, hide);
    display.setActionBar('§r');
    const marker = Symbol();
    let frameRequested = false;
    activeMarkers.set(playerId, marker);
    system.runTimeout(() => {
      if (activeMarkers.get(playerId) !== marker || !player.isValid) return;
      try {
        display.setTitle(`CCTV_FRAME | ${bits}`, {
          fadeInDuration: 0, stayDuration: PREVIEW_MARKER_TICKS - HUD_SETTLE_TICKS, fadeOutDuration: 0,
        });
        frameRequested = true;
      } catch (error) {
        console.warn(`[CCTV preview] ${String(error)}`);
      }
    }, HUD_SETTLE_TICKS);
    system.runTimeout(() => {
      if (activeMarkers.get(playerId) !== marker) return;
      endCameraPreview(player);
      if (onComplete) {
        try { onComplete(frameRequested); } catch (error) { console.warn(`[CCTV preview callback] ${String(error)}`); }
      }
    }, PREVIEW_MARKER_TICKS);
  } catch (error) {
    endCameraPreview(player);
    console.warn(`[CCTV preview] ${String(error)}`);
    if (onComplete) {
      try { onComplete(false); } catch {}
    }
  }
}

export function forgetCameraPreview(playerId) {
  activeMarkers.delete(playerId);
}

export function endCameraPreview(player) {
  const marked = activeMarkers.delete(player.id);
  if (!player.isValid) return;
  try {
    const saved = player.getDynamicProperty(PREVIEW_HUD);
    if (marked || typeof saved === 'string') {
      player.onScreenDisplay.setTitle('CCTV_FRAME | END', {fadeInDuration: 0, stayDuration: 1, fadeOutDuration: 0});
    }
    if (typeof saved === 'string') {
      const hide = JSON.parse(saved);
      if (hide.length) player.onScreenDisplay.setHudVisibility(HudVisibility.Reset, hide);
      player.setDynamicProperty(PREVIEW_HUD, undefined);
    }
  } catch (error) {
    console.warn(`[CCTV preview] ${String(error)}`);
  }
}

export function recoverOldScan(player) {
  const saved = player.getDynamicProperty(OLD_SCAN_RECOVERY);
  if (typeof saved !== 'string') return;
  try {
    const hidden = JSON.parse(saved);
    player.camera.clear();
    if (hidden.length) player.onScreenDisplay.setHudVisibility(HudVisibility.Reset, hidden);
    player.setDynamicProperty(OLD_SCAN_RECOVERY, undefined);
  } catch (error) {
    console.warn(`[CCTV old scan recovery] ${String(error)}`);
  }
}
