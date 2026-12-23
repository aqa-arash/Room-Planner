/** Top-down drawing. `view` = { scale, ox, oy } maps room cm to canvas pixels. */
import { bounds, dist } from '../core/geometry.js';
import { wallLength, doorSwing } from '../core/walls.js';
import { footprint, localRect, doorSector } from '../core/items.js';
import { swingBlocker } from '../core/collision.js';
import { boxesFor } from './shapes.js';

export function contentBounds(design, ctx) {
  const pts = [...ctx.shapes.flatMap((s) => s.quad), ...design.items.flatMap(footprint)];
  return pts.length ? bounds(pts) : { x: 0, y: 0, w: 400, d: 320 };
}

const path = (g, pts) => {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
};

export function drawPlan(g, { design, ctx, view, width, height, alerts, selection, grid, measure, draft, ratio }) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, width, height);
  g.setTransform(view.scale, 0, 0, view.scale, view.ox, view.oy);
  const px = ratio / view.scale;
  const fill = (pts, color) => { path(g, pts); g.fillStyle = color; g.fill(); };
  const stroke = (pts, color, size = 1, dash = []) => {
    path(g, pts);
    g.strokeStyle = color; g.lineWidth = size * px; g.setLineDash(dash.map((n) => n * px)); g.stroke(); g.setLineDash([]);
  };
  const label = (x, y, str, color, angle = 0, size = 12) => {
    g.save(); g.translate(x, y); g.rotate(angle);
    g.font = `600 ${size}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color;
    g.fillText(str, 0, 0); g.restore();
  };
  const upright = (a) => (a > Math.PI / 2 ? a - Math.PI : a < -Math.PI / 2 + 0.01 ? a + Math.PI : a);

  for (const room of ctx.rooms) fill(room.polygon, '#faf4e9');
  if (grid || draft) {
    const step = grid ? 10 : 50;
    const left = -view.ox / view.scale, top = -view.oy / view.scale;
    const right = left + width / view.scale, bottom = top + height / view.scale;
    g.fillStyle = '#d9d2c2';
    for (let x = Math.floor(left / step) * step; x < right; x += step) g.fillRect(x, top, 0.6 * px, bottom - top);
    for (let y = Math.floor(top / step) * step; y < bottom; y += step) g.fillRect(left, y, right - left, 0.6 * px);
  }

  const order = [...design.items].sort((a, b) => (a.shape === 'rug' ? -1 : a.z + a.h) - (b.shape === 'rug' ? -1 : b.z + b.h));
  for (const f of order) {
    const outline = footprint(f);
    fill(outline, `#${f.color}`);
    if (f.shape !== 'rug') {
      for (const [x, y, , w, d, , color] of boxesFor(f).sort((a, b) => a[2] + a[5] - (b[2] + b[5]))) {
        const poly = localRect(f, x, y, w, d);
        fill(poly, `#${color}`);
        stroke(poly, '#00000024', 0.6);
      }
    }
    stroke(outline, alerts.has(f.id) ? '#c44b29' : '#56524666', alerts.has(f.id) ? 2 : 1, f.z ? [4, 3] : []);
    for (let i = 0; f.doors && i < f.doors; i++) {
      if (selection?.id !== f.id && !f.open?.[i]) continue;
      stroke(doorSector(f, i), swingBlocker(ctx, f, i) ? '#bf4025' : '#23786c', 1, [3, 2]);
    }
    const b = bounds(outline);
    const along = Math.max(b.w, b.d), across = Math.min(b.w, b.d);
    const size = Math.min(13, across * 0.5, along / (f.name.length * 0.58 + 0.5));
    if (size * view.scale > 6 * ratio && f.shape !== 'rug') {
      const light = parseInt(f.color.slice(2, 4), 16) < 128;
      label(b.x + b.w / 2, b.y + b.d / 2, f.name, light ? '#fff' : '#152b27', b.d > b.w ? -Math.PI / 2 : 0, size);
    }
  }

  for (const s of ctx.shapes) fill(s.quad, selection?.id === s.wall.id ? '#12806b' : '#29413e');
  for (const o of design.room.openings) {
    const s = ctx.byId.get(o.wallId);
    if (!s) continue;
    const at = (along, off) => [s.a[0] + s.u[0] * along + s.n[0] * off, s.a[1] + s.u[1] * along + s.n[1] * off];
    const hole = [at(o.offset, s.near), at(o.offset + o.width, s.near), at(o.offset + o.width, s.far), at(o.offset, s.far)];
    fill(hole, o.type === 'window' ? '#c7e4ea' : '#faf4e9');
    stroke(hole, selection?.id === o.id ? '#12806b' : '#56909b', selection?.id === o.id ? 2.5 : 1);
    if (o.type === 'door') {
      const swing = doorSwing(o, s);
      stroke(swing.sector, '#b57336', 1, [4, 3]);
      const dir = o.open ? swing.inward : swing.closed;
      g.strokeStyle = '#b57336'; g.lineWidth = 4 * px;
      g.beginPath(); g.moveTo(...swing.hinge); g.lineTo(swing.hinge[0] + dir[0] * o.width, swing.hinge[1] + dir[1] * o.width); g.stroke();
    }
  }
  for (const s of ctx.shapes) {
    const off = s.far - 12 * px;
    const mid = [(s.a[0] + s.b[0]) / 2 + s.n[0] * off, (s.a[1] + s.b[1]) / 2 + s.n[1] * off];
    if (s.len * view.scale > 45 * ratio) label(...mid, `${Math.round(wallLength(s.wall) * 10) / 10} cm`, '#23443e', upright(Math.atan2(s.u[1], s.u[0])), 12 * px);
  }

  const handle = ([x, y], color = '#087863') => {
    g.fillStyle = '#fff'; g.strokeStyle = color; g.lineWidth = 2 * px;
    g.beginPath(); g.arc(x, y, 5 * px, 0, Math.PI * 2); g.fill(); g.stroke();
  };
  const item = design.items.find((f) => f.id === selection?.id);
  if (item) { stroke(footprint(item), '#087863', 2.5); }
  const wall = design.room.walls.find((w) => w.id === selection?.id);
  if (wall) { handle([wall.x1, wall.y1]); handle([wall.x2, wall.y2]); }

  const line = (a, b) => {
    g.strokeStyle = '#cb442d'; g.lineWidth = 2 * px; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
    label((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 10 * px, `${Math.round(dist(a, b) * 10) / 10} cm`, '#a3311d', 0, 13 * px);
  };
  if (draft) {
    if (draft.last) handle(draft.last, '#cb442d');
    if (draft.last && draft.hover) line(draft.last, draft.hover);
    if (draft.hover) handle(draft.hover, '#cb442d');
  }
  if (measure) {
    measure.forEach((p) => handle(p, '#cb442d'));
    if (measure.length === 2) line(...measure);
  }
}
