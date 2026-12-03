import { CAMERA_VIEW_RANGE, dist, lens } from './geometry.js';
import { msg } from '../runtime/state.js';
import { CAM, blockStatus, cameraList, stillOwn } from '../storage/records.js';

export function checkCamera(p,c){if(!c||c.owner!==p.id||c.dim!==p.dimension.id){msg(p,'この場所から見られるカメラを選んでね。');return false} if(dist(p.location,lens(c))>CAMERA_VIEW_RANGE||blockStatus(c,CAM)!==true){msg(p,'カメラの近くで開いてね（48ブロック以内）。');return false}return true}

export function playableCamera(player, camera) {
  if (!camera) return undefined;
  const current = stillOwn(player, camera.k, camera.id);
  if (!current || current.dim !== player.dimension.id || dist(player.location, lens(current)) > CAMERA_VIEW_RANGE) return undefined;
  return { ...current, k: camera.k };
}

export function playableCheckedQueue(player, idSet, startCameraId = undefined) {
  const queue = [];
  for (const camera of cameraList(player)) {
    if (!idSet.has(camera.id)) continue;
    const current = playableCamera(player, camera);
    if (current) queue.push(current);
  }
  if (startCameraId !== undefined && queue.length > 1) {
    const idx = queue.findIndex(c => c.id === startCameraId);
    if (idx > 0) queue.push(...queue.splice(0, idx));
  }
  return queue;
}
