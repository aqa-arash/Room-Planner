/** Everything that answers "can this go here?". */
import { clamp, overlaps, pointInPolygon, bounds, round, rotate } from './geometry.js';
import { wallGeometry, doorSwing } from './walls.js';
import { parts, footprint, itemBounds, doorSector } from './items.js';

export function context(design) {
  const geo = wallGeometry(design.room.walls);
  return { design, ...geo };
}

const zOverlap = (f, g) => f.z < g.z + g.h - 0.01 && g.z < f.z + f.h - 0.01;
const exempt = (f) => f.overlap && f.fixture !== 'column';
export const solid = (f, g) => f.id !== g.id && !exempt(f) && !exempt(g) && g.fixture !== 'radiator' && f.fixture !== 'radiator' && zOverlap(f, g);
const hits = (as, bs) => as.some((a) => bs.some((b) => overlaps(a, b)));

export function hitsWall(ctx, polys) {
  return ctx.shapes.some((s) => polys.some((p) => overlaps(p, s.quad)));
}

/** True when rooms exist but the item's centre is in none of them. */
export function outside(ctx, f) {
  return ctx.rooms.length > 0 && !ctx.rooms.some((r) => pointInPolygon([f.x, f.y], r.polygon));
}

/** Everything the item currently intersects, one entry per wall or item. */
export function blockers(ctx, f) {
  const boxes = parts(f);
  return [
    ...ctx.shapes.filter((s) => boxes.some((p) => overlaps(p, s.quad))).map((s) => ({ key: `wall:${s.wall.id}`, name: 'a wall' })),
    ...ctx.design.items.filter((g) => solid(f, g) && hits(boxes, parts(g))).map((g) => ({ key: g.id, name: g.name })),
  ];
}

/** Name of whatever stops the item being where it is, or null. */
export const blocker = (ctx, f) => blockers(ctx, f)[0]?.name ?? null;

/** Name of something the item hits now that is not in `known`, or null. */
export const newBlocker = (ctx, f, known) => blockers(ctx, f).find((b) => !known.has(b.key))?.name ?? null;
export const blockerKeys = (ctx, f) => new Set(blockers(ctx, f).map((b) => b.key));

/** Rounds to 0.1 cm unless rounding itself would create an overlap. */
function settle(f, keys, blocked) {
  const exact = Object.fromEntries(keys.map((k) => [k, f[k]]));
  for (const k of keys) f[k] = round(f[k]);
  if (blocked()) Object.assign(f, exact);
  return f;
}

/** Name of whatever a cabinet door would swing into, or null. */
export function swingBlocker(ctx, f, i) {
  const sector = doorSector(f, i);
  if (hitsWall(ctx, [sector])) return 'a wall';
  return ctx.design.items.find((g) => g.id !== f.id && !exempt(g) && zOverlap(f, g) && hits([sector], parts(g)))?.name ?? null;
}

/** Warnings per item id. */
export function issues(ctx) {
  const map = new Map();
  const add = (f, text) => map.set(f.id, [...new Set([...(map.get(f.id) || []), text])]);
  const { items, room } = ctx.design;
  const swings = room.openings.filter((o) => o.type === 'door' && ctx.byId.has(o.wallId)).map((o) => ({ o, ...doorSwing(o, ctx.byId.get(o.wallId)) }));
  items.forEach((f, i) => {
    const boxes = parts(f);
    if (hitsWall(ctx, boxes)) add(f, 'Wall');
    if (outside(ctx, f)) add(f, 'Outside the room');
    if (f.z + f.h > room.ceiling + 0.01) add(f, 'Ceiling');
    if (f.type !== 'rug' && swings.some((s) => f.z < s.o.height && hits(boxes, [s.sector]))) add(f, 'Door swing');
    for (const g of items.slice(0, i)) {
      if (!hits(boxes, parts(g)) || !zOverlap(f, g)) continue;
      const rad = [f, g].find((x) => x.fixture === 'radiator');
      if (rad) {
        const other = rad === f ? g : f;
        if (other.type !== 'rug') add(other, 'Radiator');
      } else if (solid(f, g)) {
        add(f, g.name);
        add(g, f.name);
      }
    }
  });
  return map;
}

/**
 * Moves towards a target and stops at the first contact, sliding along the free axis.
 * Things it already overlaps are ignored so it can be pulled clear; everything else stays solid.
 * An item outside every room moves freely so it can always be brought back.
 */
export function slide(ctx, f, x, y) {
  if (outside(ctx, f)) return Object.assign(f, { x: round(x), y: round(y) });
  const known = blockerKeys(ctx, f);
  const blocked = () => !!newBlocker(ctx, f, known) || outside(ctx, f);
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x - f.x), Math.abs(y - f.y)) / 3));
  // Advance from the current position each step, so a blocked axis can never jump past an obstacle.
  const delta = { x: (x - f.x) / steps, y: (y - f.y) / steps };
  for (let i = 0; i < steps; i++) {
    for (const axis of ['x', 'y']) {
      const before = f[axis], goal = before + delta[axis];
      f[axis] = goal;
      if (!blocked()) continue;
      let lo = before, hi = goal;
      while (Math.abs(hi - lo) > 0.05) {
        f[axis] = (lo + hi) / 2;
        if (blocked()) hi = f[axis];
        else lo = f[axis];
      }
      f[axis] = lo;
    }
  }
  return settle(f, ['x', 'y'], blocked);
}

