import { system } from '@minecraft/server';
import { ModalFormData } from '@minecraft/server-ui';
import { playableCamera, playableCheckedQueue } from '../camera/access.js';
import { clamp } from '../camera/geometry.js';
import { designStudio } from '../camera/menu.js';
import { runCameraProgram } from '../camera/playback.js';
import { begin, confirmPlacedCamera, finishView, stop } from '../camera/session.js';
import { linkImportedPhotos, registerPhoto } from '../photo/album.js';
import { photoToRegister } from '../photo/saved-photos.js';
import { CAMERAS_PER_PAGE, decodeReceiverAction, hideListHud, receiverListForm, restoreListHud } from './list.js';
import { autoSelectSoleCamera, initialMonitorCamera, playCheckedCamera } from './selection.js';
import { DEFAULT, FADE, INSTANT, transitionLabel } from './settings.js';
import { readTargets, saveTargets } from './targets.js';
import { forms, msg, sessions, sfx } from '../runtime/state.js';
import { cameraList, read, rxOwned, write } from '../storage/records.js';
import { openStudio } from '../studio/editor.js';
import { TAG_EDITOR_FORM, RXICON, af, choose, editName, open, showReady, slide, values } from '../ui/forms.js';

export function returnToGrid(player, session, force = false) {
  if (session.ending && !force) return;
  const receiverKey = session.receiverKey;
  finishView(player, session, () => {
    stop(player, '');
    if (player.isValid && rxOwned(player, receiverKey)) open(player, () => selectCamera(player, receiverKey));
  }, force);
}

