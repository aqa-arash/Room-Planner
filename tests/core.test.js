import test from 'node:test';
import assert from 'node:assert/strict';
import { rectangleRoom, findRooms, wallGeometry, addWall, setWallLength, wallLength, opening, freeOffset, nearestOffset } from '../src/core/walls.js';
import { context, blocker, issues, slide, place, swingBlocker, rotateTo, resize } from '../src/core/collision.js';
import { createItem, toggleFold, itemBounds, setBoundsPosition } from '../src/core/items.js';
import { CATALOG } from '../src/core/catalog.js';
import { signedArea } from '../src/core/geometry.js';
import * as schema from '../src/core/schema.js';
import { sampleDesign } from '../src/core/sample.js';
import { fromCSV, fromJSON, fromMesh, parseOBJ, parseSTL } from '../src/io/importers.js';

const make = (key) => createItem(CATALOG.find((c) => c.key === key));
const design = (w = 400, d = 300) => ({ id: 'a', name: 't', room: rectangleRoom(w, d, 10), items: [] });
const at = (f, x, y) => (setBoundsPosition(f, x, y), f);

test('rectangle gives one room with inside dimensions and outward walls', () => {
  const room = rectangleRoom(400, 300, 10);
  assert.equal(findRooms(room.walls).length, 1);
  assert.equal(signedArea(findRooms(room.walls)[0].polygon), 400 * 300);
  for (const s of wallGeometry(room.walls).shapes) {
    for (const [x, y] of s.quad) assert.ok(x <= 0 || x >= 400 || y <= 0 || y >= 300);
  }
});

test('walls drawn in either direction and partitions form rooms', () => {
  const room = { ceiling: 250, walls: [], openings: [] };
  const pts = [[0, 0], [0, 300], [400, 300], [400, 0]];
  pts.forEach((p, i) => addWall(room, p, pts[(i + 1) % 4], 10));
  assert.equal(findRooms(room.walls).length, 1);
  addWall(room, [200, 0], [200, 300], 10);
  assert.equal(findRooms(room.walls).length, 2);
  assert.equal(room.walls.length, 7);
});

test('setting a length keeps the rectangle square', () => {
  const room = rectangleRoom(400, 300);
  setWallLength(room, room.walls[0], 500);
  assert.deepEqual(room.walls.map(wallLength), [500, 300, 500, 300]);
  setWallLength(room, room.walls[0], 250);
  assert.deepEqual(room.walls.map(wallLength), [250, 300, 250, 300]);
});

test('walls and furniture block movement; sliding stops at contact', () => {
  const d = design(), a = at(make('wardrobe'), 0, 0), b = at(make('wardrobe'), 250, 0);
  d.items.push(a, b);
  slide(context(d), a, a.x + 500, a.y);
  assert.ok(itemBounds(a).x + a.w <= 250.01 && itemBounds(a).x + a.w > 249);
  slide(context(d), a, a.x, a.y - 100);
  assert.ok(itemBounds(a).y >= -0.01);
  assert.equal(blocker(context(d), a), null);
});

test('warnings: ceiling, door swing, radiator, outside', () => {
  const d = design();
  d.room.openings.push(opening('door', d.room.walls[2], 0));
  const tall = at(make('pantry'), 320, 230);
  tall.h = 300;
  const radiator = at(make('radiator'), 0, 0), sofa = at(make('sofa'), 0, 0), lost = at(make('chair'), 900, 900);
  d.items.push(tall, radiator, sofa, lost);
  const map = issues(context(d));
  assert.ok(map.get(tall.id).includes('Ceiling') && map.get(tall.id).includes('Door swing'));
  assert.ok(map.get(sofa.id).includes('Radiator'));
  assert.ok(map.get(lost.id).includes('Outside the room'));
});

test('cabinet door swing detects obstacles', () => {
  const d = design(), cab = at(make('base-2'), 100, 0), table = at(make('dining-table'), 100, 70);
  d.items.push(cab, table);
  assert.equal(swingBlocker(context(d), cab, 0), 'Dining table');
});

