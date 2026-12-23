/** A neutral starter room shown on first visit. */
import { CATALOG } from './catalog.js';
import { createItem, setBoundsPosition } from './items.js';
import { newDesign } from './schema.js';
import { opening } from './walls.js';

export function sampleDesign() {
  const design = newDesign('Sample studio', 450, 380);
  const [top, right, bottom] = design.room.walls;
  design.room.openings.push(opening('window', top, 150), opening('window', right, 110), opening('door', bottom, 40));
  const add = (type, left, y, extra = {}) => {
    const f = Object.assign(createItem(CATALOG.find((c) => c.key === type)), extra);
    setBoundsPosition(f, left, y);
    design.items.push(f);
  };
  add('rug', 20, 150);
  add('sofabed', 20, 160, { rot: 270 });
  add('coffee-table', 130, 188, { rot: 90 });
  add('tv', 443, 150, { rot: 90 });
  add('dining-table', 290, 40);
  add('chair', 312, 8);
  add('chair', 312, 112, { rot: 180 });
  add('wardrobe', 0, 0);
  add('radiator', 150, 0);
  return design;
}
