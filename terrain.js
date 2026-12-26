import * as T from "three";
import {
  N,
  SIZE,
  points,
  initialHeight,
  sample,
  paintWeights,
} from "./terrain-math.js";
export const COLORS = [
  "#dfcbaa",
  "#c9a36e",
  "#d9b2a5",
  "#454443",
  "#eee9dc",
  "#a5a4a0",
  "#789354",
  "#567747",
];
export const LABELS = [
  "Кремовый",
  "Золотистый",
  "Розовый",
  "Вулканический",
  "Жемчужный",
  "Серый",
  "Трава",
  "Мох",
];
const palette = COLORS.map((c) => new T.Color(c));
function noise(x, z) {
  return (
    Math.sin(x * 11.7 + z * 4.3) * Math.sin(z * 12.1 - x * 3.1) * 0.5 +
    Math.sin(x * 39.7 + z * 17.6) * 0.15
  );
}
export class Terrain {
  constructor(empty = false) {
    this.empty = empty;
    this.h = Float32Array.from(points, ([x, z]) => initialHeight(x, z, empty));
    this.original = this.h.slice();
    this.weights = Array.from({ length: 8 }, () => new Float32Array(N * N));
    this.g = new T.PlaneGeometry(SIZE, SIZE, N - 1, N - 1);
    this.g.rotateX(-Math.PI / 2);
    this.g.setAttribute(
      "color",
      new T.BufferAttribute(new Float32Array(N * N * 3), 3),
    );
    this.g.setAttribute(
      "green",
      new T.BufferAttribute(new Float32Array(N * N), 1),
    );
    this.g.setAttribute(
      "surfaceRoughness",
      new T.BufferAttribute(new Float32Array(N * N), 1),
    );
    let p = this.g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      let [x, z] = points[k];
      p.setXYZ(k, x, this.h[k], z);
      let g = empty
        ? 0
        : Math.max(
            0,
            Math.min(
              1,
              (Math.hypot(x + 0.3, z - 0.6) - 2.5) * 0.8 + noise(x, z) * 0.4,
            ),
          );
      let moss = g * (0.25 + 0.22 * Math.sin(x * 1.6 + z));
      this.weights[0][k] = 1 - g;
      this.weights[6][k] = g - moss;
      this.weights[7][k] = moss;
    }
    let mat = new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
    });
    mat.onBeforeCompile = (s) => {
      s.vertexShader =
        "attribute float green; attribute float surfaceRoughness; varying vec3 vLocal; varying float vGreen; varying float vSurfaceRoughness;\n" +
        s.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvLocal=position;vGreen=green;vSurfaceRoughness=surfaceRoughness;",
        );
      s.fragmentShader =
        "varying vec3 vLocal; varying float vGreen; varying float vSurfaceRoughness;\nfloat hash2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}\nfloat n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash2(i),hash2(i+vec2(1,0)),f.x),mix(hash2(i+vec2(0,1)),hash2(i+vec2(1,1)),f.x),f.y);}\n" +
        s.fragmentShader
          .replace(
            "#include <color_fragment>",
            "#include <color_fragment>\nfloat n=.60*n2(vLocal.xz*2.4)+.40*n2(vLocal.xz*6.8); float footprint=max(length(dFdx(vLocal.xz)),length(dFdy(vLocal.xz))); float grain=mix(n2(vLocal.xz*95.0),.5,smoothstep(.004,.028,footprint)); float detail=mix(n2(vLocal.xz*28.0),.5,smoothstep(.016,.09,footprint)); diffuseColor.rgb *= mix(.95+grain*.10,.85+n*.21+detail*.07,vGreen);",
          )
          .replace(
            "#include <roughnessmap_fragment>",
            "#include <roughnessmap_fragment>\nroughnessFactor = vSurfaceRoughness;",
          );
    };
    this.mesh = new T.Mesh(this.g, mat);
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;
    this.mesh.name = "terrain";
    this.update();
  }
  wet(x, z) {
    return this.waterDepth ? sample(this.waterDepth, x, z) : 0;
  }
  height(x, z) {
    return sample(this.effective || this.h, x, z);
  }
  green(x, z) {
    return sample(this.weights[6], x, z) + sample(this.weights[7], x, z);
  }
  normal(x, z) {
    let d = 0.06;
    return new T.Vector3(
      this.height(x - d, z) - this.height(x + d, z),
      2 * d,
      this.height(x, z - d) - this.height(x, z + d),
    ).normalize();
  }
  update(region) {
    let p = this.g.attributes.position,
      c = this.g.attributes.color,
      g = this.g.attributes.green,
      r = this.g.attributes.surfaceRoughness,
      v = new T.Color();
    for (let k = 0; k < p.count; k++) {
      if (
        region &&
        (Math.abs(points[k][0] - region.x) > region.r + 0.32 ||
          Math.abs(points[k][1] - region.z) > region.r + 0.32)
      )
        continue;
      if (!region) p.setY(k, (this.effective || this.h)[k]);
      v.setRGB(0, 0, 0);
      for (let t = 0; t < 8; t++) {
        let row = Math.floor(k / N),
          col = k % N;
        let w = this.weights[t][k] * 0.52;
        for (let [dx, dz] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ]) {
          let j =
            Math.max(0, Math.min(N - 1, row + dz)) * N +
            Math.max(0, Math.min(N - 1, col + dx));
          w += this.weights[t][j] * 0.12;
        }
        v.r += palette[t].r * w;
        v.g += palette[t].g * w;
        v.b += palette[t].b * w;
      }
      v.multiplyScalar(1 + noise(...points[k]) * 0.06);
      c.setXYZ(k, v.r, v.g, v.b);
      g.setX(
        k,
        this.waterDepth?.[k] > 0.012
          ? 0
          : this.weights[6][k] + this.weights[7][k],
      );
      r.setX(
        k,
        [0.94, 0.97, 0.91, 0.89, 0.93, 0.95, 0.98, 1].reduce(
          (sum, a, i) => sum + a * this.weights[i][k],
          0,
        ),
      );
    }
    if (region) {
      for (const attr of [c, g, r]) {
        for (let j = 0; j < N; j++) {
          let first = -1,
            last = -1;
          for (let k = j * N; k < (j + 1) * N; k++) {
            if (
              Math.abs(points[k][0] - region.x) <= region.r + 0.32 &&
              Math.abs(points[k][1] - region.z) <= region.r + 0.32
            ) {
              if (first < 0) first = k;
              last = k;
            }
          }
          if (first >= 0)
            attr.addUpdateRange(
              first * attr.itemSize,
              (last - first + 1) * attr.itemSize,
            );
        }
        attr.needsUpdate = true;
      }
      return;
    }
    for (const a of [c, g, r]) a.clearUpdateRanges();
    p.needsUpdate = c.needsUpdate = g.needsUpdate = r.needsUpdate = true;
    this.g.computeVertexNormals();
    this.g.computeBoundingSphere();
    this.g.computeBoundingBox();
  }
  paint(x, z, r, target, strength = 0.25, soft = 0.7) {
    paintWeights(this.weights, x, z, r, target, strength, soft);
  }
}
