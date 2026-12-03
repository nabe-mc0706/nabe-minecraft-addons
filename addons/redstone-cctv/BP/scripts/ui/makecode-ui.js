import { ActionFormData, ModalFormData } from '@minecraft/server-ui';
import {
  ALL_EASE_TYPES, CAMERA_SWITCH_PRESETS, COLOR_PICKER_TITLE, FADE_COLORS, FLYOUT_BLOCKS, FLYOUT_CATEGORIES,
  MAX_PROGRAM_BLOCKS, PRESET_OPTIONS, PRISON_TEMPLATES, PROGRAM_TEMPLATES, PROGRAM_TITLE,
  QUICK_RGB_SWATCHES, RGB_GRID, MAX_EXIT_DELAY, exitDelaySeconds,
  TAG_KANJI,
  TAG_LIVE_FOV, TAG_LIVE_PITCH, TAG_LIVE_TIME, TAG_LIVE_YAW,
  blockCategoryTag, blockIcon, formatBlockPills, formatBlockSummary,
  applyProgramTemplate, getReceiverProgram, nearestRgbCell, normalizeExit, normalizeHud, presetLabel, templatePickerLabel, tx,
} from '../camera/program.js';
import { cameraLabel } from '../receiver/list.js';

import { TAG_EDITOR_FORM } from './forms.js';

const KANJI_PROP = 'cctv:kanji';

function readKanji(player) {
  try {
    return Boolean(player.getDynamicProperty(KANJI_PROP));
  } catch {
    return false;
  }
}

function writeKanji(player, val) {
  try {
    player.setDynamicProperty(KANJI_PROP, Boolean(val));
  } catch {}
}

