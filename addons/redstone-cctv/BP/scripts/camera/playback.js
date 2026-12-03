import { system } from '@minecraft/server';
import { playableCamera, playableCheckedQueue } from './access.js';
import { lens } from './geometry.js';
import { syncHead } from './heads.js';
import {
  CELL_BLACK_TRANSITION, executeBlockAction, exitDelaySeconds, formatBlockSummary,
  formatExitHintForPlayer, formatPlaybackHud, keyExitRules, normalizeExit, normalizeHud,
  openingExitDelay, openingReturnKeys, withProgramDefaults,
} from './program.js';
import { beginRecovery, resetProgramCamera, runProgramCommand } from './recovery.js';
import { manualReturnHint, readyForView, returnUnderFade, stop, trackFade } from './session.js';
import { REMOTE_NAME, prepareReturnRemote } from '../items/return-remote.js';
import { cameraLabel } from '../receiver/list.js';
import { readTargets } from '../receiver/targets.js';
import { bar, error, msg, sessions } from '../runtime/state.js';
import { cameraList, read } from '../storage/records.js';
import { heldViewButtons, keyboard } from '../ui/input.js';

// ---------------------------------------------------------------------------
// MakeCode Visual Block Program Execution Engine
// ---------------------------------------------------------------------------

export function finishProgramSession(player, session, notice = 'じぶんの目にもどったよ！') {
  if (!session || session.ending || sessions.get(player.id) !== session) return;
  if (session.exit?.exitFade) {
    returnUnderFade(player, session, CELL_BLACK_TRANSITION, () => stop(player, notice));
  } else stop(player, notice);
}

export function showProgramHud(player, session) {
  const unit = session.kanji ? '秒' : 'びょう';
  const now = system.currentTick;
  const waiting = session.waitUntil > now;
  const remaining = waiting || session.exit.maxSeconds > 0
    ? (waiting ? 'あと' : '上限まで') + Math.max(0, Math.ceil((Math.min(session.waitUntil ?? session.end,session.end) - now) / 20)) + unit
    : '';
  const line = formatPlaybackHud(session.hud, {
    progress:session.stepLabel,
    remaining,
    guide:session.exit.cancelJump || session.exit.cancelSneak || session.exit.cancelBoth
      ? manualReturnHint(session, formatExitHintForPlayer(session.exit,keyboard(player),session.kanji))
      : session.returnKeys ? '視点を戻すリモコンで戻る' : formatExitHintForPlayer(session.exit,keyboard(player),session.kanji),
  });
  if (line || session.showingHud) bar(player,line || '§r');
  session.showingHud = Boolean(line);
}

