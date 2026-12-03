import { receiverFadeColor, receiverFadeRgb } from '../receiver/fade-colors.js';
import { receiverReturnsOnPowerOff } from '../receiver/return-condition.js';

// MakeCode風カメラブロックのデータ構造・おてほん・ひらがな/漢字切替・全/cameraコマンド実行エンジン

export const PROGRAM_TITLE = 'カメラプログラム｜';
export const COLOR_PICKER_TITLE = 'カラーピッカー｜';
// Leave room for both opening settings when upgrading a full legacy stack.
export const MAX_PROGRAM_BLOCKS = 22;

// 安全な色コードタグ（§k/§l/§o 等の文字装飾コードは一切使わず §r で即リセット）
export const TAG_EMPTY      = '§r§e§0§r';
export const TAG_KANJI      = '§r§2§a§r';
export const TAG_GRAB       = '§r§6§a§r';
export const TAG_BLK        = '§r§b§1§r';
export const TAG_LIFT       = '§r§e§1§r';
export const TAG_CROSS      = '§r§c§1§r';
export const TAG_LIVE_FOV   = '§r§9§1§r';
export const TAG_LIVE_PITCH = '§r§9§2§r';
export const TAG_LIVE_YAW   = '§r§9§3§r';
export const TAG_LIVE_TIME  = '§r§9§4§r';
export const catTitleTag    = (catIdx) => `§r§4§${catIdx}§r`;

export const FLYOUT_CATEGORIES = ['camera', 'fade', 'zoom', 'wait', 'target', 'offset', 'reset', 'hud'];
export const DEFAULT_WATCH_SECONDS = 5;
export const DEFAULT_EXIT_DELAY = 5;
export const MAX_EXIT_DELAY = 600;
export function exitDelaySeconds(value) {
  return Number.isFinite(value) ? Math.max(0, Math.min(MAX_EXIT_DELAY, Math.round(value))) : DEFAULT_EXIT_DELAY;
}
const defaultExitDelayBlock = () => ({type:'exitDelay', seconds:DEFAULT_EXIT_DELAY});
/** @returns {import('./program-types.js').ReturnKeysStep} */
const returnKeyBlock = (on = true) => ({type:'returnKeys', jump:on, sneak:on});

export function keyExitRules(block) {
  return {cancelJump:block.jump, cancelSneak:block.sneak, cancelBoth:false};
}

export function openingReturnKeys(program) {
  let keys;
  for (const block of program?.blocks ?? []) {
    if (block.type === 'returnKeys') keys = block;
    else if (block.type !== 'hud' && block.type !== 'exitDelay') break;
  }
  return keys;
}

export const DEFAULT_HUD = Object.freeze({visible:true, progress:true, remaining:true, guide:true, message:''});
export const HUD_MESSAGE_LIMIT = 48;

const defaultHudBlock = () => ({type:'hud', ...DEFAULT_HUD});

export function withDefaultHud(program) {
  // Remember an intentional removal, including moving the block to the shelf.
  if (program.hudInitialized) return program;
  const hasHud = [...program.blocks, ...(program.detached ?? [])].some(block => block.type === 'hud');
  const blocks = hasHud || program.blocks.length >= MAX_PROGRAM_BLOCKS
    ? program.blocks : [defaultHudBlock(), ...program.blocks];
  return {...program, blocks, hudInitialized:true};
}

export function withProgramDefaults(source) {
  const program = withDefaultHud(source);
  if (program.exitDelayInitialized) return program;
  const blocks = [...program.blocks];
  const hasDelay = [...blocks, ...(program.detached ?? [])].some(block => block.type === 'exitDelay');
  if (!hasDelay && blocks.length < MAX_PROGRAM_BLOCKS) {
    blocks.splice(blocks[0]?.type === 'hud' ? 1 : 0, 0, defaultExitDelayBlock());
  }
  return {...program, blocks, exitDelayInitialized:true};
}

// Direct viewing applies only the settings before the first camera action.
export function openingExitDelay(program) {
  let seconds = 0;
  for (const block of program.blocks) {
    if (block.type === 'exitDelay') seconds = exitDelaySeconds(block.seconds);
    else if (block.type !== 'hud' && block.type !== 'returnKeys') break;
  }
  return seconds;
}

export function normalizeHud(values = {}) {
  const message = typeof values.message === 'string' ? values.message : '';
  return {
    visible: values.visible !== false,
    progress: values.progress !== false,
    remaining: values.remaining !== false,
    guide: values.guide !== false,
    message: [...message.replace(/§./gu, '').replace(/[§\p{Cc}\u2028\u2029]/gu, ' ').trim()].slice(0, HUD_MESSAGE_LIMIT).join(''),
  };
}

export function formatPlaybackHud(settings, {progress, remaining, guide}) {
  if (settings.visible === false) return '';
  const firstLine = [settings.progress && progress, settings.remaining && remaining].filter(Boolean).join('  ');
  return [settings.message, firstLine, settings.guide && guide].filter(Boolean).join('\n');
}

export const RGB_GRID = [
  [255, 173, 173], [255, 214, 173], [255, 250, 173], [173, 255, 173], [173, 255, 255], [173, 207, 255], [221, 173, 255], [255, 173, 221],
  [255, 97, 97],   [255, 176, 97],  [255, 244, 97],  [97, 255, 97],   [97, 255, 255],  [97, 163, 255],  [189, 97, 255],  [255, 97, 189],
  [255, 13, 13],   [255, 134, 13],  [255, 239, 13],  [13, 255, 13],   [13, 255, 255],  [13, 114, 255],  [154, 13, 255],  [255, 13, 154],
  [199, 10, 10],   [199, 104, 10],  [199, 186, 10],  [10, 199, 10],   [10, 199, 199],  [10, 89, 199],   [120, 10, 199],  [199, 10, 120],
  [133, 11, 11],   [133, 72, 11],   [133, 124, 11],  [11, 133, 11],   [11, 133, 133],  [11, 61, 133],   [82, 11, 133],   [133, 11, 82],
  [71, 9, 9],      [71, 40, 9],     [71, 67, 9],     [9, 71, 9],      [9, 71, 71],     [9, 35, 71],     [45, 9, 71],     [71, 9, 45],
];

export const QUICK_RGB_SWATCHES = [
  { id: 'black',  hira: 'くろ',   kan: '黒',   r: 0,   g: 0,   b: 0,   tex: 'textures/ui/cctv/palette/q0' },
  { id: 'white',  hira: 'しろ',   kan: '白',   r: 255, g: 255, b: 255, tex: 'textures/ui/cctv/palette/q1' },
  { id: 'blue',   hira: 'よる青', kan: '夜青', r: 20,  g: 38,  b: 78,  tex: 'textures/ui/cctv/palette/q2' },
  { id: 'red',    hira: 'あか',   kan: '赤',   r: 195, g: 32,  b: 46,  tex: 'textures/ui/cctv/palette/q3' },
  { id: 'gold',   hira: 'きん',   kan: '金',   r: 235, g: 175, b: 25,  tex: 'textures/ui/cctv/palette/q4' },
  { id: 'green',  hira: 'みどり', kan: '緑',   r: 32,  g: 130, b: 62,  tex: 'textures/ui/cctv/palette/q5' },
  { id: 'purple', hira: 'むらさき', kan: '紫', r: 128, g: 42,  b: 185, tex: 'textures/ui/cctv/palette/q6' },
  { id: 'cyan',   hira: 'みずいろ', kan: '水', r: 18,  g: 175, b: 215, tex: 'textures/ui/cctv/palette/q7' },
];

