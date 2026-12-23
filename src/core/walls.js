/**
 * Walls are segments drawn along the room-side face, so lengths are inside measurements.
 * Walls bounding one room grow outwards; partitions and free-standing walls are centred.
 */
import { EPS, dist, round, signedArea, project, lineIntersection, clamp } from './geometry.js';
import { uid } from './ids.js';

const key = (p) => `${Math.round(p[0])},${Math.round(p[1])}`;
export const ends = (w) => [[w.x1, w.y1], [w.x2, w.y2]];
export const wallLength = (w) => dist(...ends(w));

/** Closed room outlines, found by walking the planar graph of walls. */
export function findRooms(walls) {
  const points = new Map();
  let edges = walls.map((w) => {
    const [a, b] = ends(w);
    points.set(key(a), a);
    points.set(key(b), b);
    return { id: w.id, a: key(a), b: key(b) };
  }).filter((e) => e.a !== e.b);
  // Dead ends can never be part of a loop.
  for (;;) {
    const degree = new Map();
    for (const e of edges) for (const k of [e.a, e.b]) degree.set(k, (degree.get(k) || 0) + 1);
    const kept = edges.filter((e) => degree.get(e.a) > 1 && degree.get(e.b) > 1);
    if (kept.length === edges.length) break;
    edges = kept;
  }
  const out = new Map();
  for (const e of edges) {
    for (const [from, to] of [[e.a, e.b], [e.b, e.a]]) {
      const p = points.get(from), q = points.get(to);
      if (!out.has(from)) out.set(from, []);
      out.get(from).push({ from, to, id: e.id, angle: Math.atan2(q[1] - p[1], q[0] - p[0]) });
    }
  }
  for (const list of out.values()) list.sort((a, b) => a.angle - b.angle);
  const used = new Set(), rooms = [];
  for (const list of out.values()) {
    for (const first of list) {
      const loop = [];
      let edge = first;
      while (!used.has(`${edge.from}>${edge.to}`)) {
        used.add(`${edge.from}>${edge.to}`);
        loop.push(edge);
        const next = out.get(edge.to);
        const back = next.findIndex((n) => n.to === edge.from && n.id === edge.id);
        edge = next[(back - 1 + next.length) % next.length];
      }
      const polygon = loop.map((l) => points.get(l.from));
      if (loop.length > 2 && signedArea(polygon) > 1) rooms.push({ polygon, edges: loop.map((l) => l.id) });
    }
  }
  return rooms;
}

/**
 * Solid footprint and frame of every wall.
 * frame: a = start, u = unit direction, n = unit normal pointing into the room (when known).
 */
export function wallGeometry(walls) {
  const rooms = findRooms(walls);
  const sides = new Map();
  for (const room of rooms) {
    room.edges.forEach((id, i) => {
      if (!sides.has(id)) sides.set(id, []);
      sides.get(id).push({ room, i });
    });
  }
  const shapes = walls.map((w) => {
    const [a, b] = ends(w), len = dist(a, b) || 1;
    const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const side = sides.get(w.id) || [];
    const outer = side.length === 1;
    let n = [-u[1], u[0]], near = w.t / 2, far = -w.t / 2;
    if (outer) {
      const { room, i } = side[0];
      const from = room.polygon[i];
      // Loops have positive area, so the interior is on the +90 degree side of travel.
      if (dist(from, a) > 1) n = [u[1], -u[0]];
      near = 0;
      far = -w.t;
    }
    return { wall: w, a, b, u, n, len, outer, near, far, side: side[0] };
  });
  const byId = new Map(shapes.map((s) => [s.wall.id, s]));
  const at = (s, p, off) => [p[0] + s.n[0] * off, p[1] + s.n[1] * off];
  // Mitre the outside corners of outer walls with their neighbour in the loop.
  for (const s of shapes) {
    const corner = (p, extendSign) => {
      let point = at(s, p, s.far);
      if (s.outer) {
        const { room, i } = s.side;
        const count = room.edges.length;
        const vertex = dist(room.polygon[i], p) < 1.5 ? (i - 1 + count) % count : (i + 1) % count;
        const other = byId.get(room.edges[vertex]);
        if (other?.outer) {
          const hit = lineIntersection(point, s.u, at(other, other.a, other.far), other.u);
          if (hit && dist(hit, p) < (s.wall.t + other.wall.t) * 2) point = hit;
        }
      } else if (walls.some((w) => w !== s.wall && ends(w).some((q) => dist(p, q) < 1))) {
        point = [point[0] + (s.u[0] * extendSign * s.wall.t) / 2, point[1] + (s.u[1] * extendSign * s.wall.t) / 2];
      }
      return point;
    };
    s.quad = [at(s, s.a, s.near), at(s, s.b, s.near), corner(s.b, 1), corner(s.a, -1)];
  }
  return { rooms, shapes, byId };
}

