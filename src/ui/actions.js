/** User intentions on items, shared by panels, toolbar, canvas and keyboard. */
import { context, place, blockerKeys, newBlocker, swingBlocker, slide, hitsWall, rotateTo } from '../core/collision.js';
import { createItem, toggleFold, arrangeDining, footprint } from '../core/items.js';
import { LIMITS } from '../core/schema.js';
import { uid } from '../core/ids.js';
import { toast } from './dialog.js';

export function createActions(app) {
  const { store } = app;
  const selected = () => store.design.items.find((f) => f.id === app.selection?.id);

  /** Applies an edit to one item and rejects it if it creates a new collision. */
  function editItem(item, fn) {
    const before = store.begin();
    const known = blockerKeys(context(store.design), item);
    fn(item);
    const blocked = newBlocker(context(store.design), item, known);
    if (blocked) {
      store.restore(before);
      toast(`Blocked by ${blocked}. Move it clear first.`);
      return store.emit();
    }
    store.commit(before);
  }

  const homes = new WeakMap();

  function insert(source, copy = false) {
    if (store.design.items.length >= LIMITS.items) return toast('Item limit reached');
    const f = copy ? { ...structuredClone(source), id: uid(), name: `${source.name} copy`.slice(0, 60), lock: false } : createItem(source);
    if (!place(context(store.design), f, app.focus ?? app.viewCentre())) return toast('No clear space. Move or remove an item first.');
    app.selection = { kind: 'item', id: f.id };
    app.tab = 'furniture';
    app.setTool(null);
    store.change((d) => d.items.push(f));
  }

  function remove() {
    const f = selected();
    if (!f || f.lock) return;
    app.selection = null;
    store.change((d) => { d.items = d.items.filter((g) => g.id !== f.id); });
  }

  function toggleDoor(f, i) {
    if (f.lock) return;
    if (!f.open?.[i]) {
      const hit = swingBlocker(context(store.design), f, i);
      if (hit) return toast(`Door swing blocked by ${hit}.`);
    }
    editItem(f, () => { f.open = [0, 1].map((k) => (k === i ? !f.open?.[k] : !!f.open?.[k])); });
  }

  return {
    selected, editItem, insert, remove, toggleDoor,
    /** Moves a stray item to a free spot inside the room. */
    bringInside(f) {
      if (f.lock) return;
      const moved = structuredClone(f);
      const others = { ...store.design, items: store.design.items.filter((g) => g.id !== f.id) };
      if (!place(context(others), moved, [f.x, f.y])) return toast('No clear space inside. Make some room first.');
      store.change(() => { Object.assign(f, { x: moved.x, y: moved.y, rot: moved.rot }); });
    },
    /** Opens or closes every room door and cabinet door together. */
    toggleAllDoors() {
      const anyOpen = (d) => d.room.openings.some((o) => o.open) || d.items.some((f) => !f.lock && f.open?.some(Boolean));
      const open = !anyOpen(store.design);
      let stuck = 0;
      store.change((d) => {
        d.room.openings.filter((o) => o.type === 'door').forEach((o) => { o.open = open; });
        for (const f of d.items.filter((g) => g.doors && !g.lock)) {
          f.open = [];
          for (let i = 0; open && i < f.doors; i++) {
            if (swingBlocker(context(d), f, i)) stuck++;
            else f.open[i] = true;
          }
        }
      });
      if (stuck) toast(`${stuck} cabinet door(s) stayed shut: something is in the way.`);
    },
    fold: (f) => !f.lock && editItem(f, toggleFold),
    rotate(f, deg) {
      if (f.lock) return;
      const before = store.begin();
      // Turning back returns the item to where it was, even if it had to be eased off a wall.
      const kept = homes.get(f);
      const home = kept && kept.last[0] === f.x && kept.last[1] === f.y ? kept.home : [f.x, f.y];
      let hit = rotateTo(context(store.design), f, deg, home);
      if (hit) hit = rotateTo(context(store.design), f, deg);
      homes.set(f, { home, last: [f.x, f.y] });
      if (hit) toast(`Blocked by ${hit}. Move it clear first.`);
      store.commit(before);
    },
    nudge(dx, dy) {
      const f = selected();
      if (f && !f.lock) store.change((d) => slide(context(d), f, f.x + dx, f.y + dy));
    },
    dining(seats) {
      const items = store.design.items;
      const table = items.find((f) => f.id === app.selection?.id && f.shape === 'table') ?? items.find((f) => f.type === 'dining-table');
      if (!table) return toast('Add a dining table first.');
      if (!items.some((f) => f.type === 'chair')) return toast('Add some chairs first.');
      if (items.some((f) => f.lock && (f === table || f.type === 'chair'))) return toast('Unlock the dining set first.');
      store.change((d) => {
        const before = new Map(d.items.map((f) => [f.id, { x: f.x, y: f.y, rot: f.rot }]));
        arrangeDining(d.items, table, seats);
        // A chair that would end up in a wall is tucked in instead, or left where it was.
        const ctx = context(d);
        const inWall = (f) => f.type === 'chair' && hitsWall(ctx, [footprint(f)]);
        if (!d.items.some(inWall)) return;
        const tucked = structuredClone(d.items);
        arrangeDining(tucked, table, 0);
        for (const f of d.items.filter(inWall)) {
          const t = tucked.find((g) => g.id === f.id);
          Object.assign(f, { x: t.x, y: t.y, rot: t.rot });
          if (inWall(f)) Object.assign(f, before.get(f.id));
        }
        toast('Some chairs are kept in: a wall is too close.');
      });
    },
  };
}
