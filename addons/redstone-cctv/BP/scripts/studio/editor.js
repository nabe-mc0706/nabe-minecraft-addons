import { getReceiverProgram } from '../camera/program.js';
import { displayName } from '../receiver/list.js';
import { autoSelectSoleCamera } from '../receiver/selection.js';
import { readTargets } from '../receiver/targets.js';
import { editWithMac } from './bridge.js';
import { keyboard } from '../ui/input.js';
import { openMakeCodeStudio } from '../ui/makecode-ui.js';

export async function openStudio(player, receiverKey, hooks) {
  if (!hooks.valid()) return 'closed';
  const receiver = autoSelectSoleCamera(player, receiverKey, hooks.readRx(receiverKey));
  if (!receiver) return 'closed';
  const direct = player.getDynamicProperty('cctv:direct_studio');
  const initialProgram = getReceiverProgram(receiver, readTargets(receiverKey, receiver).length);
  const openDragStudio = (p,k,draft,kanji) => editWithMac(p,k,draft,kanji,{...hooks,name:displayName});
  if (direct === true || (direct === undefined && keyboard(player))) {
    const result = await openDragStudio(player,receiverKey,initialProgram,Boolean(player.getDynamicProperty('cctv:kanji')));
    if (result !== 'unavailable' || !hooks.valid()) return result;
  }
  return openMakeCodeStudio(player,receiverKey,{...hooks,openDragStudio,initialProgram});
}
