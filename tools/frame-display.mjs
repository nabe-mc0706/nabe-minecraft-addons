// Each catalog ID is also stored in existing worlds. Append new entries at the end of its table.
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const addon = join(root, 'addons/stacked-frames');
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const catalog = read(join(root, 'tools/frame-display-catalog.json'));
const client = read(join(addon, 'RP/entity/frame.entity.json'))['minecraft:client_entity'].description;
const faces = ['down', 'up', 'north', 'south', 'west', 'east'];
const check = process.argv.includes('--check');

function output(file, content) {
  const path = join(addon, file);
  const previous = readFileSync(path, 'utf8');
  if (typeof content !== 'string') {
    if (JSON.stringify(JSON.parse(previous)) === JSON.stringify(content)) return;
    content = JSON.stringify(content, null, 2) + '\n';
  }
  if (content === previous) return;
  if (check) throw new Error('Display catalog is out of sync with ' + file);
  writeFileSync(path, content);
}

function validateRows(rows, offset = 0) {
  const items = new Set();
  for (const [i, row] of rows.entries()) {
    assert.equal(row.id, offset + i, 'Do not reorder or skip existing display IDs.');
    assert.ok(row.items.length > 0);
    for (const item of row.items) {
      assert.match(item, /^minecraft:[a-zA-Z0-9_.-]+$/);
      assert.ok(!items.has(item), 'Duplicate item ' + item);
      items.add(item);
    }
  }
}

function table(name, rows, asValue) {
  const result = [];
  for (const row of rows) {
    for (const item of row.items) result.push('    [' + JSON.stringify(item) + ', ' + JSON.stringify(asValue(row)) + '],');
  }
  return 'export const ' + name + ' = new Map([\n' + result.join('\n') + '\n]);\n';
}

function controllers(name) {
  const file = 'RP/render_controllers/' + name + '.render_controllers.json';
  const data = read(join(addon, file));
  return { file, data, get: name => data.render_controllers['controller.render.wallframe.' + name].arrays };
}

function aliases(type, values) {
  const [prefix, dict] = type === 'textures' ? ['Texture.', client.textures] : ['Geometry.', client.geometry];
  for (const alias of values) {
    assert.ok(alias.startsWith(prefix) && Object.hasOwn(dict, alias.slice(prefix.length)), 'Unknown client alias ' + alias);
  }
  return values;
}

const {blocks, weapons, sprites, shapes, compounds, heldSprites} = catalog;
const allSprites = [...sprites, ...shapes].sort((a, b) => a.id - b.id);
for (const rows of [blocks, weapons, allSprites, compounds]) validateRows(rows);
for (const r of blocks) {
  assert.equal(r.faces.length, faces.length);
  assert.ok(Number.isInteger(r.shape) && r.shape >= 0 && r.shape <= 2 && typeof r.blend === 'boolean');
}
for (const r of allSprites) assert.ok(Number.isInteger(r.turn) && r.turn >= 0 && r.turn <= 3);
for (const r of compounds) assert.ok(r.layers.length >= 1 && r.layers.length <= 7 && typeof r.blend === 'boolean');
assert.equal(new Set(heldSprites).size, heldSprites.length);
const generation = '// tools/frame-display-catalog.json の表示番号を使います。新しい項目は元の表に追加してください。\n';
output('BP/scripts/block-models.js', generation + table('blockModels', blocks, r => [r.id, r.shape, r.blend]) + '\n' + table('weaponSprites', weapons, r => r.id));
const spriteValue = r => [r.id, r.turn];
output('BP/scripts/item-sprites.js', generation + [table('itemSprites', sprites, spriteValue), table('itemShapes', shapes, spriteValue),
  table('itemCompounds', compounds, r => [r.id, r.layers.length, r.blend]),
  'export const heldSprites = new Set(' + JSON.stringify(heldSprites, null, 2) + ');\n'].join('\n'));

const frame = controllers('frame');
const sprite = controllers('item_sprites');
const compound = controllers('item_compounds');
for (const [i, face] of faces.entries()) {
  frame.get('block.' + face).textures['Array.block_texture_' + face] = aliases('textures', blocks.map(r => r.faces[i]));
}
for (const [kind, group, rows] of [['weapon', frame, weapons], ['sprite', sprite, allSprites]]) {
  const a = group.get(kind);
  a.textures['Array.' + kind + '_textures'] = aliases('textures', rows.map(r => r.texture));
  a.geometries['Array.' + kind + '_geometries'] = aliases('geometries', rows.map(r => r.geometry));
}
for (let i = 0; i < 7; i++) {
  const a = compound.get('compound_' + i);
  const layers = compounds.map(r => r.layers[i] ?? r.layers[0]);
  a.textures['Array.compound_tex_' + i] = aliases('textures', layers.map(([texture]) => texture));
  a.geometries['Array.compound_geo_' + i] = aliases('geometries', layers.map(([, geometry]) => geometry));
}
for (const group of [frame, sprite, compound]) output(group.file, group.data);
const file = 'BP/entities/frame.json';
const entity = read(join(addon, file));
const properties = entity['minecraft:entity'].description.properties;
for (const [name, rows] of [['block_model', blocks], ['weapon', weapons], ['sprite', allSprites], ['compound', compounds]]) {
  properties['wallframe:' + name].range = [0, rows.length - 1];
}
output(file, entity);
