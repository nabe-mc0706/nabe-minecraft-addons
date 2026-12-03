import { system, world } from '@minecraft/server';
import { RECEIVER_POWER_RANGE, dist } from '../camera/geometry.js';
import { finishProgramSession, runCameraProgram } from '../camera/playback.js';
import { endRed } from '../camera/session.js';
import { sessionRules } from '../camera/session-rules.js';
import { receiverReturnsOnPowerOff } from './return-condition.js';
import { autoSelectSoleCamera, playCheckedCamera } from './selection.js';
import { FADE } from './settings.js';
import { forms, safe, sessions } from '../runtime/state.js';
import { RPFX, key, read } from '../storage/records.js';

let edgeTick;
const risingThisTick = new Set();

function endOnPowerLoss(player, receiverKey) {
  const session = sessions.get(player.id);
  if (session?.receiverKey !== receiverKey) return;
  if (session.kind === 'program' && session.exit.cancelPowerOff) {
    finishProgramSession(player, session, '信号が切れたので戻ったよ！');
  } else if (session.kind === 'red' && receiverReturnsOnPowerOff(session.settings)) {
    endRed(player, session);
  }
}

export function onPower({block, powerLevel, previousPowerLevel}) {
  const powered = powerLevel > 0;
  const wasPowered = block.permutation.getState('cctv:powered') === true;
  if (powered === wasPowered && powered === (previousPowerLevel > 0)) return;
  const receiverKey = key(RPFX, block);
  if (edgeTick !== system.currentTick) {
    edgeTick = system.currentTick;
    risingThisTick.clear();
  }
  // An event with a real 0 -> positive edge also catches a brief low pulse
  // between fallback checks. Ignore duplicate delivery within the same tick.
  if (!powered) risingThisTick.delete(receiverKey);
  else if (risingThisTick.has(receiverKey)) return;
  else risingThisTick.add(receiverKey);
  if (wasPowered !== powered) block.setPermutation(block.permutation.withState('cctv:powered', powered));
  if (powered && previousPowerLevel > 0) return;
  const receiver = read(receiverKey);
  if (!receiver) return;
  const player = world.getAllPlayers().find(player => player.id === receiver.owner);
  if (!player) return;
  // If the rising event observed zero but the saved flag was still on, its
  // falling event was missed. Honor a power-off exit before considering restart.
  if (!powered || wasPowered) endOnPowerLoss(player, receiverKey);
  if (!powered) return;
  const session = sessions.get(player.id);
  if (forms.has(player.id)) return;
  if (player.dimension.id !== receiver.dim || dist(player.location, receiver.pos) > RECEIVER_POWER_RANGE) return;
  if (session && (session.ending || session.exit?.exitFade || session.effect === FADE ||
      session.receiverKey !== receiverKey || !sessionRules(session.kind).signalRestart)) return;
  if (receiver.program?.enabled) {
    if (!receiver.program.blocks?.length) return;
    return safe(() => runCameraProgram(player, receiverKey, receiver.program, false), player);
  }
  playCheckedCamera(player, receiverKey, autoSelectSoleCamera(player, receiverKey, receiver), 'red');
}

// Only the powered permutation schedules this fallback, including after a chunk reload.
export function recheckReceiverPower(block) {
  if (block.permutation.getState('cctv:powered') && block.getRedstonePower() === 0) {
    onPower({block, powerLevel:0, previousPowerLevel:1});
  }
}