test('fold keeps the back edge in place at every angle', () => {
  for (const rot of [0, 90, 180, 270]) {
    const f = make('sofabed');
    Object.assign(f, { x: 200, y: 200, rot });
    const before = itemBounds(f);
    toggleFold(f);
    const after = itemBounds(f);
    const back = (b) => ({ 0: b.y, 90: b.x + b.w, 180: b.y + b.d, 270: b.x })[rot];
    assert.equal(Math.round(back(after)), Math.round(back(before)));
    toggleFold(f);
    assert.deepEqual([f.x, f.y, f.d], [200, 200, 90]);
  }
});

test('placement finds free space and gives up when full', () => {
  const d = design(200, 200);
  const bed = make('bed-double');
  assert.ok(place(context(d), bed));
  d.items.push(bed);
  assert.equal(place(context(d), make('bed-double')), false);
});

test('project round-trips and rejects bad input', () => {
  const sample = sampleDesign();
  const p = { format: schema.FORMAT, activeId: sample.id, designs: [sample], custom: [] };
  const back = schema.project(JSON.parse(JSON.stringify(p)));
  assert.equal(back.designs[0].items.length, sample.items.length);
  assert.equal(issues(context(back.designs[0])).size, 0, JSON.stringify([...issues(context(back.designs[0]))]));
  assert.throws(() => schema.project({ format: 'x' }));
  assert.throws(() => schema.project({ ...p, designs: [{ ...sample, items: [{ ...sample.items[0], w: -1 }] }] }));
});

test('furniture import: CSV, JSON, OBJ, ASCII and binary STL', () => {
  const [shelf] = fromCSV('name,width,depth,height,elevation,color,shape\r\n"Shelf, tall",80,30,180,,#aabbcc,shelves\r\n');
  assert.deepEqual([shelf.name, shelf.w, shelf.z, shelf.color], ['Shelf, tall', 80, 0, 'aabbcc']);
  assert.equal(fromJSON('{"name":"Box","width":10,"depth":20,"height":30}')[0].d, 20);
  assert.throws(() => fromCSV('name,width\nx,5'));
  const obj = parseOBJ('v 0 0 0\nv 1000 0 0\nv 1000 0 500\nv 0 200 0\nf 1 2 3 4\n');
  assert.equal(obj.length, 2);
  const model = fromMesh('m', obj, { unit: 'mm', up: 'z' });
  assert.deepEqual([model.w, model.d, model.h], [100, 20, 50]);
  const ascii = new TextEncoder().encode('solid a\nvertex 0 0 0\nvertex 10 0 0\nvertex 0 10 10\nendsolid').buffer;
  assert.equal(parseSTL(ascii).length, 1);
  const binary = new ArrayBuffer(134);
  new DataView(binary).setUint32(80, 1, true);
  assert.equal(parseSTL(binary).length, 1);
});

test('a radiator stands against a wall under the window', () => {
  const d = design();
  d.room.openings.push(opening('window', d.room.walls[1], 90));
  const r = make('radiator');
  assert.ok(place(context(d), r));
  const b = itemBounds(r);
  assert.ok(Math.abs(b.x + b.w - 400) < 1 && Math.abs(b.w - 10) < 0.1, JSON.stringify(b));
});

test('an item against a wall is eased out to rotate, or stays put', () => {
  const d = design(), sofa = at(make('sofa'), 0, 0);
  d.items.push(sofa);
  assert.equal(rotateTo(context(d), sofa, 45), null);
  assert.equal(blocker(context(d), sofa), null);
  const narrow = design(400, 100), s = at(make('sofa'), 0, 0);
  narrow.items.push(s);
  const before = [s.x, s.y, s.rot];
  assert.equal(rotateTo(context(narrow), s, 90), 'a wall');
  assert.deepEqual([s.x, s.y, s.rot], before);
});

test('corner resize keeps the opposite corner fixed and stops at walls', () => {
  const d = design(), f = at(make('desk'), 100, 100);
  d.items.push(f);
  resize(context(d), f, [100, 100], [1, 1], [260, 190]);
  assert.deepEqual([f.w, f.d, itemBounds(f).x, itemBounds(f).y], [160, 90, 100, 100]);
  resize(context(d), f, [100, 100], [1, 1], [900, 190]);
  assert.ok(f.w > 299 && f.w <= 300.1, String(f.w));
  f.rot = 90;
  Object.assign(f, { x: 200, y: 150, w: 100, d: 50 });
  resize(context(d), f, [225, 100], [1, 1], [165, 220]);
  assert.deepEqual([f.w, f.d], [120, 60]);
});

