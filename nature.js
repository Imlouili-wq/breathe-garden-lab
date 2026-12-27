import * as T from "three";
import { N, points, inside, toWorld } from "./terrain-math.js";
import { wind } from "./art.js";
const mat = (c) => new T.MeshStandardMaterial({ color: c, roughness: 0.94 });
const rand = (i) => {
  let x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
// Closed layered soil sides; top edge shares exactly the terrain's perimeter vertices.
export class EarthSide {
  constructor() {
    this.edge = [];
    for (let i = 0; i < N - 1; i++) this.edge.push(i);
    for (let i = 0; i < N - 1; i++) this.edge.push(i * N + N - 1);
    for (let i = N - 1; i > 0; i--) this.edge.push((N - 1) * N + i);
    for (let i = N - 1; i > 0; i--) this.edge.push(i * N);
    this.group = new T.Group();
  }
  update(terrain) {
    this.terrain = terrain;
    if (!this.g || !terrain) return;
    let p = this.g.attributes.position,
      c = this.g.attributes.color,
      top = terrain.g.attributes.color;
    for (let [i, k] of this.edge.entries()) {
      let j = i * this.stride;
      p.setY(j, terrain.h[k]);
      p.setY(j + 1, terrain.h[k] - 0.052);
      c.setXYZ(j, top.getX(k), top.getY(k), top.getZ(k));
    }
    p.needsUpdate = c.needsUpdate = true;
    this.g.computeVertexNormals();
    this.g.computeBoundingSphere();
  }
}
function tuftGeometry() {
  let p = [],
    idx = [];
  for (let i = 0; i < 5; i++) {
    let a = i * 2.399,
      x = Math.cos(a) * 0.024,
      z = Math.sin(a) * 0.024,
      h = 0.035 + rand(i + 8) * 0.047,
      w = 0.013;
    let k = p.length / 3;
    for (let j = 0; j <= 4; j++) {
      let t = j / 4,
        r = 0.035 * t * t,
        ww = w * Math.sin(Math.PI * (0.18 + 0.82 * t));
      for (let side of [-1, 1])
        p.push(
          x + Math.cos(a) * r - side * ww * Math.sin(a),
          h * Math.sin(t * Math.PI * 0.48),
          z + Math.sin(a) * r + side * ww * Math.cos(a),
        );
      if (j) {
        let b = k + j * 2;
        idx.push(b - 2, b - 1, b, b - 1, b + 1, b);
      }
    }
  }
  let g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(p, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function cloverGeometry() {
  let g = new T.BufferGeometry(),
    p = [],
    idx = [];
  for (let i = 0; i < 3; i++) {
    let a = (i * 2 * Math.PI) / 3,
      base = p.length / 3;
    p.push(Math.cos(a) * 0.03, 0.026, Math.sin(a) * 0.03);
    for (let j = 0; j < 12; j++) {
      let t = (j * Math.PI) / 6;
      let x = 0.03 + 0.029 * Math.cos(t),
        z = 0.025 * Math.sin(t);
      p.push(
        x * Math.cos(a) - z * Math.sin(a),
        0.018 + 0.009 * Math.cos(t),
        x * Math.sin(a) + z * Math.cos(a),
      );
    }
    for (let j = 0; j < 12; j++)
      idx.push(base, base + 1 + ((j + 1) % 12), base + 1 + j);
  }
  g.setAttribute("position", new T.Float32BufferAttribute(p, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
export class MicroNature {
  constructor(scene) {
    this.group = new T.Group();
    scene.add(this.group);
    this.time = { value: 0 };
    let grass = new T.MeshStandardMaterial({
      color: "#8da85c",
      roughness: 1,
      side: T.DoubleSide,
    });
    grass.onBeforeCompile = (s) => {
      s.uniforms.windTime = this.time;
      s.uniforms.windStrength = wind;
      s.vertexShader =
        "uniform float windTime; uniform float windStrength;\n" +
        s.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\ntransformed.x += sin(windTime*1.6+instanceMatrix[3].x*1.7+instanceMatrix[3].z)*position.y*.09*windStrength;",
        );
    };
    let flower = new T.SphereGeometry(1, 7, 5);
    flower.scale(0.065, 0.032, 0.065);
    let pebble = new T.IcosahedronGeometry(0.075, 1);
    pebble.scale(1, 0.55, 0.78);
    let leaf = new T.SphereGeometry(1, 7, 4);
    leaf.scale(0.095, 0.012, 0.042);
    let twig = new T.CylinderGeometry(0.008, 0.015, 0.16, 6);
    twig.rotateZ(Math.PI / 2);
    twig.translate(0, 0.012, 0);
    this.budgets = [3500, 400, 650, 450, 180, 750];
    this.meshes = [
      tuftGeometry(),
      flower,
      pebble,
      leaf,
      twig,
      cloverGeometry(),
    ].map((g, i) => {
      let m = new T.InstancedMesh(
        g,
        [
          grass,
          mat("#f2d89b"),
          mat("#b0a38c"),
          mat("#bd8d55"),
          mat("#806044"),
          new T.MeshStandardMaterial({
            color: "#78a05a",
            roughness: 1,
            side: T.DoubleSide,
          }),
        ][i],
        this.budgets[i],
      );
      m.count = 0;
      m.receiveShadow = true;
      m.frustumCulled = false;
      this.group.add(m);
      return m;
    });
    this.dummy = new T.Object3D();
    this.samples = this.budgets.map((n, t) =>
      Array.from({ length: n }, (_, i) => {
        let x = (rand(i * 7 + t * 991 + 1) - 0.5) * 10.7,
          z = (rand(i * 7 + t * 991 + 2) - 0.5) * 10.7;
        return {
          x,
          z,
          r: rand(i * 7 + t * 991 + 3),
          s: 0.65 + rand(i * 7 + t * 991 + 4) * 0.7,
          a: rand(i * 7 + t * 991 + 5) * 6.283,
        };
      }),
    );
  }
  update(terrain, density, quality) {
    let mult = [0.3, 0.65, 1][quality];
    this.meshes.forEach((m, t) => {
      let count = 0;
      for (
        let i = 0;
        i < (this.samples[t].length * mult * density[t]) / 100;
        i++
      ) {
        let { x, z, r, s, a } = this.samples[t][i];
        if (!inside(x, z, 0.1) || terrain.wet?.(x, z) > 0.012) continue;
        let green = terrain.green(x, z);
        if ((t < 2 || t === 5) && r > green * 0.95) continue;
        if ((t === 3 || t === 4) && r > 0.55) continue;
        if (t === 2 && r > 1 - green * 0.65) continue;
        let o = this.dummy;
        o.position.set(x, terrain.height(x, z) + (t === 1 ? 0.06 : 0.015), z);
        o.rotation.set(0, a, 0);
        o.scale.setScalar(s);
        o.updateMatrix();
        m.setMatrixAt(count, o.matrix);
        if (t === 1)
          m.setColorAt(
            count,
            new T.Color(["#fff1c8", "#f3c1cd", "#e5dcff"][i % 3]),
          );
        else if (t === 0)
          m.setColorAt(count, new T.Color().setScalar(0.8 + r * 0.4));
        count++;
      }
      m.count = count;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
  }
}
