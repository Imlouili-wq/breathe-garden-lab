import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
export const sections = [
  "Мебель",
  "Архитектура",
  "Мостики",
  "Ограждения",
  "Уютные мелочи",
  "Освещение",
  "Котику",
];
const ids =
  "bench granite teaTable stool lounge hammock swing cottage cedarBridge moonBridge vermilion caneFence railFence stoneFence teaSet books ceramic basinBowl incense toro chochin candles catBed catBasket catHouse catPad catFood catWater catPost catDeck catHammock catYarn catMouse catBall catWand catFly".split(
    " ",
  );
const names =
  "Скамья из кедра|Каменная скамья|Чайный столик|Стульчик|Кресло|Гамак|Качели|Лесной домик|Кедровый мост|Лунный мост|Алый мост|Бамбуковая изгородь|Деревянная ограда|Каменная ограда|Чайный сервиз|Книжки|Ваза|Чаша с водой|Благовония|Фонарь юкими|Подвесной фонарь|Свечи|Лежанка|Корзинка|Домик кота|Подушка|Миска с едой|Поилка|Когтеточка|Площадка|Гамачок|Клубок|Мышка|Мячик|Удочка|Бабочка".split(
    "|",
  );
export const catalog = ids.map((k, i) => [
  k,
  names[i],
  0,
  sections[[7, 8, 11, 14, 19, 22, 36].findIndex((x) => i < x)],
]);
export const prop = (k) => ids.includes(k);
export const colors = ["#956344", "#613e34", "#b04735", "#507873"];
const cache = new Map(),
  mats = new Map(),
  pi = Math.PI;
