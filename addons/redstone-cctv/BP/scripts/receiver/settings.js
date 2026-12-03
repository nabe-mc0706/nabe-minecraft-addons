import { CELL_BLACK_TRANSITION, DEFAULT_WATCH_SECONDS } from '../camera/program.js';
import { INTERVAL_STEPS } from './list.js';

export const INSTANT=0, FADE=1, SMOOTH=2;

export const DEFAULT={
  cameraId:0, mode:0, seconds:DEFAULT_WATCH_SECONDS, interval:5, multiView:true,
  transition:INSTANT, ease:0.8, ...CELL_BLACK_TRANSITION, color:0,
};

export function transitionLabel(settings) {
  if (settings.transition === FADE) return settings.color ? 'フェード' : '黒フェード';
  return settings.transition === SMOOTH ? 'スムーズ' : '演出なし';
}

function stepInterval(current, delta) {
  const value = Math.max(1, Math.round(Number(current ?? 5)));
  if (delta > 0) {
    const higher = INTERVAL_STEPS.find(v => v > value);
    return higher ?? INTERVAL_STEPS[INTERVAL_STEPS.length - 1];
  }
  const lower = [...INTERVAL_STEPS].reverse().find(v => v < value);
  return lower ?? INTERVAL_STEPS[0];
}
