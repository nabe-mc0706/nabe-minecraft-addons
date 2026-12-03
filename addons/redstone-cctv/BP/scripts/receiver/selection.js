import { playableCamera, playableCheckedQueue } from '../camera/access.js';
import { begin } from '../camera/session.js';
import { DEFAULT } from './settings.js';
import { readTargets, saveTargets } from './targets.js';
import { msg } from '../runtime/state.js';
import { cameraList, write } from '../storage/records.js';

export function autoSelectSoleCamera(player, receiverKey, receiver) {
  if (!receiver || receiver.owner !== player.id || receiver.dim !== player.dimension.id ||
      receiver.cameraId > 0 || receiver.targets || receiver.program?.enabled) return receiver;
  const cameras = cameraList(player).filter(camera => playableCamera(player, camera));
  if (cameras.length !== 1) return receiver;
  return saveTargets(receiverKey, receiver, [cameras[0].id], write);
}

export function playCheckedCamera(player, receiverKey, receiver, kind) {
  const selected = new Set(readTargets(receiverKey, receiver));
  if (!selected.size) return;
  const settings = { ...DEFAULT, ...receiver };
  const queue = playableCheckedQueue(player, selected);
  if (!queue.length) {
    msg(player, 'チェックしたカメラの近くで映像を開いてね。');
    return;
  }

  // The first selected camera starts the patrol. Save its ID only after entering the view.
  if (settings.multiView !== false && queue.length >= 2) {
    if (begin(player, queue[0], {kind, settings, receiverKey, queue})) {
      write(receiverKey, { ...receiver, lastTarget: queue[0].id });
    }
    return;
  }

  // Without patrol, each signal advances once from the last saved camera.
  const next = queue.find(c => c.id > (receiver.lastTarget ?? 0)) ?? queue[0];
  if (begin(player, next, {kind, settings, receiverKey})) {
    write(receiverKey, { ...receiver, lastTarget: next.id });
  }
}

export function initialMonitorCamera(player, cameras, checked) {
  let latest;
  for (const camera of cameras) {
    if (!camera.needsAngleSave && camera.captureCheck?.sequence > (latest?.captureCheck.sequence ?? 0)) latest = camera;
  }
  if (latest) return latest;
  let newest;
  for (const camera of cameras) {
    if (camera.needsAngleSave || !playableCamera(player, camera)) continue;
    if (checked.has(camera.id)) return camera;
    if (!newest || (camera.angleSavedAt ?? 0) >= (newest.angleSavedAt ?? 0)) newest = camera;
  }
  return newest ?? cameras.find(camera => checked.has(camera.id)) ?? cameras[0];
}
