import { ButtonState, InputButton, InputMode } from '@minecraft/server';

export const ANGLE_TITLE = '防犯カメラの角度を設定しよう';

export function keyboard(player) {
  return player.inputInfo.lastInputModeUsed === InputMode.KeyboardAndMouse;
}

export function angleGuide(player, placement = false) {
  if (placement) return `${eitherViewKey(player)}で角度を決定`;
  return keyboard(player)
    ? 'マウスで向きを決めよう\nShift＋スペースで保存＆撮影  /  Shiftキーでキャンセル'
    : '画面を動かして向きを決めよう\nしゃがみ＋ジャンプで保存＆撮影  /  しゃがみでキャンセル';
}

export function eitherViewKey(player) {
  return keyboard(player) ? 'ジャンプ（スペース）かシフト' : 'ジャンプかしゃがみ（シフト）';
}

export function heldViewButtons(player) {
  return new Set([InputButton.Sneak, InputButton.Jump].filter(button =>
    player.inputInfo.getButtonState(button) === ButtonState.Pressed));
}

export function leaveHint(player) { return keyboard(player) ? 'Shiftキー' : 'しゃがむボタン'; }

export function nextHint(player) { return keyboard(player) ? 'スペースキー' : 'ジャンプボタン'; }
