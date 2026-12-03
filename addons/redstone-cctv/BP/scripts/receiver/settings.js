import { CELL_BLACK_TRANSITION, DEFAULT_WATCH_SECONDS } from '../camera/program.js';

export const INSTANT=0, FADE=1, SMOOTH=2;

export const DEFAULT={
  cameraId:0, mode:0, seconds:DEFAULT_WATCH_SECONDS, interval:5, multiView:true,
  transition:INSTANT, ease:0.8, ...CELL_BLACK_TRANSITION, color:0,
};

export function transitionLabel(settings) {
  if (settings.transition === FADE) return settings.color ? 'フェード' : '黒フェード';
  return settings.transition === SMOOTH ? 'スムーズ' : '演出なし';
}