/** Splits any wall that the point lands on, so junctions form proper graph nodes. */
export function splitAt(room, point, skipId) {
  for (const wall of [...room.walls]) {
    if (wall.id === skipId) continue;
    const [a, b] = ends(wall);
    const hit = project(point, a, b);
    if (hit.distance > 1 || dist(point, a) < 2 || dist(point, b) < 2) continue;
    const at = dist(a, point);
    const second = { ...wall, id: uid(), x1: point[0], y1: point[1] };
    wall.x2 = point[0];
    wall.y2 = point[1];
    room.walls.push(second);
    for (const o of room.openings) {
      if (o.wallId === wall.id && o.offset + o.width / 2 > at) {
        o.wallId = second.id;
        o.offset = Math.max(0, round(o.offset - at));
      }
    }
    fitOpenings(room);
  }
}

/** Where segment ab crosses the inside of a wall, or null. */
function crossing(a, b, wall) {
  const [c, d] = ends(wall);
  const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
  const cross = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(cross) < EPS) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / cross;
  const u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / cross;
  return t > 0 && t < 1 && u > 0 && u < 1 ? [round(a[0] + r[0] * t), round(a[1] + r[1] * t)] : null;
}

/** Adds a wall, broken wherever it meets or crosses others. Returns the last piece. */
export function addWall(room, a, b, t = 10) {
  if (dist(a, b) < 5) return null;
  a = a.map(round);
  b = b.map(round);
  splitAt(room, a);
  splitAt(room, b);
  const crossings = room.walls.map((w) => crossing(a, b, w)).filter(Boolean);
  for (const point of crossings) splitAt(room, point);
  const between = [...room.walls.flatMap(ends), ...crossings]
    .map((p) => ({ p, hit: project(p, a, b) }))
    .filter(({ p, hit }) => hit.distance <= 1 && dist(p, a) > 2 && dist(p, b) > 2)
    .sort((m, n) => m.hit.t - n.hit.t);
  const points = [a];
  for (const { p } of between) if (dist(p, points.at(-1)) > 2) points.push(p);
  points.push(b);
  let last = null;
  for (let i = 0; i + 1 < points.length; i++) {
    const [p, q] = [points[i], points[i + 1]];
    const same = room.walls.find((w) => ends(w).every((e) => dist(e, p) < 1 || dist(e, q) < 1) && dist(...ends(w)) > 2);
    last = same ?? { id: uid(), x1: p[0], y1: p[1], x2: q[0], y2: q[1], t };
    if (!same) room.walls.push(last);
  }
  return last;
}

/** First offset on the wall where an opening of this width overlaps no other, or null. */
export function freeOffset(room, wall, width) {
  const taken = room.openings.filter((o) => o.wallId === wall.id).sort((a, b) => a.offset - b.offset);
  const gaps = [];
  let from = 0;
  for (const o of taken) {
    gaps.push([from, o.offset]);
    from = Math.max(from, o.offset + o.width);
  }
  gaps.push([from, wallLength(wall)]);
  const fits = gaps.filter(([lo, hi]) => hi - lo >= width).sort((a, b) => b[1] - b[0] - (a[1] - a[0]));
  return fits.length ? round((fits[0][0] + fits[0][1] - width) / 2) : null;
}