function numVal(v, fallback, min, max) {
  const value = String(v ?? '').trim();
  if (value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

// スライダーと細かい直接入力ボックスを賢く統合
function pickFineNumber(sliderVal, initialVal, textVal, min, max, decimals, initialSlider = Math.round(initialVal * 10) / 10) {
  const factor = Math.pow(10, decimals);
  const initStr = String(initialVal);
  const trimmed = String(textVal ?? '').trim();
  // Native sliders quantize and sometimes cap an exact saved value. Opening
  // an editor and submitting untouched fields must preserve that exact value.
  const slider = Number(sliderVal);
  let raw = Math.abs(slider - initialSlider) <= 0.00001 ? initialVal : slider;
  if (trimmed !== '' && trimmed !== initStr && Number.isFinite(Number(trimmed))) raw = Number(trimmed);
  const clamped = Math.max(min, Math.min(max, Number.isFinite(raw) ? raw : initialVal));
  return Math.round(clamped * factor) / factor;
}

function easeLabels(kanji) {
  return ALL_EASE_TYPES.map((e, i) => `${i + 1}. ${tx(kanji, e.hira, e.kan)}`);
}

// =========================================================================
// 0. 2Dカラーマップ（点で指定）＋小さい候補＋数値(0〜255) カラーピッカー！
// =========================================================================
export async function openRgbColorPicker(player, initColor, kanji, show, valid, sfx) {
  let r = Math.max(0, Math.min(255, Math.round(Number(initColor?.r ?? 199))));
  let g = Math.max(0, Math.min(255, Math.round(Number(initColor?.g ?? 10))));
  let b = Math.max(0, Math.min(255, Math.round(Number(initColor?.b ?? 120))));

  while (valid()) {
    const closest = nearestRgbCell(r, g, b);
    const [cr, cg, cb] = RGB_GRID[closest];
    const showDot = r === cr && g === cg && b === cb;

    const form = new ActionFormData()
      .title(`${COLOR_PICKER_TITLE}${kanji ? TAG_KANJI : ''}`)
      .body(tx(kanji, `あか ${r}　みどり ${g}　あお ${b}`, `赤 ${r}　緑 ${g}　青 ${b}`));

    // 0..47: 8×6 2Dスペクトルカラーマップ（点で指定！）
    for (let i = 0; i < RGB_GRID.length; i++) {
      form.button(showDot && i === closest ? '●' : ' ', `textures/ui/cctv/palette/${String(i).padStart(2, '0')}`);
    }
    // 48..55: 小さいよく使う色候補 8種
    for (const q of QUICK_RGB_SWATCHES) {
      form.button(r === q.r && g === q.g && b === q.b ? '●' : ' ', q.tex);
    }
    // 56..61: あか・みどり・あお 微調整ボタン（-15 / +15）
    form.button('−15').button('+15')
      .button('-15').button('+15')
      .button('-15').button('+15');
    // 62: 数値で直接指定（0〜255）
    form.button(tx(kanji, 'すうじを いれる', '数値を入力'));
    // 63: 確定、64: 戻る
    form.button(tx(kanji, 'このいろにする', 'この色に決定'));
    form.button(tx(kanji, 'もどる', '戻る'));

    const res = await show(player, form, valid);
    if (!valid() || !res || res.canceled || res.selection === 64) return undefined;
    const c = res.selection ?? -1;

    if (c >= 0 && c < 48) {
      [r, g, b] = RGB_GRID[c];
      sfx?.(player, 'random.click', 0.55, 1.2);
      continue;
    }
    if (c >= 48 && c < 56) {
      const q = QUICK_RGB_SWATCHES[c - 48];
      r = q.r; g = q.g; b = q.b;
      sfx?.(player, 'random.click', 0.55, 1.1);
      continue;
    }
    if (c === 56) { r = Math.max(0, r - 15); sfx?.(player, 'random.click', 0.45, 0.95); continue; }
    if (c === 57) { r = Math.min(255, r + 15); sfx?.(player, 'random.click', 0.45, 1.15); continue; }
    if (c === 58) { g = Math.max(0, g - 15); sfx?.(player, 'random.click', 0.45, 0.95); continue; }
    if (c === 59) { g = Math.min(255, g + 15); sfx?.(player, 'random.click', 0.45, 1.15); continue; }
    if (c === 60) { b = Math.max(0, b - 15); sfx?.(player, 'random.click', 0.45, 0.95); continue; }
    if (c === 61) { b = Math.min(255, b + 15); sfx?.(player, 'random.click', 0.45, 1.15); continue; }
    if (c === 62) {
      const nf = new ModalFormData()
        .title(TAG_EDITOR_FORM + tx(kanji, 'すうじで いろを きめよう（0〜255）', '数値で色を指定（0〜255）'))
        .textField(tx(kanji, 'あか（0〜255）', '赤（0〜255）'), String(r), { defaultValue: String(r) })
        .textField(tx(kanji, 'みどり（0〜255）', '緑（0〜255）'), String(g), { defaultValue: String(g) })
        .textField(tx(kanji, 'あお（0〜255）', '青（0〜255）'), String(b), { defaultValue: String(b) })
        .submitButton(tx(kanji, 'この すうじを はんえい！', 'この数値を反映！'));
      const nr = await show(player, nf, valid);
      if (nr && !nr.canceled) {
        r = Math.round(numVal(nr.formValues[0], r, 0, 255));
        g = Math.round(numVal(nr.formValues[1], g, 0, 255));
        b = Math.round(numVal(nr.formValues[2], b, 0, 255));
        sfx?.(player, 'random.click', 0.6, 1.25);
      }
      continue;
    }
    if (c === 63) {
      const exact = FADE_COLORS.find(fc => fc.r === r && fc.g === g && fc.b === b);
      sfx?.(player, 'ui.stonecutter.select_recipe', 0.65, 1.15);
      return { r, g, b, colorId: exact ? exact.id : 'custom' };
    }
  }
  return undefined;
}

// =========================================================================
// 1. ズームブロック編集（リアルタイム角度・画面プレビュー＋細かい直接入力ボックス）
// =========================================================================
async function editZoomBlock(player, block, kanji, show, valid) {
  const b = { type: 'zoom', mode: 'set', fov: 35, easeTime: 1.2, easeType: 'in_out_sine', ...block };
  const initFov = Math.round(numVal(b.fov, 35, 10, 140) * 10) / 10;
  const initSec = Math.round(numVal(b.easeTime, 1.2, 0, 10) * 100) / 100;
  const curEaseIdx = Math.max(0, ALL_EASE_TYPES.findIndex(e => e.id === b.easeType));

  const mf = new ModalFormData()
    .title(TAG_EDITOR_FORM + tx(kanji, '【ズーム】ひろさと びょうすう', '【ズーム】視野の広さと秒数'))
    .slider(
      `${TAG_LIVE_FOV}${tx(kanji, 'みえかたの ひろさ（ちいさいほどアップ・ど）', '視野の広さ（小さいほど望遠・度）')}`,
      15, 140, { valueStep: 1, defaultValue: Math.max(15, Math.min(140, Math.round(initFov))) }
    )
    .textField(
      tx(kanji, 'こまかい かくど（れい：35 / 42.5 ※かえなければスライダー）', '細かい角度を直接入力（例：35 / 42.5）'),
      String(initFov), { defaultValue: String(initFov) }
    )
    .toggle(
      tx(kanji, 'ズームを もとのひろさに もどす（かいじょ）', 'ズームを元の広さに戻す（解除）'),
      { defaultValue: b.mode === 'clear' }
    )
    .slider(
      `${TAG_LIVE_TIME}${tx(kanji, 'かける じかん（びょう）', '変化にかける時間（秒）')}`,
      0, 10, { valueStep: 0.1, defaultValue: Math.min(10, Math.max(0, Math.round(initSec * 10) / 10)) }
    )
    .textField(
      tx(kanji, 'こまかい びょうすう（れい：0.15 / 1.25）', '細かい秒数を直接入力（例：0.15 / 1.25）'),
      String(initSec), { defaultValue: String(initSec) }
    )
    .dropdown(
      tx(kanji, 'うごきかた（はやさのカーブ）', '動き方（速度カーブ・全32種）'),
      easeLabels(kanji), { defaultValueIndex: curEaseIdx }
    )
    .submitButton(tx(kanji, 'この せっていで けってい！', 'この設定で決定！'));

  const res = await show(player, mf, valid);
  if (!res || res.canceled) return b;
  b.fov = pickFineNumber(res.formValues[0], initFov, res.formValues[1], 10, 140, 1, Math.max(15, Math.round(initFov)));
  b.mode = Boolean(res.formValues[2]) ? 'clear' : 'set';
  b.easeTime = pickFineNumber(res.formValues[3], initSec, res.formValues[4], 0, 10, 2);
  b.easeType = ALL_EASE_TYPES[Number(res.formValues[5])]?.id ?? 'in_out_sine';
  return b;
}

// =========================================================================
// 2. カメラをうつすブロック編集（視点イラスト選択＋リアルタイム上下/左右角度プレビュー）
// =========================================================================
async function editCameraDetailsModal(player, b, cameras, kanji, show, valid) {
  const initPitch = Math.round(numVal(b.rot?.x, 15, -85, 85) * 10) / 10;
  const initYaw = Math.round(numVal(b.rot?.y, 0, -180, 180) * 10) / 10;
  const initSec = Math.round(numVal(b.easeTime, 1.2, 0, 10) * 100) / 100;
  const curEaseIdx = Math.max(0, ALL_EASE_TYPES.findIndex(e => e.id === b.easeType));

  if (b.preset === 'cctv') {
    const camLabels = [
      tx(kanji, 'チェックしたカメラをつかう', 'チェック中のカメラを使用'),
      ...cameras.slice(0, 32).map(c => cameraLabel(c)),
    ];
    const curCamIdx = b.cameraId === 'checked' ? 0 : Math.max(0, cameras.slice(0, 32).findIndex(c => c.id === Number(b.cameraId)) + 1);
    const lookKeys = ['camera', 'facing_self', 'facing_mob', 'rot', 'facing_pos'];
    const lookLabels = [
      tx(kanji, 'おいた ぼうはんカメラのむき', '置いた防犯カメラの向き'),
      tx(kanji, 'じぶんの ほうをみる', '自分の方を向く'),
      tx(kanji, 'ちかい モブのほうをみる', '近いモブの方を向く'),
      tx(kanji, 'したのかくど（たて・よこ）をつかう', '下の角度（縦・横）を使う'),
      tx(kanji, 'きめたざひょうをみる', '指定した座標を見る'),
    ];
    const mf = new ModalFormData()
      .title(TAG_EDITOR_FORM + tx(kanji, '【カメラ】ばしょ・かくど・びょうすう', '【カメラ】位置・角度・秒数'))
      .dropdown(tx(kanji, 'どの ぼうはんカメラをつかう？', 'どの防犯カメラを使う？'), camLabels, { defaultValueIndex: curCamIdx })
      .dropdown(tx(kanji, 'どこを むかせる？', 'どこを向かせる？'), lookLabels, { defaultValueIndex: Math.max(0, lookKeys.indexOf(b.lookMode)) })
      .slider(`${TAG_LIVE_PITCH}${tx(kanji, 'たての かくど（うえがマイナス・したがプラス）', '縦の角度（上がマイナス・下がプラス）')}`, -85, 85, { valueStep: 5, defaultValue: Math.round(initPitch / 5) * 5 })
      .textField(tx(kanji, 'こまかい たてかくど（れい：15 / 22.5）', '細かい縦角度（例：15 / 22.5）'), String(initPitch), { defaultValue: String(initPitch) })
      .slider(`${TAG_LIVE_YAW}${tx(kanji, 'よこの かくど（ぐるっとむき）', '横の角度（ぐるっと方位）')}`, -180, 180, { valueStep: 15, defaultValue: Math.round(initYaw / 15) * 15 })
      .textField(tx(kanji, 'こまかい よこかくど（れい：0 / -45.5）', '細かい横角度（例：0 / -45.5）'), String(initYaw), { defaultValue: String(initYaw) })
      .slider(`${TAG_LIVE_TIME}${tx(kanji, 'うごかす じかん（びょう）', '移動にかける時間（秒）')}`, 0, 10, { valueStep: 0.1, defaultValue: Math.min(10, Math.max(0, Math.round(initSec * 10) / 10)) })
      .textField(tx(kanji, 'こまかい びょうすう（れい：0.25 / 1.5）', '細かい秒数（例：0.25 / 1.5）'), String(initSec), { defaultValue: String(initSec) })
      .dropdown(tx(kanji, 'うごきかた（はやさのカーブ）', '動き方（速度カーブ・全32種）'), easeLabels(kanji), { defaultValueIndex: curEaseIdx })
      .submitButton(tx(kanji, 'この せっていで けってい！', 'この設定で決定！'));

    const mr = await show(player, mf, valid);
    if (!mr || mr.canceled) return b;
    const ci = Number(mr.formValues[0]);
    b.cameraId = ci === 0 ? 'checked' : (cameras[ci - 1]?.id ?? 'checked');
    b.lookMode = lookKeys[Number(mr.formValues[1])] ?? 'camera';
    b.rot = {
      x: pickFineNumber(mr.formValues[2], initPitch, mr.formValues[3], -85, 85, 1, Math.round(initPitch / 5) * 5),
      y: pickFineNumber(mr.formValues[4], initYaw, mr.formValues[5], -180, 180, 1, Math.round(initYaw / 15) * 15),
    };
    b.easeTime = pickFineNumber(mr.formValues[6], initSec, mr.formValues[7], 0, 10, 2);
    b.easeType = ALL_EASE_TYPES[Number(mr.formValues[8])]?.id ?? 'in_out_cubic';
  } else if (b.preset === 'minecraft:free') {
    const pKeys = ['player_rel', 'abs', 'default'];
    const pLabels = [
      tx(kanji, 'じぶんのちかくから（そうたい）', '自分の近くから（相対座標）'),
      tx(kanji, 'きめたざひょうにおく（ぜったい）', '決めた座標に置く（絶対座標）'),
      tx(kanji, 'カメラのもとのばしょ', 'カメラの初期位置'),
    ];
    const lKeys = ['facing_self', 'facing_mob', 'rot', 'facing_pos'];
    const lLabels = [
      tx(kanji, 'じぶんのほうをみる', '自分の方を見る'),
      tx(kanji, 'ちかいモブをみる', '近いモブを見る'),
      tx(kanji, 'したのかくど（たて・よこ）をつかう', '下の角度（縦・横）を使う'),
      tx(kanji, 'きめたざひょうをみる', '指定座標を見る'),
    ];
    const pl = player.location;
    const defX = String(b.posMode === 'abs' ? Math.round(b.pos?.x ?? pl.x) : (b.pos?.x ?? 0));
    const defY = String(b.posMode === 'abs' ? Math.round(b.pos?.y ?? pl.y + 6) : (b.pos?.y ?? 6));
    const defZ = String(b.posMode === 'abs' ? Math.round(b.pos?.z ?? pl.z) : (b.pos?.z ?? -5));
    const mf = new ModalFormData()
      .title(TAG_EDITOR_FORM + tx(kanji, '【じゆうカメラ】ばしょ・かくど・びょうすう', '【自由カメラ】位置・角度・秒数'))
      .dropdown(tx(kanji, 'どこに カメラをおく？', 'どこにカメラを置く？'), pLabels, { defaultValueIndex: Math.max(0, pKeys.indexOf(b.posMode)) })
      .textField(tx(kanji, 'ばしょ よこ（ひがし・にし）', '位置 横（東西）'), defX, { defaultValue: defX })
      .textField(tx(kanji, 'ばしょ たかさ（うえがプラス）', '位置 高さ（上がプラス）'), defY, { defaultValue: defY })
      .textField(tx(kanji, 'ばしょ まえうしろ（みなみ・きた）', '位置 前後（南北）'), defZ, { defaultValue: defZ })
      .dropdown(tx(kanji, 'どこを むかせる？', 'どこを向かせる？'), lLabels, { defaultValueIndex: Math.max(0, lKeys.indexOf(b.lookMode)) })
      .slider(`${TAG_LIVE_PITCH}${tx(kanji, 'たての かくど（うえがマイナス・したがプラス）', '縦の角度（上がマイナス・下がプラス）')}`, -85, 85, { valueStep: 5, defaultValue: Math.round(initPitch / 5) * 5 })
      .slider(`${TAG_LIVE_YAW}${tx(kanji, 'よこの かくど（ぐるっとむき）', '横の角度（ぐるっと方位）')}`, -180, 180, { valueStep: 15, defaultValue: Math.round(initYaw / 15) * 15 })
      .slider(`${TAG_LIVE_TIME}${tx(kanji, 'うごかす じかん（びょう）', '移動にかける時間（秒）')}`, 0, 10, { valueStep: 0.1, defaultValue: Math.min(10, Math.max(0, Math.round(initSec * 10) / 10)) })
      .textField(tx(kanji, 'こまかい びょうすう（れい：0.25 / 1.5）', '細かい秒数（例：0.25 / 1.5）'), String(initSec), { defaultValue: String(initSec) })
      .dropdown(tx(kanji, 'うごきかた（はやさのカーブ）', '動き方（速度カーブ・全32種）'), easeLabels(kanji), { defaultValueIndex: curEaseIdx })
      .submitButton(tx(kanji, 'この せっていで けってい！', 'この設定で決定！'));

    const mr = await show(player, mf, valid);
    if (!mr || mr.canceled) return b;
    b.posMode = pKeys[Number(mr.formValues[0])] ?? 'player_rel';
    b.pos = {
      x: numVal(mr.formValues[1], 0, -30000000, 30000000),
      y: numVal(mr.formValues[2], 6, -64, 320),
      z: numVal(mr.formValues[3], -5, -30000000, 30000000),
    };
    b.lookMode = lKeys[Number(mr.formValues[4])] ?? 'facing_self';
    b.rot = { x: Number(mr.formValues[5]), y: Number(mr.formValues[6]) };
    b.easeTime = pickFineNumber(mr.formValues[7], initSec, mr.formValues[8], 0, 10, 2);
    b.easeType = ALL_EASE_TYPES[Number(mr.formValues[9])]?.id ?? 'in_out_cubic';
  } else {
    const mf = new ModalFormData()
      .title(TAG_EDITOR_FORM + tx(kanji, '【カメラ】かくど・ずれ・びょうすう', '【カメラ】角度・ズレ・秒数'))
      .toggle(tx(kanji, 'もとのいちにもどす（しょきいち）', '初期位置に戻す'), { defaultValue: b.posMode === 'default' })
      .slider(`${TAG_LIVE_PITCH}${tx(kanji, 'たての かくど（うえがマイナス・したがプラス）', '縦の角度（上がマイナス・下がプラス）')}`, -85, 85, { valueStep: 5, defaultValue: Math.round(initPitch / 5) * 5 })
      .slider(`${TAG_LIVE_YAW}${tx(kanji, 'よこの かくど（ぐるっとむき）', '横の角度（ぐるっと方位）')}`, -180, 180, { valueStep: 15, defaultValue: Math.round(initYaw / 15) * 15 })
      .slider(tx(kanji, 'がめんのずれ さゆう', '画面のズレ 左右'), -20, 20, { valueStep: 1, defaultValue: Math.round(b.viewOffset?.x ?? 0) })
      .slider(tx(kanji, 'がめんのずれ じょうげ', '画面のズレ 上下'), -20, 20, { valueStep: 1, defaultValue: Math.round(b.viewOffset?.y ?? 0) })
      .slider(`${TAG_LIVE_TIME}${tx(kanji, 'うごかす じかん（びょう）', '移動にかける時間（秒）')}`, 0, 10, { valueStep: 0.1, defaultValue: Math.min(10, Math.max(0, Math.round(initSec * 10) / 10)) })
      .textField(tx(kanji, 'こまかい びょうすう（れい：0.25 / 1.5）', '細かい秒数（例：0.25 / 1.5）'), String(initSec), { defaultValue: String(initSec) })
      .dropdown(tx(kanji, 'うごきかた（はやさのカーブ）', '動き方（速度カーブ・全32種）'), easeLabels(kanji), { defaultValueIndex: curEaseIdx })
      .submitButton(tx(kanji, 'この せっていで けってい！', 'この設定で決定！'));

    const mr = await show(player, mf, valid);
    if (!mr || mr.canceled) return b;
    b.posMode = mr.formValues[0] ? 'default' : 'custom';
    b.lookMode = mr.formValues[0] ? 'default' : 'rot';
    b.rot = { x: Number(mr.formValues[1]), y: Number(mr.formValues[2]) };
    b.viewOffset = { x: Number(mr.formValues[3]), y: Number(mr.formValues[4]) };
    b.easeTime = pickFineNumber(mr.formValues[5], initSec, mr.formValues[6], 0, 10, 2);
    b.easeType = ALL_EASE_TYPES[Number(mr.formValues[7])]?.id ?? 'in_out_cubic';
  }

  if (b.lookMode === 'facing_pos') {
    const pl = player.location;
    const ff = new ModalFormData()
      .title(TAG_EDITOR_FORM + tx(kanji, 'みる ざひょうを きめよう', '見る座標を指定'))
      .textField(tx(kanji, 'みるばしょ よこ（ひがし・にし）', '見る場所 横（東西）'), String(Math.round(b.facingPos?.x ?? pl.x)), { defaultValue: String(Math.round(b.facingPos?.x ?? pl.x)) })
      .textField(tx(kanji, 'みるばしょ たかさ', '見る場所 高さ'), String(Math.round(b.facingPos?.y ?? pl.y + 1)), { defaultValue: String(Math.round(b.facingPos?.y ?? pl.y + 1)) })
      .textField(tx(kanji, 'みるばしょ まえうしろ', '見る場所 前後（南北）'), String(Math.round(b.facingPos?.z ?? pl.z)), { defaultValue: String(Math.round(b.facingPos?.z ?? pl.z)) })
      .submitButton(tx(kanji, 'これで けってい！', 'これで決定！'));
    const fr = await show(player, ff, valid);
    if (fr && !fr.canceled) {
      b.facingPos = {
        x: numVal(fr.formValues[0], pl.x, -30000000, 30000000),
        y: numVal(fr.formValues[1], pl.y + 1, -64, 320),
        z: numVal(fr.formValues[2], pl.z, -30000000, 30000000),
      };
    }
  }
  return b;
}

async function editCameraBlock(player, block, cameras, kanji, show, valid, directDetails = false) {
  const b = {
    type: 'camera',
    preset: 'cctv',
    cameraId: 'checked',
    posMode: 'camera',
    pos: { x: 0, y: 6, z: -5 },
    lookMode: 'camera',
    rot: { x: 15, y: 0 },
    facingPos: { x: 0, y: 64, z: 0 },
    easeTime: 1.0,
    easeType: 'in_out_cubic',
    ...block,
  };
  if (directDetails) {
    return editCameraDetailsModal(player, b, cameras, kanji, show, valid);
  }
  const pf = new ActionFormData()
    .title(tx(kanji, 'どの してん にする？', 'どの視点にする？'))
    .body(tx(kanji, 'えをみて イメージにあうカメラを えらんでね！', 'イラストを見てイメージに合うカメラを選んでください。'));
  for (const p of PRESET_OPTIONS) {
    pf.button(`${p.id === b.preset ? '✓ ' : ''}${tx(kanji, p.hira, p.kan)}\n${tx(kanji, p.descHira, p.descKan)}`, p.icon);
  }
  const pr = await show(player, pf, valid);
  if (!pr || pr.canceled || !PRESET_OPTIONS[pr.selection]) return b;
  b.preset = PRESET_OPTIONS[pr.selection].id;
  if (b.preset === 'cctv') { b.posMode = 'camera'; b.lookMode = 'camera'; }
  else if (b.preset === 'minecraft:free') { b.posMode = 'player_rel'; b.lookMode = 'facing_self'; }
  else { b.posMode = 'default'; b.lookMode = 'default'; }

  return editCameraDetailsModal(player, b, cameras, kanji, show, valid);
}

// =========================================================================
// 3. いろでつつむブロック編集（白ピル1＝2Dカラーピッカー直接！白ピル2＝3フェーズ秒数！）
// =========================================================================
async function editFadeBlock(player, block, kanji, show, valid, sfx, pillSlot = 1) {
  const b = { type: 'fade', colorId: 'black', r: 0, g: 0, b: 0, fadeIn: 0.4, hold: 0.3, fadeOut: 0.4, ...block };

  // 白ピル1を押したら、2Dカラーマップ（点指定＋小さい候補＋数値指定）を直接開く！
  if (pillSlot === 1) {
    const picked = await openRgbColorPicker(player, b, kanji, show, valid, sfx);
    if (picked) {
      b.r = picked.r;
      b.g = picked.g;
      b.b = picked.b;
      b.colorId = picked.colorId;
    }
    return b;
  }

  // 白ピル2を押したら、3段階の細かい秒数設定を直接開く！
  const initIn = Math.round(numVal(b.fadeIn, 0.4, 0, 10) * 100) / 100;
  const initHold = Math.round(numVal(b.hold, 0.3, 0, 10) * 100) / 100;
  const initOut = Math.round(numVal(b.fadeOut, 0.4, 0, 10) * 100) / 100;

  const tf = new ModalFormData()
    .title(TAG_EDITOR_FORM + tx(kanji, 'つつむ じかんを きめよう', '色演出の時間を設定'))
    .slider(`${TAG_LIVE_TIME}${tx(kanji, '① いろが こくなるじかん（びょう）', '① 色が濃くなる時間（秒）')}`, 0, 10, { valueStep: 0.1, defaultValue: Math.min(10, Math.round(initIn * 10) / 10) })
    .textField(tx(kanji, '① こまかいびょうすう（れい：0.25）', '① 細かい秒数（例：0.25）'), String(initIn), { defaultValue: String(initIn) })
    .textField(tx(kanji, '② そのいろのまま とめるびょうすう（れい：0.2）', '② そのまま止める秒数（例：0.2）'), String(initHold), { defaultValue: String(initHold) })
    .textField(tx(kanji, '③ もとのがめんに もどるびょうすう（れい：0.4）', '③ 元の画面に戻る秒数（例：0.4）'), String(initOut), { defaultValue: String(initOut) })
    .submitButton(tx(kanji, 'この せっていで けってい！', 'この設定で決定！'));
  const tr = await show(player, tf, valid);
  if (tr && !tr.canceled) {
    b.fadeIn = pickFineNumber(tr.formValues[0], initIn, tr.formValues[1], 0, 10, 2);
    b.hold = Math.round(numVal(tr.formValues[2], initHold, 0, 10) * 100) / 100;
    b.fadeOut = Math.round(numVal(tr.formValues[3], initOut, 0, 10) * 100) / 100;
  }
  return b;
}

// =========================================================================
// 4. まつ・じゅんばんブロック編集
// =========================================================================
async function editWaitOrPatrolBlock(player, block, kanji, show, valid) {
  const type = block?.type ?? 'wait';
  if (type === 'exitDelay') {
    const seconds = exitDelaySeconds(block.seconds);
    const form = new ModalFormData()
      .title(TAG_EDITOR_FORM + tx(kanji, 'もどれるまでの じかん', '手動で戻れるまでの時間'))
      .label(tx(kanji, 'ジャンプや しゃがみで もどれるまでの じかんだよ。ながく うつすには「まつ」も かえてね。リモコンなら いつでも もどれるよ。', 'ジャンプ・しゃがみで戻れるまでの時間です。映す時間は「待機」で変えられます。「視点を戻すリモコン」はいつでも使えます。'))
      .textField(tx(kanji, 'なんびょう？（0〜600、0なら すぐ）', '秒数（0〜600、0秒ならすぐ）'), '5', {defaultValue:String(seconds)})
      .submitButton(tx(kanji, 'きめる', '決定'));
    const response = await show(player, form, valid);
    const input = response?.formValues?.find(v => typeof v === 'string');
    if (!response || response.canceled) return block;
    const value = String(input ?? '').normalize('NFKC').trim();
    if (!/^\d{1,3}$/.test(value) || Number(value) > MAX_EXIT_DELAY) {
      player.sendMessage(tx(kanji, '0から600までの びょうすうを いれてね。もとの せっていの ままだよ。', '0〜600の整数を入力してください。元の秒数を残しました。'));
      return block;
    }
    return {...block, seconds:Number(value)};
  }
  if (type === 'wait') {
    const initSec = Math.round(numVal(block?.seconds, 2.0, 0.05, 180) * 100) / 100;
    const mf = new ModalFormData()
      .title(TAG_EDITOR_FORM + tx(kanji, '【まつ】びょうすうを きめよう', '【待機】秒数を設定'))
      .slider(`${TAG_LIVE_TIME}${tx(kanji, 'なんびょう まつ？（スライダー）', '何秒待機する？（スライダー）')}`, 0, 10, { valueStep: 0.1, defaultValue: Math.min(10, Math.round(initSec * 10) / 10) })
      .textField(tx(kanji, 'こまかい びょうすう（0.05〜180びょう・れい：0.25 / 15）', '細かい秒数を直接入力（0.05〜180秒・例：0.25 / 15）'), String(initSec), { defaultValue: String(initSec) })
      .submitButton(tx(kanji, 'この せっていで けってい！', 'この設定で決定！'));
    const mr = await show(player, mf, valid);
    if (!mr || mr.canceled) return block?.type ? block : { type: 'wait', seconds: initSec };
    return { type: 'wait', seconds: pickFineNumber(mr.formValues[0], initSec, mr.formValues[1], 0.05, 180, 2, Math.min(10, Math.round(initSec * 10) / 10)) };
  }
  const b = { type: 'patrol', seconds: 5, easeTime: 0, easeType: 'in_out_cubic', loops: 1, ...block };
  const initPer = Math.round(numVal(b.seconds, 5, 0.5, 180) * 10) / 10;
  const initEase = Math.round(numVal(b.easeTime, 0, 0, 10) * 100) / 100;
  const mf = new ModalFormData()
    .title(TAG_EDITOR_FORM + tx(kanji, '【じゅんばん】カメラを じゅんばんにうつす', '【順番巡回】複数カメラを順番に表示'))
    .slider(tx(kanji, '1だいあたり なんびょう うつす？', '1台あたりの表示時間（秒）'), 1, 60, { valueStep: 1, defaultValue: Math.min(60, Math.max(1, Math.round(initPer))) })
    .textField(tx(kanji, 'こまかい びょうすう（れい：2.5 / 5）', '細かい表示秒数（例：2.5 / 5）'), String(initPer), { defaultValue: String(initPer) })
    .dropdown(tx(kanji, 'なんかい くりかえす？', '何回繰り返す？'), [
      tx(kanji, 'ずっとくりかえす（とめるまで）', 'ずっと繰り返す（止めるまで）'),
      tx(kanji, '1しゅうだけみる', '1周だけ表示'),
      tx(kanji, '2しゅうみる', '2周表示'),
      tx(kanji, '3しゅうみる', '3周表示'),
      tx(kanji, '5しゅうみる', '5周表示'),
    ], {
      defaultValueIndex: b.loops === 0 ? 0 : (b.loops === 2 ? 2 : b.loops === 3 ? 3 : b.loops === 5 ? 4 : 1),
    })
    .slider(`${TAG_LIVE_TIME}${tx(kanji, 'きりかえの なめらかいどう（びょう）', '切替時の滑らか移動（秒）')}`, 0, 10, { valueStep: 0.1, defaultValue: Math.min(10, Math.round(initEase * 10) / 10) })
    .textField(tx(kanji, 'なめらかいどうの こまかいびょうすう', '滑らか移動の細かい秒数'), String(initEase), { defaultValue: String(initEase) })
    .submitButton(tx(kanji, 'この せっていで けってい！', 'この設定で決定！'));
  const mr = await show(player, mf, valid);
  if (mr && !mr.canceled) {
    const loopVals = [0, 1, 2, 3, 5];
    b.seconds = pickFineNumber(mr.formValues[0], initPer, mr.formValues[1], 0.5, 180, 1, Math.max(1, Math.min(60, Math.round(initPer))));
    b.loops = loopVals[Number(mr.formValues[2])] ?? 1;
    b.easeTime = pickFineNumber(mr.formValues[3], initEase, mr.formValues[4], 0, 10, 2);
  }
  return b;
}

// =========================================================================
// 5. おいかける・くっつけるブロック編集
// =========================================================================
async function editTargetBlock(player, block, kanji, show, valid) {
  const b = { type: 'target', mode: 'target', who: 'mob', offX: 0, offY: 1, offZ: 0, ...block };
  const tf = new ActionFormData()
    .title(tx(kanji, '【おいかけ】おいかける・くっつける', '【追尾】対象を追尾・カメラ固定'))
    .body(tx(kanji, 'カメラが じどうでだれかを おいかけたり、くっついてうごいたりできるよ！\n（※ じゆうカメラ や ぐるっとカメラ のあとにつなぐとうごくよ！）', 'カメラが自動で対象を追尾したり、くっついて移動したりできます。\n（※ 自由カメラ・周囲回転カメラの後につなぐと動作します）'))
    .button(`${tx(kanji, 'いちばんちかいモブを おいかける', '一番近いモブを追尾する')}\n${tx(kanji, 'カメラがじどうでモブのほうをむきつづける', 'カメラが自動でモブの方向を向き続ける')}`, 'textures/ui/cctv/icons/ico_target')
    .button(`${tx(kanji, 'いちばんちかいどうぶつを おいかける', '一番近い動物を追尾する')}\n${tx(kanji, 'どうぶつたちをずっとおいかけつづける', '動物たちを自動で追い続ける')}`, 'textures/ui/cctv/icons/ico_target')
    .button(`${tx(kanji, 'じぶんを おいかける', '自分を追尾する')}\n${tx(kanji, 'カメラがずっとじぶんのほうをむく', 'カメラがずっと自分の方を向く')}`, 'textures/ui/cctv/icons/ico_target')
    .button(`${tx(kanji, 'いちばんちかいともだちを おいかける', '一番近いプレイヤーを追尾する')}\n${tx(kanji, 'ともだちをカメラでおいつづける', 'プレイヤーをカメラで追い続ける')}`, 'textures/ui/cctv/icons/ico_target')
    .button(`${tx(kanji, 'おいかけを やめる', '追尾を解除する')}\n${tx(kanji, 'おいかけをかいじょする', 'ターゲット追尾を終了')}`, 'textures/ui/cctv/icons/ico_reset')
    .button(`${tx(kanji, 'いちばんちかいモブに くっつける', '一番近いモブにカメラ固定')}\n${tx(kanji, 'カメラごとモブといっしょにいどうする！', 'カメラごとモブと一緒に移動する')}`, 'textures/ui/cctv/icons/ico_attach')
    .button(`${tx(kanji, 'いちばんちかいどうぶつに くっつける', '一番近い動物にカメラ固定')}\n${tx(kanji, 'カメラごとどうぶつといっしょにいどうする！', 'カメラごと動物と一緒に移動する')}`, 'textures/ui/cctv/icons/ico_attach')
    .button(`${tx(kanji, 'いちばんちかいともだちに くっつける', '一番近いプレイヤーにカメラ固定')}\n${tx(kanji, 'ともだちのめせんにカメラをくっつける！', 'プレイヤーの目線にカメラを固定する')}`, 'textures/ui/cctv/icons/ico_attach')
    .button(`${tx(kanji, 'くっつけを はずす', 'カメラ固定を解除する')}\n${tx(kanji, 'くっつけたカメラをはなす', '固定したカメラを離す')}`, 'textures/ui/cctv/icons/ico_reset');

  const tr = await show(player, tf, valid);
  if (!tr || tr.canceled) return b;
  const presets = [
    { mode: 'target', who: 'mob' },
    { mode: 'target', who: 'animal' },
    { mode: 'target', who: 'self' },
    { mode: 'target', who: 'player' },
    { mode: 'remove', who: 'mob' },
    { mode: 'attach', who: 'mob' },
    { mode: 'attach', who: 'animal' },
    { mode: 'attach', who: 'player' },
    { mode: 'detach', who: 'mob' },
  ];
  Object.assign(b, presets[tr.selection] ?? presets[0]);

  if (b.mode === 'target') {
    const of = new ModalFormData()
      .title(TAG_EDITOR_FORM + tx(kanji, 'ねらうたかさの びちょうせい（そのままでもOK）', '狙う高さの微調整（そのままでも可）'))
      .slider(tx(kanji, 'さゆうの ずれ（よこ）', '左右のズレ（横）'), -5, 5, { valueStep: 0.5, defaultValue: b.offX ?? 0 })
      .slider(tx(kanji, 'たかさの ずれ（1で かおあたり）', '高さのズレ（1で顔付近）'), -5, 5, { valueStep: 0.5, defaultValue: b.offY ?? 1 })
      .slider(tx(kanji, 'まえうしろの ずれ', '前後のズレ'), -5, 5, { valueStep: 0.5, defaultValue: b.offZ ?? 0 })
      .submitButton(tx(kanji, 'これで けってい！', 'これで決定！'));
    const or = await show(player, of, valid);
    if (or && !or.canceled) {
      b.offX = Number(or.formValues[0]);
      b.offY = Number(or.formValues[1]);
      b.offZ = Number(or.formValues[2]);
    }
  }
  return b;
}

// =========================================================================
// 6. ずれをかえるブロック編集
// =========================================================================
async function editOffsetBlock(player, block, kanji, show, valid) {
  const b = { type: 'offset', preset: 'minecraft:follow_orbit', viewX: 0, viewY: 0, entX: 0, entY: 1, entZ: 0, easeTime: 0.6, easeType: 'out_quad', ...block };
  const pList = ['minecraft:follow_orbit', 'minecraft:fixed_boom', 'minecraft:third_person', 'minecraft:third_person_front'];
  const pLabels = pList.map(id => presetLabel(id, kanji));
  const initSec = Math.round(numVal(b.easeTime, 0.6, 0, 10) * 100) / 100;

  const mf = new ModalFormData()
    .title(TAG_EDITOR_FORM + tx(kanji, '【ずれ】カメラの ずれを かえる', '【ズレ調整】カメラの視界ズレを変更'))
    .dropdown(tx(kanji, 'どのカメラの ずれを かえる？', 'どのカメラのズレを変更する？'), pLabels, { defaultValueIndex: Math.max(0, pList.indexOf(b.preset)) })
    .slider(tx(kanji, 'がめんを さゆうにずらす', '画面を左右にずらす'), -32, 32, { valueStep: 1, defaultValue: Math.round(b.viewX ?? 0) })
    .slider(tx(kanji, 'がめんを じょうげにずらす', '画面を上下にずらす'), -32, 32, { valueStep: 1, defaultValue: Math.round(b.viewY ?? 0) })
    .slider(tx(kanji, 'キャラから さゆうにずらす', 'キャラから左右にずらす'), -10, 10, { valueStep: 0.5, defaultValue: b.entX ?? 0 })
    .slider(tx(kanji, 'キャラから じょうげにずらす', 'キャラから上下にずらす'), -10, 10, { valueStep: 0.5, defaultValue: b.entY ?? 1 })
    .slider(tx(kanji, 'キャラから まえうしろにずらす', 'キャラから前後にずらす'), -10, 10, { valueStep: 0.5, defaultValue: b.entZ ?? 0 })
    .slider(`${TAG_LIVE_TIME}${tx(kanji, 'かえる じかん（びょう）', '変化にかける時間（秒）')}`, 0, 10, { valueStep: 0.1, defaultValue: Math.min(10, Math.round(initSec * 10) / 10) })
    .textField(tx(kanji, 'こまかい びょうすう（れい：0.25 / 0.6）', '細かい秒数（例：0.25 / 0.6）'), String(initSec), { defaultValue: String(initSec) })
    .submitButton(tx(kanji, 'この せっていで けってい！', 'この設定で決定！'));
  const mr = await show(player, mf, valid);
  if (mr && !mr.canceled) {
    b.preset = pList[Number(mr.formValues[0])] ?? pList[0];
    b.viewX = Number(mr.formValues[1]);
    b.viewY = Number(mr.formValues[2]);
    b.entX = Number(mr.formValues[3]);
    b.entY = Number(mr.formValues[4]);
    b.entZ = Number(mr.formValues[5]);
    b.easeTime = pickFineNumber(mr.formValues[6], initSec, mr.formValues[7], 0, 10, 2);
  }
  return b;
}

// =========================================================================
// 7. おわりかた（カメラから戻るルール）編集
// =========================================================================
async function editExitRules(player, currentExit, kanji, show, valid) {
  const e = normalizeExit(currentExit);
  const initMax = Math.round(numVal(e.maxSeconds, 30, 0, 600));
  const mf = new ModalFormData()
    .title(TAG_EDITOR_FORM + tx(kanji, 'おわりかた（カメラからもどるルール）', '終了ルール（カメラから戻る条件）'))
    .toggle(tx(kanji, 'しゃがみキー（シフト）で いつでももどれる', 'しゃがみキー（シフト）でいつでも戻る'), { defaultValue: e.cancelSneak })
    .toggle(tx(kanji, 'ジャンプキー（スペース）で いつでももどれる', 'ジャンプキー（スペース）でいつでも戻る'), { defaultValue: e.cancelJump })
    .toggle(tx(kanji, 'しゃがみ＋ジャンプ どうじおし で もどれる', 'しゃがみ＋ジャンプ同時押しで戻る'), { defaultValue: e.cancelBoth })
    .toggle(tx(kanji, 'レッドストーンしんごうが きれたら じどうでもどる', 'レッドストーン信号が切れたら自動で戻る'), { defaultValue: e.cancelPowerOff })
    .toggle(tx(kanji, 'ブロックが さいごまでおわったら じどうでもどる（オフならずっとまつ）', 'ブロックが最後まで終わったら自動で戻る（オフなら待機継続）'), { defaultValue: e.autoEndAtFinish })
    .slider(tx(kanji, 'さいちょうで なんびょうたったら もどる？（0でなし）', '最長何秒で自動終了？（0で制限なし）'), 0, 180, { valueStep: 5, defaultValue: Math.min(180, Math.round(initMax / 5) * 5) })
    .textField(tx(kanji, 'さいちょうびょうすうを ちょくせつにゅうりょく（0〜600）', '最長秒数を直接入力（0〜600秒）'), String(initMax), { defaultValue: String(initMax) })
    .toggle(tx(kanji, 'もどるときに がめんをふわっとくらくしてもどす', '戻るときに画面を暗転してから戻す'), { defaultValue: e.exitFade })
    .submitButton(tx(kanji, 'おわりかたを けってい！', '終了ルールを決定！'));

  const mr = await show(player, mf, valid);
  if (!mr || mr.canceled) return e;
  return {
    cancelSneak: Boolean(mr.formValues[0]),
    cancelJump: Boolean(mr.formValues[1]),
    cancelBoth: Boolean(mr.formValues[2]),
    cancelPowerOff: Boolean(mr.formValues[3]),
    autoEndAtFinish: Boolean(mr.formValues[4]),
    maxSeconds: Math.round(pickFineNumber(mr.formValues[5], initMax, mr.formValues[6], 0, 600, 0, Math.min(180, Math.round(initMax / 5) * 5))),
    exitFade: Boolean(mr.formValues[7]),
  };
}

// =========================================================================
// 8. ブロックの白ピル直接編集
// =========================================================================
async function editHudBlock(player, block, kanji, show, valid) {
  const current = normalizeHud(block);
  const form = new ModalFormData()
    .title(TAG_EDITOR_FORM + tx(kanji, 'がめんの もじ', '画面の文字'))
    .dropdown(tx(kanji, 'がめんの もじ', '画面下の文字'),
      [tx(kanji, 'だす', '表示'), tx(kanji, 'かくす', '非表示')], {defaultValueIndex:current.visible ? 0 : 1})
    .toggle(tx(kanji, 'いまの ブロック', '進行・実行中のブロック'), {defaultValue:current.progress})
    .toggle(tx(kanji, 'のこりじかん', '残り時間'), {defaultValue:current.remaining})
    .toggle(tx(kanji, 'もどりかた', '戻り方'), {defaultValue:current.guide})
    .textField(tx(kanji, 'じぶんの もじ（なくてもOK）', '追加の一行（任意）'), '', {defaultValue:current.message})
    .submitButton(tx(kanji, 'きめる', '適用'));
  const result = await show(player,form,valid);
  if (!result || result.canceled || !valid()) return;
  const [visibility,progress,remaining,guide,message] = result.formValues;
  return {type:'hud', ...normalizeHud({visible:visibility !== 1,progress,remaining,guide,message})};
}

async function editBlockDirect(player, blocks, idx, cameras, kanji, show, valid, sfx, pillSlot = 1) {
  const block = blocks[idx];
  let edited;
  if (block.type === 'camera') edited = await editCameraBlock(player, block, cameras, kanji, show, valid, pillSlot === 2);
  else if (block.type === 'fade') edited = await editFadeBlock(player, block, kanji, show, valid, sfx, pillSlot);
  else if (block.type === 'zoom') edited = await editZoomBlock(player, block, kanji, show, valid);
  else if (['wait','patrol','exitDelay'].includes(block.type)) edited = await editWaitOrPatrolBlock(player, block, kanji, show, valid);
  else if (block.type === 'target') edited = await editTargetBlock(player, block, kanji, show, valid);
  else if (block.type === 'offset') edited = await editOffsetBlock(player, block, kanji, show, valid);
  else if (block.type === 'returnKeys') {
    const form = new ModalFormData().title(TAG_EDITOR_FORM + tx(kanji,'もどる キー','戻るキー'))
      .toggle(tx(kanji,'ジャンプで もどる','ジャンプで戻る'), {defaultValue:block.jump})
      .toggle(tx(kanji,'しゃがみで もどる','スニーク（しゃがみ）で戻る'), {defaultValue:block.sneak});
    const response = await show(player,form,valid);
    if (response?.formValues) edited = {type:'returnKeys',jump:response.formValues[0],sneak:response.formValues[1]};
  }
  else if (block.type === 'hud') edited = await editHudBlock(player, block, kanji, show, valid);
  else if (block.type === 'reset') edited = block;
  if (edited) blocks[idx] = edited;
}

// =========================================================================
// In game, a focusable slot is also an insertion target (touch / gamepad).
const CATEGORY_LABELS = [
  ['カメラをうつす', 'カメラを映す'], ['いろでつつむ', '色で包む'],
  ['ズーム', 'ズーム'], ['まつ・じゅんばん', '待つ・順番'],
  ['おいかける', '追いかける'], ['ずらす', 'ずらす'], ['もとにもどす', '元に戻す'],
];
const PAGE_SIZE = 4;
const FLYOUT_SIZE = 6;
export const MC_ACTIONS = Object.freeze({
  templates: 0, toggleKanji: 1, exitRules: 2, testPlay: 3, saveAndClose: 4, clearAll: 5,
  back: 6, trashDrop: 7, cancelGrab: 8, bottomDropSlot: 9, previous: 10, next: 11,
  categories: 12, flyoutStart: 19, firstBlockSlot: 25, slotsPerBlock: 4, drag: 41, shelf: 42, hudCategory: 43,
});

export async function openMakeCodeStudio(player, receiverKey, hooks) {
  const rx = hooks.readRx(receiverKey);
  if (!rx) return 'closed';
  const initialProgram = JSON.stringify(rx.program);
  let program = hooks.initialProgram ?? getReceiverProgram(rx);
  program.detached ??= [];
  let kanji = readKanji(player);
  let activeCat = -1;
  let page = 0;
  let held;
  const say = (hira, kan) => tx(kanji, hira, kan);
  const play = () => hooks.sfx(player, 'random.click', 0.5, 1.12);

  function place(before) {
    if (!held) return;
    const source = held.index;
    if (source === undefined && program.blocks.length >= MAX_PROGRAM_BLOCKS) return;
    const block = source === undefined ? held.block : program.blocks.splice(source, 1)[0];
    if (held.detached !== undefined) program.detached.splice(held.detached, 1);
    const at = source !== undefined && source < before ? before - 1 : before;
    program.blocks.splice(at, 0, block);
    program.enabled = true;
    held = undefined;
    page = Math.floor(at / PAGE_SIZE);
    play();
  }

  while (hooks.valid() && hooks.readRx(receiverKey)) {
    const pages = Math.max(1, Math.ceil(program.blocks.length / PAGE_SIZE));
    page = Math.min(page, pages - 1);
    const start = page * PAGE_SIZE;
    const choices = FLYOUT_BLOCKS.filter(f => f.cat === FLYOUT_CATEGORIES[activeCat]);
    const status = held
      ? say('おく ばしょを えらんでね', '置く場所を選んでください')
      : activeCat < 0 ? say('ひだりで しゅるいを えらぼう', '左で種類を選んでください')
      : say('ブロックを えらんで はめよう', 'ブロックを選んで配置');
    const form = new ActionFormData().title(PROGRAM_TITLE)
      .body(status + '　' + (page + 1) + '/' + pages);
    form.button('テンプレート').button(kanji ? 'ひらがな' : '漢字にする')
      .button(say('おわりかた', '終了条件')).button(say('▶ ためす', '▶ 試す'))
      .button(say('ほぞん', '保存')).button(say('ぜんぶけす', '全部消す'))
      .button(say('もどる', '戻る'))
      .button(held?.index !== undefined ? say('はずす', '外す') : held?.detached !== undefined ? say('けす', '消す') : '')
      .button(held ? say('やめる', '取消') : '')
      .button(held ? say('＋ さいごに はめる', '＋ 最後に差し込む') : '')
      .button(page > 0 ? '‹' : '').button(page + 1 < pages ? '›' : '');
    CATEGORY_LABELS.forEach(([h, k], i) => form.button((i === activeCat ? '› ' : '') + say(h, k)));
    for (let i = 0; i < FLYOUT_SIZE; i++) {
      const f = choices[i];
      form.button(f ? blockCategoryTag(f.cat) + say(f.hira, f.kan) : '', f?.icon);
    }
    for (let row = 0; row < PAGE_SIZE; row++) {
      const i = start + row;
      const b = program.blocks[i];
      if (!b) {
        form.button('').button('').button('').button('');
        continue;
      }
      const { verb, pill1, pill2 } = formatBlockPills(b, i, kanji);
      form.button(blockCategoryTag(b.type) + (held?.index === i ? '◆ ' : '') + verb, blockIcon(b))
        .button(held ? '' : pill1 || '').button(held ? '' : pill2 || '')
        .button(held && held.index !== i && held.index !== i - 1 ? say('＋ ここへ', '＋ この前へ') : '');
    }

    form.button(hooks.openDragStudio ? say('ドラッグで つくる', 'ドラッグで編集') : '');
    form.button(program.detached.length ? say('はずしたもの', '外したブロック') + ' (' + program.detached.length + ')' : '');
    const hudIndex = FLYOUT_CATEGORIES.indexOf('hud');
    form.button((activeCat === hudIndex ? '› ' : '') + say('がめんの もじ', '画面の文字'));
    const res = await hooks.show(player, form, hooks.valid);
    if (!hooks.valid() || !res || res.canceled) return 'closed';
    const c = res.selection;
    const A = MC_ACTIONS;
    if (c === A.drag && hooks.openDragStudio) {
      if (JSON.stringify(hooks.readRx(receiverKey)?.program) !== initialProgram) {
        hooks.msg(player, say('うけとりきが かわったよ。ひらきなおしてね。', '受信機の設定が変わりました。開き直してください。'));
        return 'closed';
      }
      const result = await hooks.openDragStudio(player, receiverKey, program, kanji);
      if (result === 'saved') return result;
    } else if (c === A.shelf && program.detached.length) {
      const sf = new ActionFormData().title(say('はずした ブロック', '外したブロック'))
        .body(say('つかう ブロックを えらんでね。', '使うブロックを選んでください。'));
      for (const [i, block] of program.detached.entries()) {
        sf.button(formatBlockSummary(block, i, kanji), blockIcon(block));
      }
      const choice = await hooks.show(player, sf, hooks.valid);
      if (!choice || choice.canceled || !program.detached[choice.selection]) continue;
      held = { detached: choice.selection, block: program.detached[choice.selection] };
      if (program.blocks.length >= MAX_PROGRAM_BLOCKS) hooks.msg(player, say('はめる ばしょが いっぱいだよ', '実行中の列が満杯です'));
    } else if (c === A.hudCategory || (c >= A.categories && c < A.flyoutStart)) {
      activeCat = c === A.hudCategory ? hudIndex : c - A.categories;
      held = undefined;
      play();
    } else if (c >= A.flyoutStart && c < A.firstBlockSlot) {
      const f = choices[c - A.flyoutStart];
      if (!f) continue;
      if (program.blocks.length >= MAX_PROGRAM_BLOCKS) {
        hooks.msg(player, say('ブロックは ' + MAX_PROGRAM_BLOCKS + 'こ までだよ', 'ブロックは最大' + MAX_PROGRAM_BLOCKS + '個です'));
        continue;
      }
      const block = f.make();
      if (f.openColorPicker) {
        const picked = await openRgbColorPicker(player, block, kanji, hooks.show, hooks.valid, hooks.sfx);
        if (!picked) continue;
        Object.assign(block, picked);
      }
      held = { block };
      play();
    } else if (c >= A.firstBlockSlot && c < A.firstBlockSlot + PAGE_SIZE * A.slotsPerBlock) {
      const rel = c - A.firstBlockSlot;
      const i = start + Math.floor(rel / A.slotsPerBlock);
      const field = rel % A.slotsPerBlock;
      if (!program.blocks[i]) continue;
      if (held && (field === 3 || field === 0)) {
        if (held.index === i) held = undefined;
        else place(i);
      } else if (field === 0) {
        held = { index: i };
        play();
      } else if (!held && (field === 1 || field === 2)) {
        await editBlockDirect(player, program.blocks, i, hooks.camerasFn(player), kanji, hooks.show, hooks.valid, hooks.sfx, field);
      }
    } else if (c === A.previous || c === A.next) {
      page = Math.max(0, Math.min(pages - 1, page + (c === A.next ? 1 : -1)));
    } else if (c === A.bottomDropSlot) {
      place(program.blocks.length);
    } else if (c === A.cancelGrab) {
      held = undefined;
    } else if (c === A.trashDrop && held?.detached !== undefined) {
      program.detached.splice(held.detached, 1);
      held = undefined;
      play();
    } else if (c === A.trashDrop && held?.index !== undefined) {
      if (program.detached.length >= MAX_PROGRAM_BLOCKS) {
        hooks.msg(player, say('はずしたものが いっぱい。つかわないものを けしてね。', '外したブロックが満杯です。不要なものを消してください。'));
        continue;
      }
      program.detached.push(...program.blocks.splice(held.index, 1));
      program.enabled = program.blocks.length > 0;
      held = undefined;
      play();
    } else if (c === A.toggleKanji) {
      kanji = !kanji;
      writeKanji(player, kanji);
    } else if (c === A.clearAll) {
      const confirm = new ActionFormData().title(say('ぜんぶ けす？', 'すべて消しますか？'))
        .body(say('いまの ブロックを ぜんぶ はずします。', '編集中のブロックをすべて外します。'))
        .button(say('もどる', '戻る')).button(say('ぜんぶ けす', 'すべて消す'));
      const answer = await hooks.show(player, confirm, hooks.valid);
      if (!answer?.canceled && answer?.selection === 1) {
        program.blocks = [];
        program.enabled = false;
        held = undefined;
        page = 0;
      }
    } else if (c === A.templates) {
      const tf = new ActionFormData().title('カメラのテンプレート')
        .body(say('えらぶと、いまの ブロックが かわるよ。', '選んだテンプレートでブロックを置き換えます。'));
      const featured = [...CAMERA_SWITCH_PRESETS, ...PRISON_TEMPLATES];
      const choices = [...featured, ...PROGRAM_TEMPLATES.filter(t => !featured.includes(t))];
      for (const t of choices) tf.button(templatePickerLabel(t, kanji), t.icon);
      const tr = await hooks.show(player, tf, hooks.valid);
      if (!tr || tr.canceled || !choices[tr.selection]) continue;
      program = applyProgramTemplate(program, choices[tr.selection]);
      page = 0;
      held = undefined;
    } else if (c === A.exitRules) {
      program.exit = await editExitRules(player, program.exit, kanji, hooks.show, hooks.valid);
    } else if (c === A.testPlay) {
      if (program.blocks.length) await hooks.runTestProgram(player, receiverKey, { ...program, enabled: true });
      else hooks.msg(player, say('ブロックを はめてね', 'ブロックを配置してください'));
    } else if (c === A.saveAndClose || c === A.back) {
      const latest = hooks.readRx(receiverKey);
      if (!latest) return 'closed';
      if (JSON.stringify(latest.program) !== initialProgram) {
        hooks.msg(player, say('ほかの へんこうが あるよ。ひらきなおしてね。', '受信機に別の変更があります。開き直してください。'));
        return 'closed';
      }
      if (c === A.saveAndClose || program.enabled || latest.program?.enabled || program.detached.length) {
        hooks.writeRx(receiverKey, { ...latest, program: { ...program, enabled: program.blocks.length > 0 && (c === A.saveAndClose || program.enabled) } });
      }
      if (c === A.saveAndClose) hooks.msg(player, say('プログラムを ほぞんしたよ', 'プログラムを保存しました'));
      return c === A.saveAndClose ? 'saved' : 'back';
    }
  }
  return 'closed';
}
