import { MathUtils as M, Vector3, Quaternion } from "three";
const { cos, sin, PI, atan2, acos, hypot } = Math,
  tau = PI * 2,
  clamp = M.clamp;
export const moves = [
  "Идёт",
  "Спешит",
  "Бежит",
  "Крадётся",
  "Поворачивается",
  "Пятится",
  "Сидит",
  "Лежит",
  "Лежит на боку",
  "Спит клубочком",
  "Спит вытянувшись",
  "На спинку",
  "Буханочка",
  "Умывается",
  "Вылизывается",
  "Тянется",
  "Зевает",
  "Чешется",
  "Точит коготки",
  "Мнёт лапками",
  "Встряхивается",
  "Прыгает",
  "Спрыгивает",
  "Нюхает цветы",
  "Смотрит на рыбок",
  "Ловит бабочку",
  "Трогает лапкой",
  "Заглядывает",
  "Прячется",
  "Ласка",
  "Трётся",
  "Встречает",
  "На спинку",
  "Клубочек",
  "Мышка",
  "Перья",
  "Ест",
];
export function animate(B, face, p, model) {
  let phase = 0,
    ear = 0,
    voice = 0,
    last = "",
    time = 0,
    variant = 0,
    blinkAt = 2,
    blinkTime = 1;
  const orig = Object.fromEntries(
    Object.entries(B).map(([k, b]) => [k, b.position.clone()]),
  );
  const params = {},
    V = new Vector3(),
    Q = new Quaternion();
  const limbs = ["FL", "FR", "BL", "BR"].map((id, i) => {
    const f = i < 2,
      upper = B[id + (f ? "Upper" : "Blade")],
      lower = B[id + "Lower"],
      foot = B[id + "Foot"];
    const v = lower.position.clone();
    if (!f) v.add(B[id + "Upper"].position);
    const w = foot.position;
    return {
      id,
      f,
      upper,
      lower,
      foot,
      i,
      s: i % 2 ? -1 : 1,
      A: hypot(v.y, v.z),
      D: hypot(w.y, w.z),
      a: atan2(v.z, -v.y),
      b: atan2(w.z, -w.y),
    };
  });
  function pose(t, dt, action, lod = 2, terrain = () => 0, env = {}) {
    const a = action,
      scale = model.scale.x;
    if (last !== a) {
      variant = (variant + 1) % 3;
      last = a;
      time = 0;
    }
    time += dt;
    ear = Math.max(0, ear - dt);
    voice = Math.max(0, voice - dt);
    if (t > blinkAt) {
      blinkTime = 0;
      blinkAt = t + 2.4 + Math.random() * 4.6;
    }
    blinkTime += dt;
    const fade = (k, v, s = 10) =>
      (params[k] = M.lerp(params[k] || 0, +v, 1 - Math.exp(-dt * s)));
    const go = /Идёт|Спешит|Бежит|Крадётся|Пятится|Поворачивается/.test(a),
      speed =
        env.speed ?? (a === "Бежит" ? 1.47 : a === "Спешит" ? 0.91 : 0.58);
    const turn = fade("turn", a === "Поворачивается"),
      toyMouse = fade("mouse", a === "Мышка"),
      drop = fade("drop", a === "Спрыгивает"),
      long = fade("long", a === "Спит вытянувшись");
    const run = fade("run", a === "Бежит"),
      walk = fade("walk", go, 15),
      low = fade("low", /Крадётся|Прячется|Заглядывает/.test(a));
    const sit = fade(
      "sit",
      /Сидит|Умывается|Чешется|Смотрит на рыбок|Вылизывается/.test(a),
      4.8,
    );
    const curl = fade("curl", a === "Спит клубочком", 3.6),
      loaf = fade("loaf", a === "Буханочка", 5);
    const lie = fade(
      "lie",
      /Лежит|Спит|На спинку|Буханочка|Греется/.test(a),
      4.9,
    );
    const roll = fade(
      "roll",
      a === "На спинку" ? 2.43 : /на боку|вытянувшись/.test(a) ? 1.37 : 0,
      3.8,
    );
    const stretch = fade(
      "stretch",
      a === "Тянется" ? sin(PI * Math.min(1, time / 3)) : 0,
    );
    const sleep = fade("sleep", a.startsWith("Спит"), 4),
      jump = fade("jump", /Прыгает|Спрыгивает/.test(a), 19);
    const groom = fade("wash", a === "Умывается"),
      lick = fade("lick", a === "Вылизывается"),
      scratch = fade("scratch", a === "Чешется");
    const sniff = fade("sniff", /Нюхает|Заглядывает/.test(a)),
      eat = fade("eat", /Ест|Пьёт/.test(a)),
      water = fade("fish", a === "Трогает лапкой");
    const play = fade("play", /Играет|Мышка|Клубочек|Перья|Ловит/.test(a)),
      bat = fade("bat", /Перья|Ловит/.test(a));
    const love = fade("love", /Ласка|Подбородок|За ушком|Трётся/.test(a)),
      rub = fade("rub", a === "Трётся"),
      knead = fade("knead", a === "Мнёт лапками");
    const claw = fade("claw", a === "Точит коготки"),
      shake = fade("shake", a === "Встряхивается"),
      yawn = fade(
        "yawn",
        a === "Зевает" ? sin(PI * Math.min(1, time / 2.5)) ** 2 : 0,
      );
    const breath = sin(t * (sleep > 0.5 ? 1.95 : 2.87) + variant * 0.04),
      sway = sin(t * 1.65),
      wave = sin(17 * t);
    phase += ((dt * tau * speed) / (scale * (0.154 + 0.069 * run))) * walk;
    const pitch =
      -0.39 * sit +
      0.24 * stretch -
      0.12 * jump +
      0.21 * drop +
      0.1 * eat +
      0.095 * sniff;
    const sideRoll = clamp(roll, 0, 1);
    const H = B.Hip;
    H.position.copy(orig.Hip);
    H.position.y +=
      0.0018 * breath -
      0.079 * sit -
      0.073 * lie +
      0.006 * sideRoll -
      0.001 * Math.max(0, roll - 1.37) -
      0.018 * low -
      0.028 * eat -
      0.009 * sniff -
      0.006 * walk +
      0.005 * walk * sin(phase * 2) +
      0.007 * jump -
      0.004 * drop -
      0.012 * knead;
    H.position.z -= 0.026 * sit;
    H.rotation.set(
      pitch,
      0.032 * walk * sin(phase) + 0.16 * curl + 0.19 * turn,
      roll,
      "ZXY",
    );
    B.Back.rotation.set(0, 0.26 * curl, 0.035 * shake * wave);
    B.Spine.rotation.set(
      0.019 * run * cos(phase * 2),
      0.37 * curl + 0.15 * lick,
      0.09 * shake * wave,
    );
    B.Chest.rotation.set(
      -0.65 * pitch - 0.16 * claw,
      0.27 * curl + 0.009 * breath + 0.1 * rub * sway + 0.04 * turn,
      0.05 * walk * cos(phase),
    );
    B.Chest.scale.y = 1 + 0.009 * breath + 0.004 * love * wave;
    const nod =
      0.86 * eat +
      0.41 * sniff +
      0.34 * water +
      0.17 * lie +
      0.7 * Math.max(0, roll - 1.37) +
      0.22 * low +
      0.24 * sideRoll +
      0.17 * groom +
      0.14 * lick +
      0.13 * sleep;
    const look = clamp(env.look ?? sin(t * 0.72) * 0.32, -1, 1) * (1 - sleep);
    B.Neck.rotation.set(
      nod - 0.12 * love - 0.18 * yawn + 0.18 * curl,
      0.22 * look + 0.51 * curl + 0.49 * lick + 0.2 * groom,
      0.11 * scratch,
    );
    B.Head.rotation.set(
      0.045 * breath +
        0.31 * eat +
        0.17 * sniff +
        0.1 * wave * eat +
        0.16 * toyMouse -
        0.32 * yawn +
        0.25 * curl +
        0.09 * groom * sin(7 * t) +
        0.21 * lick -
        0.18 * fade("chin", a === "Подбородок"),
      0.32 * look +
        0.45 * lick +
        0.26 * curl +
        0.19 * rub * sway +
        0.31 * shake * wave,
      0.14 * groom +
        0.26 * love * sway +
        0.21 * fade("ear", a === "За ушком") +
        0.21 * scratch +
        0.25 * shake * wave,
    );
    B.Jaw.rotation.x =
      0.39 * yawn +
      0.08 * eat * (1 + sin(t * 11)) +
      0.11 * sin((voice * PI) / 0.6) +
      0.06 * fade("lap", a === "Облизывается") * (1 + sin(9 * t));
    B.Sniff.position.z = orig.Sniff.z + 0.00073 * sniff * sin(t * 16);
    const blink = clamp(
      Math.max(
        sleep,
        0.68 * love + 0.15 * love * sway,
        yawn,
        blinkTime < 0.205 ? sin((PI * blinkTime) / 0.205) : 0,
      ),
      0,
      1,
    );
    for (const m of face)
      m.morphTargetInfluences[0] =
        m.morphTargetDictionary.Blink !== undefined
          ? blink
          : fade(
              "fur",
              lod === 0
                ? 0
                : (0.12 +
                    0.09 * breath +
                    walk * (0.29 + 0.17 * sin(phase * 2 - 0.5)) +
                    shake * 0.27 * wave) *
                    (lod === 2 ? 1 : 0.57),
              12,
            );
    for (let side of ["L", "R"]) {
      const s = side === "L" ? 1 : -1,
        eye = B["Eye" + side];
      eye.scale.y = 1 - 0.96 * blink;
      eye.position.z = orig["Eye" + side].z - 0.004 * blink;
      eye.rotation.y = 0.108 * look;
      eye.rotation.x = 0.055 * sniff;
      B["Ear" + side].rotation.set(
        -0.14 * sleep + 0.05 * sin(2 * t + s),
        s *
          (0.22 * ear +
            0.09 * sin(t * 2 + s) +
            0.32 * Math.max(0, cos(t * 1.8 + s)) ** 28),
        s * (0.11 * love + 0.15 * shake * wave),
      );
      B["Whisk" + side].rotation.y =
        s * (0.084 * sniff + 0.024 * sin(t * 3 + s) + 0.045 * eat);
    }

    for (let j = 0; j < 8; j++) {
      const u = j / 7,
        up = fade("up" + j, /Встречает|Ласка|Трётся/.test(a));
      B["Tail" + j].rotation.set(
        (j === 0 ? 0.37 : 0.11) * (walk + love + up) +
          (j === 0
            ? 0.81
            : j === 1
              ? 0.13
              : j === 3
                ? -0.34
                : j === 5
                  ? -0.29
                  : 0) *
            (sit + lie * (1 - sideRoll)) -
          0.015 * sleep +
          0.055 * sin(t * 2 - u * 4) * u,
        (0.095 + 0.035 * (p.trait === 3) + 0.025 * (p.mood === 1)) *
          sin(t * 1.88 - u * 3) *
          (1 - 0.81 * sleep) +
          0.29 * curl +
          0.11 * lie +
          0.088 * u ** 4 * sin(t * 5),
        0,
      );
    }
    if (lod > 0) {
      B.Chest.rotation.z += 0.009 * breath;
      B.Neck.rotation.z += 0.015 * sway;
    }
    // Sagittal two-link IK, target in model space. Front elbows bend back, rear knees forward.
    B.Chest.updateWorldMatrix(true, false);
    const inv = model.matrixWorld.clone().invert();
    for (let { id, i, s, f, A, D, a: a0, b: b0, upper, lower, foot } of limbs) {
      let angle = phase + PI * (i % 2) + (f ? 0 : PI * (0.82 + 0.18 * run));
      let cycle = (angle / tau) % 1,
        stance = 0.58 - 0.16 * run;
      let swing = clamp((cycle - stance) / (1 - stance), 0, 1),
        lift = sin(PI * swing) * walk;
      let reach =
        (cycle < stance
          ? 0.5 - cycle / stance
          : M.smoothstep(swing, 0, 1) - 0.5) *
        walk *
        stance *
        (0.154 + 0.069 * run) *
        (a === "Пятится" ? -1 : 1);
      let z =
        (f ? 0.111 : -0.099) +
        reach +
        (f
          ? 0.071 * stretch +
            0.055 * lie -
            0.075 * loaf +
            0.022 * water +
            0.026 * claw +
            0.025 * play +
            0.014 * toyMouse
          : +0.082 * lie + 0.089 * sit);
      let y = (f ? 0.021 : 0.02) + lift * (0.033 + 0.019 * run) + jump * 0.039;
      if (f)
        y +=
          0.014 * knead * (1 + s * sin(10 * t)) +
          0.1 * claw +
          0.025 * s * claw * sin(t * 9) +
          0.033 * bat +
          (s === 1
            ? 0.129 * groom +
              0.01 * groom * sin(7 * t) +
              0.021 * water * (1 + sin(t * 5)) +
              0.035 * play * (1 + sin(t * 8))
            : 0);
      if (!f && s === 1) {
        z += 0.089 * scratch;
        y += scratch * (0.09 + 0.02 * wave);
      }
      if (f && s === 1) z += 0.068 * groom + 0.018 * play * cos(t * 8);
      if (lod > 0 && !jump)
        y += terrain((f ? 0.03 : 0.036) * s * scale, z * scale) / scale;
      upper.updateWorldMatrix(true, false);
      V.setFromMatrixPosition(upper.matrixWorld).applyMatrix4(inv);
      const dz = z - V.z,
        dy = V.y - y,
        d = clamp(hypot(dy, dz), Math.abs(A - D) + 0.0001, A + D - 0.00001);
      const alpha =
        atan2(dz, dy) +
        (f ? -1 : 1) *
          acos(clamp((A * A + d * d - D * D) / (2 * A * d), -1, 1));
      const beta =
        atan2(dz, dy) +
        (f ? 1 : -1) *
          acos(clamp((D * D + d * d - A * A) / (2 * D * d), -1, 1));
      let side = clamp(roll, 0, 1);
      const parent = f
        ? pitch + B.Chest.rotation.x + B.Spine.rotation.x
        : pitch;
      upper.rotation.x = M.lerp(
        a0 - alpha - parent,
        f ? 0.34 - 0.65 * long : -0.52 + 0.59 * long,
        side,
      );
      lower.rotation.x = M.lerp(
        b0 - beta - a0 + alpha,
        f ? -1 + 0.48 * long : 1 - 0.49 * long,
        side,
      );
      foot.rotation.x =
        M.lerp(beta - b0, f ? 0.55 : -0.3, side) + 0.25 * lift + 0.2 * jump;
      B[id + "Toe"].rotation.x =
        0.12 * knead * sin(10 * t + s) +
        0.09 * sleep * Math.max(0, sin(t * 3 + i)) ** 16;
    }
  }
  return {
    pose,
    listen(v) {
      ear = v;
    },
    meow() {
      voice = 0.6;
    },
  };
}
