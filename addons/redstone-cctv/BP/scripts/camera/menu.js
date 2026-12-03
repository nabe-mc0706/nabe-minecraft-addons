import { ModalFormData } from '@minecraft/server-ui';
import { CAMERA_DESIGNS, cameraFinish } from './appearance.js';
import { saveCameraRotation } from './capture.js';
import { syncHead } from './heads.js';
import { begin } from './session.js';
import { cameraLabel } from '../receiver/list.js';
import { DEFAULT } from '../receiver/settings.js';
import { readTargets } from '../receiver/targets.js';
import { msg, sfx } from '../runtime/state.js';
import { CAM, blockStatus, cameraList, read, rxOwned, stillOwn, write } from '../storage/records.js';
import { TAG_EDITOR_FORM,
  ICON, af, cameraNumber, choose, editName, shortCameraTitle, showReady, slide, values,
} from '../ui/forms.js';
import { eitherViewKey, keyboard } from '../ui/input.js';

async function promptPlacementThumbnail(player, camera) {
  const keys = keyboard(player)
    ? 'Shiftキー または スペースキー（ジャンプ）'
    : 'しゃがみボタン または ジャンプボタン';
  const form = af(
    `サムネイルを設定（${cameraNumber(camera.id)}）`,
    `カメラの向きを合わせて撮影しよう！\n撮影画面で「${keys}」を押すと決定＆撮影できるよ。\n\n自分と手持ちのアイテムを映さずに撮る？`
  )
    .button('自分を映さずに撮る\n撮ったら元の視点に戻る', 'textures/ui/cctv/designs/transparent')
    .button('そのまま撮影する\n今の姿のまま撮影する', ICON);
  const response = await showReady(player, form, () => player.isValid);
  if (!player.isValid) return;
  const current = stillOwn(player, camera.k, camera.id);
  if (!current) return;
  if (!response || response.canceled) {
    msg(player, `${cameraNumber(camera.id)}を置いたよ。カメラを右クリックしていつでもサムネイルを撮り直せるよ！`);
    return;
  }
  begin(player, { ...current, k: camera.k }, 'edit', DEFAULT, '', undefined, true, response.selection === 0);
}

// ---------------------------------------------------------------------------
// Vanilla Minecraft Stonecutter x Smithing Table Design Selection Studio
// ---------------------------------------------------------------------------

function resolveDesignScope(player, scope, receiverKey, checkedSet) {
  const all = cameraList(player);
  if (!all.length) return { targets: [], label: 'カメラなし', all };

  if (scope.mode === 'single') {
    const found = all.find(c => c.k === scope.cameraKey && c.id === scope.cameraId);
    if (found) return { targets: [found], label: `対象: ${shortCameraTitle(found)} ▾`, all };
  }
  if (scope.mode === 'checked') {
    let ids = checkedSet;
    if (!ids && receiverKey) {
      const rx = rxOwned(player, receiverKey);
      if (rx) ids = new Set(readTargets(receiverKey, rx));
    }
    if (ids && ids.size) {
      const picked = all.filter(c => ids.has(c.id));
      if (picked.length === 1) return { targets: picked, label: `対象: ${shortCameraTitle(picked[0])} ▾`, all };
      if (picked.length > 1) return { targets: picked, label: `対象: チェック中 ${picked.length}台 ▾`, all };
    }
  }
  if (all.length === 1) return { targets: all, label: `対象: ${shortCameraTitle(all[0])} ▾`, all };
  return { targets: all, label: `対象: 全カメラ ${all.length}台 ▾`, all };
}

async function pickDesignTarget(player, receiverKey, checkedSet, currentScope, valid) {
  const all = cameraList(player);
  if (!all.length) return currentScope;
  let ids = checkedSet;
  if (!ids && receiverKey) {
    const rx = rxOwned(player, receiverKey);
    if (rx) ids = new Set(readTargets(receiverKey, rx));
  }
  const checkedCams = ids ? all.filter(c => ids.has(c.id)) : [];

  /** @type {import('./program-types.js').DesignScope[]} */
  const options = [];
  const form = af('デザイン変更の対象を選択', 'どのカメラのデザインを変えるか選んでね。');

  if (checkedCams.length > 0) {
    options.push({ mode: 'checked' });
    form.button(`チェック中のカメラ（まとめて ${checkedCams.length}台）\n受信機でチェックしたカメラ全員に反映`);
  }
  options.push({ mode: 'all' });
  form.button(`すべてのカメラ（まとめて ${all.length}台）\n自分のカメラ全員に反映`);

  // Cap individual entries to avoid overflowing Bedrock form button limits on 100+ camera worlds
  for (const cam of all.slice(0, 60)) {
    const design = cameraFinish(cam);
    options.push({ mode: 'single', cameraKey: cam.k, cameraId: cam.id });
    form.button(`${cameraLabel(cam)}  [${design.label}]\n座標 ${cam.pos.x}, ${cam.pos.y}, ${cam.pos.z}`, `textures/ui/cctv/designs/${design.id}`);
  }

  const response = await showReady(player, form, valid);
  if (!response || response.canceled) return currentScope;
  const picked = options[response.selection ?? -1];
  if (picked) sfx(player, 'random.click', 0.5, 1.15);
  return picked ?? currentScope;
}

// Zero-blink Design Studio: all 12 slot selections run 100% client-side via radio_toggle_group!
// Buttons 0..11 are submitted ONLY when clicking "このデザインで決定！" -> apply & close immediately!

/** @param {import('@minecraft/server').Player} player
 * @param {{ receiverKey?: string, initialScope?: import('./program-types.js').DesignScope,
 *   checkedSet?: Set<number>, valid?: () => boolean }} [options]
 */
