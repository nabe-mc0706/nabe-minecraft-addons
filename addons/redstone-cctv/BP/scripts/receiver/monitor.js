import { system } from '@minecraft/server';
import { ModalFormData } from '@minecraft/server-ui';
import { playableCamera, playableCheckedQueue } from '../camera/access.js';
import { clamp } from '../camera/geometry.js';
import { designStudio } from '../camera/menu.js';
import { runCameraProgram } from '../camera/playback.js';
import { begin, confirmPlacedCamera, finishView, stop } from '../camera/session.js';
import { linkImportedPhotos, registerPhoto } from '../photo/album.js';
import { photoToRegister } from '../photo/saved-photos.js';
import { CAMERAS_PER_PAGE, INTERVAL_STEPS, decodeReceiverAction, hideListHud, nearestIntervalIndex, receiverListForm, restoreListHud } from './list.js';
import { autoSelectSoleCamera, initialMonitorCamera, playCheckedCamera } from './selection.js';
import { DEFAULT, FADE, INSTANT, transitionLabel } from './settings.js';
import { readTargets, sameTargetSelection, saveTargets } from './targets.js';
import { selectReceiverEffect } from './effects.js';
import { RECEIVER_FADE_COLORS } from './fade-colors.js';
import { receiverReturnsOnPowerOff } from './return-condition.js';
import { forms, msg, sessions, sfx } from '../runtime/state.js';
import { cameraList, rxOwned, write } from '../storage/records.js';
import { openStudio } from '../studio/editor.js';
import { TAG_EDITOR_FORM, RXICON, af, editName, open, showReady, slide } from '../ui/forms.js';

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
  let selection = autoSelectSoleCamera(player, receiverKey, rxOwned(player, receiverKey));
  let checked = new Set(readTargets(receiverKey, selection));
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
        focus = {id:firstId, column:'photo'};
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

      const latest = rxOwned(player, receiverKey);
      if (!latest) return;
      const activeRx = {...DEFAULT, ...latest};
      const controls = {};
      // 詳細設定で選んだ9秒などは、モニターでは最寄りの候補で表示される。未変更なら元の秒数を残す。
      if (decoded.multiView !== undefined && decoded.multiView !== (rxNow.multiView !== false)) {
        controls.multiView = decoded.multiView;
      }
      if (decoded.interval !== undefined && decoded.interval !== INTERVAL_STEPS[nearestIntervalIndex(rxNow.interval)]) {
        if (activeRx.interval !== rxNow.interval && activeRx.interval !== decoded.interval) {
          msg(player, '巡回の間隔が変わったよ。表示を確認してね。');
          continue;
        }
        controls.interval = decoded.interval;
      }
      Object.assign(activeRx, controls);

      if (decoded.action === 'save') {
        if (!sameTargetSelection(latest, selection)) {
          selection = latest;
          checked = new Set(readTargets(receiverKey, latest));
          msg(player, '保存中のカメラ選択が変わったよ。最新のチェックを確認してね。');
          continue;
        }
        const ids = cameraList(player).filter(c=>checked.has(c.id)).map(c=>c.id);
        saveTargets(receiverKey, selection, ids, write, controls);
        const modeHint = activeRx.multiView !== false && ids.length >= 2
          ? `（${ids.length}台を ${activeRx.interval}秒ごとに順番表示）`
          : '';
        msg(player, `選択を保存したよ${modeHint}。受信機にレッドストーン信号を送ると映るよ！`);
        return;
      }

      if (Object.keys(controls).length) write(receiverKey, {...latest, ...controls});
      if (decoded.action === 'settings') {
        if (!await receiverMenu(player, receiverKey, valid)) return;
        const updated = rxOwned(player, receiverKey);
        if (!updated) return;
        if (!sameTargetSelection(selection, updated)) {
          selection = updated;
          checked = new Set(readTargets(receiverKey, updated));
        }
        continue;
      }

      if (decoded.action === 'watch') {
        restoreListHud(player);
        const multiReady = activeRx.multiView !== false && checkedCount >= 2;
        if (multiReady) {
          const queue = playableCheckedQueue(player, checked, selected?.id);
          if (!queue.length) {
            msg(player, 'チェックしたカメラの近くで開いてね（48ブロック以内）。');
          } else if (begin(player, queue[0], {kind:'inspect', settings:activeRx, receiverKey, queue})) {
            const view = sessions.get(player.id);
            while (valid() && sessions.get(player.id) === view) await system.waitTicks(2);
          }
        } else if (watch && begin(player, watch, {kind:'inspect', settings:activeRx, receiverKey})) {
          const view = sessions.get(player.id);
          while (valid() && sessions.get(player.id) === view) await system.waitTicks(2);
        }
      } else if (decoded.action === 'confirm') {
        if (selected?.needsAngleSave) {
          const confirmed = watch ? confirmPlacedCamera(player, selected) : undefined;
          if (confirmed) {
            firstId = confirmed.id;
            focus = {id:firstId, column:'photo'};
            restoreListHud(player);
            if (begin(player, confirmed, {kind:'capture', receiverKey})) {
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
        const camera = pageCameras[decoded.cameraIndex];
        if (!camera) continue;
        const column = decoded.column;
        focus = {id:camera.id, column};
        if (column === 'photo') selectedId = camera.id;
        if (column === 'name') await editName(player, camera, valid);
        if (column === 'check') {
          if (checked.has(camera.id)) checked.delete(camera.id);
          else checked.add(camera.id);
        }
      }
    }
  } finally {
    if (player.isValid && forms.get(player.id) === token) restoreListHud(player);
  }
}

