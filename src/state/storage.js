import * as schema from '../core/schema.js';

const KEY = 'room-planner.project';

export function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    return raw ? { project: schema.project(JSON.parse(raw)) } : {};
  } catch {
    // Keep unreadable data aside rather than overwriting it.
    if (raw) try { localStorage.setItem(`${KEY}.damaged`, raw); } catch { /* storage full */ }
    return { damaged: !!raw };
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