export async function designStudio(player, { receiverKey = '', initialScope = { mode: 'checked' }, checkedSet = undefined, valid = () => player.isValid } = {}) {
  let scope = initialScope;
  let resolved = resolveDesignScope(player, scope, receiverKey, checkedSet);
  if (!resolved.targets.length) {
    msg(player, 'この場所には、まだカメラがないよ。');
    return 'closed';
  }

  while (valid()) {
    if (receiverKey && !rxOwned(player, receiverKey)) return 'closed';
    resolved = resolveDesignScope(player, scope, receiverKey, checkedSet);
    if (!resolved.targets.length) return 'closed';

    const equippedIds = new Set(resolved.targets.map(c => cameraFinish(c).id));
    const firstDesign = cameraFinish(resolved.targets[0]);
    const initIdx = Math.max(0, CAMERA_DESIGNS.findIndex(d => d.id === firstDesign.id));

    // Title tokens:
    //   §r§d00..11§r  = initial preview slot when form opens
    //   §r§q00..11§r  = single design shared by ALL target cameras (else §r§qmx§r)
    //   §r§e00..11§r  = each design equipped by at least one target camera (shows green '使用中' badge!)
    let tokens = `§r§d${String(initIdx).padStart(2, '0')}§r`;
    if (equippedIds.size === 1) {
      tokens += `§r§q${String(initIdx).padStart(2, '0')}§r`;
    } else {
      tokens += '§r§qmx§r';
    }
    for (let i = 0; i < CAMERA_DESIGNS.length; i++) {
      if (equippedIds.has(CAMERA_DESIGNS[i].id)) {
        tokens += `§r§e${String(i).padStart(2, '0')}§r`;
      }
    }

    const form = af(`デザイン変更｜${tokens}`, '');
    for (let i = 0; i < CAMERA_DESIGNS.length; i++) {
      form.button(CAMERA_DESIGNS[i].label); // 0..11 (submitted by "このデザインで決定！")
    }
    form.button('戻る');             // 12
    form.button(resolved.label);     // 13 (header target camera switcher)

    const response = await showReady(player, form, valid);
    if (!valid() || !response || response.canceled) return 'closed';
    const choice = response.selection ?? -1;
    if (choice < 0) return 'closed';

    // 0..11: User pressed "このデザインで決定！" with design `choice` selected -> apply & close immediately!
    if (choice < CAMERA_DESIGNS.length) {
      const pickedDesign = CAMERA_DESIGNS[choice];
      let applied = 0;
      for (const target of resolved.targets) {
        const current = read(target.k);
        if (!current || current.id !== target.id || current.owner !== player.id ||
            current.dim !== player.dimension.id || blockStatus(current, CAM) === false) continue;
        current.finish = pickedDesign.id;
        write(target.k, current);
        syncHead({ ...current, k: target.k });
        applied++;
      }
      if (applied > 0) {
        sfx(player, 'ui.stonecutter.take_result', 0.85, 1.0);
        if (applied === 1) {
          msg(player, `${cameraNumber(resolved.targets[0].id)}のデザインを「${pickedDesign.label}」に決定したよ！`);
        } else {
          msg(player, `${applied}台のカメラのデザインを「${pickedDesign.label}」にまとめて決定したよ！`);
        }
      }
      return 'applied';
    }

    if (choice === 12) {
      sfx(player, 'random.click', 0.5, 0.95);
      return 'back';
    }

    if (choice === 13) {
      sfx(player, 'random.click', 0.5, 1.1);
      scope = await pickDesignTarget(player, receiverKey, checkedSet, scope, valid);
      continue;
    }
  }
  return 'closed';
}

export async function cameraMenu(p,k){
  const c=read(k);
  if(!c||c.owner!==p.id){msg(p,'このカメラを置いた人が設定できるよ。');return}
  const design = cameraFinish(c);
  const a=await choose(p,af(cameraLabel(c),`座標 ${c.pos.x}, ${c.pos.y}, ${c.pos.z}\n横の角度 ${Math.round(c.yaw)}度  縦の角度 ${Math.round(c.pitch)}度\nデザイン ${design.label}\n映像を見ているときは、${eitherViewKey(p)}で自分の視点に戻れるよ。`)
    .button('実映像を見る',ICON)
    .button('デザインを変更',`textures/ui/cctv/designs/${design.id}`)
    .button('視点を調整する（マウス）',ICON)
    .button('角度を数字で決める')
    .button('名前を変更')
    .button('サムネイルを撮り直す', ICON)
    .button('閉じる'));
  const current=stillOwn(p,k,c.id);if(!current)return;const rec={k,...current};
  if(a===0)begin(p,rec,'preview');
  if(a===1)await designStudio(p,{initialScope:{mode:'single',cameraKey:k,cameraId:current.id}});
  if(a===2)begin(p,rec,'edit');
  if (a === 3) {
    const form = new ModalFormData().title(TAG_EDITOR_FORM + '角度を設定');
    slide(form,'横の角度（左右）',-180,180,1,Math.round(rec.yaw));
    slide(form,'縦の角度（大きいほど下向き）',-85,85,1,Math.round(rec.pitch));
    const angles = await values(p,form);
    const camera = stillOwn(p,k,c.id);
    if (angles && camera) {
      const saved = saveCameraRotation(k,camera,{x:Number(angles[1]),y:Number(angles[0])});
      begin(p,{k,...saved},'preview');
    }
  }
  if(a===4)await editName(p,rec,()=>!!stillOwn(p,k,c.id));
  if(a===5)await promptPlacementThumbnail(p,rec);
}
