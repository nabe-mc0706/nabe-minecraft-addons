import { ALL_EASE_TYPES, HUD_MESSAGE_LIMIT, MAX_EXIT_DELAY, MAX_PROGRAM_BLOCKS, PRESET_OPTIONS } from '../camera/program.js';

export const requestPrefix = 'CCTV-OPEN-1:';
export const responsePrefix = 'CCTV-SAVE-1:';
export const inboxPrefix = 'CCTV-INBOX-1:';
export const receiptPrefix = 'CCTV-RECEIPT-1:';
const maxTransferLength = 63000;
const types = new Set(['camera','fade','zoom','wait','patrol','offset','target','reset','hud','exitDelay','returnKeys']);
const easeIds = new Set(ALL_EASE_TYPES.map(e => e.id));
const presets = new Set(PRESET_OPTIONS.map(p => p.id));
const stringFields = {
  type: types, preset:presets, easeType:easeIds,
  mode:new Set(['set','clear','target','attach','remove','detach']),
  who:new Set(['self','mob','player','animal']),
  posMode:new Set(['default','camera','player_rel','abs','custom']),
  lookMode:new Set(['default','camera','rot','facing_pos','facing_self','facing_mob']),
};
const numericFields = new Set(['seconds','easeTime','fadeIn','hold','fadeOut','loops','r','g','b','fov','viewX','viewY','offX','offY','offZ','entX','entY','entZ']);
const vectorFields = new Set(['rot','pos','facingPos','viewOffset','entityOffset']);
const bool = value => typeof value === 'boolean';
const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const finite = v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 30000000;
function assert(ok) { if (!ok) throw Error('コードの内容を読み取れませんでした。'); }

function validateBlock(b) {
  assert(plain(b) && types.has(b.type));
  if (b.type === 'returnKeys') {
    assert(bool(b.jump) && bool(b.sneak));
    assert(Object.keys(b).every(key => ['type','jump','sneak'].includes(key)));
    return;
  }
  if (b.type === 'exitDelay') {
    assert(Number.isInteger(b.seconds) && b.seconds >= 0 && b.seconds <= MAX_EXIT_DELAY);
    assert(Object.keys(b).every(key => key === 'type' || key === 'seconds'));
    return;
  }
  if (b.type === 'hud') {
    for (const [key,value] of Object.entries(b)) {
      if (key === 'type') continue;
      if (key === 'message') assert(typeof value === 'string' && [...value].length <= HUD_MESSAGE_LIMIT);
      else assert(['visible','progress','remaining','guide'].includes(key) && bool(value));
    }
    return;
  }
  for (const [key, value] of Object.entries(b)) {
    if (Object.prototype.hasOwnProperty.call(stringFields,key)) assert(stringFields[key].has(value));
    else if (numericFields.has(key)) {
      assert(finite(value));
      if (['r','g','b'].includes(key)) assert(Number.isInteger(value) && value >= 0 && value <= 255);
      if (['seconds','easeTime','fadeIn','hold','fadeOut','loops'].includes(key)) assert(value >= 0 && value <= 600);
    } else if (vectorFields.has(key)) {
      assert(plain(value) && Object.keys(value).every(k => ['x','y','z'].includes(k) && finite(value[k])));
    } else if (key === 'cameraId') assert(value === 'checked' || (Number.isSafeInteger(value) && value >= 0) || (typeof value === 'string' && /^[0-9]{1,10}$/.test(value)));
    else if (key === 'colorId') assert(typeof value === 'string' && /^[a-z_]{1,32}$/.test(value));
    else assert(false);
  }
}
export function encodeTransfer(prefix, data) {
  // Keep the form and macOS clipboard on one ASCII line, including Japanese camera names.
  const token = prefix + JSON.stringify(data).replace(/[^\x20-\x7e]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4,'0'));
  if (token.length > maxTransferLength) throw Error('コードが長すぎます。');
  return token;
}
export function decodeTransfer(prefix, input) {
  const text = String(input ?? '').trim();
  assert(text.startsWith(prefix) && text.length <= maxTransferLength);
  const data = JSON.parse(text.slice(prefix.length));
  assert(plain(data) && typeof data.session === 'string' && /^[a-z0-9-]{6,70}$/.test(data.session));
  return data;
}
export function validateReply(text, session) {
  const reply = decodeTransfer(responsePrefix,text);
  if (reply.session !== session) throw Error('別の編集画面のコードです。上のコードをもう一度コピーしてください。');
  const p = reply.program;
  assert(bool(reply.kanji) && plain(p) && bool(p.enabled) && plain(p.exit));
  for (const list of [p.blocks,p.detached ?? []]) {
    assert(Array.isArray(list) && list.length <= MAX_PROGRAM_BLOCKS);
    list.forEach(validateBlock);
  }
  for (const [k,v] of Object.entries(p.exit)) {
    if (k === 'maxSeconds') assert(finite(v) && v >= 0 && v <= 600);
    else assert(['cancelSneak','cancelJump','cancelBoth','cancelPowerOff','autoEndAtFinish','exitFade'].includes(k) && bool(v));
  }
  assert(reply.operation === undefined || reply.operation === 'save');
  assert(reply.changed === undefined || bool(reply.changed));
  assert(p.hudInitialized === undefined || p.hudInitialized === true);
  assert(p.exitDelayInitialized === undefined || p.exitDelayInitialized === true);
  return {
    kanji:reply.kanji,
    ...(reply.operation ? {operation:reply.operation} : {}),
    ...(reply.changed === undefined ? {} : {changed:reply.changed}),
    program:{enabled:p.enabled,blocks:p.blocks,detached:p.detached ?? [],exit:p.exit,
      ...(p.hudInitialized ? {hudInitialized:true} : {}),
      ...(p.exitDelayInitialized ? {exitDelayInitialized:true} : {})},
  };
}
