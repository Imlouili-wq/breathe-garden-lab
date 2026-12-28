import { loadCat } from "./feline.js";
import fs from "node:fs";
await loadCat(Uint8Array.from(fs.readFileSync("Moti.glb")).buffer);
import test from "node:test";
import assert from "node:assert/strict";
import { Trail, coord, key } from "./trail.js";
import { feline, dispose } from "./feline.js";
import { inside } from "./terrain-math.js";
function setup() {
  let e = {
    terrain: { height: () => 0.04, wet: () => 0 },
    builder: { list: [] },
    items: () => [],
  };
  return { e, t: new Trail(e) };
}
const p = { x: -2, z: 0 },
  q = { x: 2, z: 0 };
test("a bridge crosses a pond, removing it cuts the route", () => {
  let { e, t } = setup();
  e.terrain.wet = (x) => (Math.abs(x) < 0.79 ? 0.15 : 0);
  assert.equal(t.path(p, q).length, 0);
  e.builder.list = [
    {
      id: "b",
      k: 1,
      w: 0.7,
      points: [
        [-1, 0],
        [1, 0],
      ],
      parts: {},
      bend: 0,
      h: 0.32,
      offset: 0,
    },
  ];
  t.refresh();
  let a = t.path(p, q);
  assert(a.some((n) => n.deck && n.y > 0.36));
  assert(a.every((n) => n.deck || e.terrain.wet(n.x) === 0));
  e.builder.list = [];
  t.refresh();
  assert.equal(t.path(p, q).length, 0);
});
test("closed fence and open entrance", () => {
  let { e, t } = setup();
  let r = {
    id: "f",
    k: 2,
    w: 0.1,
    points: [
      [0, -5],
      [0, 5],
    ],
    parts: { 0: { gate: 1 } },
    smooth: false,
  };
  e.builder.list = [r];
  t.refresh();
  assert.equal(t.path(p, q).length, 0);
  r.parts[0].open = true;
  t.refresh();
  assert(t.path(p, q).length);
});
test("navigation avoids water and edges and handles no dry cells", () => {
  let { e, t } = setup();
  e.terrain.wet = (x, z) => (Math.hypot(x, z) < 0.97 ? 0.3 : 0);
  let a = t.path(p, q);
  assert(
    a.length > 0 &&
      a.every((n) => !e.terrain.wet(n.x, n.z) && inside(n.x, n.z, 0.39)),
  );
  e.terrain.wet = () => 1;
  assert.equal(t.nearest(q), undefined);
});
test("valid mesh coordinates and tail weights across coats, ages and actions", () => {
  for (let coat = 0; coat < 9; coat++)
    for (let age = 0; age < 2; age++) {
      let rig = feline({
        age,
        body: coat % 3,
        fur: (coat + age) % 3,
        coat,
        left: coat % 4,
        right: (coat + 1) % 4,
        wear: coat % 6,
        tint: "#ac6651",
      });
      for (let a of [
        "Бежит",
        "Идёт",
        "Спит на боку",
        "Спит клубочком",
        "Сидит",
        "Зевает",
        "На спинку",
        "Ест",
        "Умывается",
        "Тянется",
        "Мнёт лапками",
        "Трогает лапкой",
        "Точит коготки",
        "Лежит",
        "Играет",
      ]) {
        rig.pose(1, 0.1, a, 2);
        rig.root.updateMatrixWorld();
        rig.root.traverse((m) =>
          assert(m.matrixWorld.elements.every(Number.isFinite)),
        );
      }
      rig.root.traverse((m) => {
        if (!m.geometry) return;
        assert(m.geometry.attributes.position.array.every(Number.isFinite));
        if (m.isSkinnedMesh) {
          let b = m.geometry.attributes;
          assert(b.skinIndex.array.every((j) => j < m.skeleton.bones.length));
          for (let j = 0; j < b.position.count; j++)
            assert(
              Math.abs(
                1 -
                  b.skinWeight.getX(j) -
                  b.skinWeight.getY(j) -
                  b.skinWeight.getZ(j) -
                  b.skinWeight.getW(j),
              ) < 0.0001,
            );
        }
      });
      dispose(rig.root);
    }
});

import { moves } from "./motion.js";
test("Living Cat — actual skin, transitions, eyelids and terrain samples", () => {
  const cat = feline({
    age: 1,
    body: 1,
    fur: 1,
    coat: 4,
    left: 4,
    right: 4,
    wear: 0,
    trait: 1,
  });
  assert.equal(Object.keys(cat.bones).length, 43);
  assert.equal(moves.length, 37);
  const surface = new Set();
  const floor = (x, z) => {
    surface.add(Math.sign(x) + ":" + Math.sign(z));
    return x * 0.04 + z * 0.02;
  };
  let t = 0,
    closing = 0;
  for (const action of [
    ...moves,
    "За ушком",
    "Подбородок",
    "Спит",
    "Пьёт",
    "Облизывается",
  ]) {
    for (let i = 0; i < 60; i++) {
      t += 1 / 30;
      cat.pose(t, 1 / 30, action, 2, floor);
      cat.root.updateMatrixWorld(true);
      for (const b of Object.values(cat.bones)) {
        assert(b.matrixWorld.elements.every(Number.isFinite), action);
        assert(Math.abs(1 - b.quaternion.length()) < 1e-5, action);
      }
      closing = Math.max(closing, cat.face[0].morphTargetInfluences[0]);
    }
  }
  assert(closing > 0.97);
  assert(surface.size >= 4);
  dispose(cat.root);
});
test("Living Cat — saved GLB contains skin and animation data", () => {
  const data = fs.readFileSync("Moti.glb");
  assert.equal(data.readUInt32LE(8), data.length);
  const gltf = JSON.parse(
    data.subarray(20, 20 + data.readUInt32LE(12)).toString(),
  );
  assert.equal(gltf.skins[0].joints.length, 43);
  assert.equal(gltf.animations.length, 16);
  for (const a of gltf.animations) assert(a.channels.length > 10);
  assert(gltf.images.every((i) => i.bufferView != null));
});