export async function selectCamera(player, receiverKey) {
  if (!rxOwned(player,receiverKey)) {msg(player,'この受信機を置いた人が設定できるよ。');return}
  const token = forms.get(player.id);
  const valid = () => player.isValid && forms.get(player.id)===token &&
    rxOwned(player,receiverKey)?.dim===player.dimension.id;
  const initial = autoSelectSoleCamera(player, receiverKey, read(receiverKey));
  const checked = new Set(readTargets(receiverKey, initial));
  let page = 0;
  let selectedId, firstId, focus;
  try {
    while (valid()) {
      const rxNow = { ...DEFAULT, ...rxOwned(player, receiverKey) };
      const cameras = cameraList(player);
      const album = linkImportedPhotos(cameras);
      const selected = cameras.find(c=>c.id===selectedId) ?? initialMonitorCamera(player,cameras,checked);
      if (selectedId === undefined && selected?.captureCheck) {
        firstId = selected.id;
        focus = {id:firstId, column:0};
      }
      selectedId = selected?.id;
      const firstIndex = cameras.findIndex(camera=>camera.id===firstId);
      if (firstIndex > 0) cameras.unshift(cameras.splice(firstIndex,1)[0]);
      const lastPage = Math.max(0, Math.ceil(cameras.length / CAMERAS_PER_PAGE) - 1);
      page = Math.min(page, lastPage);
      const start = page * CAMERAS_PER_PAGE;
      const pageCameras = cameras.slice(start, start + CAMERAS_PER_PAGE);
      const checkedCount = cameras.filter(camera => checked.has(camera.id)).length;
      const watch = selected && playableCamera(player,selected);
      hideListHud(player);
      const importSlot = photoToRegister(selected, album);
      const form = receiverListForm(pageCameras, selected, checked, !!watch, focus, importSlot, page, cameras.length, checkedCount, rxNow);
      const response = await showReady(player, form, valid);
      if (!valid() || !response || response.canceled) return;
      const decoded = decodeReceiverAction(response.selection ?? -1);
      if (decoded.action === 'cancel' || decoded.action === 'none') return;

      // Persist client-side zero-blink (multiView, interval) whenever any encoded action button is pressed!
      let activeRx = rxNow;
      if (decoded.multiView !== undefined && decoded.interval !== undefined) {
        const latestRx = rxOwned(player, receiverKey);
        if (latestRx && (latestRx.multiView !== decoded.multiView || latestRx.interval !== decoded.interval)) {
          const updated = { ...latestRx, multiView: decoded.multiView, interval: decoded.interval };
          write(receiverKey, updated);
          activeRx = { ...DEFAULT, ...updated };
        }
      }

      if (decoded.action === 'save') {
        const ids = cameraList(player).filter(c=>checked.has(c.id)).map(c=>c.id);
        saveTargets(receiverKey, rxOwned(player, receiverKey), ids, write);
        const modeHint = activeRx.multiView !== false && ids.length >= 2
          ? `（${ids.length}台を ${activeRx.interval}秒ごとに順番表示）`
          : '';
        msg(player, `選択を保存したよ${modeHint}。受信機にレッドストーン信号を送ると映るよ！`);
        return;
      }

      if (decoded.action === 'watch') {
        restoreListHud(player);
        const multiReady = activeRx.multiView !== false && checkedCount >= 2;
        if (multiReady) {
          const queue = playableCheckedQueue(player, checked, selected?.id);
          if (!queue.length) {
            msg(player, 'チェックしたカメラの近くで開いてね（48ブロック以内）。');
          } else if (begin(player, queue[0], 'inspect', activeRx, receiverKey, queue)) {
            const view = sessions.get(player.id);
            while (valid() && sessions.get(player.id) === view) await system.waitTicks(2);
          }
        } else if (watch && begin(player, watch, 'inspect', activeRx, receiverKey)) {
          const view = sessions.get(player.id);
          while (valid() && sessions.get(player.id) === view) await system.waitTicks(2);
        }
      } else if (decoded.action === 'confirm') {
        if (selected?.needsAngleSave) {
          const confirmed = watch ? confirmPlacedCamera(player, selected) : undefined;
          if (confirmed) {
            firstId = confirmed.id;
            focus = {id:firstId, column:0};
            restoreListHud(player);
            if (begin(player, confirmed, 'capture', DEFAULT, receiverKey)) {
              const cap = sessions.get(player.id);
              while (valid() && sessions.get(player.id) === cap) await system.waitTicks(2);
            }
          }
        } else {
          registerPhoto(player, selected, importSlot);
        }
      } else if (decoded.action === 'previous' || decoded.action === 'next') {
        page = clamp(page + (decoded.action === 'next' ? 1 : -1), 0, lastPage);
        focus = undefined;
      } else if (decoded.action === 'design') {
        if (cameras.length) {
          sfx(player, 'random.click', 0.55, 1.05);
          /** @type {import('../camera/program-types.js').DesignScope} */
          const initialScope = selected
            ? { mode: 'single', cameraKey: selected.k, cameraId: selected.id }
            : (checked.size ? { mode: 'checked' } : { mode: 'all' });
          const outcome = await designStudio(player, { receiverKey, initialScope, checkedSet: checked, valid });
          // Close the entire GUI immediately when the user hits "このデザインで決定！"
          if (outcome === 'applied') return;
        }
      } else if (decoded.action === 'program') {
        sfx(player, 'random.click', 0.55, 1.15);
        const outcome = await openStudio(player, receiverKey, {
          readRx: k => rxOwned(player, k),
          writeRx: (k, v) => write(k, v),
          camerasFn: p => cameraList(p),
          show: (p, f, v) => showReady(p, f, v),
          valid,
          sfx,
          msg,
          runTestProgram: async (p, rk, prog) => {
            restoreListHud(p);
            await runCameraProgram(p, rk, prog, true);
          },
        });
        if (outcome === 'saved' || outcome === 'unchanged') return;
      } else if (decoded.action === 'camera') {
        const row = decoded.rowIndex;
        const camera = pageCameras[Math.floor(row / 3)];
        if (!camera) continue;
        const action = row % 3;
        focus = {id:camera.id, column:action};
        if (action === 0) selectedId = camera.id;
        if (action === 1) await editName(player, camera, valid);
        if (action === 2) {
          if (checked.has(camera.id)) checked.delete(camera.id);
          else checked.add(camera.id);
        }
      }
    }
  } finally {
    if (player.isValid && forms.get(player.id) === token) restoreListHud(player);
  }
}

