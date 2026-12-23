import { context } from '../core/collision.js';
import { footprint } from '../core/items.js';
import { contentBounds } from './plan.js';

const NS = 'http://www.w3.org/2000/svg';

export function thumbnail(design) {
  const ctx = context(design);
  const b = contentBounds(design, ctx);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `${b.x - 10} ${b.y - 10} ${b.w + 20} ${b.d + 20}`);
  const poly = (points, fill) => {
    const el = document.createElementNS(NS, 'polygon');
    el.setAttribute('points', points.join(' '));
    el.setAttribute('fill', fill);
    svg.append(el);
  };
  ctx.rooms.forEach((r) => poly(r.polygon, '#faf2e1'));
  design.items.forEach((f) => poly(footprint(f), `#${f.color}`));
  ctx.shapes.forEach((s) => poly(s.quad, '#29413e'));
  return svg;
}