const DETAIL_FIELDS = [
  {key:'mode', label:'自分の視点に戻るタイミング', options:['決めた時間がたったとき', '信号が切れたとき（最長120秒）']},
  {key:'seconds', label:'1台表示の時間（秒）', min:1, max:120, step:1},
  {key:'multiView', label:'複数カメラを順番に見る'},
  {key:'interval', label:'カメラ切替の間隔（秒）', min:1, max:60, step:1},
  {key:'transition', label:'切り替え演出', options:['演出なし', 'フェード', '滑らかに移動']},
  {key:'ease', label:'滑らかな移動（秒）', min:0.2, max:5, step:0.1},
  {key:'fadeIn', label:'フェードイン（秒）', min:0.1, max:3, step:0.05},
  {key:'hold', label:'色保持（秒）', min:0.1, max:3, step:0.05},
  {key:'fadeOut', label:'フェードアウト（秒）', min:0.1, max:3, step:0.05},
  {key:'color', label:'フェード色', options:RECEIVER_FADE_COLORS.map(color => color.label)},
];

async function receiverDetails(player, key, receiver, valid) {
  const settings = {...DEFAULT, ...receiver};
  const form = new ModalFormData().title(TAG_EDITOR_FORM + '受信機の詳細設定');
  const displayed = DETAIL_FIELDS.map(field => {
    const original = settings[field.key];
    if (field.options) {
      const index = field.key === 'mode' ? Number(receiverReturnsOnPowerOff(settings)) :
        Number.isInteger(original) && original >= 0 && original < field.options.length ? original : 0;
      form.dropdown(field.label, field.options, {defaultValueIndex:index});
      return index;
    }
    if (field.step) {
      const value = Number.isFinite(original) ? clamp(original, field.min, field.max) : DEFAULT[field.key];
      const rounded = Number((field.min + Math.round((value - field.min) / field.step) * field.step).toFixed(2));
      slide(form, field.label, field.min, field.max, field.step, rounded);
      return rounded;
    }
    form.toggle(field.label, {defaultValue:original !== false});
    return original !== false;
  });
  const hasProgram = !!receiver.program?.blocks?.length;
  if (hasProgram) form.toggle('レッドストーンでプログラムを再生する', {defaultValue:!!receiver.program.enabled});
  form.submitButton('設定を保存');
  const response = await showReady(player, form, valid);
  if (!valid() || !response || response.canceled) return;
  const values = response.formValues;
  if (!values || values.length !== displayed.length + Number(hasProgram)) return;
  const latest = rxOwned(player, key);
  if (!latest) return;
  const next = {...latest};
  const current = {...DEFAULT, ...latest};
  for (const [i, field] of DETAIL_FIELDS.entries()) {
    const value = values[i];
    if (typeof value !== typeof displayed[i]) return;
    if (value === displayed[i] || (typeof value === 'number' && Math.abs(value - Number(displayed[i])) < 0.00001)) continue;
    if (current[field.key] !== settings[field.key] && current[field.key] !== value) {
      msg(player, '別の変更があります。詳細設定を開き直してね。');
      return;
    }
    next[field.key] = typeof value === 'number' ? Number(value.toFixed(2)) : value;
  }
  if (hasProgram && values[displayed.length] !== !!receiver.program.enabled) {
    if (JSON.stringify(receiver.program) !== JSON.stringify(latest.program)) {
      msg(player, 'プログラムが変わりました。詳細設定を開き直してね。');
      return;
    }
    next.program = {...latest.program, enabled:!!values[displayed.length]};
  }
  if (JSON.stringify(next) !== JSON.stringify(latest)) write(key, next);
  msg(player, '受信機の設定を保存しました。');
}

