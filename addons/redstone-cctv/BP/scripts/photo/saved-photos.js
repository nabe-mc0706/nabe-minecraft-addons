import { photoFiles } from '../photo-files.js';

const slotsByNumber = new Map();
for (const [slot, photo] of Object.entries(photoFiles)) {
  if (!slotsByNumber.has(photo.cameraId)) slotsByNumber.set(photo.cameraId, []);
  slotsByNumber.get(photo.cameraId).push(slot);
}

export function catalogPhoto(slot) {
  return typeof slot === 'string' && /^[a-f0-9]{32}$/.test(slot) ? photoFiles[slot] : undefined;
}

export function matchesCamera(photo, camera) {
  return !!(photo && camera && photo.cameraId === camera.id && photo.owner === camera.owner &&
    photo.dimension === camera.dim && photo.position.x === camera.pos.x &&
    photo.position.y === camera.pos.y && photo.position.z === camera.pos.z);
}

export function savedPhoto(camera) {
  const photo = catalogPhoto(camera?.photoSlot);
  return matchesCamera(photo, camera) ? photo : undefined;
}

export function photoToRegister(camera, album) {
  if (!camera || camera.needsAngleSave || savedPhoto(camera)) return undefined;
  let matched;
  for (const slot of slotsByNumber.get(camera.id) ?? []) {
    const photo = photoFiles[slot];
    if ((album && album !== photo.album) || !matchesCamera(photo, camera)) continue;
    // Single-player worlds reuse the same owner ID and often the same coordinates.
    // A new capture belongs to this world, even if a bundled example occupied that spot.
    if (!album && (camera.photoCaptured || camera.previewRevision > 0 || !samePhotoAngle(photo, camera))) continue;
    if (matched) return undefined;
    matched = slot;
  }
  return matched;
}

function samePhotoAngle(photo, camera) {
  const yawDifference = ((camera.yaw - photo.yaw + 540) % 360) - 180;
  return Math.abs(camera.pitch - photo.pitch) < .05 && Math.abs(yawDifference) < .05;
}

export function photoCaption(photo,camera) {
  return (samePhotoAngle(photo,camera) ? '撮影した日時' : '前の向きで撮った写真') + '\n' + photo.dateLabel;
}
