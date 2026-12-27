import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { Builder, curve } from "./builder.js";
const terrain = { height: (x, z) => 0.1 * x + 0.02 * z };
const base = {
  id: "a",
  k: 1,
  m: 1,
  seed: 1,
  points: [
    [-2, 0],
    [2, 0],
  ],
  parts: {},
  w: 0.8,
  h: 0.55,
  bend: 0.4,
  offset: 0.12,
  size: 0.26,
  gap: 0.05,
  step: 0.6,
  jitter: 0.28,
  age: 0.5,
  rail: 1,
  side: 0,
  smooth: true,
  carve: true,
  lamp: true,
  rocks: true,
  grass: true,
  moss: true,
  border: true,
  vine: true,
  flowers: true,
};
test("Arch ends meet terrain, bend and local offset are preserved", () => {
  let line = curve(base, 0, terrain);
  for (let t of [0, 1])
    assert.ok(
      Math.abs(line.at(t).y - terrain.height(t * 4 - 2, 0) - 0.175) < 1e-6,
    );
  assert.ok(Math.abs(line.at(0.5).y - 0.725) < 1e-6);
  assert.ok(Math.abs(line.at(0.5, 0.2).z + 0.6) < 1e-6);
});
test("Closed spline joints are continuous", () => {
  let r = {
    ...base,
    k: 0,
    closed: true,
    points: [
      [0, 1],
      [1, 1],
      [1, 0],
      [0, 0],
    ],
  };
  for (let j = 0; j < 4; j++)
    assert.ok(
      curve(r, j, terrain)
        .at(1)
        .distanceTo(curve(r, (j + 1) % 4, terrain).at(0)) < 1e-6,
    );
});
test("All path, bridge, fence and entrance presets produce finite instance transforms", () => {
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({
        createImageData: () => ({ data: new Uint8ClampedArray(128 * 128 * 4) }),
        putImageData() {},
      }),
    }),
  };
  let b = Object.assign(Object.create(Builder.prototype), {
    root: new T.Group(),
    env: { terrain: () => terrain },
  });
  for (let k = 0; k < 4; k++)
    for (let m = 0; m < [6, 5, 6, 5][k]; m++) {
      let r = { ...base, k, m, parts: k === 2 ? { 0: { gate: 1 } } : {} };
      b.list = [r];
      b.draw();
      b.tick(0.1, true);
      assert.ok(b.root.children.length > 0);
      b.root.traverse((a) => {
        if (a.isInstancedMesh)
          assert.ok(a.instanceMatrix.array.every(Number.isFinite));
      });
      assert.equal(b.gates.length, Number(k === 2 || (k === 3 && m < 2)));
    }
  b.list = [];
  b.draw();
  assert.equal(b.root.children.length, 0);
});
