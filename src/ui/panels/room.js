import { h, button, numberField, selectField } from '../dom.js';
import * as walls from '../../core/walls.js';
import { CATALOG } from '../../core/catalog.js';
import { round } from '../../core/geometry.js';
import { LIMITS } from '../../core/schema.js';
import { toast } from '../dialog.js';

const size = { width: 400, depth: 320, thickness: 12 };

function addOpening(app, type, wall) {
  const room = app.store.design.room;
  if (!room.walls.length) return toast('Draw a wall first.');
  if (room.openings.length >= LIMITS.openings) return toast('Opening limit reached');
  let o = null;
  for (const target of wall ? [wall] : [...room.walls].sort((a, b) => walls.wallLength(b) - walls.wallLength(a))) {
    const candidate = walls.opening(type, target);
    candidate.width = round(Math.min(candidate.width, walls.wallLength(target)));
    const offset = walls.freeOffset(room, target, candidate.width);
    if (offset != null) { o = { ...candidate, offset }; break; }
  }
  if (!o) return toast(`No free space for a ${type} ${wall ? 'on this wall' : 'on any wall'}.`);
  app.selection = { kind: 'opening', id: o.id };
  app.store.change((d) => { d.room.openings.push(o); walls.fitOpenings(d.room); });
}

function wallEditor(app, wall) {
  const change = (fn) => app.store.change((d) => fn(d.room, d.room.walls.find((w) => w.id === wall.id)));
  return [
    button('‹ Room', () => app.select(null)),
    h('h2', { class: 'pad' }, 'Wall'),
    h('div', { class: 'grid' },
      numberField('Inside length (cm)', walls.wallLength(wall), (v) => change((r, w) => walls.setWallLength(r, w, v)), { min: 5, max: 5000 }),
      numberField('Thickness (cm)', wall.t, (v) => change((r, w) => { w.t = v; }), { min: 1, max: 100 })),
    h('p', { class: 'muted' }, 'Drag the round handles on the floor plan to move corners.'),
    h('div', { class: 'row pad' },
      button('＋ Door', () => addOpening(app, 'door', wall)),
      button('＋ Window', () => addOpening(app, 'window', wall)),
      button('Delete wall', () => { app.selection = null; change((r) => walls.removeWall(r, wall.id)); }, { class: 'danger' })),
  ];
}

function openingEditor(app, o) {
  const change = (fn) => app.store.change((d) => { fn(d.room.openings.find((x) => x.id === o.id)); walls.fitOpenings(d.room); });
  const field = (label, key, opts) => numberField(label, o[key], (v) => change((x) => { x[key] = v; }), opts);
  const door = o.type === 'door';
  return [
    button('‹ Room', () => app.select(null)),
    h('h2', { class: 'pad' }, door ? 'Door' : 'Window'),
    h('div', { class: 'grid' },
      field('Width (cm)', 'width', { min: 5, max: 1000 }),
      field('Height (cm)', 'height', { min: 5, max: 600 }),
      field('From wall start (cm)', 'offset', { max: 5000 }),
      !door && field('Sill height (cm)', 'sill', { max: 500 }),
      door && selectField('Hinge', o.hinge, [['start', 'Start side'], ['end', 'End side']], (v) => change((x) => { x.hinge = v; })),
      door && selectField('Opens', o.swing, [['in', 'Into the room'], ['out', 'Outwards']], (v) => change((x) => { x.swing = v; }))),
    h('p', { class: 'muted' }, 'You can also drag it along the wall on the floor plan.'),
    h('div', { class: 'row pad' },
      door && button(o.open ? 'Close door' : 'Open door', () => change((x) => { x.open = !x.open; })),
      button('Delete', () => { app.selection = null; app.store.change((d) => { d.room.openings = d.room.openings.filter((x) => x.id !== o.id); }); }, { class: 'danger' })),
  ];
}

export function roomPanel(app) {
  const room = app.store.design.room;
  const wall = room.walls.find((w) => w.id === app.selection?.id);
  if (wall) return wallEditor(app, wall);
  const o = room.openings.find((x) => x.id === app.selection?.id);
  if (o) return openingEditor(app, o);
  const fixture = (key) => app.actions.insert(CATALOG.find((t) => t.key === key));
  const replace = () => app.confirm('Replace all walls?', 'Doors and windows are removed too. Furniture stays. You can undo this.', 'Create', () => {
    app.selection = null;
    app.store.change((d) => { d.room = walls.rectangleRoom(size.width, size.depth, size.thickness, d.room.ceiling); });
    app.fit();
  });
  return [
    h('h2', {}, 'Your room'),
    h('p', { class: 'muted' }, 'Enter inside measurements in cm, or draw any shape.'),
    button('✎ Draw walls', () => app.setTool('draw'), { class: 'primary wide pad' }),
    h('h3', {}, 'Rectangle'),
    h('div', { class: 'grid' },
      numberField('Width', size.width, (v) => { size.width = v; }, { min: 50, max: 5000 }),
      numberField('Depth', size.depth, (v) => { size.depth = v; }, { min: 50, max: 5000 }),
      numberField('Wall thickness', size.thickness, (v) => { size.thickness = v; }, { min: 1, max: 100 }),
      numberField('Ceiling height', room.ceiling, (v) => app.store.change((d) => { d.room.ceiling = v; }), { min: 100, max: 600 })),
    button('Create rectangle', replace, { class: 'wide' }),
    h('h3', {}, 'Fixtures'),
    h('div', { class: 'row' },
      button('＋ Door', () => addOpening(app, 'door')),
      button('＋ Window', () => addOpening(app, 'window')),
      button('＋ Radiator', () => fixture('radiator')),
      button('＋ Column', () => fixture('column'))),
    room.openings.length > 0 && h('h3', {}, 'Doors and windows'),
    ...room.openings.map((x) => button([h('span', {}, x.type === 'door' ? 'Door' : 'Window'), h('span', { class: 'muted' }, `${x.width} × ${x.height}`)], () => app.select({ kind: 'opening', id: x.id }), { class: 'item' })),
    h('h3', {}, `Walls · ${room.walls.length}`),
    ...room.walls.map((w, i) => button([h('span', {}, `Wall ${i + 1}`), h('span', { class: 'muted' }, `${round(walls.wallLength(w))} cm`)], () => app.select({ kind: 'wall', id: w.id }), { class: 'item' })),
  ];
}
