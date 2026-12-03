import { system } from '@minecraft/server';
import { ActionFormData, FormCancelationReason } from '@minecraft/server-ui';
import { displayName, promptName } from '../receiver/list.js';
import { error, forms, msg, sessions } from '../runtime/state.js';
import { CAM, blockStatus, read, write } from '../storage/records.js';

export const TAG_EDITOR_FORM = '§r§0§9§0§r';

export const ICON='textures/ui/cctv/icons/camera', RXICON='textures/ui/cctv/icons/receiver';

export function open(p,fn){
  const id=p.id;
  if(forms.has(id)||sessions.has(id))return;
  const token=Symbol();
  forms.set(id,token);
  system.run(async()=>{try{if(forms.get(id)===token)await fn()}catch(e){if(p.isValid)error(p,e)}finally{if(forms.get(id)===token)forms.delete(id)}});
}

export const af=(title,body)=>new ActionFormData().title(title).body(body);

export async function choose(p,f){const a=await f.show(p);return a.canceled?-1:a.selection??-1}

export async function values(p,f){const a=await f.show(p);return a.canceled?undefined:a.formValues}

export const slide=(f,label,min,max,step,def)=>f.slider(label,min,max,{valueStep:step,defaultValue:def});

export function cameraNumber(id) { return 'カメラ' + String(id).padStart(2, '0'); }

export function shortCameraTitle(camera) {
  const name = displayName(camera);
  const clipped = Array.from(name).slice(0, 6).join('');
  return clipped === '防犯カメラ' ? cameraNumber(camera.id) : `${cameraNumber(camera.id)} ${clipped}`;
}

export async function showReady(player, form, valid = () => true) {
  for (let attempt=0; attempt<12 && valid(); attempt++) {
    const response = await form.show(player);
    if (!response.canceled || response.cancelationReason !== FormCancelationReason.UserBusy) return response;
    await system.waitTicks(1);
  }
}

export async function editName(player, camera, valid) {
  const name = await promptName(player, camera, (p,form)=>showReady(p,form,valid));
  if (name === undefined || !valid()) return;
  const current = read(camera.k);
  if (current?.id !== camera.id || current.owner !== player.id || current.dim !== player.dimension.id || blockStatus(current,CAM) === false) return;
  if (name !== displayName(current)) {
    write(camera.k, {...current, name, nameCustomized:true});
    msg(player, '名前を「' + name + '」にしたよ。');
  }
}
