/** Canvas painting and pointer interaction. */
import { $ } from './dom.js';
import { context, issues, slide, rotateTo, resize } from '../core/collision.js';
import { footprint } from '../core/items.js';
import * as walls from '../core/walls.js';
import { clamp, dist, pointInPolygon, project, round } from '../core/geometry.js';
import { drawPlan, contentBounds } from '../render/plan.js';
import { drawView } from '../render/view3d.js';
import { LIMITS } from '../core/schema.js';
import { toast } from './dialog.js';

export function createCanvas(app) {
  const canvas = $('c');
  const g = canvas.getContext('2d');
  const { store } = app;
  let drag = null, view = null, ratio = 1;
  const pointers = new Map();
  let pinch = null;
  // The plan's framing is frozen between fits so the drawing does not jump while editing.
  let frame = null, frameId = null;

  function refit() { frame = null; }

  function paint() {
    ratio = Math.min(devicePixelRatio, app.three ? 1.35 : 2);
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio)), height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    const design = store.design;
    const ctx = context(design);
    app.alerts = issues(ctx);
    if (app.three) {
      drawView(g, { design, ctx, camera: app.camera, width, height, zoom: app.zoom, pan: app.pan.map((n) => n * ratio), selection: app.selection });
    } else {
      if (!frame || frameId !== design.id) { frame = contentBounds(design, ctx); frameId = design.id; }
      // Leave the strip under the drawing toolbar free so the top wall can be tapped.
      const inset = app.tool === 'draw' ? ($('drawbar').offsetHeight + 8) * ratio : 0;
      const scale = Math.min(width / (frame.w + 90), (height - inset) / (frame.d + 90)) * app.zoom;
      view = { scale, ox: width / 2 - (frame.x + frame.w / 2) * scale + app.pan[0] * ratio, oy: (height + inset) / 2 - (frame.y + frame.d / 2) * scale + app.pan[1] * ratio };
      drawPlan(g, { design, ctx, view, width, height, ratio, alerts: app.alerts, selection: app.selection, grid: app.grid, measure: app.tool === 'measure' ? app.measure : null, draft: app.tool === 'draw' ? app.draft : null });
    }
    drawHandles();
    $('caption').textContent = caption();
  }

  const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

  /**
   * Touch points of the selected item, in canvas pixels: a resize point on each corner,
   * a move point in the middle and a rotate point on a stem behind it.
   */
  function handles() {
    const f = app.actions.selected();
    if (!f || f.lock || app.tool || app.three) return null;
    const toScreen = ([x, y]) => [x * view.scale + view.ox, y * view.scale + view.oy];
    const centre = toScreen([f.x, f.y]);
    const away = (p, extra, min = 0) => {
      const len = Math.hypot(p[0] - centre[0], p[1] - centre[1]) || 1;
      const reachOut = Math.max(len + extra * ratio, min * ratio);
      return [0, 1].map((k) => centre[k] + ((p[k] - centre[k]) / len) * reachOut);
    };
    const corners = footprint(f);
    // Small items keep their corner points apart from the move point.
    const list = corners.map((corner, i) => ({ type: 'resize', at: away(toScreen(corner), 0, 28), sign: CORNERS[i], anchor: corners[(i + 2) % 4] }));
    const mid = (i, j) => toScreen([(corners[i][0] + corners[j][0]) / 2, (corners[i][1] + corners[j][1]) / 2]);
    let edge = mid(0, 1), spot = away(edge, 34, 44);
    // Swap to the other side when the point would leave the canvas.
    if (spot[0] < 0 || spot[1] < 0 || spot[0] > canvas.width || spot[1] > canvas.height) {
      edge = mid(2, 3);
      spot = away(edge, 34, 44);
    }
    list.push({ type: 'move', at: centre }, { type: 'rotate', at: spot, stem: edge });
    return { item: f, list };
  }

  function drawHandles() {
    const set = handles();
    if (!set) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    const dot = ([x, y], r, color = '#fff') => {
      g.beginPath(); g.arc(x, y, r * ratio, 0, Math.PI * 2);
      g.fillStyle = color; g.fill();
      g.strokeStyle = '#087863'; g.lineWidth = 2 * ratio; g.stroke();
    };
    const glyph = (text, [x, y], color) => {
      g.font = `700 ${14 * ratio}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color;
      g.fillText(text, x, y);
    };
    for (const h of set.list) {
      if (h.type === 'resize') dot(h.at, 7);
      if (h.type === 'move') { dot(h.at, 11); glyph('✥', h.at, '#087863'); }
      if (h.type === 'rotate') {
        g.beginPath(); g.moveTo(...h.stem); g.lineTo(...h.at); g.strokeStyle = '#087863'; g.lineWidth = 1.5 * ratio; g.stroke();
        dot(h.at, 11, '#087863'); glyph('↻', h.at, '#fff');
      }
    }
  }

  /** The nearest touch point within finger reach, if any. */
  function grabHandle([u, v]) {
    const set = handles();
    if (!set) return null;
    let best = null, distance = 22 * ratio;
    for (const h of set.list) {
      const d = Math.hypot(h.at[0] - u * ratio, h.at[1] - v * ratio);
      if (d < distance) [best, distance] = [h, d];
    }
    return best && { ...best, item: set.item };
  }

  function caption() {
    if (app.tool === 'draw') return 'Tap corners, or drag to preview. Type a length to adjust the last wall. Tap the first corner to close.';
    if (app.tool === 'measure') return app.measure.length === 2 ? `${round(dist(...app.measure))} cm · tap to measure again` : 'Tap two points to measure';
    if (drag?.stretch) return `${drag.stretch.name} · ${drag.stretch.w} × ${drag.stretch.d} cm`;
    if (drag?.turn) return `${drag.turn.name} · ${Math.round(drag.turn.rot)}°`;
    if (drag?.item) return `${drag.item.name} · X ${round(drag.item.x)} · Y ${round(drag.item.y)} cm (centre)`;
    if (app.three) return 'View only. Drag to turn the camera, pinch to zoom. Edit in Floor plan.';
    if (app.actions.selected()) return 'Drag ✥ to move, a corner point to resize, ↻ to rotate. Pinch to zoom.';
    return 'Drag furniture, walls’ corners or doors. Drag empty space to pan. Pinch to zoom.';
  }

  const screen = (e) => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const toRoom = ([u, v]) => [(u * ratio - view.ox) / view.scale, (v * ratio - view.oy) / view.scale];
  const reach = (px = 14) => (px * ratio) / view.scale;

  /** Snaps to corners, then walls, then 45° directions from the last point, then the grid. */
  function snap(p) {
    const room = store.design.room;
    const corners = [...room.walls.flatMap(walls.ends), ...(app.draft.first ? [app.draft.first] : [])];
    const corner = corners.find((c) => dist(c, p) < reach());
    if (corner) return [...corner];
    const step = app.grid ? 5 : 1;
    for (const w of room.walls) {
      const [a, b] = walls.ends(w);
      const hit = project(p, a, b);
      if (hit.distance >= reach(10)) continue;
      // Along a straight wall, keep to the grid as well.
      const axis = Math.abs(a[1] - b[1]) < 0.1 ? 0 : Math.abs(a[0] - b[0]) < 0.1 ? 1 : null;
      const point = hit.point.map(round);
      if (axis != null) point[axis] = clamp(Math.round(point[axis] / step) * step, Math.min(a[axis], b[axis]), Math.max(a[axis], b[axis]));
      return point;
    }
    const last = app.draft.last;
    if (last) {
      const angle = Math.atan2(p[1] - last[1], p[0] - last[0]);
      const near = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
      if (Math.abs(angle - near) < 0.1) {
        const len = Math.round(dist(last, p) / step) * step;
        return [round(last[0] + Math.cos(near) * len), round(last[1] + Math.sin(near) * len)];
      }
    }
    return p.map((v) => Math.round(v / step) * step);
  }

  function drawPoint(point) {
    const { draft } = app;
    if (!draft.last) Object.assign(draft, { first: point, last: point });
    else {
      if (store.design.room.walls.length >= LIMITS.walls) return toast(`Limit of ${LIMITS.walls} walls reached.`);
      let wallId = null;
      const before = draft.last;
      store.change((d) => { wallId = walls.addWall(d.room, before, point, 12)?.id; });
      if (!store.design.room.walls.some((w) => w.id === wallId)) return;
      Object.assign(draft, { last: point, wallId });
      if (dist(point, draft.first) < 1) return app.setTool(null);
    }
    app.render();
  }

  function hitPlan(p) {
    const design = store.design;
    const selectedWall = design.room.walls.find((w) => w.id === app.selection?.id);
    const corner = selectedWall && walls.ends(selectedWall).find((c) => dist(c, p) < reach(18));
    if (corner) return { kind: 'corner', id: selectedWall.id, at: [...corner] };
    const geo = walls.wallGeometry(design.room.walls);
    for (const o of design.room.openings) {
      const s = geo.byId.get(o.wallId);
      const at = s && project(p, s.a, s.b);
      if (s && at.distance < s.wall.t + reach(8) && at.t * s.len >= o.offset && at.t * s.len <= o.offset + o.width) return { kind: 'opening', id: o.id, grab: at.t * s.len - o.offset };
    }
    const items = [...design.items].sort((a, b) => (a.shape === 'rug' ? -1 : a.z + a.h) - (b.shape === 'rug' ? -1 : b.z + b.h)).reverse();
    const item = items.find((f) => pointInPolygon(p, footprint(f)));
    if (item) return { kind: 'item', id: item.id };
    const wall = geo.shapes.find((s) => pointInPolygon(p, s.quad) || project(p, s.a, s.b).distance < reach(8));
    return wall ? { kind: 'wall', id: wall.wall.id } : null;
  }

  const middle = () => {
    const [a, b] = [...pointers.values()];
    return { mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], span: Math.max(1, dist(a, b)) };
  };
  /** Screen offset of a point from the canvas centre. */
  const fromCentre = ([u, v]) => [u - canvas.clientWidth / 2, v - canvas.clientHeight / 2];

  function startPinch() {
    if (drag) {
      // The second finger means "zoom": roll back the one-finger gesture.
      if (drag.before) store.restore(drag.before);
      Object.assign(app, drag.prior);
      if (app.draft) delete app.draft.hover;
      drag = null;
    }
    const { mid, span } = middle();
    const [x, y] = fromCentre(mid);
    pinch = { span, zoom: app.zoom, anchor: [(x - app.pan[0]) / app.zoom, (y - app.pan[1]) / app.zoom] };
    app.render();
  }

  /** Zooms about the point between the fingers, and pans as they move together. */
  function movePinch() {
    const { mid, span } = middle();
    const [x, y] = fromCentre(mid);
    app.zoom = clamp((pinch.zoom * span) / pinch.span, 0.5, 5);
    app.pan = [x - pinch.anchor[0] * app.zoom, y - pinch.anchor[1] * app.zoom];
    paint();
  }

  function turnItem(point) {
    const f = drag.turn;
    const p = toRoom(point);
    let deg = drag.rot + ((Math.atan2(p[1] - drag.centre[1], p[0] - drag.centre[0]) - drag.angle) * 180) / Math.PI;
    // Gentle snap to every 15 degrees.
    const step = Math.round(deg / 15) * 15;
    deg = Math.abs(deg - step) < 4 ? step : Math.round(deg);
    rotateTo(context(store.design), f, deg, drag.centre);
    paint();
  }

  canvas.onpointerdown = (e) => {
    if (e.button !== 0) return;
    const [u, v] = screen(e);
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, [u, v]);
    if (pointers.size === 2) return startPinch();
    if (drag || pinch || pointers.size > 2) return;
    // Remembered so a second finger can undo whatever the first one started.
    const prior = { selection: app.selection, tab: app.tab, measure: [...app.measure] };
    // The 3D view is for looking only: one finger turns the camera and nothing else.
    if (app.three) {
      drag = { id: e.pointerId, u, v, camera: { ...app.camera }, prior };
      return;
    }
    if (app.tool === 'draw') {
      app.draft.hover = snap(toRoom([u, v]));
      drag = { id: e.pointerId, drawing: true, prior };
      return paint();
    }
    if (app.tool === 'measure') {
      if (app.measure.length === 2) app.measure = [];
      app.measure.push(toRoom([u, v]));
      drag = { id: e.pointerId, measuring: true, prior };
      return paint();
    }
    const grip = grabHandle([u, v]);
    if (grip) {
      const f = grip.item, p = toRoom([u, v]);
      const base = { id: e.pointerId, u, v, before: store.begin(), prior };
      if (grip.type === 'move') drag = { ...base, item: f, from: [f.x, f.y], hit: { kind: 'item', id: f.id } };
      else if (grip.type === 'rotate') drag = { ...base, turn: f, centre: [f.x, f.y], rot: f.rot, angle: Math.atan2(p[1] - f.y, p[0] - f.x) };
      else {
        // Keep the finger's offset from the true corner so the size does not jump on touch.
        const corner = footprint(f)[(grip.sign[0] > 0 ? (grip.sign[1] > 0 ? 2 : 1) : grip.sign[1] > 0 ? 3 : 0)];
        drag = { ...base, stretch: f, anchor: grip.anchor, sign: grip.sign, offset: [corner[0] - p[0], corner[1] - p[1]] };
      }
      return paint();
    }
    const hit = hitPlan(toRoom([u, v]));
    app.selection = hit && { kind: hit.kind === 'corner' ? 'wall' : hit.kind, id: hit.id };
    if (hit) app.tab = hit.kind === 'item' ? 'furniture' : 'room';
    const item = hit?.kind === 'item' ? store.design.items.find((f) => f.id === hit.id) : null;
    drag = { id: e.pointerId, u, v, hit, item: item && !item.lock ? item : null, from: item && [item.x, item.y], before: store.begin(), pan: [...app.pan], camera: { ...app.camera }, prior };
    app.render();
  };

  canvas.onpointermove = (e) => {
    const [u, v] = screen(e);
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [u, v]);
    if (pinch) return pointers.size === 2 ? movePinch() : undefined;
    if (app.tool === 'draw') {
      app.draft.hover = snap(toRoom([u, v]));
      return paint();
    }
    if (!drag || drag.id !== e.pointerId) return;
    const dx = u - drag.u, dy = v - drag.v;
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    drag.moved = true;
    if (drag.turn) return turnItem([u, v]);
    if (drag.measuring) return;
    if (drag.stretch) {
      const q = toRoom([u, v]);
      resize(context(store.design), drag.stretch, drag.anchor, drag.sign, [q[0] + drag.offset[0], q[1] + drag.offset[1]], app.grid ? 5 : 1);
      return paint();
    }
    const design = store.design;
    const snapGrid = (n) => (app.grid ? Math.round(n / 5) * 5 : round(n));
    if (app.three) {
      app.camera.angle = drag.camera.angle - dx * 0.01;
      app.camera.tilt = clamp(drag.camera.tilt + dy * 0.008, 0.25, 1.56);
    } else if (drag.item) {
      // Snap the distance moved, not the position, so an item flush to a wall stays flush.
      slide(context(design), drag.item, drag.from[0] + snapGrid((dx * ratio) / view.scale), drag.from[1] + snapGrid((dy * ratio) / view.scale));
    } else if (drag.hit?.kind === 'corner') {
      const to = toRoom([u, v]).map(snapGrid);
      walls.moveCorner(design.room, drag.hit.at, to);
      drag.hit.at = to;
    } else if (drag.hit?.kind === 'opening') {
      const o = design.room.openings.find((x) => x.id === drag.hit.id);
      const p = toRoom([u, v]);
      const away = (w) => project(p, ...walls.ends(w)).distance;
      const current = design.room.walls.find((w) => w.id === o.wallId);
      // Follow the finger onto another wall once it is clearly nearer and has room.
      const target = design.room.walls.filter((w) => w !== current && walls.wallLength(w) >= o.width && away(w) + reach(10) < away(current))
        .sort((a, b) => away(a) - away(b))[0] ?? current;
      const [a, b] = walls.ends(target);
      const grab = Math.min(drag.hit.grab, o.width);
      const offset = walls.nearestOffset(design.room, target, o.width, snapGrid(project(p, a, b).t * dist(a, b) - grab), o.id);
      if (offset != null) Object.assign(o, { wallId: target.id, offset });
    } else app.pan = [drag.pan[0] + dx, drag.pan[1] + dy];
    paint();
  };

  const release = (e) => {
    pointers.delete(e.pointerId);
    // A pinch ends only once every finger is lifted, so the remaining one cannot drag by accident.
    if (pinch) {
      if (!pointers.size) pinch = null;
      return;
    }
    if (!drag || drag.id !== e.pointerId) return;
    const done = drag;
    drag = null;
    // The system took the gesture away (a call, a swipe from the edge): undo it.
    if (e.type === 'pointercancel') {
      if (done.before) store.restore(done.before);
      Object.assign(app, done.prior);
      delete app.draft.hover;
      return app.render();
    }
    // A plain tap or a pan says which room is being worked on.
    if (done.hit !== undefined) app.focus = done.moved ? (done.item || done.hit ? app.focus : null) : toRoom([done.u, done.v]);
    if (done.drawing) return e.type === 'pointerup' && app.tool === 'draw' ? drawPoint(app.draft.hover) : paint();
    if (done.moved && (done.turn || done.stretch || done.item || done.hit?.kind === 'corner' || done.hit?.kind === 'opening')) store.commit(done.before);
    else app.render();
  };
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = release;
  canvas.onwheel = (e) => { e.preventDefault(); app.magnify(e.deltaY < 0 ? 1.1 : 0.9); };

  /** Rewrites the length of the wall just drawn. */
  function setLastLength(length) {
    const { draft } = app;
    const wall = store.design.room.walls.find((w) => w.id === draft.wallId);
    if (!wall) return toast('Draw a wall first, then type its length.');
    if (!(length >= 5 && length <= 5000)) return toast('Enter a length from 5 to 5000 cm.');
    const [a, b] = walls.ends(wall), len = dist(a, b);
    const end = [a[0] + ((b[0] - a[0]) / len) * length, a[1] + ((b[1] - a[1]) / len) * length].map(round);
    const joined = store.design.room.walls.some((w) => w !== wall && walls.ends(w).some((p) => dist(p, b) < 1));
    if (joined) return toast('That end joins other walls. Select a wall in Room to change lengths.');
    store.change((d) => walls.moveCorner(d.room, b, end));
    delete app.draft.hover;
    app.render();
    draft.last = end;
    app.render();
  }

  /** Room position at the middle of the plan view. */
  const viewCentre = () => (view && !app.three ? toRoom([canvas.clientWidth / 2, canvas.clientHeight / 2]) : null);

  return { paint, refit, setLastLength, viewCentre, busy: () => !!drag || !!pinch };
}
