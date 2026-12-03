import { EasingType, GameMode, InputPermissionCategory, system } from '@minecraft/server';
import { checkCamera, playableCamera } from './access.js';
import { markPhotoCaptured, saveCameraRotation } from './capture.js';
import { CAMERA_VIEW_RANGE, clamp, dist, lens, pivot, wrap } from './geometry.js';
import { syncHead } from './heads.js';
import { PREVIEW_MARKER_TICKS, endCameraPreview, markCameraView } from './previews.js';
import { DEFAULT_EXIT_DELAY, getReceiverProgram, openingExitDelay, openingReturnKeys } from './program.js';
import { beginRecovery, hasRecovery, lockMovement, recoverCamera, recoveryHint } from './recovery.js';
import { sessionRules } from './session-rules.js';
import { receiverFadeColor } from '../receiver/fade-colors.js';
import { receiverReturnsOnPowerOff } from '../receiver/return-condition.js';
import { REMOTE_NAME, prepareReturnRemote } from '../items/return-remote.js';
import { cameraLabel, restoreListHud } from '../receiver/list.js';
import { DEFAULT, FADE, INSTANT, SMOOTH } from '../receiver/settings.js';
import { bar, error, forms, msg, safe, sessions } from '../runtime/state.js';
import { RPFX, read, records, rxOwned, stillOwn, write } from '../storage/records.js';
import { cameraNumber } from '../ui/forms.js';
import { ANGLE_TITLE, angleGuide, eitherViewKey, heldViewButtons, keyboard, leaveHint } from '../ui/input.js';

const TEMP_INVIS = 'cctv:temp_invis';

const FRAMING_MOVEMENT = [InputPermissionCategory.LateralMovement, InputPermissionCategory.Jump, InputPermissionCategory.Sneak];

function startSpectatorFraming(player) {
  const mode = player.getGameMode();
  const position = {dimension:player.dimension.id, location:player.location, rotation:player.getRotation()};
  const movement = FRAMING_MOVEMENT.filter(category => player.inputPermissions.isPermissionCategoryEnabled(category));
  beginRecovery(player, {position, ...(mode !== GameMode.Spectator ? {mode} : {}), camera:true});
  lockMovement(player, InputPermissionCategory.LateralMovement);
  if (mode !== GameMode.Spectator) player.setGameMode(GameMode.Spectator);
  return movement;
}

function parkSpectator(player, camera) {
  // A spectator's head can still render in a free camera. Keep it at the
  // pivot, behind the lens in every direction, even when the camera turns.
  const center = pivot(camera);
  const eyeHeight = player.getHeadLocation().y - player.location.y;
  const position = { ...center, y: center.y - eyeHeight };
  player.teleport(position, { rotation: player.getRotation() });
  return position;
}

function clearLegacyPlacementEffect(player) {
  if (!player?.isValid) return;
  try {
    if (!player.getDynamicProperty(TEMP_INVIS)) return;
    if (player.getEffect('invisibility')) {
      try { player.removeEffect('invisibility'); }
      catch { player.runCommand('effect @s invisibility 0'); }
    }
    if (!player.getEffect('invisibility')) player.setDynamicProperty(TEMP_INVIS, undefined);
  } catch (error) { console.warn('[CCTV effect recovery] ' + String(error)); }
}

export function restore(player, manualRetry = false) {
  clearLegacyPlacementEffect(player);
  return recoverCamera(player, manualRetry);
}

export function readyForView(player, manualRetry = false) {
  if (sessions.has(player.id)) stop(player, '');
  if (!hasRecovery(player) || restore(player, manualRetry)) return true;
  if (hasRecovery(player)) bar(player, recoveryHint(player));
  return false;
}

export function guardSession(player, session, action) {
  if (!player.isValid || sessions.get(player.id) !== session) return;
  try { return action(); }
  catch (failure) {
    if (sessions.get(player.id) === session) stop(player, '');
    error(player, failure);
  }
}