export function nearestRgbCell(r, g, b) {
  let best = 0, bestD = 1e9;
  for (let i = 0; i < RGB_GRID.length; i++) {
    const [gr, gg, gb] = RGB_GRID[i];
    const d = (r - gr) ** 2 + (g - gg) ** 2 + (b - gb) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

export function previewSwatchTexture(r, g, b) {
  let bestTex = `textures/ui/cctv/palette/${String(nearestRgbCell(r, g, b)).padStart(2, '0')}`;
  let bestD = 1e9;
  const ci = nearestRgbCell(r, g, b);
  const [cr, cg, cb] = RGB_GRID[ci];
  bestD = (r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2;
  for (const q of QUICK_RGB_SWATCHES) {
    const d = (r - q.r) ** 2 + (g - q.g) ** 2 + (b - q.b) ** 2;
    if (d < bestD) { bestD = d; bestTex = q.tex; }
  }
  return bestTex;
}

// 本家 MakeCode / Scratch のフライアウト引き出しに並ぶ全28種類の具体的コードブロック！
export const FLYOUT_BLOCKS = [
  // カメラ (indices 8..13)
  { cat: 'camera', hira: 'おいたカメラをうつす', kan: '置いたカメラを映す', icon: 'textures/ui/cctv/icons/pre_cctv',
    make: () => ({ type: 'camera', preset: 'cctv', cameraId: 'checked', posMode: 'camera', lookMode: 'camera', rot: { x: 15, y: 0 }, easeTime: 1.0, easeType: 'in_out_cubic' }) },
  { cat: 'camera', hira: 'じゆうカメラ(そら)', kan: '自由カメラ(上空)', icon: 'textures/ui/cctv/icons/pre_free',
    make: () => ({ type: 'camera', preset: 'minecraft:free', posMode: 'player_rel', pos: { x: 0, y: 8, z: -6 }, lookMode: 'facing_self', rot: { x: 25, y: 0 }, easeTime: 1.5, easeType: 'in_out_sine' }) },
  { cat: 'camera', hira: 'ぐるっとカメラ', kan: '周囲回転カメラ', icon: 'textures/ui/cctv/icons/pre_orbit',
    make: () => ({ type: 'camera', preset: 'minecraft:follow_orbit', posMode: 'default', lookMode: 'default', rot: { x: 20, y: 0 }, easeTime: 0.8, easeType: 'out_cubic' }) },
  { cat: 'camera', hira: 'ななめこていカメラ', kan: '斜め固定カメラ', icon: 'textures/ui/cctv/icons/pre_boom',
    make: () => ({ type: 'camera', preset: 'minecraft:fixed_boom', posMode: 'default', lookMode: 'default', rot: { x: 20, y: 0 }, easeTime: 0.8, easeType: 'out_cubic' }) },
  { cat: 'camera', hira: 'うしろからうつす', kan: '後ろから(三人称)', icon: 'textures/ui/cctv/icons/pre_third',
    make: () => ({ type: 'camera', preset: 'minecraft:third_person', posMode: 'default', lookMode: 'default', easeTime: 0.5, easeType: 'linear' }) },
  { cat: 'camera', hira: 'まえから(じどり)', kan: '前から(自撮り)', icon: 'textures/ui/cctv/icons/pre_front',
    make: () => ({ type: 'camera', preset: 'minecraft:third_person_front', posMode: 'default', lookMode: 'default', easeTime: 0.5, easeType: 'linear' }) },

  // いろ (indices 14..17)
  { cat: 'fade', hira: 'まっくろで つつむ', kan: '真っ黒で包む', icon: 'textures/ui/cctv/icons/fade_black',
    make: () => ({ type: 'fade', colorId: 'black', r: 0, g: 0, b: 0, fadeIn: 0.3, hold: 0.2, fadeOut: 0.3 }) },
  { cat: 'fade', hira: 'まっしろフラッシュ', kan: '白フラッシュ', icon: 'textures/ui/cctv/icons/fade_white',
    make: () => ({ type: 'fade', colorId: 'white', r: 255, g: 255, b: 255, fadeIn: 0.15, hold: 0.1, fadeOut: 0.25 }) },
  { cat: 'fade', hira: 'よるのあおで つつむ', kan: '夜の青で包む', icon: 'textures/ui/cctv/icons/fade_blue',
    make: () => ({ type: 'fade', colorId: 'blue', r: 20, g: 38, b: 78, fadeIn: 0.4, hold: 0.3, fadeOut: 0.4 }) },
  { cat: 'fade', openColorPicker: true, hira: 'すきないろでつつむ', kan: '好きな色を選ぶ', icon: 'textures/ui/cctv/icons/ico_fade',
    make: () => ({ type: 'fade', colorId: 'custom', r: 199, g: 10, b: 120, fadeIn: 0.4, hold: 0.3, fadeOut: 0.4 }) },

  // ズーム (indices 18..21)
  { cat: 'zoom', hira: 'ぐぐっとアップ(35ど)', kan: '望遠アップ(35度)', icon: 'textures/ui/cctv/icons/zoom_tele',
    make: () => ({ type: 'zoom', mode: 'set', fov: 35, easeTime: 1.2, easeType: 'in_out_sine' }) },
  { cat: 'zoom', hira: 'ちょいアップ(50ど)', kan: '少しアップ(50度)', icon: 'textures/ui/cctv/icons/zoom_tele',
    make: () => ({ type: 'zoom', mode: 'set', fov: 50, easeTime: 1.0, easeType: 'out_cubic' }) },
  { cat: 'zoom', hira: 'ひろびろ(110ど)', kan: '広角ワイド(110度)', icon: 'textures/ui/cctv/icons/zoom_wide',
    make: () => ({ type: 'zoom', mode: 'set', fov: 110, easeTime: 1.2, easeType: 'spring' }) },
  { cat: 'zoom', hira: 'ズームをもどす', kan: 'ズーム解除', icon: 'textures/ui/cctv/icons/zoom_reset',
    make: () => ({ type: 'zoom', mode: 'clear', fov: 70, easeTime: 0.6, easeType: 'linear' }) },

  // じかん (indices 22..25)
  { cat: 'wait', hira: '1びょう まつ', kan: '1秒 待機する', icon: 'textures/ui/cctv/icons/ico_wait',
    make: () => ({ type: 'wait', seconds: 1 }) },
  { cat: 'wait', hira: '3びょう まつ', kan: '3秒 待機する', icon: 'textures/ui/cctv/icons/ico_wait',
    make: () => ({ type: 'wait', seconds: 3 }) },
  { cat: 'wait', hira: '5びょう まつ', kan: '5秒 待機する', icon: 'textures/ui/cctv/icons/ico_wait',
    make: () => ({ type: 'wait', seconds: 5 }) },
  { cat: 'wait', hira: 'じゅんばんにうつす', kan: '順番巡回ループ', icon: 'textures/ui/cctv/icons/ico_loop',
    make: () => ({ type: 'patrol', seconds: 5, easeTime: 0, easeType: 'in_out_cubic', loops: 1 }) },

  // おいかけ (indices 26..30)
  { cat: 'target', hira: 'モブをおいかける', kan: 'モブを追尾する', icon: 'textures/ui/cctv/icons/ico_target',
    make: () => ({ type: 'target', mode: 'target', who: 'mob', offX: 0, offY: 1, offZ: 0 }) },
  { cat: 'target', hira: 'じぶんをおいかける', kan: '自分を追尾する', icon: 'textures/ui/cctv/icons/ico_target',
    make: () => ({ type: 'target', mode: 'target', who: 'self', offX: 0, offY: 1, offZ: 0 }) },
  { cat: 'target', hira: 'モブにくっつける', kan: 'モブにカメラ固定', icon: 'textures/ui/cctv/icons/ico_attach',
    make: () => ({ type: 'target', mode: 'attach', who: 'mob', offX: 0, offY: 1, offZ: 0 }) },
  { cat: 'target', hira: 'おいかけをやめる', kan: '追尾を解除', icon: 'textures/ui/cctv/icons/ico_reset',
    make: () => ({ type: 'target', mode: 'remove', who: 'mob', offX: 0, offY: 0, offZ: 0 }) },
  { cat: 'target', hira: 'くっつけをはずす', kan: 'カメラ固定解除', icon: 'textures/ui/cctv/icons/ico_reset',
    make: () => ({ type: 'target', mode: 'detach', who: 'mob', offX: 0, offY: 0, offZ: 0 }) },

  // ずれ (indices 31..33)
  { cat: 'offset', hira: 'みぎにずらす', kan: '右へ視界ズレ', icon: 'textures/ui/cctv/icons/ico_offset',
    make: () => ({ type: 'offset', preset: 'minecraft:follow_orbit', viewX: 3, viewY: 0, entX: 0, entY: 1, entZ: 0, easeTime: 0.6, easeType: 'out_quad' }) },
  { cat: 'offset', hira: 'ひだりにずらす', kan: '左へ視界ズレ', icon: 'textures/ui/cctv/icons/ico_offset',
    make: () => ({ type: 'offset', preset: 'minecraft:follow_orbit', viewX: -3, viewY: 0, entX: 0, entY: 1, entZ: 0, easeTime: 0.6, easeType: 'out_quad' }) },
  { cat: 'offset', hira: 'うえにずらす', kan: '上へ位置ズレ', icon: 'textures/ui/cctv/icons/ico_offset',
    make: () => ({ type: 'offset', preset: 'minecraft:follow_orbit', viewX: 0, viewY: 0, entX: 0, entY: 2.5, entZ: 0, easeTime: 0.6, easeType: 'out_quad' }) },

  // もどす (indices 34..35)
  { cat: 'reset', hira: 'もとのめにもどす', kan: '元の視点に戻す', icon: 'textures/ui/cctv/icons/ico_reset',
    make: () => ({ type: 'reset' }) },
  { cat: 'reset', hira: 'じぶんのめにする', kan: '一人称視点にする', icon: 'textures/ui/cctv/icons/pre_first',
    make: () => ({ type: 'camera', preset: 'minecraft:first_person', posMode: 'default', lookMode: 'default', easeTime: 0.4, easeType: 'linear' }) },
  { cat: 'hud', hira: 'ぜんぶの もじを だす', kan: '文字をすべて表示', icon: 'textures/ui/cctv/icons/ico_code',
    make: defaultHudBlock },
  { cat: 'hud', hira: 'ぜんぶの もじを かくす', kan: '文字をすべて非表示', icon: 'textures/ui/cctv/icons/ico_code',
    make: () => ({...defaultHudBlock(), visible:false}) },
  { cat: 'hud', hira: 'だす もじを えらぶ', kan: '表示を個別に設定', icon: 'textures/ui/cctv/icons/ico_code',
    make: () => ({type:'hud', ...DEFAULT_HUD, remaining:false}) },
  { cat: 'wait', hira: 'もどれるまでの じかん', kan: '手動で戻れるまでの時間', icon: 'textures/ui/cctv/icons/ico_exit',
    make: defaultExitDelayBlock },
  { cat:'reset', hira:'キーで もどれる', kan:'キーで戻れる', icon:'textures/ui/cctv/icons/ico_exit', make:() => returnKeyBlock(true) },
  { cat:'reset', hira:'キーで もどれない', kan:'キーで戻れない', icon:'textures/ui/cctv/icons/ico_exit', make:() => returnKeyBlock(false) },
];

export const tx = (kanji, hira, kan) => (kanji ? kan : hira);

export const PRESET_OPTIONS = [
  { id: 'cctv', hira: 'おいたぼうはんカメラ', kan: '置いた防犯カメラ', descHira: 'ワールドにおいたカメラのめせん', descKan: 'ワールドに置いたカメラの目線', icon: 'textures/ui/cctv/icons/pre_cctv', cmdPreset: 'minecraft:free' },
  { id: 'minecraft:free', hira: 'じゆうカメラ', kan: '自由カメラ', descHira: 'すきなばしょやそらからうつす', descKan: '好きな場所や上空から映す', icon: 'textures/ui/cctv/icons/pre_free', cmdPreset: 'minecraft:free' },
  { id: 'minecraft:first_person', hira: 'じぶんのめ（いちにんしょう）', kan: '自分の目（一人称）', descHira: 'いつものじぶんのめせんにもどす', descKan: 'いつもの自分の目線に戻す', icon: 'textures/ui/cctv/icons/pre_first', cmdPreset: 'minecraft:first_person' },
  { id: 'minecraft:third_person', hira: 'うしろから（さんにんしょう）', kan: '後ろから（三人称）', descHira: 'じぶんのせなかをうしろからうつす', descKan: '自分の背中を後ろから映す', icon: 'textures/ui/cctv/icons/pre_third', cmdPreset: 'minecraft:third_person' },
  { id: 'minecraft:third_person_front', hira: 'まえから（じどり）', kan: '前から（自撮り）', descHira: 'じぶんのかおをまえからうつす', descKan: '自分の顔を正面から映す', icon: 'textures/ui/cctv/icons/pre_front', cmdPreset: 'minecraft:third_person_front' },
  { id: 'minecraft:follow_orbit', hira: 'ぐるっとみまわすカメラ', kan: '周囲回転カメラ', descHira: 'まわりをぐるっとおいかける', descKan: '周囲を360度ぐるっと追尾する', icon: 'textures/ui/cctv/icons/pre_orbit', cmdPreset: 'minecraft:follow_orbit' },
  { id: 'minecraft:fixed_boom', hira: 'ななめこていカメラ', kan: '斜め固定カメラ', descHira: 'かたごし・ななめうえからこていでうつす', descKan: '肩越し・斜め上から固定で追う', icon: 'textures/ui/cctv/icons/pre_boom', cmdPreset: 'minecraft:fixed_boom' },
];

export function presetLabel(id, kanji = false) {
  const p = PRESET_OPTIONS.find(o => o.id === id) ?? PRESET_OPTIONS[0];
  return kanji ? p.kan : p.hira;
}

// 8つのわかりやすい動きカーブ図解＋全32種類のイージング（すべてやさしい日本語・英語なし！）
export const EASE_GROUPS = [
  { id: 'instant', ease: 'linear', instant: true, hira: 'パッと！（すぐきりかえ）', kan: '一瞬！（即時切替）', descHira: 'またずにいっしゅんできりかわる', descKan: '待たずに一瞬で切り替わる', icon: 'textures/ui/cctv/icons/ease_instant' },
  { id: 'linear', ease: 'linear', instant: false, hira: 'すーっと（おなじはやさ）', kan: '一定速度（すーっと）', descHira: 'さいしょからさいごまでおなじはやさ', descKan: '最初から最後まで同じ速さ', icon: 'textures/ui/cctv/icons/ease_linear' },
  { id: 'in_out_sine', ease: 'in_out_sine', instant: false, hira: 'ふわっと（なめらか）', kan: '滑らか（ふわっと）', descHira: 'ゆっくりでて→はやく→ゆっくりとまる', descKan: 'ゆっくり出て→速く→ゆっくり止まる', icon: 'textures/ui/cctv/icons/ease_inout' },
  { id: 'in_cubic', ease: 'in_cubic', instant: false, hira: 'じわっ→ぎゅいん！（かそく）', kan: 'だんだん加速', descHira: 'ゆっくりはじまってだんだんはやくなる', descKan: 'ゆっくり始まって徐々に速くなる', icon: 'textures/ui/cctv/icons/ease_in' },
  { id: 'out_cubic', ease: 'out_cubic', instant: false, hira: 'シュッ→ピタッ！（ブレーキ）', kan: 'ブレーキ減速', descHira: 'はやくでてさいごにピタッととまる', descKan: '速く出て最後にピタッと止まる', icon: 'textures/ui/cctv/icons/ease_out' },
  { id: 'out_bounce', ease: 'out_bounce', instant: false, hira: 'ぽよんぽよん！（バウンド）', kan: 'バウンド着地', descHira: 'ボールみたいにはずみながらとまる', descKan: 'ボールのように弾みながら止まる', icon: 'textures/ui/cctv/icons/ease_bounce' },
  { id: 'spring', ease: 'spring', instant: false, hira: 'びよーん！（バネ）', kan: 'バネ振動', descHira: 'バネみたいにゆれながらとまる', descKan: 'バネのように揺れながら止まる', icon: 'textures/ui/cctv/icons/ease_spring' },
  { id: 'out_back', ease: 'out_back', instant: false, hira: 'グイッと！（いきおいよく）', kan: '勢い戻し', descHira: 'すこしいきすぎてキュッともどる', descKan: '少し行きすぎてキュッと戻る', icon: 'textures/ui/cctv/icons/ease_back' },
];

export const ALL_EASE_TYPES = [
  { id: 'linear', hira: 'おなじはやさ（すーっと）', kan: '一定速度（直線）' },
  { id: 'spring', hira: 'びよーん（バネ）', kan: 'バネ振動' },
  { id: 'in_sine', hira: 'やさしいかそく', kan: 'やさしい加速（サイン）' },
  { id: 'out_sine', hira: 'やさしいブレーキ', kan: 'やさしい減速（サイン）' },
  { id: 'in_out_sine', hira: 'ふわっとなめらか', kan: '滑らか加減速（サイン）' },
  { id: 'in_quad', hira: 'すこしかそく', kan: '軽い加速（2乗）' },
  { id: 'out_quad', hira: 'すこしブレーキ', kan: '軽い減速（2乗）' },
  { id: 'in_out_quad', hira: 'しぜんなかげんそく', kan: '自然な加減速（2乗）' },
  { id: 'in_cubic', hira: 'しっかりかそく', kan: 'しっかり加速（3乗）' },
  { id: 'out_cubic', hira: 'シュッとブレーキ', kan: 'シュッと減速（3乗）' },
  { id: 'in_out_cubic', hira: 'えいがみたいなうごき', kan: '映画風の加減速（3乗）' },
  { id: 'in_quart', hira: 'つよいかそく', kan: '強い加速（4乗）' },
  { id: 'out_quart', hira: 'つよいブレーキ', kan: '強い減速（4乗）' },
  { id: 'in_out_quart', hira: 'メリハリうごき', kan: 'メリハリ加減速（4乗）' },
  { id: 'in_quint', hira: 'ぎゅいんかそく', kan: '急加速（5乗）' },
  { id: 'out_quint', hira: 'ピタッときゅうていし', kan: '急ブレーキ停止（5乗）' },
  { id: 'in_out_quint', hira: 'ちょうメリハリうごき', kan: '超メリハリ加減速（5乗）' },
  { id: 'in_expo', hira: 'ロケットはっしゃ', kan: 'ロケット急発進（指数）' },
  { id: 'out_expo', hira: 'いっしゅんでちかづく', kan: '一瞬で接近停止（指数）' },
  { id: 'in_out_expo', hira: 'ワープふうのうごき', kan: 'ワープ風加減速（指数）' },
  { id: 'in_circ', hira: 'まるくかそく', kan: '円弧加速' },
  { id: 'out_circ', hira: 'まるくブレーキ', kan: '円弧減速' },
  { id: 'in_out_circ', hira: 'まるくかげんそく', kan: '円弧加減速' },
  { id: 'in_bounce', hira: 'はずみながらしゅっぱつ', kan: 'バウンド出発' },
  { id: 'out_bounce', hira: 'ぽよんぽよんちゃくち', kan: 'バウンド着地' },
  { id: 'in_out_bounce', hira: 'りょうほうぽよん', kan: '両端バウンド' },
  { id: 'in_back', hira: 'じょそうをつけてしゅっぱつ', kan: '助走引き出発' },
  { id: 'out_back', hira: 'いきすぎてもどる', kan: '行きすぎ戻し着地' },
  { id: 'in_out_back', hira: 'ぜんごグイッと', kan: '前後引き戻し' },
  { id: 'in_elastic', hira: 'ゴムでビヨーンしゅっぱつ', kan: 'ゴム弾性出発' },
  { id: 'out_elastic', hira: 'ゴムでビヨーンちゃくち', kan: 'ゴム弾性着地' },
  { id: 'in_out_elastic', hira: 'りょうほうビヨーン', kan: '両端ゴム弾性' },
];

export const PROGRAM_FADE_PRESETS = [
  { id: 'black', hira: 'まっくろ', kan: '真っ黒', r: 0, g: 0, b: 0, icon: 'textures/ui/cctv/icons/fade_black' },
  { id: 'white', hira: 'まっしろ（フラッシュ）', kan: '真っ白（フラッシュ）', r: 255, g: 255, b: 255, icon: 'textures/ui/cctv/icons/fade_white' },
  { id: 'blue', hira: 'よるのあお', kan: '夜の青', r: 20, g: 38, b: 78, icon: 'textures/ui/cctv/icons/fade_blue' },
  { id: 'red', hira: 'ドキドキあか', kan: '赤フラッシュ', r: 175, g: 28, b: 40, icon: 'textures/ui/cctv/icons/fade_red' },
  { id: 'gold', hira: 'きらきらきん', kan: '金色', r: 225, g: 165, b: 25, icon: 'textures/ui/cctv/icons/fade_gold' },
  { id: 'green', hira: 'しぜんみどり', kan: '自然の緑', r: 30, g: 115, b: 55, icon: 'textures/ui/cctv/icons/fade_green' },
];

export const ZOOM_PRESETS = [
  { id: 'tele', mode: 'set', fov: 30, hira: 'ぐぐっとアップ（30ど）', kan: '望遠アップ（30度）', descHira: 'とおくのものがおおきくみえる', descKan: '遠くのものが大きく見える', icon: 'textures/ui/cctv/icons/zoom_tele' },
  { id: 'close', mode: 'set', fov: 50, hira: 'ちょいアップ（50ど）', kan: '少しアップ（50度）', descHira: 'すこしちかづいてみやすくする', descKan: '少し近づいて見やすくする', icon: 'textures/ui/cctv/icons/zoom_tele' },
  { id: 'normal', mode: 'set', fov: 70, hira: 'ふつうのひろさ（70ど）', kan: '標準の広さ（70度）', descHira: 'いつものしぜんなひろさ', descKan: 'いつもの自然な広さ', icon: 'textures/ui/cctv/icons/zoom_mid' },
  { id: 'wide', mode: 'set', fov: 95, hira: 'ひろびろ（95ど）', kan: '広角（95度）', descHira: 'へやぜんたいがひろくみわたせる', descKan: '部屋全体が広く見渡せる', icon: 'textures/ui/cctv/icons/zoom_wide' },
  { id: 'ultra', mode: 'set', fov: 115, hira: 'ちょうワイド（115ど）', kan: '超広角（115度）', descHira: 'はくりょくまんてんのひろいレンズ', descKan: '迫力満点の広いレンズ', icon: 'textures/ui/cctv/icons/zoom_wide' },
  { id: 'clear', mode: 'clear', fov: 70, hira: 'ズームをもどす', kan: 'ズームを解除', descHira: 'もとのひろさにもどす', descKan: '元の視野の広さに戻す', icon: 'textures/ui/cctv/icons/zoom_reset' },
];

export const CELL_BLACK_TRANSITION = Object.freeze({ fadeIn: 0.6, hold: 0.35, fadeOut: 0.65 });

export const DEFAULT_EXIT = Object.freeze({
  cancelSneak: true,
  cancelJump: false,
  cancelBoth: false,
  cancelPowerOff: false,
  autoEndAtFinish: true,
  maxSeconds: 30,
  exitFade: false,
});

export function normalizeExit(exit) {
  return { ...DEFAULT_EXIT, ...(exit ?? {}) };
}

export function defaultProgramFromReceiver(rx, selectedTargetCount) {
  const single = selectedTargetCount === undefined ? !rx?.targets : selectedTargetCount <= 1;
  const onPowerOff = receiverReturnsOnPowerOff(rx);
  if (single && !onPowerOff) {
    const seconds = Number(rx?.seconds ?? DEFAULT_WATCH_SECONDS);
    const duration = Number.isFinite(seconds) ? Math.max(0.05, Math.min(180, seconds)) : DEFAULT_WATCH_SECONDS;
    const id = Number(rx?.cameraId);
    const camera = placedCamera(0);
    if (Number.isSafeInteger(id) && id > 0) camera.cameraId = id;
    /** @type {import('./program-types.js').DefaultProgramStep[]} */
    const blocks = [returnKeyBlock()];
    const fadeAtSwitch = rx?.transition === 1;
    if (fadeAtSwitch) {
      const color = receiverFadeColor(rx?.color);
      blocks.push(sceneFade(color.programId, receiverFadeRgb(color),
        rx?.fadeIn ?? CELL_BLACK_TRANSITION.fadeIn, rx?.hold ?? CELL_BLACK_TRANSITION.hold, rx?.fadeOut ?? CELL_BLACK_TRANSITION.fadeOut));
    } else if (rx?.transition === 2) {
      camera.easeTime = rx.ease ?? 0.8;
    }
    blocks.push(camera, { type: 'wait', seconds: duration }, { type: 'reset' });
    return withProgramDefaults({ enabled: false, blocks, detached: [], exit: {
      ...DEFAULT_EXIT, cancelJump: true, maxSeconds: Math.max(30, Math.ceil(duration + (camera.easeTime ?? 0) + 15)),
      exitFade: fadeAtSwitch
    } });
  }

  const sec = Math.max(1, Math.round(Number(rx?.interval ?? 5)));
  /** @type {import('./program-types.js').DefaultProgramStep[]} */
  const blocks = [returnKeyBlock()];
  if (rx?.transition === 1) {
    blocks.push({ type: 'fade', colorId: 'black', r: 0, g: 0, b: 0, fadeIn: 0.25, hold: 0.15, fadeOut: 0.25 });
  }
  blocks.push({
    type: 'patrol',
    seconds: sec,
    easeTime: rx?.transition === 2 ? Number(rx?.ease ?? 0.8) : 0,
    easeType: 'in_out_cubic',
    loops: onPowerOff ? 0 : 1,
  });
  blocks.push({ type: 'reset' });
  return withProgramDefaults({
    enabled: false,
    blocks,
    exit: {
      ...DEFAULT_EXIT,
      cancelSneak: true,
      cancelPowerOff: onPowerOff,
      autoEndAtFinish: true,
      maxSeconds: onPowerOff ? 120 : 60,
      exitFade: rx?.transition === 1,
    },
  });
}

export function getReceiverProgram(rx, selectedTargetCount) {
  if (rx?.program && Array.isArray(rx.program.blocks)) {
    return withProgramDefaults({
      ...rx.program,
      enabled: Boolean(rx.program.enabled),
      detached: Array.isArray(rx.program.detached) ? rx.program.detached.map(b => ({...b})) : [],
      blocks: rx.program.blocks.map(b => ({ ...b })),
      exit: normalizeExit(rx.program.exit),
    });
  }
  return defaultProgramFromReceiver(rx, selectedTargetCount);
}

// Each scene stays at one installed camera. Fade hold/out can overlap the next
// block, so waits explicitly allow the color to clear before a new fade.
/** @returns {import('./program-types.js').PlacedCameraStep} */
function placedCamera(easeTime) {
  return { type: 'camera', preset: 'cctv', cameraId: 'checked', posMode: 'camera',
    lookMode: 'camera', easeTime, easeType: 'in_out_sine' };
}
function lensAngle(fov, easeTime) {
  return { type: 'zoom', mode: 'set', fov, easeTime, easeType: 'in_out_sine' };
}
/** @returns {import('./program-types.js').FadeStep} */
function sceneFade(colorId, rgb, fadeIn, hold, fadeOut) {
  const [r, g, b] = rgb;
  return { type: 'fade', colorId, r, g, b, fadeIn, hold, fadeOut };
}
const pauseScene = seconds => ({ type: 'wait', seconds });
const clearLens = easeTime => ({ type: 'zoom', mode: 'clear', fov: 70, easeTime, easeType: 'in_out_sine' });
function prisonScene(details, middle) {
  const { fadeIn, hold, fadeOut } = CELL_BLACK_TRANSITION;
  const blocks = [sceneFade('black', [0, 0, 0], fadeIn, hold, fadeOut),
    placedCamera(0), ...middle, {type: 'reset'}];
  const runningTime = blocks.reduce((sum, b) => sum + (b.seconds ?? b.easeTime ?? b.fadeIn ?? 0), 0);
  return { ...details, blocks, seconds: Math.round((runningTime + fadeIn + hold + fadeOut) * 10) / 10,
    exit: { ...DEFAULT_EXIT, cancelJump: true, exitFade: true } };
}

export const CAMERA_SWITCH_PRESETS = [
  {
    id:'camera_plain_5s', hira:'えんしゅつなし', kan:'演出なし',
    rowHira:'5びょう うつして もどる', rowKan:'5秒映して戻る',
    descHira:'すぐに カメラに きりかえて、5びょう うつすよ。', descKan:'すぐにカメラへ切り替え、5秒後に元の視点へ戻ります。',
    stepsHira:['カメラへ', '5びょう', 'もどる'], stepsKan:['カメラへ', '5秒', '戻る'],
    icon:'textures/ui/cctv/icons/ico_camera', seconds:DEFAULT_WATCH_SECONDS,
    blocks:[placedCamera(0), pauseScene(DEFAULT_WATCH_SECONDS), {type:'reset'}],
    exit:{...DEFAULT_EXIT,cancelJump:true},
  },
  prisonScene({
    id:'camera_black_5s', hira:'くろフェード', kan:'黒フェード',
    rowHira:'くろくして きりかえる', rowKan:'暗転して切り替える',
    descHira:'はじめと おわりを くらくして、カメラを 5びょう みるよ。', descKan:'映すときも戻るときも暗転します。カメラは5秒間表示します。',
    stepsHira:['くらくする', '5びょう', 'くらくしてもどる'], stepsKan:['暗転', '5秒', '暗転して戻る'],
    icon:'textures/ui/cctv/icons/fade_black',
  }, [pauseScene(DEFAULT_WATCH_SECONDS)]),
];

export const PRISON_TEMPLATES = [
  prisonScene({
    id: 'cell_monitor', hira: 'モニターきりかえ', kan: 'モニター切替',
    rowHira: 'くろくして へやへ', rowKan: '暗転して独房へ',
    descHira: 'がめんを くらくして、へやのカメラに きりかえるよ。もういちど くらくして もどるよ。',
    descKan: '看守室から暗転して独房の映像に切り替えます。6秒映し、再び暗転して元の視点に戻ります。',
    stepsHira: ['くらくする', 'へやをうつす', 'くらくしてもどる'], stepsKan: ['暗転', '独房を映す', '暗転して戻る'],
    icon: 'textures/ui/cctv/icons/ico_camera'
  }, [pauseScene(6)]),
  prisonScene({
    id: 'prison_gate', hira: 'へやを ひろく', kan: '独房の全景',
    rowHira: 'へやの すみまで', rowKan: '部屋のすみまで映す',
    descHira: 'カメラを うごかさずに、うつる はんいを すこし ひろげるよ。',
    descKan: '独房のカメラは固定したまま、レンズを少し広げます。壁ぎわまで見渡したいときに使えます。',
    stepsHira: ['へやへ', 'ひろくうつす', 'もどる'], stepsKan: ['独房へ', '少し広角に', '戻る'],
    icon: 'textures/ui/cctv/icons/zoom_wide'
  }, [pauseScene(1.1), lensAngle(85, 1), pauseScene(4)]),
  prisonScene({
    id: 'prison_alarm', hira: 'けいほうランプ', kan: '警報ランプ',
    rowHira: 'あかく ひかる', rowKan: '画面が一度赤く光る',
    descHira: 'へやを うつしたまま、がめんが いちど あかく ひかるよ。けいほうの あいずに。',
    descKan: '独房を映したまま、赤い光が一度だけ広がって消えます。警報の合図に使えます。',
    stepsHira: ['へやへ', 'あかいあいず', 'もどる'], stepsKan: ['独房へ', '赤い合図', '戻る'],
    icon: 'textures/ui/cctv/icons/fade_red'
  }, [pauseScene(1.35), sceneFade('red', [175, 28, 40], 0.45, 0.25, 0.75), pauseScene(2.75)]),
  prisonScene({
    id: 'prison_roll_call', hira: 'へやに よる', kan: '室内に寄る',
    rowHira: 'まんなかに ズーム', rowKan: '部屋の中央を拡大',
    descHira: 'へやの まんなかを すこし おおきく うつして、ゆっくり ひくよ。',
    descKan: '独房の中央に少し寄り、ゆっくり元の画角に戻します。',
    stepsHira: ['へやへ', 'すこしよる', 'ひく'], stepsKan: ['独房へ', '少し寄る', '引く'],
    icon: 'textures/ui/cctv/icons/zoom_tele'
  }, [pauseScene(1.1), lensAngle(52, 0.9), pauseScene(2.1), clearLens(0.85), pauseScene(0.6)]),
  prisonScene({
    id: 'prison_lights_out', hira: 'しょうとうまえ', kan: '消灯前の独房',
    rowHira: 'よるの あおへ', rowKan: '夜の青に染まる',
    descHira: 'へやを しばらく うつして、がめんを よるの あおに そめるよ。',
    descKan: '独房を静かに映してから、映像が夜の青に染まります。消灯前の放送に合わせられます。',
    stepsHira: ['へやへ', 'よるのあお', 'もどる'], stepsKan: ['独房へ', '夜の青', '戻る'],
    icon: 'textures/ui/cctv/icons/fade_blue'
  }, [pauseScene(2.6), sceneFade('blue', [20, 38, 78], 0.9, 0.25, 0.9), pauseScene(1.65)]),
  prisonScene({
    id: 'prison_dawn', hira: 'あさの てんけん', kan: '朝の点検',
    rowHira: 'あさの ひかり', rowKan: '朝の光で室内を映す',
    descHira: 'へやの がめんに、あさひのような きんいろが うっすらと のこるよ。ゆっくり もとの いろに もどるよ。',
    descKan: '室内の映像に朝日を思わせる金色が重なり、ゆっくり元の色に戻ります。',
    stepsHira: ['へやへ', 'あさのいろ', 'もどる'], stepsKan: ['独房へ', '朝の金色', '戻る'],
    icon: 'textures/ui/cctv/icons/fade_gold'
  }, [pauseScene(1.45), sceneFade('gold', [225, 165, 25], 0.65, 0.1, 1.5), pauseScene(2.8)]),
];

export function templatePickerLabel(template, kanji) {
  return tx(kanji, template.hira, template.kan) + '\n' + tx(kanji, template.rowHira, template.rowKan);
}

export function applyProgramTemplate(currentProgram, template) {
  const blocks = JSON.parse(JSON.stringify(template.blocks));
  const openingBlock = currentProgram?.blocks?.[0];
  if (blocks.length < MAX_PROGRAM_BLOCKS && !blocks.some(block => block.type === 'hud')) {
    blocks.unshift(openingBlock?.type === 'hud' ? {...openingBlock} : defaultHudBlock());
  }
  const detached = JSON.parse(JSON.stringify(currentProgram?.detached ?? []));
  if (blocks.length < MAX_PROGRAM_BLOCKS && !blocks.some(block => block.type === 'exitDelay')) {
    const seconds = currentProgram?.exitDelayInitialized ? openingExitDelay(currentProgram) : DEFAULT_EXIT_DELAY;
    if (seconds || currentProgram?.blocks?.some(b => b.type === 'exitDelay') || !currentProgram?.exitDelayInitialized) {
      blocks.splice(blocks[0]?.type === 'hud' ? 1 : 0, 0, {type:'exitDelay', seconds});
    }
  }
  const keys = openingReturnKeys(currentProgram);
  if (keys && blocks.length < MAX_PROGRAM_BLOCKS && !blocks.some(block => block.type === 'returnKeys')) {
    const index = blocks.findIndex(block => block.type !== 'hud' && block.type !== 'exitDelay');
    blocks.splice(index < 0 ? blocks.length : index, 0, {...keys});
  }
  return { ...currentProgram, enabled: true, blocks, hudInitialized:true, exitDelayInitialized:true,
    detached, exit: normalizeExit(template.exit) };
}

// 5つの楽しいおてほんプログラム
export const PROGRAM_TEMPLATES = [
  {
    id: 'simple_cctv',
    hira: 'カメラじゅんかい', kan: 'カメラ巡回',
    rowHira: 'カメラをひとつずつ', rowKan: '順にカメラを映す',
    descHira: 'くらくする → えらんだカメラをじゅんばんにうつす → もどす',
    descKan: '画面を暗転 → 選択カメラを順番に映す → 元の視点へ戻す',
    icon: 'textures/ui/cctv/icons/ico_loop',
    blocks: [
      { type: 'fade', colorId: 'black', r: 0, g: 0, b: 0, fadeIn: 0.3, hold: 0.2, fadeOut: 0.3 },
      { type: 'patrol', seconds: 5, easeTime: 0, easeType: 'linear', loops: 1 },
      { type: 'reset' },
    ],
    exit: { cancelSneak: true, cancelJump: false, cancelBoth: false, cancelPowerOff: false, autoEndAtFinish: true, maxSeconds: 60, exitFade: true },
  },
  {
    id: 'cinema_zoom',
    hira: 'えいがのズーム', kan: '映画のズーム',
    rowHira: 'ゆっくり よる', rowKan: 'ゆっくり寄る',
    descHira: 'ふわっとカメラいどう → ぐぐっとアップ → 3びょうまつ → もどす',
    descKan: '滑らかにカメラ移動 → 35度望遠ズーム → 3秒待機 → 戻す',
    icon: 'textures/ui/cctv/icons/ico_zoom',
    blocks: [
      { type: 'camera', preset: 'cctv', cameraId: 'checked', posMode: 'camera', lookMode: 'camera', easeTime: 1.5, easeType: 'in_out_cubic' },
      { type: 'zoom', mode: 'set', fov: 35, easeTime: 1.2, easeType: 'in_out_sine' },
      { type: 'wait', seconds: 3 },
      { type: 'zoom', mode: 'clear', fov: 70, easeTime: 0.8, easeType: 'out_quad' },
      { type: 'wait', seconds: 1 },
      { type: 'reset' },
    ],
    exit: { cancelSneak: true, cancelJump: true, cancelBoth: false, cancelPowerOff: false, autoEndAtFinish: true, maxSeconds: 30, exitFade: false },
  },
  {
    id: 'orbit_mob',
    hira: 'モブをおう', kan: 'モブを追う',
    rowHira: 'ちかくのモブへ', rowKan: '近くのモブを見る',
    descHira: 'ぐるっとみまわすカメラでいちばんちかいモブをじどうおいかけ！',
    descKan: '周囲回転カメラで一番近いモブを自動追尾する',
    icon: 'textures/ui/cctv/icons/ico_target',
    blocks: [
      { type: 'camera', preset: 'minecraft:follow_orbit', cameraId: 'checked', posMode: 'default', lookMode: 'default', easeTime: 0.8, easeType: 'out_cubic' },
      { type: 'target', mode: 'target', who: 'mob', offX: 0, offY: 1, offZ: 0 },
      { type: 'wait', seconds: 6 },
      { type: 'target', mode: 'remove', who: 'mob', offX: 0, offY: 0, offZ: 0 },
      { type: 'reset' },
    ],
    exit: { cancelSneak: true, cancelJump: true, cancelBoth: false, cancelPowerOff: false, autoEndAtFinish: true, maxSeconds: 30, exitFade: false },
  },
  {
    id: 'bouncy_fun',
    hira: 'はずむカメラ', kan: 'はずむカメラ',
    rowHira: 'はねて ひろがる', rowKan: '弾んで広く映す',
    descHira: 'バウンドうごきでいどう → バネでワイドレンズ！',
    descKan: 'バウンド着地でカメラ移動 → バネ振動で広角ズーム',
    icon: 'textures/ui/cctv/icons/ease_bounce',
    blocks: [
      { type: 'camera', preset: 'cctv', cameraId: 'checked', posMode: 'camera', lookMode: 'camera', easeTime: 1.4, easeType: 'out_bounce' },
      { type: 'zoom', mode: 'set', fov: 110, easeTime: 1.0, easeType: 'spring' },
      { type: 'wait', seconds: 2.5 },
      { type: 'fade', colorId: 'white', r: 255, g: 255, b: 255, fadeIn: 0.2, hold: 0.1, fadeOut: 0.3 },
      { type: 'zoom', mode: 'clear', fov: 70, easeTime: 0.5, easeType: 'linear' },
      { type: 'reset' },
    ],
    exit: { cancelSneak: true, cancelJump: true, cancelBoth: false, cancelPowerOff: false, autoEndAtFinish: true, maxSeconds: 20, exitFade: false },
  },
  {
    id: 'drone_sky',
    hira: 'そらから さつえい', kan: '空から撮影',
    rowHira: 'うえから みおろす', rowKan: '上から見下ろす',
    descHira: 'じぶんの8マスうえへふわっとあがってみおろしさつえい！',
    descKan: '自分の8ブロック上空へ滑らかに上昇して見下ろし撮影',
    icon: 'textures/ui/cctv/icons/pre_free',
    blocks: [
      { type: 'camera', preset: 'minecraft:free', cameraId: 'checked', posMode: 'player_rel', pos: { x: 0, y: 8, z: -6 }, lookMode: 'facing_self', easeTime: 2.0, easeType: 'in_out_sine' },
      { type: 'wait', seconds: 2 },
      { type: 'zoom', mode: 'set', fov: 45, easeTime: 1.5, easeType: 'out_cubic' },
      { type: 'wait', seconds: 2.5 },
      { type: 'zoom', mode: 'clear', fov: 70, easeTime: 0.6, easeType: 'linear' },
      { type: 'reset' },
    ],
    exit: { cancelSneak: true, cancelJump: true, cancelBoth: false, cancelPowerOff: false, autoEndAtFinish: true, maxSeconds: 30, exitFade: false },
  },
  ...CAMERA_SWITCH_PRESETS,
  ...PRISON_TEMPLATES,
];

export function shortEaseLabel(easeType, easeTime, kanji = false) {
  if (!easeTime || easeTime <= 0) return tx(kanji, 'パッと', '一瞬');
  if (easeType === 'linear') return tx(kanji, 'すーっと', '一定');
  if (easeType?.includes('bounce')) return tx(kanji, 'ぽよん', 'バウンド');
  if (easeType?.includes('elastic') || easeType === 'spring') return tx(kanji, 'びよーん', 'バネ');
  if (easeType?.includes('back')) return tx(kanji, 'グイッと', '勢い');
  if (easeType?.startsWith('in_out')) return tx(kanji, 'ふわっと', '滑らか');
  if (easeType?.startsWith('in_')) return tx(kanji, 'ぎゅいん', '加速');
  if (easeType?.startsWith('out_')) return tx(kanji, 'ピタッ', '減速');
  return tx(kanji, 'すーっと', '一定');
}

export function blockCategoryTag(type) {
  switch (type) {
    case 'camera': return '§r§1§0§r';
    case 'fade':   return '§r§1§1§r';
    case 'zoom':   return '§r§1§2§r';
    case 'wait':
    case 'exitDelay':
    case 'patrol': return '§r§1§3§r';
    case 'target': return '§r§1§4§r';
    case 'offset': return '§r§1§5§r';
    case 'returnKeys':
    case 'reset':  return '§r§1§6§r';
    case 'hud':    return '§r§1§7§r';
    default:       return '§r§1§0§r';
  }
}

export function blockIcon(block) {
  switch (block.type) {
    case 'camera': {
      const p = PRESET_OPTIONS.find(o => o.id === block.preset);
      return p?.icon ?? 'textures/ui/cctv/icons/ico_camera';
    }
    case 'fade': {
      const c = PROGRAM_FADE_PRESETS.find(o => o.id === block.colorId);
      if (c) return c.icon;
      return previewSwatchTexture(block.r ?? 0, block.g ?? 0, block.b ?? 0);
    }
    case 'zoom': {
      if (block.mode === 'clear') return 'textures/ui/cctv/icons/zoom_reset';
      if ((block.fov ?? 70) <= 55) return 'textures/ui/cctv/icons/zoom_tele';
      if ((block.fov ?? 70) >= 85) return 'textures/ui/cctv/icons/zoom_wide';
      return 'textures/ui/cctv/icons/zoom_mid';
    }
    case 'wait':   return 'textures/ui/cctv/icons/ico_wait';
    case 'returnKeys':
    case 'exitDelay': return 'textures/ui/cctv/icons/ico_exit';
    case 'patrol': return 'textures/ui/cctv/icons/ico_loop';
    case 'target': return (block.mode === 'attach' || block.mode === 'detach') ? 'textures/ui/cctv/icons/ico_attach' : 'textures/ui/cctv/icons/ico_target';
    case 'offset': return 'textures/ui/cctv/icons/ico_offset';
    case 'reset':  return 'textures/ui/cctv/icons/ico_reset';
    case 'hud':    return 'textures/ui/cctv/icons/ico_code';
    default:       return 'textures/ui/cctv/icons/ico_camera';
  }
}

function fmtSec(v, kanji) {
  const s = String(Math.round(Number(v ?? 0) * 100) / 100);
  return `${s}${tx(kanji, 'びょう', '秒')}`;
}

// 本家 MakeCode / Scratch のように「ブロック名」＋「白い入力ピル1」＋「白い入力ピル2」へ分解！
export function formatBlockPills(block, index, kanji = false) {
  const n = `${index + 1}. `;
  const secUnit = tx(kanji, 'びょう', '秒');
  switch (block.type) {
    case 'camera': {
      const targetStr = block.preset === 'cctv'
        ? (block.cameraId && block.cameraId !== 'checked'
          ? `カメラ${String(block.cameraId).padStart(2, '0')}`
          : tx(kanji, 'えらんだカメラ', '選択カメラ'))
        : presetLabel(block.preset, kanji);
      const move = block.easeTime > 0
        ? `${shortEaseLabel(block.easeType, block.easeTime, kanji)} ${fmtSec(block.easeTime, kanji)}`
        : tx(kanji, 'パッと 0びょう', '一瞬 0秒');
      return { verb: `${n}${tx(kanji, 'うつす', '映す')}`, pill1: targetStr, pill2: move };
    }
    case 'fade': {
      const colObj = PROGRAM_FADE_PRESETS.find(c => c.id === block.colorId);
      const quickObj = QUICK_RGB_SWATCHES.find(q => q.r === block.r && q.g === block.g && q.b === block.b);
      const col = colObj
        ? tx(kanji, colObj.hira, colObj.kan)
        : (quickObj
          ? tx(kanji, quickObj.hira, quickObj.kan)
          : `${block.r ?? 0},${block.g ?? 0},${block.b ?? 0}`);
      return {
        verb: `${n}${tx(kanji, 'いろでつつむ', '色で包む')}`,
        pill1: col,
        pill2: `${block.fadeIn}→${block.hold}→${block.fadeOut}${secUnit}`,
      };
    }
    case 'zoom': {
      if (block.mode === 'clear') {
        return {
          verb: `${n}ズーム`,
          pill1: tx(kanji, 'もどす', '解除'),
          pill2: fmtSec(block.easeTime ?? 0, kanji),
        };
      }
      const f = Math.round(Number(block.fov ?? 70) * 10) / 10;
      const deg = tx(kanji, 'ど', '度');
      const tag = f <= 45 ? tx(kanji, 'アップ', '望遠') : f >= 90 ? tx(kanji, 'ワイド', '広角') : tx(kanji, 'ふつう', '標準');
      return {
        verb: `${n}ズーム`,
        pill1: `${f}${deg} ${tag}`,
        pill2: fmtSec(block.easeTime ?? 0, kanji),
      };
    }
    case 'wait':
      return { verb: `${n}${tx(kanji, 'まつ', '待機')}`, pill1: fmtSec(block.seconds ?? 2, kanji), pill2: '' };
    case 'returnKeys': {
      const verb = n + tx(kanji, 'もどる キー', '戻るキー');
      return {verb, pill1:'ジャンプ ' + (block.jump ? 'オン' : 'オフ'),
        pill2:tx(kanji, 'しゃがみ ', 'スニーク ') + (block.sneak ? 'オン' : 'オフ')};
    }
    case 'exitDelay':
      return { verb: n + tx(kanji, 'もどれるまで', '手動で戻れるまで'), pill1: fmtSec(exitDelaySeconds(block.seconds), kanji), pill2: '' };
    case 'patrol': {
      const lp = (block.loops ?? 1) === 0 ? tx(kanji, 'ずっと', '無限ループ') : `${block.loops ?? 1}${tx(kanji, 'しゅう', '周')}`;
      return {
        verb: `${n}${tx(kanji, 'じゅんばん', '順番巡回')}`,
        pill1: `${block.seconds ?? 5}${secUnit}${tx(kanji, 'ごと', '間隔')}`,
        pill2: lp,
      };
    }
    case 'target': {
      const whoMap = {
        self: tx(kanji, 'じぶん', '自分'),
        mob: tx(kanji, 'ちかいモブ', '近いモブ'),
        animal: tx(kanji, 'ちかいどうぶつ', '近い動物'),
        player: tx(kanji, 'ちかいひと', '近い人'),
      };
      const who = whoMap[block.who] ?? 'モブ';
      if (block.mode === 'remove') return { verb: `${n}${tx(kanji, 'おいかけをやめる', '追尾を解除')}`, pill1: '', pill2: '' };
      if (block.mode === 'detach') return { verb: `${n}${tx(kanji, 'くっつけをはずす', '固定を解除')}`, pill1: '', pill2: '' };
      if (block.mode === 'attach') return { verb: `${n}${tx(kanji, 'くっつける', 'カメラ固定')}`, pill1: who, pill2: '' };
      return { verb: `${n}${tx(kanji, 'おいかける', '追尾')}`, pill1: who, pill2: '' };
    }
    case 'offset':
      return {
        verb: `${n}${tx(kanji, 'ずれ', 'ズレ調整')}`,
        pill1: `${tx(kanji, 'がめん', '画面')} ${block.viewX ?? 0},${block.viewY ?? 0}`,
        pill2: fmtSec(block.easeTime ?? 0.6, kanji),
      };
    case 'reset':
      return { verb: `${n}${tx(kanji, 'もとのめにもどす', '元の視点に戻す')}`, pill1: '', pill2: '' };
    case 'hud': {
      const {visible,progress,remaining,guide,message} = normalizeHud(block);
      const all = progress && remaining && guide;
      const any = progress || remaining || guide || message;
      const label = !visible ? tx(kanji, 'かくす', '非表示')
        : all ? tx(kanji, 'ぜんぶ だす', 'すべて表示')
        : any ? tx(kanji, 'いちぶ だす', '一部表示') : tx(kanji, 'だす もじ なし', '表示項目なし');
      return {verb:`${n}${tx(kanji, 'がめんの もじ', '画面の文字')}`, pill1:label,
        pill2:tx(kanji, 'せってい', '詳細設定')};
    }
    default:
      return { verb: `${n}ブロック`, pill1: '', pill2: '' };
  }
}

export function formatBlockSummary(block, index, kanji = false) {
  const { verb, pill1, pill2 } = formatBlockPills(block, index, kanji);
  const p1 = pill1 ? ` [${pill1}]` : '';
  const p2 = pill2 ? ` [${pill2}]` : '';
  return `${verb}${p1}${p2}`;
}

export function formatExitSummary(exit, kanji = false) {
  const e = normalizeExit(exit);
  const parts = [];
  if (e.cancelSneak) parts.push(tx(kanji, 'しゃがみ', 'しゃがみ'));
  if (e.cancelJump) parts.push('ジャンプ');
  if (e.cancelBoth) parts.push(tx(kanji, 'どうじおし', '同時押し'));
  if (e.cancelPowerOff) parts.push(tx(kanji, 'しんごうオフ', '信号オフ'));
  if (e.maxSeconds > 0) parts.push(`${tx(kanji, 'さいだい', '最大')}${e.maxSeconds}${tx(kanji, 'びょう', '秒')}`);
  if (e.autoEndAtFinish) parts.push(tx(kanji, 'さいごまで', '最後まで'));
  const head = tx(kanji, 'おわりかた：', '終了ルール：');
  if (!parts.length) return head + tx(kanji, 'あんぜん60びょう', '安全60秒');
  return head + parts.slice(0, 3).join(' / ') + (parts.length > 3 ? '…' : '');
}

export function formatExitHintForPlayer(exit, isKeyboard, kanji = false) {
  const e = normalizeExit(exit);
  const keys = [];
  if (e.cancelJump) keys.push(isKeyboard ? 'ジャンプ（スペース）' : 'ジャンプ');
  if (e.cancelSneak) keys.push(isKeyboard ? 'シフト' : 'しゃがみ');
  if (e.cancelBoth && !e.cancelSneak && !e.cancelJump) keys.push(isKeyboard ? 'シフト＋スペース' : 'しゃがみ＋ジャンプ');
  if (e.cancelPowerOff) keys.push(tx(kanji, 'しんごうオフ', '信号オフ'));
  if (keys.length) return keys.join('か') + tx(kanji, 'で もどる', 'で戻る');
  if (e.autoEndAtFinish) return tx(kanji, 'さいごの ブロックで もどる', '最後のブロックで戻る');
  if (e.maxSeconds > 0) return `${tx(kanji, 'さいちょう', '最長')}${e.maxSeconds}${tx(kanji, 'びょうで もどる', '秒で戻る')}`;
  return '視点を戻すリモコンで戻る';
}

// =========================================================================
// 全 /camera コマンド実行エンジン
// =========================================================================
function fmtNum(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '0';
  return String(Math.round(n * 100) / 100);
}

function runCamCmd(player, args) {
  try {
    return player.runCommand(`camera @s ${args}`).successCount > 0;
  } catch (e) {
    console.warn(`[CCTV program cmd] camera @s ${args} -> ${String(e)}`);
    return false;
  }
}

// プログラムが追いかけるプレイヤーや動物を探す半径（ブロック）。
const PROGRAM_TARGET_RADIUS = 48;

function targetSelectorFor(who) {
  switch (who) {
    case 'self': return '@s';
    case 'player': return `@p[rm=0.1,r=${PROGRAM_TARGET_RADIUS}]`;
    case 'animal': return `@e[family=animal,c=1,r=${PROGRAM_TARGET_RADIUS}]`;
    case 'mob':
    default: return `@e[type=!player,type=!item,type=!cctv:camera_head,c=1,r=${PROGRAM_TARGET_RADIUS}]`;
  }
}

function checkedCameraCommand(player, verb) {
  const result = player.runCommand('camera @s ' + verb);
  if (!(result.successCount > 0)) throw Error('Camera command failed: ' + verb);
}

export function cleanupCameraStep(player, step) {
  if (!player?.isValid) throw Error('Player unavailable');
  if (step === 'camera' || step === 'fov') {
    try {
      if (step === 'camera') player.camera.clear();
      else player.camera.setFov();
    } catch {
      checkedCameraCommand(player, step === 'camera' ? 'clear' : 'fov_clear');
    }
    return;
  }

  const attach = step === 'attach' || step === 'legacyAttach';
  try {
    checkedCameraCommand(player, attach ? 'detach_from_entity' : 'remove_target');
  } catch (failure) {
    // /camera clear also removes focus targets. Old versions only recorded
    // "monitor", so the optional attachment command might never have existed.
    if (!attach) { cleanupCameraStep(player, 'camera'); return; }
    try {
      player.camera.attachToEntity();
    } catch {
      if (step === 'legacyAttach') {
        // Old records cannot tell whether attachment was ever supported. The
        // standard clear resets the camera even if the optional verb is absent.
        cleanupCameraStep(player, 'camera');
        return;
      }
      throw failure;
    }
  }
}

export function cleanupPlayerCameraAll(player) {
  let complete = true;
  for (const step of ['legacyAttach', 'legacyTarget', 'fov', 'camera']) {
    try { cleanupCameraStep(player, step); } catch { complete = false; }
  }
  return complete;
}

export function executeBlockAction(player, block, ctx) {
  const run = (args) => ctx.runCommand ? ctx.runCommand(player, args, runCamCmd) : runCamCmd(player, args);
  switch (block.type) {
    case 'camera': {
      const presetOpt = PRESET_OPTIONS.find(p => p.id === block.preset) ?? PRESET_OPTIONS[0];
      const cmdPreset = presetOpt.cmdPreset;
      const easePart = (block.easeTime && block.easeTime > 0)
        ? ` ease ${fmtNum(block.easeTime)} ${block.easeType || 'in_out_cubic'}`
        : '';

      if (block.preset === 'cctv') {
        const picked = (block.cameraId && block.cameraId !== 'checked')
          ? ctx.cameras.find(c => c.id === Number(block.cameraId))
          : (ctx.cameras.find(c => ctx.checkedIds.has(c.id)) ?? ctx.cameras[0]);
        if (!picked) {
          ctx.msgFn(player, '映す防犯カメラが見つからなかったよ。先にカメラを置いてチェックしてね！');
          return 0;
        }
        ctx.syncHeadFn(picked, { x: picked.pitch, y: picked.yaw });
        const lp = ctx.lensFn(picked, { x: picked.pitch, y: picked.yaw });
        let lookPart = ` rot ${fmtNum(picked.pitch)} ${fmtNum(picked.yaw)}`;
        if (block.lookMode === 'facing_self') lookPart = ' facing @s';
        else if (block.lookMode === 'facing_mob') lookPart = ` facing ${targetSelectorFor('mob')}`;
        else if (block.lookMode === 'facing_pos' && block.facingPos) {
          lookPart = ` facing ${fmtNum(block.facingPos.x)} ${fmtNum(block.facingPos.y)} ${fmtNum(block.facingPos.z)}`;
        } else if (block.lookMode === 'rot' && block.rot) {
          lookPart = ` rot ${fmtNum(block.rot.x)} ${fmtNum(block.rot.y)}`;
        }
        run(`set minecraft:free${easePart} pos ${fmtNum(lp.x)} ${fmtNum(lp.y)} ${fmtNum(lp.z)}${lookPart}`);
        return Math.ceil((block.easeTime ?? 0) * 20);
      }

      if (cmdPreset === 'minecraft:free') {
        let posPart = '';
        if (block.posMode === 'default') {
          posPart = ' default';
        } else if (block.posMode === 'abs' && block.pos) {
          posPart = ` pos ${fmtNum(block.pos.x)} ${fmtNum(block.pos.y)} ${fmtNum(block.pos.z)}`;
        } else {
          const d = block.pos ?? { x: 0, y: 6, z: -5 };
          const pl = player.location;
          posPart = ` pos ${fmtNum(pl.x + (d.x ?? 0))} ${fmtNum(pl.y + (d.y ?? 6))} ${fmtNum(pl.z + (d.z ?? -5))}`;
        }
        let lookPart = '';
        if (block.posMode !== 'default') {
          if (block.lookMode === 'facing_self') lookPart = ' facing @s';
          else if (block.lookMode === 'facing_mob') lookPart = ` facing ${targetSelectorFor('mob')}`;
          else if (block.lookMode === 'facing_pos' && block.facingPos) {
            lookPart = ` facing ${fmtNum(block.facingPos.x)} ${fmtNum(block.facingPos.y)} ${fmtNum(block.facingPos.z)}`;
          } else if (block.lookMode === 'rot' && block.rot) {
            lookPart = ` rot ${fmtNum(block.rot.x)} ${fmtNum(block.rot.y)}`;
          } else {
            lookPart = ' facing @s';
          }
        }
        run(`set minecraft:free${easePart}${posPart}${lookPart}`);
        return Math.ceil((block.easeTime ?? 0) * 20);
      }

      let extras = '';
      if (block.posMode === 'default') {
        extras = ' default';
      } else {
        if (block.lookMode === 'rot' && block.rot && (cmdPreset === 'minecraft:follow_orbit' || cmdPreset === 'minecraft:fixed_boom')) {
          extras += ` rot ${fmtNum(block.rot.x)} ${fmtNum(block.rot.y)}`;
        }
        if (block.viewOffset && (block.viewOffset.x || block.viewOffset.y)) {
          extras += ` view_offset ${fmtNum(block.viewOffset.x)} ${fmtNum(block.viewOffset.y)}`;
        }
        if (block.entityOffset && (block.entityOffset.x || block.entityOffset.y || block.entityOffset.z)) {
          extras += ` entity_offset ${fmtNum(block.entityOffset.x)} ${fmtNum(block.entityOffset.y)} ${fmtNum(block.entityOffset.z)}`;
        }
      }
      run(`set ${cmdPreset}${easePart}${extras}`);
      return Math.ceil((block.easeTime ?? 0) * 20);
    }

    case 'fade': {
      const fi = Math.max(0, Math.min(10, Number(block.fadeIn ?? 0.3)));
      const ho = Math.max(0, Math.min(10, Number(block.hold ?? 0.2)));
      const fo = Math.max(0, Math.min(10, Number(block.fadeOut ?? 0.3)));
      const r = Math.max(0, Math.min(255, Math.round(Number(block.r ?? 0))));
      const g = Math.max(0, Math.min(255, Math.round(Number(block.g ?? 0))));
      const b = Math.max(0, Math.min(255, Math.round(Number(block.b ?? 0))));
      if (run(`fade time ${fmtNum(fi)} ${fmtNum(ho)} ${fmtNum(fo)} color ${r} ${g} ${b}`)) {
        ctx.onFade?.(fi, ho, fo, r, g, b);
      }
      return Math.max(1, Math.ceil(fi * 20));
    }

    case 'zoom': {
      const et = Math.max(0, Math.min(10, Number(block.easeTime ?? 0.8)));
      const easeTail = et > 0 ? ` ${fmtNum(et)} ${block.easeType || 'in_out_sine'}` : '';
      if (block.mode === 'clear') {
        run(`fov_clear${easeTail}`);
      } else {
        const fov = Math.max(10, Math.min(140, Number(block.fov ?? 45)));
        run(`fov_set ${fmtNum(fov)}${easeTail}`);
      }
      return Math.ceil(et * 20);
    }

    case 'target': {
      if (block.mode === 'remove') {
        run('remove_target');
        return 0;
      }
      if (block.mode === 'detach') {
        run('detach_from_entity');
        return 0;
      }
      const sel = targetSelectorFor(block.who ?? 'mob');
      if (block.mode === 'attach') {
        if (!run(`attach_to_entity ${sel}`)) {
          run(`target_entity ${sel}`);
        }
        return 0;
      }
      const ox = Number(block.offX ?? 0), oy = Number(block.offY ?? 0), oz = Number(block.offZ ?? 0);
      const offStr = (ox || oy || oz) ? ` target_center_offset ${fmtNum(ox)} ${fmtNum(oy)} ${fmtNum(oz)}` : '';
      if (!run(`target_entity ${sel}${offStr}`)) {
        run(`target_entity ${sel}`);
      }
      return 0;
    }

    case 'offset': {
      const preset = block.preset || 'minecraft:follow_orbit';
      const et = Math.max(0, Math.min(10, Number(block.easeTime ?? 0.6)));
      const easePart = et > 0 ? ` ease ${fmtNum(et)} ${block.easeType || 'out_quad'}` : '';
      const vx = Number(block.viewX ?? 0), vy = Number(block.viewY ?? 0);
      const ex = Number(block.entX ?? 0), ey = Number(block.entY ?? 0), ez = Number(block.entZ ?? 0);
      let parts = '';
      if (vx || vy) parts += ` view_offset ${fmtNum(vx)} ${fmtNum(vy)}`;
      if (ex || ey || ez) parts += ` entity_offset ${fmtNum(ex)} ${fmtNum(ey)} ${fmtNum(ez)}`;
      if (!parts) parts = ' default';
      run(`set ${preset}${easePart}${parts}`);
      return Math.ceil(et * 20);
    }

    case 'reset': {
      (ctx.resetCamera ?? cleanupPlayerCameraAll)(player);
      return 0;
    }

    default:
      return 0;
  }
}
