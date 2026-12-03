import { ActionFormData, ModalFormData } from '@minecraft/server-ui';
import { HudElement, HudVisibility } from '@minecraft/server';
import { savedPhoto, photoCaption } from '../photo/saved-photos.js';
import { previewCaption } from '../camera/previews.js';

const hudKey = 'cctv:receiver_list_hud';
const hud = Object.values(HudElement).filter(Number.isInteger);
export const LIST_TITLE = '監視モニター｜';
export const INTERVAL_STEPS = Object.freeze([1, 3, 5, 10, 30, 60]);
export const STATE_SLOTS = INTERVAL_STEPS.length * 2; // 12 = 2 (multi OFF/ON) x 6 interval presets

export const RECEIVER_ACTIONS = Object.freeze({
  cancel: 0,
  confirm: 1,
  watchMeta: 2,
  prevMeta: 3,
  nextMeta: 4,
  designMeta: 5,
  saveBase: 6,                        // 6..17
  watchBase: 6 + STATE_SLOTS,         // 18..29
  designBase: 6 + STATE_SLOTS * 2,    // 30..41
  previousBase: 6 + STATE_SLOTS * 3,  // 42..53
  nextBase: 6 + STATE_SLOTS * 4,      // 54..65
  programBase: 6 + STATE_SLOTS * 5,   // 66..77
  firstCamera: 6 + STATE_SLOTS * 6,   // 78..
});

// Keep JSON UI control creation bounded even on worlds with unlimited cameras.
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
  if (choice === RECEIVER_ACTIONS.cancel) return { action: 'cancel' };
  if (choice === RECEIVER_ACTIONS.confirm) return { action: 'confirm' };
  /** @type {[string, number][]} */
  const bands = [
    ['save', RECEIVER_ACTIONS.saveBase],
    ['watch', RECEIVER_ACTIONS.watchBase],
    ['design', RECEIVER_ACTIONS.designBase],
    ['previous', RECEIVER_ACTIONS.previousBase],
    ['next', RECEIVER_ACTIONS.nextBase],
    ['program', RECEIVER_ACTIONS.programBase],
  ];
  for (const [action, base] of bands) {
    if (choice >= base && choice < base + STATE_SLOTS) {
      const code = choice - base;
      return {
        action,
        multiView: code >= INTERVAL_STEPS.length,
        interval: INTERVAL_STEPS[code % INTERVAL_STEPS.length],
      };
    }
  }
  if (choice >= RECEIVER_ACTIONS.firstCamera) {
    return { action: 'camera', rowIndex: choice - RECEIVER_ACTIONS.firstCamera };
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

  // Title carries initial client-side state tokens (stripped before rendering heading)
  const titleTokens =
    (paged ? '§r§l§r' : '') +
    (canMultiWatch ? '§r§u§r' : '') +
    (multiView ? '§r§m1§r' : '§r§m0§r') +
    `§r§i${intIdx}§r`;

  const form = new ActionFormData()
    .title(LIST_TITLE + titleTokens + heading)
    .body('選択 ' + count + ' / ' + total + '台' + (paged ? '  |  ' + (page + 1) + '/' + pages : ''));

  // Keep the translated caption separate from the plain-text photo lookup key in slot 5.
  const watchMeta = {rawtext:[{text:(available ? '' : '§7') + 'カメラで見る｜'}, ...confirmationText(selected, photo, available)]};
  const photoMeta = selected ? previewCaption(selected,'デザインを変更') : '§7デザインを変更';

  const action = pending ? 'この向きで決定' : '写真を登録';
  const actionable = pending ? available : !!importSlot;

  // Fixed metadata slots 0..5
  form.button('キャンセル')                                     // 0
    .button((actionable ? '' : '§7') + action)                 // 1 (confirm)
    .button(watchMeta, photo?.texture)                         // 2 (watchMeta)
    .button((page > 0 ? '' : '§7') + '前へ')                   // 3 (prevMeta)
    .button((page + 1 < pages ? '' : '§7') + '次へ')           // 4 (nextMeta)
    .button(photoMeta, photo?.texture);       // 5 (designMeta)

  // Encoded client-side state submission bands (6..85):
  // Zero-blink toggles adjust (multiView, interval) locally on client and submit via the matching slot!
  const prevDis = page > 0 ? '' : '§7';
  const nextDis = page + 1 < pages ? '' : '§7';
  const desDis = total > 0 ? '' : '§7';
  for (let s = 0; s < STATE_SLOTS; s++) form.button('S');                                            // 6..21  (save)
  for (let s = 0; s < STATE_SLOTS; s++) {
    const multiOn = s >= INTERVAL_STEPS.length;
    const enabled = (multiOn && canMultiWatch) ? true : available;
    form.button(enabled ? 'W' : '§7W');                                                              // 22..37 (watch)
  }
  for (let s = 0; s < STATE_SLOTS; s++) form.button(desDis + 'D');                                   // 38..53 (design)
  for (let s = 0; s < STATE_SLOTS; s++) form.button(prevDis + 'P');                                  // 42..53 (previous)
  for (let s = 0; s < STATE_SLOTS; s++) form.button(nextDis + 'N');                                  // 54..65 (next)
  for (let s = 0; s < STATE_SLOTS; s++) form.button('C');                                            // 66..77 (program)

  for (const camera of cameras) {
    const active = selected?.id === camera.id;
    const number = String(camera.id).padStart(2, '0');
    const tag = (role, column) => role + (focus?.id===camera.id && focus.column===column ? '§o§r' : '') + (active ? '§r§a§r' : '');
    const snapshot = savedPhoto(camera);
    const photoAction = camera.needsAngleSave ? 'の向きを決める' : (snapshot || camera.photoCaptured) ? 'を選ぶ' : 'を選ぶ（未撮影）';
    const caption = tag(roles.photo,0) + 'カメラ' + number + photoAction;
    form.button(previewCaption(camera, caption), snapshot?.texture)
      .button(tag(roles.name,1) + (active ? '§f' : '§0') + number + '  ' + displayName(camera))
      .button(tag(roles.check,2) + (checked.has(camera.id) ? 'チェック済み' : 'チェックする'));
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