async function receiverMenu(player, key, valid) {
  while (valid()) {
    const receiver = rxOwned(player, key);
    if (!receiver) return false;
    const current = {...DEFAULT, ...receiver};
    const selected = readTargets(key, receiver).length;
    const label = transitionLabel(current);
    const status = (selected ? `チェック ${selected}台` : '接続なし') + '  /  ' +
      (receiver.program?.enabled ? 'プログラム再生' : label);
    const form = af('受信機の設定｜' + status, 'レッドストーンでの映し方と、視点を戻す条件を設定できます。');
    // リソースパックはこの順で、左から右へ2列に表示する。
    const options = [
      {id:'instant', label:(current.transition === INSTANT ? '✓ ' : '') + '演出なし', icon:'textures/ui/cctv/icons/effect_instant'},
      {id:'fade', label:(current.transition === FADE && current.color === 0 ? '✓ ' : '') + '黒フェード', icon:'textures/ui/cctv/icons/effect_fade'},
      {id:'monitor', label:'監視モニターに戻る'},
      {id:'effects', label:'演出プログラムを選ぶ'},
      {id:'test', label:(selected ? '' : '§7') + '映像を試す', icon:RXICON},
      {id:'details', label:'詳細設定'},
      {id:'clear', label:(selected ? '' : '§7') + 'チェックを解除'},
      {id:'close', label:'閉じる'},
    ];
    for (const option of options) form.button(option.label, option.icon);
    const response = await showReady(player, form, valid);
    if (!valid() || !response || response.canceled) return false;
    const action = options[response.selection]?.id;
    const latest = rxOwned(player, key);
    if (!latest || !action || action === 'close') return false;
    if (action === 'monitor') return true;
    if (action === 'effects') {
      await selectReceiverEffect(player, key, {
        readRx:k => rxOwned(player, k), writeRx:write, show:showReady, valid, msg,
      });
    } else if (action === 'test' && selected) {
      restoreListHud(player);
      playCheckedCamera(player, key, latest, 'pick');
      return false;
    } else if (action === 'details') {
      await receiverDetails(player, key, latest, valid);
    } else if (action === 'clear' && selected) {
      if (sameTargetSelection(receiver, latest)) saveTargets(key, receiver, [], write);
      else msg(player, 'チェックが変わったよ。もう一度確認してね。');
    } else if (action === 'instant' || action === 'fade') {
      if (latest.program?.enabled && JSON.stringify(latest.program) !== JSON.stringify(receiver.program)) {
        msg(player, 'プログラムが変わったよ。もう一度確認してね。');
        continue;
      }
      const effect = action === 'instant' ? {transition:INSTANT} : {transition:FADE, color:0};
      // 通常の演出を選ぶと、作成済みのブロックは保存したまま、レッドストーンでのプログラム再生をオフにする。
      const program = latest.program?.enabled ? {program:{...latest.program, enabled:false}} : {};
      write(key, {...latest, ...effect, ...program});
    }
  }
  return false;
}
