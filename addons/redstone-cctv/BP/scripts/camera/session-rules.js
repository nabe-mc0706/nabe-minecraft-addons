// These kinds exist only while a player is using a view. Receiver settings and
// program blocks have separate, persisted formats.
const rules = {
  edit:    { input:'angle',   remote:false, receiverView:false, signalRestart:false, grid:false },
  capture: { input:'none',    remote:false, receiverView:false, signalRestart:false, grid:false },
  preview: { input:'view',    remote:true,  receiverView:false, signalRestart:false, grid:false },
  red:     { input:'view',    remote:true,  receiverView:true,  signalRestart:true,  grid:false },
  pick:    { input:'view',    remote:true,  receiverView:true,  signalRestart:true,  grid:true },
  inspect: { input:'view',    remote:true,  receiverView:true,  signalRestart:false, grid:true },
  program: { input:'program', remote:true,  receiverView:false, signalRestart:true,  grid:false },
};

export function sessionRules(kind) {
  if (!Object.prototype.hasOwnProperty.call(rules, kind)) throw Error('Unknown camera session kind');
  return rules[kind];
}

// Button input and timeouts use the same exit choices. A timed-out patrol ends
// at its current camera. A manual exit from a selection can reopen its grid.
export function directExitAction({kind, queue, receiverKey, isPlacement}, timedOut) {
  switch (kind) {
    case 'capture': return 'stopQuietly';
    case 'edit': return isPlacement ? 'deferAngle' : 'cancelEdit';
    case 'red': return timedOut || (!queue && receiverKey) ? 'endRed' : 'captureAndStop';
    case 'pick':
      if (!queue && (timedOut || receiverKey)) return 'grid';
      return timedOut ? 'captureAndFinish' : 'captureAndGrid';
    case 'inspect':
      return !queue && (timedOut || receiverKey) ? 'finishQuietly' : 'captureAndStopQuietly';
    default: return 'captureAndStop';
  }
}