export function stop(player, notice='自分の視点に戻ったよ。') {
  const session = sessions.get(player.id);
  sessions.delete(player.id);
  safe(() => endCameraPreview(player), player);
  const restored = restore(player);
  if (session?.kind === 'edit') safe(() => {
    const camera = read(session.c.k);
    if (camera?.id === session.c.id) syncHead({...camera, k:session.c.k});
  }, player);
  if (session) {
    bar(player, '§r');
    if (!restored) { if (hasRecovery(player)) bar(player, recoveryHint(player)); }
    else if (notice) msg(player, notice);
  }
}

export function returnWithRemote(player, session = sessions.get(player.id)) {
  if (!session) {
    if (hasRecovery(player) && !restore(player, true) && hasRecovery(player)) bar(player, recoveryHint(player));
    return;
  }
  if (sessions.get(player.id) !== session || !sessionRules(session.kind).remote) return;
  forms.delete(player.id);
  stop(player, 'リモコンで自分の視点に戻ったよ。');
  restoreListHud(player);
}

function viewReturnKeys(player, session) {
  const keys = session.returnKeys;
  const jump = !session.queue && (keys?.jump ?? true);
  const sneak = keys?.sneak ?? true;
  if (jump && sneak) return eitherViewKey(player);
  if (jump) return keyboard(player) ? 'ジャンプ（スペース）' : 'ジャンプ';
  if (sneak) return leaveHint(player);
  return '';
}

export function directReturnHint(player, session, action) {
  const keys = viewReturnKeys(player, session);
  return keys ? manualReturnHint(session, keys + 'で' + action) : '視点を戻すリモコンで戻る';
}

export function manualReturnHint(session, usual) {
  const seconds = Math.ceil(((session.unlockAt ?? 0) - system.currentTick) / 20);
  return seconds > 0 ? `手動で戻れるまで あと${seconds}秒（リモコンは今すぐ）` : usual;
}

function apply(p,c,rot,ease=0){const options={location:lens(c,rot),rotation:{x:rot.x,y:rot.y}};if(ease>0)options.easeOptions={easeTime:ease,easeType:EasingType.InOutCubic};p.camera.setCamera('minecraft:free',options)}

export function trackFade(session, fadeIn, hold, fadeOut, color) {
  const now = system.currentTick;
  if (!(session.fadeEnd > now)) session.fadeColor = color;
  // The client keeps the first color and the longest duration when fades overlap.
  const ticks = Math.ceil(Math.max(0.5, fadeIn + hold + fadeOut) * 20);
  session.fadeEnd = Math.max(session.fadeEnd ?? 0, now + ticks);
}

function transitionFade(player, session, settings) {
  player.camera.fade({
    fadeColor: receiverFadeColor(settings.color).api,
    fadeTime: { fadeInTime: settings.fadeIn, holdTime: settings.hold, fadeOutTime: settings.fadeOut },
  });
  trackFade(session, settings.fadeIn, settings.hold, settings.fadeOut, settings.color ?? 0);
}

function fadeInTicks(settings) { return Math.max(1, Math.ceil(settings.fadeIn * 20)); }

/**
 * @param {{kind:string, settings?:typeof DEFAULT & {program?:{enabled?:boolean}}, receiverKey?:string,
 *   queue?:any[], isPlacement?:boolean, hidePlayer?:boolean}} options
 */