export async function runCameraProgram(player, receiverKey, program, fromTest = false) {
  if (!player?.isValid || !program?.blocks?.length) return;
  const playerId = player.id;
  let session;
  try {
    const rx = receiverKey ? read(receiverKey) : undefined;
    const checkedIds = new Set(rx ? readTargets(receiverKey, rx) : []);
    program = withProgramDefaults(program);
    if (!readyForView(player, fromTest) || !prepareReturnRemote(player, msg)) return;
    const firstKeys = openingReturnKeys(program);
    const exit = normalizeExit(program.exit);
    if (firstKeys) Object.assign(exit, keyExitRules(firstKeys));
    // The remote remains available even when every manual button is disabled.
    const hasAnyExit = exit.cancelSneak || exit.cancelJump || exit.cancelBoth || exit.cancelPowerOff || exit.autoEndAtFinish || exit.maxSeconds > 0;
    const safeExit = hasAnyExit ? exit : { ...exit, maxSeconds: 60 };

    const startTick = system.currentTick;
    const maxTicks = safeExit.maxSeconds > 0 ? safeExit.maxSeconds * 20 : 20 * 600;
    session = {
      kind: 'program',
      receiverKey,
      exit: safeExit,
      returnKeys: firstKeys,
      fromTest,
      ready: true,
      ending: false,
      start: startTick,
      unlockAt: startTick + openingExitDelay(program) * 20,
      end: startTick + maxTicks,
      heldAtEntry: heldViewButtons(player),
      waitUntil: undefined,
      stepLabel: 'じゅんび中...',
      hud: normalizeHud(),
      kanji: Boolean(player.getDynamicProperty('cctv:kanji')),
      c: null,
    };
    sessions.set(playerId, session);
    // Only commands that actually change the camera or FOV acquire those steps.
    beginRecovery(player, {}, true);

    const alive = () => player.isValid && sessions.get(player.id) === session && !session.ending;
    const waitInterruptible = async (ticks) => {
      const target = system.currentTick + Math.max(0, Math.round(ticks));
      while (alive() && system.currentTick < target) {
        await system.waitTicks(2);
      }
    };

    const kanji = session.kanji;
    const exitHint = formatExitHintForPlayer(safeExit, keyboard(player), kanji);
    const blocks = program.blocks;
    const cameraActions = blocks.filter(block => block.type !== 'hud' && block.type !== 'exitDelay' && block.type !== 'returnKeys');
    const viewBlocks = cameraActions[0]?.type === 'fade' ? cameraActions.slice(1) : cameraActions;
    const oneView = viewBlocks.length === 3 && viewBlocks[0].type === 'camera' && viewBlocks[0].preset === 'cctv'
      && !Number(viewBlocks[0].easeTime) && viewBlocks[1].type === 'wait' && viewBlocks[2].type === 'reset';
    const waitSeconds = oneView ? Number(viewBlocks[1].seconds ?? 2) : 0;
    const canAnnounceLength = oneView && waitSeconds > 0 && (!safeExit.maxSeconds || safeExit.maxSeconds >= waitSeconds);
    const guide = canAnnounceLength ? `カメラを${waitSeconds}秒映したら、自分の視点に戻るよ。` : 'カメラのプログラムを始めるよ。';
    const openingDelay = (session.unlockAt - startTick) / 20;
    const buttonGuide = firstKeys && !firstKeys.jump && !firstKeys.sneak ? 'キーでの解除はオフだよ。' : openingDelay && (safeExit.cancelJump || safeExit.cancelSneak || safeExit.cancelBoth)
      ? (canAnnounceLength && openingDelay >= waitSeconds ? '' : `${openingDelay}秒後から手動で戻れるよ。`)
      : exitHint + '。';
    msg(player, `${guide} ${buttonGuide}「${REMOTE_NAME}」はいつでも使えるよ。`);
    for (let i = 0; i < program.blocks.length && alive(); i++) {
      const blk = program.blocks[i];
      if (blk.type === 'returnKeys') {
        session.returnKeys = blk;
        Object.assign(session.exit, keyExitRules(blk));
        showProgramHud(player, session);
        continue;
      }
      if (blk.type === 'exitDelay') {
        session.unlockAt = system.currentTick + exitDelaySeconds(blk.seconds) * 20;
        showProgramHud(player, session);
        continue;
      }
      if (blk.type === 'hud') {
        session.hud = normalizeHud(blk);
        showProgramHud(player,session);
        continue;
      }
      session.stepLabel = `▶ ${i + 1}/${program.blocks.length}：${formatBlockSummary(blk, i, kanji).replace(/^\d+\.\s*/, '')}`;
      const waitTicks = blk.type === 'wait' ? Math.round(Number(blk.seconds ?? 2) * 20) : 0;
      session.waitUntil = waitTicks > 0 ? system.currentTick + waitTicks : undefined;
      showProgramHud(player,session);

      // A terminal reset belongs to the exit transition. An explicit reset
      // in the middle of a sequence still takes effect at its authored position.
      if (blk.type === 'reset' && i === blocks.length - 1 && safeExit.exitFade && safeExit.autoEndAtFinish) break;

      if (blk.type === 'wait') {
        await waitInterruptible(waitTicks);
        session.waitUntil = undefined;
        continue;
      }

      if (blk.type === 'patrol') {
        const queue = playableCheckedQueue(player, checkedIds);
        const list = queue.length ? queue : cameraList(player).filter(c => playableCamera(player, c));
        if (!list.length) {
          msg(player, '映せる防犯カメラが見つからなかったよ（48ブロック以内で試してね）。');
          continue;
        }
        const seconds = Number(blk.seconds);
        const secPer = Number.isFinite(seconds) ? Math.max(0.5, seconds) : 5;
        const maxLoops = Number(blk.loops ?? 1);
        let loop = 0;
        while (alive() && (maxLoops === 0 || loop < maxLoops)) {
          let shown = false;
          for (let ci = 0; ci < list.length && alive(); ci++) {
            const cam = playableCamera(player, list[ci]);
            if (!cam) continue;
            shown = true;
            session.stepLabel = `▶ ${cameraLabel(cam)} (${ci + 1}/${list.length}台)`;
            showProgramHud(player,session);
            const easeTicks = executeBlockAction(player, {
              type: 'camera', preset: 'cctv', cameraId: cam.id,
              lookMode: 'camera', easeTime: blk.easeTime ?? 0, easeType: blk.easeType ?? 'in_out_cubic',
            }, { cameras: list, checkedIds, lensFn: lens, syncHeadFn: syncHead, msgFn: msg, runCommand:runProgramCommand, resetCamera:resetProgramCamera });
            await waitInterruptible(secPer * 20 + easeTicks);
          }
          if (!shown) break;
          loop++;
        }
        continue;
      }

      const cameras = cameraList(player);
      const delay = executeBlockAction(player, blk, {
        cameras, checkedIds, lensFn: lens, syncHeadFn: syncHead, msgFn: msg, runCommand:runProgramCommand, resetCamera:resetProgramCamera,
        onFade: (fi, ho, fo, r, g, b) => trackFade(session, fi, ho, fo, r || g || b ? 'rgb' : 0),
      });
      if (delay > 0) await waitInterruptible(delay);
      else if (blk.type !== 'camera' || blocks[i + 1]?.type !== 'wait') await system.waitTicks(1);
    }

    // A program can hold its last view until an enabled exit condition fires.
    if (alive()) {
      if (safeExit.autoEndAtFinish) {
        finishProgramSession(player, session, fromTest ? '' : 'プログラムがおわったよ！');
      } else {
        session.stepLabel = '▶ ブロック実行完了（待機中）';
        while (alive()) {
          showProgramHud(player,session);
          await system.waitTicks(10);
        }
      }
    }
    while (player.isValid && sessions.get(playerId) === session) await system.waitTicks(2);
  } catch (failure) {
    error(player.isValid ? player : undefined, failure);
  } finally {
    // A late failure from an older run cannot clear the replacement session.
    if (session && sessions.get(playerId) === session) {
      if (player.isValid) stop(player, '');
      else sessions.delete(playerId);
    }
  }
}
