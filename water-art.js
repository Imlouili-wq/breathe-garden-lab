import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
const { sin, cos, PI, pow, abs } = Math,
  tau = 2 * PI,
  cache = new Map(),
  shared = new WeakSet();
function reuse(key, make) {
  if (!cache.has(key)) {
    let value = make();
    cache.set(key, value);
    shared.add(value);
  }
  return cache.get(key);
}
export const isSharedResource = (o) => shared.has(o);
const C = (c) => new T.Color(c);
const shade = (a, b, t) => C(a).lerp(C(b), T.MathUtils.clamp(t, 0, 1));
function patch(n, m, fn, color, loop = false) {
  const pos = [],
    rgb = [],
    uv = [],
    idx = [];
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= m; j++) {
      let t = i / n,
        u = j / m,
        v = fn(t, u),
        c = color instanceof Function ? color(t, u, ...v) : C(color);
      pos.push(...v);
      rgb.push(c.r, c.g, c.b);
      uv.push(t, u);
      if (i && j) {
        let k = i * (m + 1) + j;
        idx.push(k - m - 2, k - 1, k, k - m - 2, k, k - m - 1);
      }
    }
  let g = new T.BufferGeometry();
  for (let [key, data, size] of [
    ["position", pos, 3],
    ["color", rgb, 3],
    ["uv", uv, 2],
  ])
    g.setAttribute(key, new T.Float32BufferAttribute(data, size));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (loop) {
    let a = g.attributes.normal;
    for (let i = 0; i <= n; i++) {
      let k = i * (m + 1),
        v = new T.Vector3()
          .fromBufferAttribute(a, k)
          .add(new T.Vector3().fromBufferAttribute(a, k + m))
          .normalize();
      a.setXYZ(k, ...v);
      a.setXYZ(k + m, ...v);
    }
  }
  return g;
}
function join(parts) {
  const g = mergeGeometries(parts);
  for (let p of parts) p.dispose();
  return g;
}
function mat(alpha = 1) {
  return reuse(
    "mat" + alpha,
    () =>
      new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        roughness: 0.72,
        transparent: alpha < 1,
        opacity: alpha,
        depthWrite: alpha >= 0.6,
        forceSinglePass: true,
      }),
  );
}
const mesh = (g, m = mat()) => new T.Mesh(g, m);
function oval(x, y, z, a, b, c, color, n = 8) {
  return patch(
    n,
    n * 2,
    (t, u) => [
      x + a * sin(PI * t) * cos(u * tau),
      y + b * cos(PI * t),
      z + c * sin(PI * t) * sin(u * tau),
    ],
    color,
    true,
  );
}
function tube(fn, r, col, n = 10) {
  const path = new T.CatmullRomCurve3(
    Array.from({ length: n + 1 }, (_, i) => new T.Vector3(...fn(i / n))),
  );
  const g = new T.TubeGeometry(path, n, r, 5, false);
  let rgb = [];
  for (let i = 0; i < g.attributes.position.count; i++) rgb.push(...C(col));
  g.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
  return g;
}
// A swept, tapered fin with a fluted edge and fine rays.
function fin(length, width, tail, veil, base) {
  return patch(
    18,
    24,
    (t, u) => {
      let v = u * 2 - 1,
        w = (0.12 + 0.92 * pow(t, 0.82)) * width,
        notch = tail ? 0.34 * Math.exp(-v * v * 10) : 0;
      return [
        v * w +
          0.035 * sin(PI * t) * v +
          (veil && tail ? 0.04 * sin(8 * t) * t : 0),
        (tail ? (veil ? 0.135 : 0.09) * v * t : 0) +
          0.018 * cos(v * PI * 4) * t +
          0.025 * sin(PI * t) +
          t * t * (veil ? 0.054 : 0.019) * v,
        -length * t * (1 - 0.24 * v ** 4 - notch + 0.022 * sin(18 * v)),
      ];
    },
    (t, u) =>
      shade(
        base,
        "#fff5d8",
        0.14 + 0.67 * t + 0.08 * cos(u * 63),
      ).multiplyScalar(0.82 + 0.15 * cos(u * 63)),
    false,
  );
}
const coats = [
  ["#ffeedb", "#ef5223", "#b52813"],
  ["#f5e9d8", "#e85322", "#242737"],
  ["#ffefdf", "#f395a0", "#dd6683"],
  ["#242334", "#efad3b", "#ffdd8a"],
];
function skin(i) {
  return reuse("skin" + i, () => {
    let material = new T.MeshStandardMaterial({
      roughness: 0.46,
      side: T.DoubleSide,
      vertexColors: true,
    });
    material.customProgramCacheKey = () => "koi-coat-" + i;
    material.onBeforeCompile = (s) => {
      let palette = coats[i];
      for (let j = 0; j < 3; j++)
        s.uniforms["pigment" + j] = { value: C(palette[j]) };
      s.vertexShader =
        "varying vec3 localFish;\n" +
        s.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nlocalFish=position;",
        );
      s.fragmentShader =
        "varying vec3 localFish; uniform vec3 pigment0,pigment1,pigment2;\n" +
        s.fragmentShader.replace(
          "#include <color_fragment>",
          `#include <color_fragment>
 vec3 q=localFish*vec3(19.,11.,22.);
 q.z+=${[1.23, 3.8, 2.1, 4.7][i]};q.x+=.43*sin(q.z*1.72+q.y);float a=sin(q.z+sin(q.x*1.6)+.63*cos(q.y*2.2))+cos(q.x+.52*q.z)+.42*sin(q.y+q.z*2.5);
 float b=sin(q.x*1.8-q.z*.71)+cos(q.z*1.6+.7*sin(q.y))+sin(q.y*2.);
 vec3 ink=mix(pigment0,pigment1,smoothstep(.04,.31,a));
 ink=mix(ink,pigment2,smoothstep(1.02,1.42,b));
 float scales=sin(10.*q.x+cos(q.z*10.))*sin(q.z*10.);
 diffuseColor.rgb*=mix(pigment0,ink,smoothstep(-.105,.015,localFish.y)*(1.-smoothstep(.275,.358,localFish.z)))*(1.+.037*scales);
 `,
        );
    };
    return material;
  });
}
export function koi(type, color = 0) {
  let veil = type === "veil",
    root = new T.Group(),
    r = veil ? 0.126 : 0.158,
    L = veil ? 0.408 : 0.374;
  const body = mesh(
    reuse(type + "body", () =>
      patch(
        40,
        36,
        (t, u) => {
          let w =
            r * pow(Math.max(0, sin(PI * t)), 0.73) * (1 + 0.4 * cos(PI * t)) +
            0.037 * t ** 5;
          return [
            w * cos(u * tau),
            w * 0.84 * sin(u * tau) + 0.012 * sin(t * PI),
            L * cos(t * PI),
          ];
        },
        (t) => shade("#fffaf3", "#c1acad", t * t * 0.32),
        true,
      ),
    ),
    skin(color),
  );
  root.add(body);
  let details = reuse(type + "face", () => {
    let parts = [];
    for (let side of [-1, 1]) {
      let x = side * r * 0.777,
        z = L * 0.748;
      parts.push(
        oval(x, 0.046, z, 0.031, 0.034, 0.033, "#b99156"),
        oval(x * 1.06, 0.051, z + 0.005, 0.029, 0.03, 0.029, "#181725"),
        oval(x * 1.1, 0.07, z + 0.022, 0.009, 0.009, 0.009, "#fffdfa", 5),
      );
      parts.push(
        tube(
          (t) => [
            side * (0.051 + 0.047 * t),
            -0.023 - 0.021 * sin(t * PI),
            L - 0.023 - 0.062 * t,
          ],
          0.0035,
          "#c89572",
        ),
      );
      parts.push(
        tube(
          (t) => [
            side * r * (1.015 - 0.12 * (2 * t - 1) ** 2),
            -0.056 + 0.122 * t,
            0.135 - 0.035 * sin(t * PI),
          ],
          0.003,
          "#c38d74",
        ),
      );
    }
    parts.push(
      tube(
        (t) => [
          (t - 0.5) * 0.084,
          -0.02 - 0.008 * sin(t * PI),
          L + 0.001 - 0.009 * (t * 2 - 1) ** 2,
        ],
        0.004,
        "#ab6851",
      ),
    );
    return join(parts);
  });
  root.add(mesh(details));
  const tail = new T.Group();
  tail.position.z = -L + 0.036;
  root.add(tail);
  const fan = mesh(
    reuse("tail" + type + color, () =>
      fin(
        veil ? 0.45 : 0.254,
        veil ? 0.184 : 0.146,
        true,
        veil,
        coats[color][1],
      ),
    ),
    mat(veil ? 0.74 : 0.86),
  );
  tail.add(fan);
  const fins = [];
  for (let side of [-1, 1]) {
    let wing = new T.Group();
    wing.position.set(side * r * 0.79, -0.024, 0.103);
    root.add(wing);
    const flipper = mesh(
      reuse("fin" + type + color, () =>
        fin(veil ? 0.34 : 0.204, 0.081, false, veil, coats[color][1]),
      ),
      mat(0.78),
    );
    flipper.rotation.y = -side * (veil ? 0.86 : 1.04);
    wing.add(flipper);
    fins.push(wing);
  }
  root.add(
    mesh(
      reuse(type + "crest", () =>
        patch(
          14,
          5,
          (t, u) => [
            0.009 * sin(t * 8) * u,
            0.115 - 0.063 * t + 0.074 * sin(t * PI) * u,
            0.118 - 0.36 * t - 0.042 * u,
          ],
          (t, u) => shade("#efb28b", "#fff7db", u),
        ),
      ),
      mat(0.68),
    ),
  );
  // Shared morph targets, independent weights for each fish. Anchor the head and fin roots.
  for (const part of [body, fan, ...fins.map((f) => f.children[0])]) {
    let geo = part.geometry;
    if (!geo.morphAttributes.position) {
      const base = geo.attributes.position,
        coords = geo.attributes.uv;
      geo.morphTargetsRelative = true;
      geo.morphAttributes.position = [0, Math.PI / 2].map((phase) => {
        const delta = new T.BufferAttribute(
          new Float32Array(base.count * 3),
          3,
        );
        for (let i = 0; i < base.count; i++) {
          let t = coords.getX(i);
          let flex = sin(phase - 3.1 * t) * t * t;
          if (part === body) delta.setX(i, 0.025 * flex);
          else delta.setXYZ(i, flex * (veil ? 0.061 : 0.021), 0.026 * flex, 0);
        }
        return delta;
      });
    }
    part.updateMorphTargets();
  }
  root.userData = {
    body,
    tail,
    fins,
    moving: [body, fan, ...fins.map((f) => f.children[0])],
  };
  return root;
}
// Lily pads and sepals are cupped along their radial axis.
function pad(r, seed) {
  let coords = (t, u) => {
    let a = 0.115 + u * (tau - 0.23),
      d = t * r * (1 + 0.029 * sin(7 * a + seed) + 0.012 * sin(15 * a));
    return [
      cos(a) * d,
      0.005 + 0.011 * t * t * (1 + sin(5 * a + seed) * 0.52),
      sin(a) * d,
    ];
  };
  let parts = [
    patch(12, 72, coords, (t, u) =>
      shade("#235c44", "#81ac52", 0.04 + 0.76 * t + 0.084 * sin(u * 32)),
    ),
  ];
  for (let i = 1; i < 14; i++)
    parts.push(
      tube(
        (t) => {
          let [x, y, z] = coords(t * 0.86, i / 14);
          return [x, y + 0.001, z];
        },
        0.00075,
        "#80a04f",
        5,
      ),
    );
  return join(parts).rotateY(seed);
}
function flower(type) {
  let small = type === "waterFlower",
    lotus = type === "lotus",
    parts = [];
  let palettes = lotus
    ? ["#de547e", "#ffd5d8", "#ff8bad"]
    : small
      ? ["#8758ca", "#ead4ff", "#bd94f4"]
      : ["#e9b873", "#fffbe7", "#fff8e9"];
  for (let k = 0; k < (small ? 1 : 3); k++) {
    let count = small ? 6 : (lotus ? 10 : 14) - k * 2;
    for (let j = 0; j < count; j++) {
      let a = (tau * j) / count + k * 2.37,
        wide = (lotus ? 0.062 : 0.036) * (1 - 0.13 * k),
        len = 0.176 - 0.041 * k,
        h = (lotus ? 0.067 : 0.036) + k * (lotus ? 0.039 : 0.028);
      let g = patch(
        12,
        7,
        (t, u) => {
          let v = 2 * u - 1,
            w = wide * pow(sin(t * PI), lotus ? 0.56 : 0.69) * (1 + 0.21 * t);
          return [
            v * w,
            0.006 +
              h * t * t +
              0.032 * sin(t * PI) +
              0.018 * v * v * sin(t * PI),
            0.011 + len * t + 0.018 * sin(PI * t),
          ];
        },
        (t, u) =>
          shade(palettes[0], palettes[1], 0.17 + 0.8 * t).lerp(
            C(palettes[2]),
            t ** 4 * 0.88 + 0.085 * abs(2 * u - 1),
          ),
      );
      parts.push(g.rotateY(a));
    }
  }
  parts.push(oval(0, 0.071, 0, 0.042, 0.034, 0.042, "#eeaa31"));
  for (let j = 0; j < 19; j++) {
    let a = (tau * j) / 19;
    parts.push(
      oval(
        0.041 * cos(a),
        0.081 + 0.008 * sin(a * 5),
        0.041 * sin(a),
        0.006,
        0.021,
        0.006,
        "#ffce53",
        4,
      ),
    );
  }
  return join(parts).scale(...Array(3).fill(small ? 0.46 : lotus ? 1 : 0.82));
}
export function aquaticPlant(type) {
  if (type === "under") {
    let group = new T.Group();
    for (let j = 0; j < 3; j++) {
      let blade = mesh(
        reuse("grass" + j, () =>
          join(
            Array.from({ length: 5 }, (_, i) => {
              const h = 0.21 + 0.135 * sin(i * 3.7 + j * 2);
              return patch(
                14,
                4,
                (t, u) => [
                  (u - 0.5) * 0.064 * pow(sin(PI * t), 0.55) +
                    0.029 * sin(5 * t + i) * t,
                  h * t,
                  0.012 +
                    0.102 * t * t +
                    0.035 * t * sin(t * 6 + i) +
                    0.009 * abs(u - 0.5),
                ],
                (t) => shade("#133e38", j === 1 ? "#99b85b" : "#4b9974", t),
              ).rotateY(i * 2.4 + j);
            }),
          ),
        ),
      );
      blade.position.set(0.03 * cos(j * 2.1), -0.008, 0.03 * sin(j * 2.1));
      group.add(blade);
    }
    return group;
  }
  return mesh(
    reuse(type + "plant", () => {
      let parts = [
        pad(
          type === "waterFlower" ? 0.13 : type === "leaf" ? 0.175 : 0.213,
          1.5,
        ),
      ];
      if (type !== "leaf") parts.push(flower(type).translate(0.046, 0, 0.015));
      return join(parts);
    }),
  );
}
export function pebble(seed = 0) {
  return reuse("stone" + seed, () =>
    patch(
      12,
      21,
      (t, u) => {
        let a = u * tau,
          r =
            pow(Math.max(0, sin(t * PI)), 0.78) *
            (1 +
              0.08 * sin(3 * a + seed) +
              0.05 * cos(2 * a - seed) +
              0.035 * sin(a * 5 + 4 * t));
        return [
          r * cos(a),
          cos(t * PI) + 0.085 * r * sin(a + seed),
          r * sin(a),
        ];
      },
      (t, u) =>
        C("#ffffff").multiplyScalar(
          0.69 + 0.19 * cos(t * PI) + 0.042 * sin(16 * t + sin(7 * u)),
        ),
      true,
    ),
  );
}
export function floorObject(type) {
  if (type === "stone") {
    let rock = mesh(
      pebble(1),
      reuse(
        "single",
        () =>
          new T.MeshStandardMaterial({
            color: "#998577",
            roughness: 0.98,
            side: T.DoubleSide,
            vertexColors: true,
          }),
      ),
    );
    rock.scale.set(0.115, 0.062, 0.088);
    return rock;
  }
  return mesh(
    reuse("mossy", () =>
      patch(
        13,
        29,
        (t, u) => {
          let a = u * tau,
            b = sin(PI * t),
            r = 0.137 * b * (1 + 0.1 * sin(4 * a) + 0.06 * cos(7 * a));
          return [
            cos(a) * r,
            0.062 * cos(PI * t) +
              0.012 * b * (sin(7 * a + 11 * t) + 0.5 * sin(14 * a)),
            sin(a) * r * 0.83,
          ];
        },
        (t, u) =>
          shade(
            "#163527",
            "#879440",
            0.35 +
              0.32 * cos(PI * t) +
              0.13 * sin(61 * u + 12 * t) +
              0.084 * sin(141 * u + 32 * t),
          ),
        true,
      ),
    ),
  );
}
export function shell() {
  return mesh(
    reuse("conch", () =>
      patch(
        18,
        55,
        (t, u) => {
          let a = (u - 0.5) * 2.21,
            r = 0.175 * t * (1 + 0.029 * cos(u * tau * 12));
          return [
            sin(a) * r,
            0.007 +
              0.048 * sin(t * PI) * cos(a) +
              0.0045 * t * cos(12 * tau * u),
            cos(a) * r - 0.078,
          ];
        },
        (t, u) =>
          shade(
            "#b26e55",
            "#ffe4c7",
            0.36 + 0.5 * t + 0.12 * cos(tau * 12 * u) + 0.04 * sin(42 * t),
          ),
      ),
    ),
  );
}
export function dragonfly() {
  const root = new T.Group(),
    wings = [];
  root.add(
    mesh(
      reuse("dragon", () =>
        join([
          oval(0, 0, 0.056, 0.03, 0.032, 0.066, "#296e76"),
          oval(0, 0.01, 0.115, 0.035, 0.025, 0.03, "#346066"),
          ...[-1, 1].map((s) =>
            oval(s * 0.023, 0.017, 0.127, 0.016, 0.018, 0.018, "#143747", 5),
          ),
          patch(
            28,
            9,
            (t, u) => [
              0.018 * (1 - 0.64 * t) * sin(u * tau),
              0.018 * (1 - 0.64 * t) * cos(u * tau) + 0.024 * t * t,
              0.035 - 0.268 * t,
            ],
            (t) => shade("#164951", "#46b5bc", 0.48 + 0.38 * sin(t * 57)),
            true,
          ),
        ]),
      ),
    ),
  );
  for (let side of [-1, 1]) {
    let wing = mesh(
      reuse("wing" + side, () =>
        join(
          [0, 1].map((i) =>
            patch(
              15,
              9,
              (t, u) => [
                side * t * (0.24 - i * 0.03),
                0.025 * t + 0.015 * sin(PI * t),
                0.062 -
                  i * 0.04 +
                  t * (0.052 - 0.147 * i) +
                  (u - 0.5) * 0.064 * pow(sin(PI * t), 0.54),
              ],
              (t, u) =>
                shade("#60969c", "#d6ffff", 0.79 - 0.38 * cos(t * 42 + u * 6)),
            ),
          ),
        ),
      ),
      mat(0.49),
    );
    root.add(wing);
    wings.push(wing);
  }
  root.userData.wings = wings;
  return root;
}
export function bubbleMaterial() {
  return reuse(
    "bubble",
    () =>
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        vertexShader: `varying vec3 n;
 void main(){vec4 p=vec4(position,1.);
 #ifdef USE_INSTANCING
 p=instanceMatrix*p;
 #endif
 n=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*p;}`,
        fragmentShader: `varying vec3 n;void main(){vec3 v=normalize(n);float rim=pow(1.-abs(v.z),2.);float spot=pow(max(0.,dot(v,normalize(vec3(-.4,.5,.75)))),55.);
 gl_FragColor=vec4(.76,.97,1.,.04+.72*rim+.75*spot);}`,
      }),
  );
}
export function cascade(width, height, kind = "fall", depth = 0.16) {
  let root = new T.Group(),
    parts = [],
    sheets = [],
    tier = kind === "tiers",
    steps = tier ? 3 : 1;
  let w = width * (tier ? 0.83 : 1.16),
    h = height * (tier ? 0.92 : 0.64);
  function cliff(x, y, z, rx, ry, rz, j) {
    let g = pebble(j % 4).clone(),
      a = g.attributes.color;
    const color = C(["#726358", "#837b68", "#686858", "#948472"][j % 4]);
    for (let i = 0; i < a.count; i++) {
      let c = color.clone().multiplyScalar(a.getX(i));
      a.setXYZ(i, ...c);
    }
    parts.push(
      g
        .scale(rx, ry, rz)
        .rotateY(0.12 * sin(j * 4))
        .translate(x, y, z),
    );
    if (y > 0 && ry > 0.075)
      parts.push(
        floorObject("moss")
          .geometry.clone()
          .rotateY(j)
          .scale(rx * 5.7, ry * 3.1, rz * 5.4)
          .translate(x, y + ry * 0.86, z),
      );
  }
  cliff(0, -depth * 0.51, -0.08, w * 0.86, depth * 0.69 + 0.04, 0.36, 1);
  for (let i = 0; i < steps; i++) {
    let y = h * (1 - i / steps),
      z = 0.045 - (steps - 1 - i) * 0.205,
      drop = h / steps;
    cliff(0, y * 0.41, z - 0.182, w * 0.65, y * 0.55, 0.194, 4 + i);
    cliff(0.02, y - 0.052, z - 0.105, w * 0.58, 0.07, 0.17, 2 + i);
    for (let side of [-1, 1]) {
      let j = side === 1 ? i + 1 : i + 5;
      cliff(
        side * w * 0.54,
        y * 0.29,
        z - 0.065,
        w * 0.27,
        y * (side > 0 ? 0.52 : 0.39),
        0.235,
        j,
      );
      cliff(
        side * w * 0.68,
        0.033,
        z + 0.104,
        w * 0.25,
        y * 0.29 + 0.046,
        0.165,
        j + 1,
      );
    }
    sheets.push(
      patch(
        18,
        24,
        (t, u) => {
          let v = u * 2 - 1;
          return [
            w *
              (v * (0.34 + 0.055 * sin(4 * t + u * 5 + i) + 0.042 * t * t) +
                0.046 * sin(i * 3 + t)) *
              (1 + i * 0.047),
            y +
              0.034 -
              drop * t * t -
              0.055 * t +
              0.011 * cos(24 * u + 2 * t) +
              0.006 * sin(54 * u - t),
            z -
              0.018 +
              0.258 * pow(t, 0.74) +
              0.014 * sin(22 * u + 4 * t) +
              0.013 * cos(14 * u + t),
          ];
        },
        "#ffffff",
      ),
    );
  }
  // Small aerated edges at the landing, joined into one translucent mesh.
  const froth = [];
  for (let j = 0; j < 39; j++) {
    const u = j / 38,
      sz = 0.011 + 0.017 * (0.5 + 0.5 * sin(j * 37));
    froth.push(
      oval(
        (u - 0.48) * w * 0.77,
        0.004 + 0.007 * sin(j * 64),
        0.279 + 0.031 * sin(j * 4),
        sz * 1.35,
        sz * 0.63,
        sz * 1.7,
        "#c7ece2",
        4,
      ),
    );
  }
  root.add(mesh(join(froth), mat(0.46)));
  root.add(mesh(join(parts)));
  const water = new T.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    forceSinglePass: true,
    vertexShader: `varying vec2 v;uniform float time;void main(){v=uv;vec3 p=position;p.z+=.006*sin(v.x*15.-time*6.+v.y*20.);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: `varying vec2 v;uniform float time;void main(){
 float x=v.y,y=v.x;
 float a=y*9.-time*6.4;
 float b=x*34.+.75*sin(a*.53+x*6.)+.27*sin(a*1.34);
 float crest=smoothstep(.15,.96,.5+.28*sin(b+sin(b*1.74))+.18*sin(b*2.7+a*.44)+.13*sin(a+x*14.));
 float ribbons=smoothstep(-.4,.74,sin(b*.56+sin(a*.22))+.38*cos(b*1.29));
 float foam=smoothstep(.69,1.,y+.06*sin(b+a*.7))*(.62+.36*sin(b*1.1+a));
 float edge=smoothstep(0.,.09,min(x,1.-x));
 float gleam=clamp(.05+.24*ribbons+.39*crest+.45*foam+.1*sin(a+b*.1),0.,1.);
 vec3 col=mix(vec3(.048,.28,.31),vec3(.85,1.,.96),gleam);
 gl_FragColor=vec4(col,edge*(.35+.24*crest+.20*ribbons+.18*foam));
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  });
  root.add(mesh(join(sheets), water));
  root.userData.water = water;
  return root;
}
