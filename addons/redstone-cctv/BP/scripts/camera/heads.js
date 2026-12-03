import { system, world } from '@minecraft/server';
import { cameraFinish, cameraMount } from './appearance.js';
import { clamp, dist, wrap } from './geometry.js';
import { error, sessions } from '../runtime/state.js';
import { CAM, PFX, blockStatus, read, records } from '../storage/records.js';

const HEAD='cctv:camera_head', HEAD_KEY='cctv:head_key';

function headLocation(c){return {x:c.pos.x+.5,y:c.pos.y,z:c.pos.z+.5}}

function headKey(c){return c.k??`${PFX}${c.dim}:${c.pos.x}:${c.pos.y}:${c.pos.z}`}

function findHeads(c){return world.getDimension(c.dim).getEntities({type:HEAD,location:headLocation(c),maxDistance:1.5}).filter(e=>e.getDynamicProperty(HEAD_KEY)===headKey(c))}

function setArticulated(block, enabled) {
  if (block.permutation.getState('cctv:articulated') !== enabled) {
    block.setPermutation(block.permutation.withState('cctv:articulated', enabled));
  }
}

export function syncHead(c,rot={x:c.pitch,y:c.yaw},repair=false){
  let dim,block;
  try{dim=world.getDimension(c.dim);block=dim.getBlock(c.pos)}catch{return false}
  if(block?.typeId!==CAM)return false;
  const at=headLocation(c);
  let head,stage='find heads';
  try{
    const existing=findHeads(c);
    const design=cameraFinish(c);
    if(design.id==='transparent'){
      stage='hide camera model';
      setArticulated(block,true);
      for(const model of existing)model.remove();
      return true;
    }
    head=existing.shift();
    for(const extra of existing)extra.remove();
    if(!head){
      stage='spawn head';
      head=dim.spawnEntity(HEAD,at,{initialRotation:0,initialPersistence:true});
      head.setDynamicProperty(HEAD_KEY,headKey(c));
    }
    stage='align head to base';
    const rotation=head.getRotation();
    if(dist(head.location,at)>.02)head.teleport(at,{rotation:{x:0,y:0},keepVelocity:false});
    else if(Math.abs(rotation.x)>.01||Math.abs(wrap(rotation.y))>.01)head.setRotation({x:0,y:0});

    stage='update optical angles';
    const angles = Object.entries({ 'cctv:yaw': wrap(rot.y), 'cctv:pitch': clamp(rot.x, -85, 85) });
    for(const [property,angle] of angles){
      const current=repair?head.getProperty(property):undefined;
      if(typeof current!=='number'||Math.abs(current-angle)>=.01)head.setProperty(property,angle);
    }
    stage='update mounting and design';
    const mount=cameraMount(block,c.mountFace);
    const mounting = { 'cctv:mount': mount.style, 'cctv:mount_yaw': mount.yaw, 'cctv:design': design.index };
    for (const [property, value] of Object.entries(mounting)) {
      if(head.getProperty(property)!==value)head.setProperty(property,value);
    }
    setArticulated(block,true);
    return true;
  }catch(e){
    console.warn(`[防犯カメラの向き] カメラ${c.id}: ${stage}: ${String(e)}`);
    try{head?.remove()}catch{}
    if(cameraFinish(c).id!=='transparent')try{setArticulated(block,false)}catch{}
    return false;
  }
}

export function removeHeads(c){try{for(const head of findHeads(c))head.remove()}catch{}}

let repairingHeads = false;

function* refreshHeads() {
  try {
    const cameras = records(PFX);
    const editing = new Map([...sessions.values()].filter(s => s.kind === 'edit').map(s => [s.c.k, s]));
    const dimensions = new Set(['minecraft:overworld','minecraft:nether','minecraft:the_end']);
    for (const camera of cameras) {
      const latest = read(camera.k);
      if (latest?.id !== camera.id) continue;
      const session = editing.get(camera.k);
      const angles = session && sessions.get(camera.owner) === session ? session.rot : {x:latest.pitch,y:latest.yaw};
      syncHead({...latest,k:camera.k},angles,true);
      dimensions.add(camera.dim);
      yield;
    }
    for (const id of dimensions) {
      try {
        for (const entity of world.getDimension(id).getEntities({type:HEAD})) {
          let camera;
          const parent = entity.getDynamicProperty(HEAD_KEY);
          if (typeof parent !== 'string' || !parent.startsWith(PFX)) { entity.remove(); yield; continue; }
          try { camera = read(parent); }
          catch { yield; continue; } // Leave a newer or unreadable camera's head alone.
          if (!camera || camera.dim !== id || blockStatus(camera,CAM) === false) entity.remove();
          yield;
        }
      } catch {}
    }
  } catch (failure) {
    error(undefined,failure);
  } finally {
    repairingHeads = false;
  }
}

export function repairCameraHeads() {
  if (repairingHeads) return;
  repairingHeads = true;
  system.runJob(refreshHeads());
}
