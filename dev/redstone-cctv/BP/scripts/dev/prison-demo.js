import { world, system } from '@minecraft/server';

const marker = 'cctv_cell_demo';
const cameraPos = {x:3,y:-56,z:4};
const receiverPos = {x:0,y:-58,z:0};
const spawnPos = {x:1.95,y:-59,z:-3.40};
const direction = {x:7,y:6.6};

export function registerPrisonDemo({DEFAULT,checkCapture,syncHead,write,read,reserveCameraId,saveTargets}) {
  world.afterEvents.playerSpawn.subscribe(({player,initialSpawn}) => {
    if (!initialSpawn || !world.scoreboard.getObjective(marker)) return;
    let tries = 0;
    const waiting = system.runInterval(() => {
      if (++tries > 80 || !player.isValid) {system.clearRun(waiting);return;}
      const setup = world.scoreboard.getObjective(marker);
      if (!setup || setup.getScore('ready') !== 1 || world.getDynamicProperty('cctv:cell_demo_claimed')) {
        system.clearRun(waiting);return;
      }
      const dim=world.getDimension('overworld');
      let cameraBlock, receiverBlock;
      try {cameraBlock=dim.getBlock(cameraPos);receiverBlock=dim.getBlock(receiverPos);}catch{return;}
      if (!cameraBlock || !receiverBlock) return;
      system.clearRun(waiting);
      if (cameraBlock.typeId !== 'cctv:camera' || receiverBlock.typeId !== 'cctv:receiver') return;
      const cameraKey='cctv:cam:'+dim.id+':3:-56:4', receiverKey='cctv:rx:'+dim.id+':0:-58:0';
      const priorCamera=read(cameraKey),priorReceiver=read(receiverKey);
      if ((priorCamera&&priorCamera.owner!==player.id)||(priorReceiver&&priorReceiver.owner!==player.id)) return;
      const id=priorCamera?.id??reserveCameraId();
      const camera=priorCamera??{id,owner:player.id,dim:dim.id,pos:cameraPos,name:'独房',dir:'south',mountFace:'south',pitch:24,yaw:31};
      if (!priorCamera) {
        const seq=(Number(world.getDynamicProperty('cctv:last_capture_check'))||0)+1;
        camera.captureCheck=checkCapture(camera,{x:camera.pitch,y:camera.yaw},seq);
        world.setDynamicProperty('cctv:last_capture_check',seq);
        write(cameraKey,camera);
      }
      const receiver=priorReceiver??{...DEFAULT,owner:player.id,dim:dim.id,pos:receiverPos,
        cameraId:0,seconds:6,transition:1,color:0,fadeIn:0.6,hold:0.35,fadeOut:0.65};
      if (!priorReceiver) write(receiverKey,receiver);
      saveTargets(receiverKey,receiver,[id],write);
      syncHead({...camera,k:cameraKey});
      player.teleport(spawnPos,{dimension:dim,rotation:direction});
      player.setSpawnPoint({dimension:dim,...spawnPos});
      world.setDynamicProperty('cctv:cell_demo_claimed',true);
    },3);
  });
}
