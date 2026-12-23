/** Validation and sanitising for everything that comes from storage or a file. */
import { SHAPES } from './catalog.js';
import { uid } from './ids.js';
import { rectangleRoom, fitOpenings } from './walls.js';

export const FORMAT = 'room-planner';
export const LIMITS = { items: 300, walls: 200, openings: 100, designs: 100, triangles: 5000, size: 2000, custom: 200 };

const fail = (msg) => { throw new Error(msg); };
const num = (v, lo, hi, what) => (Number.isFinite(v) && v >= lo && v <= hi ? v : fail(`Invalid ${what}`));
const text = (v, what) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 60) : fail(`Missing ${what}`));
const list = (v, max, what) => (Array.isArray(v) && v.length <= max ? v : fail(`Invalid ${what}`));
export const color = (v) => (/^#?[0-9a-f]{6}$/i.test(v) ? v.replace('#', '').toLowerCase() : 'c49b71');
const id = (v) => (typeof v === 'string' && /^[\w-]{1,64}$/.test(v) ? v : uid());

function mesh(m) {
  const tris = list(m, LIMITS.triangles, 'mesh');
  return tris.map((t) => (Array.isArray(t) && t.length === 9 && t.every(Number.isFinite) ? t : fail('Invalid mesh')));
}

/** Fields shared by library templates and placed items. */
function shape(f) {
  const out = {
    name: text(f.name, 'name'),
    w: num(f.w, 1, LIMITS.size, 'width'), d: num(f.d, 1, LIMITS.size, 'depth'), h: num(f.h, 0.5, 600, 'height'),
    z: num(f.z ?? 0, 0, 600, 'elevation'), color: color(f.color),
    shape: [...SHAPES, 'radiator', 'mesh'].includes(f.shape) ? f.shape : 'box',
  };
  if (f.doors === 1 || f.doors === 2) out.doors = f.doors;
  if (f.doors === 1 && f.hingeRight) out.hingeRight = true;
  if (f.drawers) out.drawers = num(f.drawers, 1, 8, 'drawers');
  if (f.sink) out.sink = true;
  if (['radiator', 'column'].includes(f.fixture)) out.fixture = f.fixture;
  if (f.fold) out.fold = { d: num(f.fold.d, 1, LIMITS.size, 'unfolded depth'), ...(f.fold.h != null && { h: num(f.fold.h, 0.5, 600, 'unfolded height') }), ...(f.fold.z != null && { z: num(f.fold.z, 0, 600, 'unfolded elevation') }) };
  if (out.shape === 'mesh') out.mesh = mesh(f.mesh);
  return out;
}

export const template = (f) => ({ ...shape(f), key: id(f.key), group: 'My furniture', overlap: !!f.overlap });

export const item = (f) => ({
  ...shape(f), id: id(f.id), type: id(f.type),
  x: num(f.x, -1e5, 1e5, 'position'), y: num(f.y, -1e5, 1e5, 'position'), rot: num(f.rot ?? 0, -360, 360, 'rotation'),
  lock: !!f.lock, overlap: !!f.overlap, folded: f.folded !== false,
  open: Array.isArray(f.open) ? f.open.slice(0, 2).map(Boolean) : [],
});

function room(r) {
  const coord = (v) => num(v, -1e5, 1e5, 'wall position');
  const out = {
    ceiling: num(r?.ceiling, 100, 600, 'ceiling height'),
    walls: list(r.walls, LIMITS.walls, 'walls').map((w) => ({ id: id(w.id), x1: coord(w.x1), y1: coord(w.y1), x2: coord(w.x2), y2: coord(w.y2), t: num(w.t, 1, 100, 'wall thickness') })),
    openings: list(r.openings, LIMITS.openings, 'openings').map((o) => ({
      id: id(o.id), type: o.type === 'window' ? 'window' : 'door', wallId: id(o.wallId),
      offset: num(o.offset, 0, 1e5, 'opening position'), width: num(o.width, 5, 1000, 'opening width'),
      height: num(o.height, 5, 600, 'opening height'), sill: num(o.sill ?? 0, 0, 500, 'sill height'),
      hinge: o.hinge === 'end' ? 'end' : 'start', swing: o.swing === 'out' ? 'out' : 'in', open: !!o.open,
    })),
  };
  fitOpenings(out);
  return out;
}

export function design(d) {
  const items = list(d?.items, LIMITS.items, 'items').map(item);
  if (new Set(items.map((f) => f.id)).size !== items.length) fail('Duplicate item ids');
  return { id: id(d.id), name: text(d.name, 'design name'), updated: Number.isFinite(d.updated) ? d.updated : Date.now(), room: room(d.room), items };
}

export function project(p) {
  if (p?.format !== FORMAT) fail('Not a room planner file');
  const designs = list(p.designs, LIMITS.designs, 'designs').map(design);
  if (!designs.length) fail('No designs in file');
  return { format: FORMAT, version: 1, activeId: designs.some((d) => d.id === p.activeId) ? p.activeId : designs[0].id, designs, custom: list(p.custom ?? [], LIMITS.custom, 'custom furniture').map(template) };
}

export function newDesign(name, width = 400, depth = 320) {
  return { id: uid(), name, updated: Date.now(), room: rectangleRoom(width, depth), items: [] };
}
