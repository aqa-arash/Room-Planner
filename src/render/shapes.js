/**
 * Single source of truth for how furniture looks, used by both views.
 * Returns boxes [x, y, z, w, d, h, colour] in the item's local frame (front = +y).
 */
import { doorWidth, hingesRight } from '../core/items.js';

const DARK = '303a3d', LIGHT = 'f3eee4', FRAME = '55565a';

const RECIPES = {
  box: (f) => [[0, 0, 0, f.w, f.d, f.h, f.color]],
  rug: (f) => [[0, 0, 0, f.w, f.d, Math.min(f.h, 1), f.color]],
  sofa(f, box) {
    const { w, d, h, color } = f;
    const unfolded = f.fold && !f.folded;
    if (unfolded) {
      box(0, 0, 0, w, d, h * 0.45, color);
      for (const x of [0.04, 0.52]) box(w * x, d * 0.04, h * 0.45, w * 0.44, d * 0.18, 7, LIGHT);
      return;
    }
    box(0, 0, 0, w, d, h * 0.4, color);
    box(0, 0, 0, w, d * 0.2, h, color);
    const arm = Math.min(w * 0.1, 18);
    for (const x of [0, w - arm]) box(x, d * 0.2, 0, arm, d * 0.8, h * 0.62, color);
    const seats = w > 110 ? 2 : 1, seat = (w - 2 * arm) / seats;
    for (let i = 0; i < seats; i++) box(arm + seat * i + 1, d * 0.2, h * 0.4, seat - 2, d * 0.77, h * 0.1, LIGHT);
  },
  bed(f, box) {
    const { w, d, h, color } = f;
    box(0, 0, 0, w, d, h * 0.6, 'b79770');
    box(0, 0, h * 0.6, w, d, h * 0.4, color);
    const n = w > 110 ? 2 : 1;
    for (let i = 0; i < n; i++) box(w * (i / n) + 6, 8, h, w / n - 12, d * 0.18, 8, LIGHT);
    box(0, 0, 0, w, 5, h + 40, 'b79770');
  },
  chair(f, box) {
    const { w, d, h, color } = f, seat = h * 0.55;
    for (const x of [0.06, 0.84]) for (const y of [0.06, 0.84]) box(w * x, d * y, 0, w * 0.1, d * 0.1, seat, DARK);
    box(0, 0, seat, w, d, h * 0.07, color);
    box(0, 0, seat, w, d * 0.1, h - seat, color);
  },
  table(f, box) {
    const { w, d, h, color } = f;
    for (const x of [0.04, 0.9]) for (const y of [0.04, 0.9]) box(w * x, d * y, 0, w * 0.06, d * 0.06, h * 0.93, DARK);
    box(0, 0, h * 0.92, w, d, h * 0.08, color);
  },
  cabinet(f, box) {
    const { w, d, h, color } = f;
    if (f.fold && !f.folded) {
      // Folding desk: the slim cabinet stays at the back, the top drops forward on a leg.
      const back = Math.min(d, f.fold.d), top = h * 0.52;
      box(0, 0, 0, w, back, h, color);
      box(0, back, top, w, d - back, 2.4, color);
      box(w * 0.08, d - 5, 0, w * 0.84, 2, top, DARK);
      return;
    }
    box(0, 0, 0, w, d - 2, h, color);
    const panels = f.drawers || f.doors || 1;
    for (let i = 0; i < panels; i++) {
      const open = f.doors && f.open?.[i];
      const pw = f.drawers ? w : w / panels, ph = f.drawers ? h / panels : h;
      const x = f.drawers ? 0 : pw * i, z = f.drawers ? ph * i : 0;
      if (open) {
        const edge = hingesRight(f, i) ? w - 1.8 : 0;
        box(edge, d, 0, 1.8, doorWidth(f), h, color);
        box(x + 1, d - 2.4, 2, pw - 2, 0.5, h - 4, '2f302f');
      } else {
        box(x + 0.6, d - 2, z + 0.6, pw - 1.2, 2, ph - 1.2, color);
        const handle = Math.min(14, pw * 0.4);
        box(x + (pw - handle) / 2, d, z + ph - 9, handle, 1.5, 1.6, DARK);
      }
    }
    if (f.sink) {
      box(0, 0, h, w, d, 2, 'b79770');
      box(w * 0.18, d * 0.18, h + 2, w * 0.64, d * 0.6, 0.6, '769193');
      box(w * 0.49, d * 0.07, h + 2, 2, 2, 20, DARK);
      box(w * 0.49, d * 0.07, h + 20, 2, d * 0.22, 2, DARK);
    }
  },
  appliance(f, box) {
    const { w, d, h, color } = f;
    box(0, 0, 0, w, d - 2, h, color);
    box(0.6, d - 2, 3, w - 1.2, 2, h - 4, color);
    box(w * 0.2, d, h - 12, w * 0.6, 1.5, 2, DARK);
  },
  shelves(f, box) {
    const { w, d, h, color } = f;
    for (const x of [0, w - 2]) box(x, 0, 0, 2, d, h, color);
    const levels = Math.max(2, Math.round(h / 35));
    for (let i = 0; i <= levels; i++) box(2, 0, ((h - 2) * i) / levels, w - 4, d, 2, color);
  },
  plant(f, box) {
    const { w, d, h, color } = f;
    box(w * 0.22, d * 0.22, 0, w * 0.56, d * 0.56, h * 0.3, 'b06f4e');
    box(w * 0.46, d * 0.46, h * 0.3, w * 0.08, d * 0.08, h * 0.3, '6c5037');
    box(0, 0, h * 0.5, w, d, h * 0.3, color);
    box(w * 0.18, d * 0.18, h * 0.8, w * 0.64, d * 0.64, h * 0.2, color);
  },
  radiator(f, box) {
    const { w, d, h, color } = f;
    box(0, 0, 0, w, d * 0.7, h, color);
    for (let x = 1; x < w - 2; x += 5) box(x, d * 0.7, 2, 2.5, d * 0.3, h - 4, 'd2d4cd');
  },
  mesh: () => [],
};

export function boxesFor(f) {
  const out = [];
  const result = RECIPES[f.shape](f, (...box) => out.push(box));
  return Array.isArray(result) ? result : out;
}
