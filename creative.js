export function centre(a) {
  return {
    x: a.reduce((v, o) => v + o.x, 0) / a.length,
    z: a.reduce((v, o) => v + o.z, 0) / a.length,
  };
}
export function transform(a, k, value) {
  const c = centre(a),
    group = a.length > 1,
    ids = new Set(a.map((o) => o.id));
  const angle = k === "rotation" && group ? value : 0;
  const scale = k === "size" && group ? value : 1;
  return a.map((o) => {
    let x = o.x - c.x,
      z = o.z - c.z,
      child = o.support != null && ids.has(o.support);
    const out = {
      ...o,
      x: c.x + (x * Math.cos(angle) + z * Math.sin(angle)) * scale,
      z: c.z + (z * Math.cos(angle) - x * Math.sin(angle)) * scale,
    };
    if (group) {
      if (k === "rotation") out.rotation += angle;
      if (k === "size") {
        out.size *= scale;
        if (child) {
          out.rise *= scale;
          out.lift = (o.lift || 0) * scale;
        }
      }
      if (k === "lift" && !child) out.lift = (o.lift || 0) + value;
    } else out[k] = value;
    return out;
  });
}
export function validate(s, N, types) {
  const ok = (v, n) =>
    Array.isArray(v) && v.length === n && v.every(Number.isFinite);
  if (
    s?.v !== 2 ||
    !ok(s.h, N * N) ||
    !ok(s.original, N * N) ||
    s.weights?.length !== 8 ||
    !s.weights.every((w) => ok(w, N * N)) ||
    !Array.isArray(s.items) ||
    !Array.isArray(s.living?.ponds) ||
    !Array.isArray(s.living.sand)
  )
    throw Error("Формат");
  let ids = new Map();
  for (const o of s.items) {
    if (
      !types.includes(o.type) ||
      !Number.isSafeInteger(o.id) ||
      ids.has(o.id) ||
      ![
        o.x,
        o.z,
        o.size,
        o.rotation,
        o.tx ?? 0,
        o.tz ?? 0,
        o.lift ?? 0,
        o.rise ?? 0,
      ].every(Number.isFinite)
    )
      throw Error("Декор");
    ids.set(o.id, o.support);
  }
  for (let id of ids.keys()) {
    let seen = new Set();
    while (id != null) {
      if (seen.has(id) || !ids.has(id)) throw Error("Опора");
      seen.add(id);
      id = ids.get(id);
    }
  }
  for (let p of s.living.ponds) {
    if (
      !Number.isFinite(p.level) ||
      !p.cells ||
      !Object.values(p.cells).every(Number.isFinite) ||
      ![p.decor, p.fish, p.falls].every(
        (a) =>
          Array.isArray(a) &&
          a.every((o) => Number.isFinite(o.x) && Number.isFinite(o.z)),
      )
    )
      throw Error("Водоём");
  }
  for (let [i, a] of s.living.sand)
    if (
      !Number.isInteger(i) ||
      i < 0 ||
      !Array.isArray(a) ||
      i + a.length > 384 ** 2 ||
      !a.every((x) => Number.isInteger(x) && x >= 0 && x <= 255)
    )
      throw Error("Песок");
}
