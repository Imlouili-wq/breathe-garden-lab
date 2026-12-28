import * as T from "three";
export const coats = [
  "Рыжий",
  "Белый",
  "Чёрный",
  "Трёхцветный",
  "Серебристый табби",
  "Сиамский",
  "Чёрно-белый",
  "Кремовый",
  "Коричневый полосатый",
];
export const eyes = ["Зелёные", "Голубые", "Янтарные", "Карие", "Оливковые"];
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { animate } from "./motion.js";
let template;
export async function loadCat(bytes) {
  const loader = new GLTFLoader();
  if (bytes) {
    // Headless tests read the actual mesh without WebGL texture decoding.
    loader.register(() => ({
      name: "nodeImage",
      loadTexture: () => Promise.resolve(null),
    }));
    globalThis.self ??= globalThis;
    template = (await loader.parseAsync(bytes, "")).scene;
  } else
    template = (
      await loader.loadAsync(new URL("./Moti.glb", import.meta.url).href)
    ).scene;
}
const shared = new WeakSet();
export function dispose(g) {
  const parts = new Set();
  g.traverse((o) => {
    if (o.skeleton) parts.add(o.skeleton);
    if (o.geometry && !shared.has(o.geometry)) parts.add(o.geometry);
    if (o.material && !shared.has(o.material)) parts.add(o.material);
  });
  parts.forEach((o) => o.dispose());
  g.removeFromParent();
}
const colors = ["94ae64", "73bde0", "dc9a39", "915832"];
function pigment(geometry, coat) {
  const a = geometry.attributes.position,
    color = new Float32Array(a.count * 3);
  const palette = [
    ["f0a258", "ffe8ce"],
    ["fff8ed", "eee4df"],
    ["39343b", "53505a"],
    ["fff6df", "342d35"],
    [],
    ["f6e5cb", "564046"],
    ["282632", "fffaf1"],
    ["f3d09e", "fff0cd"],
    ["a47249", "edd8b8"],
  ][coat];
  const [base, mark] = palette.map((h) => new T.Color("#" + h)),
    ginger = new T.Color(0xe89551);
  const c = new T.Color(),
    s = (x) => T.MathUtils.smoothstep(x, 0, 1);
  for (let i = 0; i < a.count; i++) {
    let x = a.getX(i) * 1000,
      y = a.getY(i) * 1000,
      z = a.getZ(i) * 1000;
    const bib = s((z - 133) / 35) * s((248 - y) / 23),
      sock = s((40 - y + 9 * Math.sin(x * 0.1)) / 19),
      blaze = s((z - 183) / 21) * s((18 - Math.abs(x) - 0.46 * (y - 235)) / 6);
    const white = Math.max(bib, sock, blaze);
    let mix = white;
    if (coat === 5)
      mix = Math.max(
        s((y - 273) / 31),
        s((z - 176) / 32) * s((y - 218) / 31),
        s((81 - y) / 58),
        s((-z - 123) / 50),
      );
    if (coat === 6)
      mix = Math.max(white, s((136 - y) / 40) * s((96 - Math.abs(z)) / 31));
    if (coat === 3)
      mix =
        s(
          (0.4 +
            Math.sin(z * 0.062 + x * 0.043) +
            Math.cos(y * 0.11 - z * 0.022)) /
            1.1,
        ) *
        (1 - white);
    c.copy(base).lerp(mark, mix);
    if (coat === 3)
      c.lerp(
        ginger,
        s(
          (Math.cos(z * 0.077 + x * 0.052) + Math.sin(y * 0.074) - 0.32) / 0.64,
        ) *
          (1 - white),
      );
    c.toArray(color, i * 3);
  }
  geometry.setAttribute("pigment", new T.BufferAttribute(color, 3));
}
function tint(m, p) {
  const mat = (m.material = m.material.clone()),
    geo = (m.geometry = m.geometry.clone());
  pigment(geo, p.coat);
  const intensity = [1.07, 0.27, 0.54, 0.42, 1, 0.41, 0.42, 0.69, 1.3][p.coat];
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "attribute vec3 pigment; varying vec3 dye;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\ndye=pigment;",
      );
    shader.fragmentShader =
      "varying vec3 dye;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
 float lum=dot(diffuseColor.rgb,vec3(.3,.57,.13));
 diffuseColor.rgb=dye*clamp(1.0+(lum-.49)*${intensity.toFixed(2)},.12,1.35);`,
      );
  };
  mat.customProgramCacheKey = () => String(p.coat);
}
function wear(parent, p) {
  const rig = new T.Group();
  parent.add(rig);
  rig.position.set(0, 0.01, 0.001);
  rig.rotation.x = 0.44;
  const cloth = new T.MeshStandardMaterial({
      color: p.tint,
      roughness: p.wear === 2 ? 0.48 : 0.93,
    }),
    gold = new T.MeshStandardMaterial({
      color: 0xeabb69,
      metalness: 0.38,
      roughness: 0.36,
    });
  function add(g, m, x, y, z) {
    const o = new T.Mesh(g, m);
    rig.add(o);
    o.position.set(x, y, z);
    return o;
  }
  const collar = add(
    new T.TorusGeometry(0.047, p.wear === 2 ? 0.005 : 0.004, 10, 40),
    cloth,
    0,
    0,
    0,
  );
  collar.rotation.x = Math.PI / 2;
  collar.scale.y = 1.09;
  if (p.wear === 3) {
    let bib = add(new T.ConeGeometry(0.025, 0.037, 3), cloth, 0, -0.015, 0.049);
    bib.rotation.z = Math.PI;
    bib.scale.z = 0.22;
  }
  if (p.wear === 4)
    for (let s of [-1, 0, 1]) {
      let bow = add(
        new T.SphereGeometry(0.007, 16, 10),
        cloth,
        s * 0.012,
        0,
        0.052,
      );
      if (s) {
        bow.scale.set(1.52, 1.13, 0.77);
        bow.rotation.z = s * 0.31;
      }
    }
  if (p.wear >= 5) {
    let bell = add(new T.SphereGeometry(0.009, 20, 12), gold, 0, -0.011, 0.052);
    if (p.wear === 6) bell.scale.z = 0.29;
    add(new T.TorusGeometry(0.004, 0.001, 6, 16), gold, 0, -0.003, 0.051);
  }
}
export function feline(p) {
  const root = new T.Group(),
    model = clone(template),
    bones = {},
    face = [];
  root.add(model);
  model.scale.setScalar(p.age === 0 ? 1.46 : 2.06);
  model.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
    if (!o.isMesh) return;
    o.frustumCulled = false;
    o.castShadow = true;
    o.receiveShadow = true;
    shared.add(o.geometry);
    shared.add(o.material);
    if (o.morphTargetInfluences) face.push(o);
    if (o.material.name.startsWith("Silver")) {
      if (p.coat !== 4) tint(o, p);
      if (p.body !== 1 || p.fur !== 1) {
        if (shared.has(o.geometry)) o.geometry = o.geometry.clone();
        const v = o.geometry.attributes.position,
          f = o.material.name.includes("locks");
        for (let j = 0; j < v.count; j++) {
          let y = v.getY(j),
            z = v.getZ(j),
            w =
              T.MathUtils.smoothstep(y, 0.07, 0.13) *
              (1 - T.MathUtils.smoothstep(y, 0.18, 0.224)) *
              T.MathUtils.smoothstep(z, -0.17, -0.12);
          v.setX(
            j,
            v.getX(j) *
              (1 +
                w * ((p.body - 1) * 0.083 + (p.fur - 1) * (f ? 0.052 : 0.03))),
          );
        }
      }
    } else if (o.material.name.includes("Iris")) {
      const left = o.geometry.attributes.position.getX(0) > 0,
        k = left ? p.left : p.right;
      if (k !== 4) {
        const c = new T.Color("#" + colors[k]),
          v = (o.geometry = o.geometry.clone()).attributes.color;
        for (let j = 0; j < v.count; j++) {
          let l = v.getY(j);
          if (l > 0.04)
            v.setXYZ(j, c.r * l * 1.86, c.g * l * 1.86, c.b * l * 1.86);
        }
      }
    }
  });
  if (p.wear) wear(bones.Neck, p);
  const motion = animate(bones, face, p, model);
  return { root, bones, face, ...motion };
}
