import { inside } from "./terrain-math.js";
import { curve } from "./builder.js";
import { bounds, prop } from "./workshop.js";
const N = 57,
  half = 28,
  S = 0.2,
  dist = Math.hypot;
export const key = (x, z) =>
  Math.round(x / S) + half + N * (Math.round(z / S) + half);
export const coord = (i) => ({
  x: ((i % N) - half) * S,
  z: (Math.floor(i / N) - half) * S,
});
export class Trail {
  constructor(e) {
    this.e = e;
    this.cache = new Map();
    this.map = new Map();
  }
  refresh() {
    const seen = new Set(),
      m = this.map;
    const remove = (a) => {
      for (let [i, v] of a.points) {
        let l = m.get(i);
        l.delete(v);
        if (!l.size) m.delete(i);
      }
    };
    const record = (id, hash, build) => {
      seen.add(id);
      let old = this.cache.get(id);
      if (old?.hash === hash) return;
      if (old) remove(old);
      let points = [];
      this.cache.set(id, { hash, points });
      build((x, z, r, v) => {
        let c = key(x, z),
          w = Math.ceil(r / S);
        for (let j = -w; j <= w; j++)
          for (let k = -w; k <= w; k++) {
            let i = c + j + k * N,
              p = coord(i);
            if (dist(p.x - x, p.z - z) > r) continue;
            if (!m.has(i)) m.set(i, new Set());
            m.get(i).add(v);
            points.push([i, v]);
          }
      });
    };
    for (let r of this.e.builder.list)
      record("r" + r.id, JSON.stringify(r) + this.epoch, (stamp) => {
        for (let j = 0; j < r.points.length - 1 + Number(!!r.closed); j++) {
          let a = r.parts[j] || {};
          if (a.off) continue;
          let c = curve(r, j, this.e.terrain),
            count = Math.ceil(c.length / 0.09);
          for (let u = 0; u <= count; u++) {
            let t = u / count,
              p = c.at(t),
              gate = r.k === 3 ? r.m + 1 : a.gate;
            if (
              r.k >= 2 &&
              gate &&
              (gate >= 3 || a.open || (r.k === 3 && r.open)) &&
              Math.abs(t - 0.5) * c.length < 0.39
            )
              continue;
            stamp(
              p.x,
              p.z,
              r.k >= 2 ? 0.17 : Math.max(0.15, r.w * 0.46),
              r.k >= 2
                ? { block: true }
                : {
                    road: true,
                    y: r.k === 1 ? p.y : null,
                    wood: r.k === 1 || r.m < 2,
                  },
            );
          }
        }
      });
    for (let o of this.e.items()) {
      let { x, y, z } = o.mesh.position,
        k = o.type;
      if (!prop(k) && !/^rock|bonsai|maple|willow|sakura|lantern|plank/.test(k))
        continue;
      record("o" + o.id, [x, y, z, k, o.size, o.rotation].join(), (stamp) => {
        if (k === "plank") return stamp(x, z, 0.23, { road: true, wood: true });
        if (/Bridge|vermilion/.test(k)) {
          let [w, h, d] = bounds(k, o.variant);
          for (let j = -d; j <= d; j += 0.08)
            stamp(
              x + Math.sin(o.rotation) * j * o.size,
              z + Math.cos(o.rotation) * j * o.size,
              w * 0.68 * o.size,
              { road: true, y: y + h * (1 - (j / d) ** 2), wood: true },
            );
          return;
        }
        if (/^cat/.test(k) && k !== "catPost") return;
        let [w, h, d] = prop(k) ? bounds(k, o.variant) : [0.23, 0.3, 0.23];
        if (y > this.e.terrain.height(x, z) + 0.65) return;
        for (let j = -w; j <= w; j += 0.14)
          stamp(
            x + j * Math.cos(o.rotation) * o.size,
            z - j * Math.sin(o.rotation) * o.size,
            d * o.size + 0.11,
            { block: true, low: h * o.size < 0.15 || k === "rock", o },
          );
      });
    }
    for (let [id, a] of this.cache)
      if (!seen.has(id)) {
        remove(a);
        this.cache.delete(id);
      }
  }
  cell(i) {
    let { x, z } = coord(i);
    if (!inside(x, z, 0.39)) return;
    let t = this.e.terrain,
      y = t.height(x, z),
      road = false,
      deck = false,
      wood = false,
      hop = false;
    for (let v of this.map.get(i) || []) {
      if (v.block) {
        if (!v.low) return;
        hop = true;
      }
      if (v.road) {
        road = true;
        wood = v.wood;
        if (v.y != null) {
          deck = true;
          y = v.y;
        }
      }
    }
    if (!deck && t.wet(x, z) > 0.003) return;
    return { x, y, z, i, road, deck, wood, hop };
  }
  nearest(p) {
    let c = key(p.x, p.z);
    for (let j = 0; j <= N; j++)
      for (let u = -j; u <= j; u++)
        for (let v of [-j, j])
          for (let i of [c + u * N + v, c + v * N + u]) {
            let a = this.cell(i);
            if (a && !a.hop) return a;
          }
  }
  path(p, q) {
    const start = this.nearest(p),
      goal = this.nearest(q);
    if (!start || !goal) return [];
    const open = [start],
      cost = new Map([[start.i, 0]]),
      prev = new Map(),
      closed = new Set(),
      cache = new Map();
    const at = (i) => {
      if (!cache.has(i)) cache.set(i, this.cell(i));
      return cache.get(i);
    };
    while (open.length) {
      let k = 0;
      for (let j = 1; j < open.length; j++) if (open[j].f < open[k].f) k = j;
      let a = open.splice(k, 1)[0];
      if (closed.has(a.i)) continue;
      closed.add(a.i);
      if (a.i === goal.i) {
        let path = [];
        while (prev.has(a.i)) {
          path.unshift(a);
          a = prev.get(a.i);
        }
        return path;
      }
      for (let d of [1, -1, N, -N, N - 1, N + 1, 1 - N, -1 - N]) {
        let b = at(a.i + d);
        if (!b || closed.has(b.i) || Math.abs(b.y - a.y) > 0.39) continue;
        let diag = Math.abs(d) !== 1 && Math.abs(d) !== N;
        if (diag && (!at(key(a.x, b.z)) || !at(key(b.x, a.z)))) continue;
        let w =
          cost.get(a.i) +
          (diag ? 1.414 : 1) * (b.road ? 0.64 : 1) +
          (b.hop ? 2 : 0) +
          Math.abs(a.y - b.y);
        if (w >= (cost.get(b.i) ?? Infinity)) continue;
        cost.set(b.i, w);
        prev.set(b.i, a);
        b.f = w + 3.1 * dist(goal.x - b.x, goal.z - b.z);
        open.push(b);
      }
    }
    return [];
  }
}
