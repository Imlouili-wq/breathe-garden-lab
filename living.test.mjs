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
              Math.abs(1 - b.skinWeight.getX(j) - b.skinWeight.getY(j)) <
                0.0001,
            );
        }
      });
      dispose(rig.root);
    }
});