/** The allowed offset closest to `want` for an opening on a wall, or null when it cannot fit. */
export function nearestOffset(room, wall, width, want, skipId) {
  const taken = room.openings.filter((o) => o.wallId === wall.id && o.id !== skipId).sort((a, b) => a.offset - b.offset);
  let from = 0, best = null;
  for (const o of [...taken, { offset: wallLength(wall), width: 0 }]) {
    const last = o.offset - width;
    if (last >= from - 0.05) {
      const at = clamp(want, from, Math.max(from, last));
      if (best == null || Math.abs(at - want) < Math.abs(best - want)) best = at;
    }
    from = Math.max(from, o.offset + o.width);
  }
  return best == null ? null : round(best);
}

/** Whether an opening shares wall space with another one. */
export const openingClash = (room, o) => room.openings.some((p) => p.id !== o.id && p.wallId === o.wallId && o.offset < p.offset + p.width - 0.1 && p.offset < o.offset + o.width - 0.1);

/** Moves a corner; every wall sharing it follows. */
export function moveCorner(room, from, to) {
  for (const w of room.walls) {
    if (dist([w.x1, w.y1], from) < 1) [w.x1, w.y1] = [round(to[0]), round(to[1])];
    if (dist([w.x2, w.y2], from) < 1) [w.x2, w.y2] = [round(to[0]), round(to[1])];
  }
  fitOpenings(room);
}

/** Sets an exact length; parallel walls further along shift so right angles survive. */
export function setWallLength(room, wall, length) {
  const [a, b] = ends(wall), len = dist(a, b);
  if (len < EPS || !(length >= 5)) return;
  const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  const delta = length - len;
  const along = (p) => (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1];
  const beyond = new Map();
  for (const w of room.walls) for (const p of ends(w)) if (along(p) >= len - 1) beyond.set(key(p), p);
  for (const p of [...beyond.values()].sort((p, q) => (along(q) - along(p)) * Math.sign(delta))) {
    moveCorner(room, p, [p[0] + u[0] * delta, p[1] + u[1] * delta]);
  }
}

export function removeWall(room, id) {
  room.walls = room.walls.filter((w) => w.id !== id);
  room.openings = room.openings.filter((o) => o.wallId !== id);
}

/** Keeps doors and windows inside their (possibly shortened) wall. */
export function fitOpenings(room) {
  for (const o of room.openings) {
    const wall = room.walls.find((w) => w.id === o.wallId);
    if (!wall) continue;
    const len = wallLength(wall);
    o.width = round(Math.min(o.width, len));
    o.offset = round(clamp(o.offset, 0, len - o.width));
  }
  room.openings = room.openings.filter((o) => o.width >= 5);
}

export function rectangleRoom(width, depth, t = 12, ceiling = 250) {
  const room = { ceiling, walls: [], openings: [] };
  const corners = [[0, 0], [width, 0], [width, depth], [0, depth]];
  corners.forEach((p, i) => addWall(room, p, corners[(i + 1) % 4], t));
  return room;
}

export function opening(type, wall, offset) {
  const door = type === 'door';
  const o = { id: uid(), type, wallId: wall.id, width: door ? 90 : 120, height: door ? 205 : 130, sill: door ? 0 : 90, hinge: 'start', swing: 'in', open: false };
  o.offset = offset ?? Math.max(0, round((wallLength(wall) - o.width) / 2));
  return o;
}

/** Hinge point, leaf radius and swept quarter circle of a door. */
export function doorSwing(o, shape) {
  const { a, u, n } = shape;
  const atStart = o.hinge === 'start';
  const offset = atStart ? o.offset : o.offset + o.width;
  const inward = o.swing === 'in' ? n : [-n[0], -n[1]];
  const base = o.swing === 'in' ? shape.near : shape.far;
  const hinge = [a[0] + u[0] * offset + n[0] * base, a[1] + u[1] * offset + n[1] * base];
  const closed = atStart ? u : [-u[0], -u[1]];
  const arc = Array.from({ length: 9 }, (_, i) => {
    const q = (i / 8) * (Math.PI / 2);
    return [0, 1].map((k) => hinge[k] + o.width * (closed[k] * Math.cos(q) + inward[k] * Math.sin(q)));
  });
  return { hinge, closed, inward, radius: o.width, sector: [hinge, ...arc] };
}
