import * as T from "three";
function spline(t, a, b, c, d) {
  return (
    b +
    0.5 *
      t *
      (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
  );
}
const V = T.Vector3,
  pi = Math.PI,
  { sin, cos, abs } = Math;
export const coats = [
  "Рыжий",
  "Белый",
  "Чёрный",
  "Трёхцветный",
  "Серый",
  "Сиамский",
  "Чёрно-белый",
  "Кремовый",
  "Коричневый полосатый",
];
export const eyes = ["Зелёные", "Голубые", "Янтарные", "Карие"];
const palettes = [
  ["#e5924c", "#ab5328"],
  ["#fff6eb", "#ebdac8"],
  ["#39353e", "#25202c"],
  ["#fff5dc", "#383038"],
  ["#93949e", "#646475"],
  ["#e6d3b8", "#513c3b"],
  ["#302e37", "#fff8ed"],
  ["#f0cfa2", "#daae87"],
  ["#976848", "#432f2b"],
];
export function dispose(g) {
  let set = new Set();
  g.traverse((m) => {
    if (m.skeleton) m.skeleton.dispose();
    if (m.geometry) set.add(m.geometry);
    if (m.material) {
      set.add(m.material);
      if (m.material.map) set.add(m.material.map);
    }
  });
  for (let a of set) a.dispose();
  g.removeFromParent();
}
export function feline(p) {
  const root = new T.Group(),
    fine = new T.Group(),
    tufts = [],
    legs = [],
    ears = [],
    lids = [],
    whiskers = [],
    sleepLines = [],
    kit = p.age === 0,
    f = p.fur,
    bulk = [0.84, 1, 1.19][p.body],
    coat = p.coat;
  root.scale.setScalar(kit ? 0.67 : 1);
  const group = (par, x = 0, y = 0, z = 0) => {
    let a = new T.Group();
    a.position.set(x, y, z);
    par.add(a);
    return a;
  };
  const body = group(root, 0, 0.314, 0),
    head = group(body, 0, 0.139, 0.256);
  head.scale.setScalar(kit ? 1.19 : 1);
  head.add(fine);
  const materials = new Map();
  function mesh(par, g, c, x = 0, y = 0, z = 0) {
    if (!materials.has(c))
      materials.set(
        c,
        new T.MeshStandardMaterial({
          color: c || 0xffffff,
          vertexColors: !c,
          roughness: 0.88,
          side: T.DoubleSide,
        }),
      );
    let a = new T.Mesh(g, materials.get(c));
    par.add(a);
    a.position.set(x, y, z);
    a.castShadow = true;
    a.receiveShadow = true;
    return a;
  }
  const oval = (par, c, x, y, z, w, h, d) =>
    mesh(par, new T.SphereGeometry(1, 18, 12).scale(w, h, d), c, x, y, z);
  const line = (par, c, r, ...pts) =>
    mesh(
      par,
      new T.TubeGeometry(
        new T.CatmullRomCurve3(pts.map((a) => new V(...a))),
        10,
        r,
        6,
        false,
      ),
      c,
    );
  const [base, dark] = palettes[coat].map((c) => new T.Color(c)),
    white = new T.Color("#fff3e1"),
    orange = new T.Color("#ce6b33");
  function color(x, y, z, part) {
    let col = base.clone(),
      mask = 0,
      bib = 0;
    if ([0, 4, 7, 8].includes(coat)) {
      let phase =
        part === "head"
          ? x * 80 + sin(25 * y) * 0.65
          : part === "tail"
            ? z * 70
            : z * 61 + 3 * sin(y * 14 + x * 7);
      mask =
        T.MathUtils.smoothstep(cos(phase), 0.18, 0.88) *
        (part === "head" ? T.MathUtils.smoothstep(y, 0.018, 0.1) : 0.84);
      bib =
        part === "head"
          ? T.MathUtils.smoothstep(-y, 0.025, 0.113)
          : part === "body"
            ? T.MathUtils.smoothstep(-y, 0.02, 0.13)
            : 0;
    } else if (coat === 3) {
      let a =
        sin(22 * x + 8 * z) + cos(23 * z - 12 * y) + 0.5 * sin(33 * y + 16 * x);
      if (a > 0.24 && y > -0.075)
        col.copy(x + sin(13 * z) * 0.13 > 0 ? orange : dark);
    } else if (coat === 5)
      mask =
        part === "head"
          ? 1 - T.MathUtils.smoothstep(Math.hypot(x, y + 0.045), 0.056, 0.168)
          : part === "body"
            ? 0.14
            : 1;
    else if (coat === 6)
      bib =
        part === "head"
          ? 1 - T.MathUtils.smoothstep(abs(x) + 0.65 * y, 0.008, 0.036)
          : part === "body"
            ? T.MathUtils.smoothstep(z - y, 0.15, 0.25)
            : 0;
    return col
      .lerp(dark, mask)
      .lerp(white, bib)
      .multiplyScalar(0.96 + 0.065 * sin(997 * x + 145 * y + 712 * z));
  }
  function velvet(obj, part) {
    const g = obj.geometry,
      pos = g.attributes.position,
      n = g.attributes.normal,
      cs = [],
      arr = [],
      tint = [];
    for (let i = 0; i < pos.count; i++) {
      let v = new V().fromBufferAttribute(pos, i),
        c = color(v.x, v.y, v.z, part);
      cs.push(...c.toArray());
      if (!f || part === "tail" || i % 3 || (part === "head" && v.z > 0.069))
        continue;
      let dir = new V().fromBufferAttribute(n, i),
        a = new V(dir.z, 0, -dir.x).normalize().multiplyScalar(0.005),
        end = v
          .clone()
          .addScaledVector(dir, (0.004 + 0.003 * f) * (1 + 0.46 * sin(i * 32)))
          .add(new V(0, -0.008 * f, -0.004));
      for (let u of [v.clone().sub(a), end, v.clone().add(a)]) {
        arr.push(...u.toArray());
        tint.push(...c.toArray());
      }
    }
    g.setAttribute("color", new T.Float32BufferAttribute(cs, 3));
    if (arr.length) {
      let geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.Float32BufferAttribute(arr, 3));
      geo.setAttribute("color", new T.Float32BufferAttribute(tint, 3));
      geo.computeVertexNormals();
      let hair = mesh(obj, geo, null);
      hair.material = new T.MeshBasicMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      });
      hair.castShadow = false;
      tufts.push(hair);
    }
  }
  function loft(par, points, c) {
    let path = new T.CatmullRomCurve3(
        points.map(([x, y, z]) => new V(x, y, z)),
      ),
      N = points.length * 5,
      G = new T.TubeGeometry(path, N, 1, 24, false),
      pos = G.attributes.position;
    for (let j = 0; j <= N; j++) {
      let t = j / N,
        a = path.getPointAt(t),
        k = t * (points.length - 1),
        i = Math.min(points.length - 2, Math.floor(k)),
        r = spline(
          k - i,
          points[Math.max(0, i - 1)][3],
          points[i][3],
          points[i + 1][3],
          points[Math.min(points.length - 1, i + 2)][3],
        );
      for (let b = 0; b <= 24; b++) {
        let l = j * 25 + b,
          v = new V()
            .fromBufferAttribute(pos, l)
            .sub(a)
            .multiplyScalar(r)
            .add(a);
        pos.setXYZ(l, v.x, v.y, v.z);
      }
    }
    G.computeVertexNormals();
    return mesh(par, G, c);
  }
  let torso = loft(
    body,
    [
      [0, 0, -0.33, 0],
      [0, 0.004, -0.276, 0.116],
      [0, 0, -0.16, 0.15],
      [0, 0, -0.03, 0.138],
      [0, 0.006, 0.11, 0.14],
      [0, 0.04, 0.206, 0.113],
      [0, 0.108, 0.258, 0.081],
      [0, 0.126, 0.28, 0],
    ],
    null,
  );
  torso.geometry.scale(bulk * (1 + f * 0.08), 1 + f * 0.055, 1);
  velvet(torso, "body");
  // Bend the spine around a sleeping pose, including its fine coat.
  for (let m of [torso, ...torso.children]) {
    let g = m.geometry,
      a = g.attributes.position,
      target = a.clone();
    for (let j = 0; j < a.count; j++) {
      let z = a.getZ(j),
        x = a.getX(j),
        angle = z * 3.9;
      target.setXYZ(
        j,
        0.25 - (0.25 - x) * cos(angle),
        a.getY(j),
        (0.25 - x) * sin(angle),
      );
    }
    g.morphAttributes.position = [target];
    m.updateMorphTargets();
  }
  let skull = mesh(head, new T.SphereGeometry(1, 64, 40), null);
  let pos = skull.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let { x, y, z } = new V().fromBufferAttribute(pos, i);
    pos.setXYZ(
      i,
      x * (0.155 + 0.006 * f + 0.018 * Math.exp(-((y + 0.34) ** 2) * 9)),
      y * 0.148,
      z * 0.141 + Math.max(0, z) * 0.019 * Math.exp(-((y + 0.35) ** 2) * 10),
    );
  }
  skull.geometry.computeVertexNormals();
  velvet(skull, "head");
  const tip = coat === 5 ? dark : base,
    muzzle = coat === 5 || coat === 2 ? tip.clone().lerp(white, 0.09) : white;
  for (let s of [-1, 1]) {
    let ear = group(head, s * 0.093, 0.079, -0.013);
    ears.push(ear);
    const earGeo = new T.BufferGeometry(),
      verts = [];
    for (let [x, y, z] of [
      [-0.078, 0, 0.048],
      [0.036, 0.15, 0.01],
      [0.059, -0.05, 0.049],
      [0, 0.027, -0.077],
    ])
      verts.push(x * s, y, z);
    earGeo.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
    earGeo.setIndex([0, 1, 2, 2, 1, 3, 3, 1, 0, 0, 2, 3]);
    earGeo.computeVertexNormals();
    mesh(ear, earGeo, tip);
    let inner = earGeo.clone();
    inner.setIndex([0, 1, 2]);
    inner.scale(0.66, 0.7, 0.76);
    mesh(ear, inner, "#d98d86", s * 0.007, 0.008, 0.018);
    let eye = group(head, s * 0.069, 0.007, 0.123);
    eye.rotation.y = s * 0.39;
    lids.push(eye);
    let closed = line(
      head,
      "#3d2926",
      0.0026,
      [s * 0.042, 0.008, 0.137],
      [s * 0.067, 0.002, 0.131],
      [s * 0.096, 0.009, 0.114],
    );
    sleepLines.push(closed);
    oval(eye, "#322632", 0, 0, 0, 0.033, 0.036, 0.016);
    oval(
      eye,
      ["#88ae65", "#68b3ce", "#e6a543", "#97603f"][s < 0 ? p.left : p.right],
      0,
      -0.002,
      0.005,
      0.03,
      0.032,
      0.016,
    );
    oval(eye, "#191521", 0, 0, 0.013, 0.017, 0.029, 0.012);
    oval(eye, "#ffffff", -0.009, 0.014, 0.025, 0.007, 0.007, 0.004);
    oval(eye, "#fff8df", 0.012, -0.011, 0.023, 0.003, 0.003, 0.002);
    oval(head, muzzle, s * 0.032, -0.054, 0.143, 0.044, 0.031, 0.026);
    line(
      head,
      "#5a3936",
      0.002,
      [0, -0.057, 0.171],
      [s * 0.017, -0.071, 0.169],
      [s * 0.035, -0.067, 0.168],
    );
    let w = group(fine, s * 0.05, -0.049, 0.163);
    whiskers.push(w);
    for (let j = -1; j < 2; j++)
      line(
        w,
        "#f7e6cc",
        0.00128,
        [0, j * 0.008, 0],
        [s * 0.072, j * 0.017, 0.012],
        [s * 0.163, j * 0.031 - 0.02, -0.016],
      );
  }
  const shadow = new T.Mesh(
    new T.PlaneGeometry(0.61, 1.04).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader:
        "varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:
        "varying vec2 v;void main(){gl_FragColor=vec4(.15,.085,.064,.30*pow(max(0.,1.-length(v-.5)*2.),1.8));}",
    }),
  );
  shadow.position.y = 0.011;
  shadow.raycast = () => {};
  root.add(shadow);
  let jaw = oval(head, muzzle, 0, -0.082, 0.13, 0.048, 0.024, 0.025);
  oval(head, "#c97875", 0, -0.036, 0.171, 0.022, 0.014, 0.01);
  let tongue = oval(head, "#ce727a", 0, -0.078, 0.158, 0.016, 0.018, 0.009);
  for (let s of [-1, 1])
    for (let front of [true, false]) {
      let pivot = group(root, s * 0.088 * bulk, 0, front ? 0.175 : -0.196);
      let legShape = new T.SplineCurve(
        [
          [0, 0.016],
          [0.034, 0.033],
          [0.04, 0.12],
          [front ? 0.05 : 0.07, 0.19],
          [front ? 0.054 : 0.076, 0.25],
          [0.047, 0.298],
          [0, 0.325],
        ].map(([x, y]) => new T.Vector2(x, y)),
      );
      let leg = mesh(
        pivot,
        new T.LatheGeometry(legShape.getPoints(26), 20),
        tip,
      );
      let haunch = oval(pivot, tip, 0, 0.098, -0.018, 0.072, 0.089, 0.092);
      let paw = oval(
        pivot,
        [6, 3, 0, 8].includes(coat) ? white : tip,
        0,
        0.031,
        0.023,
        0.046,
        0.032,
        0.062,
      );
      for (let x of [-0.024, 0, 0.024])
        oval(paw, "#e39995", x, -0.021, 0.028, 0.009, 0.006, 0.012);
      oval(paw, "#e39995", 0, -0.026, 0, 0.019, 0.005, 0.014);
      legs.push({ pivot, front, s, leg, paw, haunch });
    }
  const tailG = new T.CylinderGeometry(
      0.025 + f * 0.009,
      0.046 + f * 0.009,
      0.62,
      14,
      32,
    ).translate(0, 0.31, 0),
    bones = [],
    indices = [],
    weights = [];
  for (let j = 0; j < 9; j++) {
    let b = new T.Bone();
    if (j) {
      bones[j - 1].add(b);
      b.position.y = 0.0775;
    }
    bones.push(b);
  }
  let cols = [];
  for (let j = 0; j < tailG.attributes.position.count; j++) {
    let v = new V().fromBufferAttribute(tailG.attributes.position, j),
      a = Math.max(0, Math.min(7.999, v.y / 0.0775)),
      k = Math.floor(a);
    let taper = Math.sqrt(
      Math.max(0.001, 1 - Math.max(0, (a - 7.35) / 0.65) ** 2),
    );
    tailG.attributes.position.setXYZ(j, v.x * taper, v.y, v.z * taper);
    indices.push(k, k + 1, 0, 0);
    weights.push(1 - a + k, a - k, 0, 0);
    cols.push(...color(v.x, v.y, v.y, "tail").toArray());
  }
  for (let [name, C, a, n] of [
    ["skinIndex", T.Uint16BufferAttribute, indices, 4],
    ["skinWeight", T.Float32BufferAttribute, weights, 4],
    ["color", T.Float32BufferAttribute, cols, 3],
  ])
    tailG.setAttribute(name, new C(a, n));
  let tail = new T.SkinnedMesh(tailG, materials.get(null));
  tail.add(bones[0]);
  tail.bind(new T.Skeleton(bones));
  body.add(tail);
  tail.position.set(0, 0.012, -0.267);
  tail.frustumCulled = false;
  tail.castShadow = true;
  tail.boundingSphere = new T.Sphere(new V(), 0.78);
  let neck = group(body, 0, 0.093, 0.233);
  neck.rotation.x = 0.55;
  if (p.wear) {
    mesh(
      neck,
      new T.TorusGeometry(0.117 + f * 0.005, 0.016, 8, 36).rotateX(pi / 2),
      p.tint,
    );
    if (p.wear === 2)
      for (let i = 0; i < 18; i++)
        oval(
          neck,
          "#dab277",
          sin(i * 0.349) * 0.13,
          0,
          cos(i * 0.349) * 0.13,
          0.004,
          0.004,
          0.004,
        );
    if (p.wear === 3) {
      let g = new T.BufferGeometry();
      g.setAttribute(
        "position",
        new T.Float32BufferAttribute(
          [-0.109, 0, 0.089, 0.109, 0, 0.089, 0, -0.124, 0.146],
          3,
        ),
      );
      g.computeVertexNormals();
      mesh(neck, g, p.tint);
      for (let i = -1; i <= 1; i++)
        oval(neck, "#fff0cc", 0.036 * i, -0.039, 0.111, 0.008, 0.008, 0.008);
    }
    if (p.wear === 4)
      for (let s of [-1, 1])
        oval(
          neck,
          p.tint,
          s * 0.046,
          -0.024,
          0.13,
          0.054,
          0.037,
          0.023,
        ).rotation.z = s * 0.48;
    if (p.wear === 5 || p.wear === 6) {
      let m = oval(
        neck,
        "#e5af55",
        0,
        -0.04,
        0.13,
        0.035,
        0.035,
        p.wear === 5 ? 0.035 : 0.011,
      );
      if (p.wear === 6) {
        let a = document.createElement("canvas");
        a.width = 256;
        a.height = 128;
        let c = a.getContext("2d");
        c.fillStyle = "#edc47b";
        c.fillRect(0, 0, 256, 128);
        c.fillStyle = "#4a2822";
        c.font = "bold 60px sans-serif";
        c.textAlign = "center";
        c.fillText(p.name, 128, 86, 218);
        let label = mesh(
          neck,
          new T.PlaneGeometry(0.057, 0.029),
          "#fffefd",
          0,
          -0.04,
          0.142,
        );
        label.material.map = new T.CanvasTexture(a);
      } else oval(neck, "#553732", 0, -0.045, 0.164, 0.007, 0.007, 0.004);
    }
  }
  let curl = 0,
    sit = 0,
    lie = 0,
    roll = 0,
    gait = 0,
    phase = 0,
    focus = 0,
    blink = 0;
  const micro = [];
  root.traverse((m) => {
    if (m.isMesh && m.geometry.type === "SphereGeometry") {
      m.geometry.computeBoundingSphere();
      if (m.geometry.boundingSphere.radius < 0.022) micro.push(m);
    }
  });
  let attention = 0;
  return {
    root,
    listen: (x) => (attention = x),
    pose(t, dt, a, lod = 2, ground = () => 0) {
      let blend = (v, n) => T.MathUtils.lerp(v, +n, 1 - Math.exp(-dt * 9)),
        sleep = /клубочком|боку|Спит/.test(a),
        walk = /Идёт|Бежит/.test(a),
        love = /Ласка|ушком|подбородок|Трётся|лапками|спинку/.test(a),
        stretch = a === "Тянется";
      sit = blend(sit, /Сидит|Умывается|Зевает|рыб/.test(a));
      lie = blend(lie, sleep || /Лежит|спинку|Прячется|Греется/.test(a));
      roll = blend(
        roll,
        a === "На спинку" ? 2.9 : a.includes("боку") ? 1.4 : 0,
      );
      gait = blend(gait, walk);
      phase += dt * (a === "Бежит" ? 17 : 9);
      focus = blend(focus, a === "Точит коготки" ? 1 : stretch ? -0.6 : 0);
      curl = blend(curl, a.includes("клубочком"));
      for (let m of [torso, ...torso.children])
        m.morphTargetInfluences[0] = curl;
      neck.position.x = 0.04 * curl;
      neck.rotation.y = curl;
      head.position.x = 0.148 * curl;
      head.position.z = 0.256 - 0.087 * curl;
      torso.position.x = -0.078 * curl;
      tail.position.set(0.058 * curl, 0.012, -0.267 + 0.061 * curl);
      body.position.y =
        0.314 -
        0.116 * sit -
        0.161 * lie +
        0.004 * sin(t * 3) +
        0.011 * gait * sin(phase * 2) +
        0.087 * focus;
      body.rotation.set(-0.49 * sit - 0.65 * focus, 0, roll);
      head.position.y = 0.139 - 0.074 * lie;
      head.rotation.set(
        0.38 * sit +
          0.28 * focus +
          (/Ест|Пьёт|Нюхает|Умывается/.test(a)
            ? 0.73 + 0.16 * sin(t * 6)
            : love
              ? -0.32
              : 0.07 * sin(t * 1.35)),
        love
          ? 0.42 * sin(t * 3)
          : 1.91 * curl + 0.23 * sin(t * 0.91) + 0.65 * Math.max(0, attention),
        0.06 * sin(t * 1.73),
      );
      blink = blend(blink, sleep || love || t % 4.3 < 0.21);
      lids.forEach((m) => {
        m.visible = blink < 0.66;
        m.scale.y = Math.max(0.09, 1 - blink * 1.24);
      });
      sleepLines.forEach((m) => (m.visible = blink >= 0.66));
      fine.visible = lod > 0;
      micro.forEach((m) => (m.visible = lod > 0));
      tufts.forEach((m) => (m.visible = lod > 1));
      ears.forEach(
        (v, i) =>
          (v.rotation.z =
            0.12 * sin(t * 2 + i) * Math.max(0, sin(t * 3 + i)) * (lod > 0)),
      );
      whiskers.forEach((v, i) => (v.rotation.y = 0.052 * sin(t * 3 + i)));
      shadow.visible = a !== "Прыгает";
      let mouth =
        a === "Облизывается"
          ? 0.8 * Math.abs(sin(t * 6))
          : a === "Зевает"
            ? Math.max(0, sin(t * 2))
            : /Ест|Пьёт|Умывается/.test(a)
              ? Math.max(0, sin(t * 9))
              : 0;
      jaw.position.y = -0.082 - 0.042 * mouth;
      tongue.position.y =
        a === "Облизывается" ? -0.065 + 0.031 * mouth : -0.078;
      tongue.position.z = a === "Облизывается" ? 0.173 : 0.158;
      tongue.scale.y = mouth;
      tongue.visible = mouth > 0.05;
      bones.forEach((b, i) => {
        b.rotation.x =
          i === 0
            ? -0.9 - 0.65 * lie - 0.23 * sit + (love ? 0.73 : 0)
            : 0.155 * sin(i * 0.68 + t * 0.83) - 0.07;
        b.rotation.z =
          0.115 * sin(t * 1.56 - i * 0.37) * (1 - lie) + lie * 0.07;
        b.rotation.y = 0.27 * lie;
      });
      for (let { pivot, s, front, leg, paw, haunch } of legs) {
        haunch.visible = !front && sit > 0.1;
        haunch.scale.setScalar(sit);
        pivot.position.x = s * 0.079 * bulk * (1 + 0.18 * sit) + 0.03 * curl;

        let q = phase + (s > 0 ? pi : 0) + (front ? 0 : pi),
          lift = gait * Math.max(0, sin(q)) * 0.081;
        if (front && s === 1 && /Умывается|лапкой|Играет/.test(a))
          lift += 0.14 + 0.09 * sin(t * 5);
        if (front && a === "Мнёт лапками") lift += 0.036 * (1 + s * sin(t * 8));
        pivot.position.z =
          (front ? 0.157 : -0.196 + 0.083 * sit) +
          gait * 0.092 * cos(q) +
          (front ? 0.1 : -0.035) * lie +
          (front ? -0.14 : 0.11) * curl +
          (front && stretch ? 0.12 : 0);
        pivot.position.y =
          lift +
          0.07 * (a === "Прыгает" ? 1 : 0) +
          ground(pivot.position.x, pivot.position.z) +
          (front && focus > 0 ? focus * (0.32 + s * 0.057 * sin(t * 7)) : 0);
        leg.scale.y = Math.max(
          0.25,
          (body.position.y +
            (front ? 1 : -1) * (0.057 * sit + 0.1 * focus) -
            pivot.position.y) /
            0.302,
        );
        leg.scale.x = leg.scale.z = front ? 1 : 1 + 0.18 * sit;
        pivot.rotation.z = roll;
        pivot.position.y += abs(roll) * 0.075;
        if (roll > 0.01) {
          pivot.position.x += sin(roll) * 0.11;
          pivot.position.y += 0.077 * s * sin(roll);
        }
      }
    },
  };
}