export function begin(p, c, options) {
  const {kind, settings = DEFAULT, receiverKey = '', queue, isPlacement = false} = options;
  const rules = sessionRules(kind);
  if (!checkCamera(p, c) || !readyForView(p, kind !== 'red')) return;
  const edit = rules.input === 'angle';
  const capture = rules.input === 'none';
  const watching = rules.input === 'view';
  const hidePlayer = options.hidePlayer ?? (edit || capture);
  if (watching && !prepareReturnRemote(p, msg)) return;
  const receiverProgram = watching && options.settings?.program?.enabled ? getReceiverProgram(settings) : undefined;
  const delay = !watching ? 0 : receiverProgram ? openingExitDelay(receiverProgram) : DEFAULT_EXIT_DELAY;
  const patrol = Array.isArray(queue) && queue.length >= 2 && (settings.multiView !== false);
  const intervalSec = Math.max(1, Math.round(Number(settings.interval ?? 5)));
  const intervalTicks = intervalSec * 20;
  const preview = kind === 'preview' || (kind === 'inspect' && !receiverKey);
  const effect = receiverKey && rules.receiverView ? settings.transition : INSTANT;
  const totalSec = capture
    ? Math.ceil((PREVIEW_MARKER_TICKS + 4) / 20)
    : edit ? 90
    : patrol ? (kind === 'red' && !receiverReturnsOnPowerOff(settings) ? Math.min(360, queue.length * intervalSec) : 120)
    : preview ? 30
    : kind === 'red' && receiverReturnsOnPowerOff(settings) ? 120 : settings.seconds;
  const duration = capture ? (PREVIEW_MARKER_TICKS + 3) : totalSec * 20;
  const ease = effect === SMOOTH ? settings.ease : 0;

  const s = {
    c, kind, settings, receiverKey, effect,
    returnKeys: openingReturnKeys(receiverProgram),
    isPlacement: Boolean(isPlacement || c.needsAngleSave),
    rot: { x: c.pitch, y: c.yaw },
    last: p.getRotation(),
    start: system.currentTick,
    unlockAt: system.currentTick + delay * 20,
    ready: false,
    heldAtEntry: heldViewButtons(p),
    end: system.currentTick + duration,
    queue: patrol ? queue : undefined,
    queueIndex: 0,
    intervalTicks: patrol ? intervalTicks : 0,
    nextSwitchTick: 0,
    switching: false,
  };
  sessions.set(p.id, s);
  try {
    if (hidePlayer) {
      s.framingMovement = startSpectatorFraming(p);
      if (p.getGameMode() !== GameMode.Spectator) throw Error('スペクテイターへの切り替えに失敗しました。');
    } else {
      const lock = (edit || capture) && p.inputPermissions.isPermissionCategoryEnabled(InputPermissionCategory.LateralMovement);
      beginRecovery(p, {camera:true});
      if (lock) lockMovement(p, InputPermissionCategory.LateralMovement);
    }
    if (!edit) bar(p, '§r');
    const enter = () => {
      if (sessions.get(p.id) !== s || s.ending) return;
      try {
        if (!checkCamera(p, c)) { stop(p, ''); return; }
        syncHead(c, s.rot);
        apply(p, c, s.rot, ease);
        if (hidePlayer) s.framingPosition = parkSpectator(p, c);
        s.last = p.getRotation();
        s.ready = true;
        s.heldAtEntry = heldViewButtons(p);
        s.start = system.currentTick;
        s.unlockAt = s.start + delay * 20;
        s.end = s.start + duration + Math.ceil(ease * 20);
        if (patrol) {
          s.nextSwitchTick = s.start + s.intervalTicks + Math.ceil(ease * 20);
        }
        if (edit) {
          if (s.isPlacement) {
            msg(p, `いい角度？ この視点で決めるなら、${eitherViewKey(p)}を押してね。`);
            bar(p, angleGuide(p, true));
          } else {
            msg(p, `${leaveHint(p)}でキャンセルして戻れるよ。`);
            bar(p, `${ANGLE_TITLE}\n${angleGuide(p, false)}`);
          }
        } else if (receiverKey && rules.receiverView && !patrol) {
          const length = kind === 'red' && receiverReturnsOnPowerOff(settings) ? '信号が切れたら戻るよ（最長120秒）。' : `${totalSec}秒たつと、自分の視点に戻るよ。`;
          const earlyReturn = delay >= totalSec || !viewReturnKeys(p,s) ? `その前に戻るときは「${REMOTE_NAME}」を使ってね。`
            : `${delay ? delay + '秒後から、' : ''}${viewReturnKeys(p,s)}でも戻れるよ。`;
          msg(p, `${cameraLabel(c)}の映像だよ。${length} ${earlyReturn}`);
          if (!c.photoCaptured && duration > PREVIEW_MARKER_TICKS) {
            s.statusAfter = s.start + PREVIEW_MARKER_TICKS;
            markCameraView(p, c, sent => markPhotoCaptured(c, sent));
          }
        } else if (capture) {
          s.statusAfter = s.start + PREVIEW_MARKER_TICKS + 2;
          markCameraView(p, c, sent => {
            try { markPhotoCaptured(c, sent); }
            finally { if (sessions.get(p.id) === s) stop(p, ''); }
          });
        } else if (patrol && !c.photoCaptured && s.intervalTicks >= PREVIEW_MARKER_TICKS) {
          s.statusAfter = s.start + PREVIEW_MARKER_TICKS;
          markCameraView(p, c, sent => markPhotoCaptured(c, sent));
        }
      } catch (e) { stop(p, ''); error(p, e); }
    };
    if (effect === FADE) {
      transitionFade(p, s, settings);
      s.end += fadeInTicks(settings);
      system.runTimeout(enter, fadeInTicks(settings));
    } else enter();
    return sessions.get(p.id) === s;
  } catch (e) { stop(p, ''); error(p, e); }
}

