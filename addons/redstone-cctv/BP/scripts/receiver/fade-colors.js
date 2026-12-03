// 既存の受信機は色を番号で保存する。フェードAPIは0〜1、プログラムと/cameraは0〜255の整数を使う。
export const RECEIVER_FADE_COLORS = [
  { programId: 'black', label: '黒', api: {red: 0, green: 0, blue: 0} },
  { programId: 'white', label: '白', api: {red: 1, green: 1, blue: 1} },
  { programId: 'custom', label: '暗い青', api: {red: 0.1, green: 0.15, blue: 0.2} },
];

export function receiverFadeColor(index) {
  return RECEIVER_FADE_COLORS[index] ?? RECEIVER_FADE_COLORS[0];
}

export function receiverFadeRgb(color) {
  return [color.api.red, color.api.green, color.api.blue].map(channel => Math.round(channel * 255));
}
