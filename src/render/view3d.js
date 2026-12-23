/** Small software renderer: orthographic camera, z-buffer and a pick buffer. No dependencies. */
import { bounds } from '../core/geometry.js';
import { doorSwing } from '../core/walls.js';
import { localRect } from '../core/items.js';
import { boxesFor } from './shapes.js';

/** Builds flat-shaded triangles [p0, p1, p2, colour, light, pickId] for the scene. */
function scene({ design, ctx, camera, selection }) {
  const tris = [];
  const view = [Math.sin(camera.angle), Math.cos(camera.angle)];
  const tri = (a, b, c, color, light, id = 0) => tris.push([a, b, c, color, light, id]);
  const quad = (p, color, light, id) => { tri(p[0], p[1], p[2], color, light, id); tri(p[0], p[2], p[3], color, light, id); };
  /** Extrudes a convex footprint between two heights. */
  const prism = (poly, z0, z1, color, id) => {
    const top = poly.map(([x, y]) => [x, y, z1]);
    quad(top, color, 1, id);
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const light = 0.78 + 0.17 * Math.abs((q[0] - p[0]) / len);
      quad([[...p, z0], [...q, z0], [...q, z1], [...p, z1]], color, light, id);
    });
  };

  for (const room of ctx.rooms) {
    // Ear clipping keeps concave rooms correct.
    const pts = [...room.polygon];
    const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    let guard = 500;
    while (pts.length > 2 && guard--) {
      const i = pts.findIndex((b, k) => {
        const a = pts[(k - 1 + pts.length) % pts.length], c = pts[(k + 1) % pts.length];
        return cross(a, b, c) >= 0 && !pts.some((p) => p !== a && p !== b && p !== c && cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0);
      });
      if (i < 0) break;
      const a = pts[(i - 1 + pts.length) % pts.length], c = pts[(i + 1) % pts.length];
      tri([...a, 0], [...pts[i], 0], [...c, 0], 'dcb888', 1);
      pts.splice(i, 1);
    }
  }

  const { ceiling, openings } = design.room;
  for (const s of ctx.shapes) {
    // Walls between the camera and the room are cut down so the inside stays visible.
    const cutaway = s.outer && -(s.n[0] * view[0] + s.n[1] * view[1]) > 0.05;
    const top = cutaway ? 12 : ceiling;
    const at = (along, off) => [s.a[0] + s.u[0] * along + s.n[0] * off, s.a[1] + s.u[1] * along + s.n[1] * off];
    const piece = (from, to, z0, z1, color) => {
      if (to - from < 0.1 || Math.min(z1, top) <= z0) return;
      const first = from <= 0.1, last = to >= s.len - 0.1;
      prism([at(from, s.near), at(to, s.near), last ? s.quad[2] : at(to, s.far), first ? s.quad[3] : at(from, s.far)], z0, Math.min(z1, top), color);
    };
    const holes = openings.filter((o) => o.wallId === s.wall.id).sort((a, b) => a.offset - b.offset);
    let cursor = 0;
    for (const o of holes) {
      piece(cursor, o.offset, 0, ceiling, 'e4e0d6');
      piece(o.offset, o.offset + o.width, 0, o.sill, 'e4e0d6');
      piece(o.offset, o.offset + o.width, o.sill + o.height, ceiling, 'e4e0d6');
      cursor = Math.max(cursor, o.offset + o.width);
      if (o.type === 'window' && !cutaway) {
        const mid = (s.near + s.far) / 2;
        prism([at(o.offset, mid), at(o.offset + o.width, mid), at(o.offset + o.width, mid - 1), at(o.offset, mid - 1)], o.sill, o.sill + o.height, 'bad9e2');
      }
      if (o.type === 'door') {
        const swing = doorSwing(o, s);
        const dir = o.open ? swing.inward : swing.closed;
        const side = o.open ? swing.closed : swing.inward;
        const p = (a, b) => [swing.hinge[0] + dir[0] * a + side[0] * b, swing.hinge[1] + dir[1] * a + side[1] * b];
        const leafTop = cutaway && !o.open ? 12 : o.height;
        prism([p(0, 0), p(o.width, 0), p(o.width, -4), p(0, -4)], 0, leafTop, 'fafaf6');
      }
    }
    piece(cursor, s.len, 0, ceiling, 'e4e0d6');
  }

  design.items.forEach((f, index) => {
    const id = index + 1;
    if (selection?.id === f.id) prism(localRect(f, -2, -2, f.w + 4, f.d + 4), 0, 0.8, '139b87', id);
    if (f.shape === 'mesh') {
      const corners = localRect(f, 0, 0, f.w, f.d), origin = corners[0];
      const ux = [corners[1][0] - origin[0], corners[1][1] - origin[1]], uy = [corners[3][0] - origin[0], corners[3][1] - origin[1]];
      for (const t of f.mesh) {
        const [a, b, c] = [0, 3, 6].map((i) => [origin[0] + ux[0] * t[i] + uy[0] * t[i + 1], origin[1] + ux[1] * t[i] + uy[1] * t[i + 1], f.z + f.h * t[i + 2]]);
        const u = b.map((v, i) => v - a[i]), v = c.map((w, i) => w - a[i]);
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const len = Math.hypot(...n) || 1;
        tri(a, b, c, f.color, 0.68 + 0.32 * Math.abs((0.3 * n[0] + 0.45 * n[1] + 0.84 * n[2]) / len), id);
      }
      return;
    }
    for (const [x, y, z, w, d, h, color] of boxesFor(f)) prism(localRect(f, x, y, w, d), f.z + z, f.z + z + h, color, id);
  });
  return tris;
}

