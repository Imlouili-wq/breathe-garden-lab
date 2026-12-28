import * as T from "three";
import { coats, eyes, feline, dispose } from "./feline.js";
import { portrait } from "./portrait.js";
import { craft, catalog, bounds } from "./workshop.js";
import { Trail, key } from "./trail.js";
const pets = catalog.filter(([k]) => k.startsWith("cat")),
  toys = pets.slice(-5),
  traits = ["Ласковый", "Любопытный", "Сонный", "Игривый", "Независимый"],
  names = [
    "Моти",
    "Юки",
    "Сора",
    "Тора",
    "Мико",
    "Мару",
    "Нори",
    "Персик",
    "Коко",
  ];
const defaults = {
  name: "Моти",
  body: 1,
  age: 1,
  fur: 1,
  coat: 4,
  mood: 0,
  left: 4,
  right: 4,
  trait: 0,
  wear: 0,
  tint: "#b34c43",
  bond: 0,
  emotions: true,
  volume: 0.45,
  frequency: 1,
  voice: true,
  steps: true,
  bell: true,
  detail: 0,
  likes: [],
  favorite: null,
  toy: 0,
  autoToy: true,
  spots: {},
  x: 0,
  z: 0,
};
const random = (a) => a[Math.floor(Math.random() * a.length)],
  node = (p, t, n = "", cls = "") => {
    let b = document.createElement(t);
    p.append(b);
    b.textContent = n;
    b.className = cls;
    return b;
  },
  button = (p, n, f, a = false) => {
    let b = node(p, "button", n, a ? "active" : "");
    b.onclick = f;
    return b;
  };
