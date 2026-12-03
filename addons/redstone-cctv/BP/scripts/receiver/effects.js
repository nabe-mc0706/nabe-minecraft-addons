import { ActionFormData } from '@minecraft/server-ui';
import { world } from '@minecraft/server';
import { CAMERA_SWITCH_PRESETS, PRISON_TEMPLATES, applyProgramTemplate, templatePickerLabel, tx } from '../camera/program.js';

// 直前の内容に戻せるのは、このプレイヤーが退出せず、保存したプログラムが同じ間。
const lastApplied = new Map();
world.afterEvents.playerLeave.subscribe(({playerId}) => lastApplied.delete(playerId));
const effects = [...CAMERA_SWITCH_PRESETS, ...PRISON_TEMPLATES];

export async function selectReceiverEffect(player, key, hooks) {
  if (!hooks.valid()) return 'closed';
  const original = hooks.readRx(key);
  if (!original) return 'closed';
  const revision = JSON.stringify(original.program);
  const previous = lastApplied.get(player.id);
  const canUndo = previous?.key === key && previous.applied === revision;
  const kanji = Boolean(player.getDynamicProperty('cctv:kanji'));
  const say = (hira, kan) => tx(kanji, hira, kan);
  const form = new ActionFormData()
    .title(say('えんしゅつを えらぶ', '演出プログラムを選ぶ'))
    .body(say('えらぶと いまの プログラムを おきかえて ほぞんするよ。', '選ぶと現在のプログラムを置き換えて保存します。'));
  for (const effect of effects) form.button(templatePickerLabel(effect, kanji), effect.icon);
  const undoIndex = canUndo ? effects.length : -1;
  if (canUndo) form.button(say('ひとつ まえに もどす', 'ひとつ前のプログラムに戻す'));
  form.button(say('せっていに もどる', '設定に戻る'));
  const response = await hooks.show(player, form, hooks.valid);
  if (!response || response.canceled || !hooks.valid()) return 'closed';
  const effect = effects[response.selection];
  if (!effect && (!canUndo || response.selection !== undoIndex)) return 'back';

  const current = hooks.readRx(key);
  if (!current || JSON.stringify(current.program) !== revision) {
    hooks.msg(player, '受信機の設定が変わりました。もう一度開いてください。');
    return 'closed';
  }
  if (canUndo && response.selection === undoIndex) {
    const restored = {...current};
    if (previous.program === undefined) delete restored.program;
    else restored.program = previous.program;
    hooks.writeRx(key, restored);
    lastApplied.delete(player.id);
    hooks.msg(player, 'ひとつ前のプログラムに戻しました。');
    return 'saved';
  }
  const program = applyProgramTemplate(current.program ?? {}, effect);
  hooks.writeRx(key, {...current, program});
  lastApplied.set(player.id, {key, applied:JSON.stringify(program), program:current.program});
  hooks.msg(player, '「' + say(effect.hira, effect.kan) + '」を保存しました。受信機にレッドストーン信号を送ると再生します。');
  return 'saved';
}
