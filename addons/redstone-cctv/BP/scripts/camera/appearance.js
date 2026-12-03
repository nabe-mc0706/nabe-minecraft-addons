export const CAMERA_DESIGNS = [
  { id: 'white', index: 0, num: '01', label: 'クラシック白', detail: '石英・鉄の標準監視カメラ', cubes: 12, glow: '赤LED発光' },
  { id: 'black', index: 1, num: '02', label: 'クラシック黒', detail: '深層岩マットブラック仕様', cubes: 12, glow: '赤LED発光' },
  { id: 'compact_cube', index: 2, num: '03', label: 'コンパクト角型', detail: '最小キューブ・省スペース設計', cubes: 9, glow: '赤LED発光' },
  { id: 'dome', index: 3, num: '04', label: 'ドーム型', detail: '天井・壁・床 全方向スモーク球体', cubes: 9, glow: '赤LED発光' },
  { id: 'iron_armored', index: 4, num: '05', label: '重装甲アイアン', detail: '鉄リベット帯・通気口・堅牢関節', cubes: 16, glow: '赤LED発光' },
  { id: 'ptz_turret', index: 5, num: '06', label: 'PTZ 回転台座', detail: 'ヨー連動U字ヨーク・回転台座', cubes: 16, glow: '各部赤LED発光' },
  { id: 'cyber_neon', index: 6, num: '07', label: 'サイバーネオン', detail: '近未来ホワイト装甲・発光シアン', cubes: 14, glow: 'シアンネオン発光' },
  { id: 'copper_steampunk', index: 7, num: '08', label: 'スチームパンク銅', detail: '酸化銅・真鍮歯車・赤石発光灯', cubes: 17, glow: '赤石ランプ発光' },
  { id: 'retro_beige', index: 8, num: '09', label: 'レトロベージュ', detail: '80年代アイボリー・配線ケーブル付', cubes: 18, glow: '赤LED発光' },
  { id: 'bear_mascot', index: 9, num: '10', label: 'クマ耳マスコット', detail: '暖色発光みみ・かわいい拠点向け', cubes: 15, glow: 'クマ耳＆赤LED発光' },
  { id: 'wood_craft', index: 10, num: '11', label: '木製クラフト', detail: 'オーク＆トウヒ木材・建築馴染み', cubes: 13, glow: '赤LED発光' },
  { id: 'transparent', index: -1, num: '12', label: '完全に透明', detail: 'カメラ本体を完全非表示（隠し設置）', cubes: 0, glow: '描画負荷 0' },
];

export const CAMERA_FINISHES = CAMERA_DESIGNS;

export function cameraFinish(camera) {
  return CAMERA_DESIGNS.find(design => design.id === camera?.finish) ?? CAMERA_DESIGNS[0];
}

// The recorded face is the outward face of the supporting block.
const SURFACES = new Map([
  ['up', { offset: { x: 0, y: -1, z: 0 }, style: 'floor', yaw: 0 }],
  ['down', { offset: { x: 0, y: 1, z: 0 }, style: 'ceiling', yaw: 0 }],
  ['north', { offset: { x: 0, y: 0, z: 1 }, style: 'wall', yaw: 180 }],
  ['south', { offset: { x: 0, y: 0, z: -1 }, style: 'wall', yaw: 0 }],
  ['east', { offset: { x: -1, y: 0, z: 0 }, style: 'wall', yaw: -90 }],
  ['west', { offset: { x: 1, y: 0, z: 0 }, style: 'wall', yaw: 90 }],
]);
const NO_SUPPORT = { style: 'free', yaw: 0 };

function hasSupport(block, surface) {
  try {
    const adjacent = block.offset(surface.offset);
    return adjacent && adjacent.typeId !== block.typeId && !adjacent.isAir && !adjacent.isLiquid &&
      adjacent.isSolid !== false;
  } catch {
    return false;
  }
}

export function cameraMount(block, placedFace) {
  const preferred = SURFACES.get(placedFace);
  if (preferred && hasSupport(block, preferred)) return preferred;

  for (const surface of SURFACES.values()) {
    if (surface !== preferred && hasSupport(block, surface)) return surface;
  }
  return NO_SUPPORT;
}
