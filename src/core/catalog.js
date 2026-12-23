/** Generic furniture. w = width, d = depth, h = height, z = height off the floor. */
const t = (key, group, name, w, d, h, color, extra = {}) => ({ key, group, name, w, d, h, z: 0, color, shape: 'box', ...extra });

export const CATALOG = [
  t('sofa', 'Seating', 'Sofa', 180, 90, 85, 'd7c6ab', { shape: 'sofa' }),
  t('sofabed', 'Seating', 'Sofa bed', 160, 90, 90, 'd7c6ab', { shape: 'sofa', fold: { d: 190 } }),
  t('armchair', 'Seating', 'Armchair', 84, 85, 82, 'ae8267', { shape: 'sofa' }),
  t('chair', 'Seating', 'Chair', 45, 50, 82, '4a5a61', { shape: 'chair', overlap: true }),
  t('bed-double', 'Sleeping', 'Double bed', 140, 200, 50, '93aea9', { shape: 'bed' }),
  t('bed-single', 'Sleeping', 'Single bed', 90, 200, 50, '93aea9', { shape: 'bed' }),
  t('wardrobe', 'Sleeping', 'Wardrobe', 120, 60, 205, 'd6cbb7', { shape: 'cabinet', doors: 2 }),
  t('dining-table', 'Tables & desks', 'Dining table', 90, 90, 75, 'efece6', { shape: 'table' }),
  t('coffee-table', 'Tables & desks', 'Coffee table', 95, 50, 45, 'ba8655', { shape: 'table' }),
  t('desk', 'Tables & desks', 'Desk', 120, 65, 75, 'ca9e70', { shape: 'table' }),
  t('fold-desk', 'Tables & desks', 'Folding wall desk', 60, 16, 80, 'e8e8e4', { shape: 'cabinet', z: 65, fold: { d: 95, h: 145, z: 0 } }),
  t('base-1', 'Kitchen', 'Base cabinet, 1 door', 40, 60, 85, 'bc8c69', { shape: 'cabinet', doors: 1 }),
  t('base-2', 'Kitchen', 'Base cabinet, 2 doors', 80, 60, 85, 'ce9e78', { shape: 'cabinet', doors: 2 }),
  t('drawers', 'Kitchen', 'Drawer unit', 40, 60, 85, 'bc8c69', { shape: 'cabinet', drawers: 3 }),
  t('sink', 'Kitchen', 'Sink base', 80, 60, 85, '84afa5', { shape: 'cabinet', doors: 2, sink: true }),
  t('pantry', 'Kitchen', 'Tall pantry', 60, 58, 200, 'edeae0', { shape: 'cabinet', doors: 1 }),
  t('fridge', 'Kitchen', 'Fridge', 60, 60, 180, 'd5dddc', { shape: 'appliance' }),
  t('freezer', 'Kitchen', 'Freezer', 60, 55, 85, 'dedfd9', { shape: 'appliance' }),
  t('dishwasher', 'Kitchen', 'Dishwasher', 60, 60, 85, 'abb9bd', { shape: 'appliance' }),
  t('waste', 'Kitchen', 'Waste cabinet', 36, 24, 89, 'fafaf9', { shape: 'cabinet', drawers: 2 }),
  t('storage', 'Storage & decor', 'Cabinet', 80, 40, 90, 'c49b71', { shape: 'cabinet', doors: 2 }),
  t('shelving', 'Storage & decor', 'Open shelving', 160, 30, 100, 'b48153', { shape: 'shelves' }),
  t('wall-shelf', 'Storage & decor', 'Wall shelf', 70, 30, 72, 'bc8855', { shape: 'shelves', z: 130 }),
  t('wall-rack', 'Storage & decor', 'Wall rack', 40, 15, 98, 'd3ae87', { shape: 'shelves', z: 90 }),
  t('tv', 'Storage & decor', 'Wall TV', 130, 7, 74, '253849', { z: 75 }),
  t('rug', 'Storage & decor', 'Rug', 200, 150, 1, 'c8b799', { shape: 'rug', overlap: true }),
  t('plant', 'Storage & decor', 'Plant', 45, 45, 110, '5f8a62', { shape: 'plant' }),
  t('radiator', 'Fixtures', 'Radiator', 120, 10, 60, 'e4e5e0', { z: 12, shape: 'radiator', fixture: 'radiator', overlap: true }),
  t('column', 'Fixtures', 'Column / chimney', 30, 30, 250, 'b9bcb4', { fixture: 'column' }),
];

export const SHAPES = ['box', 'sofa', 'bed', 'chair', 'table', 'cabinet', 'shelves', 'appliance', 'rug', 'plant'];
