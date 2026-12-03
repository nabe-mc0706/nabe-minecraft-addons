import { ActionFormData, ModalFormData } from '@minecraft/server-ui';
import { HudElement, HudVisibility } from '@minecraft/server';
import { savedPhoto, photoCaption } from '../photo/saved-photos.js';
import { previewCaption } from '../camera/previews.js';

const hudKey = 'cctv:receiver_list_hud';
const hud = Object.values(HudElement).filter(Number.isInteger);
export const LIST_TITLE = '監視モニター｜';
export const INTERVAL_STEPS = Object.freeze([1, 3, 5, 10, 30, 60]);
export const STATE_SLOTS = INTERVAL_STEPS.length * 2;
const STATE_ACTIONS = ['save', 'watch', 'design', 'previous', 'next', 'program'];
const FIRST_STATE_ACTION = 6;
export const RECEIVER_ACTIONS = Object.freeze({
  cancel: 0,
  confirm: 1,
  watchMeta: 2,
  prevMeta: 3,
  nextMeta: 4,
  settings: 5, // 同じ枠から選択中の写真も表示する。
  firstCamera: FIRST_STATE_ACTION + STATE_SLOTS * STATE_ACTIONS.length,
});
export const CAMERA_COLUMNS = Object.freeze(['photo', 'name', 'check']);

// 発行するフォームの大きさを抑えるため、カメラは1ページ32台まで並べる。
export const CAMERAS_PER_PAGE = 32;
const roles = { photo:'§r§b', name:'§r§e', check:'§r§d' };

export function nearestIntervalIndex(seconds) {
  const value = Math.max(1, Math.round(Number(seconds ?? 5)));
  let best = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < INTERVAL_STEPS.length; i++) {
    const diff = Math.abs(INTERVAL_STEPS[i] - value);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  }
  return best;
}

export function decodeReceiverAction(choice) {
  if (!Number.isInteger(choice) || choice < 0) return { action: 'none' };
  if (choice === RECEIVER_ACTIONS.cancel) return { action: 'cancel' };
  if (choice === RECEIVER_ACTIONS.confirm) return { action: 'confirm' };
  if (choice === RECEIVER_ACTIONS.settings) return { action: 'settings' };
  if (choice >= FIRST_STATE_ACTION && choice < RECEIVER_ACTIONS.firstCamera) {
    const offset = choice - FIRST_STATE_ACTION;
    const state = offset % STATE_SLOTS;
    return {
      action: STATE_ACTIONS[Math.floor(offset / STATE_SLOTS)],
      multiView: state >= INTERVAL_STEPS.length,
      interval: INTERVAL_STEPS[state % INTERVAL_STEPS.length],
    };
  }
  const row = choice - RECEIVER_ACTIONS.firstCamera;
  if (row >= 0 && row < CAMERAS_PER_PAGE * CAMERA_COLUMNS.length) {
    return { action: 'camera', cameraIndex: Math.floor(row / CAMERA_COLUMNS.length), column: CAMERA_COLUMNS[row % CAMERA_COLUMNS.length] };
  }
  return { action: 'none' };
}

export function displayName(camera) {
  const name = String(camera.name ?? '').replace(/§./gu, '').trim();
  if (camera.nameCustomized) return name || '防犯カメラ';
  return !name || name === String(camera.id) || /^cam(?:era)?[ _-]*0*\d+$/i.test(name) ? '防犯カメラ' : name;
}
export function cameraLabel(camera) {
  return 'カメラ' + String(camera.id).padStart(2, '0') + ' - ' + displayName(camera);
}
export function hideListHud(player) {
  if (player.getDynamicProperty(hudKey) !== undefined) return;
  const hidden = new Set(player.onScreenDisplay.getHiddenHudElements());
  const changed = hud.filter(element => !hidden.has(element));
  if (!changed.length) return;
  player.setDynamicProperty(hudKey, JSON.stringify(changed));
  player.onScreenDisplay.setHudVisibility(HudVisibility.Hide, changed);
}
export function restoreListHud(player) {
  const raw = player.getDynamicProperty(hudKey);
  if (typeof raw !== 'string') return;
  const changed = JSON.parse(raw);
  if (changed.length) player.onScreenDisplay.setHudVisibility(HudVisibility.Reset, changed);
  player.setDynamicProperty(hudKey, undefined);
}

function confirmationText(camera, photo, available) {
  if (photo) return [{text:photoCaption(photo, camera)}];
  if (!camera) return [{text:'カメラを置いてね'}];
  if (camera.needsAngleSave) return [{text:available ? '先に景色を見てもいいよ' : 'カメラの近くで決定してね'}];
  const check = camera.captureCheck;
  if (!check) return [{text:'カメラの向きは登録済み'}];
  if (check.sight === 'block' && check.blockKey) {
    return [{text:'正面：'}, {translate:check.blockKey}];
  }
  if (check.sight === 'clear') return [{text:'正面ブロックなし'}];
  return [{text:'向きは登録済み'}];
}

