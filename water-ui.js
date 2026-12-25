import { ceiling, seed, populated, archive, reconcile } from "./basin.js";
export const collection = [
  ["classic", "Кои"],
  ["veil", "Вуалевая"],
  ["lotus", "Лотос"],
  ["lily", "Кувшинка"],
  ["leaf", "Лист"],
  ["waterFlower", "Цветок"],
  ["under", "Водоросли"],
  ["stone", "Камушек"],
  ["shell", "Ракушка"],
  ["moss", "Мох"],
  ["bubble", "Пузырьки"],
  ["dragon", "Стрекоза"],
  ["fall", "Широкий"],
  ["tiers", "Ярусный"],
];
class NatureAudio {
  constructor() {
    this.enabled = true;
    this.hasWater = false;
  }
  init() {
    if (!this.ctx) {
      let A = window.AudioContext || window.webkitAudioContext;
      if (!A) return;
      let c = (this.ctx = new A());
      let buf = c.createBuffer(1, c.sampleRate * 3, c.sampleRate),
        a = buf.getChannelData(0),
        last = 0;
      for (let i = 0; i < a.length; i++) {
        last = 0.86 * last + 0.14 * (Math.random() * 2 - 1);
        a[i] = last;
      }
      this.buffer = buf;
      let src = c.createBufferSource(),
        filter = c.createBiquadFilter(),
        gain = c.createGain();
      src.buffer = buf;
      src.loop = true;
      filter.type = "bandpass";
      filter.frequency.value = 720;
      filter.Q.value = 0.5;
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(c.destination);
      src.start();
      this.waterGain = gain;
    }
    if (this.ctx.state !== "running") this.ctx.resume().catch(() => {});
    this.update();
  }
  update() {
    if (this.ctx)
      this.waterGain.gain.setTargetAtTime(
        this.enabled && this.hasWater && !document.hidden ? 0.08 : 0,
        this.ctx.currentTime,
        0.25,
      );
  }
  sand() {
    this.init();
    if (
      !this.ctx ||
      !this.enabled ||
      this.ctx.currentTime - (this.last || -1) < 0.065
    )
      return;
    let c = this.ctx;
    this.last = c.currentTime;
    let s = c.createBufferSource(),
      f = c.createBiquadFilter(),
      g = c.createGain();
    s.buffer = this.buffer;
    f.type = "bandpass";
    f.frequency.value = 1200 + Math.random() * 450;
    f.Q.value = 0.45;
    g.gain.setValueAtTime(0, c.currentTime);
    g.gain.linearRampToValueAtTime(0.085, c.currentTime + 0.035);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.16);
    s.connect(f).connect(g).connect(c.destination);
    s.start(0, Math.random() * 2, 0.18);
  }
}
const el = (tag, text) => {
  let e = document.createElement(tag);
  if (text) e.textContent = text;
  return e;
};
export function installLivingPanel(
  panel,
  mode,
  system,
  checkpoint,
  commit,
  save,
  quality,
  thumbs = {},
) {
  let s = system.state.settings;
  let ui = (system.ui ??= {});
  if (ui.mode !== mode) {
    ui.mode = mode;
    ui.tool = mode === "sand" ? "finger" : mode === "pool" ? "fill" : "classic";
  }
  ui.radius ??= 0.95;
  ui.depth ??= 0.45;
  ui.fallHeight ??= 0.65;
  ui.fallWidth ??= 0.65;
  ui.fishType ??= "classic";
  ui.fishColor ??= 0;
  ui.decor ??= "lotus";
  if (!system.sound) {
    system.sound = new NatureAudio();
    document.addEventListener("visibilitychange", () => system.sound.update());
  }
  system.sound.enabled = s.sound;
  system.sound.hasWater = system.state.ponds.length > 0;
  system.sound.update();
  const bar = el("div");
  bar.className = "toolrow living-tools";
  const note = el("div");
  note.className = "living-note";
  note.setAttribute("role", "status");
  system.message = (t) => (note.textContent = t);
  const buttons =
    mode === "sand"
      ? [
          ["finger", "Палец", "〰"],
          ["rake", "Грабли", "≋"],
          ["contour", "Контур", "◎"],
          ["circle", "Круги", "◉"],
          ["wave", "Волны", "∿"],
          ["parallel", "Линии", "☰"],
          ["erase", "Ластик", "▧"],
          ["live", "Живая волна", "≈"],
          ["clear", "Очистить", "×"],
        ]
      : mode === "pool"
        ? [
            ["fill", "Заполнить водой", "♧"],
            ["select", "Уровень", "≋"],
            ["up", "Поднять", "↑"],
            ["down", "Опустить", "↓"],
            ["drain", "Осушить", "−"],
          ]
        : [
            ["feed", "Кормить", "∴"],
            ["touch", "Круги", "◎"],
            ["remove", "Убрать", "×"],
            ...collection,
          ];
  if (!buttons.some(([id]) => id === ui.tool)) ui.tool = buttons[0][0];
  for (let [id, label, icon] of buttons) {
    let b = el("button");
    b.dataset.livingTool = id;
    b.title = label;
    b.setAttribute("aria-label", label);
    if (thumbs["pond-" + id]) {
      let img = el("img");
      img.src = thumbs["pond-" + id];
      img.alt = "";
      b.append(img);
    } else b.append(el("strong", id === "fill" ? "◒" : icon || "·"));
    b.append(el("span", label));
    b.classList.toggle("active", ui.tool === id);
    b.onclick = () => {
      ui.tool = id;
      system.sound.init();
      for (let x of bar.children) x.classList.toggle("active", x === b);
      renderSettings();
    };
    bar.append(b);
  }
  panel.append(bar, note);
  let opts = el("div");
  opts.className = "living-options";
  panel.append(opts);
  function slider(title, min, max, step, v, cb, done) {
    let l = el("label", title),
      r = el("input"),
      out = el("span", Number(v).toFixed(2));
    r.type = "range";
    r.min = min;
    r.max = max;
    r.step = step;
    r.value = v;
    r.setAttribute("aria-label", title);
    r.oninput = () => {
      out.textContent = (+r.value).toFixed(2);
      cb(+r.value);
    };
    r.onchange = () => done?.();
    l.append(out, r);
    opts.append(l);
  }
  function toggle(title, on, cb) {
    let b = el("button", title);
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", String(on));
    b.onclick = () => {
      cb(!on);
      renderSettings();
    };
    opts.append(b);
  }
  function select(title, items, value, cb) {
    let l = el("label", title),
      r = el("select");
    r.setAttribute("aria-label", title);
    for (let [id, t] of items) {
      let o = el("option", t);
      o.value = id;
      r.append(o);
    }
    r.value = value;
    r.onchange = () => {
      cb(r.value);
      renderSettings();
    };
    l.append(r);
    opts.append(l);
  }
  function renderSettings() {
    opts.replaceChildren();
    let p = system.active();
    if (mode === "sand") {
      slider("Ширина", 0.09, 0.75, 0.01, s.width, (v) => (s.width = v), save);
      slider("Глубина", 0.1, 1, 0.05, s.depth, (v) => (s.depth = v), save);
      toggle("Постоянные волны", s.waves, (v) => {
        s.waves = v;
        save();
      });
      toggle("Ветер разглаживает", s.wind, (v) => {
        s.wind = v;
        save();
      });
      toggle("Звук", s.sound, (v) => {
        s.sound = v;
        system.sound.enabled = v;
        system.sound.init();
        save();
      });
      note.textContent =
        ui.tool === "clear"
          ? "Коснись песочного участка для очистки. Можно отменить."
          : ui.tool === "contour"
            ? "Коснись рядом с камнем."
            : "Проведи по песку. Для камеры — два пальца или кнопка камеры.";
      return;
    }

    if (mode === "pool") {
      note.textContent = {
        fill: "Коснись дна замкнутой низины",
        select: "Коснись воды, чтобы выбрать пруд",
        up: "Коснись пруда, чтобы поднять воду",
        down: "Коснись пруда, чтобы опустить воду",
        drain: "Коснись пруда для полного осушения",
      }[ui.tool];
      if (p) {
        const h = system.terrain.h,
          k = seed(p, h),
          min = h[k] + 0.002,
          max = ceiling(h, k);
        let baseline = null;
        const selectedId = p.id;
        function change(value, done) {
          if (!baseline) {
            checkpoint();
            baseline = system.snapshot().ponds;
          }
          system.selected = selectedId;
          system.state.ponds = structuredClone(baseline);
          system.active().level = Math.max(min, Math.min(max, value));
          reconcile(h, system.state, () => system.next++);
          system.selected = system.state.ponds.find((q) => q.cells[k])?.id;
          if (done) {
            commit();
            system.refreshPanel();
          } else {
            system.rebuild();
            save();
          }
        }
        system.adjust = (delta) => {
          if (delta > 0 && p.level >= max - 0.001) {
            system.message("Достигнут край берега");
            return;
          }
          change(p.level + delta, true);
        };
        if (p.fish.length && p.level - h[k] < 0.2)
          note.textContent =
            "Кои в безопасности. Подними воду до глубины 0,20 или углуби дно.";
        if (max > min)
          slider(
            "Уровень воды",
            min,
            max,
            (max - min) / 100,
            p.level,
            (v) => change(v, false),
            () => {
              commit();
              system.refreshPanel();
            },
          );
        let sliding = false;
        slider(
          "Прозрачность",
          0,
          1,
          0.01,
          p.clarity ?? 0.55,
          (v) => {
            if (!sliding) {
              checkpoint();
              sliding = true;
            }
            p.clarity = v;
            save();
          },
          () => {
            sliding = false;
            save();
          },
        );
        let drain = el("button", "Осушить водоём");
        drain.onclick = () => system.drain(p);
        opts.append(drain);
        select(
          "Цвет воды",
          [
            [0, "Голубая"],
            [1, "Глубокая синяя"],
            [2, "Нежно-розовая"],
            [3, "Бирюзовая"],
          ],
          p.color,
          (v) => {
            checkpoint();
            p.color = +v;
            save();
          },
        );
        select(
          "Берега",
          [
            ["natural", "Природные"],
            ["stone", "Каменистые"],
          ],
          p.bank,
          (v) => {
            checkpoint();
            p.bank = v;
            commit();
          },
        );
        slider("Течение", 0, 1, 0.05, p.flow, (v) => (p.flow = v), save);
      }
      if (system.state.reserve.length && p) {
        let restore = el("button", "Вернуть обитателей");
        restore.onclick = () => {
          checkpoint();
          for (let group of system.state.reserve)
            for (let type of ["fish", "falls", "decor"])
              p[type].push(...group[type]);
          system.state.reserve = [];
          commit();
          system.refreshPanel();
        };
        opts.append(restore);
      }
    } else {
      note.textContent = "Коснись воды · для кои нужна глубина от 0,20";
      if (["classic", "veil"].includes(ui.tool))
        select(
          "Окрас",
          [
            [0, "Бело-красный"],
            [1, "Трёхцветный"],
            [2, "Нежно-розовый"],
            [3, "Чёрно-золотистый"],
          ],
          ui.fishColor,
          (v) => (ui.fishColor = +v),
        );
      if (["fall", "tiers"].includes(ui.tool)) {
        slider(
          "Высота каскада",
          0.22,
          1.05,
          0.05,
          ui.fallHeight,
          (v) => (ui.fallHeight = v),
        );
        slider(
          "Ширина каскада",
          0.25,
          1.2,
          0.05,
          ui.fallWidth,
          (v) => (ui.fallWidth = v),
        );
      }
    }
    toggle("Звук", s.sound, (v) => {
      s.sound = v;
      system.sound.enabled = v;
      system.sound.init();
      save();
    });
    toggle("Капли дождя", !!s.rain, (v) => {
      s.rain = v;
      save();
    });
  }
  system.drain = (p) => {
    if (
      populated(p) &&
      !confirm(
        "Осушить пруд? Рыбки и водный декор сохранятся в запасе. Их можно вернуть после заполнения.",
      )
    )
      return;
    checkpoint();
    archive(system.state, p);
    system.state.ponds = system.state.ponds.filter((q) => q !== p);
    system.selected = null;
    commit();
    system.refreshPanel();
    system.message("Пруд осушен. Углубление сохранено.");
  };
  system.refreshPanel = () => {
    system.sound.hasWater = system.state.ponds.length > 0;
    system.sound.update();
    renderSettings();
  };
  renderSettings();
}
