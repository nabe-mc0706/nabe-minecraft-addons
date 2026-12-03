

export const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));

export const wrap=v=>((v+180)%360+360)%360-180;

export const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);

export const pos=b=>({x:b.location.x,y:b.location.y,z:b.location.z});

// Optical axis: yaw 0 = +Z, yaw -90 = +X; pitch +90 = down.

export function pivot(c){return {x:c.pos.x+.5,y:c.pos.y+9.5/16,z:c.pos.z+.5}}

export function forward(rot){const x=rot.x*Math.PI/180,y=rot.y*Math.PI/180;return {x:-Math.sin(y)*Math.cos(x),y:-Math.sin(x),z:Math.cos(y)*Math.cos(x)}}

// Distances are in blocks. Viewing checks use the lens, while the receiver
// listens for players around the receiver block itself.
export const CAMERA_VIEW_RANGE = 48;
export const RECEIVER_POWER_RANGE = 24;
export const LENS_OFFSET = .56;

export function lens(c,rot={x:c.pitch,y:c.yaw},offset=LENS_OFFSET){const p=pivot(c),d=forward(rot);return {x:p.x+offset*d.x,y:p.y+offset*d.y,z:p.z+offset*d.z}}

export function lookAt(a,b){const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z; return {x:clamp(-Math.atan2(y,Math.hypot(x,z))*180/Math.PI,-85,85),y:wrap(-Math.atan2(x,z)*180/Math.PI)}}