async function receiverDetails(player, key, settings) {
  const form = new ModalFormData().title(TAG_EDITOR_FORM + '受信機の詳細設定')
    .dropdown('自分の視点に戻るタイミング', ['決めた時間がたったとき', '信号が切れたとき（最長120秒）'], { defaultValueIndex: settings.mode });
  slide(form, '1台表示の時間（秒）', 1, 120, 1, settings.seconds);
  form.toggle('複数カメラを順番にまとめて見る', { defaultValue: settings.multiView !== false });
  slide(form, 'カメラ切替の間隔（秒）', 1, 60, 1, Math.round(settings.interval ?? 5));
  form.dropdown('切り替え演出', ['演出なし', 'フェード', '滑らかに移動'], { defaultValueIndex: settings.transition });
  slide(form, '滑らかな移動（秒）', 0.2, 5, 0.1, settings.ease);
  slide(form, 'フェードイン（秒）', 0.1, 3, 0.05, settings.fadeIn);
  slide(form, '色保持（秒）', 0.1, 3, 0.05, settings.hold);
  slide(form, 'フェードアウト（秒）', 0.1, 3, 0.05, settings.fadeOut);
  form.dropdown('フェード色', ['黒', '白', '暗い青'], { defaultValueIndex: settings.color });
  const response = await values(player, form);
  const latest = rxOwned(player, key);
  if (!response || !latest) return;
  const mode = Number(response[0]);
  const seconds = Number(response[1]);
  const multiView = Boolean(response[2]);
  const interval = Number(response[3]);
  const transition = Number(response[4]);
  const ease = Number(response[5]);
  const fadeIn = Number(response[6]);
  const hold = Number(response[7]);
  const fadeOut = Number(response[8]);
  const color = Number(response[9]);
  write(key, { ...latest, mode, seconds, multiView, interval, transition, ease, fadeIn, hold, fadeOut, color });
  msg(player, '受信機の設定を保存しました。');
}

async function receiverMenu(player, key) {
  while (player.isValid) {
    const receiver = rxOwned(player, key);
    if (!receiver) return false;
    const current = { ...DEFAULT, ...receiver };
    const selected = readTargets(key, receiver).length;
    const status = selected ? `チェック ${selected}台` : '接続なし';
    const label = transitionLabel(current);
    const form = af(`受信機の設定｜${status}  /  ${label}`, '視点を切り替えるときの演出を選べます。')
      .button(label === '演出なし' ? '✓ 演出なし' : '演出なし', 'textures/ui/cctv/icons/effect_instant')
      .button(label === '黒フェード' ? '✓ 黒フェード' : '黒フェード', 'textures/ui/cctv/icons/effect_fade')
      .button('監視モニターに戻る')
      .button('デザインを変更')
      .button(selected ? '映像を試す' : '§7映像を試す', RXICON)
      .button('詳細設定')
      .button(selected ? 'チェックを解除' : '§7チェックを解除')
      .button('閉じる');
    const choice = await choose(player, form);
    const latest = rxOwned(player, key);
    if (!latest || choice < 0 || choice === 7) return false;
    if (choice === 2) return true;
    if (choice === 3) {
      const outcome = await designStudio(player, {
        receiverKey: key,
        initialScope: selected ? { mode: 'checked' } : { mode: 'all' },
      });
      if (outcome === 'back') continue;
      return false;
    }
    if (choice === 4) {
      playCheckedCamera(player, key, latest, 'pick');
      return false;
    }
    if (choice === 5) {
      await receiverDetails(player, key, { ...DEFAULT, ...latest });
      continue;
    }
    if (choice === 6 && selected) {
      saveTargets(key, latest, [], write);
      continue;
    }
    if (choice === 0 || choice === 1) {
      const effect = choice === 0 ? { transition: INSTANT } : { transition: FADE, color: 0 };
      write(key, { ...latest, ...effect });
    }
  }
  return false;
}
