/** Furniture files: JSON and CSV definitions, OBJ and STL 3D models. */
import * as schema from '../core/schema.js';
import { uid } from '../core/ids.js';
import { round } from '../core/geometry.js';

export const UNITS = { mm: 0.1, cm: 1, m: 100 };
const ALIASES = { width: 'w', depth: 'd', height: 'h', elevation: 'z', colour: 'color' };

function normalise(entry) {
  const out = { key: uid() };
  for (const [k, v] of Object.entries(entry)) out[ALIASES[k.toLowerCase()] ?? k.toLowerCase()] = v;
  for (const k of ['w', 'd', 'h', 'z', 'doors', 'drawers']) if (out[k] !== undefined && out[k] !== '') out[k] = Number(out[k]);
  if (out.z === '') delete out.z;
  if (out.hingeright !== undefined) { out.hingeRight = out.hingeright; delete out.hingeright; }
  for (const k of ['overlap', 'hingeRight']) if (typeof out[k] === 'string') out[k] = /^(true|yes|1)$/i.test(out[k]);
  return schema.template(out);
}

export function fromJSON(source) {
  let data;
  try { data = JSON.parse(source); } catch { throw new Error('This is not valid JSON. Check for a missing quote or comma.'); }
  const entries = Array.isArray(data) ? data : data.furniture ?? [data];
  return entries.map(normalise);
}

function csvRows(source) {
  const rows = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',' || ch === '\n') {
      rows.at(-1).push(cell.trim());
      cell = '';
      if (ch === '\n') rows.push([]);
    } else if (ch !== '\r') cell += ch;
  }
  rows.at(-1).push(cell.trim());
  return rows.filter((r) => r.some(Boolean));
}

export function fromCSV(source) {
  const [head, ...rows] = csvRows(source.replace(/^\uFEFF/, ''));
  if (!head || !rows.length) throw new Error('CSV needs a header row and at least one item');
  return rows.map((r) => normalise(Object.fromEntries(head.map((h, i) => [h, r[i] ?? '']))));
}

export function parseOBJ(source) {
  const vertices = [], triangles = [];
  for (const line of source.split('\n')) {
    const [tag, ...rest] = line.trim().split(/\s+/);
    if (tag === 'v') vertices.push(rest.slice(0, 3).map(Number));
    if (tag !== 'f') continue;
    const face = rest.map((r) => {
      const i = parseInt(r, 10);
      return vertices[i < 0 ? vertices.length + i : i - 1];
    });
    for (let i = 1; i + 1 < face.length; i++) triangles.push([...face[0] ?? [], ...face[i] ?? [], ...face[i + 1] ?? []]);
  }
  return triangles;
}

export function parseSTL(buffer) {
  const view = new DataView(buffer);
  const count = buffer.byteLength >= 84 ? view.getUint32(80, true) : -1;
  if (buffer.byteLength === 84 + count * 50) {
    return Array.from({ length: Math.min(count, schema.LIMITS.triangles + 1) }, (_, i) =>
      Array.from({ length: 9 }, (_, k) => view.getFloat32(84 + i * 50 + 12 + k * 4, true)));
  }
  const source = new TextDecoder().decode(buffer);
  const vertices = [...source.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)].map((m) => m.slice(1, 4).map(Number));
  return Array.from({ length: Math.floor(vertices.length / 3) }, (_, i) => vertices.slice(i * 3, i * 3 + 3).flat());
}

/** Converts model triangles to a template: room axes, centimetres, vertices normalised to 0..1. */
export function fromMesh(name, triangles, { unit = 'cm', up = 'z', color = 'b0a596' } = {}) {
  if (!triangles.length) throw new Error('No triangles found in the model');
  if (triangles.length > schema.LIMITS.triangles) throw new Error(`Model is too detailed (limit ${schema.LIMITS.triangles} triangles). Simplify it first.`);
  const k = UNITS[unit];
  // Target axes: x = width, y = depth (towards front), z = up.
  const axes = (x, y, z) => (up === 'y' ? [x, z, y] : [x, -y, z]).map((v) => v * k);
  const tris = triangles.map((t) => [0, 3, 6].map((i) => axes(t[i], t[i + 1], t[i + 2])));
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const p of tris.flat()) p.forEach((v, i) => { min[i] = Math.min(min[i], v); max[i] = Math.max(max[i], v); });
  const size = max.map((v, i) => Math.max(1, round(v - min[i])));
  const mesh = tris.map((t) => t.flatMap((p) => p.map((v, i) => Math.round(((v - min[i]) / size[i]) * 1000) / 1000)));
  return schema.template({ key: uid(), name, w: size[0], d: size[1], h: size[2], color, shape: 'mesh', mesh });
}

export async function readFurnitureFile(file, options) {
  if (file.size > 10_000_000) throw new Error('File is larger than 10 MB');
  const ext = file.name.split('.').pop().toLowerCase();
  const name = file.name.replace(/\.[^.]+$/, '');
  if (ext === 'json') return fromJSON(await file.text());
  if (ext === 'csv') return fromCSV(await file.text());
  if (ext === 'obj') return [fromMesh(name, parseOBJ(await file.text()), options)];
  if (ext === 'stl') return [fromMesh(name, parseSTL(await file.arrayBuffer()), options)];
  throw new Error('Use a .json, .csv, .obj or .stl file');
}
