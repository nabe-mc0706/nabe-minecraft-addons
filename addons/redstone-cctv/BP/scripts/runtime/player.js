import { ButtonState, GameMode, InputButton, system, world } from '@minecraft/server';
import { dist, lens } from '../camera/geometry.js';
import { finishProgramSession, showProgramHud } from '../camera/playback.js';
import { endCameraPreview, forgetCameraPreview, recoverOldScan } from '../camera/previews.js';
import {
  advancePatrol, cancelEdit, directReturnHint, endRed, exitWithCapture, finishView, restore,
  returnWithRemote, saveAngle, stop, updateAngle,
} from '../camera/session.js';
import { RETURN_REMOTE } from '../items/return-remote.js';
import { cameraLabel, restoreListHud } from '../receiver/list.js';
import { returnToGrid } from '../receiver/monitor.js';
import { bar, error, forms, safe, sessions } from './state.js';
import { CAM, RX, blockStatus, read } from '../storage/records.js';
import { ANGLE_TITLE, angleGuide, nextHint } from '../ui/input.js';

// A chest or receiver under the cursor would otherwise consume the use action.

/** @param {import('@minecraft/server').PlayerInteractWithBlockBeforeEvent | import('@minecraft/server').PlayerInteractWithEntityBeforeEvent} event */
export function useRemoteOnTarget(event) {
  const player = event.player;
  const session = sessions.get(player.id);
  if (!session || ['edit','capture'].includes(session.mode) || event.itemStack?.typeId !== RETURN_REMOTE) return;
  event.cancel = true;
  if (!('isFirstEvent' in event) || event.isFirstEvent) system.run(() => { if (player.isValid) returnWithRemote(player, session); });
}

/** @param {import('@minecraft/server').PlayerButtonInputAfterEvent} event */
export function handleButtonInput({player, button, newButtonState}) {
  const session = sessions.get(player.id);
  if (!session || session.ending || session.mode === 'capture') return;
  safe(() => {
    const pressed = newButtonState === ButtonState.Pressed;
    if (session.heldAtEntry?.has(button)) {
      if (!pressed) session.heldAtEntry.delete(button);
      return;
    }
    if (pressed && system.currentTick === session.start) return;
    if (session.mode === 'program') {
      const ex = session.exit ?? {};
      const bothNow = !session.heldAtEntry.size &&
        player.inputInfo.getButtonState(InputButton.Sneak) === ButtonState.Pressed &&
        player.inputInfo.getButtonState(InputButton.Jump) === ButtonState.Pressed;
      const shouldExit =
        (ex.cancelSneak && button === InputButton.Sneak && pressed) ||
        (ex.cancelJump && button === InputButton.Jump && pressed) ||
        (ex.cancelBoth && pressed && bothNow);
      if (shouldExit && system.currentTick >= session.unlockAt) {
        finishProgramSession(player, session, session.fromTest ? '' : 'もとの視点にもどったよ！');
      }
      return;
    }
    if (session.mode === 'edit') {
      if (!session.ready) return;
      // On camera placement thumbnail mode: pressing EITHER Shift (Sneak) OR Space (Jump) immediately confirms & captures!
      if (session.isPlacement) {
        if (pressed && (button === InputButton.Sneak || button === InputButton.Jump)) {
          saveAngle(player, session);
        }
        return;
      }
      if (button === InputButton.Sneak) {
        if (pressed) {
          session.sneakHeld = true;
          if (session.jumpHeld || player.inputInfo.getButtonState(InputButton.Jump) === ButtonState.Pressed) saveAngle(player, session);
        } else if (session.sneakHeld) cancelEdit(player, session);
      } else if (button === InputButton.Jump) {
        session.jumpHeld = pressed;
        if (pressed && (session.sneakHeld || player.inputInfo.getButtonState(InputButton.Sneak) === ButtonState.Pressed)) saveAngle(player, session);
      }
      return;
    }
    if (button === InputButton.Jump && pressed && session.queue && session.ready) {
      advancePatrol(player, session);
      return;
    }
    if (pressed && (button === InputButton.Sneak || (button === InputButton.Jump && !session.queue))) {
      if (!session.ready || system.currentTick < session.unlockAt) return;
      if (session.returnKeys && !(button === InputButton.Jump ? session.returnKeys.jump : session.returnKeys.sneak)) return;
      if (!session.queue && session.receiverKey && ['red', 'pick', 'inspect'].includes(session.mode)) {
        if (session.mode === 'pick') returnToGrid(player, session);
        else if (session.mode === 'inspect') finishView(player, session, () => stop(player, ''));
        else endRed(player, session);
        return;
      }
      // Capture the exact image at the moment the player cancels / leaves camera view!
      if (session.mode === 'pick') {
        exitWithCapture(player, session, () => returnToGrid(player, session, true));
      } else {
        const notice = session.mode === 'inspect' ? '' : '自分の視点に戻ったよ。';
        exitWithCapture(player, session, () => stop(player, notice));
      }
    }
  }, player);
}