const near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export class Companion {
  constructor(e) {
    this.e = e;
    this.trail = new Trail(e);
    this.action = "Осматривается";
    this.timer = 2;
    this.route = [];
    this.age = 0;
    this.next = 0;
    this.sounds = 0;
    this.surprise = 0;
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.ctx?.suspend().catch(() => {});
      else this.ctx?.resume().catch(() => {});
    });
    this.paw = button(document.body, "", () => this.card());
    this.paw.id = "paw";
    this.paw.title = "Мой котик";
    this.paw.setAttribute("aria-label", "Мой котик");
    this.paw.innerHTML =
      '<svg width="26" height="26" viewBox="0 0 32 32" fill="currentColor"><ellipse cx="5" cy="13" rx="3" ry="4"/><ellipse cx="12" cy="7" rx="3" ry="4.5"/><ellipse cx="20" cy="7" rx="3" ry="4.5"/><ellipse cx="27" cy="13" rx="3" ry="4"/><path d="M7 21Q16 6 25 21Q31 32 16 28Q1 32 7 21"/></svg>';
    this.d = node(document.body, "dialog", "", "pet");
    this.d.onclick = (ev) => {
      if (ev.target === this.d) this.d.close();
    };
    this.heart = node(document.body, "span", "♥", "heart6");
    this.heart.hidden = true;
    this.stop = button(document.body, "Завершить игру", () => this.endGame());
    this.stop.id = "stop6";
    this.stop.hidden = true;
    for (let ev of ["pointerdown", "pointermove", "pointerup", "pointercancel"])
      e.canvas.addEventListener(
        ev,
        (a) => {
          if (!this.toy || !a.isPrimary) return;
          a.stopImmediatePropagation();
          if (ev === "pointerdown") {
            this.held = true;
            e.canvas.setPointerCapture(a.pointerId);
          }
          if (this.held || a.pointerType === "mouse") {
            let p = e.hit(a, [e.terrain.mesh])?.point;
            if (p && this.trail.cell(key(p.x, p.z))) {
              this.toy.position.copy(p);
              this.toy.position.y = this.trail.cell(key(p.x, p.z)).y;
              this.toy.position.y += this.toyIndex >= 3 ? 0.25 : 0.01;
              if (!this.route.length || performance.now() - this.aim > 250) {
                this.go(p, "Играет", true);
                this.aim = performance.now();
              }
            }
          }
          if (ev === "pointerup" || ev === "pointercancel") this.held = false;
        },
        true,
      );
    document.addEventListener("pointerdown", () => {
      if (this.p) {
        try {
          this.ctx ??= new AudioContext();
          if (this.ctx.state === "suspended") this.ctx.resume();
        } catch {}
      }
    });
  }
  snapshot() {
    return this.p
      ? structuredClone({
          ...this.p,
          seenAt: Date.now(),
          x: this.root.position.x,
          z: this.root.position.z,
        })
      : null;
  }
  restore(data) {
    this.endGame();
    this.shot = null;
    if (this.root) dispose(this.root);
    this.root = null;
    this.lastLOD = -1;
    this.p = null;
    this.route = [];
    this.rest = null;
    this.target = null;
    if (!data) return;
    let p = (this.p = { ...structuredClone(defaults), ...data });
    for (let [k, n] of Object.entries({
      body: 3,
      age: 2,
      fur: 3,
      coat: 9,
      left: 5,
      right: 5,
      wear: 7,
      trait: 5,
      toy: 5,
      detail: 4,
    }))
      if (!Number.isInteger(p[k]) || p[k] < 0 || p[k] >= n) p[k] = defaults[k];
    this.nextMood = performance.now() / 1000 + 30;
    this.speed = 0;
    this.backwards = false;
    this.turning = false;
    this.next = 0;
    this.look = 0;
    this.after = null;
    this.lastRain = false;
    if (!Number.isInteger(p.mood) || p.mood < 0 || p.mood > 4) p.mood = 0;
    if (p.seenAt && Date.now() - p.seenAt > 900000) {
      p.x = Math.random() * 6 - 3;
      p.z = Math.random() * 6 - 3;
    }
    this.rig = feline(p);
    this.root = this.rig.root;
    this.e.scene.add(this.root);
    this.trail.refresh();
    let a = this.trail.nearest({
      x: Number.isFinite(p.x) && Math.abs(p.x) < 6 ? p.x : 0,
      z: Number.isFinite(p.z) && Math.abs(p.z) < 6 ? p.z : 0,
    });
    if (a) this.root.position.set(a.x, a.y, a.z);
    else this.root.visible = false;
    this.set("Осматривается", 2);
    this.root.rotation.y = 0.28;
  }
  open(title) {
    let d = this.d;
    d.replaceChildren();
    let wrap = node(d, "section"),
      h = node(wrap, "header");
    node(h, "h3", title);
    button(h, "×", () => d.close());
    if (!d.open) d.showModal();
    return wrap;
  }
  edit() {
    let p = this.snapshot() || structuredClone(defaults),
      w = this.open(this.p ? "Образ котика" : "Кто поселится в саду?"),
      angle = 0.35;
    let pic = node(w, "div", "", "portrait"),
      paint = () => {
        pic.replaceChildren(portrait(p, angle));
      };
    paint();
    pic.onclick = () => {
      angle += 0.84;
      paint();
    };
    pic.title = "Повернуть";
    let shelf = node(w, "div", "", "choices");
    let name = node(w, "input");
    name.maxLength = 18;
    name.value = p.name;
    name.placeholder = "Имя котика";
    name.oninput = () => {
      p.name = name.value.trim() || "Моти";
    };
    let fields = node(w, "div", "", "petfields"),
      selectors = {};
    function field(k, t, arr) {
      let l = node(fields, "label", t),
        s = (selectors[k] = node(l, "select"));
      arr.forEach((v, i) => s.add(new Option(v, i)));
      s.selectedIndex = p[k];
      s.onchange = () => {
        p[k] = s.selectedIndex;
        paint();
      };
    }
    field("coat", "Окрас", coats);
    field("fur", "Шерсть", ["Короткая", "Средняя", "Пушистая"]);
    field("body", "Телосложение", ["Стройный", "Обычный", "Пухлый"]);
    field("age", "Возраст", ["Котёнок", "Взрослый"]);
    field("left", "Левый глаз", eyes);
    field("right", "Правый глаз", eyes);
    field("trait", "Характер", traits);
    field("wear", "Аксессуар", [
      "Без аксессуаров",
      "Тканевый ошейник",
      "Кожаный ошейник",
      "Платочек",
      "Бантик",
      "Бубенчик",
      "Медальон",
    ]);
    names.forEach((n, i) =>
      button(shelf, n, () => {
        Object.assign(p, {
          name: n,
          coat: i,
          body: i % 3,
          fur: (i + 1) % 3,
          age: i % 2,
          left: i % 4,
          right: i % 4,
          trait: i % 5,
        });
        name.value = n;
        for (let k in selectors) selectors[k].selectedIndex = p[k];
        paint();
      }),
    );
    let line = node(w, "div", "Ткань и кожа  ", "choices");
    for (let c of ["#c45848", "#438780", "#ca9443", "#92608b"]) {
      let b = button(line, "", () => {
        p.tint = c;
        picker.value = c;
        paint();
      });
      b.style.background = c;
      b.title = c;
    }
    let picker = node(line, "input");
    picker.type = "color";
    picker.value = p.tint;
    picker.oninput = () => {
      p.tint = picker.value;
      paint();
    };
    button(
      w,
      this.p ? "Сохранить" : "Познакомиться",
      () => {
        let first = !this.p;
        this.d.close();
        this.restore(p);
        this.e.queueSave();
        if (first) {
          this.focus();
          this.set("Сидит", 3);
          this.after = "Тянется";
          this.e.note(p.name + " в саду. Нажми на лапку, чтобы позвать");
          this.sound("мяу");
          this.love(0);
        }
      },
      true,
    );
  }
  card(short = false) {
    if (!this.p) return this.edit();
    let p = this.p,
      w = this.open(p.name),
      row = node(w, "div", "", "choices");
    if (!short) {
      let img = portrait(p);
      img.className = "avatar";
      row.append(img);
      let info = node(row, "div");
      node(info, "b", traits[p.trait]);
      node(
        info,
        "div",
        ["Спокойный", "Игривый", "Любопытный", "Сонный", "Ласковый"][p.mood],
      );
      this.status = node(info, "p", this.action);
      node(info, "div", "Дружба · " + p.bond + " / 100");
      let meter = node(info, "progress");
      meter.max = 100;
      meter.value = p.bond;
      node(w, "p", "Отдыхает в разных местах · " + toys[p.toy][1]);
    }
    let grid = node(w, "div", "", "petgrid");
    for (let [label, a] of [
      ["Позвать", "Зов"],
      ["Погладить", "Ласка"],
      ["За ушком", "За ушком"],
      ["Под подбородком", "Подбородок"],
      ["Угостить", "Ест"],
      ["Поиграть", "Игра"],
    ])
      button(grid, label, () => {
        if (a === "Игра") return this.play();
        this.d.close();
        this.interact(a);
      });
    if (short) {
      button(w, "Карточка питомца", () => this.card());
      return;
    }
    button(w, "Внешность и имя", () => this.edit());
    button(w, "Вещи котика", () => this.shop());
    button(w, "Показать в саду", () => {
      this.d.close();
      this.focus();
    });
    for (let o of this.e
      .items()
      .filter((o) =>
        /^catFood|catWater|catBed|catHouse|catBasket|catDeck|catHammock|catPost|catPad/.test(
          o.type,
        ),
      )) {
      button(w, this.label(o), () => {
        this.d.close();
        let q = o.mesh.position.clone();
        if (this.behavior(o) !== "Спит") q.z += 0.35;
        this.go(q, this.behavior(o), true, o);
      });
    }
    let box = node(w, "details");
    node(box, "summary", "Предпочтения, звук и графика");
    const select = (title, opts, k, val = p[k], fn = (i) => (p[k] = i)) => {
      let l = node(box, "label", title),
        s = node(l, "select");
      opts.forEach((a, i) => s.add(new Option(a, i)));
      s.selectedIndex = val;
      s.onchange = () => {
        fn(s.selectedIndex);
        this.e.queueSave();
      };
    };
    select(
      "Качество котика",
      ["Авто", "Низкое", "Среднее", "Высокое"],
      "detail",
    );
    select("Частота звуков", ["Тишина", "Изредка", "Часто"], "frequency");
    select(
      "Игрушка",
      ["Сам выберет", ...toys.map((a) => a[1])],
      "",
      p.autoToy ? 0 : p.toy + 1,
      (i) => {
        p.autoToy = !i;
        if (i) p.toy = i - 1;
      },
    );
    for (let [k, n] of [
      ["emotions", "Сердечки"],
      ["voice", "Голос"],

      ["volume", "Громкость"],
    ]) {
      let l = node(box, "label", n),
        a = node(l, "input");
      a.type = k === "volume" ? "range" : "checkbox";
      a.checked = p[k];
      a.max = 100;
      a.value = p.volume * 100;
      a.oninput = () => {
        p[k] = k === "volume" ? a.value / 100 : a.checked;
        this.e.queueSave();
      };
    }
  }
  focus() {
    let { camera, controls } = this.e;
    if (!this.home)
      this.home = {
        pos: camera.position.clone(),
        target: controls.target.clone(),
      };
    if (!this.back)
      this.back = button(document.body, "Весь сад", () => this.resetZoom());
    this.back.id = "back6";
    this.back.hidden = false;
    this.shot = {
      a: camera.position.clone(),
      b: controls.target.clone(),
      time: 0,
    };
  }
  resetZoom() {
    if (this.home) {
      let e = this.e;
      this.shot = null;
      e.camera.position.copy(this.home.pos);
      e.controls.target.copy(this.home.target);
      e.controls.update();
      this.home = null;
      this.back.hidden = true;
    }
  }
  shop() {
    let w = this.open("Вещи котика");
    node(w, "p", "Выбери предмет, затем укажи место в саду.");
    let grid = node(w, "div", "", "petgrid");
    for (let [id, name] of pets)
      button(grid, name, () => {
        this.d.close();
        this.e.place(id);
      });
  }
  play() {
    let w = this.open("Выбери игрушку");
    node(w, "p", "Веди игрушку пальцем или мышью по земле.");
    toys.forEach(([id, n], i) =>
      button(
        w,
        n,
        () => {
          this.d.close();
          this.endGame();
          this.toy = craft(id, 0);
          this.toyIndex = i;
          this.e.scene.add(this.toy);
          this.toy.position.copy(this.root.position);
          this.toy.position.z += 0.34;
          this.go(this.toy.position, "Играет", true);
          this.stop.hidden = false;
          this.e.controls.enabled = false;
          this.aim = 0;
          let p = this.p;
          p.likes[i] = (p.likes[i] || 0) + 1;
          if (p.autoToy)
            p.toy = p.likes.reduce(
              (best, n, j) => (n > (p.likes[best] || 0) ? j : best),
              i,
            );
          this.love();
        },
        i === this.p.toy,
      ),
    );
  }
  endGame() {
    if (this.toy) {
      this.toy.removeFromParent();
      this.toy = null;
      this.stop.hidden = true;
      if (this.e.available()) this.e.controls.enabled = true;
      this.held = false;
      this.route = [];
      this.timer = 0;
    }
  }
  love(n = 4) {
    this.p.bond = Math.min(100, this.p.bond + n);
    this.heart.hidden = !this.p.emotions;
    this.heartTime = 1.5;
    this.e.queueSave();
  }
  interact(a) {
    this.endGame();
    this.route = [];
    if (this.rest && this.rest.progress < 1)
      this.root.position.copy(this.rest.back ? this.rest.to : this.rest.from);
    if (a === "Зов" && this.rest)
      this.root.position.copy(this.rest.back ? this.rest.to : this.rest.from);
    this.rest = a === "Зов" || this.rest?.progress < 1 ? null : this.rest;
    this.target = null;
    this.love();
    if (a === "Зов") {
      this.sound("мяу");
      let q = this.e.controls.target.clone().lerp(this.e.camera.position, 0.08);
      this.go(q, "Встречает", true);
      return;
    }
    this.set(a, 2.4);
    this.after =
      a === "Ест"
        ? "Облизывается"
        : random(
            this.p.bond < 24
              ? ["Трётся", "Ласка"]
              : ["Трётся", "Мнёт лапками", "На спинку"],
          );
    this.sound("мур");
  }
  set(a, d) {
    this.action = a;
    this.timer = d;
    this.after = null;
    if (this.status) this.status.textContent = a;
  }
  sound(k) {
    const p = this.p,
      c = this.ctx;
    if (k !== "мур" && k !== "мяу") return;
    if (k === "мяу") {
      this.rig.meow();
      this.surprise = 0.82;
    }
    if (!c || !p.voice || !p.frequency || !p.volume || document.hidden) return;
    const now = c.currentTime;
    if (now < (this.until ?? 0)) return;
    const purr = k === "мур",
      d = purr ? 2.45 : 0.52 + Math.random() * 0.23;
    this.until = now + d;
    const len = Math.floor(c.sampleRate * d),
      buf = c.createBuffer(1, len, c.sampleRate),
      v = buf.getChannelData(0);
    let phase = 0,
      base = 355 + Math.random() * 106,
      noise = 0;
    for (let i = 0; i < len; i++) {
      const t = i / c.sampleRate,
        u = t / d,
        env = Math.min(1, u * 7, (1 - u) * 5) ** 2;
      noise = 0.79 * noise + 0.21 * (Math.random() * 2 - 1);
      const hz = purr
        ? 25 + 1.6 * Math.sin(6 * t)
        : base *
          (0.74 +
            0.61 * Math.sin(Math.PI * Math.pow(u, 0.74)) +
            0.02 * Math.sin(t * 44));
      phase += (hz * 2 * Math.PI) / c.sampleRate;
      v[i] =
        env *
        (purr
          ? (0.32 * Math.sin(4 * phase) +
              0.17 * Math.sin(6 * phase) +
              0.47 * noise) *
            (0.23 + 0.77 * Math.pow(0.5 + 0.5 * Math.cos(phase), 2)) *
            (0.7 + 0.3 * Math.cos(t * 6))
          : 0.24 *
            (Math.sin(phase) +
              (0.24 + 0.44 * u) * Math.sin(2 * phase) +
              0.18 * Math.sin(3 * phase) +
              0.08 * noise));
    }
    const source = c.createBufferSource(),
      gain = c.createGain();
    source.buffer = buf;
    gain.gain.value = p.volume * 0.39;
    source.connect(gain).connect(c.destination);
    source.start();
  }
  label(o) {
    return (
      catalog.find((a) => a[0] === o.type)?.[1] ||
      (/rock/.test(o.type) ? "Камень" : "Зелень")
    );
  }
  placeName() {
    let o = this.e
      .items()
      .find((o) => o.id === (this.p.favorite ?? this.p.preferred));
    return o ? this.label(o) : "Ищу свой уголок";
  }
  behavior(o) {
    let k = o.type;
    if (
      /catBed|catPad|catHouse|catBasket|catDeck|catHammock|bench|granite|rock/.test(
        k,
      )
    )
      return "Спит";
    if (/catPost/.test(k)) return "Точит коготки";
    if (/catWater/.test(k)) return "Пьёт";
    if (/catFood/.test(k)) return "Ест";
    if (/^cat/.test(k))
      return (
        {
          catMouse: "Мышка",
          catYarn: "Клубочек",
          catWand: "Перья",
          catFly: "Ловит бабочку",
        }[k] || "Играет"
      );
    if (/teaTable|stool|lounge/.test(k)) return "Заглядывает";
    if (/maple|willow|sakura|bonsai/.test(k))
      return random(["Точит коготки", "Лежит"]);
    if (/fern|shrub|grass|bamboo/.test(k)) return "Прячется";
    if (/tulip|peony|poppy|cosmos|violet|lavender|wildflowers/.test(k))
      return "Нюхает цветы";
  }
  go(q, a, run = false, o = null) {
    this.rest = null;
    this.after = null;
    this.turning = false;
    this.goal = q.clone?.() || { ...q };
    this.target = o;
    this.arrival = a;
    this.run = run;
    this.route = this.trail.path(this.root.position, q);
    if (!this.route.length) {
      if (near(this.root.position, q) < 0.62) this.arrive();
      else this.set("Осматривается", 1);
      return;
    }
    const first = this.route[0],
      rx = first.x - this.root.position.x,
      rz = first.z - this.root.position.z;
    this.backwards =
      !run &&
      this.route.length === 1 &&
      rx * Math.sin(this.root.rotation.y) +
        rz * Math.cos(this.root.rotation.y) <
        -0.09;
    this.gait = this.backwards
      ? "Пятится"
      : run
        ? "Бежит"
        : a === "Нюхает цветы" || a === "Смотрит на рыбок"
          ? "Крадётся"
          : Math.random() < 0.25
            ? "Спешит"
            : "Идёт";
    this.pace =
      (0.93 + Math.random() * 0.13) *
      (this.p.trait === 2 ? 0.86 : this.p.trait === 3 ? 1.09 : 1) *
      (this.p.age ? 1 : 0.75);
    this.set(this.gait, 20);
  }
  arrive() {
    let o = this.target,
      p = this.p,
      a = this.arrival;
    if (o && this.e.items().includes(o)) {
      let q = o.mesh.position;
      this.root.rotation.y = Math.atan2(
        q.x - this.root.position.x,
        q.z - this.root.position.z,
      );
      if (near(q, this.root.position) < 1.02) {
        p.spots[o.id] = (p.spots[o.id] || 0) + 1;
        if (p.spots[o.id] >= (p.spots[p.preferred] || 0)) p.preferred = o.id;
        this.e.queueSave();
        if (
          a === "Спит" &&
          this.e.terrain.wet(q.x, q.z) < 0.003 &&
          Math.abs(q.y - this.root.position.y) < 0.45
        ) {
          let y =
            {
              catBed: 0.16,
              catPad: 0.16,
              catBasket: 0.16,
              catDeck: 0.78,
              catHammock: 0.37,
              catHouse: 0.21,
              bench: 0.46,
              granite: 0.47,
            }[o.type] ??
            (0.94 *
              new T.Box3().setFromObject(o.mesh).getSize(new T.Vector3()).y) /
              o.size;

          this.rest = {
            o,
            to: q.clone(),
            from: this.root.position.clone(),
            progress: 0,
          };
          this.rest.to.y += y * o.size;
        }
      } else a = "Сидит";
    }
    if (a === "Спит" && this.rest)
      a = random(["Спит", "Спит на боку", "Спит клубочком"]);
    this.set(a, a.startsWith("Спит") ? 11 : 3 + Math.random() * 4);
    if (a === "Смотрит на рыбок" && this.fish) {
      this.after = "Трогает лапкой";
      this.root.rotation.y = Math.atan2(
        this.fish.x - this.root.position.x,
        this.fish.z - this.root.position.z,
      );
    }
    if (a === "Ест") this.after = "Облизывается";
    if (/Ест|Спит/.test(a)) this.sound("мур");
  }
  decide(night) {
    const p = this.p,
      e = this.e,
      all = e.items().filter((o) => this.behavior(o)),
      rain = e.living.state.settings.rain;

    let o = rain
      ? all.find((o) => o.type === "catHouse") ||
        all.find((o) => /willow|maple|bonsai/.test(o.type))
      : null;

    if (!o && Math.random() < (p.mood === 2 ? 0.69 : 0.36)) o = random(all);
    if (!o && !night && !rain && Math.random() < 0.16)
      o = random(all.filter((o) => /willow|maple|bonsai|sakura/.test(o.type)));
    if (o) {
      let q = o.mesh.position.clone(),
        a = this.behavior(o);
      if ((rain || !night) && /willow|maple|bonsai|sakura/.test(o.type))
        a = "Лежит";
      if (a !== "Спит") q.z += 0.31;
      this.go(q, a, p.trait === 3, o);
      return;
    }
    let insect = random(e.living.live.filter((a) => a.kind === "dragon"));
    if (insect && Math.random() < 0.24) {
      this.go(insect.g.position, "Ловит бабочку", true);
      return;
    }
    let fish = random(e.living.live.filter((a) => a.kind === "fish"));
    if (fish && Math.random() < 0.34) {
      this.fish = fish;
      this.go({ x: fish.x, z: fish.z }, "Смотрит на рыбок");
      return;
    }
    if (Math.random() < (p.trait === 0 ? 0.27 : p.trait === 4 ? 0.02 : 0.08)) {
      this.go(e.controls.target, "Сидит");
      this.sound("мяу");
      return;
    }
    let actions = [
      "Лежит",
      "Сидит",
      "Зевает",
      "Тянется",
      "Умывается",
      "Спит на боку",
      "Спит клубочком",
      "Буханочка",
      "Спит вытянувшись",
      "Чешется",
      "Вылизывается",
      "Лежит на боку",
    ];
    if (p.bond >= 24) actions.push("Мнёт лапками", "На спинку");
    if (p.bond >= 60) actions.push("Трётся", "Ласка");
    if (
      Math.random() <
      (night
        ? 0.77
        : p.mood === 3
          ? 0.7
          : p.trait === 2
            ? 0.64
            : p.trait === 1
              ? 0.12
              : 0.29)
    ) {
      let a =
        night && Math.random() < 0.65
          ? random(["Спит клубочком", "Спит на боку", "Спит вытянувшись"])
          : random(actions);
      this.set(a, a.startsWith("Спит") ? 10 : 3.2);
      if (/Зевает|Тянется/.test(a)) this.sound(a);
      return;
    }
    let q = { x: Math.random() * 8 - 4, z: Math.random() * 8 - 4 };
    if (!night && !rain && Math.random() < 0.36) {
      const spot = this.trail.nearest(q);
      if (
        spot &&
        !spot.deck &&
        all.every((o) => near(spot, o.mesh.position) > 1)
      ) {
        this.go(spot, "Греется на солнце");
        return;
      }
    }
    this.go(
      q,
      "Осматривается",
      p.trait === 3 || p.mood === 1 || Math.random() < 0.22,
    );
  }
  tick(dt, t, night, quality, pressure) {
    let e = this.e;
    this.paw.hidden = !e.available() || !!this.toy;
    if (!this.p) return;
    if (this.toy && !e.available()) this.endGame();
    if (!e.available() && this.home) this.resetZoom();
    if (this.shot) {
      let a = this.shot,
        u = Math.min(1, (a.time += dt * 0.86)),
        v = u * u * (3 - 2 * u),
        pos = this.root.position.clone();
      e.controls.target.lerpVectors(
        a.b,
        pos.clone().add(new T.Vector3(0, 0.27, 0)),
        v,
      );
      e.camera.position.lerpVectors(
        a.a,
        pos.add(new T.Vector3(0.84, 1.02, 2.25)),
        v,
      );
      e.controls.update();
      if (u === 1 || !e.available()) this.shot = null;
    }
    if (this.toy && this.held && this.toyIndex <= 2)
      this.toy.rotation.x += dt * 4;
    if (this.toy && this.toyIndex === 4) {
      this.toy.rotation.z = Math.sin(t * 7) * 0.4;
      this.toy.rotation.y = t * 1.2;
    }

    let r = this.root,
      v = r.position,
      p = this.p;
    if (t > this.next) {
      this.next = t + 0.45;
      this.trail.refresh();
      if (
        this.rest &&
        (!e.items().includes(this.rest.o) ||
          (!this.rest.back &&
            near(this.rest.to, this.rest.o.mesh.position) > 0.18) ||
          e.terrain.wet(v.x, v.z) > 0.003)
      ) {
        this.rest = null;
        this.timer = 0;
      }
      if (!this.rest && !this.trail.cell(key(v.x, v.z))) {
        let a = this.trail.nearest(v);
        r.visible = !!a;
        if (!a) return;
        v.set(a.x, a.y, a.z);
        this.route = [];
        this.timer = 0;
      }
      if (this.route.some((a) => !this.trail.cell(a.i)))
        this.go(this.goal, this.arrival, this.run, this.target);
    }
    if (!r.visible) {
      if (t >= this.next - 0.44) {
        let a = this.trail.nearest(v);
        if (a) {
          v.set(a.x, a.y, a.z);
          r.visible = true;
        }
      }
      return;
    }

    if (this.surprise > 0) {
      this.surprise -= dt;
      this.rig.listen(Math.max(0, this.surprise));
    }
    if (t >= this.nextMood) {
      p.mood = random(
        night ? [3, 3, 3, 0, 4] : [0, 1, 2, 3, 4, [4, 2, 3, 1, 0][p.trait]],
      );
      this.nextMood = t + 35 + Math.random() * 65;
      if (p.frequency === 2 && Math.random() < 0.36) this.sound("мяу");
    }
    let rain = !!e.living.state.settings.rain;
    if (this.lastRain && !rain) this.shakePending = true;
    if (!this.lastRain && rain && !this.toy && !this.rest) {
      this.route = [];
      this.timer = 0;
    }
    if (this.lastRain !== rain) this.surprise = 0.8;
    this.lastRain = rain;
    this.timer -= dt;
    if (this.lastMotion !== this.action) {
      this.lastMotion = this.action;
      if (/Спит|Лежит|Буханочка/.test(this.action)) this.rise = 0.52;
    }
    if (this.route.length && this.rise > 0) {
      this.rise -= dt;
      this.rig.pose(t, dt, "Встаёт", 1);
      return;
    }
    if (this.route.length) {
      let a = this.route[0],
        b = this.trail.cell(a.i);
      if (!b) {
        this.next = 0;
        return;
      }
      let dx = b.x - v.x,
        dz = b.z - v.z,
        d = Math.hypot(dx, dz),
        speed =
          (this.run
            ? 1.47
            : this.gait === "Спешит"
              ? 0.89
              : this.gait === "Крадётся"
                ? 0.34
                : 0.58) * (this.pace || 1),
        delta = Math.atan2(
          Math.sin(
            Math.atan2(dx, dz) + (this.backwards ? Math.PI : 0) - r.rotation.y,
          ),
          Math.cos(
            Math.atan2(dx, dz) + (this.backwards ? Math.PI : 0) - r.rotation.y,
          ),
        ),
        u = Math.min(
          1,
          (dt * speed * Math.max(0.04, Math.cos(delta))) / Math.max(0.0001, d),
        );
      this.speed = speed * Math.max(0.22, Math.cos(delta));
      this.turning = Math.abs(delta) > 0.95;
      r.rotation.y += delta * Math.min(1, dt * 11);
      let nx = v.x + u * dx,
        nz = v.z + u * dz;
      if (
        !b.deck &&
        !this.trail.cell(key(v.x, v.z))?.deck &&
        e.terrain.wet(nx, nz) > 0.003
      ) {
        this.route = [];
        this.set("Сидит", 1.3);
        return;
      }
      v.x = nx;
      v.z = nz;
      let hop = (b.hop || this.route[1]?.hop) && !b.deck;
      v.y += u * (b.y + (hop ? 0.4 : 0) - v.y);
      if (u === 1) {
        this.route.shift();
        if (!this.route.length) this.arrive();
      }
    } else if (this.rest) {
      let a = this.rest;
      if (a.progress === 1 && this.after && this.timer <= 0 && !a.back) {
        this.set(this.after, 2);
      }
      a.progress = Math.min(1, a.progress + dt * 2);
      v.lerpVectors(a.from, a.to, a.progress);
      v.y += 0.23 * Math.sin(Math.PI * a.progress);
      if (this.timer <= 0 && !a.back) {
        a.back = true;
        a.progress = 0;
        [a.from, a.to] = [a.to, a.from];
        this.set("Спрыгивает", 0.55);
      }
      if (a.back && a.progress === 1) {
        this.rest = null;
        this.timer = 0;
      }
    } else {
      let c = this.trail.cell(key(v.x, v.z));
      if (c) v.y = c.deck ? c.y : e.terrain.height(v.x, v.z);
      if (this.timer <= 0) {
        if (this.shakePending && !this.toy) {
          this.shakePending = false;
          this.set("Встряхивается", 1.14);
        } else if (this.action.startsWith("Спит")) this.set("Тянется", 3.1);
        else if (this.after) {
          let a = this.after;
          this.set(a, 2.2);
          if (a === "Облизывается") this.sound("мур");
          if (a === "Трогает лапкой" && this.fish)
            e.living.wave(this.fish.x, this.fish.z);
        } else if (this.toy) this.set("Играет", 0.6);
        else this.decide(night);
      }
    }
    if (this.heartTime > 0) {
      this.heartTime -= dt;
      let q = v.clone();
      q.y += 0.85;
      q.project(e.camera);
      this.heart.style.left = ((q.x + 1) * innerWidth) / 2 + "px";
      this.heart.style.top =
        ((1 - q.y) * innerHeight) / 2 - 22 * (1.5 - this.heartTime) + "px";
      if (this.heartTime <= 0) this.heart.hidden = true;
    }
    let dist = v.distanceTo(e.camera.position),
      lod = p.detail
        ? p.detail - 1
        : Math.max(
            0,
            Math.min(2, quality + 1) -
              (pressure >= 3 ? 1 : 0) -
              (dist > 10 ? 1 : 0),
          );
    if (this.lastLOD !== lod) {
      r.traverse((m) => {
        if (m.isMesh) m.castShadow = lod > 0;
      });
      this.lastLOD = lod;
    }
    let c = Math.cos(r.rotation.y),
      s = Math.sin(r.rotation.y);
    if (this.lastNight !== night) {
      if (this.lastNight != null) this.surprise = 0.65;
      this.lastNight = night;
    }
    this.age += dt;
    if (lod || this.age > 0.055) {
      const focus =
        this.toy?.position ||
        (/рыбок|лапкой/.test(this.action) && this.fish) ||
        (/Встречает|Ласка|ушком|Подбородок/.test(this.action) &&
          e.camera.position) ||
        this.route[1] ||
        this.target?.mesh.position;
      const angle = focus
        ? Math.atan2(focus.x - v.x, focus.z - v.z) - r.rotation.y
        : 0;
      this.look +=
        ((focus ? Math.sin(angle) : Math.sin(t * 0.76) * 0.41) - this.look) *
        Math.min(1, this.age * 7);
      this.rig.pose(
        t,
        this.age,
        this.route.length && this.turning
          ? "Поворачивается"
          : this.rest?.progress < 1
            ? this.rest.back
              ? "Спрыгивает"
              : "Прыгает"
            : this.action === "Играет" && this.toy
              ? ["Клубочек", "Мышка", "Играет", "Перья", "Ловит бабочку"][
                  this.toyIndex
                ]
              : this.action,
        lod,
        (x, z) =>
          this.rest || this.trail.cell(key(v.x, v.z))?.deck
            ? 0
            : T.MathUtils.clamp(
                e.terrain.height(v.x + x * c + z * s, v.z + z * c - x * s) -
                  v.y,
                -0.064,
                0.064,
              ),
        { speed: this.speed, look: this.look },
      );
      this.age = 0;
    }
  }
  tap(e) {
    if (this.root?.visible && this.e.hit(e, [this.root])) {
      this.card(true);
      return true;
    }
  }
}
