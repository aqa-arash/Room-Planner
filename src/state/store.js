/** Owns the project, undo history and persistence. All edits go through here. */
import { FORMAT, LIMITS, newDesign, design as validate } from '../core/schema.js';
import { sampleDesign } from '../core/sample.js';
import { uid } from '../core/ids.js';
import { load, save } from './storage.js';

const HISTORY = 80;
const snapshot = (d) => JSON.stringify({ room: d.room, items: d.items });

export class Store {
  constructor() {
    const { project, damaged, backedUp } = load();
    this.damaged = !!damaged;
    this.backedUp = !!backedUp;
    this.onError = () => {};
    const first = project ? null : sampleDesign();
    this.project = project ?? { format: FORMAT, version: 1, activeId: first.id, designs: [first], custom: [] };
    this.history = new Map();
    this.listeners = [];
    this.saved = true;
  }

  get design() { return this.project.designs.find((d) => d.id === this.project.activeId); }
  get custom() { return this.project.custom; }
  get stacks() {
    if (!this.history.has(this.design.id)) this.history.set(this.design.id, { past: [], future: [] });
    return this.history.get(this.design.id);
  }
  subscribe(fn) { this.listeners.push(fn); }
  emit() { this.listeners.forEach((fn) => fn()); }
  persist() {
    this.saved = save(this.project);
    this.emit();
    if (!this.saved) this.onError('Not saved: browser storage is full or blocked. Export a backup.');
  }
  /** Picks up edits made in another tab, so this one never overwrites them with stale data. */
  sync() {
    const { project } = load();
    if (!project) return;
    const active = this.project.activeId;
    this.project = project;
    if (project.designs.some((d) => d.id === active)) project.activeId = active;
    this.history.clear();
    this.emit();
    if (!project.designs.some((d) => d.id === active)) this.onError('The design you had open was deleted in another tab.');
  }

  /** Records an undo step if the design differs from `before`. */
  commit(before) {
    if (before === snapshot(this.design)) return this.emit();
    // Never keep a change that would be refused when the page is next loaded.
    try {
      validate(this.design);
    } catch (err) {
      this.restore(before);
      this.emit();
      return this.onError(`Change undone: ${err.message.toLowerCase()} or over the limit.`);
    }
    this.stacks.past.push(before);
    if (this.stacks.past.length > HISTORY) this.stacks.past.shift();
    this.stacks.future = [];
    this.design.updated = Date.now();
    this.persist();
  }
  begin() { return snapshot(this.design); }
  change(fn) {
    const before = this.begin();
    fn(this.design);
    this.commit(before);
  }
  restore(state) { Object.assign(this.design, JSON.parse(state)); }
  step(from, to) {
    const state = this.stacks[from].pop();
    if (!state) return;
    this.stacks[to].push(snapshot(this.design));
    this.restore(state);
    this.persist();
  }
  undo() { this.step('past', 'future'); }
  redo() { this.step('future', 'past'); }

  full() { return this.project.designs.length >= LIMITS.designs; }
  /** Adds a design; `activate: false` keeps working on the current one (a saved copy). */
  addDesign(design, activate = true) {
    if (this.full()) return false;
    this.project.designs.push(design);
    const previous = this.project.activeId;
    if (activate) this.project.activeId = design.id;
    this.persist();
    if (this.saved) return true;
    this.project.designs.pop();
    this.project.activeId = previous;
    this.emit();
    return false;
  }
  copyDesign(name, source = this.design, activate = false) {
    return this.addDesign({ ...structuredClone(source), id: uid(), name, updated: Date.now() }, activate);
  }
  blankDesign(name) { return this.addDesign(newDesign(name)); }
  open(id) { this.project.activeId = id; this.persist(); }
  rename(id, name) { this.project.designs.find((d) => d.id === id).name = name; this.persist(); }
  remove(id) {
    if (this.project.designs.length < 2) return false;
    this.project.designs = this.project.designs.filter((d) => d.id !== id);
    if (this.project.activeId === id) this.project.activeId = this.project.designs[0].id;
    this.persist();
    return true;
  }
  addCustom(incoming) {
    // Importing the same file twice must not fill the library with repeats.
    const content = ({ key, ...rest }) => JSON.stringify(rest);
    const have = new Set(this.custom.map(content));
    const templates = incoming.filter((t) => !have.has(content(t)));
    if (incoming.length && !templates.length) return 0;
    const room = LIMITS.custom - this.custom.length;
    const count = Math.min(room, templates.length);
    this.custom.push(...templates.slice(0, count));
    this.persist();
    if (this.saved || !count) return count;
    this.custom.splice(-count);
    this.emit();
    return -1;
  }
  removeCustom(key) { this.project.custom = this.custom.filter((t) => t.key !== key); this.persist(); }
  /** Imported designs are added alongside; nothing existing is replaced and exact repeats are skipped. */
  merge(incoming) {
    const content = ({ name, room, items }) => JSON.stringify([name, room, items]);
    const have = new Set(this.project.designs.map(content));
    const designs = incoming.designs.filter((d) => !have.has(content(d))).slice(0, LIMITS.designs - this.project.designs.length).map((d) => ({ ...d, id: uid() }));
    this.project.designs.push(...designs);
    if (designs.length) this.project.activeId = designs[0].id;
    this.addCustom(incoming.custom);
    this.persist();
    return designs.length;
  }
}
