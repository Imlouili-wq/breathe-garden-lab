import test from "node:test";
import assert from "node:assert/strict";
import { N, points } from "./terrain-math.js";
import { fill, reconcile, archive, recover, upgrade, key } from "./basin.js";
import { hydrate, serialize, makePond, paintPond } from "./water-state.js";
const terrain = () =>
  Float32Array.from(points, ([x, z]) =>
    Math.min(0, ((Math.abs(x) - 1.4) ** 2 + z * z - 1) * 0.4),
  );
let id = 5;
test("two basins, horizontal water, no excavation, merge and split, stable occupancy", () => {
  const h = terrain(),
    before = h.slice(),
    s = hydrate();
  let a = fill(h, 1.4, 0, 1),
    b = fill(h, -1.4, 0, 2);
  assert(!a.cells[key(-1.4, 0)]);
  assert.deepEqual(h, before);
  for (const [k, d] of Object.entries(a.cells))
    assert(Math.abs(d + h[k] - a.level) < 1e-6);
  a.fish.push({ x: 1.4, z: 0 });
  b.decor.push({ x: -1.4, z: 0 });
  s.ponds = [a, b];
  reconcile(h, s, () => id++);
  assert.equal(s.ponds.length, 2);
  points.forEach(([x, z], k) => {
    if (Math.abs(z) < 0.18 && Math.abs(x) < 1.2) h[k] = -0.13;
  });
  reconcile(h, s, () => id++);
  assert.equal(s.ponds.length, 1);
  reconcile(before, s, () => id++);
  assert.equal(s.ponds.length, 2);
  assert.equal(s.ponds.find((q) => q.cells[key(1.4, 0)]).fish.length, 1);
  let p = s.ponds.splice(
    s.ponds.findIndex((q) => q.decor.length),
    1,
  )[0];
  archive(s, p);
  s.sand[7] = 30;
  let saved = hydrate(serialize(s));
  assert.equal(saved.ponds.length, 1);
  assert.equal(saved.sand[7], 30);
  let q = fill(before, -1.4, 0, 9);
  recover(saved, q);
  assert.equal(q.decor.length, 1);
});
test("flat island and open ditch cannot flood, cut banks lower level", () => {
  let h = terrain(),
    s = hydrate();
  assert(!fill(new Float32Array(N * N), 0, 0, 1));
  s.ponds = [fill(h, 1.4, 0, 1)];
  for (let k = key(1.4, 0); k % N !== 0; k++) h[k] = -0.11;
  reconcile(h, s, () => id++);
  assert(s.ponds.length > 0);
  for (let p of s.ponds) {
    assert(p.level < -0.11);
    assert(!Object.keys(p.cells).some((k) => k % N === N - 1));
  }
});
test("legacy pond baked once, can be drained without modifying relief", () => {
  let h = new Float32Array(N * N),
    s = hydrate(),
    p = makePond(3, -0.018);
  paintPond(p, 0, 0, 1, 0.4, "oval");
  s.ponds.push(p);
  upgrade(h, s);
  const saved = h.slice();
  reconcile(h, s, () => id++);
  assert.equal(s.ponds.length, 1);
  upgrade(h, hydrate(serialize(s)));
  s.ponds = [];
  assert.deepEqual(h, saved);
});
test("two clarity settings survive reflow, independent edits and serialization", () => {
  const h = terrain(),
    s = hydrate();
  s.ponds = [fill(h, 1.4, 0, 3), fill(h, -1.4, 0, 4)];
  s.ponds[0].clarity = 0;
  s.ponds[1].clarity = 1;
  s.ponds[0].falls.push({
    id: 53,
    kind: "tiers",
    x: 1.4,
    z: 0,
    width: 0.62,
    height: 0.32,
  });
  s.ponds[1].level -= 0.04;
  reconcile(h, s, () => id++);
  const copy = hydrate(serialize(s));
  assert.deepEqual(
    copy.ponds.map((p) => p.clarity),
    [0, 1],
  );
  assert.equal(copy.ponds[0].falls[0].kind, "tiers");
  assert.equal(serialize(copy).aquatic, 2);
  delete copy.ponds[0].clarity;
  reconcile(h, copy, () => id++);
  assert.equal(copy.ponds[0].clarity, 0.55);
});
