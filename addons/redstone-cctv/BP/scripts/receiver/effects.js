import { ActionFormData } from '@minecraft/server-ui';
import { world } from '@minecraft/server';
import { CAMERA_SWITCH_PRESETS, PRISON_TEMPLATES, applyProgramTemplate, templatePickerLabel, tx } from '../camera/program.js';

// A player can undo their last one-tap replacement while in this game session.
const lastApplied = new Map();
world.afterEvents.playerLeave.subscribe(({playerId}) => lastApplied.delete(playerId));
const effects = [...CAMERA_SWITCH_PRESETS, ...PRISON_TEMPLATES];

export async function selectReceiverEffect(player, key, hooks, offerClassicEditor = false) {
  if (!hooks.valid()) return 'closed';
  const original = hooks.readRx(key);
  if (!original) return 'closed';
  const revision = JSON.stringify(original.program);
  const previous = lastApplied.get(player.id);
  const canUndo = previous?.key === key && previous.applied === revision;
  const kanji = Boolean(player.getDynamicProperty('cctv:kanji'));
  const say = (hira, kan) => tx(kanji, hira, kan);
  const form = new ActionFormData()
    .title(say('カメラの きりかえ', 'カメラの切り替え'))
    .body(say('えらぶと ほぞん。レッドストーンで さいせい。', '選ぶと受信機に保存し、レッドストーンで再生します。'))
    .button(say('ブロックを へんしゅう', 'ブロックを編集'), 'textures/ui/cctv/icons/ico_code');
  for (const effect of effects) {
    form.button(templatePickerLabel(effect, kanji), effect.icon);
  }
  if (canUndo) form.button(say('ひとつ まえに もどす', 'ひとつ前のプログラムに戻す'));
  const classicIndex = effects.length + 1 + Number(canUndo);
  if (offerClassicEditor) form.button(say('ボタンで へんしゅう', 'ボタンで編集'));
  const response = await hooks.show(player, form, hooks.valid);
  if (!response || response.canceled || !hooks.valid()) return 'closed';
  if (response.selection === 0) return 'edit';
  if (offerClassicEditor && response.selection === classicIndex) return 'editClassic';

  const current = hooks.readRx(key);
  if (!current || JSON.stringify(current.program) !== revision) {
    hooks.msg(player, '受信機の設定が変わりました。もう一度開いてください。');
    return 'closed';
  }
  if (canUndo && response.selection === effects.length + 1) {
    const restored = {...current};
    if (previous.program === undefined) delete restored.program;
    else restored.program = previous.program;
    hooks.writeRx(key, restored);
    lastApplied.delete(player.id);
    hooks.msg(player, 'ひとつ前のプログラムに戻しました。');
    return 'saved';
  }
  const effect = effects[response.selection - 1];
  if (!effect) return 'closed';
  const program = applyProgramTemplate(current.program ?? {}, effect);
  hooks.writeRx(key, {...current, program});
  lastApplied.set(player.id, {key, applied:JSON.stringify(program), program:current.program});
  hooks.msg(player, '「' + say(effect.hira, effect.kan) + '」を保存しました。受信機にレッドストーン信号を送ると再生します。');
  return 'saved';
}
