import { world } from '@minecraft/server';
import { CAMERA_VIEW_RANGE, LENS_OFFSET, forward, lens, pivot } from './geometry.js';
import { syncHead } from './heads.js';
import { read, write } from '../storage/records.js';

export const CAPTURE_SEQUENCE='cctv:last_capture_check';

export function nextCaptureSequence() {
  const stored = world.getDynamicProperty(CAPTURE_SEQUENCE);
  const previous = typeof stored === 'string' ? Number(stored) : stored;
  return typeof previous === 'number' && Number.isSafeInteger(previous) && previous >= 0 ? previous + 1 : 1;
}

// Keep the raycast detail available independently of the Mac client's saved image.

export function checkCapture(camera, rotation, sequence) {
  const result = { sequence, sight: 'unknown' };
  const direction = forward(rotation);
  const pivotHeight = pivot(camera).y - camera.pos.y;
  const blockExit = Math.min(.5 / Math.abs(direction.x), .5 / Math.abs(direction.z),
    (direction.y > 0 ? 1 - pivotHeight : pivotHeight) / Math.abs(direction.y));
  const offset = Math.max(LENS_OFFSET, blockExit + .001);
  try {
    const hit = world.getDimension(camera.dim).getBlockFromRay(lens(camera,rotation,offset),direction,{
      maxDistance: CAMERA_VIEW_RANGE - (offset - LENS_OFFSET), includeLiquidBlocks: true, includePassableBlocks: true,
    });
    if (hit) {
      result.sight = 'block';
      result.blockKey = hit.block.localizationKey;
    } else result.sight = 'clear';
  } catch {}
  return result;
}

export function markPhotoCaptured(camera, frameRequested) {
  if (!frameRequested || !camera?.k) return;
  const latest = read(camera.k);
  if (!latest || latest.id !== camera.id || latest.previewRevision !== camera.previewRevision || latest.photoCaptured) return;
  write(camera.k, { ...latest, photoCaptured: true });
}

export function saveCameraRotation(key, camera, rotation) {
  const sequence = nextCaptureSequence();
  const saved = {
    ...camera, pitch:rotation.x, yaw:rotation.y,
    previewRevision:(camera.previewRevision ?? 0) + 1, angleSavedAt:Date.now(),
    captureCheck:checkCapture(camera, rotation, sequence),
    photoCaptured: false,
  };
  delete saved.needsAngleSave;
  world.setDynamicProperty(CAPTURE_SEQUENCE, sequence);
  write(key, saved);
  syncHead({ ...saved, k:key });
  return saved;
}
