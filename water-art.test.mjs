import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { koi, aquaticPlant, dragonfly, cascade, shell } from "./water-art.js";
function meshCheck(root) {
  let n = 0;
  root.traverse((o) => {
    if (o.isMesh) {
      let p = o.geometry.attributes.position;
      assert.ok(p.count > 0);
      assert.ok(p.array.every(Number.isFinite));
      n += p.count;
    }
  });
  assert.ok(n > 50);
  let b = new T.Box3().setFromObject(root);
  assert.ok(b.min.toArray().every(Number.isFinite));
  assert.ok(b.max.toArray().every(Number.isFinite));
  return b;
}
test("eight koi combinations use finite 3D geometry and two silhouettes", () => {
  let normal, veil;
  for (let i = 0; i < 4; i++) {
    let a = koi("classic", i),
      b = koi("veil", i);
    normal = meshCheck(a);
    veil = meshCheck(b);
    assert.notEqual(
      a.userData.tail.children[0].geometry,
      b.userData.tail.children[0].geometry,
    );
    assert.ok(veil.min.z < normal.min.z);
  }
  assert.ok(
    koi("classic", 0).userData.body.geometry ===
      koi("classic", 3).userData.body.geometry,
  );
});
test("aquatic plants, dragonfly, shell and cascade geometry", () => {
  for (let t of ["lotus", "lily", "leaf", "waterFlower", "under"])
    meshCheck(aquaticPlant(t));
  meshCheck(dragonfly());
  meshCheck(cascade(0.65, 0.65));
  meshCheck(shell());
});
test("two sized cascades have different natural profiles", () => {
  for (const w of [0.25, 0.72, 1.2])
    for (const h of [0.22, 0.68, 1.05]) {
      let a = meshCheck(cascade(w, h)),
        b = meshCheck(cascade(w, h, "tiers"));
      assert.ok(b.max.y > a.max.y);
      assert.ok(a.max.x > b.max.x);
    }
});
test("plant and bed details are finite and sit across the chosen contact point", async () => {
  const { floorObject, pebble } = await import("./water-art.js");
  for (let t of ["moss", "stone"]) {
    let b = meshCheck(floorObject(t));
    assert(b.min.y < 0 && b.max.y > 0);
  }
  for (let j = 0; j < 4; j++)
    assert(pebble(j).attributes.normal.array.every(Number.isFinite));
});
test("underwater contacts, independent fish motion, feeding and restoration", async () => {
  const { LivingWater } = await import("./water.js"),
    { Terrain } = await import("./terrain.js"),
    { points } = await import("./terrain-math.js"),
    { wetDepth } = await import("./water-state.js"),
    { fill } = await import("./basin.js");
  const terrain = new Terrain(true),
    water = new LivingWater(new T.Scene(), null, terrain);
  points.forEach(
    ([x, z], k) =>
      (terrain.h[k] = 0.03 - Math.max(0, 1 - (x * x + z * z) / 7) * 0.51),
  );
  const p = fill(terrain.h, 0, 0, 1);
  water.state.ponds = [p];
  water.rebuild();
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 4; i++) {
      assert(
        water.addFish(
          p,
          (i - 1.5) * 0.64,
          j - 0.5,
          j ? "classic" : "veil",
          i,
          2,
        ),
      );
      p.fish.at(-1).id = 30 + i + j * 4;
    }
  for (let [i, type] of [
    "moss",
    "shell",
    "stone",
    "under",
    "lotus",
    "waterFlower",
    "dragon",
    "bubble",
    "leaf",
    "lily",
  ].entries())
    assert(
      water.addDecor(p, Math.cos(i * 1.6) * 1.5, Math.sin(i * 1.6) * 1.5, type),
    );
  assert(water.addFall(p, 1.7, 0, 0.7, 0.54, "tiers"));
  water.rebuild();
  const stones = water.group.children.find((g) => g.isInstancedMesh);
  for (let i = 0; i < stones.count; i++) {
    let m = new T.Matrix4();
    stones.getMatrixAt(i, m);
    let v = new T.Vector3().setFromMatrixPosition(m);
    assert(v.y < terrain.height(v.x, v.z));
    assert(v.y < p.level);
  }
  water.wave(0, 0, true);
  assert(water.live.some((o) => o.kind === "food"));
  const fish = water.live.filter((o) => o.kind === "fish"),
    start = fish.map((o) => o.g.position.clone());
  for (let j = 0; j < 330; j++) {
    water.update(1 / 30, j / 30, false, 1, 0.45);
    for (const o of fish) {
      let v = o.g.position;
      assert(v.y < p.level && v.y > p.level - wetDepth(p, v.x, v.z));
      assert(o.g.userData.body.morphTargetInfluences.every(Number.isFinite));
    }
  }
  assert(!water.live.some((o) => o.kind === "food"));
  assert(fish.every((o, i) => o.g.position.distanceTo(start[i]) > 0.04));
  water.load(water.snapshot());
  assert.equal(water.live.filter((o) => o.kind === "fish").length, 8);
});
