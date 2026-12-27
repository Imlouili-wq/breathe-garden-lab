import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { inside } from "./terrain-math.js";
import { surface } from "./workshop.js";
const V = T.Vector3,
  pi = Math.PI,
  box = new RoundedBoxGeometry(1, 1, 1, 1, 0.09),
  ball = new T.SphereGeometry(0.5, 10, 7),
  post = new T.CylinderGeometry(0.5, 0.5, 1, 12),
  up = new V(0, 1, 0);
const names = ["Дорожка", "Мост", "Ограда", "Вход"],
  gates = [
    "Бамбуковая калитка",
    "Деревянная калитка",
    "Тории",
    "Арка из дерева",
    "Каменная арка",
  ],
  types = [
    ["Дощечки", "Спилы", "Плитняк", "Плитка", "Галька", "Песок"],
    ["Кедр", "Алый лак", "Камень", "Бамбук", "Старое дерево"],
    ["Бамбук", "Дерево", "Камень", "Канат", "Решётка", "Изгородь"],
    gates,
  ],
  palette = [
    ["#ab7753", "#c89968", "#968d7e", "#a6a39b", "#c4b598", "#e2c799"],
    ["#966445", "#ae3927", "#948e83", "#ac9953", "#725747"],
    ["#af9959", "#915b39", "#858277", "#bc9466", "#845538", "#588146"],
    ["#a49048", "#764327", "#bf3927", "#804c31", "#8c877f"],
  ];
