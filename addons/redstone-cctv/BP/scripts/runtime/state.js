

export const sessions=new Map(), forms=new Map();

export const msg=(p,t)=>{try{p.sendMessage(`§7【防犯カメラ】§r ${t}`)}catch{}};

export const bar=(p,t)=>{try{p.onScreenDisplay.setActionBar(t)}catch{}};

export const sfx=(p,id,volume=0.7,pitch=1.0)=>{try{p.playSound(id,{volume,pitch})}catch{}};

export const error=(p,e)=>{console.warn(`[防犯カメラ] ${String(e)}`); if(p)msg(p,'うまくいきませんでした。もう一度試してね。')};

export function safe(fn, player) {
  try {
    const result = fn();
    if (result && typeof result.catch === 'function') return result.catch(failure => error(player, failure));
    return result;
  } catch (failure) { error(player, failure); }
}
