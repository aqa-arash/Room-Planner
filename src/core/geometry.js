/** Pure 2D helpers. Units are centimetres; y grows downwards, rotation is clockwise degrees. */
export const EPS = 0.05;
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export const round = (n) => Math.round(n * 10) / 10;
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function rotate([x, y], deg) {
  const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return [x * c - y * s, x * s + y * c];
}

export function bounds(points) {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, d: Math.max(...ys) - y };
}

/** Separating-axis test for convex polygons. Touching edges do not count. */
export function overlaps(a, b) {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const len = dist(p, q);
      if (len < EPS) continue;
      const nx = (q[1] - p[1]) / len, ny = (p[0] - q[0]) / len;
      const range = (pts) => pts.reduce(([lo, hi], [x, y]) => {
        const v = x * nx + y * ny;
        return [Math.min(lo, v), Math.max(hi, v)];
      }, [Infinity, -Infinity]);
      const [a0, a1] = range(a), [b0, b1] = range(b);
      if (a1 <= b0 + EPS || b1 <= a0 + EPS) return false;
    }
  }
  return true;
}

export function pointInPolygon([x, y], poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export const signedArea = (poly) => poly.reduce((sum, [x, y], i) => {
  const [u, v] = poly[(i + 1) % poly.length];
  return sum + x * v - u * y;
}, 0) / 2;

/** Closest point on segment ab to p, with its parameter t in [0, 1]. */
export function project(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  const point = [a[0] + dx * t, a[1] + dy * t];
  return { t, point, distance: dist(p, point) };
}

/** Intersection of the infinite lines p+r*s and q+u*s, or null when parallel. */
export function lineIntersection(p, r, q, u) {
  const cross = r[0] * u[1] - r[1] * u[0];
  if (Math.abs(cross) < 1e-6) return null;
  const s = ((q[0] - p[0]) * u[1] - (q[1] - p[1]) * u[0]) / cross;
  return [p[0] + r[0] * s, p[1] + r[1] * s];
}