export function advancePatrol(player, session) {
  if (!session.queue || session.queue.length < 2 || session.ending || session.switching) return;
  const total = session.queue.length;
  // A timed receiver visits the checked cameras once for each rising edge.
  if (session.kind === 'red' && !receiverReturnsOnPowerOff(session.settings) && session.queueIndex + 1 >= total) {
    endRed(player, session);
    return;
  }

  // Find next valid playable camera in the queue
  let nextIdx = session.queueIndex;
  let nextCam;
  for (let tries = 0; tries < total; tries++) {
    nextIdx = (nextIdx + 1) % total;
    const candidate = playableCamera(player, session.queue[nextIdx]);
    if (candidate) {
      nextCam = candidate;
      break;
    }
  }
  if (!nextCam) {
    stop(player, '表示できるカメラが見つかりませんでした。');
    return;
  }

  const doCut = () => {
    if (sessions.get(player.id) !== session || session.ending) return;
    session.switching = false;
    session.queueIndex = nextIdx;
    session.c = nextCam;
    session.rot = { x: nextCam.pitch, y: nextCam.yaw };
    const ease = session.effect === SMOOTH ? session.settings.ease : 0;
    syncHead(nextCam, session.rot);
    apply(player, nextCam, session.rot, ease);
    session.nextSwitchTick = system.currentTick + session.intervalTicks + Math.ceil(ease * 20);
    if (!nextCam.photoCaptured && session.intervalTicks >= PREVIEW_MARKER_TICKS) {
      session.statusAfter = system.currentTick + PREVIEW_MARKER_TICKS;
      markCameraView(player, nextCam, sent => markPhotoCaptured(nextCam, sent));
    }
    if (session.receiverKey) {
      const rx = rxOwned(player, session.receiverKey);
      if (rx) write(session.receiverKey, { ...rx, lastTarget: nextCam.id });
    }
  };

  if (session.effect === FADE) {
    session.switching = true;
    transitionFade(player, session, session.settings);
    system.runTimeout(() => guardSession(player, session, doCut), fadeInTicks(session.settings));
  } else {
    doCut();
  }
}

export function updateAngle(player, session) {
  const now = player.getRotation();
  const dx = now.x - session.last.x;
  const dy = wrap(now.y - session.last.y);
  session.last = now;
  if (Math.abs(dx) + Math.abs(dy) <= .05) return;
  session.rot.x = clamp(session.rot.x + dx, -85, 85);
  session.rot.y = wrap(session.rot.y + dy);
  syncHead(session.c, session.rot);
  apply(player, session.c, session.rot);
}

export function confirmPlacedCamera(player, selected) {
  const camera = stillOwn(player, selected.k, selected.id);
  if (!camera || !camera.needsAngleSave || !checkCamera(player, camera)) return undefined;
  const saved = saveCameraRotation(selected.k, camera, {x:camera.pitch, y:camera.yaw});
  msg(player, cameraNumber(camera.id) + 'の向きを決定＆撮影したよ。');
  return { ...saved, k: selected.k };
}

// Hide the HUD for the capture window, then return even if the photo record cannot be written.

