import { world } from '@minecraft/server';
import { dist } from '../camera/geometry.js';
import { finishProgramSession, runCameraProgram } from '../camera/playback.js';
import { endRed } from '../camera/session.js';
import { autoSelectSoleCamera, playCheckedCamera } from './selection.js';
import { FADE } from './settings.js';
import { forms, safe, sessions } from '../runtime/state.js';
import { RPFX, key, read } from '../storage/records.js';

export function onPower({block, powerLevel, previousPowerLevel}) {
  const receiverKey = key(RPFX, block);
  const receiver = read(receiverKey);
  const powered = powerLevel > 0;
  const wasPowered = block.permutation.getState('cctv:powered') === true;
  if (wasPowered !== powered) block.setPermutation(block.permutation.withState('cctv:powered', powered));
  if (!receiver) return;
  const player = world.getAllPlayers().find(player => player.id === receiver.owner);
  if (!player) return;
  const session = sessions.get(player.id);
  if (!powered) {
    if (session?.receiverKey === receiverKey) {
      if (session.mode === 'program' && session.exit?.cancelPowerOff) {
        finishProgramSession(player, session, '信号が切れたので戻ったよ！');
      } else if (session.mode === 'red' && session.r.mode === 1) {
        endRed(player, session);
      }
    }
    return;
  }
  if (wasPowered || previousPowerLevel > 0 || forms.has(player.id)) return;
  if (player.dimension.id !== receiver.dim || dist(player.location, receiver.pos) > 24) return;
  if (session && (session.ending || session.exit?.exitFade || session.effect === FADE ||
      session.receiverKey !== receiverKey || !['red', 'pick', 'program'].includes(session.mode))) return;
  // If user built a custom MakeCode block program on this receiver, run it!
  if (receiver.program?.enabled) {
    if (!receiver.program.blocks?.length) return;
    safe(() => { runCameraProgram(player, receiverKey, receiver.program, false); }, player);
    return;
  }
  playCheckedCamera(player, receiverKey, autoSelectSoleCamera(player, receiverKey, receiver), 'red');
}
