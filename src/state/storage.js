import * as schema from '../core/schema.js';

export const KEY = 'room-planner.project';

/** Keeps every design that is still readable when one part of the data is bad. */
function salvage(data) {
  const readable = (list, check) => (Array.isArray(list) ? list : []).filter((x) => { try { check(x); return true; } catch { return false; } });
  try {
    return schema.project({ ...data, designs: readable(data.designs, schema.design), custom: readable(data.custom, schema.template) });
  } catch {
    return undefined;
  }
}

export function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    return raw ? { project: schema.project(JSON.parse(raw)) } : {};
  } catch {
    if (!raw) return {};
    // Keep the unreadable original aside before anything overwrites it.
    let backedUp = false;
    try { localStorage.setItem(`${KEY}.damaged-${Date.now()}`, raw); backedUp = true; } catch { /* storage full */ }
    let project;
    try { project = salvage(JSON.parse(raw)); } catch { /* not JSON */ }
    return { project, damaged: true, backedUp };
  }
}

export function save(project) {
  try {
    localStorage.setItem(KEY, JSON.stringify(project));
    return true;
  } catch {
    return false;
  }
}
