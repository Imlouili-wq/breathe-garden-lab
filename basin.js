import { N, STEP, toGrid, points, clamp } from "./terrain-math.js";
import { makePond } from "./water-state.js";
// Same diagonal as THREE.PlaneGeometry. A dry saddle separates two basins.
const border = (k) =>
  k < N || k >= N * (N - 1) || k % N === 0 || k % N === N - 1;
const adjacent = points.map((_, k) =>
  border(k) ? [] : [k - 1, k + 1, k - N, k + N, k + N - 1, k - N + 1],
);
export function key(x, z) {
  let [a, b] = toGrid(x, z);
  let index = (v) => clamp(Math.round((v + 5) / STEP), 0, N - 1);
  return index(a) + N * index(b);
}
function flood(h, start, level, seen = new Uint8Array(h.length)) {
  if (h[start] >= level || seen[start]) return [];
  const q = [start];
  seen[start] = 1;
  for (let i = 0; i < q.length; i++) {
    const k = q[i];
    if (border(k)) return null;
    for (const j of adjacent[k])
      if (!seen[j] && h[j] < level) {
        seen[j] = 1;
        q.push(j);
      }
  }
  return q;
}
export function ceiling(h, k) {
  let lo = h[k],
    hi = 1.1;
  for (let i = 0; i < 17; i++) {
    let mid = (lo + hi) / 2;
    if (flood(h, k, mid)) lo = mid;
    else hi = mid;
  }
  return lo - 0.001;
}
export function fill(h, x, z, id) {
  let k = key(x, z),
    top = ceiling(h, k);
  if (top - h[k] < 0.001) return;
  const cells = flood(h, k, top);
  let bottom = Math.min(...cells.map((j) => h[j]));
  if (top - bottom < 0.012) return;
  let p = makePond(id, top);
  p.cells = Object.fromEntries(cells.map((j) => [j, top - h[j]]));
  return p;
}
export const groups = ["fish", "decor", "falls"];
export const populated = (p) => groups.some((g) => p[g].length);
export function archive(state, p) {
  if (populated(p))
    state.reserve.push(Object.fromEntries(groups.map((g) => [g, p[g]])));
}
export function recover(state, p) {
  for (const group of state.reserve)
    for (const g of groups) {
      group[g] = group[g].filter((o) => {
        if (!(p.cells[key(o.x, o.z)] > 0)) return true;
        p[g].push(o);
        return false;
      });
    }
  state.reserve = state.reserve.filter(populated);
}
export function seed(p, h) {
  return Object.keys(p.cells)
    .map(Number)
    .reduce((a, b) => (h[b] < h[a] ? b : a));
}
// Recompute only on edits. Higher ponds propagate first so a channel has one surface.
export function reconcile(h, state, next) {
  const owner = new Map(),
    result = [],
    sources = [];
  for (const p of [...state.ponds].sort((a, b) => b.level - a.level)) {
    const old = Object.keys(p.cells)
      .map(Number)
      .sort((a, b) => h[a] - h[b]);
    const seen = new Uint8Array(h.length),
      targets = new Set();
    let used = false;
    for (const k of old) {
      if (owner.has(k)) {
        targets.add(owner.get(k));
        continue;
      }
      if (seen[k] || h[k] >= p.level) continue;
      let level = p.level,
        keys = flood(h, k, level, seen);
      if (!keys) {
        level = ceiling(h, k);
        if (level <= h[k]) continue;
        keys = flood(h, k, level);
        // A cut through the rim can leave several disconnected pockets.
        for (const j of old) if (h[j] < level && !owner.has(j)) seen[j] = 0;
      }
      if (!keys?.length || level - h[k] < 0.001) continue;
      const q = {
        ...makePond(used ? next() : p.id, level),
        flow: p.flow,
        clarity: p.clarity ?? 0.55,
        color: p.color,
        bank: p.bank,
      };
      used = true;
      for (const j of keys) {
        q.cells[j] = level - h[j];
        owner.set(j, q);
      }
      targets.add(q);
      result.push(q);
    }
    sources.push([p, [...targets]]);
  }
  for (const [p, targets] of sources) {
    if (!targets.length) {
      archive(state, p);
      continue;
    }
    for (const g of groups)
      for (const o of p[g]) {
        let q = owner.get(key(o.x, o.z));
        if (!targets.includes(q))
          q = targets.reduce((a, b) =>
            Object.keys(a.cells).length >= Object.keys(b.cells).length ? a : b,
          );
        q[g].push(o);
      }
  }
  state.ponds = result;
}
export function upgrade(h, state) {
  if (state.format === 1) return;
  for (const p of state.ponds)
    for (const [k, d] of Object.entries(p.cells)) h[k] = p.level - d;
  state.format = 1;
}
