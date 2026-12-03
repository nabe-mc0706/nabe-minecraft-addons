import { ItemStack, world } from '@minecraft/server';

export const RETURN_REMOTE = 'cctv:return_remote';
export const REMOTE_NAME = '視点を戻すリモコン';
const remoteLore = ['カメラを見ているときに使うと、自分の視点に戻れます。', 'ジャンプやしゃがみの待ち時間中も使えます。'];

// Also label remotes acquired by crafting, creative inventory, or a command.
world.afterEvents.playerInventoryItemChange.subscribe(({itemStack, player}) => {
  if (itemStack?.typeId !== RETURN_REMOTE || itemStack.getLore().length) return;
  const bag = player.getComponent('minecraft:inventory')?.container;
  if (!bag) return;
  for (let i = 0; i < bag.size; i++) {
    const slot = bag.getSlot(i);
    if (slot.hasItem() && slot.typeId === RETURN_REMOTE && !slot.getLore().length) slot.setLore(remoteLore);
  }
}, {includeItems:[RETURN_REMOTE]});

// Keep the remote reachable during a shot without replacing anyone's belongings.
export function prepareReturnRemote(player, tell) {
  const bag = player.getComponent('minecraft:inventory')?.container;
  if (!bag) {
    tell(player, '持ち物を開ける状態になってから、もう一度カメラを見てね。');
    return false;
  }
  let remoteSlot = -1;
  let emptySlot = -1;
  let movableSlot = -1;
  for (let i = 0; i < bag.size; i++) {
    const item = bag.getItem(i);
    if (item?.typeId === RETURN_REMOTE) { remoteSlot = i; break; }
    if (!item && emptySlot < 0) emptySlot = i;
    if (i < 9 && item?.lockMode !== 'slot' && (movableSlot < 0 || movableSlot === player.selectedSlotIndex)) movableSlot = i;
  }
  if (remoteSlot >= 0 && remoteSlot < 9) return true;
  const source = remoteSlot < 0 ? emptySlot : remoteSlot;
  const hotbar = source < 9 ? source : (emptySlot >= 0 && emptySlot < 9 ? emptySlot : movableSlot);
  if (hotbar < 0) {
    tell(player, 'カメラを見る準備だよ。「視点を戻すリモコン」を入れられるよう、手元の持ち物を1枠空けてね。');
    return false;
  }
  try {
    if (remoteSlot < 0) {
      const remote = new ItemStack(RETURN_REMOTE, 1);
      remote.setLore(remoteLore);
      bag.setItem(source, remote);
    }
    if (source !== hotbar) bag.swapItems(source, hotbar, bag);
  } catch (error) {
    console.warn('[CCTV] リモコンを手元に用意できませんでした。' + String(error));
    tell(player, '手元にリモコンを置けなかったよ。持ち物の下の列に1枠空けて、もう一度試してね。');
    return false;
  }
  tell(player, `手元の${hotbar + 1}番に「${REMOTE_NAME}」を用意したよ。選んで使うと、いつでも自分の視点に戻れるよ。`);
  return true;
}
