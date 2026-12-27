import { worlds, sky, pedestal, soils, preview } from "./scenery.js";
const options = {
  shape: ["Природная", "Округлая", "Асимметричная", "Вытянутая"],
  base: ["По окружению", "Мох", "Камень", "Тёмное дерево", "Парящий остров"],
  soil: ["Орех", "Песчаник", "Лесная", "Глина"],
  day: ["По окружению", "Утренний свет", "Медовый полдень", "Пасмурно"],
  nightLight: ["Синие сумерки", "Звёздная ночь", "Тёплый вечер"],
};
const labels = {
  shape: "Форма края",
  base: "Основание",
  soil: "Земля",
  day: "Дневной свет",
  nightLight: "Ночной свет",
};
const effects = {
  fog: "Туман",
  beam: "Солнечные лучи",
  stars: "Звёзды",
  flies: "Светлячки",
  blur: "Размытие фона",
  glow: "Свечение",
  motion: "Движение декора",
  smoke: "Дым благовоний",
};
const levels = [
  [0.18, 0.16, 0.42, 0.3, 0.11, 0.68, 0.5, 0.5],
  [0.55, 0.61, 0.8, 0.82, 0.27, 0.88, 0.84, 0.83],
  [0.88, 0.96, 1, 1, 0.62, 1, 1, 1],
];
const preset = (i) =>
  Object.fromEntries(Object.keys(effects).map((k, j) => [k, levels[i][j]]));
export class Design {
  constructor(scene, sun, hemi, earth, renderer, update) {
    Object.assign(this, {
      scene,
      sun,
      hemi,
      earth,
      renderer,
      update,
      sky: sky(scene),
      tab: 0,
    });
    this.load();
    let button = document.createElement("button");
    button.id = "design";
    button.title = "Оформление сада";
    button.setAttribute("aria-label", button.title);
    button.innerHTML =
      '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M3 19V5Q3 3 5 3H19Q21 3 21 5V19Q21 21 19 21H5Q3 21 3 19ZM3 17L9 10L14 16L17 13L21 18"/><circle cx="15.5" cy="7.5" r="1.6"/></svg>';
    document.querySelector("#night").before(button);
    let panel = (this.panel = document.createElement("section"));
    panel.id = "appearance";
    panel.hidden = true;
    document.body.append(panel);
    button.onclick = () => {
      panel.hidden = !panel.hidden;
      if (!panel.hidden) this.render();
    };
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") panel.hidden = true;
    });
    document.addEventListener("pointerdown", (e) => {
      if (!panel.contains(e.target) && !button.contains(e.target))
        panel.hidden = true;
    });
  }
  load(input = {}) {
    let s = (this.settings = {
      env: 0,
      shape: 0,
      base: 0,
      soil: 0,
      day: 0,
      nightLight: 0,
      ...preset(1),
    });
    for (let k in s) {
      let v = input?.[k];
      if (
        k in effects
          ? Number.isFinite(v) && v >= 0 && v <= 1
          : Number.isInteger(v) &&
            v >= 0 &&
            v < (k === "env" ? 7 : options[k].length)
      )
        s[k] = v;
    }
    if (this.panel && !this.panel.hidden) this.render();
  }
  render() {
    let p = this.panel,
      s = this.settings;
    p.innerHTML =
      '<div><strong>Оформление сада</strong><button aria-label="Закрыть">×</button></div><div class="tabs"></div><article></article>';
    p.querySelector("button").onclick = () => (p.hidden = true);
    let root = p.querySelector("article");
    const btn = (el, label, on, fn) => {
      let b = document.createElement("button");
      b.textContent = label;
      b.setAttribute("aria-pressed", String(on));
      b.onclick = fn;
      el.append(b);
      return b;
    };
    ["Мир", "Остров", "Свет", "Эффекты"].forEach((l, i) =>
      btn(p.querySelector(".tabs"), l, this.tab === i, () => {
        this.tab = i;
        this.render();
      }),
    );
    const pick = (k, i) => {
      s[k] = i;
      this.update();
      this.render();
    };
    if (this.tab === 0) {
      root.className = "places";
      worlds.forEach(([l], i) => {
        let b = btn(root, l, s.env === i, () => pick("env", i));
        b.dataset.env = i;
        b.prepend(preview(i));
      });
    } else if (this.tab === 3) {
      let row = document.createElement("div");
      root.append(row);
      ["Лёгкие", "Баланс", "Яркие"].forEach((l, i) =>
        btn(
          row,
          l,
          Object.keys(effects).every((k) => s[k] === preset(i)[k]),
          () => {
            Object.assign(s, preset(i));
            this.update();
            this.render();
          },
        ),
      );
      for (let [k, l] of Object.entries(effects)) {
        let a = document.createElement("label");
        a.textContent = l;
        let r = document.createElement("input");
        r.type = "range";
        r.min = 0;
        r.max = 1;
        r.step = 0.01;
        r.value = s[k];
        r.dataset.fx = k;
        r.oninput = () => {
          s[k] = +r.value;
          row
            .querySelectorAll("button")
            .forEach((b) => b.setAttribute("aria-pressed", "false"));
          this.update();
        };
        a.append(r);
        root.append(a);
      }
    } else {
      for (let k of this.tab === 1
        ? ["base", "shape", "soil"]
        : ["day", "nightLight"]) {
        let a = document.createElement("small");
        a.textContent = labels[k];
        root.append(a);
        let row = document.createElement("div");
        root.append(row);
        options[k].forEach((l, i) => {
          let b = btn(row, l, s[k] === i, () => pick(k, i));
          b.dataset[k] = i;
          if (k === "soil") b.style.borderBottom = "4px solid " + soils[i];
        });
      }
    }
  }
  light(night) {
    let { scene, sun, hemi, earth, renderer, settings: s } = this,
      w = worlds[s.env];
    pedestal(earth, s, s.base ? s.base - 1 : w[6]);
    this.sky.update(s, night);
    let dark = night || (!s.day && s.env === 3);
    let [color, strength, fill, h, soft] = night
      ? [
          ["#a4caff", 1.23, "#9bafe8", 1.04, 3],
          ["#839eff", 0.98, "#9c98df", 0.83, 2],
          ["#ffcb94", 1.37, "#a898d0", 1.02, 4],
        ][s.nightLight]
      : [
          [
            w[5],
            [2.65, 3.2, 2.1, 1.3, 2.57, 2.69, 1.33][s.env],
            dark ? "#a4a8f3" : "#fff4e7",
            dark ? 1.19 : 1.9,
            [3, 2, 4, 3, 3, 2, 5][s.env],
          ],
          ["#ffefd2", 2.45, "#e0f6ff", 1.97, 3],
          ["#ffd49a", 3, "#ffefe1", 1.9, 2],
          ["#f0f3ff", 1.1, "#e4f0ff", 2.51, 5],
        ][s.day];
    sun.color.set(color);
    sun.intensity = strength;
    hemi.color.set(fill);
    hemi.intensity = h;
    sun.shadow.radius = soft;
    sun.position.set(
      -7,
      night ? 10 : s.day === 1 || (!s.day && s.env === 2) ? 6 : 12,
      6,
    );
    renderer.toneMappingExposure = dark ? 1.06 : 1.12;
    scene.background.set(dark ? "#27324e" : w[2]);
    scene.fog.color.copy(scene.background);
    scene.fog.near = 52 - 9 * s.fog;
    scene.fog.far = 95;
    renderer.shadowMap.needsUpdate = true;
  }
  tick(t, wind) {
    this.sky.tick(t, wind);
  }
}