/** Stands a radiator against a wall: under a window if there is one, else on the longest wall. */
function placeOnWall(ctx, f) {
  const openings = ctx.design.room.openings;
  const spots = openings.filter((o) => o.type === 'window').map((o) => ({ s: ctx.byId.get(o.wallId), along: o.offset + o.width / 2 }))
    .concat([...ctx.shapes].sort((a, b) => b.len - a.len).map((s) => ({ s, along: s.len / 2 })));
  for (const { s, along } of spots) {
    if (!s) continue;
    const off = s.near + f.d / 2 + 0.2;
    f.x = round(s.a[0] + s.u[0] * along + s.n[0] * off);
    f.y = round(s.a[1] + s.u[1] * along + s.n[1] * off);
    // The item's front (+y) faces away from the wall.
    f.rot = round((Math.atan2(-s.n[0], s.n[1]) * 180) / Math.PI);
    const doorHere = openings.some((o) => o.type === 'door' && o.wallId === s.wall.id && Math.abs(o.offset + o.width / 2 - along) < (o.width + f.w) / 2);
    if (!doorHere && !blocker(ctx, f) && !ctx.design.items.some((g) => g.fixture === 'radiator' && hits(parts(f), parts(g)))) return true;
  }
  f.rot = 0;
  return false;
}

/**
 * Turns an item around `centre`. Furniture standing against something is eased away just far
 * enough to make the turn. Returns the blocker's name (leaving the item unchanged) if it cannot.
 */
export function rotateTo(ctx, f, deg, centre = [f.x, f.y]) {
  const before = { x: f.x, y: f.y, rot: f.rot };
  const known = blockerKeys(ctx, f);
  Object.assign(f, { x: centre[0], y: centre[1], rot: ((deg % 360) + 360) % 360 });
  const hit = newBlocker(ctx, f, known);
  if (!hit) return null;
  const limit = Math.max(f.w, f.d) / 2;
  for (let r = 1; r <= limit; r += 1) {
    for (let k = 0; k < 16; k++) {
      f.x = round(centre[0] + r * Math.cos((k * Math.PI) / 8));
      f.y = round(centre[1] + r * Math.sin((k * Math.PI) / 8));
      if (!newBlocker(ctx, f, known) && !outside(ctx, f)) return null;
    }
  }
  Object.assign(f, before);
  return hit;
}

/**
 * Resizes from one corner while the opposite corner (`anchor`) stays put. `sign` is the dragged
 * corner's direction from the centre, e.g. [1, 1]. Each side grows only up to the first contact.
 */
export function resize(ctx, f, anchor, sign, point, step = 1) {
  const local = rotate([point[0] - anchor[0], point[1] - anchor[1]], -f.rot);
  const known = blockerKeys(ctx, f);
  const blocked = () => !!newBlocker(ctx, f, known);
  const apply = (w, d) => {
    const [dx, dy] = rotate([(sign[0] * w) / 2, (sign[1] * d) / 2], f.rot);
    Object.assign(f, { w, d, x: anchor[0] + dx, y: anchor[1] + dy });
  };
  ['w', 'd'].forEach((key, i) => {
    const from = f[key];
    // A side the finger has not really moved along keeps its exact size.
    const wanted = local[i] * sign[i];
    const goal = Math.abs(wanted - from) < step ? from : clamp(Math.round(wanted / step) * step, Math.min(5, from), 2000);
    const set = (v) => apply(key === 'w' ? v : f.w, key === 'd' ? v : f.d);
    set(goal);
    if (!blocked()) return;
    let lo = from, hi = goal;
    while (Math.abs(hi - lo) > 0.1) {
      const mid = (lo + hi) / 2;
      set(mid);
      if (blocked()) hi = mid;
      else lo = mid;
    }
    set(Math.floor(lo * 10) / 10);
    if (blocked()) set(lo);
    if (blocked()) set(from);
  });
  settle(f, ['w', 'd', 'x', 'y'], blocked);
}

/** Finds a free spot for a new item. Mutates f and returns whether it succeeded. */
export function place(ctx, f) {
  if (f.fixture === 'radiator' && placeOnWall(ctx, f)) return true;
  const polys = ctx.rooms.length ? ctx.rooms.map((r) => r.polygon) : [[[0, 0], [500, 0], [500, 400], [0, 400]]];
  const swings = ctx.design.room.openings.filter((o) => o.type === 'door' && ctx.byId.has(o.wallId)).map((o) => doorSwing(o, ctx.byId.get(o.wallId)).sector);
  for (const relaxed of [false, true]) {
    for (const poly of polys) {
      const room = bounds(poly), size = itemBounds(f);
      const range = (lo, hi) => {
        const list = [];
        for (let v = lo; v < hi; v += 10) list.push(v);
        list.push(hi);
        return list;
      };
      for (const top of range(room.y, room.y + room.d - size.d)) {
        for (const left of range(room.x, room.x + room.w - size.w)) {
          f.x = round(left + size.w / 2);
          f.y = round(top + size.d / 2);
          if (ctx.rooms.length && !footprint(f).every(([px, py]) => pointInPolygon([px + Math.sign(f.x - px) * 0.2, py + Math.sign(f.y - py) * 0.2], poly))) continue;
          if (blocker(ctx, f) || hits(parts(f), swings)) continue;
          if (!relaxed && ctx.design.items.some((g) => g.type !== 'rug' && hits(parts(f), parts(g)))) continue;
          return true;
        }
      }
    }
  }
  return false;
}