export function surface(kind) {
  if (mats.has(kind)) return mats.get(kind);
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  let ctx = c.getContext("2d"),
    im = ctx.createImageData(128, 128);
  for (let i = 0; i < 16384; i++) {
    let x = i % 128,
      y = i >> 7,
      a = (pi * x) / 64,
      b = (pi * y) / 64,
      r = (Math.sin(i * 12.98) * 4327) % 1;
    let v =
      kind === "wood"
        ? 233 +
          13 * r +
          21 * Math.sin(22 * b + 2 * Math.sin(a) + Math.sin(a * 3 + 2 * b)) +
          5 * Math.sin(b * 54 + Math.cos(a))
        : kind === "cloth"
          ? 236 + 9 * Math.sin(x * 1.57) + 9 * Math.cos(y * 1.57) + 5 * r
          : kind === "stone"
            ? 222 +
              23 * r -
              54 *
                Math.pow(
                  Math.max(
                    0,
                    Math.sin(7 * a + 4 * b + Math.sin(3 * b) + 0.13 * r),
                  ),
                  90,
                ) +
              8 * Math.sin(a * 7 + b * 4) * Math.cos(5 * b)
            : 252;
    im.data.set([v, v, v, 255], i * 4);
  }
  ctx.putImageData(im, 0, 0);
  const map = new T.CanvasTexture(c);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  let m = new T.MeshStandardMaterial({
    map,
    vertexColors: true,
    roughness: kind === "water" ? 0.14 : kind === "glaze" ? 0.4 : 0.9,
    side: T.DoubleSide,
  });
  m.name = kind;
  if (["wood", "stone", "cloth"].includes(kind)) {
    m.bumpMap = map;
    m.bumpScale = kind === "stone" ? 0.045 : 0.024;
    m.roughnessMap = map;
  }
  mats.set(kind, m);
  return m;
}
function build(k, v) {
  const out = new T.Group(),
    parts = new Map(),
    wood = colors[v],
    dark = ["#543526", "#39292b", "#782c22", "#314a48"][v],
    accent = ["#dfad6b", "#a1b89b", "#fae2ba", "#dda796"][v],
    cloth = ["#af5741", "#667f78", "#ca8b78", "#f0cf93"][v],
    rock = ["#908e82", "#68676b", "#ae9182", "#839d92"][v],
    gold = "#dfaf60",
    ivory = "#fff0ce",
    ink = "#413942";
  let layer = "",
    light,
    hinge = 0;
  function put(g, c, x, y, z, rz = 0, rx = 0, ry = 0) {
    let kind = [rock, "#64615e"].includes(c)
      ? "stone"
      : [wood, dark].includes(c)
        ? "wood"
        : [cloth, accent].includes(c)
          ? "cloth"
          : c === "#78cbd0"
            ? "water"
            : "glaze";
    let key = layer + "|" + kind;
    if (g.index) {
      let old = g;
      g = g.toNonIndexed();
      old.dispose();
    }
    g.rotateX(rx);
    g.rotateZ(rz);
    g.rotateY(ry);
    g.translate(x, y, z);
    let color = new T.Color(c),
      p = g.attributes.position,
      arr = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      let u = g.attributes.uv.getX(i),
        v = g.attributes.uv.getY(i),
        edge = Math.min(u, v, 1 - u, 1 - v);
      let shade =
        kind === "wood"
          ? 0.99 - 0.13 * Math.exp(-Math.abs(edge) * 24)
          : kind === "stone"
            ? 0.95 + 0.045 * Math.sin(p.getX(i) * 8 + p.getZ(i) * 9)
            : 1;
      color
        .clone()
        .multiplyScalar(shade)
        .toArray(arr, i * 3);
    }
    g.setAttribute("color", new T.BufferAttribute(arr, 3));
    if (!parts.has(key)) parts.set(key, []);
    parts.get(key).push(g);
  }
  const box = (c, x, y, z, w, h, d, r = 0.018, ...rot) =>
    put(
      r
        ? new RoundedBoxGeometry(w, h, d, 1, Math.min(w / 2, h / 2, d / 2, r))
        : new T.BoxGeometry(w, h, d),
      c,
      x,
      y,
      z,
      ...rot,
    );
  const ball = (c, x, y, z, w, h, d, ...rot) =>
    put(new T.SphereGeometry(1, 14, 9).scale(w, h, d), c, x, y, z, ...rot);
  const cyl = (c, x, y, z, r, h, t = r, n = 20, ...rot) =>
    put(new T.CylinderGeometry(t, r, h, n), c, x, y, z, ...rot);
  const ring = (c, x, y, z, r, w, rx = pi / 2) =>
    put(new T.TorusGeometry(r, w, 6, 24), c, x, y, z, 0, rx);
  const tube = (c, r, ...p) =>
    put(
      new T.TubeGeometry(
        new T.CatmullRomCurve3(p.map((a) => new T.Vector3(...a))),
        16,
        r,
        6,
        false,
      ),
      c,
      0,
      0,
      0,
    );
  const pot = (c, x, y, z, s, pts) =>
    put(
      new T.LatheGeometry(
        pts.map(([a, b]) => new T.Vector2(a * s, b * s)),
        24,
      ),
      c,
      x,
      y,
      z,
    );
  const both = [-1, 1];
  if (k.startsWith("cat")) {
    if (["catBed", "catPad", "catBasket", "catHammock"].includes(k)) {
      let y = k === "catHammock" ? 0.29 : 0.09;
      ball(cloth, 0, y, 0, 0.49, 0.09, 0.38);
      for (let j = 0; j < 24; j++) {
        let a = (j * pi) / 12;
        ball(
          accent,
          0.454 * Math.sin(a),
          y,
          0.34 * Math.cos(a),
          0.018,
          0.018,
          0.018,
        );
      }
      if (k === "catBasket")
        for (let j = 0; j < 8; j++)
          put(
            new T.TorusGeometry(0.45 + j * 0.007, 0.017, 6, 40).scale(
              1,
              0.8,
              1,
            ),
            j % 2 ? wood : accent,
            0,
            0.03 + j * 0.029,
            0,
            0,
            pi / 2,
          );
      if (k === "catBed")
        put(
          new T.TorusGeometry(0.43, 0.076, 10, 40).scale(1, 0.79, 1),
          accent,
          0,
          0.145,
          0,
          0,
          pi / 2,
        );
      if (k === "catHammock")
        for (let s of both) {
          box(dark, s * 0.59, 0.31, 0, 0.062, 0.62, 0.08);
          box(wood, s * 0.59, 0.039, 0, 0.13, 0.078, 0.69);
          for (let t of both)
            tube(
              ivory,
              0.014,
              [s * 0.59, 0.56, 0],
              [s * 0.46, 0.4, t * 0.11],
              [s * 0.31, 0.31, t * 0.27],
            );
        }
    } else if (k === "catHouse") {
      box(wood, 0, 0.047, 0, 1.04, 0.094, 0.95);
      box(dark, 0, 0.36, -0.4, 0.95, 0.64, 0.06);
      for (let s of both) {
        box(wood, s * 0.45, 0.37, 0, 0.07, 0.65, 0.86);
        box(dark, s * 0.281, 0.777, 0, 0.69, 0.067, 1.09, 0.016, -s * 0.44);
        box(wood, s * 0.389, 0.37, 0.398, 0.17, 0.64, 0.064);
      }
      box(accent, 0, 0.61, 0.41, 0.62, 0.145, 0.05);
      ball(cloth, 0, 0.139, 0, 0.41, 0.079, 0.35);
    } else if (k === "catFood" || k === "catWater") {
      pot(ivory, 0, 0, 0, 1, [
        [0, 0.01],
        [0.129, 0.01],
        [0.165, 0.115],
        [0.147, 0.12],
        [0.126, 0.04],
        [0, 0.04],
      ]);
      ring(cloth, 0, 0.088, 0, 0.155, 0.009);
      if (k === "catFood")
        for (let j = 0; j < 29; j++)
          ball(
            j % 2 ? wood : dark,
            Math.sin(j * 2.4) * 0.022 * Math.sqrt(j),
            0.105 - j * 0.001,
            Math.cos(j * 2.4) * 0.022 * Math.sqrt(j),
            0.023,
            0.022,
            0.022,
          );
      else cyl("#78cbd0", 0, 0.088, 0, 0.14, 0.006);
    } else if (k === "catPost" || k === "catDeck") {
      cyl(wood, 0, 0.032, 0, 0.32, 0.064);
      cyl(accent, 0, 0.35, 0, 0.079, 0.65);
      for (let j = 0; j < 19; j++)
        ring(j % 2 ? ivory : accent, 0, 0.087 + 0.03 * j, 0, 0.082, 0.016);
      cyl(wood, 0, 0.687, 0, k === "catDeck" ? 0.456 : 0.124, 0.064);
      if (k === "catDeck") ball(cloth, 0, 0.725, 0, 0.425, 0.061, 0.41);
    } else if (k === "catWand") {
      tube(wood, 0.013, [-0.3, 0.018, 0], [0, 0.02, 0], [0.27, 0.05, 0]);
      for (let i = -1; i <= 1; i++)
        ball(i ? cloth : accent, 0.29, 0.066, 0.094 * i, 0.038, 0.034, 0.091);
    } else if (k === "catFly") {
      for (let s of both)
        for (let j of both)
          ball(
            j > 0 ? cloth : accent,
            s * 0.067,
            0.04,
            j * 0.04,
            0.07,
            0.015,
            0.05,
            s * 0.37,
          );
      ball(ink, 0, 0.03, 0, 0.013, 0.014, 0.08);
    } else if (k === "catMouse") {
      ball(rock, 0, 0.067, 0, 0.077, 0.067, 0.135);
      for (let s of both)
        ball(cloth, 0.046 * s, 0.12, 0.064, 0.03, 0.03, 0.014);
      ball(ink, 0, 0.063, 0.133, 0.013, 0.013, 0.013);
      tube(
        cloth,
        0.008,
        [0, 0.05, -0.095],
        [0.04, 0.018, -0.22],
        [-0.04, 0.013, -0.27],
      );
    } else {
      ball(cloth, 0, 0.115, 0, 0.115, 0.115, 0.115);
      for (let j = 0; j < (k === "catYarn" ? 11 : 2); j++)
        ring(accent, 0, 0.115, 0, 0.112, 0.006, j * 0.49);
      if (k === "catYarn")
        tube(
          cloth,
          0.009,
          [0, 0.04, 0.074],
          [0.1, 0.017, 0.155],
          [0.24, 0.014, 0.14],
        );
    }
  } else if (["bench", "stool", "lounge"].includes(k)) {
    let w = k === "bench" ? 1.66 : k === "lounge" ? 0.94 : 0.62,
      d = k === "lounge" ? 0.8 : 0.59;
    for (let i of both) {
      let x = i * (w / 2 - 0.084);
      for (let j of both)
        box(
          dark,
          x,
          0.21,
          j * (d / 2 - 0.08),
          0.09,
          0.45,
          0.1,
          0.018,
          i * 0.065,
        );
      box(wood, x, 0.67, -d / 2 + 0.06, 0.078, 0.69, 0.08, 0.012, 0, -0.12);
      box(wood, x, 0.23, 0, 0.065, 0.06, d - 0.07);
      if (k !== "stool") {
        box(wood, x, 0.68, 0, 0.1, 0.07, d + 0.055);
        box(dark, x, 0.54, d / 2 - 0.07, 0.06, 0.27, 0.06);
      }
    }
    box(dark, 0, 0.354, 0, w, 0.09, d);
    box(wood, 0, 0.98, -d / 2 + 0.015, w + 0.045, 0.106, 0.094, 0.035);
    for (let i = 1; i < Math.round(w * 6) + 1; i++)
      box(
        wood,
        w * (i / (Math.round(w * 6) + 1) - 0.5),
        0.69,
        -d / 2 + 0.05,
        0.052,
        0.51,
        0.04,
        0,
        0,
        -0.12,
      );
    let pad = new RoundedBoxGeometry(w - 0.18, 0.14, d - 0.09, 4, 0.063),
      pv = pad.attributes.position;
    for (let f = 0; f < pv.count; f++) {
      let x = pv.getX(f),
        z = pv.getZ(f),
        y = pv.getY(f);
      let edge = Math.min(
        (w - 0.18) / 2 - Math.abs(x),
        (d - 0.09) / 2 - Math.abs(z),
      );
      pv.setY(
        f,
        y +
          Math.max(0, y / 0.07) *
            (0.018 * (1 - Math.exp(-edge * 18)) +
              0.0045 * Math.sin(68 * x + 12 * z) * Math.exp(-edge * 22)),
      );
    }
    pad.computeVertexNormals();
    put(pad, cloth, 0, 0.46, 0.014);
    for (let sign of both)
      tube(
        accent,
        0.005,
        [sign * (w / 2 - 0.117), 0.46, -d / 2 + 0.116],
        [sign * (w / 2 - 0.089), 0.465, 0],
        [sign * (w / 2 - 0.117), 0.46, d / 2 - 0.06],
      );
    if (k === "lounge")
      box(accent, 0, 0.73, -0.235, 0.71, 0.52, 0.18, 0.088, 0, -0.19);
    layer = "detail";
    tube(
      accent,
      0.009,
      [-w / 2 + 0.12, 0.458, d / 2 - 0.03],
      [0, 0.464, d / 2 - 0.028],
      [w / 2 - 0.12, 0.458, d / 2 - 0.03],
    );
    for (let i of both)
      for (let y of [0.35, 0.98])
        ball(
          gold,
          i * (w / 2 - 0.08),
          y,
          y > 0.5 ? -d / 2 + 0.065 : d / 2,
          0.017,
          0.017,
          0.009,
        );
  } else if (k === "granite") {
    for (let i of both) {
      box(rock, i * 0.55, 0.2, 0, 0.27, 0.4, 0.46, 0.065);
      box("#64615e", i * 0.55, 0.06, 0, 0.36, 0.12, 0.54, 0.04);
    }
    box(rock, 0, 0.454, 0, 1.72, 0.17, 0.6, 0.07);
    box(cloth, 0.34, 0.57, 0, 0.62, 0.09, 0.49, 0.044);
  } else if (k === "teaTable") {
    for (let i of both)
      for (let j of both) {
        box(
          dark,
          i * 0.51,
          0.145,
          j * 0.29,
          0.115,
          0.29,
          0.12,
          0.025,
          i * 0.09,
        );
        box(gold, i * 0.52, 0.034, j * 0.29, 0.12, 0.028, 0.125, 0.006);
      }
    box(dark, 0, 0.265, 0, 1.2, 0.095, 0.73);
    box(wood, 0, 0.35, 0, 1.39, 0.09, 0.86, 0.036);
    box(cloth, -0.25, 0.399, 0, 0.31, 0.009, 0.85, 0.003);
    for (let i of both)
      box(accent, -0.25 + i * 0.12, 0.405, 0, 0.01, 0.004, 0.85, 0);
  } else if (k === "swing" || k === "hammock") {
    let sw = k === "swing";
    hinge = sw ? 1.83 : 1.04;
    for (let i of both) {
      if (sw) {
        for (let j of both)
          box(
            wood,
            i * 0.94,
            0.92,
            j * 0.28,
            0.115,
            1.93,
            0.105,
            0.018,
            0,
            -j * 0.31,
          );
        box(dark, i * 0.94, 0.4, 0, 0.09, 0.086, 1);
      } else {
        box(wood, i * 1.3, 0.57, 0, 0.14, 1.21, 0.14, 0.026, -i * 0.25);
        box(dark, i * 1.18, 0.065, 0, 0.24, 0.13, 0.86);
        cyl(gold, i * 1.415, 1.05, 0, 0.09, 0.07);
      }
    }
    if (sw) box(dark, 0, 1.88, 0, 2.25, 0.14, 0.16, 0.03);
    else box(wood, 0, 0.077, 0, 2.45, 0.12, 0.13);
    layer = "motion";
    if (sw) {
      for (let i of both)
        for (let j of both)
          tube(
            accent,
            0.016,
            [i * 0.6, 1.84, 0],
            [i * 0.6, 1.15, j * 0.105],
            [i * 0.6, 0.48, j * 0.21],
          );
      box(wood, 0, 0.45, 0, 1.35, 0.105, 0.55);
      box(cloth, 0, 0.552, 0, 1.14, 0.11, 0.45, 0.05);
    } else {
      for (let i of both) {
        for (let j = -2; j <= 2; j++)
          tube(
            ivory,
            0.009,
            [i * 1.4, 1.04, 0],
            [i * 1.16, 0.885, j * 0.095],
            [i * 0.96, 0.74, j * 0.18],
          );
        box(wood, i * 0.96, 0.74, 0, 0.058, 0.06, 0.78);
      }
      for (let j = -4; j <= 4; j++) {
        let g = new T.PlaneGeometry(1.92, 0.081, 28, 2),
          p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          let x = p.getX(i),
            z = j * 0.08 + p.getY(i);
          p.setXYZ(
            i,
            x,
            0.74 - (0.425 - z * z * 0.84) * (1 - (x / 0.96) ** 2),
            z,
          );
        }
        g.computeVertexNormals();
        put(g, j % 3 ? cloth : accent, 0, 0, 0);
      }
    }
  } else if (k === "cottage") {
    box(rock, 0, 0.13, 0, 2.45, 0.26, 1.94, 0.07);
    box(dark, 0, 0.31, 0, 2.64, 0.15, 2.11);
    box("#ebd6ae", 0, 0.99, -0.1, 2.23, 1.3, 1.43);
    for (let i of both) {
      for (let j of both) box(wood, i * 1.12, 1, j * 0.73, 0.123, 1.38, 0.13);
      box(wood, i * 0.46, 0.93, 0.635, 0.83, 1.12, 0.045);
      box(ivory, i * 0.46, 1.02, 0.669, 0.74, 0.84, 0.025, 0);
      for (let j = -1; j <= 1; j++)
        box(dark, i * 0.46 + j * 0.18, 1.02, 0.69, 0.025, 0.86, 0.023, 0);
      for (let j = -2; j <= 2; j++)
        box(dark, i * 0.46, 1.02 + j * 0.19, 0.68, 0.77, 0.024, 0.024, 0);
      box(dark, i * 1.13, 1.06, -0.07, 0.05, 0.79, 0.87);
      box(accent, i * 1.16, 1.06, -0.07, 0.025, 0.67, 0.76, 0);
      for (let j = -2; j <= 2; j++)
        box(wood, i * 1.18, 1.06, j * 0.138 - 0.07, 0.022, 0.7, 0.033, 0);
    }
    for (let j = 0; j < 2; j++)
      box(wood, 0, 0.205 - j * 0.112, 1.125 + j * 0.17, 1.19, 0.13, 0.24);
    box(wood, 0, 1.55, 0, 2.86, 0.19, 2.06);
    for (let i of both)
      for (let j = 0; j < 9; j++) {
        let t = j / 8,
          y = 2.24 - 0.67 * t + 0.12 * t ** 5,
          z = i * t * 1.19,
          w = 2.42 + 0.69 * t;
        box(ink, 0, y, z, w, 0.135, 0.21, 0.03, 0, i * (0.5 - 0.47 * t ** 4));
        for (let a of both)
          box(
            dark,
            a * w * 0.5,
            y + 0.026,
            z,
            0.097,
            0.14,
            0.22,
            0.025,
            0,
            i * 0.32,
          );
      }
    cyl(dark, 0, 2.32, 0, 0.106, 2.63, 0.106, 16, pi / 2);
    layer = "detail";
    for (let i of both)
      for (let j = -9; j <= 9; j++)
        tube(
          "#655e62",
          0.029,
          ...[0, 0.25, 0.5, 0.75, 1].map((t) => [
            j * (0.129 + 0.038 * t),
            2.31 - 0.67 * t + 0.12 * t ** 5,
            i * t * 1.19,
          ]),
        );
  } else if (k.endsWith("Bridge") || k === "vermilion") {
    let stone = k === "moonBridge",
      c = stone
        ? rock
        : k === "vermilion"
          ? ["#b93825", "#993e2a", "#db4b32", "#883a32"][v]
          : wood;
    const f = (x) => 0.09 + 0.415 * (1 - (x / 1.53) ** 2);
    for (let j = -9; j <= 9; j++) {
      let x = j * 0.16;
      box(
        stone ? rock : wood,
        x,
        f(x),
        0,
        0.169,
        stone ? 0.25 : 0.12,
        1.04,
        0.018,
        -0.34 * x,
      );
    }
    for (let i of both) {
      for (let j = -3; j <= 3; j++) {
        let x = j * 0.48;
        box(c, x, f(x) + 0.27, i * 0.46, 0.085, 0.62, 0.09);
        cyl(stone ? rock : gold, x, f(x) + 0.615, i * 0.46, 0.06, 0.075, 0.039);
      }
      for (let y of [-0.045, 0.24, 0.54])
        tube(
          c,
          y > 0.3 ? 0.055 : 0.039,
          ...[-1.52, -0.76, 0, 0.76, 1.52].map((x) => [x, f(x) + y, i * 0.46]),
        );
    }
  } else if (k.endsWith("Fence")) {
    for (let i of both) {
      let x = i * 0.754;
      if (k === "caneFence") cyl(wood, x, 0.545, 0, 0.075, 1.09);
      else {
        box(k === "railFence" ? dark : rock, x, 0.54, 0, 0.145, 1.08, 0.16);
        box(
          k === "railFence" ? wood : rock,
          x,
          1.09,
          0,
          0.195,
          0.093,
          0.21,
          0.03,
        );
      }
    }
    for (let y of [0.22, 0.86])
      box(k === "stoneFence" ? rock : dark, 0, y, 0.045, 1.5, 0.098, 0.091);
    for (let i = -5; i <= 5; i++) {
      if (k === "caneFence") {
        cyl(wood, i * 0.126, 0.5, 0, 0.05, 0.99 + 0.074 * Math.cos(i * 4));
        for (let y of [0.28, 0.68]) cyl(accent, i * 0.126, y, 0, 0.054, 0.03);
        if (!(i % 2))
          for (let y of [0.22, 0.86])
            ring(ink, i * 0.126, y, 0.04, 0.074, 0.014, 0);
      } else
        box(
          k === "stoneFence" ? rock : wood,
          i * 0.127,
          0.485,
          0,
          0.087,
          k === "railFence" ? 0.94 : 0.69,
          0.077,
        );
    }
  } else if (k === "teaSet") {
    box(dark, 0, 0.026, 0, 0.79, 0.052, 0.49, 0.021);
    ball(cloth, -0.115, 0.17, -0.03, 0.153, 0.127, 0.148);
    cyl(accent, -0.115, 0.279, -0.03, 0.106, 0.036, 0.064);
    ball(gold, -0.115, 0.312, -0.03, 0.03, 0.025, 0.03);
    ring(dark, -0.115, 0.28, -0.03, 0.136, 0.014, 0);
    tube(
      cloth,
      0.034,
      [-0.21, 0.13, -0.03],
      [-0.293, 0.18, -0.03],
      [-0.343, 0.256, -0.03],
    );
    for (let i of both) {
      pot(ivory, 0.195, 0.055, i * 0.106, 1, [
        [0, 0],
        [0.055, 0],
        [0.084, 0.097],
        [0.073, 0.1],
        [0.06, 0.06],
        [0, 0.06],
      ]);
      cyl("#985d2b", 0.195, 0.132, i * 0.106, 0.073, 0.006);
    }
  } else if (k === "books") {
    for (let j = 0; j < 3; j++) {
      let c = [cloth, dark, wood][j];
      box(
        ivory,
        0,
        0.047 + j * 0.091,
        0,
        0.418,
        0.072,
        0.296,
        0.009,
        0,
        0,
        j * 0.22,
      );
      for (let i of both)
        box(
          c,
          0,
          0.047 + j * 0.091 + i * 0.038,
          0,
          0.44,
          0.014,
          0.32,
          0.005,
          0,
          0,
          j * 0.22,
        );
    }
    box(gold, 0.04, 0.279, 0, 0.068, 0.005, 0.18, 0, 0, 0, 0.44);
  } else if (k === "ceramic") {
    pot(cloth, 0, 0, 0, 1, [
      [0, 0],
      [0.125, 0],
      [0.21, 0.114],
      [0.232, 0.24],
      [0.201, 0.35],
      [0.106, 0.446],
      [0.085, 0.533],
      [0.102, 0.565],
      [0.088, 0.573],
      [0.069, 0.532],
      [0.07, 0.44],
      [0, 0.394],
    ]);
    for (let [r, y] of [
      [0.102, 0.565],
      [0.219, 0.288],
      [0.225, 0.264],
      [0.144, 0.032],
    ])
      ring(gold, 0, y, 0, r, 0.009);
    for (let j = 0; j < 10; j++)
      ball(
        accent,
        0.23 * Math.sin((j * pi) / 5),
        0.2,
        0.23 * Math.cos((j * pi) / 5),
        0.022,
        0.042,
        0.022,
      );
  } else if (k === "basinBowl") {
    pot(rock, 0, 0, 0, 1, [
      [0, 0],
      [0.285, 0],
      [0.31, 0.1],
      [0.515, 0.292],
      [0.532, 0.384],
      [0.51, 0.425],
      [0.451, 0.418],
      [0.396, 0.25],
      [0, 0.17],
    ]);
    cyl("#78cbd0", 0, 0.365, 0, 0.441, 0.015, 0.441, 40);
    layer = "ripple";
    ring("#d8fff9", 0, 0.375, 0, 0.15, 0.005);
  } else if (k === "incense") {
    pot(wood, 0, 0, 0, 1, [
      [0, 0],
      [0.091, 0],
      [0.16, 0.09],
      [0.165, 0.129],
      [0.143, 0.129],
      [0, 0.059],
    ]);
    cyl(accent, 0, 0.11, 0, 0.145, 0.013);
    ring(gold, 0, 0.129, 0, 0.16, 0.007);
    for (let i of both) {
      cyl(dark, i * 0.04, 0.32, 0, 0.009, 0.45, 0.009, 8, i * 0.104);
      ball("#f08649", i * 0.017, 0.545, 0, 0.011, 0.014, 0.011);
    }
  } else if (k === "toro") {
    for (let i of both)
      for (let j of both)
        box(
          rock,
          i * 0.209,
          0.177,
          j * 0.209,
          0.142,
          0.4,
          0.142,
          0.04,
          i * 0.34,
        );
    cyl(rock, 0, 0.377, 0, 0.463, 0.119, 0.403, 8);
    for (let i of both)
      for (let j of both)
        box(rock, i * 0.17, 0.625, j * 0.17, 0.055, 0.4, 0.055);
    pot(rock, 0, 0.81, 0, 1, [
      [0, 0],
      [0.516, 0],
      [0.564, 0.064],
      [0.396, 0.106],
      [0.237, 0.19],
      [0.075, 0.285],
      [0, 0.3],
    ]);
    ball(rock, 0, 1.163, 0, 0.106, 0.12, 0.106);
    light = [0, 0.619, 0, 0.209, 0.198, 0.21];
  } else if (k === "chochin") {
    cyl(dark, 0, 0.65, 0, 0.055, 1.3);
    cyl(rock, 0, 0.07, 0, 0.17, 0.14, 0.113);
    box(wood, 0.23, 1.23, 0, 0.747, 0.062, 0.088);
    cyl(dark, 0.435, 1.126, 0, 0.012, 0.2);
    for (let i of both) cyl(dark, 0.435, 0.774 + i * 0.234, 0, 0.112, 0.071);
    for (let j = -4; j <= 4; j++)
      ring(
        wood,
        0.435,
        0.774 + j * 0.044,
        0,
        0.179 * Math.sqrt(1 - ((j * 0.044) / 0.26) ** 2),
        0.009,
      );
    light = [0.435, 0.774, 0, 0.178, 0.26, 0.178];
  } else {
    cyl(wood, 0, 0.032, 0, 0.247, 0.064, 0.262);
    for (let i of both) {
      let h = i > 0 ? 0.193 : 0.312;
      cyl(i > 0 ? accent : ivory, i * 0.105, 0.064 + h / 2, 0, 0.088, h);
      cyl(ink, i * 0.105, 0.072 + h, 0, 0.006, 0.03);
    }
    light = [-0.105, 0.455, 0, 0.033, 0.066, 0.033];
  }
  for (let [key, gs] of parts) {
    let [name, kind] = key.split("|"),
      geo = mergeGeometries(gs);
    let m = new T.Mesh(geo, surface(kind));
    m.name = name;
    m.castShadow = m.receiveShadow = true;
    if (name === "motion") {
      geo.translate(0, -hinge, 0);
      m.position.y = hinge;
    }
    out.add(m);
    for (let g of gs) g.dispose();
  }
  if (light) {
    let [x, y, z, a, b, c] = light;
    for (let i = 0; i < (k === "candles" ? 2 : 1); i++) {
      let m = new T.Mesh(
        new T.SphereGeometry(1, 16, 12).scale(a, b, c),
        new T.MeshStandardMaterial({ color: "#ffdc96", emissive: "#ff9b37" }),
      );
      m.position.set(i ? -x : x, y - i * 0.119, z);
      m.name = "bulb";
      out.add(m);
    }
  }
  return out;
}
function template(k, v = 0) {
  const key = k + (v % 4);
  if (!cache.has(key)) {
    let object = build(k, v % 4),
      s = new T.Box3()
        .setFromObject(object)
        .getSize(new T.Vector3())
        .multiplyScalar(0.5);
    cache.set(key, { object, half: s.toArray() });
  }
  return cache.get(key);
}
export const bounds = (k, v) => template(k, v).half;
let halo;
export function craft(k, v) {
  let g = template(k, v).object.clone();
  if (!halo) {
    let c = document.createElement("canvas");
    c.width = c.height = 64;
    let ctx = c.getContext("2d"),
      gr = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "white");
    gr.addColorStop(0.33, "#ffffff55");
    gr.addColorStop(1, "#ffffff00");
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, 64, 64);
    halo = new T.CanvasTexture(c);
  }
  for (let m of [...g.children])
    if (m.name === "bulb") {
      g.userData.bulb ??= m;
      let glow = new T.Sprite(
        new T.SpriteMaterial({
          map: halo,
          color: "#ffb150",
          blending: T.AdditiveBlending,
          depthWrite: false,
        }),
      );
      glow.name = "halo";
      glow.position.copy(m.position);
      glow.scale.setScalar(k === "candles" ? 0.47 : 1.55);
      glow.raycast = () => {};
      glow.visible = false;
      g.add(glow);
    }
  if (k === "incense")
    for (let i = 0; i < 6; i++) {
      let m = new T.Sprite(
        new T.SpriteMaterial({ map: halo, depthWrite: false, opacity: 0.2 }),
      );
      m.name = "smoke";
      m.raycast = () => {};
      m.position.y = 0.56;
      m.scale.setScalar(0.08);
      g.add(m);
    }
  return g;
}
export function disposeProp(g) {
  g.traverse((m) => {
    if (m.userData.privateMat) m.material.dispose();
    if (m.isSprite && ["halo", "smoke"].includes(m.name)) m.material.dispose();
  });
}
export function animateProp(o, t, wind, night, style, distance) {
  let a = t + o.id * 2.7,
    b = 0;
  for (let m of o.mesh.children)
    switch (m.name) {
      case "motion":
        m.rotation.x = Math.sin(a * 1.52) * wind * 0.112 * style.motion;
        break;
      case "detail":
        m.visible = distance < 31 * o.size;
        break;
      case "bulb":
        m.material.emissiveIntensity = (night ? 1.91 : 0.26) * style.glow;
        if (o.type === "candles")
          m.scale.y =
            1 + 0.1 * Math.sin(a * 11 + m.position.x * 12) * style.motion;
        break;
      case "halo":
        m.visible = night && style.glow > 0;
        m.material.opacity = 0.52 * style.glow * (1 + 0.042 * Math.sin(a * 9));
        break;
      case "ripple":
        m.scale.x = m.scale.z = 1 + 0.48 * Math.sin(a * 2) * style.motion;
        break;
      case "smoke": {
        let f = (a * 0.46 + b++ / 6) % 1;
        m.position.set(
          f * (wind * 0.27 + 0.058 * Math.sin(6 * f - a)),
          0.54 + f * 0.65,
          0,
        );
        m.scale.setScalar(0.09 + 0.26 * f);
        m.material.opacity = (1 - f) * 0.39 * style.smoke;
        break;
      }
    }
}
let pattern;
export function finishSurface(g, s = {}, seed = 0, rain = 0) {
  s ??= {};
  for (let m of g.children) {
    let k = m.material?.name;
    if (!["wood", "stone", "cloth", "glaze"].includes(k) || m.name === "bulb")
      continue;
    let base = surface(k);
    if (!m.userData.privateMat) {
      m.material = base.clone();
      m.userData.privateMat = true;
    }
    let a = m.material,
      age = (s.age || 0) / 100,
      wet = Math.max((s.wet || 0) / 100, rain * 0.74);
    a.map = base.map;
    if (k === "cloth" && s.cloth === 3) {
      if (!pattern) {
        let c = document.createElement("canvas");
        c.width = c.height = 256;
        let ctx = c.getContext("2d");
        ctx.fillStyle = "#ffedd5";
        ctx.fillRect(0, 0, 256, 256);
        ctx.strokeStyle = "#856847";
        ctx.lineWidth = 2;
        for (let y = 0; y <= 288; y += 16)
          for (let x = (y % 32 ? 32 : 0) - 64; x < 321; x += 64)
            for (let r = 6; r <= 32; r += 6) {
              ctx.beginPath();
              ctx.arc(x, y, r, Math.PI, 2 * Math.PI);
              ctx.stroke();
            }
        pattern = new T.CanvasTexture(c);
        pattern.wrapS = pattern.wrapT = T.RepeatWrapping;
      }
      a.map = pattern;
    }
    a.color.set(s.tint || "#ffffff");
    if (k === "wood")
      a.color
        .multiply(new T.Color(["#fff9ef", "#b99280", "#fff2da"][s.wood || 0]))
        .multiplyScalar(s.wood === 2 ? 1.48 : 1);
    a.color.multiplyScalar(
      (1 + 0.045 * Math.sin(seed * 31)) * (1 - age * 0.32 - wet * 0.17),
    );
    a.roughness =
      (k === "stone"
        ? s.stone
          ? 0.54
          : 0.97
        : k === "cloth"
          ? [1, 0.89, 0.97, 0.94][s.cloth || 0]
          : k === "glaze"
            ? 0.44
            : 0.87) -
      0.31 * wet;
    a.bumpScale =
      (k === "stone" && s.stone ? 0.007 : base.bumpScale) * (1 + age);
  }
}
