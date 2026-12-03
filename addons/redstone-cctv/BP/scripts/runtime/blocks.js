import { world } from '@minecraft/server';
import { CAPTURE_SEQUENCE, checkCapture, nextCaptureSequence } from '../camera/capture.js';
import { lookAt, pivot, pos } from '../camera/geometry.js';
import { removeHeads, syncHead } from '../camera/heads.js';
import { cameraMenu } from '../camera/menu.js';
import { runCameraProgram } from '../camera/playback.js';
import { begin, returnWithRemote, stop } from '../camera/session.js';
import { selectCamera } from '../receiver/monitor.js';
import { onPower } from '../receiver/redstone.js';
import { autoSelectSoleCamera } from '../receiver/selection.js';
import { DEFAULT } from '../receiver/settings.js';
import { removeTargets } from '../receiver/targets.js';
import { forms, msg, safe, sessions, sfx } from './state.js';
import {
  CAM, PFX, RPFX, RX, blockStatus, cameraList, key, read, records, reserveCameraId, rxOwned, write,
} from '../storage/records.js';
import { openStudio } from '../studio/editor.js';
import { cameraNumber, open, showReady } from '../ui/forms.js';

function setupCamera(b,p,fresh=false){const k=key(PFX,b);let old=read(k);if(old&&!fresh){if(old.owner===p.id)begin(p,{k,...old},'edit');return}
  const id = reserveCameraId();
  if (old) removeAt(b);
  const dir=b.permutation.getState('minecraft:cardinal_direction')??'north';
  const mountFace=fresh?b.permutation.getState('minecraft:block_face'):undefined;
  const c={id,name:String(id),owner:p.id,dim:b.dimension.id,pos:pos(b),dir,mountFace,pitch:15,yaw:0,needsAngleSave:true};
  const r=lookAt(pivot(c),p.getHeadLocation());
  c.pitch=r.x;c.yaw=r.y;
  const sequence = nextCaptureSequence();
  world.setDynamicProperty(CAPTURE_SEQUENCE, sequence);
  c.captureCheck = checkCapture(c, r, sequence);
  write(k,c);
  syncHead({...c,k});
  begin(p, { ...c, k }, 'edit', DEFAULT, '', undefined, true);
}

function setupReceiver(block, player, fresh = false) {
  const receiverKey = key(RPFX, block);
  if (fresh && read(receiverKey)) removeAt(block);
  if (!read(receiverKey)) write(receiverKey, {...DEFAULT, owner:player.id, dim:block.dimension.id, pos:pos(block)});
  const receiver = autoSelectSoleCamera(player, receiverKey, read(receiverKey));
  if (!fresh) return;
  if (receiver.cameraId > 0) {
    msg(player, `${cameraNumber(receiver.cameraId)}につないだよ。レッドストーン信号を送ると、${receiver.seconds}秒間映るよ。`);
  } else if (cameraList(player).length) {
    msg(player, '映したいカメラを選んで「選択を保存」を押してね。');
    open(player, () => selectCamera(player, receiverKey));
  } else {
    msg(player, '次に防犯カメラを置いて、映したい向きを決めよう。');
  }
}

function removeAt(b){const ck=key(PFX,b),rk=key(RPFX,b);const c=read(ck);if(c){removeHeads({...c,k:ck});write(ck,undefined);for(const p of world.getAllPlayers()){const s=sessions.get(p.id);if(s?.c?.id===c.id)stop(p,'カメラが破壊されました。')}}const r=read(rk);if(r){write(rk,undefined);removeTargets(rk,r);for(const p of world.getAllPlayers()){if(sessions.get(p.id)?.receiverKey===rk)stop(p,'受信機が破壊されました。')}}}

/** @param {import('@minecraft/server').StartupEvent} event */
export function registerComponents({blockComponentRegistry,itemComponentRegistry}) {
  itemComponentRegistry.registerCustomComponent('cctv:return_view', {
    onUse({source}) { returnWithRemote(source); },
    onUseOn({source}) { returnWithRemote(source); },
  });
  blockComponentRegistry.registerCustomComponent('cctv:camera_interact',{onPlayerInteract({block,player}){if(player){const k=key(PFX,block);open(player,async()=>{if(!read(k)){setupCamera(block,player);return}await cameraMenu(player,k)})}}});
  blockComponentRegistry.registerCustomComponent('cctv:receiver_interact', {
    onPlayerInteract({block, player}) {
      if (!player) return;
      const receiverKey = key(RPFX, block);
      const openCode = player.isSneaking;
      open(player, async () => {
        if (!read(receiverKey)) setupReceiver(block, player);
        if (read(receiverKey)?.owner !== player.id) {
          msg(player, 'この受信機は置いた人が操作できるよ。自分のカメラと受信機を置いてね。');
          return;
        }
        if (openCode) {
          const token = forms.get(player.id);
          const outcome = await openStudio(player, receiverKey, {
            readRx: k => rxOwned(player, k),
            writeRx: (k, v) => write(k, v),
            camerasFn: p => cameraList(p),
            show: (p, f, v) => showReady(p, f, v),
            valid: () => player.isValid && forms.get(player.id) === token && Boolean(rxOwned(player, receiverKey)),
            sfx,
            msg,
            runTestProgram: async (p, rk, prog) => { await runCameraProgram(p, rk, prog, true); },
          });
          if (outcome !== 'back') return;
        }
        await selectCamera(player, receiverKey);
      });
    },
    onRedstoneUpdate(event) { safe(() => onPower(event)); },
    onTick({block}) {
      safe(() => {
        if (block.permutation.getState('cctv:powered') && block.getRedstonePower() === 0) {
          onPower({block, powerLevel: 0, previousPowerLevel: 1});
        }
      });
    },
  });
}

/** @param {import('@minecraft/server').PlayerPlaceBlockAfterEvent} event */
export function handleBlockPlacement({block, player}) {
  safe(() => {
    if (block.typeId === CAM) setupCamera(block, player, true);
    else if (block.typeId === RX) setupReceiver(block, player, true);
  }, player);
}

/** @param {import('@minecraft/server').PlayerBreakBlockAfterEvent} event */
export function handleBlockBreak({block, brokenBlockPermutation}) {
  const type = brokenBlockPermutation.type.id;
  if (type === CAM || type === RX) safe(() => removeAt(block));
}

export function pruneRemovedBlocks() {
  safe(() => {
    for (const camera of records(PFX)) {
      if (blockStatus(camera, CAM) === false) write(camera.k, undefined);
    }
    for (const receiver of records(RPFX)) {
      if (blockStatus(receiver, RX) !== false) continue;
      write(receiver.k, undefined);
      removeTargets(receiver.k, receiver);
    }
  });
}
