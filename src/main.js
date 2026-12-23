/** Bootstrap: holds view state and wires store, panels, toolbar and keyboard together. */
import { $, h, parseNumber } from './ui/dom.js';
import { Store } from './state/store.js';
import { KEY } from './state/storage.js';
import { createActions } from './ui/actions.js';
import { createCanvas } from './ui/canvas.js';
import { ask, toast } from './ui/dialog.js';
import { furniturePanel } from './ui/panels/furniture.js';
import { libraryPanel } from './ui/panels/library.js';
import { roomPanel } from './ui/panels/room.js';
import { designsPanel } from './ui/panels/designs.js';
import { context } from './core/collision.js';
import { clamp, dist } from './core/geometry.js';

const PANELS = { furniture: furniturePanel, add: libraryPanel, room: roomPanel, designs: designsPanel };
const HOME = { angle: 0.78, tilt: 0.95 };

const store = new Store();
const app = {
  store, tab: 'furniture', three: false, tool: null, grid: true, zoom: 1, pan: [0, 0],
  camera: { ...HOME }, selection: null, measure: [], draft: {}, alerts: new Map(),
};
app.actions = createActions(app);
const canvas = createCanvas(app);
app.viewCentre = canvas.viewCentre;

app.render = () => {
  $('drawbar').hidden = app.tool !== 'draw';
  canvas.paint();
  const panel = $('panel');
  const scroll = document.querySelector('aside').scrollTop;
  // Rebuilding the panel must not throw keyboard users back to the top of the page.
  const controls = () => [...panel.querySelectorAll('button,input,select,summary')];
  // The same position only counts if it is still the same control.
  const identity = (el) => el && `${el.tagName} ${el.getAttribute('aria-label') ?? el.closest('label')?.firstChild?.textContent ?? el.textContent}`;
  const focused = controls().indexOf(document.activeElement);
  const wanted = identity(controls()[focused]);
  panel.replaceChildren(...PANELS[app.tab](app).flat().filter(Boolean));
  if (focused >= 0 && identity(controls()[focused]) === wanted) controls()[focused].focus({ preventScroll: true });
  document.body.classList.toggle('viewing', app.three);
  document.querySelector('aside').scrollTop = scroll;
  const pressed = { plan: !app.three, view: app.three, grid: app.grid, measure: app.tool === 'measure', draw: app.tool === 'draw', ...Object.fromEntries(Object.keys(PANELS).map((k) => [`tab-${k}`, app.tab === k])) };
  for (const [id, on] of Object.entries(pressed)) { $(id).classList.toggle('active', on); $(id).setAttribute('aria-pressed', on); }
  const { past, future } = store.stacks;
  $('undo').disabled = !past.length && !(app.tool === 'draw' && app.draft.first);
  $('redo').disabled = !future.length;
  $('designs').replaceChildren(...store.project.designs.map((d) => h('option', { value: d.id, selected: d.id === store.design.id }, d.name)));
  $('storage').textContent = store.saved ? '✓ Saved in this browser' : 'Not saved · export a backup';
  const cabinets = store.design.items.filter((f) => f.doors && !f.lock);
  const roomDoors = store.design.room.openings.filter((o) => o.type === 'door');
  $('doors').disabled = !roomDoors.length && !cabinets.length;
  $('doors').textContent = roomDoors.some((o) => o.open) || cabinets.some((f) => f.open?.some(Boolean)) ? 'Close doors' : 'Open doors';
  const folding = foldable();
  $('fold').hidden = !folding;
  if (folding) $('fold').textContent = `${folding.folded ? 'Unfold' : 'Fold'} ${folding.name.toLowerCase()}`;
  $('dining').hidden = !(store.design.items.some((f) => f.shape === 'table') && store.design.items.some((f) => f.type === 'chair'));
};

const foldable = () => {
  const selected = app.actions.selected();
  const f = selected?.fold ? selected : store.design.items.find((x) => x.fold);
  return f && !f.lock ? f : null;
};

app.fit = () => {
  app.zoom = 1;
  app.pan = [0, 0];
  app.camera = { ...HOME };
  canvas.refit();
  app.render();
};
app.magnify = (k) => {
  const old = app.zoom;
  app.zoom = clamp(old * k, 0.5, 5);
  app.pan = app.pan.map((n) => (n * app.zoom) / old);
  canvas.paint();
};
app.setTool = (tool) => {
  app.tool = tool;
  app.draft = {};
  app.measure = [];
  if (tool) { app.three = false; app.selection = null; }
  if (tool === 'draw') { app.tab = 'room'; $('stage').scrollIntoView({ block: 'nearest' }); }
  app.render();
};
app.select = (selection) => {
  if (!selection) app.focus = null;
  app.selection = selection;
  if (selection) app.tab = selection.kind === 'item' ? 'furniture' : 'room';
  app.render();
};
app.openDesign = (id) => {
  app.focus = null;
  app.selection = null;
  app.tool = null;
  store.open(id);
  app.fit();
};
app.confirm = (title, body, ok, onOk) => ask({ title, body, ok, onOk });

