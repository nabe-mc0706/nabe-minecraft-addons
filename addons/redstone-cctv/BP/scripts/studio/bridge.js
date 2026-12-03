import { system } from '@minecraft/server';
import { ModalFormData, uiManager } from '@minecraft/server-ui';
import { requestPrefix, inboxPrefix, receiptPrefix, encodeTransfer, validateReply } from './transfer.js';

// The Mac reads these fields locally. Other clients fall through to the
// in-game block editor if they do not acknowledge the initial handshake.
async function exchange(player, hooks, value, limit = 0) {
  const form = new ModalFormData().title('CCTV Studio Link')
    .textField('', '', {defaultValue:value}).submitButton('送信');
  let expired = false;
  const timer = limit && system.runTimeout(() => {
    expired = true;
    if (hooks.valid()) uiManager.closeAllForms(player);
  },limit);
  try {
    const response = await hooks.show(player,form,hooks.valid);
    if (expired || !response || response.canceled || !hooks.valid()) return undefined;
    return response.formValues?.[0];
  } finally {
    if (timer) system.clearRun(timer);
  }
}

export async function editWithMac(player, receiverKey, program, kanji, hooks) {
  const initial = hooks.readRx(receiverKey);
  if (!initial) return 'closed';
  const revision = JSON.stringify(initial.program);
  if (!initial.program && program.enabled === false) program = {...program,enabled:true};
  const session = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  const cameras = hooks.camerasFn(player).map(c => ({id:c.id,name:hooks.name(c)}));
  const request = {session,program,kanji,protocol:2};
  let code;
  try {
    code = encodeTransfer(requestPrefix,{...request,cameras});
  } catch {
    const used = new Set([...(program.blocks ?? []),...(program.detached ?? [])].map(b => b.cameraId));
    code = encodeTransfer(requestPrefix,{...request,cameras:cameras.filter(c=>used.has(c.id)),cameraOverflow:true});
  }
  if (await exchange(player,hooks,code,100) !== code) return hooks.valid() ? 'unavailable' : 'closed';

  let error = '';
  let attempt = 0;
  while (hooks.valid()) {
    const inbox = encodeTransfer(inboxPrefix,{session,attempt:++attempt,error});
    const reply = await exchange(player,hooks,inbox);
    if (reply === undefined) return 'unchanged';
    try {
      const result = validateReply(reply,session);
      if (result.operation !== 'save') throw Error('編集内容を受け取れませんでした。もう一度保存できます。');
      const rx = hooks.readRx(receiverKey);
      const current = JSON.stringify(rx?.program);
      const requested = JSON.stringify(result.program);
      if (!rx || (current !== revision && current !== requested)) {
        const message = '受信機の設定が変わりました。受信機を開き直してください。';
        await exchange(player,hooks,encodeTransfer(receiptPrefix,{session,ok:false,message}),75);
        return 'unchanged';
      }
      const next = {...rx,program:result.program};
      if (JSON.stringify(next).length > 32767) throw Error('プログラムが長すぎます。ブロックを減らして保存してください。');
      if (current !== requested) hooks.writeRx(receiverKey,next);
      if (JSON.stringify(hooks.readRx(receiverKey)?.program) !== requested) {
        throw Error('受信機から編集内容を読み返せませんでした。');
      }
      player.setDynamicProperty('cctv:kanji',result.kanji);
      player.setDynamicProperty('cctv:direct_studio',true);
    } catch(e) {
      error = reply === inbox ? '受信機に変更が届きませんでした。もう一度保存できます。' : String(e.message ?? e);
      continue;
    }
    hooks.msg(player,'カメラプログラムを保存しました。');
    await exchange(player,hooks,encodeTransfer(receiptPrefix,{session,ok:true}),75);
    return 'saved';
  }
  return 'closed';
}
