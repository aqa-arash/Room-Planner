import { h, button, numberField, selectField } from '../dom.js';
import { CATALOG, SHAPES } from '../../core/catalog.js';
import * as schema from '../../core/schema.js';
import { uid } from '../../core/ids.js';
import { readFurnitureFile } from '../../io/importers.js';
import { download } from '../../io/files.js';
import { toast } from '../dialog.js';

const tile = (app, t) => button([h('i', { class: 'swatch', style: `background:#${t.color}` }), h('span', {}, t.name), h('span', { class: 'muted' }, `${t.w} × ${t.d} × ${t.h}`)],
  () => app.actions.insert(t), { class: 'item' });

const blank = { name: '', w: 60, d: 40, h: 75, z: 0, color: '#c49b71', shape: 'box', doors: 0, fold: 0 };
let draft = { ...blank };
const importOptions = { unit: 'cm', up: 'z' };
let formOpen = false, importOpen = false;

function customForm(app) {
  const num = (key, label, opts) => numberField(label, draft[key], (v) => { draft[key] = v; }, opts);
  return h('details', { open: formOpen, ontoggle: (e) => { formOpen = e.target.open; } },
    h('summary', {}, 'Create your own'),
    h('form', {
      onsubmit: (e) => {
        e.preventDefault();
        try {
          const template = schema.template({ ...draft, key: uid(), doors: Number(draft.doors), fold: draft.fold > draft.d ? { d: draft.fold } : undefined, shape: draft.doors > 0 ? 'cabinet' : draft.shape });
          const added = app.store.addCustom([template]);
          if (added < 0) return;
          if (!added) return toast('That item is already in My furniture, or the library is full');
          draft = { ...blank };
          formOpen = false;
          app.render();
          toast(`${template.name} added to My furniture`);
        } catch (err) { toast(err.message); }
      },
    },
    h('label', { class: 'pad' }, 'Name', h('input', { value: draft.name, required: true, maxLength: 60, oninput: (e) => { draft.name = e.target.value; } })),
    h('div', { class: 'grid' },
      num('w', 'Width', { min: 1 }), num('d', 'Depth', { min: 1 }), num('h', 'Height', { min: 0.5, max: 600 }), num('z', 'Off floor', { max: 600 }),
      selectField('Looks like', draft.shape, SHAPES.map((s) => [s, s]), (v) => { draft.shape = v; }),
      h('label', {}, 'Colour', h('input', { type: 'color', value: draft.color, oninput: (e) => { draft.color = e.target.value; } })),
      selectField('Swing doors', String(draft.doors), [['0', 'None'], ['1', 'One'], ['2', 'Two']], (v) => { draft.doors = Number(v); }),
      num('fold', 'Unfolded depth (0 = fixed)', {})),
    h('button', { class: 'primary wide' }, 'Save to My furniture')));
}

function importer(app) {
  const input = h('input', {
    type: 'file', accept: '.json,.csv,.obj,.stl', hidden: true,
    onchange: async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        const count = app.store.addCustom(await readFurnitureFile(file, importOptions));
        if (count >= 0) toast(count ? `${count} item(s) added to My furniture` : 'Nothing new: these are already in My furniture, or the library is full');
      } catch (err) { toast(err.message); }
    },
  });
  return h('details', { open: importOpen, ontoggle: (e) => { importOpen = e.target.open; } },
    h('summary', {}, 'Import from a file'),
    h('p', { class: 'muted pad' }, 'JSON or CSV with name, width, depth, height (cm) and optional elevation, color, shape, doors. OBJ or STL 3D models up to 5,000 triangles.'),
    h('div', { class: 'grid' },
      selectField('Model units', importOptions.unit, [['mm', 'millimetres'], ['cm', 'centimetres'], ['m', 'metres']], (v) => { importOptions.unit = v; }),
      selectField('Model up axis', importOptions.up, [['z', 'Z up (CAD)'], ['y', 'Y up (OBJ)']], (v) => { importOptions.up = v; })),
    input,
    h('div', { class: 'row' }, button('Choose file', () => input.click(), { class: 'primary' }),
      button('CSV example', () => download('furniture-example.csv', 'name,width,depth,height,elevation,color,shape,doors\nBookcase,80,30,180,0,#b48153,shelves,0\nSideboard,140,45,75,0,#c49b71,cabinet,2\n', 'text/csv'))));
}

export function libraryPanel(app) {
  const groups = [...new Set(CATALOG.map((t) => t.group))];
  return [
    h('h2', {}, 'Add furniture'),
    h('p', { class: 'muted' }, 'Tap to place an item, then set its real size. Sizes are W × D × H in cm.'),
    customForm(app),
    importer(app),
    app.store.custom.length > 0 && h('h3', {}, 'My furniture'),
    ...app.store.custom.map((t) => h('div', { class: 'row nowrap' }, tile(app, t),
      button('×', () => app.confirm('Remove from library?', `${t.name}. Copies already placed stay.`, 'Remove', () => app.store.removeCustom(t.key)), { class: 'danger', 'aria-label': `Remove ${t.name}` }))),
    ...groups.flatMap((g) => [h('h3', {}, g), ...CATALOG.filter((t) => t.group === g).map((t) => tile(app, t))]),
  ];
}