const slab = new T.SphereGeometry(0.5, 16, 8);
for (let j = 0, p = slab.attributes.position; j < p.count; j++) {
  let a = Math.atan2(p.getZ(j), p.getX(j)),
    f = 1 + 0.064 * Math.sin(5 * a) + 0.043 * Math.cos(3 * a + 0.4);
  p.setXYZ(j, p.getX(j) * f, Math.tanh(p.getY(j) * 4) * 0.5, p.getZ(j) * f);
}
slab.computeVertexNormals();
function fresh(k) {
  return {
    id: crypto.randomUUID(),
    k,
    seed: Math.random(),
    points: [],
    parts: {},
    m: 0,
    w: [0.66, 1, 0.08, 0.85][k],
    h: [0, 0.38, 0.72, 1][k],
    bend: 0,
    gap: 0.035,
    size: 0.27,
    step: 0.85,
    age: 0.18,
    jitter: 0.24,
    rail: 1,
    side: 0,
    smooth: true,
    join: true,
    offset: 0,
    depth: 0,
  };
}
export function curve(r, i, terrain) {
  let a = r.points.map(([x, z]) => new V(x, 0, z)),
    n = a.length,
    A = a[i],
    B = a[(i + 1) % n],
    bridge = r.k === 1;
  const vec = B.clone().sub(A),
    normal = new V(vec.z, 0, -vec.x).normalize();
  let c = bridge
    ? new T.QuadraticBezierCurve3(
        A,
        A.clone()
          .lerp(B, 0.5)
          .addScaledVector(normal, r.bend * 2),
        B,
      )
    : r.smooth && n > 2
      ? new T.CatmullRomCurve3([
          r.closed ? a[(i + n - 1) % n] : a[i - 1] || A,
          A,
          B,
          r.closed ? a[(i + 2) % n] : a[i + 2] || B,
        ])
      : new T.LineCurve3(A, B);
  let L = c.getLength(),
    height = (p) => terrain.height(p.x, p.z),
    y0 = height(A),
    y1 = height(B);
  return {
    L,
    at(t, d = 0) {
      let s = c instanceof T.CatmullRomCurve3 ? 0.3333333333 * (1 + t) : t,
        p = c.getPoint(s),
        u = c.getTangent(s);
      p.x += u.z * d;
      p.z -= u.x * d;
      p.y = bridge
        ? y0 + (y1 - y0) * t + 4 * r.h * t * (1 - t) + r.offset + 0.055
        : height(p);
      p.yaw = Math.atan2(u.x, u.z);
      return p;
    },
    length: c instanceof T.CatmullRomCurve3 ? vec.length() : L,
  };
}
export class Builder {
  constructor(scene, env) {
    this.gates = [];
    this.lights = [];
    this.env = env;
    this.root = new T.Group();
    scene.add(this.root);
    this.list = [];
    this.panel = document.createElement("section");
    this.panel.id = "routes";
    document.querySelector("footer").append(this.panel);
    this.panel.hidden = true;
  }
  load(list = []) {
    if (
      !Array.isArray(list) ||
      list.some(
        (r) =>
          !types[r.k]?.[r.m] ||
          !Array.isArray(r.points) ||
          r.points.length < 2 ||
          r.points.some(
            (a) =>
              !Array.isArray(a) ||
              a.length !== 2 ||
              a.some((v) => !Number.isFinite(v) || Math.abs(v) > 8),
          ) ||
          !(
            r.size >= 0.09 &&
            r.step >= 0.3 &&
            r.w >= 0.03 &&
            r.gap >= 0 &&
            Math.abs(r.bend) <= 2 &&
            r.offset >= 0 &&
            r.offset <= 1 &&
            r.h >= 0 &&
            r.h <= 2
          ),
      )
    )
      throw Error("Некорректная конструкция");
    this.list = structuredClone(list);
    this.close();
  }
  close() {
    this.move = this.translate = false;
    this.d = null;
    this.panel.hidden = true;
    delete this.panel.dataset.id;
    document.body.classList.remove("drawing");
    this.draw();
  }
  start(k, old) {
    this.d = structuredClone(old || { ...fresh(k), ...this.env.preset(k) });
    this.base = JSON.stringify(this.d);
    this.more = false;
    this.index = 0;
    this.part = 0;
    this.panel.hidden = false;
    document.body.classList.add("drawing");
    this.ui();
    this.draw();
  }
  click(e) {
    let r = this.d,
      h = this.env.hit(e, [this.env.terrain().mesh]);
    if (!h) return;
    let { x, z } = h.point;
    if (!r) {
      let a = this.env.hit(e, this.root.children);
      if (!a) return false;
      let meta = a.object.userData.keys?.[a.instanceId] || a.object.userData;
      if (meta.r) {
        this.start(meta.r.k, meta.r);
        this.part = meta.i;
        this.ui();
        return true;
      }
      return false;
    }
    if (r.locked) return;
    let points = r.points;
    if (r.join && r.k < 2) {
      let best = 0.24,
        X = x,
        Z = z;
      for (let v of this.list)
        if (v.id !== r.id && v.k < 2)
          for (let l = 0; l < v.points.length - 1 + Number(!!v.closed); l++) {
            if (v.parts[l]?.off) continue;
            let line = curve(v, l, this.env.terrain()),
              n = v.k === 1 ? 1 : Math.ceil(line.length / 0.045);
            for (let j = 0; j <= n; j++) {
              let q = line.at(j / n),
                d = Math.hypot(q.x - x, q.z - z);
              if (d < best) {
                best = d;
                X = q.x;
                Z = q.z;
              }
            }
          }
      x = X;
      z = Z;
    }
    let j = points.findIndex(([X, Z]) => Math.hypot(X - x, Z - z) < 0.14);
    if (this.translate) {
      let [u, v] = points[this.index];
      r.points = points.map(([a, b]) => [a + x - u, b + z - v]);
      this.translate = false;
    } else if (this.move) {
      points[this.index] = [x, z];
      this.move = false;
    } else if (j >= 0) {
      this.index = j;
      this.part = Math.min(j, Math.max(0, points.length - 2));
    } else if (points.length >= 2 && (r.k === 1 || r.k === 3 || r.pair)) {
      points[this.index] = [x, z];
      this.index = 1 - this.index;
    } else {
      points.push([x, z]);
      this.index = points.length - 1;
      this.part = Math.max(0, this.index - 1);
    }
    this.ui();
    this.draw();
  }
  ui() {
    let r = this.d,
      k = r.k,
      P = this.panel,
      scroll = [...P.children].map((o) => o.scrollLeft);
    P.replaceChildren();
    if (P.dataset.id === r.id)
      queueMicrotask(() =>
        [...P.children].forEach((o, j) => (o.scrollLeft = scroll[j] || 0)),
      );
    P.dataset.id = r.id;
    const node = (tag, parent, text = "") => {
      let b = document.createElement(tag);
      parent.append(b);
      b.textContent = text;
      return b;
    };
    let row = node("div", P);
    row.className = "strip";
    const refresh = () => {
        this.ui();
        this.draw();
      },
      button = (label, fn, on = false) => {
        let b = node("button", row, label);
        b.classList.toggle("active", on);
        b.onclick = fn;
        return b;
      };
    const pick = (title, labels, idx, fn) => {
      let s = node("select", row);
      s.setAttribute("aria-label", title);
      s.title = title;
      labels.forEach((v, i) => s.add(new Option(v, i)));
      s.selectedIndex = idx;
      s.onchange = () => {
        fn(+s.value);
        refresh();
      };
    };
    const range = (key, title, min, max, step = 0.01) => {
      let l = node("label", row, title),
        s = node("input", l);
      s.type = "range";
      s.min = min;
      s.max = max;
      s.step = step;
      s.value = r[key];
      s.oninput = () => {
        r[key] = +s.value;
        this.draw();
      };
    };
    const flag = (key, title) =>
      button(
        title,
        () => {
          r[key] = !r[key];
          refresh();
        },
        r[key],
      );
    let old = this.list.find((a) => a.id === r.id),
      p = r.points;
    button("‹ Каталог", () => this.env.leave());
    node("b", row, names[k]);
    button(
      "✓ Готово",
      () => {
        if (
          p.length < 2 ||
          p.some(
            (a, i) =>
              i && Math.hypot(a[0] - p[i - 1][0], a[1] - p[i - 1][1]) < 0.09,
          )
        )
          return this.env.note("Укажи две разные точки");
        if (this.invalid) return this.env.note("Изгиб выходит за край сада");
        this.env.commit(r, false);
        this.close();
      },
      true,
    );
    if (old) {
      flag("locked", r.locked ? "Разблокировать" : "Закрепить");
      if (r.locked) return;
      button("Копия", () => {
        r.id = crypto.randomUUID();
        r.points.forEach((a) => (a[0] += 0.32));
        this.translate = true;
        refresh();
      });
      button("Удалить целиком", () => {
        if (this.env.commit(r, true) !== false) this.close();
      });
    }
    if (!p.length) node("span", row, "Коснись начала на земле");
    else {
      pick(
        "Точка",
        p.map((_, j) => "Точка " + (j + 1)),
        this.index,
        (j) => (this.index = j),
      );
      button(
        this.translate ? "Куда перенести?" : "Сдвинуть всё",
        () => {
          this.move = false;
          this.translate = !this.translate;
          refresh();
        },
        this.translate,
      );
      button(
        this.move ? "Укажи место" : "Перенести точку",
        () => {
          this.translate = false;
          this.move = !this.move;
          refresh();
        },
        this.move,
      );
      if (k % 2 === 0 && p.length > 2) {
        button("Убрать точку", () => {
          p.splice(this.index, 1);
          for (let j = this.index; j < p.length; j++)
            r.parts[j] = r.parts[j + 1] || {};
          delete r.parts[p.length];
          this.index = this.part = 0;
          if (p.length < 3) r.closed = false;
          refresh();
        });
        flag("closed", "Замкнуть");
      }
    }
    row = node("div", P);
    row.className = "strip";
    pick("Материал", types[k], r.m, (v) => {
      r.m = v;
      delete r.color;
    });
    const quick = (t, values) =>
      button(t, () => {
        Object.assign(r, values);
        refresh();
      });
    if (k === 1) {
      quick("━ Прямой", { h: 0, bend: 0 });
      quick("⌒ Арка", { h: 0.45, bend: 0 });
      quick("∿ Изгиб", { bend: 0.55, h: 0.24 });
    } else
      for (let j = 0; j < 3; j++)
        quick(
          (k === 0
            ? ["Узкая", "Средняя", "Широкая"]
            : ["Низкая", "Средняя", "Высокая"])[j],
          k === 0 ? { w: [0.42, 0.75, 1.22][j] } : { h: [0.46, 0.86, 1.36][j] },
        );
    button(
      this.more ? "Свернуть" : "Ещё",
      () => {
        this.more = !this.more;
        refresh();
      },
      this.more,
    );
    if (k !== 3) {
      pick(
        "Оформление",
        ["Оформление", "Просто", "Лесное", "Вечернее"],
        0,
        (j) => {
          if (j)
            Object.assign(r, {
              moss: j === 2,
              grass: j === 2,
              rocks: j === 2,
              lamp: j === 3,
              vine: j === 2,
              flowers: j === 2,
              carve: j === 3,
              border: j === 3,
            });
        },
      );
    }
    button("Сброс", () => {
      let x = fresh(k);
      this.d = { ...x, id: r.id, seed: r.seed, points: p, parts: r.parts };
      refresh();
    });
    if (!this.more) return;
    row = node("div", P);
    row.className = "strip";
    let color = node("input", row);
    color.type = "color";
    color.value = r.color || palette[k][r.m];
    color.oninput = () => {
      r.color = color.value;
      this.draw();
    };
    if (k !== 3)
      range(
        "w",
        k === 2 ? "Толщина" : "Ширина",
        k === 2 ? 0.04 : 0.28,
        k === 2 ? 0.19 : 1.9,
      );
    if (k !== 0)
      range("h", k === 1 ? "Арка" : "Высота", k === 1 ? 0 : 0.32, 1.8);
    if (k !== 3) range("age", "Патина", 0, 1);
    if (k === 0 || k === 1) {
      range("size", "Плитка / доска", 0.1, 0.58);
      flag("join", "Стыковать");
    }
    if (k === 0) range("jitter", "Неровность", 0, 1);
    if (k === 2 || k === 0) {
      range("gap", "Зазор", 0, 0.26);
      flag("smooth", "Плавно");
    }
    if (k === 2 || k === 1) range("step", "Шаг опор", 0.34, 2);
    row = node("div", P);
    row.className = "strip";
    if (k === 1 || k === 3) {
      if (p.length === 2) {
        let v = new V(p[1][0] - p[0][0], 0, p[1][1] - p[0][1]);
        r.length = v.length();
        range("length", "Длина", 0.32, 12);
        row.lastChild.lastChild.oninput = (e) => {
          v.normalize().multiplyScalar(+e.target.value);
          p[1] = [p[0][0] + v.x, p[0][1] + v.z];
          this.draw();
        };
      }
    }
    if (k === 1) {
      range("bend", "Изгиб", -2, 2);
      range("offset", "Подъём", 0, 0.65);
      pick(
        "Перила",
        ["Без перил", "Японские", "Дерево", "Камень", "Канат", "Бамбук"],
        r.rail,
        (v) => (r.rail = v),
      );
      pick(
        "Стороны",
        ["С двух сторон", "Слева", "Справа"],
        r.side,
        (v) => (r.side = v),
      );
      flag("manual", "Ручные опоры");
      if (r.manual) {
        range("depth", "Глубина", 0.1, 2);
        range("shift", "Сдвиг", -0.35, 0.35);
      }
    }
    if (k === 2 || k === 1) flag("stairs", "Ступени");
    if (k === 2) flag("pair", "Две точки");
    if (k === 0 || k === 2) {
      let n = p.length - 1 + Number(!!r.closed);
      if (n > 0) {
        pick(
          "Секция",
          Array.from({ length: n }, (_, j) => "Участок " + (j + 1)),
          this.part,
          (j) => (this.part = j),
        );
        let a = (r.parts[this.part] ??= {});
        pick(
          "Материал секции",
          ["Как у всей", ...types[k]],
          (a.m ?? -1) + 1,
          (j) => (a.m = j ? j - 1 : null),
        );
        if (k === 2)
          pick(
            "Вход",
            ["Без входа", ...gates],
            a.gate || 0,
            (j) => (a.gate = j),
          );
        button(
          a.off ? "Вернуть участок" : "Убрать участок",
          () => {
            a.off = !a.off;
            refresh();
          },
          a.off,
        );
        button("＋ Точка", () => {
          for (let j = n - 1; j >= this.part; j--)
            r.parts[j + 1] = structuredClone(r.parts[j] || {});
          delete r.parts[this.part + 1].gate;
          let q = curve(r, this.part, this.env.terrain()).at(0.5);
          p.splice(this.part + 1, 0, [q.x, q.z]);
          this.index = this.part + 1;
          refresh();
        });
      }
    }
    if (k === 3 && r.m < 2) flag("open", "Открыть");
    if (k !== 3) {
      flag("moss", "Мох");
      flag("lamp", "Фонари");
      if (k === 0) {
        flag("grass", "Трава");
        flag("rocks", "Камушки");
        flag("border", "Бордюр");
      } else flag("carve", "Резьба");
      if (k === 2) {
        flag("vine", "Лоза");
        flag("flowers", "Цветы");
      }
    }
  }
  draw() {
    if (this.d && this.base !== JSON.stringify(this.d))
      this.env.changed(this.d);
    this.invalid = false;
    this.gates = [];
    this.lights = [];
    for (let a of this.root.children) {
      a.dispose?.();
      a.material.dispose();
    }
    this.root.clear();
    const groups = new Map(),
      obj = new T.Object3D(),
      terrain = this.env.terrain(),
      taken = [];
    let r, i;
    function add(g, pos, w, h, l, c, rot = 0, kind = "wood") {
      let key = g.id + kind + (r.k === 1 && r.m === 1 ? "lacquer" : ""),
        arr = groups.get(key) || [];
      groups.set(key, arr);
      obj.position.copy(pos);
      obj.scale.set(w, h, l);
      obj.quaternion.identity();
      if (typeof rot === "number") obj.rotation.y = rot;
      else if (rot.isEuler) obj.rotation.copy(rot);
      else obj.quaternion.setFromUnitVectors(up, rot);
      obj.updateMatrix();
      arr.push({
        g,
        kind,
        m: obj.matrix.clone(),
        color: new T.Color(c).multiplyScalar(1 - (r.age || 0) * 0.24),
        r,
        i,
      });
    }
    function beam(a, b, w, c, kind, g = post) {
      let d = b.clone().sub(a);
      add(
        g,
        a.clone().lerp(b, 0.5),
        w,
        d.length() + 0.01,
        w,
        c,
        d.normalize(),
        kind,
      );
    }
    const plus = (a, y) => a.clone().addScaledVector(up, y);
    for (r of [
      ...this.list.filter((x) => x.id !== this.d?.id),
      ...(this.d ? [this.d] : []),
    ]) {
      let { k, w, h } = r;
      if (r === this.d)
        r.points.forEach(([x, z], j) =>
          add(
            ball,
            new V(x, terrain.height(x, z) + 0.16, z),
            0.16,
            0.16,
            0.16,
            j === this.index ? "#ffac48" : "#fffacf",
            0,
            "pin",
          ),
        );
      for (i = 0; i < r.points.length - 1 + Number(!!r.closed); i++) {
        let part = r.parts[i] || {};
        if (part.off) continue;
        let m = part.m ?? r.m,
          c = part.m != null ? palette[k][m] : r.color || palette[k][m],
          kind = (k === 0 ? m >= 2 : m === 2) ? "stone" : "wood";
        let { length: L, at } = curve(r, i, terrain);
        if (L < 0.01) continue;
        let rand = (j) => Math.sin(427 * r.seed + j * 97 + i * 71),
          n = Math.max(
            1,
            Math.round(
              L / (k === 0 ? r.size + r.gap : k === 1 ? r.size : r.step),
            ),
          ),
          s = L / n;
        if (k < 2) {
          let length = 0,
            q = at(0);
          for (let u = 1; u <= 24; u++) {
            let b = at(u / 24);
            length += Math.hypot(b.x - q.x, b.z - q.z);
            q = b;
          }
          n = Math.max(
            1,
            Math.round(length / (k === 0 ? r.size + r.gap : r.size)),
          );
          s = length / n;
          L = length;
        }
        if (r === this.d)
          for (let j = 0; j <= n; j++) {
            let p = at(j / n);
            if (!inside(p.x, p.z, 0.04)) this.invalid = true;
          }
        const lamp = (p) => {
          add(post, plus(p, 0.17), 0.042, 0.34, 0.042, "#50372a");
          add(ball, plus(p, 0.38), 0.135, 0.19, 0.135, "#ffdea2", 0, "light");
          add(box, plus(p, 0.48), 0.17, 0.04, 0.17, "#48382e", p.yaw);
          this.lights.push(plus(p, 0.38));
        };
        if (k < 2) {
          for (let j = 0; j < n; j++) {
            let t = (j + 0.5) / n,
              p = at(t),
              a = at(j / n),
              b = at((j + 1) / n),
              path = k === 0,
              rough = path ? r.jitter * rand(j) : 0;
            if (
              path &&
              taken.some(
                (q) => q.r !== r && q.p.distanceTo(p) < (q.s + s) * 0.39,
              )
            )
              continue;
            if (path) taken.push({ p, r, s });
            let stairs = path && Math.abs(a.y - b.y) > 0.07,
              y = stairs ? Math.max(a.y, b.y) : p.y;
            let thick = path ? (stairs ? 0.12 : 0.045) : 0.105;
            let len = path
              ? Math.max(0.05, Math.hypot(a.x - b.x, a.z - b.z) - r.gap)
              : s + 0.012;
            if (path && m >= 4) {
              add(box, plus(p, 0.009), w, 0.023, s + 0.06, c, p.yaw, "stone");
              if (m === 4)
                for (let l = 0; l < 14; l++)
                  add(
                    ball,
                    plus(
                      at(
                        t + (rand(l + j * 9) * 0.45) / n,
                        w * 0.46 * rand(l * 7 + j),
                      ),
                      0.025,
                    ),
                    0.081,
                    0.04,
                    0.067,
                    l % 2 ? c : "#938575",
                    0,
                    "stone",
                  );
            } else {
              let pos = plus(p, y - p.y + (path ? 0.014 : -thick / 2));
              let rot = new T.Euler(
                stairs
                  ? 0
                  : -Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z)),
                p.yaw + rough * 0.13,
                0,
                "YXZ",
              );
              if (!path) len = a.distanceTo(b) + 0.01;
              if (path && m === 2) {
                pos.y += 0.018;
                len *= 1.12;
              }
              add(
                path && (m === 1 || m === 2) ? (m === 1 ? post : slab) : box,
                pos,
                w * (1 + rough * 0.09),
                m === 2 && path ? thick * 2.35 : thick,
                len,
                c,
                rot,
                kind,
              );
            }
            for (let sign of [-1, 1]) {
              let edge = at(t, w * 0.5 * sign);
              if (r.border)
                add(
                  box,
                  plus(edge, 0.036),
                  0.07,
                  0.08,
                  s,
                  "#90806a",
                  edge.yaw,
                  "stone",
                );
              if (r.grass) {
                for (let f = 0; f < 3; f++) {
                  let q = at(
                    t + (rand(j + f) * 0.38) / n,
                    sign * (w * 0.49 + 0.047 * f),
                  );
                  add(
                    ball,
                    plus(q, 0.042),
                    0.044,
                    0.12 + rand(j - f) * 0.065,
                    0.04,
                    f === 1 ? "#91a552" : "#6d8d4a",
                    new T.Euler(rand(f) * 0.55, p.yaw, sign * (f - 1) * 0.52),
                    "grass",
                  );
                }
              }
              if (r.rocks)
                add(
                  ball,
                  plus(edge, 0.023),
                  0.11,
                  0.06,
                  0.14,
                  "#ac9981",
                  0,
                  "stone",
                );
              if (r.moss && path)
                add(
                  ball,
                  plus(at(j / n, w * 0.32 * sign), 0.025),
                  0.18,
                  0.042,
                  0.065,
                  "#678747",
                );
              if (
                r.lamp &&
                j % Math.max(1, Math.round(1.45 / s)) === 0 &&
                (k === 1 || sign === (i % 2 ? 1 : -1))
              )
                lamp(edge);
            }
          }
          if (k === 1) {
            let count = Math.max(1, Math.ceil(L / r.step));
            for (let side of [-1, 1]) {
              let d = side * (w / 2 - 0.055),
                rail = r.rail && !(side === -1 ? r.side === 2 : r.side === 1),
                rc = [
                  "",
                  "#a33222",
                  "#72472e",
                  "#89857b",
                  "#c79859",
                  "#b6a459",
                ][r.rail];
              for (let j = 0; j <= count; j++) {
                let t = j / count,
                  p = at(t, d),
                  height = r.manual
                    ? r.depth
                    : p.y - terrain.height(p.x, p.z) + 0.06;
                if (height > 0.05) {
                  let base = r.manual
                    ? at(Math.min(1, Math.max(0, t + (r.shift || 0) / L)), d)
                    : p;
                  add(
                    post,
                    plus(base, -height / 2),
                    0.12,
                    height,
                    0.12,
                    c,
                    0,
                    kind,
                  );
                  if (r.moss)
                    add(
                      ball,
                      plus(base, -height + 0.06),
                      0.2,
                      0.09,
                      0.19,
                      "#637d41",
                    );
                }
                if (rail) add(post, plus(p, 0.19), 0.064, 0.4, 0.064, rc);
                if (r.carve)
                  add(
                    ball,
                    plus(p, rail ? 0.41 : 0),
                    0.087,
                    0.08,
                    0.087,
                    "#daa264",
                  );
              }
              for (let j = 0; j < n; j++) {
                let a = at(j / n, d),
                  b = at((j + 1) / n, d);
                beam(plus(a, -0.09), plus(b, -0.09), 0.095, c, kind, box);
                if (rail)
                  for (let y of [0.17, 0.36])
                    beam(
                      plus(a, y),
                      plus(b, y),
                      r.rail === 4 ? 0.024 : 0.049,
                      rc,
                      r.rail === 3 ? "stone" : "wood",
                    );
              }
            }
            if (r.offset)
              for (let side of [0, 1]) {
                let steps = r.stairs ? Math.ceil(r.offset / 0.1) : 6;
                for (let j = 0; j < steps; j++) {
                  let p = at(side);
                  p.x +=
                    (Math.sin(p.yaw) * (side ? 1 : -1) * 0.52 * (j + 0.5)) /
                    steps;
                  p.z +=
                    (Math.cos(p.yaw) * (side ? 1 : -1) * 0.52 * (j + 0.5)) /
                    steps;
                  add(
                    box,
                    plus(p, (-r.offset * (j + 0.5)) / steps - 0.038),
                    w,
                    0.085,
                    0.54 / steps,
                    c,
                    p.yaw,
                    kind,
                  );
                }
              }
          }
        } else {
          let gate = k === 3 ? m + 1 : part.gate,
            slot = k === 3 ? 0 : Math.floor((n - 1) / 2);
          if (k === 3) n = 1;
          for (let j = 0; j <= n; j++) {
            let p = at(j / n),
              a = at(Math.min(1, (j + 1) / n)),
              b = at((j + 0.5) / n > 1 ? 1 : (j + 0.5) / n),
              th = k === 3 ? 0.09 : w;
            if (k !== 3 && m !== 5)
              add(
                m === 0 ? post : box,
                plus(p, h / 2),
                th,
                h + 0.09,
                th,
                c,
                p.yaw,
                kind,
              );
            if (r.lamp && j % 2 === 0) lamp(plus(p, h));
            if (r.carve)
              add(
                ball,
                plus(p, h + 0.055),
                th * 1.3,
                0.09,
                th * 1.3,
                "#d6a467",
              );
            if (j === n) continue;
            let l = p.distanceTo(a),
              base = r.stairs ? Math.max(p.y, a.y) : b.y;
            if (gate && j === slot) {
              let C = k === 3 ? c : palette[3][gate - 1];
              for (let q of [a, p])
                add(post, plus(q, h * 0.63), 0.115, h * 1.31, 0.115, C);
              if (gate >= 4) {
                let last;
                for (let f = 0; f <= 14; f++) {
                  let t = f / 14,
                    q = plus(
                      p.clone().lerp(a, t),
                      h *
                        (1.22 +
                          0.35 * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2))),
                    );
                  if (last)
                    beam(last, q, 0.124, C, gate === 5 ? "stone" : "wood", box);
                  last = q;
                }
              } else if (gate === 3) {
                for (let y of [1.12, 1.32])
                  add(
                    box,
                    plus(b, h * y),
                    0.14,
                    0.095,
                    l * (y > 1.2 ? 1.46 : 1.18),
                    C,
                    b.yaw,
                    gate === 5 ? "stone" : "wood",
                  );
                if (gate === 3)
                  add(
                    box,
                    plus(b, h * 1.4),
                    0.18,
                    0.065,
                    l * 1.58,
                    "#44392e",
                    b.yaw,
                  );
              } else {
                let group = new T.Group();
                group.position.copy(p);
                group.userData = { r, i, part: k === 3 ? r : part, yaw: b.yaw };
                group.rotation.y =
                  b.yaw + (group.userData.part.open ? 1.45 : 0);
                let mat = new T.MeshStandardMaterial({
                    color: C,
                    map: surface("wood").map,
                  }),
                  mesh = new T.InstancedMesh(gate === 1 ? post : box, mat, 9);
                mesh.userData = group.userData;
                for (let f = 0; f < 9; f++) {
                  obj.position.set(0, h * 0.53, (l * (f + 0.5)) / 9);
                  obj.rotation.set(0, 0, 0);
                  obj.scale.set(0.05, h * 0.9, l / 11);
                  obj.updateMatrix();
                  mesh.setMatrixAt(f, obj.matrix);
                }
                mesh.castShadow = true;
                group.add(mesh);
                group.material = mat;
                group.dispose = () => mesh.dispose();
                this.root.add(group);
                this.gates.push(group);
              }
              continue;
            }
            if (r.stairs) p.y = a.y = base;
            if (m === 5) {
              for (let f = 0; f < 7; f++) {
                let q = p.clone().lerp(a, f / 6);
                q.x += 0.04 * rand(f);
                add(
                  ball,
                  plus(q, h * 0.43),
                  0.34 + 0.1 * rand(f),
                  h * (1 + 0.1 * rand(f + 6)),
                  0.42 + l / 7,
                  ["#627f3b", "#769546", "#50713d"][f % 3],
                  b.yaw,
                  "grass",
                );
              }
            } else if (m === 2)
              add(
                m === 5 ? ball : box,
                plus(b, base - b.y + h / 2),
                m === 5 ? 0.38 : w * 1.7,
                h,
                Math.max(0.04, l + (m === 5 ? 0.22 : -r.gap)),
                c,
                b.yaw,
                kind,
              );
            else {
              for (let y of [0.28, 0.82])
                beam(
                  plus(p, h * y),
                  plus(a, h * y),
                  m === 3 ? 0.027 : w * 0.57,
                  c,
                  kind,
                  m === 1 ? box : post,
                );
              if (m !== 3)
                for (let f = 0; f < Math.floor(l / (w + r.gap)); f++) {
                  let q = p
                    .clone()
                    .lerp(a, (f + 0.5) / Math.floor(l / (w + r.gap)));
                  add(
                    m === 0 ? post : box,
                    plus(q, h / 2),
                    w * 0.68,
                    h * 0.97,
                    w,
                    c,
                    b.yaw,
                    kind,
                  );
                }
              if (m === 4)
                for (let sign of [-1, 1])
                  beam(
                    plus(p, h * (0.5 + 0.35 * sign)),
                    plus(a, h * (0.5 - 0.35 * sign)),
                    0.038,
                    c,
                  );
            }
            for (let f = 0; f < 8; f++) {
              let q = plus(
                p.clone().lerp(a, f / 8),
                h * (0.8 + 0.16 * rand(f)),
              );
              if (r.vine || r.moss)
                add(ball, q, 0.15, r.moss ? 0.28 : 0.12, 0.17, "#62874c");
              if (r.flowers) {
                let bud = plus(q, 0.075);
                for (let t = 0; t < 5; t++) {
                  let a = t * pi * 0.4;
                  add(
                    ball,
                    bud
                      .clone()
                      .add(
                        new V(
                          Math.sin(a) * 0.036,
                          Math.cos(a) * 0.031,
                          0.02 * Math.cos(a),
                        ),
                      ),
                    0.054,
                    0.05,
                    0.05,
                    f % 2 ? "#f7b2ab" : "#ffe6ce",
                    0,
                    "petal",
                  );
                }
                add(ball, bud, 0.042, 0.042, 0.042, "#ffb54a", 0, "petal");
              }
            }
          }
        }
      }
    }
    for (let arr of groups.values()) {
      let { g, kind } = arr[0],
        mat =
          kind === "pin"
            ? new T.MeshBasicMaterial({ depthTest: false })
            : new T.MeshStandardMaterial({
                map: surface(kind).map,
                bumpMap: surface(kind).map,
                bumpScale: 0.018,
                roughness: arr[0].r.k === 1 && arr[0].r.m === 1 ? 0.49 : 0.89,
              });
      let mesh = new T.InstancedMesh(g, mat, arr.length);
      mesh.userData.keys = arr;
      mesh.userData.kind = kind;
      mesh.castShadow = kind !== "pin";
      mesh.receiveShadow = true;
      if (kind === "pin") mesh.renderOrder = 99;
      arr.forEach((a, j) => {
        mesh.setMatrixAt(j, a.m);
        mesh.setColorAt(j, a.color);
      });
      this.root.add(mesh);
    }
  }
  toggle(e) {
    let h = this.env.hit(e, this.root.children);
    if (!h?.object.userData.part) return false;
    let a = h.object.userData.part;
    a.open = !a.open;
    return true;
  }
  tick(dt, night) {
    for (let g of this.gates) {
      let a = g.userData;
      g.rotation.y +=
        (a.yaw + (a.part.open ? 1.45 : 0) - g.rotation.y) * Math.min(1, dt * 7);
    }
    for (let m of this.root.children)
      if (m.userData.kind === "light")
        m.material.emissive.set(night ? "#ffad42" : "#442100");
  }
}
