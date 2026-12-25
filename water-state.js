import { N, points, inside, sample, clamp } from "./terrain-math.js";
export const RES = 384,
  EXT = 6,
  PIX = (2 * EXT) / RES;
export const blankSand = () => new Uint8Array(RES * RES).fill(128);
export function packSand(a) {
  let r = [];
  for (let i = 0; i < a.length;) {
    if (a[i] === 128) {
      i++;
      continue;
    }
    let k = i,
      v = [];
    while (i < a.length && a[i] !== 128) v.push(a[i++]);
    r.push([k, v]);
  }
  return r;
}
export function unpackSand(r) {
  let a = blankSand();
  for (let [k, v] of r || [])
    if (Number.isInteger(k) && k >= 0 && k + v.length <= a.length) a.set(v, k);
  return a;
}
export function stamp(a, x, z, width, depth, erase, allowed) {
  let r = width * 0.5,
    ix = Math.floor((x + EXT) / PIX),
    iz = Math.floor((z + EXT) / PIX),
    n = Math.ceil((r * 1.35) / PIX);
  for (let j = Math.max(0, iz - n); j <= Math.min(RES - 1, iz + n); j++)
    for (let i = Math.max(0, ix - n); i <= Math.min(RES - 1, ix + n); i++) {
      let u = (i + 0.5) * PIX - EXT,
        v = (j + 0.5) * PIX - EXT,
        d = Math.hypot(u - x, v - z) / r;
      if (d > 1.3 || !allowed(u, v)) continue;
      let k = j * RES + i;
      if (erase) {
        a[k] = Math.round(
          128 + (a[k] - 128) * (1 - 0.9 * Math.exp(-d * d * 3)),
        );
      } else {
        let groove = Math.exp(-d * d * 5),
          ridge = Math.exp(-((d - 0.77) ** 2) * 22) * 0.33;
        let target = 128 + depth * 100 * (ridge - groove);
        let w = Math.max(0, 1 - (d / 1.3) ** 4);
        let next = clamp(Math.round(128 * (1 - w) + target * w), 0, 255);
        if (next < 128) a[k] = Math.min(a[k], next);
        else if (a[k] >= 128) a[k] = Math.max(a[k], next);
      }
    }
}
export function drawLine(a, p, q, width, depth, kind, allowed) {
  if (kind === "rake") width = Math.max(0.4, width);
  let dx = q.x - p.x,
    dz = q.z - p.z,
    len = Math.hypot(dx, dz),
    n = Math.max(1, Math.ceil(len / Math.max(PIX * 0.6, width * 0.12))),
    ux = len ? -dz / len : 0,
    uz = len ? dx / len : 1;
  for (let j = 0; j <= n; j++) {
    let t = j / n,
      x = p.x + dx * t,
      z = p.z + dz * t;
    if (kind === "rake") {
      for (let k = -2; k <= 2; k++)
        stamp(
          a,
          x + ux * k * width * 0.19,
          z + uz * k * width * 0.19,
          width * 0.23,
          depth,
          false,
          allowed,
        );
    } else stamp(a, x, z, width, depth, kind === "erase", allowed);
  }
}
export function clearPatch(a, x, z, allowed) {
  let i = Math.floor((x + EXT) / PIX),
    j = Math.floor((z + EXT) / PIX);
  if (i < 0 || i >= RES || j < 0 || j >= RES || !allowed(x, z)) return;
  let todo = [j * RES + i],
    seen = new Uint8Array(a.length);
  seen[todo[0]] = 1;
  for (let n = 0; n < todo.length; n++) {
    let k = todo[n],
      u = k % RES,
      v = Math.floor(k / RES);
    if (!allowed((u + 0.5) * PIX - EXT, (v + 0.5) * PIX - EXT)) continue;
    a[k] = 128;
    for (let l of [
      u > 0 ? k - 1 : -1,
      u < RES - 1 ? k + 1 : -1,
      v > 0 ? k - RES : -1,
      v < RES - 1 ? k + RES : -1,
    ])
      if (l >= 0 && !seen[l]) {
        seen[l] = 1;
        todo.push(l);
      }
  }
}
export function makePond(id, level) {
  return {
    id,
    level,
    color: 0,
    bank: "natural",
    flow: 0.35,
    clarity: 0.55,
    cells: {},
    fish: [],
    decor: [],
    falls: [],
  };
}
export function depthGrid(p) {
  let a = new Float32Array(N * N);
  for (let [k, v] of Object.entries(p.cells))
    if (+k >= 0 && +k < a.length) a[k] = clamp(v, 0, 2);
  return a;
}
export function paintPond(
  p,
  x,
  z,
  r,
  depth,
  shape,
  blocked = () => false,
  other = () => false,
) {
  let count = 0;
  for (let k = 0; k < points.length; k++) {
    let [u, v] = points[k];
    if (!inside(u, v, 0.3) || blocked(u, v) || other(k)) continue;
    let dx = (u - x) / r,
      dz = (v - z) / r;
    if (shape === "oval") dx *= 0.72;
    if (shape === "bean") dx += 0.3 * Math.sin(dz * 3);
    let d = Math.hypot(dx, dz);
    if (d >= 1) continue;
    let v0 = depth * Math.pow(1 - d * d, 0.75);
    if (v0 < 0.018) continue;
    p.cells[k] = Math.max(p.cells[k] || 0, v0);
    count++;
  }
  return count;
}
export function editDepth(p, x, z, r, delta) {
  for (let k of Object.keys(p.cells)) {
    let [u, v] = points[k],
      d = Math.hypot(u - x, v - z) / r;
    if (d < 1) p.cells[k] = clamp(p.cells[k] + delta * (1 - d * d), 0.018, 0.8);
  }
}
export function drain(p, x, z, r) {
  for (let k of Object.keys(p.cells)) {
    let [u, v] = points[k];
    if (Math.hypot(u - x, v - z) < r) delete p.cells[k];
  }
}
export function effective(base, ponds) {
  let h = Float32Array.from(base);
  for (let p of ponds)
    for (let [k, d] of Object.entries(p.cells)) h[k] = p.level - d;
  return h;
}
export function wetDepth(p, x, z) {
  return sample(p.grid || depthGrid(p), x, z);
}
export function capacity(p) {
  let n = Object.values(p.cells).filter((d) => d > 0.18).length;
  return Math.min(14, Math.floor(n / 35));
}
export function validPosition(p, x, z, min = 0.16) {
  return inside(x, z, 0.3) && wetDepth(p, x, z) >= min;
}
export function nearestWet(p, x, z, min = 0.16) {
  let best = null,
    dist = Infinity;
  for (let [k, d] of Object.entries(p.cells)) {
    if (d < min) continue;
    let [u, v] = points[k],
      dd = (x - u) ** 2 + (z - v) ** 2;
    if (dd < dist) {
      dist = dd;
      best = { x: u, z: v };
    }
  }
  return best;
}
export function hydrate(s) {
  return {
    format: s?.format,
    reserve: structuredClone(s?.reserve || []),
    sand: unpackSand(s?.sand),
    ponds: structuredClone(s?.ponds || []),
    settings: {
      width: 0.22,
      depth: 0.65,
      wind: false,
      waves: false,
      sound: true,
      ...s?.settings,
    },
  };
}
export function serialize(s) {
  return {
    format: s.format,
    aquatic: 2,
    reserve: structuredClone(s.reserve || []),
    sand: packSand(s.sand),
    ponds: s.ponds.map(({ grid, ...p }) => structuredClone(p)),
    settings: structuredClone(s.settings),
  };
}