const on = (id, fn) => { $(id).onclick = fn; };
on('plan', () => { app.three = false; app.fit(); });
on('view', () => { app.three = true; app.tool = null; app.selection = null; app.fit(); });
/** Undo and redo while drawing also drop the half-drawn wall. */
function history(step) {
  if (app.tool === 'draw') {
    const pending = app.draft.first && !app.draft.wallId;
    app.draft = {};
    if (pending && step === 'undo') return app.render();
  }
  store[step]();
}
on('undo', () => history('undo'));
on('redo', () => history('redo'));
on('add', () => { app.tab = 'add'; app.render(); if (innerWidth < 851) document.querySelector('aside').scrollIntoView({ block: 'start', behavior: 'smooth' }); });
on('fit', app.fit);
on('plus', () => app.magnify(1.25));
on('minus', () => app.magnify(0.8));
on('grid', () => { app.grid = !app.grid; app.render(); });
on('measure', () => app.setTool(app.tool === 'measure' ? null : 'measure'));
on('draw', () => app.setTool(app.tool === 'draw' ? null : 'draw'));
on('draw-done', () => app.setTool(null));
on('draw-new', () => app.confirm('Start from a blank plan?', 'Removes the current walls, doors and windows. You can undo this.', 'Clear walls', () => {
  store.change((d) => { d.room.walls = []; d.room.openings = []; });
  app.draft = {};
  app.render();
}));
$('drawbar').onsubmit = (e) => { e.preventDefault(); canvas.setLastLength(parseNumber($('length').value)); $('length').value = ''; };
on('doors', () => app.actions.toggleAllDoors());
on('fold', () => { const f = foldable(); if (f) app.actions.fold(f); });
$('dining').onchange = (e) => { if (e.target.value !== '') app.actions.dining(Number(e.target.value)); e.target.value = ''; };
for (const tab of Object.keys(PANELS)) {
  on(`tab-${tab}`, () => {
    if (tab === 'furniture' || tab === 'room') app.selection = null;
    app.tab = tab;
    app.render();
    document.querySelector('aside').scrollTop = 0;
  });
}
$('designs').onchange = (e) => app.openDesign(e.target.value);
/** "Bedroom" gives "Bedroom v2", then "Bedroom v3". */
function nextName(name, designs) {
  const base = name.replace(/ v\d+$/, '').slice(0, 54);
  let n = 2;
  while (designs.some((d) => d.name === `${base} v${n}`)) n++;
  return `${base} v${n}`;
}
on('save-copy', () => ask({
  title: 'Save a copy', body: 'Keeps this layout as it is now. You carry on editing the current design.', ok: 'Save',
  value: nextName(store.design.name, store.project.designs),
  onOk: (name) => toast(store.copyDesign(name) ? 'Copy saved' : 'Design limit reached'),
}));
on('help', () => ask({
  title: 'How to use', ok: 'Got it', cancel: false,
  body: h('ul', {}, [
    'Room: enter a rectangle’s size or draw walls, then add doors, windows, radiators and columns.',
    'Add: place furniture, create your own, or import JSON, CSV, OBJ or STL files.',
    'Edit in the floor plan. The 3D view is for looking only: drag to turn it.',
    'Pinch with two fingers to zoom. On a selected item, drag ✥ to move, a corner point to resize and ↻ to rotate.',
    'Walls are solid. Allow overlap on an item to let it share space.',
    'Door swing, radiator and ceiling checks are warnings. Measure again before buying.',
    'Designs: keep several ideas, switch between them, and export a backup.',
  ].map((line) => h('li', {}, line))),
}));

window.addEventListener('keydown', (e) => {
  if ($('modal').open || canvas.busy() || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if (app.three) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); return history(e.shiftKey ? 'redo' : 'undo'); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); return history('redo'); }
  if (e.key === 'Escape') { app.selection = null; return app.setTool(null); }
  const f = app.actions.selected();
  // Toolbar buttons keep their own keys; only the item list and the plan edit the selection.
  if (!f || f.lock || (e.target.tagName === 'BUTTON' && !e.target.closest('aside'))) return;
  if (e.key === 'Delete' || e.key === 'Backspace') app.actions.remove();
  const vec = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
  if (vec) { e.preventDefault(); const k = e.shiftKey ? 10 : 1; app.actions.nudge(vec[0] * k, vec[1] * k); }
});

// Undo/redo and design switches can leave the selection pointing at nothing.
store.subscribe(() => {
  const { items, room } = store.design;
  if (app.selection && ![...items, ...room.walls, ...room.openings].some((x) => x.id === app.selection.id)) app.selection = null;
  app.render();
});
new ResizeObserver(() => canvas.paint()).observe($('stage'));
app.render();
store.onError = toast;
window.addEventListener('storage', (e) => { if (e.key === KEY && !canvas.busy()) store.sync(); });
if (store.damaged) toast(`Some saved data could not be read. ${store.backedUp ? 'The original was kept in this browser.' : 'It could not be copied, so export a backup now.'}`);
