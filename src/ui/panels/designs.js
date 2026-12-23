import { h, button } from '../dom.js';
import { thumbnail } from '../../render/thumbnail.js';
import * as schema from '../../core/schema.js';
import { download } from '../../io/files.js';
import { toast, ask } from '../dialog.js';

function importer(app) {
  return h('input', {
    type: 'file', accept: '.json', hidden: true,
    onchange: async (e) => {
      try {
        const file = e.target.files[0];
        if (!file) return;
        if (file.size > 50_000_000) throw new Error('File is larger than 50 MB');
        const incoming = schema.project(JSON.parse(await file.text()));
        app.confirm('Import designs?', `Adds ${incoming.designs.length} design(s) to your list. Nothing is replaced.`, 'Import', () => {
          const n = app.store.merge(incoming);
          app.selection = null;
          app.fit();
          toast(n ? `${n} design(s) imported` : 'You already have all of these designs');
        });
      } catch (err) { toast(err instanceof SyntaxError ? 'That file is not a valid planner backup.' : err.message); } finally { e.target.value = ''; }
    },
  });
}

export function designsPanel(app) {
  const { store } = app;
  const input = importer(app);
  const card = (d) => {
    const current = d.id === store.design.id;
    return h('div', { class: `card ${current ? 'current' : ''}` },
      thumbnail(d),
      h('b', {}, d.name), current && h('span', { class: 'tag' }, 'Editing'),
      h('p', { class: 'muted' }, `${new Date(d.updated).toLocaleString()} · ${d.items.length} items`),
      h('div', { class: 'row pad' },
        !current && button('Open', () => app.openDesign(d.id), { class: 'primary' }),
        button('Duplicate', () => store.copyDesign(`${d.name} copy`.slice(0, 60), d) || (store.full() && toast('Design limit reached'))),
        button('Rename', () => ask({ title: 'Rename design', value: d.name, ok: 'Rename', onOk: (name) => store.rename(d.id, name) })),
        store.project.designs.length > 1 && button('Delete', () => app.confirm('Delete design?', `${d.name} cannot be recovered.`, 'Delete', () => { app.selection = null; store.remove(d.id); }), { class: 'danger' })));
  };
  return [
    h('h2', {}, 'Designs'),
    h('p', { class: 'muted' }, 'Each design keeps its own walls and furniture. Saved in this browser; export a backup to keep them safe.'),
    h('div', { class: 'row pad' },
      button('New empty room', () => ask({ title: 'New design', value: `Idea ${store.project.designs.length + 1}`, ok: 'Create', onOk: (name) => { app.selection = null; if (!store.blankDesign(name)) toast('Design limit reached'); app.tab = 'room'; app.fit(); } })),
      button('Export all', () => download(`room-designs-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(store.project), 'application/json')),
      button('Import', () => input.click()),
      input),
    ...store.project.designs.map(card),
  ];
}