export function receiverListForm(cameras, selected, checked, available, focus, importSlot, page, total, count, settings) {
  const pages = Math.max(1, Math.ceil(total / CAMERAS_PER_PAGE));
  const paged = pages > 1;
  const pending = !!selected?.needsAngleSave;
  const photo = pending ? undefined : savedPhoto(selected);
  const state = pending ? '§r§3§r' : photo ? '§r§1§r' : importSlot ? '§r§2§r' : '';
  const heading = selected ? state + cameraLabel(selected) : 'カメラを置いてね';
  const multiView = settings?.multiView !== false;
  const intIdx = nearestIntervalIndex(settings?.interval ?? 5);
  const canMultiWatch = count >= 2;

  // リソースパックはタイトルの目印で巡回ボタンを初期化し、タイトルを表示するときに目印を取り除く。
  const titleTokens =
    (paged ? '§r§l§r' : '') +
    (canMultiWatch ? '§r§u§r' : '') +
    (multiView ? '§r§m1§r' : '§r§m0§r') +
    `§r§i${intIdx}§r`;

  const form = new ActionFormData()
    .title(LIST_TITLE + titleTokens + heading)
    .body('選択 ' + count + ' / ' + total + '台' + (paged ? '  |  ' + (page + 1) + '/' + pages : ''));

  // 翻訳付きの確認メッセージと、写真を照合する文字列は別のボタンに載せる。
  const watchMeta = {rawtext:[{text:(available ? '' : '§7') + 'カメラで見る｜'}, ...confirmationText(selected, photo, available)]};
  const settingsLabel = '受信機の設定';
  const photoMeta = selected ? previewCaption(selected, settingsLabel) : settingsLabel;

  const action = pending ? 'この向きで決定' : '写真を登録';
  const actionable = pending ? available : !!importSlot;

  form.button('キャンセル')
    .button((actionable ? '' : '§7') + action)
    .button(watchMeta, photo?.texture)
    .button((page > 0 ? '' : '§7') + '前へ')
    .button((page + 1 < pages ? '' : '§7') + '次へ')
    .button(photoMeta, photo?.texture);

  // 各操作に「巡回オン・オフ × 6通りの秒数」のボタンを並べ、押された枠で画面の選択を受け取る。
  const labels = {
    save: 'S', design: total ? 'D' : '§7D', previous: page > 0 ? 'P' : '§7P',
    next: page + 1 < pages ? 'N' : '§7N', program: 'C',
  };
  for (const band of STATE_ACTIONS) {
    for (let state = 0; state < STATE_SLOTS; state++) {
      const canWatch = available || (state >= INTERVAL_STEPS.length && canMultiWatch);
      form.button(band === 'watch' ? (canWatch ? 'W' : '§7W') : labels[band]);
    }
  }

  for (const camera of cameras) {
    const active = selected?.id === camera.id;
    const number = String(camera.id).padStart(2, '0');
    const tag = column => roles[column] + (focus?.id===camera.id && focus.column===column ? '§o§r' : '') + (active ? '§r§a§r' : '');
    const snapshot = savedPhoto(camera);
    const photoAction = camera.needsAngleSave ? 'の向きを決める' : (snapshot || camera.photoCaptured) ? 'を選ぶ' : 'を選ぶ（未撮影）';
    const caption = tag('photo') + 'カメラ' + number + photoAction;
    form.button(previewCaption(camera, caption), snapshot?.texture)
      .button(tag('name') + (active ? '§f' : '§0') + number + '  ' + displayName(camera))
      .button(tag('check') + (checked.has(camera.id) ? 'チェック済み' : 'チェックする'));
  }
  return form;
}

export async function promptName(player, camera, show) {
  let value = displayName(camera);
  let instruction = '名前（1〜32文字）';
  for (;;) {
    const form = new ModalFormData().title('防犯カメラの名前｜カメラ' + String(camera.id).padStart(2,'0') + 'の名前')
      .textField(instruction, '例：玄関', {defaultValue:value}).submitButton('名前を保存');
    const response = await show(player, form);
    if (!response || response.canceled) return;
    value = String(response.formValues[0] ?? '').trim().normalize('NFC');
    if (value && Array.from(value).length <= 32 && !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069§]/u.test(value)) return value;
    instruction = !value ? '名前を1文字以上入れてね。' : '色の記号や改行を使わず、32文字以内で入れてね。';
  }
}