export function exitWithCapture(player, session, afterCapture, overrideCam = undefined, overrideRot = undefined) {
  if (!session || session.ending || sessions.get(player.id) !== session) return;
  if (!session.ready || !player.isValid) {
    afterCapture();
    return;
  }
  const target = overrideCam ?? session.c;
  const rot = overrideRot ?? session.rot;
  if (!target || player.dimension.id !== target.dim || dist(player.location, lens(target)) > CAMERA_VIEW_RANGE) {
    afterCapture();
    return;
  }
  session.ending = true;
  try {
    if (session.framingPosition) {
      for (const category of session.framingMovement) lockMovement(player, category);
      player.teleport(session.framingPosition, { rotation: player.getRotation() });
    }
    syncHead(target, rot);
    apply(player, target, rot, 0);
    bar(player, '§r');
    markCameraView(player, target, sent => {
      try { markPhotoCaptured(target, sent); }
      finally { guardSession(player, session, afterCapture); }
    });
  } catch {
    afterCapture();
  }
}

// Save the chosen angle before requesting its first thumbnail.

export function saveAngle(player, session) {
  if (!session.ready || session.ending || sessions.get(player.id) !== session) return;
  const current = stillOwn(player, session.c.k, session.c.id);
  if (!current) { stop(player, 'カメラが見つかりません。'); return; }
  const firstSave = Boolean(session.isPlacement || current.needsAngleSave);
  updateAngle(player, session);
  const saved = { ...saveCameraRotation(session.c.k, current, session.rot), k: session.c.k };
  exitWithCapture(player, session, () => {
    stop(player, cameraNumber(current.id) + 'の向きを登録＆撮影したよ。受信機ですぐ見られるよ！');
    if (firstSave && !records(RPFX).some(receiver => receiver.owner === player.id && receiver.dim === current.dim)) {
      msg(player, keyboard(player) ? 'Eキーで持ち物を開いて、次は受信機を置こう。' : '次は、持ち物から受信機を選んで置こう。');
    }
  }, saved, session.rot);
}

// Finalize a new placement. For an existing camera, capture using its saved angle.

export function cancelEdit(player, session) {
  if (!session.ready || session.ending || sessions.get(player.id) !== session) return;
  const current = stillOwn(player, session.c.k, session.c.id);
  if (!current) { stop(player); return; }
  if (session.isPlacement || current.needsAngleSave) {
    saveAngle(player, session);
    return;
  }
  const savedCam = { ...current, k: session.c.k };
  exitWithCapture(player, session, () => stop(player), savedCam, { x: current.pitch, y: current.yaw });
}

// Camera fades and camera presets are independent in Bedrock. Switch at peak
// opacity and keep the session through the reveal so another signal cannot race it.

export function returnUnderFade(player, session, settings, done) {
  session.ending = true;
  const ownsView = () => player.isValid && sessions.get(player.id) === session;
  const start = () => {
    if (!ownsView()) return;
    try {
      transitionFade(player, session, settings);
      const peak = fadeInTicks(settings);
      system.runTimeout(() => guardSession(player, session, () => {
        endCameraPreview(player);
        restore(player);
        const reveal = Math.max(1, session.fadeEnd - system.currentTick);
        system.runTimeout(() => guardSession(player, session, done), reveal);
      }), peak);
    } catch {
      if (ownsView()) done();
    }
  };
  const previous = (session.fadeEnd ?? 0) - system.currentTick;
  if (previous > 0 && session.fadeColor !== (settings.color ?? 0)) {
    system.runTimeout(() => guardSession(player, session, start), previous + 1);
  } else start();
}

export function finishView(player, session, leave, force = false) {
  if (sessions.get(player.id) !== session || (session.ending && !force)) return;
  if (session.effect === FADE) returnUnderFade(player, session, session.settings, leave);
  else leave();
}

export function endRed(player, session) {
  if (!session.queue) {
    finishView(player, session, () => stop(player));
    return;
  }
  exitWithCapture(player, session, () => finishView(player, session, () => stop(player), true));
}
