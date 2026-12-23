import { ends } from '../../core/walls.js';
import { h, button, numberField } from '../dom.js';
import { itemBounds, setBoundsPosition, doorWidth } from '../../core/items.js';
import { round } from '../../core/geometry.js';

const sizeText = (f) => `${round(f.w)} × ${round(f.d)}`;
const swatch = (f) => h('i', { class: 'swatch', style: `background:#${f.color}` });

function list(app) {
  const { items } = app.store.design;
  return [
    h('div', { class: 'row spaced' }, h('b', {}, `In the room · ${items.length}`), h('small', {}, 'W × D · cm')),
    app.alerts.size
      ? h('p', { class: 'notice warn' }, `${app.alerts.size} item(s) to check. Select a flagged item for details.`)
      : h('p', { class: 'notice' }, items.length ? 'No obvious overlaps.' : 'The room is empty. Use Add to place furniture.'),
    ...items.map((f) => button([swatch(f), h('span', {}, f.name + (f.lock ? ' • locked' : '')), h('span', { class: 'muted' }, `${app.alerts.has(f.id) ? '⚠ ' : ''}${sizeText(f)}`)],
      () => app.select({ kind: 'item', id: f.id }), { class: 'item' })),
    items.length && h('div', { class: 'row pad' }, button('Clear furniture', () => app.confirm('Clear all furniture?', 'Locked items, walls, doors and other designs stay. You can undo this.', 'Clear', () => app.store.change((d) => { d.items = d.items.filter((f) => f.lock); })), { class: 'danger' })),
  ];
}

function editor(app, f) {
  const { actions } = app;
  const off = f.lock;
  const set = (key) => (v) => actions.editItem(f, () => { f[key] = round(v); });
  const b = itemBounds(f);
  // Positions are read from the room's left and top inside faces, wherever it was drawn.
  const points = app.store.design.room.walls.flatMap(ends);
  const origin = points.length ? { x: Math.min(...points.map((p) => p[0])), y: Math.min(...points.map((p) => p[1])) } : { x: 0, y: 0 };
  const controls = [];
  if (f.doors) {
    const names = f.doors === 1 ? ['door'] : ['left door', 'right door'];
    controls.push(
      h('div', { class: 'row pad' }, names.map((n, i) => button(`${f.open?.[i] ? 'Close' : 'Open'} ${n}`, () => actions.toggleDoor(f, i), { class: f.open?.[i] ? '' : 'primary', disabled: off }))),
      f.doors === 1 && h('label', { class: 'pass' }, h('input', { type: 'checkbox', checked: !!f.hingeRight, disabled: off, onchange: (e) => actions.editItem(f, () => { f.hingeRight = e.target.checked; f.open = []; }) }), 'Hinge on the right'),
      h('p', { class: 'muted' }, `90° swing, ${round(doorWidth(f))} cm per door. Red arcs mean something is in the way. Check handles separately.`));
  }
  if (f.fold) {
    controls.push(
      button(f.folded ? `Unfold · ${f.fold.d} cm deep` : `Fold · ${f.fold.d} cm deep`, () => actions.fold(f), { class: 'primary wide pad', disabled: off }),
      h('p', { class: 'muted' }, 'The back stays in place. The full footprint counts for collisions.'));
  }
  return [
    h('div', { class: 'row spaced' }, button('‹ All items', () => app.select(null)), button(f.lock ? 'Unlock' : 'Lock', () => app.store.change(() => { f.lock = !f.lock; }))),
    ...controls,
    f.fixture === 'radiator' ? h('p', { class: 'muted pad' }, 'Furniture in front of a radiator is flagged, not blocked.')
      : h('label', { class: 'pass' }, h('input', { type: 'checkbox', checked: f.overlap, disabled: off, onchange: (e) => app.store.change(() => { f.overlap = e.target.checked; }) }), 'Allow furniture overlap'),
    h('p', { class: 'muted' }, 'All measurements in cm. Walls always stop movement.'),
    h('label', {}, 'Name', h('input', { value: f.name, maxLength: 60, disabled: off, onchange: (e) => { const name = e.target.value.trim(); setTimeout(() => app.store.change(() => { f.name = name || f.name; })); } })),
    h('div', { class: 'grid' },
      numberField('Width', f.w, set('w'), { min: 1, disabled: off }),
      numberField('Depth', f.d, set('d'), { min: 1, disabled: off }),
      numberField('Height', f.h, set('h'), { min: 0.5, max: 600, disabled: off }),
      numberField('Off floor', f.z, set('z'), { max: 600, disabled: off }),
      numberField('X from left', b.x - origin.x, (v) => actions.editItem(f, () => setBoundsPosition(f, v + origin.x, null)), { min: -10000, max: 10000, disabled: off }),
      numberField('Y from top', b.y - origin.y, (v) => actions.editItem(f, () => setBoundsPosition(f, null, v + origin.y)), { min: -10000, max: 10000, disabled: off }),
      numberField('Angle °', f.rot, (v) => actions.rotate(f, v), { min: -360, max: 360, step: 1, disabled: off }),
      h('label', {}, 'Colour', h('input', { type: 'color', value: `#${f.color}`, disabled: off, onchange: (e) => app.store.change(() => { f.color = e.target.value.slice(1); }) }))),
    h('div', { class: 'row' },
      button('↻ Turn 90°', () => actions.rotate(f, f.rot + 90), { disabled: off }),
      button('Duplicate', () => actions.insert(f, true)),
      button('Remove', actions.remove, { class: 'danger', disabled: off })),
    h('p', { class: `notice ${app.alerts.has(f.id) ? 'warn' : ''}` }, app.alerts.has(f.id) ? `Check clearance · ${app.alerts.get(f.id).join(', ')}` : `Footprint · ${round(b.w)} × ${round(b.d)} cm`),
    app.alerts.get(f.id)?.some((a) => a === 'Wall' || a === 'Outside the room') && button('Move back into the room', () => actions.bringInside(f), { class: 'primary wide', disabled: off }),
    h('p', { class: 'muted' }, 'Arrow keys move 1 cm, Shift + arrows 10 cm.'),
  ];
}

export const furniturePanel = (app) => {
  const f = app.actions.selected();
  return f ? editor(app, f) : list(app);
};