/** Returns the pick buffer and the screen scale used, for dragging. */
export function drawView(g, state) {
  const { ctx, design, camera, width: W, height: H, zoom, pan } = state;
  const tris = scene(state);
  const pts = ctx.shapes.length ? ctx.shapes.flatMap((s) => s.quad) : [[0, 0], [400, 320]];
  const box = bounds(pts);
  const cx = box.x + box.w / 2, cy = box.y + box.d / 2, cz = design.room.ceiling / 2;
  const ca = Math.cos(camera.angle), sa = Math.sin(camera.angle), ct = Math.cos(camera.tilt), st = Math.sin(camera.tilt);
  const radius = Math.max(200, Math.hypot(box.w, box.d));
  const scale = zoom * 0.95 * Math.min(W / radius, H / (radius * st + design.room.ceiling * ct));
  const image = g.createImageData(W, H), pixels = new Uint32Array(image.data.buffer);
  const depth = new Float32Array(W * H).fill(-1e9), hit = new Uint16Array(W * H);
  const projectPoint = ([x, y, z]) => {
    x -= cx; y -= cy; z -= cz;
    const b = x * sa + y * ca;
    return [W / 2 + pan[0] + scale * (x * ca - y * sa), H / 2 + pan[1] + scale * (b * st - z * ct), b * ct + z * st];
  };
  for (const [a, b, c, color, light, id] of tris) {
    const P = [projectPoint(a), projectPoint(b), projectPoint(c)];
    const rgb = parseInt(color, 16);
    const value = 0xff000000 | (Math.round((rgb & 255) * light) << 16) | (Math.round(((rgb >> 8) & 255) * light) << 8) | Math.round((rgb >> 16) * light);
    const ys = P.map((p) => p[1]);
    const end = Math.min(H, Math.ceil(Math.max(...ys)));
    for (let y = Math.max(0, Math.ceil(Math.min(...ys))); y < end; y++) {
      let l = Infinity, r = -Infinity, zl = 0, zr = 0;
      for (let i = 0; i < 3; i++) {
        const A = P[i], B = P[(i + 1) % 3];
        if ((A[1] > y) === (B[1] > y)) continue;
        const q = (y - A[1]) / (B[1] - A[1]), x = A[0] + q * (B[0] - A[0]), z = A[2] + q * (B[2] - A[2]);
        if (x < l) { l = x; zl = z; }
        if (x > r) { r = x; zr = z; }
      }
      const step = (zr - zl) / (r - l || 1), start = Math.max(0, Math.ceil(l));
      let z = zl + (start - l) * step;
      for (let x = start; x < Math.min(W, r); x++, z += step) {
        const i = y * W + x;
        if (z > depth[i]) { depth[i] = z; pixels[i] = value; hit[i] = id; }
      }
    }
  }
  g.putImageData(image, 0, 0);
  /** The room position under a canvas pixel, on the horizontal plane at height z. */
  const unproject = ([px, py], z) => {
    const u = (px - W / 2 - pan[0]) / scale, v = (py - H / 2 - pan[1]) / scale;
    const b = (v + (z - cz) * ct) / st;
    return [cx + u * ca + b * sa, cy - u * sa + b * ca];
  };
  return { hit, scale, project: projectPoint, unproject };
}
