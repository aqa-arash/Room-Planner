import { bounds, rotate, round, clamp } from './geometry.js';
import { uid } from './ids.js';

/** Creates a placed item from a catalog or custom template. x/y are the footprint centre. */
export function createItem(template, x = 0, y = 0) {
  const { key, group, fold, ...props } = structuredClone(template);
  return { ...props, id: uid(), type: key, x, y, rot: 0, lock: false, overlap: !!props.overlap, open: [], ...(fold && { fold, folded: true }) };
}

/** A rectangle given in the item's local frame (origin top-left, front = +y) in room space. */
export function localRect(f, x, y, w, d) {
  return [[x, y], [x + w, y], [x + w, y + d], [x, y + d]].map(([px, py]) => {
    const [rx, ry] = rotate([px - f.w / 2, py - f.d / 2], f.rot);
    return [f.x + rx, f.y + ry];
  });
}

export const footprint = (f) => localRect(f, 0, 0, f.w, f.d);
export const itemBounds = (f) => bounds(footprint(f));

export const doorWidth = (f) => f.w / f.doors;
/** Door 0 hinges on the left unless a single door is set to the right. */
export const hingesRight = (f, i) => (f.doors === 1 ? !!f.hingeRight : i === 1);
/** Open cabinet doors stick out in front and take part in collisions. */
export function openDoorRect(f, i) {
  const x = hingesRight(f, i) ? f.w - 1.8 : 0;
  return localRect(f, x, f.d, 1.8, doorWidth(f));
}
export const parts = (f) => [footprint(f), ...(f.open || []).flatMap((open, i) => (open && f.doors ? [openDoorRect(f, i)] : []))];

export function doorSector(f, i) {
  const radius = doorWidth(f), right = hingesRight(f, i), hinge = right ? f.w : 0, dir = right ? -1 : 1;
  return Array.from({ length: 10 }, (_, k) => {
    const q = ((k - 1) / 8) * (Math.PI / 2);
    const p = k === 0 ? [hinge, f.d] : [hinge + dir * radius * Math.cos(q), f.d + radius * Math.sin(q)];
    const [x, y] = rotate([p[0] - f.w / 2, p[1] - f.d / 2], f.rot);
    return [f.x + x, f.y + y];
  });
}

/** Switches between folded and unfolded size, keeping the back edge where it is. */
export function toggleFold(f) {
  if (!f.fold) return;
  const next = { d: f.fold.d, h: f.fold.h ?? f.h, z: f.fold.z ?? f.z };
  const [dx, dy] = rotate([0, (next.d - f.d) / 2], f.rot);
  f.fold = { d: f.d, h: f.h, z: f.z };
  Object.assign(f, next, { x: round(f.x + dx), y: round(f.y + dy), folded: !f.folded });
}

export function setBoundsPosition(f, left, top) {
  const b = itemBounds(f);
  if (left != null) f.x = round(f.x + left - b.x);
  if (top != null) f.y = round(f.y + top - b.y);
}

/** Dining presets: 0 tucks every chair in, 2 or 4 pulls that many out. */
export function arrangeDining(items, table, seats) {
  const chairs = items.filter((f) => f.type === 'chair');
  chairs.forEach((chair, i) => {
    const side = i % 4;
    const slot = Math.floor(i / 4);
    const out = seats > 0 && (seats >= 4 || side === 0 || side === 2) && slot === 0;
    const alongDepth = side % 2 === 0;
    const reach = (alongDepth ? table.d : table.w) / 2 + (out ? chair.d / 2 + 5 : clamp(chair.d / 4, 5, 15));
    const spread = slot ? (slot % 2 ? 1 : -1) * chair.w : 0;
    const local = [[spread, -reach], [reach, spread], [spread, reach], [-reach, spread]][side];
    const [dx, dy] = rotate(local, table.rot);
    Object.assign(chair, { x: round(table.x + dx), y: round(table.y + dy), rot: (table.rot + side * 90) % 360 });
  });
}