test('a turned item cannot be dragged through a wall', () => {
  for (const rot of [0, 15, 45, 110]) {
    const d = design(450, 380), f = make('sofa');
    Object.assign(f, { x: 220, y: 200, rot });
    d.items.push(f);
    for (let i = 1; i <= 40; i++) slide(context(d), f, 220 + i * 8, 200);
    const b = itemBounds(f);
    assert.ok(b.x + b.w <= 450.2, `${rot}: ${b.x + b.w}`);
  }
});

test('overlapping furniture does not unlock walls, and a stray item can come back', () => {
  const d = design(450, 380), sofa = at(make('sofa'), 100, 100), chair = at(make('dining-table'), 120, 110);
  d.items.push(sofa, chair);
  for (let i = 1; i <= 60; i++) slide(context(d), sofa, sofa.x + 10, sofa.y);
  assert.ok(itemBounds(sofa).x + sofa.w <= 450.2);
  Object.assign(sofa, { x: 800, y: 100 });
  slide(context(d), sofa, 220, 250);
  assert.deepEqual([sofa.x, sofa.y], [220, 250]);
});

test('walls split where they cross or touch, so outlines close', () => {
  const room = { ceiling: 250, walls: [], openings: [] };
  addWall(room, [200, 0], [200, 300]);
  addWall(room, [200, 0], [0, 0]);
  addWall(room, [0, 0], [0, 300]);
  addWall(room, [0, 300], [400, 300]);
  assert.equal(findRooms(room.walls).length, 1);
  const cross = rectangleRoom(400, 300);
  addWall(cross, [200, -50], [200, 350]);
  addWall(cross, [-50, 150], [450, 150]);
  assert.equal(findRooms(cross.walls).length, 4);
});

test('a second opening does not land on the first', () => {
  const room = rectangleRoom(400, 300);
  room.openings.push(opening('door', room.walls[0]));
  const offset = freeOffset(room, room.walls[0], 120);
  const door = room.openings[0];
  assert.ok(offset + 120 <= door.offset || offset >= door.offset + door.width);
});

test('furniture passes an inside doorway but never leaves through an outside one', () => {
  const d = design(600, 300);
  addWall(d.room, [300, 0], [300, 300]);
  const divider = d.room.walls.find((w) => w.x1 === 300 && w.x2 === 300);
  d.room.openings.push({ ...opening('door', divider), offset: 100 });
  const chair = at(make('chair'), 150, 0);
  chair.y = 145;
  d.items.push(chair);
  slide(context(d), chair, 450, 145);
  assert.equal(chair.x, 450);
  slide(context(d), chair, 450, 40);
  slide(context(d), chair, 150, 40);
  assert.ok(chair.x > 300, 'the wall beside the doorway stays solid');
  const right = d.room.walls.find((w) => w.x1 === 600 && w.x2 === 600);
  d.room.openings.push({ ...opening('door', right), offset: 100 });
  Object.assign(chair, { x: 450, y: 145 });
  slide(context(d), chair, 800, 145);
  assert.ok(chair.x < 600);
});

test('openings slide past each other without overlapping', () => {
  const room = rectangleRoom(400, 300);
  room.openings.push({ ...opening('door', room.walls[0]), offset: 150 });
  const wall = room.walls[0];
  assert.equal(nearestOffset(room, wall, 60, 160), 90);
  assert.equal(nearestOffset(room, wall, 60, 220), 240);
  assert.equal(nearestOffset(room, wall, 200, 100), null);
});

test('new furniture goes to the room being looked at', () => {
  const d = design(600, 300);
  addWall(d.room, [300, 0], [300, 300]);
  const table = make('coffee-table');
  assert.ok(place(context(d), table, [500, 150]));
  assert.ok(table.x > 300);
});
