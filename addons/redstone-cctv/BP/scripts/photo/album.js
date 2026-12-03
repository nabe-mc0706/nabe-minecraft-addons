import { world } from '@minecraft/server';
import { catalogPhoto, matchesCamera, photoToRegister, savedPhoto } from './saved-photos.js';
import { msg } from '../runtime/state.js';
import { read, stillOwn, write } from '../storage/records.js';
import { cameraNumber } from '../ui/forms.js';

const PHOTO_ALBUM = 'cctv:photo_album';

export function registerPhoto(player, camera, slot) {
  if (!slot || !camera) return;
  const current = stillOwn(player, camera.k, camera.id);
  if (!current || !matchesCamera(catalogPhoto(slot), current)) {
    msg(player, 'カメラの近くで写真を登録してね。');
    return;
  }
  write(camera.k, {...current, photoSlot:slot});
  msg(player, cameraNumber(camera.id) + 'に写真を登録したよ。');
}

export function linkImportedPhotos(cameras) {
  let album = world.getDynamicProperty(PHOTO_ALBUM);
  if (!album) {
    const linked = new Set(cameras.map(camera => savedPhoto(camera)?.album).filter(Boolean));
    if (linked.size !== 1) return undefined;
    album = linked.values().next().value;
    world.setDynamicProperty(PHOTO_ALBUM, album);
  }
  for (const camera of cameras) {
    if (camera.photoSlot) continue;
    const slot = photoToRegister(camera, album);
    if (!slot) continue;
    const current = read(camera.k);
    if (!current || current.id !== camera.id || current.owner !== camera.owner || current.photoSlot ||
        photoToRegister(current, album) !== slot) continue;
    write(camera.k, {...current, photoSlot:slot});
    camera.photoSlot = slot;
  }
  return album;
}
