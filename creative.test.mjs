import test from "node:test";
import assert from "node:assert/strict";
import { centre, transform, validate } from "./creative.js";
import { Terrain } from "./terrain.js";
import { points, N } from "./terrain-math.js";
import { LivingWater } from "./water.js";
import { Scene } from "three";
import { fill } from "./basin.js";
const group = [
  { x: -1, z: 0, id: 1, size: 1, rotation: 0 },
  { x: 1, z: 0, id: 2, size: 0.8, rotation: 0, support: 1, rise: 0.5 },
];
test("rotation and uniform group scale around centre", () => {
  let a = transform(group, "rotation", Math.PI / 2);
  assert.equal(a[0].z, 1);
  assert.deepEqual(centre(a), { x: 0, z: 0 });
  let b = transform(group, "size", 1.5);
  assert.equal(b[0].x, -1.5);
  assert.equal(b[1].rise, 0.75);
  assert.equal(group[1].rise, 0.5);
});
test("group lift applied to support only", () => {
  let a = transform(group, "lift", 0.55);
  assert.equal(a[0].lift, 0.55);
  assert.equal(a[1].lift, undefined);
});
test("local terrain colour update matches full refresh and does not change elevations", () => {
  let t = new Terrain(true);
  let h = t.h.slice();
  for (let x of [-3, 0, 2]) {
    t.paint(x, 0, 0.75, 2);
    t.update({ x, z: 0, r: 0.75 });
    let a = t.g.attributes.color.array.slice();
    t.update();
    assert.deepEqual(a, t.g.attributes.color.array);
  }
  assert.deepEqual(t.h, h);
});
test("water stone and undo preserve active koi mesh, speed, target, phase and position", () => {
  let t = new Terrain(true),
    w = new LivingWater(new Scene(), null, t);
  t.h.set(points.map(([x, z]) => Math.min(0, (x * x + z * z - 3) * 0.17)));
  let p = fill(t.h, 0, 0, 1);
  w.state.ponds = [p];
  w.rebuild();
  assert(w.addFish(p, 0, 0, "classic", 1, 1));
  w.rebuild();
  for (let i = 0; i < 60; i++) w.update(1 / 30, i / 30, false, 1, 0.4);
  let f = w.live.find((o) => o.kind === "fish"),
    before = w.snapshot(),
    values = [f.angle, f.speed, f.phase, f.x, f.z, f.target, f.g];
  assert(w.addDecor(p, 0.4, 0.4, "stone"));
  w.rebuild();
  for (let i = 0; i < 2; i++) {
    let current = w.live.find((o) => o.kind === "fish");
    assert.equal(current, f);
    assert.deepEqual(
      [f.angle, f.speed, f.phase, f.x, f.z, f.target, f.g],
      values,
    );
    w.load(before);
  }
});
test("invalid support links rejected during restore", () => {
  let s = {
    v: 2,
    weights: Array(8).fill([0]),
    h: [0],
    original: [0],
    living: { ponds: [], sand: [] },
    items: group.map((o) => ({ ...o, type: "rock" })),
  };
  validate(s, 1, ["rock"]);
  s.items[0].support = 2;
  assert.throws(() => validate(s, 1, ["rock"]));
});