function recoverIdlePlayer(player) {
  restore(player);
  endCameraPreview(player);
  safe(() => recoverOldScan(player));
  if (!forms.has(player.id)) safe(() => restoreListHud(player));
}

/** @param {import('@minecraft/server').PlayerSpawnAfterEvent} event */
export function handlePlayerSpawn({player}) {
  sessions.delete(player.id);
  forms.delete(player.id);
  system.run(() => {
    if (player.isValid && !sessions.has(player.id)) recoverIdlePlayer(player);
  });
}

export function tickSessions() {
  for (const player of world.getAllPlayers()) {
    const session = sessions.get(player.id);
    if (!session) {
      if (system.currentTick % 20 === 0) recoverIdlePlayer(player);
      continue;
    }
    try {
      if (session.mode === 'program') {
        if (!session.ending && system.currentTick >= session.end) {
          finishProgramSession(player, session, session.fromTest ? '' : '時間になったので戻ったよ！');
          continue;
        }
        if (!session.ending && system.currentTick % 10 === 0) {
          if (session.receiverKey) {
            const receiver = read(session.receiverKey);
            if (!receiver || blockStatus(receiver, RX) !== true) {
              stop(player, '受信機が破壊されました。');
              continue;
            }
          }
          showProgramHud(player,session);
        }
        continue;
      }
      const inRange = player.dimension.id === session.c.dim && dist(player.location, lens(session.c)) <= 48;
      if (!inRange || (!session.ending && system.currentTick >= session.end)) {
        if (session.mode === 'capture') { stop(player, ''); continue; }
        if (!inRange) { stop(player); continue; }
        if (session.mode === 'edit' && session.isPlacement) stop(player, 'カメラの角度は後からカメラを開いて決められるよ。');
        else if (session.mode === 'edit') cancelEdit(player, session);
        else if (session.mode === 'red') endRed(player, session);
        else if (session.mode === 'pick' && !session.queue) returnToGrid(player, session);
        else if (session.mode === 'inspect' && !session.queue) finishView(player, session, () => stop(player, ''));
        else if (session.mode === 'pick') exitWithCapture(player, session, () => finishView(player, session, () => stop(player), true));
        else exitWithCapture(player, session, () => stop(player, session.mode === 'inspect' ? '' : '自分の視点に戻ったよ。'));
        continue;
      }
      if (session.ending) continue;
      if (system.currentTick % 10 === 0) {
        if (session.receiverKey) {
          const receiver = read(session.receiverKey);
          if (!receiver || blockStatus(receiver, RX) !== true) {
            stop(player, '受信機がロードされていないか破壊されました。');
            continue;
          }
        }
        if (blockStatus(session.c, CAM) !== true || read(session.c.k)?.id !== session.c.id) {
          stop(player, 'カメラがロードされていないか破壊されました。');
          continue;
        }
      }
      if (!session.ready) continue;
      if (session.mode === 'edit') {
        if (session.framingPosition) {
          if (player.getGameMode() !== GameMode.Spectator) { stop(player); continue; }
          if (dist(player.location, session.framingPosition) > 0.15) {
            player.teleport(session.framingPosition, { rotation: player.getRotation() });
          }
        }
        updateAngle(player, session);
      }
      if (session.queue && !session.switching && system.currentTick >= session.nextSwitchTick) {
        advancePatrol(player, session);
        continue;
      }
      if (system.currentTick % 10 === 0 && system.currentTick >= (session.statusAfter ?? 0) && session.mode !== 'capture') {
        const hint = ['pick','inspect'].includes(session.mode) ? '撮影して一覧に戻る' : '撮影して戻る';
        if (session.mode === 'edit') {
          bar(player, session.isPlacement ? angleGuide(player, true) : `${ANGLE_TITLE}\n${angleGuide(player)}`);
        } else if (session.queue) {
          const nextSec = Math.max(1, Math.ceil((session.nextSwitchTick - system.currentTick) / 20));
          const progress = `(${session.queueIndex + 1}/${session.queue.length}台)`;
          bar(player, `${cameraLabel(session.c)}  ${progress}  次まで${nextSec}秒\n${nextHint(player)}で次へ  /  ${directReturnHint(player,session,hint)}`);
        } else {
          const remaining = Math.max(0, Math.ceil((session.end - system.currentTick) / 20));
          const action = session.mode === 'red' ? '戻る' : ['pick', 'inspect'].includes(session.mode) ? '一覧に戻る' : hint;
          bar(player, `${cameraLabel(session.c)}  あと${remaining}秒\n${directReturnHint(player,session,action)}`);
        }
      }
    } catch (failure) {
      stop(player, '');
      error(player, failure);
    }
  }
}

/** @param {import('@minecraft/server').PlayerLeaveAfterEvent} event */
export function handlePlayerLeave({playerId}) {
  sessions.delete(playerId);
  forms.delete(playerId);
  forgetCameraPreview(playerId);
}
