import {loadCat} from "./feline.js"
import { Builder, curve } from "./builder.js";
import { finishSurface } from "./workshop.js";
import "./studio.css";
import "./living.css";
import { Companion } from "./companion.js";
import { surface } from "./workshop.js";
import {
  catalog,
  sections,
  prop,
  craft,
  bounds,
  colors,
  animateProp,
  disposeProp,
} from "./workshop.js";
import { Design } from "./design.js";
const hasColor = (k) => prop(k) || plantColor(k),
  paletteFor = (k) => (prop(k) ? colors : plantPalette(k));
import { centre, transform, validate } from "./creative.js";
import * as T from "three";
import { isSharedResource, cascade, koi } from "./water-art.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import R from "@dimforge/rapier3d-compat";
import { Terrain, COLORS, LABELS } from "./terrain.js";
import { EarthSide, MicroNature } from "./nature.js";
import {
  sculpt,
  N,
  SIZE,
  clamp,
  inside,
  fit,
  migrateGrid,
  initialHeight,
  points,
} from "./terrain-math.js";
import { makeDecor } from "./decor.js";
import {
  plantCatalog,
  isPlant,
  plantCollider,
  wind,
  windTime,
  paletteFor as plantPalette,
  hasColor as plantColor,
  defaultVariant,
} from "./art.js";
import { load, save } from "./storage.js";
import { archive, fill, recover } from "./basin.js";
import { collection } from "./water-ui.js";
import { LivingWater, waterObject } from "./water.js";
import { installLivingPanel } from "./water-ui.js";
import { sizeOf, seedOf, migrateItem, densitiesOf } from "./botanical-state.js";
const $ = (s) => document.querySelector(s),
  status = $("#status");
async function start() {
  await loadCat();
  await R.init();
  const scene = new T.Scene();
  scene.background = new T.Color("#dce6d5");
  scene.fog = new T.Fog("#dce6d5", 32, 65);
  const renderer = new T.WebGLRenderer({
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.outputColorSpace = T.SRGBColorSpace;
  $("#view").append(renderer.domElement);
  const camera = new T.PerspectiveCamera(42, 1, 0.1, 100);
  camera.position.set(13, 15, 17);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.1, 0);
  controls.enableDamping = true;
  controls.minDistance = 2.4;
  controls.maxDistance = 52;
  controls.maxPolarAngle = Math.PI * 0.46;
  controls.minPolarAngle = 0.16;
  controls.enablePan = true;
  controls.touches.ONE = T.TOUCH.ROTATE;
  controls.touches.TWO = T.TOUCH.DOLLY_PAN;
  const hemi = new T.HemisphereLight("#fff1d2", "#728b79", 2.05);
  scene.add(hemi);
  const sun = new T.DirectionalLight("#fff0d3", 3.1);
  sun.position.set(-7, 12, 6);
  sun.castShadow = true;
  sun.shadow.camera.left = -9;
  sun.shadow.camera.right = 9;
  sun.shadow.camera.top = 9;
  sun.shadow.camera.bottom = -9;
  sun.shadow.camera.near = 0.1;
  sun.shadow.camera.far = 35;
  sun.shadow.normalBias = 0.022;
  sun.shadow.bias = -0.00012;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 3;
  scene.add(sun);
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  let physicsDirty = true;
  let terrain = new Terrain(),
    collider,
    items = [],
    mode = "view",
    tool = "raise",
    radius = 0.75,
    strength = 0.025,
    soft = 0.7,
    quality = 1,
    night = false,
    started = false,
    stroke = false,
    undo = [],
    redo = [],
    pending = [],
    nextId = 1,
    saveTimer,
    dirty = false,
    camEdit = false,
    density = densitiesOf(),
    variant = 0,
    placeSize = 1,
    previewPoint = null,
    preview = null,
    previewKey = "",
    brushRing = null;
  scene.add(terrain.mesh);
  const prefs = {
    free: true,
    energy: true,
    work: 0,
    favorites: [],
    snap: true,
    repeat: false,
    auto: true,
    tips: {},
  };
  const lamps = Array.from({ length: 4 }, () => {
    let l = new T.PointLight("#ffc777", 0, 4, 2);
    scene.add(l);
    return l;
  });
  let budget = 4,
    slow = 0,
    paintRegion = null,
    lastPaint = null;
  const living = new LivingWater(scene, renderer, terrain);
  living.blocks = (p) =>
    items
      .filter(
        (o) =>
          o.mesh.position.y < p.level &&
          o.mesh.position.y + 2 * dimensions(o.type, o.variant, o.size).y >
            p.level - 0.3,
      )
      .map((o) => ({
        x: o.mesh.position.x,
        z: o.mesh.position.z,
        r: (o.contactRadius || 0.24 * o.size) + 0.06,
      }));
  living.onFade = queueSave;
  living.isSandBlocked = (x, z) =>
    items.some(
      (o) =>
        o.type === "rock" &&
        Math.hypot(x - o.mesh.position.x, z - o.mesh.position.z) <
          (o.contactRadius || 0.35) * 0.85,
    );
  const earth = new EarthSide();
  scene.add(earth.group);
  const design = new Design(scene, sun, hemi, earth, renderer, () => {
    applyLight();
    queueSave();
  });
  const micro = new MicroNature(scene);
  function refreshNature() {
    earth.update(terrain);
    micro.update(terrain, density, Math.min(quality, 2));
  }
  function rebuildCollider() {
    earth.update(terrain);
    if (collider) world.removeCollider(collider, false);
    collider = world.createCollider(
      R.ColliderDesc.trimesh(
        new Float32Array(terrain.g.attributes.position.array),
        new Uint32Array(terrain.g.index.array),
      ),
    );
  }
  rebuildCollider();
  refreshNature();
  const UP = new T.Vector3(0, 1, 0);
  function groundPose(type, x, z, rotation = 0, size = 1) {
    let q = new T.Quaternion(),
      yaw = new T.Quaternion().setFromAxisAngle(UP, rotation),
      y = terrain.height(x, z);
    if (["lotus", "lily", "leaf", "waterFlower"].includes(type))
      y = living.pondAt(x, z)?.level ?? y;
    if (type === "plank" || type === "rock") {
      let n = terrain.normal(x, z);
      if (type === "plank") {
        let dx = Math.cos(rotation) * 0.34,
          dz = -Math.sin(rotation) * 0.34;
        let h1 = terrain.height(x - dx, z - dz),
          h2 = terrain.height(x + dx, z + dz);
        let hx = Math.sin(rotation) * 0.1,
          hz = Math.cos(rotation) * 0.1;
        let h3 = terrain.height(x - hx, z - hz),
          h4 = terrain.height(x + hx, z + hz);
        let u = new T.Vector3(2 * dx, h2 - h1, 2 * dz),
          v = new T.Vector3(2 * hx, h4 - h3, 2 * hz);
        n = v.cross(u).normalize();
        y = Math.max(y, (h1 + h2) / 2, (h3 + h4) / 2);
      }
      if (n.y < 0.85) n.lerp(UP, 0.45).normalize();
      q.setFromUnitVectors(UP, n).multiply(yaw);
    } else {
      q.copy(yaw);
      if (
        ["maple", "sakura", "willow", "bonsai", "bonsaiSignature"].includes(
          type,
        )
      ) {
        let hs = [];
        for (let i = 0; i < 6; i++) {
          let a = (i * Math.PI) / 3;
          hs.push(
            terrain.height(
              x + Math.cos(a) * 0.25 * size,
              z + Math.sin(a) * 0.25 * size,
            ),
          );
        }
        y = Math.min(y, (y + Math.min(...hs)) * 0.5);
      }
    }
    return { p: new T.Vector3(x, y, z), q };
  }
  function poseExtra(o, p, q) {
    if (o.deck) {
      let r = builder.list.find((a) => a.id === o.deck.id);
      if (r) {
        p.copy(curve(r, 0, terrain).at(o.deck.t, o.deck.d));
        q.setFromAxisAngle(UP, o.rotation || 0);
      }
    }

    if (o.support != null) {
      let base = items.find((a) => a.id === o.support);
      if (base) p.y = base.mesh.position.y + (o.rise || 0);
    }
    p.y += o.lift || 0;
    q.multiply(
      new T.Quaternion().setFromEuler(new T.Euler(o.tx || 0, 0, o.tz || 0)),
    );
  }
  function syncItem(o) {
    let { p, q } = groundPose(
      o.type,
      o.mesh.position.x,
      o.mesh.position.z,
      o.rotation,
      o.size,
    );
    poseExtra(o, p, q);
    o.mesh.scale.setScalar(o.size);
    if (o.contact)
      o.contact.visible =
        !o.deck && Math.abs(o.lift || 0) < 0.09 && o.support == null;
    o.mesh.position.copy(p);
    if (prop(o.type)) finishSurface(o.mesh, o.coating, o.seed, rainMix);
    o.mesh.quaternion.copy(q);
    physicsDirty = true;
    o.body.setTranslation(p, true);
    o.body.setRotation(q, true);
    updateContact(o);
  }
  function removeItem(o) {
    physicsDirty = true;
    scene.remove(o.mesh);
    if (prop(o.type)) disposeProp(o.mesh);
    if (o.contact) {
      scene.remove(o.contact);
      o.contact.geometry.dispose();
    }
    if (["lantern", "plank"].includes(o.type))
      o.mesh.traverse((m) => {
        m.geometry?.dispose();
        if (
          m === o.mesh.userData.bulb ||
          m.geometry?.parameters?.height === 0.002
        )
          m.material.dispose();
      });
    if (o.body) world.removeRigidBody(o.body);
    items = items.filter((x) => x !== o);
    pending = pending.filter((x) => x !== o);
  }
  const rockBounds = [
    [0.47, 0.28, 0.37],
    [0.54, 0.31, 0.41],
    [0.58, 0.24, 0.36],
    [0.31, 0.55, 0.27],
    [0.51, 0.115, 0.39],
    [0.25, 0.16, 0.22],
  ];
  function dimensions(type, v, size = 1) {
    if (isPlant(type)) {
      let [r, h, y] = plantCollider(type);
      return { r: r * size, h: h * size, y: y * size };
    }
    let a = prop(type)
      ? bounds(type, v)
      : type === "rock"
        ? rockBounds[v % 6] || rockBounds[0]
        : type === "lantern"
          ? [0.32, 0.78, 0.32]
          : [0.39, 0.05, 0.115];
    return { a: a.map((n) => n * size), y: a[1] * size };
  }
  function desc(type, v, size = 1) {
    let d = dimensions(type, v, size);
    return (
      d.a ? R.ColliderDesc.cuboid(...d.a) : R.ColliderDesc.cylinder(d.h, d.r)
    ).setTranslation(0, d.y, 0);
  }
  const contactMat = new T.ShaderMaterial({
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    uniforms: {},
    vertexShader:
      "varying vec2 vUV; void main(){vUV=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader:
      "varying vec2 vUV; void main(){float r=length(vUV-.5)*2.;gl_FragColor=vec4(.10,.12,.08,.075*pow(max(0.,1.-r*r),2.5));}",
  });
  function updateContact(o) {
    if (!o.contact) return;
    o.contact.visible = !o.support ? Math.abs(o.lift || 0) < 0.09 : true;
    let a = o.contact.geometry.attributes.position,
      uv = o.contact.geometry.attributes.uv,
      x = o.mesh.position.x,
      z = o.mesh.position.z,
      r = o.contactRadius;
    for (let i = 0; i < a.count; i++) {
      let u = x + (uv.getX(i) - 0.5) * 2 * r,
        v = z + (uv.getY(i) - 0.5) * 2 * r;
      if (!inside(u, v)) [u, v] = fit(u, v, 0);
      a.setXYZ(
        i,
        u,
        o.support ? o.mesh.position.y + 0.003 : terrain.height(u, v) + 0.016,
        v,
      );
    }
    a.needsUpdate = true;
    o.contact.geometry.computeBoundingSphere();
  }
  function add(
    type,
    x,
    z,
    variant = 0,
    drop = false,
    rotation = 0,
    animate = false,
    size = 1,
    seed = null,
    id = null,
  ) {
    if (type === "bonsaiClassic") type = "bonsai";
    size = sizeOf(size);
    [x, z] = fit(x, z, 0.35);
    let mesh = model(type, variant);
    let { p, q } = groundPose(type, x, z, rotation, size);
    mesh.position.copy(p);
    mesh.quaternion.copy(q);
    let itemId = id ?? nextId++;
    nextId = Math.max(nextId, itemId + 1);
    seed = Number.isInteger(seed) ? seed : seedOf(itemId, x, z);
    let variation = 1;
    if (isPlant(type) && !["bonsai", "bonsaiSignature"].includes(type)) {
      variation = 0.95 + (seed % 101) / 1000;
      let tilt = ((seed % 19) - 9) * 0.002;
      for (let c of mesh.children) {
        c.rotation.z = tilt;
        c.scale.x *= variation;
        c.scale.z *= 2 - variation;
      }
    }
    mesh.scale.setScalar(size);
    scene.add(mesh);
    let body = world.createRigidBody(
      R.RigidBodyDesc.fixed().setTranslation(p.x, p.y, p.z).setRotation(q),
    );
    world.createCollider(
      desc(type, variant, size).setFriction(0.85).setRestitution(0),
      body,
    );
    let o = {
      id: itemId,
      type,
      variant,
      mesh,
      body,
      rotation,
      size,
      seed,
      anim: animate ? 0 : 1,
    };
    if (prop(type) || isPlant(type) || type === "rock") {
      let r = prop(type)
        ? Math.max(...bounds(type, variant).filter((_, i) => i !== 1))
        : type === "rock"
          ? (rockBounds[variant % 6] || rockBounds[0])[0]
          : plantCollider(type)[0];
      o.contactRadius = (r + 0.055) * size;
      o.contact = new T.Mesh(new T.PlaneGeometry(1, 1, 6, 6), contactMat);
      o.contact.frustumCulled = false;
      scene.add(o.contact);
      updateContact(o);
    }
    physicsDirty = true;
    items.push(o);
    if (animate) mesh.scale.setScalar(0.87 * size);
    return o;
  }
  let cat,
    work = null,
    memory = {};
  const draftKey = "garden-lab-060-work";
  function storeWork(d) {
    work = d
      ? {
          route: structuredClone(d),
          index: builder.index,
          part: builder.part,
          more: builder.more,
        }
      : null;
    try {
      localStorage.setItem(draftKey, JSON.stringify(work));
    } catch {}
    save(work, draftKey).catch(() => note("Не удалось сохранить черновик"));
  }
  function leave(next = () => {}, restore = false) {
    if (!work && !restore) {
      builder.close();
      next();
      return;
    }
    const dlg = el("dialog", document.body);
    dlg.className = "pet";
    el("h3", dlg).textContent = restore
      ? "Нашёлся черновик"
      : "Сохранить конструкцию?";
    el("p", dlg).textContent = "Точек в проекте — " + work.route.points.length;
    const end = () => {
      dlg.close();
      dlg.remove();
    };
    function resume() {
      end();
      if (!builder.d) {
        setMode("build");
        let a = work;
        builder.start(a.route.k, a.route);
        builder.index = a.index;
        builder.part = a.part;
        builder.more = a.more;
        builder.ui();
      }
    }
    btn(dlg, "Продолжить", "Продолжить строительство", resume, true);
    if (work.route.points.length >= 2)
      btn(dlg, "Готово", "Сохранить и завершить", () => {
        resume();
        builder.panel.querySelector("button.active").click();
        if (!builder.d) next();
      });
    if (!restore)
      btn(dlg, "Черновик", "Оставить черновик", () => {
        end();
        builder.close();
        paintBar();
        next();
      });
    btn(dlg, "Отказаться", "Выйти без сохранения", () => {
      end();
      storeWork(null);
      builder.close();
      next();
    });
    dlg.oncancel = (e) => {
      e.preventDefault();
      resume();
    };
    dlg.showModal();
  }
  function snapshot() {
    return {
      v: 2,
      creative: 1,
      builder: 1,
      livingGarden: 1,
      pet: cat?.snapshot(),
      work,
      memory: structuredClone(memory),
      routes: structuredClone(builder.list),
      design: { ...design.settings },
      prefs: structuredClone(prefs),
      botanical: 1,
      living: living.snapshot(),
      h: Array.from(terrain.h),
      original: Array.from(terrain.original),
      weights: terrain.weights.map((a) => Array.from(a)),
      items: items.map((o) => ({
        id: o.id,
        deck: o.deck,
        coating: o.coating,
        lift: o.lift,
        tx: o.tx,
        tz: o.tz,
        locked: o.locked,
        support: o.support,
        rise: o.rise,
        type: o.type,
        variant: o.variant,
        size: o.size,
        seed: o.seed,
        x: o.mesh.position.x,
        z: o.mesh.position.z,
        rotation: o.rotation,
      })),
      night,
      quality,
      density: [...density],
      soft,
      radius,
      strength,
      wind: wind.value,
    };
  }
  function queueSave() {
    if (!started) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(
      () =>
        save(snapshot()).catch((e) => {
          status.hidden = false;
          status.textContent = "Не удалось сохранить сад";
          console.warn(e);
        }),
      250,
    );
  }
  function loadSnapshot(s) {
    if (!s || ![1, 2].includes(s.v) || s.h?.length !== N * N)
      throw new Error("Неизвестный формат сада");
    for (let o of [...items]) removeItem(o);
    if (s.v === 1) {
      terrain.h.set(migrateGrid(s.h));
      let old = migrateGrid(s.cover);
      terrain.weights.forEach((w) => w.fill(0));
      for (let k = 0; k < old.length; k++) {
        terrain.weights[0][k] = 1 - clamp(old[k], 0, 1);
        terrain.weights[7][k] = clamp(old[k], 0, 1);
      }
      terrain.original.set(
        Float32Array.from(points, ([x, z]) => initialHeight(x, z)),
      );
    } else {
      if (
        s.weights?.length !== 8 ||
        s.weights.some((w) => w.length !== N * N) ||
        s.original?.length !== N * N
      )
        throw new Error("Повреждённые данные ландшафта");
      terrain.h.set(s.h);
      terrain.original.set(s.original);
      s.weights.forEach((w, i) => terrain.weights[i].set(w));
    }
    design.load(s.design);
    builder.load(s.routes);
    living.load(s.living);
    terrain.update();
    rebuildCollider();
    for (let raw of s.items || []) {
      let o = migrateItem(raw, !s.botanical);
      let restored = add(
        o.type,
        o.x,
        o.z,
        o.variant,
        false,
        o.rotation || 0,
        false,
        o.size,
        o.seed,
        o.id,
      );
      for (const k of [
        "lift",
        "tx",
        "tz",
        "locked",
        "support",
        "rise",
        "deck",
        "coating",
      ])
        restored[k] = raw[k];
    }
    for (const k of ["free", "snap", "repeat", "auto"])
      if (typeof s.prefs?.[k] === "boolean") prefs[k] = s.prefs[k];
    prefs.favorites = Array.isArray(s.prefs?.favorites)
      ? s.prefs.favorites
      : [];
    prefs.work = s.prefs?.work || 0;
    prefs.energy = s.prefs?.energy !== false;
    prefs.tips = { ...s.prefs?.tips };
    syncAll();
    night = !!s.night;
    quality = Number.isInteger(s.quality) ? clamp(s.quality, 0, 3) : 1;
    density = densitiesOf(s.density);
    soft = s.soft ?? 0.7;
    radius = s.radius ?? 0.75;
    strength = s.strength ?? 0.025;
    wind.value = clamp(s.wind ?? 0.45, 0, 1);
    $("#wind").value = wind.value;
    applyLight();
    applyQuality();
    refreshNature();
  }
  function checkpoint(decor = false) {
    undo.push(decor === true ? { decor: items.map(data) } : snapshot());
    if (undo.length > 20) undo.shift();
    redo = [];
  }
  function history(which) {
    if (builder.d) return leave(() => history(which));
    let selected = living.selected;
    let src = which === "undo" ? undo : redo,
      dst = which === "undo" ? redo : undo;
    if (!src.length) return;
    dst.push(src.at(-1).decor ? { decor: items.map(data) } : snapshot());
    if (dst.length > 20) dst.shift();
    let keepPrefs = structuredClone(prefs),
      entry = src.pop();
    if (entry.decor) {
      let current = new Map(items.map((o) => [o.id, o]));
      let restored = entry.decor.map(
        (d) =>
          current.get(d.id) ||
          add(
            d.type,
            d.x,
            d.z,
            d.variant,
            false,
            d.rotation,
            false,
            d.size,
            d.seed,
            d.id,
          ),
      );
      for (let o of [...items]) if (!restored.includes(o)) removeItem(o);
      items = restored;
      change(items, entry.decor);
      applyLight();
    } else if (entry.resetAll) {
      dst.at(-1).resetAll = true;
      loadSnapshot(entry);
      keepPrefs = structuredClone(prefs);
    } else loadSnapshot({ ...entry, design: design.settings });
    Object.assign(prefs, keepPrefs);
    if (living.state.ponds.some((p) => p.id === selected))
      living.selected = selected;
    setMode(mode, true);
    if (mode === "build") select();
    queueSave();
  }
  function initial(empty) {
    for (let o of [...items]) removeItem(o);
    scene.remove(terrain.mesh);
    terrain.g.dispose();
    terrain.mesh.material.dispose();
    terrain = new Terrain(empty);
    living.attach(terrain);
    living.load(null);
    undo = [];
    redo = [];
    scene.add(terrain.mesh);
    rebuildCollider();
    if (!empty) {
      add("bonsai", -2.7, -2.2);
      add("lantern", 2.9, -1.8);
      add("rock", -3.1, 1.8, 0);
      add("rock", 3.1, 2.4, 1);
      add("rock", 2.4, 2.9, 2);
      for (let i = 0; i < 5; i++)
        add("plank", 0.7, 1.1 + i * 0.54, 0, false, 0.12 * Math.sin(i));
    }
    started = true;
    $("#intro").hidden = true;
    refreshNature();
    queueSave();
  }
  function applyLight() {
    design.light(night);
    for (let o of items)
      if (o.type === "lantern") {
        let b = o.mesh.userData.bulb;
        b.material.emissiveIntensity = night ? 2.2 * design.settings.glow : 0;
      }
    document.body.classList.toggle("dark", night || design.settings.env === 3);
    $("#night").innerHTML = icon(night ? "sun" : "moon");
  }
  let framed = false;
  function resize() {
    let w = innerWidth,
      h = innerHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    if (!framed) {
      let dist = Math.max(26, 19 / Math.max(0.4, camera.aspect));
      camera.position
        .sub(controls.target)
        .normalize()
        .multiplyScalar(dist)
        .add(controls.target);
      controls.update();
      framed = true;
    }
    camera.updateProjectionMatrix();
  }
  function applyQuality() {
    renderer.setPixelRatio(
      Math.min(devicePixelRatio, [1, 1.35, 1.8, 2.25][quality]),
    );
    sun.shadow.mapSize.setScalar([512, 1024, 2048, 3072][quality]);
    if (sun.shadow.map) {
      sun.shadow.map.dispose();
      sun.shadow.map = null;
    }
    $("#quality").innerHTML = icon("quality");
    $("#quality").title = ["Низкое", "Среднее", "Высокое", "Ультра"][quality];
    $("#quality").setAttribute(
      "aria-label",
      "Качество: " + $("#quality").title,
    );
    resize();
    micro.update(terrain, density, Math.min(quality, 2));
  }
  $("#wind").oninput = (e) => {
    wind.value = +e.target.value;
    queueSave();
  };
  $("#night").onclick = () => {
    night = !night;
    applyLight();
    queueSave();
  };
  $("#quality").onclick = () => {
    quality = (quality + 1) % 4;
    applyQuality();
    queueSave();
  };
  addEventListener("resize", resize);
  $("#ready").onclick = () => {
    initial(false);
    applyLight();
  };
  $("#empty").onclick = () => {
    initial(true);
    applyLight();
  };
  const paths = {
    view: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6",
    build: "M14 4l6 6-3 3-2-2-8 9-3-3 9-8-2-2z",
    land: "M2 19l7-12 5 7 3-4 5 9z",
    sand: "M2 7q5-4 10 0t10 0M2 12q5-4 10 0t10 0M2 17q5-4 10 0t10 0",
    water: "M12 2C9 7 4 11 4 15a8 8 0 0 0 16 0c0-4-5-8-8-13Z",
    camera:
      "M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3",
    moon: "M20 15A8 8 0 0 1 9 4a8 8 0 1 0 11 11Z",
    sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2",
    quality: "M4 20V14M10 20V9M16 20V4M22 20V2",
    undo: "M9 6l-5 5 5 5M4 11h10a5 5 0 0 1 5 5v2",
    redo: "M15 6l5 5-5 5M20 11H10a5 5 0 0 0-5 5v2",
    raise: "M12 3v14m-5-9 5-5 5 5M3 21h18",
    lower: "M12 17V3m-5 9 5 5 5-5M3 21h18",
    smooth: "M2 15q5-10 10 0t10 0",
    flat: "M3 7h18M3 12h18M3 17h18",
    restore: "M4 11a8 8 0 1 1 2 6M4 4v7h7",
    delete: "M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6m4-6v6",
    settings: "M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-5 0v6",
    hide: "M6 9l6 6 6-6",
    show: "M6 15l6-6 6 6",
  };
  function icon(k) {
    return `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k] || paths.settings}"/></svg>`;
  }
  const aquaticDecor = [
    "lotus",
    "lily",
    "leaf",
    "waterFlower",
    "under",
    "stone",
    "shell",
    "moss",
  ];
  function model(type, variant) {
    if (prop(type)) return craft(type, variant);
    if (!aquaticDecor.includes(type)) return makeDecor(type, variant);
    let group = new T.Group();
    group.add(waterObject(type));
    return group;
  }
  const builds = [
    ["rock", "Камень", 0],
    ["rock1", "Мшистый", 1],
    ["rock2", "Слоистый", 2],
    ["rock3", "Вертикальный", 3],
    ["rock4", "Плоский", 4],
    ["rock5", "Камушек", 5],
    ...plantCatalog,
    ...catalog,
    ["lantern", "Фонарь", 0],
    ["plank", "Дощечка", 0],
    ["delete", "Удалить", 0],
  ];
  const categoryOf = (id) =>
    [...catalog, ...plantCatalog].find((a) => a[0] === id)?.[3] ||
    (id.startsWith("rock")
      ? "Камни"
      : id === "lantern"
        ? "Свет"
        : id === "plank"
          ? "Дорожки"
          : "");
  let category = "Все";
  const thumbs = {};
  function createThumbs(want = () => true) {
    let r;
    try {
      r = new T.WebGLRenderer({
        alpha: true,
        antialias: true,
        preserveDrawingBuffer: true,
      });
      r.setSize(96, 96);
      r.setPixelRatio(1);
      r.outputColorSpace = T.SRGBColorSpace;
      r.toneMapping = T.ACESFilmicToneMapping;
      let sc = new T.Scene(),
        ca = new T.PerspectiveCamera(35, 1, 0.1, 30);
      sc.add(new T.HemisphereLight("#fff2d6", "#8c9a83", 2.4));
      let l = new T.DirectionalLight("#fff3dc", 3);
      l.position.set(-3, 6, 4);
      sc.add(l);
      for (let [id, label, v] of [
        ...builds,
        ...collection.map(([k]) => ["pond-" + k]),
      ]) {
        if (id === "delete" || thumbs[id] || !want(id)) continue;
        let ob = id.startsWith("pond-")
          ? waterObject(id.slice(5))
          : model(id.startsWith("rock") ? "rock" : id, v);
        sc.add(ob);
        let b = new T.Box3().setFromObject(ob),
          c = b.getCenter(new T.Vector3()),
          sz = b.getSize(new T.Vector3()).length();
        ca.position
          .copy(c)
          .add(new T.Vector3(1, 0.7, 1).normalize().multiplyScalar(sz * 1.65));
        ca.lookAt(c);
        r.render(sc, ca);
        thumbs[id] = r.domElement.toDataURL();
        sc.remove(ob);
        if (prop(id)) disposeProp(ob);
      }
    } catch (e) {
      console.warn("Thumbnails", e);
    } finally {
      r?.dispose();
      r?.forceContextLoss();
    }
  }
  function clearPreview() {
    if (preview) {
      scene.remove(preview);
      preview.children.forEach(disposeProp);
      if (preview.userData.waterDraft)
        preview.traverse((m) => {
          if (m.isMesh && !m.userData.edge) {
            if (!isSharedResource(m.geometry)) m.geometry.dispose();
            if (!isSharedResource(m.material)) m.material.dispose();
          }
        });
      preview.traverse((m) => {
        if (m.userData.edge) return;
        if (m.parent?.name === "lantern" || m.parent?.name === "plank") {
          m.geometry?.dispose();
          if (
            m === m.parent.userData.bulb ||
            m.geometry?.parameters?.height === 0.002
          )
            m.material.dispose();
        }
      });
      preview = null;
      previewKey = "";
    }
    if (brushRing) brushRing.visible = false;
  }
  function syncCamera() {
    controls.enabled =
      mode === "view" ||
      camEdit ||
      (mode === "build" && !["area", "erase"].includes(action));
    $("#camera").classList.toggle(
      "active",
      mode === "build" ? camEdit : controls.enabled,
    );
    $("#camera").setAttribute(
      "aria-pressed",
      String(mode === "build" ? camEdit : controls.enabled),
    );
    if (controls.enabled && mode !== "build") clearPreview();
    $("#hint").textContent = controls.enabled
      ? "Вращение · приближение · перемещение"
      : mode === "land"
        ? "Проведи кистью по земле"
        : mode === "sand"
          ? "Рисуй на песке · два пальца для камеры"
          : mode === "pool"
            ? "Вода · ландшафт"
            : mode === "water"
              ? "Выбери инструмент и коснись воды или земли"
              : "Коснись земли, чтобы поставить предмет";
  }
  function slider(panel, title, min, max, step, v, cb) {
    let l = document.createElement("label"),
      r = document.createElement("input"),
      out = document.createElement("span");
    r.type = "range";
    r.min = min;
    r.max = max;
    r.step = step;
    r.value = v;
    out.textContent = String(v);
    r.oninput = () => {
      out.textContent = r.value;
      cb(+r.value);
    };
    l.append(title, r, out);
    panel.append(l);
  }
  function refreshPreview() {
    let pos = previewPoint;
    clearPreview();
    if (pos && mode === "build") renderDraft(pos);
  }
  function updateBonsaiPalette() {
    let p = $("#bonsaiPalette");
    if (!p) return;
    p.replaceChildren();
    p.hidden = !isPlant(tool) && !prop(tool);
    if (p.hidden) return;
    let c = paletteFor(tool);
    if (hasColor(tool))
      c.forEach((col, i) => {
        let b = document.createElement("button");
        b.textContent = ["Зелёный", "Красный", "Золотой", "Розовый"][i];
        if (c[0] !== "#527b42") b.textContent = "Цвет " + (i + 1);
        b.dataset.bonsaiColor = i;
        b.setAttribute("aria-label", "Цвет " + (i + 1));
        b.classList.toggle("active", variant === i);
        b.style.borderBottom = "4px solid " + col;
        b.onclick = () => {
          variant = i;
          draft.variant = i;
          (memory[tool] ??= {}).variant = i;
          queueSave();
          refreshPreview();
          updateBonsaiPalette();
        };
        p.append(b);
      });
    let label = document.createElement("label");
    label.className = "plant-size";
    let input = document.createElement("input");
    input.type = "range";
    input.min = 0.45;
    input.max = 1.8;
    input.step = 0.05;
    input.value = placeSize;
    input.id = "plantSize";
    input.setAttribute(
      "aria-label",
      prop(tool) ? "Размер предмета" : "Размер растения",
    );
    let out = document.createElement("span");
    out.textContent = Math.round(placeSize * 100) + "%";
    input.oninput = () => {
      placeSize = sizeOf(+input.value);
      out.textContent = Math.round(placeSize * 100) + "%";
      draft.size = placeSize;
      (memory[tool] ??= {}).size = placeSize;
      queueSave();
      if (previewPoint) renderDraft(previewPoint);
    };
    label.append("Размер", input, out);
    label.hidden = true;
    p.append(label);
  }

  function setMode(m, keep = false) {
    clearRemove();
    if (builder.d) return leave(() => setMode(m, keep));
    if (m !== "view") cat?.endGame();
    document.body.dataset.mode = m;
    resetEdit();
    mode = m;
    stroke = false;
    camEdit = false;
    clearPreview();
    document
      .querySelectorAll("[data-mode]")
      .forEach((b) =>
        b.classList.toggle(
          "active",
          b.dataset.mode ===
            (m === "pool" ? "land" : m === "water" ? "build" : m),
        ),
      );
    let panel = $("#tools");
    panel.replaceChildren();
    panel.hidden = m === "view";
    if (["sand", "pool", "water"].includes(m)) {
      if (m !== "sand") {
        let back = document.createElement("button");
        back.className = "pond-back";
        back.textContent =
          m === "pool"
            ? "‹ Ландшафт   /   Вода"
            : "‹ Строительство   /   Водоём";
        back.onclick = () => setMode(m === "pool" ? "land" : "build", true);
        panel.append(back);
      }
      if (m === "water" && !thumbs["pond-" + collection[0][0]])
        createThumbs((id) => id.startsWith("pond-"));
      installLivingPanel(
        panel,
        m,
        living,
        checkpoint,
        waterCommit,
        queueSave,
        () => Math.min(quality, 2),
        thumbs,
      );
      if (m === "water") {
        let free = btn(
          panel,
          "Свободное размещение",
          "◇ Разместить как декор",
          () => {
            let id = living.ui.tool;
            if (!aquaticDecor.includes(id)) return;
            prefs.free = true;
            setMode("build");
            resetEdit();
            tool = id;
            variant = 0;
            placeSize = 1;
            $("#bonsaiPalette").hidden = true;
            panel
              .querySelectorAll("[data-tool]")
              .forEach((b) => b.classList.remove("active"));
            choose();
            note("Декор следует рельефу. Высоту можно настроить ползунком.");
          },
        );
        const refresh = () =>
          (free.hidden = !aquaticDecor.includes(living.ui.tool));
        panel
          .querySelectorAll("[data-living-tool]")
          .forEach((b) => b.addEventListener("click", refresh));
        refresh();
      }
      syncCamera();
      return;
    }
    let choices =
      m === "land"
        ? [
            ["raise", "Холм"],
            ["lower", "Низина"],
            ["water", "Вода"],
            ["smooth", "Сгладить"],
            ["flat", "Ровно"],
            ["restore", "Восстановить"],
            ...LABELS.map((v, i) => ["mat" + i, v]),
          ]
        : builds;
    if (!keep || !choices.some((c) => c[0] === tool)) tool = choices[0][0];
    variant = choices.find((c) => c[0] === tool)?.[2] || 0;
    placeSize = 1;
    previewPoint = null;
    if (m !== "view") {
      let row = document.createElement("div");
      row.className = "toolrow";
      for (let [id, label, v] of choices) {
        let b = document.createElement("button");
        b.title = label;
        b.setAttribute("aria-label", label);
        b.dataset.tool = id;
        b.classList.toggle("active", tool === id);
        if (id.startsWith("mat")) {
          let sw = document.createElement("i");
          sw.className = "swatch";
          sw.style.background = COLORS[+id.slice(3)];
          b.append(sw);
        } else if (thumbs[id]) {
          let im = document.createElement("img");
          im.src = thumbs[id];
          im.alt = "";
          b.append(im);
        } else b.innerHTML = icon(id);
        let text = document.createElement("span");
        text.textContent = label;
        b.append(text);
        b.onclick = () => {
          if (id === "water") {
            setMode("pool");
            return;
          }
          if (m === "build") resetEdit();
          tool = id;
          variant = v || 0;
          placeSize = 1;
          previewPoint = null;
          clearPreview();
          updateBonsaiPalette();
          if (m === "build") choose();
          row
            .querySelectorAll("[data-tool]")
            .forEach((a) => a.classList.toggle("active", a === b));
        };
        row.append(b);
      }
      if (m === "build") {
        let bar = document.createElement("div");
        bar.className = "categories";
        for (let name of [
          "Все",
          "Водоём",
          "Деревья",
          "Растения",
          "Цветы",
          "Грибы",
          "Камни",
          "Свет",
          "Дорожки",
          ...sections,
        ]) {
          let b = document.createElement("button");
          b.textContent = name;
          b.classList.toggle("active", name === category);
          b.onclick = () => {
            if (name === "Водоём") {
              setMode("water");
              return;
            }
            category = name;
            for (let el of row.children)
              el.hidden =
                category !== "Все" &&
                el.dataset.tool !== "delete" &&
                categoryOf(el.dataset.tool) !== category;
            for (let el of bar.children)
              el.classList.toggle("active", el === b);
            if (row.querySelector('[data-tool="' + tool + '"]')?.hidden) {
              row.querySelector("button:not([hidden])")?.click();
            }
          };
          bar.append(b);
        }
        panel.append(bar);
        for (let el of row.children)
          el.hidden =
            category !== "Все" &&
            el.dataset.tool !== "delete" &&
            categoryOf(el.dataset.tool) !== category;
        if (row.querySelector('[data-tool="' + tool + '"]')?.hidden)
          row.querySelector("button:not([hidden])")?.click();
      }
      panel.append(row);
      if (m === "build") {
        let palette = document.createElement("div");
        palette.id = "bonsaiPalette";
        palette.className = "categories";
        panel.append(palette);
        updateBonsaiPalette();
      }
      if (m === "land") {
        if (memory[tool]) ({ radius, strength, soft } = memory[tool]);
        let details = document.createElement("details");
        let sum = document.createElement("summary");
        sum.textContent = "Настройки кисти и природы";
        details.append(sum);
        let content = document.createElement("div");
        content.className = "sliders";
        slider(content, "Размер", 0.3, 1.8, 0.05, radius, (v) => (radius = v));
        slider(
          content,
          "Сила",
          0.008,
          0.065,
          0.003,
          strength,
          (v) => (strength = v),
        );
        slider(content, "Мягкость", 0, 1, 0.05, soft, (v) => (soft = v));
        ["Трава", "Цветы", "Камушки", "Листья", "Веточки", "Клевер"].forEach(
          (label, i) =>
            slider(content, label, 0, 100, 5, density[i], (v) => {
              density[i] = v;
              micro.update(terrain, density, Math.min(quality, 2));
              queueSave();
            }),
        );
        details.append(content);
        let quick = el("div", panel, "strip");
        let inputs = content.querySelectorAll("input");
        const remember = () => {
          memory[tool] = { radius, strength, soft };
          queueSave();
        };
        content.addEventListener("input", remember);
        function sync() {
          [radius, strength, soft].forEach((a, i) => (inputs[i].value = a));
        }
        row.addEventListener("click", () => {
          let m = memory[tool];
          if (m) {
            ({ radius, strength, soft } = m);
            sync();
          }
        });
        for (let [n, v] of [
          ["S", 0.4],
          ["M", 0.85],
          ["L", 1.45],
        ])
          btn(quick, "Кисть " + n, n, () => {
            radius = v;
            sync();
            remember();
          });
        for (let [n, v] of [
          ["Мягко", 0.011],
          ["Средне", 0.029],
          ["Сильно", 0.059],
        ])
          btn(quick, n, n, () => {
            strength = v;
            sync();
            remember();
          });
        btn(quick, "Сброс кисти", "↺", () => {
          radius = 0.85;
          strength = 0.029;
          soft = 0.5;
          sync();
          remember();
        });
        panel.append(details);
      }
    }
    syncCamera();
    if (m === "build") {
      select();
      catalogUI();
    }
  }
  document.querySelectorAll("[data-mode]").forEach((b) => {
    b.innerHTML = icon(b.dataset.mode);
    b.onclick = () => setMode(b.dataset.mode);
  });
  for (let id of ["camera", "undo", "redo", "hide", "show"])
    $("#" + id).innerHTML = icon(id);
  $("#camera").onclick = () => {
    if (mode === "view") return;
    camEdit = !camEdit;
    syncCamera();
  };
  $("#undo").onclick = () => history("undo");
  $("#redo").onclick = () => history("redo");
  $("#hide").onclick = () => {
    $("footer").hidden = true;
    $("#show").hidden = false;
  };
  $("#show").onclick = () => {
    $("footer").hidden = false;
    $("#show").hidden = true;
  };
  // Thumbnails are generated on demand.
  const ray = new T.Raycaster(),
    ndc = new T.Vector2(),
    canvas = renderer.domElement;
  function hit(e, objs) {
    let r = canvas.getBoundingClientRect();
    ndc.set(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      -((e.clientY - r.top) / r.height) * 2 + 1,
    );
    ray.setFromCamera(ndc, camera);
    return ray.intersectObjects(objs, true)[0];
  }
  function previewAt(e) {
    let h = hit(e, [terrain.mesh]);
    if (!h) {
      clearPreview();
      return;
    }
    let { x, z } = h.point;
    if (mode === "land") {
      if (!brushRing) {
        let g = new T.BufferGeometry();
        g.setAttribute(
          "position",
          new T.BufferAttribute(new Float32Array(3 * 128 * 3), 3),
        );
        brushRing = new T.LineSegments(
          g,
          new T.LineBasicMaterial({
            color: "#fff8df",
            transparent: true,
            opacity: 0.8,
            depthTest: true,
          }),
        );
        brushRing.frustumCulled = false;
        scene.add(brushRing);
      }
      let p = brushRing.geometry.attributes.position,
        k = 0;
      for (let ring of [
        radius,
        radius * (0.2 + 0.65 * (1 - soft)),
        radius * Math.min(0.92, strength / 0.065),
      ])
        for (let i = 0; i < 64; i++) {
          for (let j of [i, i + 1]) {
            let a = (j / 64) * 6.283,
              u = x + ring * Math.cos(a),
              v = z + ring * Math.sin(a);
            if (!inside(u, v)) {
              u = x;
              v = z;
            }
            p.setXYZ(k++, u, terrain.height(u, v) + 0.035, v);
          }
        }
      p.needsUpdate = true;
      brushRing.visible = true;
      return;
    }
  }
  function brush(e) {
    let h = hit(e, [terrain.mesh]);
    if (!h) return;
    let { x, z } = h.point;
    if (tool.startsWith("mat")) {
      let a = lastPaint || { x, z },
        d = Math.hypot(x - a.x, z - a.z),
        n = Math.max(1, Math.ceil(d / (radius * 0.38)));
      for (let j = 1; j <= n; j++)
        terrain.paint(
          a.x + ((x - a.x) * j) / n,
          a.z + ((z - a.z) * j) / n,
          radius,
          +tool.slice(3),
          Math.min(0.5, strength * 9),
          soft,
        );
      lastPaint = { x, z };
      if (!paintRegion) paintRegion = { x: a.x, z: a.z, r: radius };
      paintRegion.r = Math.max(
        paintRegion.r,
        radius + Math.hypot(x - paintRegion.x, z - paintRegion.z),
      );
    } else
      sculpt(terrain.h, x, z, radius, strength, tool, soft, terrain.original);
    dirty = true;
    previewAt(e);
  }
  let viewStart = null;
  canvas.addEventListener("pointerdown", (e) => {
    viewStart =
      mode === "view" && e.isPrimary ? { x: e.clientX, y: e.clientY } : null;
  });
  canvas.addEventListener("pointerup", (e) => {
    if (
      viewStart &&
      mode === "view" &&
      Math.hypot(viewStart.x - e.clientX, viewStart.y - e.clientY) < 6
    ) {
      if (cat?.tap(e)) {
        viewStart = null;
        return;
      }
      if (builder.toggle(e)) {
        queueSave();
        viewStart = null;
        return;
      }
      let pt = aquaticHit(e);
      if (pt) living.wave(pt.x, pt.z);
    }
    viewStart = null;
  });
  canvas.addEventListener("pointerdown", (e) => {
    if (mode !== "land" || controls.enabled || !started || !e.isPrimary) return;
    checkpoint();
    stroke = true;
    canvas.setPointerCapture(e.pointerId);
    brush(e);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (mode === "land" && !controls.enabled) {
      if (stroke) brush(e);
      else previewAt(e);
    }
  });
  function end(e) {
    if (["sand", "water", "pool"].includes(mode)) return;
    if (stroke) {
      stroke = false;
      if (dirty) terrain.update(paintRegion);
      if (cat) cat.trail.epoch = performance.now();
      dirty = false;
      lastPaint = paintRegion = null;
      if (!tool.startsWith("mat")) {
        if (living.state.ponds.length) living.reflow();
        rebuildCollider();
        builder.draw();
        syncAll();
        earth.update(terrain);
      }
      micro.update(terrain, density, Math.min(quality, 2));
      queueSave();
      return;
    }
  }
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("lostpointercapture", end);
  canvas.addEventListener("pointerleave", () => {
    if (!stroke && !press && mode !== "build") clearPreview();
  });
  // Living tools are separate from terrain and placement gestures.
  let aquaticStroke = null;
  const pointers = new Map();
  let pinch = null;
  function aquaticHit(e) {
    return hit(e, [...living.surfaces.map((a) => a.w), terrain.mesh])?.point;
  }
  function waterCommit() {
    if (cat) cat.trail.epoch = performance.now();
    builder.draw();
    living.rebuild();
    syncAll();
    refreshNature();
    queueSave();
  }

  function livingAction(p, first) {
    let cfg = living.ui || {},
      kind = cfg.tool,
      settings = living.state.settings;
    if (mode === "sand") {
      if (!living.allowed(p.x, p.z) && kind !== "contour") return;
      if (["finger", "rake", "erase"].includes(kind)) {
        living.sandLine(
          aquaticStroke?.last || p,
          p,
          kind,
          settings.width,
          settings.depth,
        );
        living.sound?.sand();
      } else if (first) {
        if (kind === "clear") living.clear(p.x, p.z);
        else if (kind === "live") {
          living.waveStart = living.time;
          settings.waveX = p.x;
          settings.waveZ = p.z;
          living.sandUniforms.sandOrigin.value.set(p.x, p.z);
        } else {
          let rock = items
            .filter((o) => o.type === "rock")
            .map((o) => ({
              x: o.mesh.position.x,
              z: o.mesh.position.z,
              radius: o.contactRadius || 0.45,
            }))
            .sort(
              (a, b) =>
                Math.hypot(a.x - p.x, a.z - p.z) -
                Math.hypot(b.x - p.x, b.z - p.z),
            )[0];
          living.pattern(kind, p.x, p.z, settings.width, settings.depth, rock);
        }
      }
      return;
    }

    const pond = living.pondAt(p.x, p.z);
    if (pond) living.selected = pond.id;
    living.refreshPanel();
    if (mode === "pool") {
      if (kind === "fill" && !pond) {
        const q = fill(terrain.h, p.x, p.z, living.next);
        if (!q) {
          living.message(
            "Здесь вода вытечет. Углуби землю или подними берега.",
          );
          return;
        }
        checkpoint();
        living.next++;
        recover(living.state, q);
        living.state.ponds.push(q);
        living.selected = q.id;
        living.reflow();
        syncAll();
        living.selected = living.pondAt(p.x, p.z)?.id;
        refreshNature();
        queueSave();
        living.refreshPanel();
        living.message("Заполнено до безопасного уровня берега");
      } else if (!pond) living.message("Коснись поверхности пруда");
      else if (kind === "drain") living.drain(pond);
      else if (kind === "up" || kind === "down")
        living.adjust(kind === "up" ? 0.04 : -0.04);
      return;
    }
    if (!pond) {
      living.message("Сначала выбери воду в пруду");
      return;
    }
    if (kind === "touch" || kind === "feed") {
      living.wave(p.x, p.z, kind === "feed");
      return;
    }
    const previous = snapshot();
    let ok = ["classic", "veil"].includes(kind)
      ? living.addFish(
          pond,
          p.x,
          p.z,
          kind,
          cfg.fishColor || 0,
          Math.min(quality, 2),
        )
      : ["fall", "tiers"].includes(kind)
        ? living.addFall(pond, p.x, p.z, cfg.fallWidth, cfg.fallHeight, kind)
        : kind === "remove"
          ? living.remove(pond, p.x, p.z)
          : living.addDecor(pond, p.x, p.z, kind);
    if (!ok) {
      living.message("Выбери место поглубже или освободи место");
      return;
    }
    undo.push(previous);
    if (undo.length > 20) undo.shift();
    redo = [];
    waterCommit();
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (
      !started ||
      controls.enabled ||
      !["sand", "water", "pool"].includes(mode)
    )
      return;
    e.preventDefault();
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture(e.pointerId);
    if (pointers.size === 2) {
      let [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) };
      if (aquaticStroke) {
        let was = aquaticStroke.mode;
        aquaticStroke = null;
        if (was === "water") waterCommit();
        else queueSave();
      }
      return;
    }
    if (pointers.size !== 1) return;
    let p = aquaticHit(e);
    if (!p) return;
    let kind = living.ui?.tool;
    if (mode !== "sand") {
      aquaticStroke = {
        id: e.pointerId,
        mode,
        kind,
        start: { x: e.clientX, y: e.clientY },
        last: p,
      };
      return;
    }
    if (kind !== "live") checkpoint();
    aquaticStroke = { last: p, id: e.pointerId, kind, mode };
    livingAction(p, true);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size === 2) {
      let [a, b] = [...pointers.values()],
        d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d > 4 && pinch.d > 4) {
        let v = camera.position.clone().sub(controls.target),
          dist = clamp(
            (v.length() * pinch.d) / d,
            controls.minDistance,
            controls.maxDistance,
          );
        camera.position
          .copy(controls.target)
          .add(v.normalize().multiplyScalar(dist));
        pinch.d = d;
      }
      return;
    }
    if (!aquaticStroke || aquaticStroke.id !== e.pointerId) return;
    let k = aquaticStroke.kind;
    if (
      ![
        "finger",
        "rake",
        "erase",
        "brush",
        "expand",
        "deep",
        "shallow",
        "drain",
      ].includes(k)
    )
      return;
    let p = aquaticHit(e);
    if (
      !p ||
      Math.hypot(p.x - aquaticStroke.last.x, p.z - aquaticStroke.last.z) < 0.025
    )
      return;
    livingAction(p, false);
    aquaticStroke.last = p;
  });
  function aquaticEnd(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size < 2) pinch = null;
    if (aquaticStroke?.id === e.pointerId) {
      let a = aquaticStroke;
      aquaticStroke = null;
      if (a.mode === "sand") queueSave();
      else if (
        e.type === "pointerup" &&
        mode === a.mode &&
        Math.hypot(e.clientX - a.start.x, e.clientY - a.start.y) < 12
      )
        livingAction(a.last, true);
    }
  }
  for (let event of ["pointerup", "pointercancel", "lostpointercapture"])
    canvas.addEventListener(event, aquaticEnd);
  let action = "select",
    selection = [],
    draft = {},
    batch = [],
    press = null,
    multi = false,
    eraseRadius = 0.55,
    stack = [],
    drag = null,
    brushStart = null,
    collapsed = false;
  const extra = [
    "lift",
    "tx",
    "tz",
    "locked",
    "support",
    "rise",
    "deck",
    "coating",
  ];
  const data = (o) => ({
    id: o.id,
    type: o.type,
    x: o.mesh.position.x,
    z: o.mesh.position.z,
    rotation: o.rotation,
    variant: o.variant,
    size: o.size,
    seed: o.seed,
    ...Object.fromEntries(extra.map((k) => [k, o[k]])),
  });
  const el = (tag, parent, cls = "") => {
    let b = document.createElement(tag);
    b.className = cls;
    parent.append(b);
    return b;
  };
  const glyph = {
    pick: "M14 5l5 5m-8-3 6 6M5 15l7-7 4 4-7 7-5 1zM14 6l3-3a2.8 2.8 0 0 1 4 4l-3 3",
    "↖": "M4 3l6 17 2-7 8-2Z M12 13l7 7",
    "◇": "M12 3 2 9l10 6 10-6Z M2 14l10 6 10-6",
    "⊥": "M4 20h16 M12 3v13m-5-5 5 5 5-5",
    "∞": "M12 12C2 -3 -3 26 10 14L14 10C27 -2 22 27 12 12Z",
    "⊕": "M12 7v10M7 12h10M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0",
    "⛶": "M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5",
    "⌫": "M3 8h18M9 8V4h6v4M6 8l1 13h10l1-13M10 12v5m4-5v5",
    "🔒": "M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3M12 14v3",
    "🔓": "M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0M12 14v3",
    "⧉": "M8 8h12v13H8ZM16 5V3H4v12h1",
    "✥": "M3 12h18 M12 3v18 M6 9l-3 3 3 3 M18 9l3 3-3 3 M9 6l3-3 3 3 M9 18l3 3 3-3",
  };
  function btn(parent, title, label, click, on = false) {
    let b = el("button", parent, on ? "active" : "");
    b.title = title;
    b.setAttribute("aria-label", title);
    if (glyph[label])
      b.innerHTML =
        '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="' +
        glyph[label] +
        '"/></svg>';
    else b.textContent = label;
    b.onclick = click;
    let hold;
    b.onpointerdown = (e) => {
      if (e.pointerType === "touch") hold = setTimeout(() => note(title), 450);
    };
    b.onpointerup =
      b.onpointercancel =
      b.onpointerleave =
        () => clearTimeout(hold);
    return b;
  }
  let toast = el("div", document.body, "note"),
    timer;
  toast.hidden = true;
  function note(t) {
    toast.textContent = t;
    toast.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => (toast.hidden = true), 3200);
  }
  function tip(k, t) {
    if (!prefs.tips[k]) {
      prefs.tips[k] = true;
      note(t);
      queueSave();
    }
  }
  function syncAll() {
    const done = new Set(),
      byId = new Map(items.map((o) => [o.id, o]));
    function visit(o) {
      if (!o || done.has(o)) return;
      done.add(o);
      visit(byId.get(o.support));
      syncItem(o);
    }
    items.forEach(visit);
  }
  function finish() {
    syncAll();
    applyLight();
    queueSave();
    physicsDirty = true;
  }
  function detach(o) {
    o.lift =
      o.mesh.position.y -
      groundPose(
        o.type,
        o.mesh.position.x,
        o.mesh.position.z,
        o.rotation,
        o.size,
      ).p.y;
    o.support = null;
    o.rise = 0;
  }
  function drop(a) {
    a = dependents(a);
    for (let o of items) if (a.some((x) => x.id === o.support)) detach(o);
    a.forEach(removeItem);
    applyLight();
    physicsDirty = true;
  }
  const rim = new T.MeshBasicMaterial({
    color: 0xffefa1,
    side: T.BackSide,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
  });
  const red = rim.clone();
  red.color.set(0xff6558);
  function outline(mesh) {
    let parts = [];
    mesh.traverse((m) => {
      if (m.isMesh && !m.isInstancedMesh && !m.userData.edge) parts.push(m);
    });
    for (let m of parts) {
      let e = new T.Mesh(m.geometry, rim);
      e.scale.setScalar(1.055);
      e.userData.edge = true;
      e.raycast = () => {};
      m.add(e);
    }
  }
  function resetEdit() {
    clearPreview();
    previewPoint = null;
    selection = [];
    batch = [];
    editBase = null;
    action = "select";
    multi = false;
    stack = [];
    press = null;
    drag = null;
    handles.hidden = true;
  }
  function choose() {
    camEdit = false;
    controls.enabled = true;
    $("#camera").classList.remove("active");
    collapsed = tool !== "delete";
    action = tool === "delete" ? "delete" : "place";
    draft = {
      type: tool.startsWith("rock") ? "rock" : tool,
      variant,
      rotation: 0,
      size: placeSize,
      lift: 0,
      tx: 0,
      tz: 0,
      x: 0,
      z: 0,
    };
    if (memory[tool]) {
      Object.assign(draft, memory[tool]);
      variant = draft.variant;
      placeSize = draft.size;
      updateBonsaiPalette();
    }
    batch = [draft];
    paintBar();
    if (action === "place") {
      renderDraft({ x: controls.target.x, z: controls.target.z });
      tip(
        "preview",
        "Коснись места для установки. Стрелка включает выбор предметов",
      );
    }
  }
  function select(a = [], hits = [], many = false) {
    camEdit = false;
    resetEdit();
    selection = a;
    stack = hits;
    multi = many;
    collapsed = false;
    tool = "select";
    $("#bonsaiPalette").hidden = true;
    document
      .querySelectorAll("[data-tool]")
      .forEach((b) => b.classList.remove("active"));
    syncCamera();
    paintBar();
  }
  function radiusOf(d) {
    let m = dimensions(d.type, d.variant, d.size);
    return m.r || Math.min(m.a[0], m.a[2]);
  }
  function allowed(a, ignore = []) {
    return a.every(
      (d) =>
        inside(d.x, d.z, 0.35) &&
        (d.deck ||
          prefs.free ||
          (terrain.wet(d.x, d.z) < 0.012 &&
            !items.some(
              (o) =>
                !ignore.includes(o) &&
                Math.hypot(o.mesh.position.x - d.x, o.mesh.position.z - d.z) <
                  (radiusOf(d) + radiusOf(o)) * 0.85,
            ))),
    );
  }
  function at(e) {
    let ground = hit(e, [terrain.mesh]);
    if (!ground) return null;
    if (prefs.snap && batch.length === 1) {
      let deck = hit(e, builder.root.children),
        r = deck?.object.userData.keys?.[deck.instanceId]?.r;
      if (r?.k === 1 && deck.distance < ground.distance) {
        let line = curve(r, 0, terrain),
          best = Infinity,
          res;
        for (let j = 0; j <= 220; j++) {
          let t = j / 220,
            p = line.at(t),
            x = deck.point.x - p.x,
            z = deck.point.z - p.z,
            dist = x * x + z * z;
          if (dist < best) {
            best = dist;
            res = {
              x: deck.point.x,
              z: deck.point.z,
              deck: {
                id: r.id,
                t,
                d: clamp(
                  x * Math.cos(p.yaw) - z * Math.sin(p.yaw),
                  -r.w / 2,
                  r.w / 2,
                ),
              },
            };
          }
        }
        return res;
      }
    }
    if (prefs.free && prefs.snap && batch.length === 1) {
      let list = items.filter(
        (o) => action !== "move" || !selection.includes(o),
      );
      let h = hit(
        e,
        list.map((o) => o.mesh),
      );
      if (h && h.distance < ground.distance) {
        let o = owner(h.object);
        if (o && !depends(o, selection))
          return {
            x: h.point.x,
            z: h.point.z,
            support: o.id,
            rise: h.point.y - o.mesh.position.y,
          };
      }
    }
    return { x: ground.point.x, z: ground.point.z };
  }
  function depends(o, a) {
    while (o) {
      if (a.includes(o)) return true;
      o = items.find((v) => v.id === o.support);
    }
    return false;
  }
  function owner(m) {
    while (m) {
      let o = items.find((o) => o.mesh === m);
      if (o) return o;
      m = m.parent;
    }
  }
  function planned(pos) {
    let c = centre(batch);
    return batch.map((d) => {
      let a = { ...d, x: d.x + pos.x - c.x, z: d.z + pos.z - c.z };
      if (
        batch.length === 1 ||
        !batch.some((t) => t.id != null && t.id === a.support)
      ) {
        a.deck = pos.deck;
        a.support = pos.support;
        a.rise = pos.rise;
      }
      return a;
    });
  }
  function renderDraft(pos) {
    if (!batch.length) return;
    previewPoint = pos;
    let a = planned(pos),
      valid = allowed(a, action === "move" ? selection : []);
    if (!preview) {
      preview = new T.Group();
      scene.add(preview);
      for (let d of a) {
        let g = model(d.type, d.variant);
        if (d.coating && prop(d.type))
          finishSurface(g, d.coating, d.seed, rainMix);
        g.traverse((m) => (m.castShadow = false));
        outline(g);
        preview.add(g);
      }
    }
    preview.visible = true;
    let done = new Set();
    function place(i) {
      if (done.has(i)) return;
      done.add(i);
      let d = a[i],
        m = preview.children[i],
        { p, q } = groundPose(d.type, d.x, d.z, d.rotation, d.size);
      poseExtra(d, p, q);
      let j = a.findIndex((v) => v.id != null && v.id === d.support);
      if (j >= 0) {
        place(j);
        p.y = preview.children[j].position.y + d.rise + (d.lift || 0);
      }
      m.position.copy(p);
      m.quaternion.copy(q);
      m.scale.setScalar(d.size);
      m.traverse((n) => {
        if (n.userData.edge) n.material = valid ? rim : red;
      });
    }
    a.forEach((_, i) => place(i));
  }
  function commit(pos) {
    let move = action === "move",
      a = planned(pos);
    if (!allowed(a, move ? selection : [])) {
      note(
        "Место занято или за краем сада. Для наложения включи свободный режим",
      );
      return;
    }
    if (
      !move &&
      slow >= 5 &&
      items.length >= 25 &&
      (renderer.info.render.triangles > 1600000 ||
        renderer.info.render.calls > 1400)
    ) {
      note("Высокая нагрузка. Уменьши качество или количество декора");
      return;
    }
    checkpoint(true);
    if (move) {
      change(selection, a);
      finish();
      select(selection);
      return;
    }
    let map = new Map(a.map((d, i) => [d.id, nextId + i]));
    let placed = a.map((d) => {
      let o = add(
        d.type,
        d.x,
        d.z,
        d.variant,
        false,
        d.rotation,
        true,
        d.size,
        d.seed,
      );
      for (let k of extra) o[k] = d[k];
      if (d.support != null && map.has(d.support))
        o.support = map.get(d.support);
      return o;
    });
    finish();
    if (!prefs.repeat) select(placed);
    else renderDraft(pos);
  }
  function change(list, a) {
    list.forEach((o, i) => {
      let d = a[i];
      if (o.variant !== d.variant) {
        const fresh = model(o.type, d.variant);
        if (prop(o.type)) {
          disposeProp(o.mesh);
          o.mesh.clear();
          o.mesh.add(...fresh.children.slice());
          o.mesh.userData = fresh.userData;
        } else
          o.mesh.children.forEach((m, j) => {
            if (fresh.children[j]?.material)
              m.material = fresh.children[j].material;
          });
      }
      if (o.size !== d.size) {
        if (o.contact) o.contactRadius *= d.size / o.size;
        o.body.collider(0).setShape(desc(o.type, d.variant, d.size).shape);
        o.body.collider(0).setTranslationWrtParent({
          x: 0,
          y: dimensions(o.type, d.variant, d.size).y,
          z: 0,
        });
      }
      Object.assign(o, d);
      o.mesh.position.set(d.x, 0, d.z);
    });
    syncAll();
    physicsDirty = true;
  }
  function begin(kind) {
    if (!selection.length || selection.some((o) => o.locked)) return;
    tip(kind, "Выбери новое место. Esc или × отменяет действие");
    batch = selection.map(data);
    draft = batch[0];
    action = kind;
    multi = false;
    stack = [];
    renderDraft(centre(batch));
    paintBar();
  }
  function erase() {
    if (!selection.length || selection.some((o) => o.locked)) return;
    checkpoint(true);
    drop(selection);
    select();
    queueSave();
  }
  let editBase;
  function adjust(k, val) {
    if (action === "place") {
      draft[k] = val;
      (memory[tool] ??= {})[k] = val;
      queueSave();
      if (k === "size") {
        placeSize = val;
        if ($("#plantSize")) $("#plantSize").value = val;
      }
      if (previewPoint) renderDraft(previewPoint);
      return;
    }
    if (!selection.length || selection.some((o) => o.locked)) return;
    if (!editBase) {
      checkpoint(true);
      editBase = selection.map(data);
    }
    let a = transform(editBase, k, val);
    if (
      a.some(
        (o) => o.size < 0.44999 || o.size > 1.80001 || !inside(o.x, o.z, 0.35),
      )
    )
      return;
    change(selection, a);
    queueSave();
  }
  function endAdjust() {
    editBase = null;
    paintBar();
  }
  function paintBar() {
    if (mode !== "build") return;
    $("#editbar")?.remove();
    let bar = el("div", $("#tools"));
    bar.id = "editbar";
    $("#tools").prepend(bar);
    let row = el("div", bar, "strip");
    if (work && !builder.d)
      btn(row, "Вернуться к черновику", "Черновик", () =>
        leave(() => {}, true),
      );
    const toggle = (k, t, l) =>
      btn(
        row,
        t,
        l,
        () => {
          prefs[k] = !prefs[k];
          queueSave();
          paintBar();
          if (k === "free")
            tip(
              k,
              "Наложение включается кнопкой ◇. Отключи привязку ⊥ для ручной высоты",
            );
        },
        prefs[k],
      );
    btn(
      row,
      "Выбрать предмет",
      "↖",
      () => select(),
      action === "select" && !multi,
    );
    toggle("free", "Свободное строительство", "◇");
    if (prefs.free) toggle("snap", "Привязка к поверхности", "⊥");
    toggle("repeat", "Непрерывная установка", "∞");
    btn(
      row,
      "Выбрать несколько",
      "⊕",
      () => {
        select(selection, [], !multi);
        tip("multi", "Нажимай на предметы по очереди. ✓ завершит выделение");
      },
      multi,
    );
    btn(
      row,
      "Выделить рамкой",
      "⛶",
      () => {
        select();
        action = "area";
        syncCamera();
        paintBar();
        tip("area", "Проведи по диагонали, чтобы выделить группу");
      },
      action === "area",
    );
    btn(
      row,
      "Кисть удаления",
      "⌫",
      () => {
        select();
        action = "erase";
        syncCamera();
        paintBar();
        tip("erase", "Проведи по декору. Отмена вернёт весь мазок");
      },
      action === "erase",
    );
    btn(row, "Свернуть каталог", collapsed ? "▴" : "▾", () => {
      collapsed = !collapsed;
      paintBar();
    });
    $("#tools").classList.toggle("fold", collapsed);
    let active = action === "place",
      group = selection.length > 1,
      locked = selection.some((o) => o.locked);
    $("#hint").textContent =
      {
        place: "Коснись места установки",
        move: "Выбери новое место",
        copy: "Выбери место для копии",
        area: "Выдели рамкой",
        erase: "Кисть удаления",
        delete: "Удаление",
        select: multi ? "Добавляй предметы к выделению" : "Коснись предмета",
      }[action] + (prefs.free ? " · Свободно" : "");
    if (action === "erase") {
      let f = el("select", row);
      f.add(new Option("Все категории", ""));
      for (let v of groups) f.add(new Option(v, v));
      f.value = filter;
      f.onchange = () => (filter = f.value);
      slider(
        bar,
        "Радиус",
        0.15,
        1.8,
        0.05,
        eraseRadius,
        (v) => (eraseRadius = v),
      );
      return;
    }
    if (["move", "copy"].includes(action)) {
      btn(row, "Отменить", "×", () => select(selection));
      return;
    }
    if (!active && !selection.length) return;
    let menu = el("div", bar, "strip");
    if (active)
      btn(
        menu,
        "Открыть каталог",
        "‹ " + (builds.find((a) => a[0] === tool)?.[1] || tool),
        () => {
          collapsed = false;
          paintBar();
        },
      );
    if (!locked)
      for (let [n, v] of [
        ["S", 0.7],
        ["M", 1],
        ["L", 1.35],
      ])
        btn(menu, "Размер " + n, n, () => {
          adjust("size", v);
          endAdjust();
        });
    if (active) {
      btn(menu, "Установить", "✓", () => {
        if (previewPoint) commit(previewPoint);
      });
      btn(menu, "Отмена", "×", () => select());
    }
    if (active)
      btn(menu, "Забыть параметры", "Сброс", () => {
        delete memory[tool];
        placeSize = 1;
        variant = builds.find((b) => b[0] === tool)?.[2] || 0;
        choose();
        updateBonsaiPalette();
        queueSave();
      });
    if (!active) {
      if (multi) btn(menu, "Завершить выделение", "✓", () => select(selection));
      if (group)
        btn(menu, "Разъединить группу", "◇ " + selection.length + " ×", () =>
          select(),
        );
      if (stack.length > 1) {
        let list = el("select", menu);
        list.setAttribute("aria-label", "Перекрытые предметы");
        stack.forEach((o, i) =>
          list.add(
            new Option(
              (builds.find((b) => b[0] === o.type)?.[1] || o.type) +
                " №" +
                o.id,
              i,
              false,
              o === selection[0],
            ),
          ),
        );
        list.onchange = () => select([stack[list.value]], stack);
      }
      btn(
        menu,
        locked ? "Разблокировать" : "Заблокировать",
        locked ? "🔒" : "🔓",
        () => {
          checkpoint(true);
          selection.forEach((o) => (o.locked = !locked));
          queueSave();
          paintBar();
          tip("lock", "Замок защищает от перемещения и удаления");
        },
      );
      if (locked) return;
    }
    const source = active ? draft : selection[0];
    if (!active && selection.some((o) => hasColor(o.type))) {
      for (let i = 0; i < 4; i++) {
        let b = btn(menu, "Палитра " + (i + 1), "", () => {
          checkpoint(true);
          change(
            selection,
            selection.map((o) => ({
              ...data(o),
              variant: hasColor(o.type) ? i : o.variant,
            })),
          );
          finish();
          paintBar();
        });
        b.style.borderRadius = "50%";
        b.style.background = paletteFor(
          selection.find((o) => hasColor(o.type)).type,
        )[i];
      }
    }
    if (!group && prop(source.type)) materials(bar, source, active);
    let details = el("details", bar);
    details.open = opened;
    el("summary", details).textContent = group
      ? "Настроить группу"
      : "Размер и поворот";
    details.ontoggle = () => {
      if (details.isConnected) opened = details.open;
    };
    menu = el("div", details, "strip");
    let sliders = el("div", details, "sliders");
    let fields = [
      ["size", "Размер", 0.45, 1.8, 0.01, 1],
      ["rotation", "Поворот", -180, 180, 1, 0],
    ];
    if (prefs.free) {
      fields.push(["lift", "Высота", -2, 4, 0.01, 0]);
      if (!group)
        fields.push(
          ["tx", "Наклон X", -45, 45, 1, 0],
          ["tz", "Наклон Z", -45, 45, 1, 0],
        );
    }
    for (let [k, name, min, max, step, v] of fields) {
      let unit = step === 1 ? Math.PI / 180 : 1;
      let val = group ? v : (source[k] ?? v) / unit;
      if (k === "rotation") val = ((val + 540) % 360) - 180;
      slider(sliders, name, min, max, step, val, (n) => adjust(k, n * unit));
      let input = sliders.lastChild.querySelector("input");
      input.onchange = endAdjust;
      input.setAttribute("aria-label", name);
      if (!group)
        btn(menu, "Сбросить " + name, "↺ " + name, () => {
          adjust(k, v);
          endAdjust();
        });
    }
    if (!group)
      btn(menu, "Сбросить всё", "↺ Всё", () => {
        for (let [k, v] of Object.entries({
          size: 1,
          rotation: 0,
          lift: 0,
          tx: 0,
          tz: 0,
        }))
          adjust(k, v);
        endAdjust();
      });
  }
  let opened = false;
  const handles = el("div", document.body, "handles"),
    rect = el("div", document.body, "marquee");
  handles.hidden = rect.hidden = true;
  for (let [k, label, name] of [
    ["size", "⤢", "Размер"],
    ["rotation", "⟳", "Поворот"],
    ["lift", "↕", "Высота"],
    ["tx", "∠", "Наклон"],
  ]) {
    let b = btn(handles, name, label, () => {});
    b.dataset.key = k;
    b.onpointerdown = (e) => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      let val =
        selection.length > 1 ? (k === "size" ? 1 : 0) : selection[0]?.[k] || 0;
      drag = { val, x: e.clientX, y: e.clientY };
    };
    b.onpointermove = (e) => {
      if (!drag) return;
      const d = e.clientX - drag.x + drag.y - e.clientY;
      adjust(
        k,
        clamp(
          drag.val + d * (k === "rotation" ? 0.02 : 0.01),
          k === "size" ? 0.45 : k === "tx" ? -0.785 : -3.14,
          k === "size" ? 1.8 : k === "tx" ? 0.785 : 3.14,
        ),
      );
    };
    b.onlostpointercapture = () => {
      drag = null;
      endAdjust();
    };
  }
  const mini = el("div", document.body, "mini6");
  mini.hidden = true;
  for (let [n, l, f] of [
    ["Переместить", "✥", () => begin("move")],
    ["Поворот", "↻", () => showField("Поворот")],
    ["Размер", "⤢", () => showField("Размер")],
    [
      "Цвет и материал",
      "◉",
      () => {
        let d = $("#editbar details");
        if (d) d.open = true;
        $("#editbar .strip:nth-child(2)")?.scrollTo(500, 0);
      },
    ],
    ["Копия", "⧉", () => begin("copy")],
    ["Удалить", "⌫", erase],
  ])
    btn(mini, n, l, f);
  document.addEventListener("click", (e) => {
    if (e.target.closest("button")) navigator.vibrate?.(6);
  });
  let markers = [];
  let routeMarks = [];
  function routeHandles() {
    let r = builder.d;
    let defs =
      !r || r.locked || r.points.length < 2 || camEdit
        ? []
        : r.k === 1
          ? [
              ["length", "↔"],
              ["h", "↕"],
              ["bend", "⌒"],
            ]
          : [[r.k === 2 || r.k === 3 ? "h" : "w", r.k ? "↕" : "↔"]];
    while (routeMarks.length > defs.length) routeMarks.pop().remove();
    if (!defs.length) return;
    let pt = curve(r, Math.min(builder.part, r.points.length - 2), terrain).at(
      0.5,
    );
    pt.y += r.k >= 2 ? r.h : 0.15;
    pt.project(camera);
    defs.forEach(([key, label], i) => {
      let b = (routeMarks[i] ??= btn(document.body, "", label, () => {}));
      if (b.pid != null && b.hasPointerCapture(b.pid)) return;
      b.className = "routeKnob";
      b.textContent = label;
      b.title = { h: "Высота", w: "Ширина", bend: "Изгиб", length: "Длина" }[
        key
      ];
      b.setAttribute("aria-label", b.title);
      b.style.left =
        clamp(
          ((pt.x + 1) * innerWidth) / 2 + 45 * (i - (defs.length - 1) / 2),
          25,
          innerWidth - 25,
        ) + "px";
      b.style.top =
        clamp(((1 - pt.y) * innerHeight) / 2 - 55, 90, innerHeight - 65) + "px";
      b.onpointerdown = (e) => {
        let start = e.clientX - e.clientY,
          v = r[key],
          [[x, z], [u, w]] = r.points,
          l = Math.hypot(u - x, w - z);
        b.pid = e.pointerId;
        b.setPointerCapture(b.pid);
        b.onpointermove = (a) => {
          if (!b.hasPointerCapture(a.pointerId) || builder.d !== r) return;
          let d = (a.clientX - a.clientY - start) * 0.008;
          if (key === "length") {
            let f = clamp(l + d * 2, 0.32, 12) / Math.max(0.001, l);
            r.points[1] = [x + (u - x) * f, z + (w - z) * f];
          } else
            r[key] = clamp(
              v + d,
              key === "bend" ? -2 : key === "w" ? 0.28 : r.k >= 2 ? 0.32 : 0,
              key === "bend" ? 2 : 1.8,
            );
          builder.draw();
        };
        b.onlostpointercapture = () => {
          b.onpointermove = null;
          if (r === builder.d) builder.ui();
        };
      };
    });
  }
  function project(o) {
    let v = o.mesh.position.clone().project(camera);
    return {
      x: ((1 + v.x) * innerWidth) / 2,
      y: ((1 - v.y) * innerHeight) / 2,
    };
  }
  function tickEditor(now) {
    let lights = night
      ? items
          .concat(
            builder.lights.map((position, i) => ({
              id: "l" + i,
              mesh: {
                position,
                userData: {
                  bulb: { getWorldPosition: (v) => v.copy(position) },
                },
              },
            })),
          )
          .filter((o) => o.mesh.userData.bulb)
          .sort(
            (a, b) =>
              a.mesh.position.distanceToSquared(controls.target) -
              b.mesh.position.distanceToSquared(controls.target),
          )
      : [];
    lamps.forEach((l, i) => {
      l.visible = night && lights.length > 0;
      let o = lights[i],
        active = o && i < budget;
      if (active && l.userData.id !== o.id && l.intensity > 0.1) active = false;
      if (active) {
        l.position.copy(o.mesh.userData.bulb.getWorldPosition(new T.Vector3()));
        l.userData.id = o.id;
      }
      l.intensity +=
        ((active
          ? (o.type === "candles" ? 1.25 : 8) * design.settings.glow
          : 0) -
          l.intensity) *
        0.2;
    });
    handles.hidden =
      mode !== "build" ||
      action !== "select" ||
      !selection.length ||
      selection.some((o) => o.locked) ||
      $("footer").hidden;
    mini.hidden = handles.hidden || builder.d != null;
    if (!handles.hidden && !drag) {
      let { x, z: y } = centre(
        selection.map((o) => {
          let p = project(o);
          return { x: p.x, z: p.y };
        }),
      );
      mini.style.left = clamp(x, 125, innerWidth - 125) + "px";
      mini.style.top = clamp(y - 117, 80, innerHeight - 105) + "px";
      handles.style.left = x + "px";
      handles.style.top = y + "px";
      for (let b of handles.children)
        b.hidden =
          (!prefs.free && ["tx", "lift"].includes(b.dataset.key)) ||
          (selection.length > 1 && b.dataset.key === "tx");
    }
    while (markers.length > selection.length) markers.pop().remove();
    selection.forEach((o, i) => {
      let b = (markers[i] ??= el("div", document.body, "pin")),
        p = project(o);
      b.style.left = p.x + "px";
      b.style.top = p.y + "px";
      b.hidden = $("footer").hidden;
    });
  }
  function scrub(e) {
    let h = hit(e, [terrain.mesh]);
    if (!h) return;
    let { x, z } = h.point;
    let prev = brushStart || { x, z };
    brushStart = { x, z };
    let dx = x - prev.x,
      dz = z - prev.z;
    let a = items.filter((o) => {
      let p = o.mesh.position,
        t = clamp(
          ((p.x - prev.x) * dx + (p.z - prev.z) * dz) /
            (dx * dx + dz * dz || 1),
          0,
          1,
        );
      return (
        !o.locked &&
        (!filter || classify(o) === filter) &&
        Math.hypot(p.x - prev.x - t * dx, p.z - prev.z - t * dz) < eraseRadius
      );
    });
    if (a.length) {
      if (!press.targets) press.targets = new Set();
      for (let o of a) press.targets.add(o);
      previewRemoval(press.targets);
      press.changed = true;
    }
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (mode !== "build" || camEdit || e.button !== 0) return;
    if (!e.isPrimary) {
      press = null;
      return;
    }
    press = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    if (action === "erase") {
      brushStart = null;
      scrub(e);
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (mode !== "build" || camEdit) return;
    if (press) {
      if (Math.hypot(press.x - e.clientX, press.y - e.clientY) > 5)
        press.moved = true;
      if (action === "area") {
        rect.hidden = false;
        Object.assign(rect.style, {
          left: Math.min(press.x, e.clientX) + "px",
          top: Math.min(press.y, e.clientY) + "px",
          width: Math.abs(press.x - e.clientX) + "px",
          height: Math.abs(press.y - e.clientY) + "px",
        });
      }
      if (action === "erase") scrub(e);
      return;
    }
    if (action === "erase") {
      let r = radius;
      radius = eraseRadius;
      mode = "land";
      previewAt(e);
      mode = "build";
      radius = r;
    }
    if (action !== "delete" && batch.length && !e.buttons) {
      let pos = at(e);
      if (pos) renderDraft(pos);
      else if (preview) preview.visible = false;
    }
  });
  canvas.addEventListener("pointercancel", () => {
    clearRemove();
    press = null;
    rect.hidden = true;
    queueSave();
  });
  canvas.addEventListener("pointerup", (e) => {
    if (!press || mode !== "build" || camEdit) return;
    let p = press;
    clearRemove();
    press = null;
    rect.hidden = true;
    if (action === "erase") {
      clearRemove();
      if (p.targets?.size) {
        checkpoint(true);
        drop([...p.targets]);
      }
      queueSave();
      return;
    }
    if (action === "area") {
      select(
        items.filter((o) => {
          let { x, y } = project(o);
          return (
            !o.locked &&
            (p.x - x) * (e.clientX - x) <= 0 &&
            (p.y - y) * (e.clientY - y) <= 0
          );
        }),
      );
      return;
    }
    if (p.moved || Math.hypot(p.x - e.clientX, p.y - e.clientY) > 6) return;
    if (builder.d) {
      builder.click(e);
      return;
    }
    if (batch.length && action !== "delete" && !e.shiftKey) {
      let pos = at(e);
      if (pos) commit(pos);
      return;
    }
    let models = items.map((o) => o.mesh);
    hit(e, models);
    let hits = [
      ...new Set(
        ray
          .intersectObjects(models, true)
          .map((h) => owner(h.object))
          .filter(Boolean),
      ),
    ];
    if (
      !hits.length &&
      ["select", "delete"].includes(action) &&
      !work &&
      builder.click(e)
    ) {
      let remove = action === "delete";
      select();
      if (remove && !builder.d.locked) {
        builder.env.commit(builder.d, true);
        builder.close();
      }
      return;
    }
    if (!hits.length) {
      if (!multi) select();
      return;
    }
    let o = hits[0];
    if (action === "pipette") {
      select([o]);
      begin("copy");
      return;
    }
    if (action === "delete") {
      if (!o.locked) {
        checkpoint(true);
        drop([o]);
        queueSave();
      }
      return;
    }
    if (multi || e.shiftKey) {
      if (o.locked || selection.some((v) => v.locked))
        return note("Сначала сними блокировку");
      select(
        selection.includes(o)
          ? selection.filter((t) => t !== o)
          : [...selection, o],
        [],
        multi,
      );
    } else select([hits[(hits.indexOf(selection[0]) + 1) % hits.length]], hits);
  });
  addEventListener("keydown", (e) => {
    if (document.querySelector("dialog[open]")) return;
    if (!started || e.target.matches("input,textarea,select") || e.repeat)
      return;
    if ((e.metaKey || e.ctrlKey) && e.code === "KeyZ") {
      e.preventDefault();
      history(e.shiftKey ? "redo" : "undo");
      return;
    }
    if (mode !== "build" || cleanup.open) return;
    if (e.key === "Escape") {
      if (builder.d) return leave();
      select();
    }
    if (builder.d) {
      if (e.key === "Enter")
        builder.panel.querySelector("button.active")?.click();
      return;
    }
    if (e.key === "Enter" && action === "place" && previewPoint) {
      e.preventDefault();
      commit(previewPoint);
      return;
    }
    if (!e.metaKey && !e.ctrlKey)
      document.querySelector('#rail [data-key="' + e.code + '"]')?.click();
    if (e.metaKey && e.code === "KeyD") {
      e.preventDefault();
      begin("copy");
    }
    if (["Delete", "Backspace"].includes(e.key)) {
      e.preventDefault();
      erase();
    }
  });
  let monitor = el("details", $("footer"), "monitor");
  el("summary", monitor).textContent = "Настройки и резервная копия";
  let options = el("div", monitor, "strip"),
    auto = el("label", options),
    check = el("input", auto);
  check.type = "checkbox";
  auto.append("Автооптимизация");
  monitor.ontoggle = () => (check.checked = prefs.auto);
  check.onchange = () => {
    prefs.auto = check.checked;
    queueSave();
  };
  let info = el("div", monitor);
  let lastFrame = 0,
    peak = 0;
  function stats(now, frames, start) {
    let fps = (frames * 1000) / (now - start);
    let light = mode === "build" && prefs.work === 2,
      auto = prefs.auto && !(mode === "build" && prefs.work === 1);
    pressure = light
      ? 3
      : auto
        ? clamp(pressure + (fps < 39 ? 1 : fps > 51 ? -1 : 0), 0, 3)
        : 0;
    for (let m of scene.children)
      if (m.isPoints && m.geometry.attributes.position.count === 98)
        m.geometry.setDrawRange(0, 98 - pressure * 18);
    let ratio =
      Math.min(devicePixelRatio, [1, 1.35, 1.8, 2.25][quality]) *
      (1 -
        pressure *
          (prefs.energy && matchMedia("(pointer:coarse)").matches
            ? 0.14
            : 0.1));
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    if (frames > 2) lowFPS = Math.min(lowFPS, fps);

    slow = fps < 18 ? slow + 1 : 0;
    budget = prefs.auto && fps < 38 ? 2 : 4;
    const { render, memory } = renderer.info;
    info.textContent = [
      Math.round(fps) + " FPS",
      ((now - start) / frames).toFixed(1) + " мс",
      "пик " + Math.round(peak) + " мс",
      "Мин " + (isFinite(lowFPS) ? Math.round(lowFPS) : "—"),
      builder.list.length + " конструкций",
      $("#quality").title,
      "×" + renderer.getPixelRatio().toFixed(2),
      navigator.onLine ? "Онлайн" : "Офлайн",
      items.length + " объектов",
      render.triangles + " △",
      render.calls + " вызовов",
      memory.textures + " текстур",
      memory.geometries + " геометрий",
      new Set(
        items.flatMap((o) => {
          let a = [];
          o.mesh.traverse((m) => {
            if (m.material) a.push(m.material);
          });
          return a;
        }),
      ).size + " материалов декора",
      lamps.filter((l) => l.intensity > 0.1).length + " фонарей",
      prefs.auto ? "Авто · до " + budget : "Вручную",
      performance.memory
        ? Math.round(performance.memory.usedJSHeapSize / 1048576) + " МБ JS"
        : "",
    ].join(" · ");
    peak = 0;
  }
  btn(options, "Скачать резервную копию", "↓ Скачать", () => {
    let a = document.createElement("a");
    a.download = "Garden-0.6.1.json";
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(snapshot())], { type: "application/json" }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  });
  let file = el("input", options);
  file.type = "file";
  file.accept = ".json";
  file.hidden = true;
  btn(options, "Восстановить сад", "↑ Открыть", () => file.click());
  file.onchange = async () => {
    let old;
    if (builder.d) {
      file.value = "";
      return leave();
    }
    try {
      let s = JSON.parse(await file.files[0].text());
      validate(
        s,
        N,
        builds
          .map((a) => a[0])
          .filter((t) => t !== "delete")
          .concat(aquaticDecor),
      );
      if (!confirm("Заменить текущий сад из резервной копии?")) return;
      old = snapshot();
      await save(old, "before-import-043");
      loadSnapshot(s);
      cat.restore(s.pet);
      memory = s.memory || {};
      storeWork(s.work?.route);
      if (work)
        Object.assign(work, {
          index: s.work.index || 0,
          part: s.work.part || 0,
        });
      setMode("view");
      await save(snapshot());
      undo = [];
      redo = [];
      if (work) leave(() => {}, true);
      note("Сад восстановлен");
    } catch {
      if (old) {
        loadSnapshot(old);
        cat.restore(old.pet);
        memory = old.memory;
        storeWork(old.work?.route);
        setMode("view");
        queueSave();
      }
      note("Не удалось восстановить копию. Сад сохранён");
    } finally {
      file.value = "";
    }
  };

  let batchDirty = true;
  const bins = new Map();
  function batchRocks() {
    batchDirty = false;
    const groups = new Map();
    for (let o of items)
      if (o.type === "rock") {
        let m = o.mesh.children[0];
        if (o.mesh.children.length !== 1 || !m?.isMesh) continue;
        if (!groups.has(m.geometry)) groups.set(m.geometry, []);
        groups.get(m.geometry).push(m);
      }
    for (let b of bins.values()) b.visible = false;
    for (let [geo, meshes] of groups) {
      const use = meshes.length >= 4;
      for (let m of meshes) m.visible = !use;
      if (!use) continue;
      let b = bins.get(geo);
      if (!b || b.instanceMatrix.count < meshes.length) {
        if (b) {
          scene.remove(b);
          b.dispose();
        }
        b = new T.InstancedMesh(
          geo,
          meshes[0].material,
          2 ** Math.ceil(Math.log2(meshes.length)),
        );
        b.castShadow = b.receiveShadow = true;
        b.frustumCulled = false;
        scene.add(b);
        bins.set(geo, b);
      }
      b.visible = true;
      b.count = meshes.length;
      meshes.forEach((m, i) => {
        m.updateWorldMatrix(true, false);
        b.setMatrixAt(i, m.matrixWorld);
      });
      b.instanceMatrix.needsUpdate = true;
    }
  }
  let rainMix = 0,
    pressure = 0,
    lowFPS = Infinity,
    filter = "",
    overlays = [];
  const groups = [
    "Растения и деревья",
    "Камни",
    "Мебель",
    "Архитектура",
    "Освещение",
    "Дорожки",
    "Мосты",
    "Ограждения",
    "Водные обитатели и растения",
  ];
  function classify(o) {
    let c = categoryOf(o.type);
    return groups[
      aquaticDecor.includes(o.type)
        ? 8
        : isPlant(o.type)
          ? 0
          : o.type === "rock"
            ? 1
            : c === "Котику" || c === "Мебель" || c === "Уютные мелочи"
              ? 2
              : ["Свет", "Освещение"].includes(c)
                ? 4
                : c === "Дорожки"
                  ? 5
                  : c === "Мостики"
                    ? 6
                    : c === "Ограждения"
                      ? 7
                      : 3
    ];
  }
  function clearRemove() {
    for (let m of overlays) {
      m.removeFromParent();
      m.dispose();
    }
    overlays = [];
  }
  function previewRemoval(objects) {
    clearRemove();
    for (let o of objects) {
      let m = new T.Box3Helper(new T.Box3().setFromObject(o.mesh), 0xd94836);
      scene.add(m);
      overlays.push(m);
    }
  }
  function dependents(a) {
    let ids = new Set(a.map((o) => o.id)),
      more = [];
    for (let j = 0; j <= items.length; j++) {
      let children = items.filter(
        (o) => !ids.has(o.id) && ids.has(o.support) && !o.locked,
      );
      if (!children.length) break;
      for (let o of children) {
        ids.add(o.id);
        more.push(o);
      }
    }
    if (
      more.length &&
      confirm(
        "Удалить и предметы сверху (" +
          more.length +
          ")? Отмена оставит их в саду.",
      )
    )
      return a.concat(more);
    for (let o of items)
      if (a.some((x) => x.id === o.support) && !o.locked) {
        o.support = null;
        o.lift = 0;
        syncItem(o);
      }
    return a;
  }
  const builder = new Builder(scene, {
    hit,
    leave,
    changed: storeWork,
    preset: (k) => memory["route" + k] || {},
    terrain: () => terrain,
    note,
    commit(r, remove) {
      checkpoint();
      if (remove) {
        let children = items.filter((o) => o.deck?.id === r.id && !o.locked);
        if (
          children.length &&
          confirm("Удалить декор на мосту? Отмена перенесёт его на землю.")
        )
          drop(children);
        for (let o of items)
          if (o.deck?.id === r.id) {
            if (o.locked) detach(o);
            o.deck = null;
          }
        builder.list = builder.list.filter((a) => a.id !== r.id);
      } else {
        let j = builder.list.findIndex((a) => a.id === r.id);
        if (j < 0) builder.list.push(r);
        else builder.list[j] = r;
      }
      const {
        parts,
        points,
        id,
        seed,
        locked,
        closed,
        open,
        length,
        ...options
      } = r;
      memory["route" + r.k] = options;
      finish();
      work = null;
      save(snapshot())
        .then(() => {
          if (!work) storeWork(null);
        })
        .catch(() => note("Сад не сохранён. Черновик оставлен"));
    },
  });
  function catalogUI() {
    let root = $("#tools"),
      bar = root.querySelector(".categories:not(#bonsaiPalette)"),
      row = root.querySelector(".toolrow");
    let top = el("div", root, "strip shelf");
    bar.before(top);
    btn(top, "Очистка сада", "Очистка", () => cleanup.showModal());
    let choice = el("select", top);
    choice.setAttribute("aria-label", "Конструкторы");
    for (let a of ["＋ Конструкторы", "Дорожка", "Мост", "Ограда", "Вход"])
      choice.add(new Option(a));
    choice.onchange = () => {
      let k = choice.selectedIndex - 1;
      if (k < 0) return;
      if (work) {
        choice.selectedIndex = 0;
        return leave(() => {}, true);
      }
      select();
      builder.move = false;
      builder.start(k);
      choice.selectedIndex = 0;
      note("Поставь точки на земле и нажми «Готово»");
    };
    let search = el("input", top);
    search.type = "search";
    search.placeholder = "Найти в саду";
    let fav = false;
    let star = btn(top, "Избранное", "☆", () => {
      fav = !fav;
      star.textContent = fav ? "★" : "☆";
      filterRow();
    });
    btn(top, "В избранное или убрать", "± ★", () => {
      let a = row.querySelector(".active");
      if (!a && selection.length === 1)
        a = row.querySelector('[data-tool="' + selection[0].type + '"]');
      if (!a) return note("Выбери модель в каталоге");
      let id = a.dataset.tool;
      prefs.favorites = prefs.favorites.includes(id)
        ? prefs.favorites.filter((x) => x !== id)
        : [...prefs.favorites, id];
      note(
        prefs.favorites.includes(id)
          ? "Добавлено в избранное"
          : "Убрано из избранного",
      );
      filterRow();
      queueSave();
    });
    let sz = el("input", top);
    sz.type = "range";
    sz.min = 1;
    sz.max = 3;
    sz.value = localStorage.getItem("gardenRows") || 1;
    sz.title = "Высота каталога";
    sz.oninput = () => {
      row.style.setProperty("--rows", sz.value);
      localStorage.setItem("gardenRows", sz.value);
    };
    sz.oninput();
    let token = 0;
    function filterRow() {
      let visible = [...row.children].filter((b) => {
        let id = b.dataset.tool;
        b.hidden =
          id === "delete" ||
          (fav && !prefs.favorites.includes(id)) ||
          (!fav &&
            !search.value &&
            category !== "Все" &&
            categoryOf(id) !== category) ||
          !b.title.toLowerCase().includes(search.value.toLowerCase());
        return !b.hidden;
      });
      let ticket = ++token;
      function page() {
        if (!row.isConnected || ticket !== token) return;
        let a = visible.splice(0, 8),
          set = new Set(
            a.map((b) => b.dataset.tool).filter((id) => !thumbs[id]),
          );
        if (set.size) createThumbs((id) => set.has(id));
        for (let b of a)
          if (!b.querySelector("img") && thumbs[b.dataset.tool]) {
            b.querySelector("svg")?.remove();
            let im = new Image();
            im.src = thumbs[b.dataset.tool];
            b.prepend(im);
          }
        if (visible.length) setTimeout(page, 130);
      }
      setTimeout(page, 20);
    }
    search.oninput = filterRow;
    let menu = el("select", bar);
    menu.setAttribute("aria-label", "Разделы каталога");
    for (let b of [...bar.querySelectorAll("button")]) {
      let name = b.textContent;
      menu.add(new Option(name, name, false, category === name));
      b.onclick = () => {
        if (name === "Водоём") return setMode("water");
        category = name;
        menu.value = name;
        search.value = "";
        fav = false;
        star.textContent = "☆";
        bar
          .querySelectorAll("button")
          .forEach((x) => x.classList.toggle("active", x === b));
        filterRow();
      };
    }
    menu.onchange = () =>
      bar.querySelectorAll("button")[menu.selectedIndex].click();
    top.prepend(menu);
    top.prepend(choice);
    filterRow();
  }
  function materials(parent, o, active) {
    let d = el("details", parent);
    el("summary", d).textContent = "Материалы";
    let row = el("div", d, "strip");
    let edit = (key, value) => {
      if (!active) checkpoint(true);
      o.coating = { ...o.coating, [key]: value };
      if (active) {
        (memory[tool] ??= {}).coating = o.coating;
        refreshPreview();
      } else finishSurface(o.mesh, o.coating, o.seed, rainMix);
      queueSave();
    };
    const sampleModel = active ? craft(o.type, o.variant) : o.mesh;
    for (let [key, arr] of [
      ["wood", ["Кедр", "Орех", "Ясень"]],
      ["stone", ["Скала", "Гладкий камень"]],
      ["cloth", ["Лён", "Хлопок", "Бархат", "Сэйгайха"]],
    ]) {
      if (!sampleModel.children.some((m) => m.material?.name === key)) continue;
      const sample = el("img", row);
      sample.width = 34;
      sample.height = 30;
      sample.src = surface(key).map.image.toDataURL();
      sample.style.borderRadius = "8px";
      let s = el("select", row);
      arr.forEach((v, i) => s.add(new Option(v, i)));
      s.selectedIndex = o.coating?.[key] || 0;
      s.onchange = () => edit(key, +s.value);
    }
    if (active) disposeProp(sampleModel);
    for (let color of ["#fffaf0", "#c49670", "#92ac94", "#b97478"]) {
      let chip = btn(row, "Оттенок " + color, "", () => edit("tint", color));
      chip.style.background = color;
      chip.style.minWidth = "28px";
    }
    let tint = el("input", row);
    tint.type = "color";
    tint.value = o.coating?.tint || "#ffffff";
    tint.onchange = () => edit("tint", tint.value);
    for (let [key, t] of [
      ["age", "Возраст"],
      ["wet", "Влажность"],
    ]) {
      let l = el("label", row);
      l.append(t);
      let s = el("input", l);
      s.type = "range";
      s.value = o.coating?.[key] || 0;
      s.onchange = () => edit(key, +s.value);
    }
    btn(row, "Исходный материал", "Сбросить", () => {
      if (!active) checkpoint(true);
      o.coating = null;
      if (active) {
        (memory[tool] ??= {}).coating = null;
        refreshPreview();
        queueSave();
        paintBar();
        return;
      }
      finish();
      paintBar();
    });
  }
  let rail = el("div", document.body);
  rail.id = "rail";
  for (let [name, label, key, fn] of [
    ["Выбор", "↖", "KeyV", () => select()],
    ["Переместить", "✥", "KeyM", () => begin("move")],
    ["Поворот", "↻", "KeyR", () => showField("Поворот")],
    ["Размер", "⤢", "KeyS", () => showField("Размер")],
    ["Копировать", "⧉", "KeyC", () => begin("copy")],
    [
      "Пипетка",
      "pick",
      "KeyI",
      () => {
        select();
        action = "pipette";
        note("Коснись образца");
      },
    ],
    [
      "Удаление",
      "⌫",
      "KeyX",
      () => {
        select();
        action = "delete";
        paintBar();
      },
    ],
    ["Очистить сад", "⋯", "KeyB", () => cleanup.showModal()],
  ]) {
    btn(rail, name + " · " + key.slice(-1), label, fn).dataset.key = key;
  }
  function showField(name) {
    let a = $('#editbar [aria-label="' + name + '"]');
    if (!a) return note("Выбери предмет");
    a.closest("details").open = true;
    a.focus();
  }
  let settings = el("button", $(".top"));
  settings.textContent = "⚙";
  settings.title = "Настройки";
  settings.onclick = () => {
    monitor.open = !monitor.open;
  };
  document.body.append(monitor);
  let grades = el("select", monitor);
  ["Низкое", "Среднее", "Высокое", "Ультра"].forEach((v) =>
    grades.add(new Option(v)),
  );
  grades.onchange = () => {
    quality = grades.selectedIndex;
    applyQuality();
    queueSave();
  };
  let workSelect = el("select", monitor);
  ["Строительство · авто", "Полное качество", "Облегчённое"].forEach((v) =>
    workSelect.add(new Option(v)),
  );
  workSelect.onchange = () => {
    prefs.work = workSelect.selectedIndex;
    queueSave();
  };
  let power = el("label", monitor),
    eco = el("input", power);
  eco.type = "checkbox";
  power.append("Экономия на телефоне");
  eco.onchange = () => {
    prefs.energy = eco.checked;
    queueSave();
  };
  monitor.ontoggle = () => {
    grades.selectedIndex = quality;
    check.checked = prefs.auto;
    eco.checked = prefs.energy;
    workSelect.selectedIndex = prefs.work;
  };
  function download(name, obj) {
    if (!obj) return note("Копии пока нет");
    let a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(obj, null, 1)], { type: "application/json" }),
    );
    a.download = name + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  btn(monitor, "Диагностика", "↓ Отчёт", () =>
    download("Garden-051", {
      version: "0.6.1",
      diagnostics: info.textContent,
      screen: [innerWidth, innerHeight],
      browser: navigator.userAgent,
    }),
  );
  btn(monitor, "Копия до очистки", "↓ До очистки", async () =>
    download("Garden-backup", await load("before-clean-051")),
  );
  btn(monitor, "Очистка", "Очистить сад", () => cleanup.showModal());
  let cleanup = el("dialog", document.body);
  cleanup.id = "cleanup";
  el("h3", cleanup).textContent = "Очистка сада";
  let what = el("select", cleanup);
  let targets = [
    ...groups,
    "Весь декор",
    "Осушить водоёмы",
    "Осушить и засыпать",
    "Стереть узоры",
    "Сбросить покрытия",
    "Выровнять землю",
    "Исходный рельеф",
    "Пустой участок",
  ];
  targets.forEach((t, i) => what.add(new Option(t, i)));
  what.value = 9;
  let descClean = el("p", cleanup);
  let keep = el("label", cleanup),
    keepDesign = el("input", keep);
  keepDesign.type = "checkbox";
  keepDesign.checked = true;
  keep.append("Сохранить оформление и настройки");
  function cleanPlan() {
    let k = +what.value,
      all = k === 16,
      arr = items.filter(
        (o) => all || (!o.locked && (k === 9 || classify(o) === targets[k])),
      ),
      routes = builder.list.filter(
        (r) => all || (!r.locked && (k === 9 || [5, 6, 7, 7][r.k] === k)),
      );
    keep.hidden = !all;
    let ponds = living.state.ponds;
    descClean.textContent =
      (all
        ? "Сброс удалит даже закреплённые предметы. "
        : "Закреплённое останется. ") +
      arr.length +
      " предметов · " +
      routes.length +
      " конструкций" +
      ([8, 10, 11, 16].includes(k) ? " · водоёмов " + ponds.length : "") +
      ". Перед очисткой сохраним копию.";
    return { k, all, arr, routes };
  }
  what.onchange = cleanPlan;
  new MutationObserver(cleanPlan).observe(cleanup, {
    attributes: true,
    attributeFilter: ["open"],
  });
  btn(cleanup, "Закрыть", "Отмена", () => cleanup.close());
  btn(
    cleanup,
    "Подтвердить очистку",
    "Очистить",
    async () => {
      let { k, all, arr, routes } = cleanPlan(),
        old = snapshot();
      try {
        await save(old, "before-clean-051");
      } catch {
        return alert("Копию сохранить не удалось. Сад не изменён.");
      }
      checkpoint();
      if (all) {
        undo.at(-1).resetAll = true;
        let a = undo.slice();
        builder.load();
        initial(true);
        undo = a;
        if (!keepDesign.checked) {
          design.load();
          night = false;
          quality = 1;
          Object.assign(prefs, structuredClone(defaults));
          wind.value = 0.45;
          $("#wind").value = 0.45;
          density = densitiesOf();
          radius = 0.75;
          strength = 0.025;
          soft = 0.7;
          applyQuality();
          applyLight();
        }
      } else {
        let more = items.filter(
          (o) => routes.some((r) => r.id === o.deck?.id) && !arr.includes(o),
        );
        if (
          more.length &&
          confirm("Удалить и декор сверху? Отмена оставит его.")
        )
          arr.push(...more.filter((o) => !o.locked));
        more.forEach((o) => {
          if (o.locked) detach(o);
          o.deck = null;
        });
        drop(arr);
        builder.list = builder.list.filter((a) => !routes.includes(a));
        let w = living.state;
        if (k === 8) {
          for (let v of w.reserve) {
            v.fish = [];
            v.decor = [];
          }
          for (let p of w.ponds) {
            p.decor = [];
            p.fish = [];
          }
        }
        if (k === 10 || k === 11) {
          for (let p of w.ponds) {
            archive(w, p);
            if (k === 11)
              for (let j of Object.keys(p.cells)) terrain.h[j] = p.level;
          }
          w.ponds = [];
        }
        if (k === 12) {
          w.sand.fill(128);
          living.tex.needsUpdate = true;
        }
        if (k === 13)
          terrain.weights.forEach((a, i) => a.fill(i === 0 ? 1 : 0));
        if (k === 14) terrain.h.fill(0.03);
        if (k === 15) terrain.h.set(terrain.original);
        if (k >= 8 && k !== 9) {
          living.reflow();
          terrain.update();
          refreshNature();
          rebuildCollider();
        }
        builder.draw();
        finish();
      }
      cleanup.close();
      monitor.open = false;
      setMode("view");
      queueSave();
      note("Готово · ↶ вернёт изменения");
    },
    true,
  );
  let defaults = structuredClone(prefs);
  $("nav").insertBefore($("#design"), $("#camera"));
  $("#design").addEventListener("click", () => {
    if (!design.panel.hidden) {
      if (builder.d) design.panel.hidden = true;
      setMode("view");
    }
  });

  let saved;
  try {
    saved = await load();
  } catch (e) {
    console.warn("Storage unavailable", e);
  }
  if (saved?.v === 1 || saved?.v === 2) {
    if (!saved.livingGarden && !(await load("backup-before-060")))
      await save(saved, "backup-before-060");
    memory = saved.memory || {};
    work = await load(draftKey);
    try {
      const a = localStorage.getItem(draftKey);
      if (a !== null) work = JSON.parse(a);
    } catch {}
    if (!saved.builder && !(await load("backup-before-051")))
      await save(saved, "backup-before-051");
    if (!saved.design && !(await load("backup-before-050")))
      await save(saved, "backup-before-050");
    if (!saved.creative && !(await load("backup-before-043")))
      await save(saved, "backup-before-043");
    if (saved.living?.aquatic !== 2 && !(await load("backup-before-water-042")))
      await save(saved, "backup-before-water-042");
    if (saved.living?.format !== 1 && !(await load("backup-before-water-041")))
      await save(saved, "backup-before-water-041");
    if (saved.v === 1) await save(saved, "backup-v1");
    else if (saved.wind === undefined && !(await load("backup-before-03a")))
      await save(saved, "backup-before-03a");
    if (!saved.living && !(await load("backup-before-water-040")))
      await save(saved, "backup-before-water-040");
    if (!(await load("backup-before-bonsai-032")))
      await save(saved, "backup-before-bonsai-032");
    if (!saved.botanical && !(await load("backup-before-botanical-033")))
      await save(saved, "backup-before-botanical-033");
    loadSnapshot(saved);
    started = true;
    $("#intro").hidden = true;
    if (
      !saved.livingGarden ||
      !saved.creative ||
      saved.v === 1 ||
      !saved.botanical ||
      saved.living?.format !== 1 ||
      saved.living?.aquatic !== 2
    )
      await save({ ...snapshot(), pet: saved.pet ?? null });
  } else {
    add("bonsai", -2.7, -2.2);
    add("lantern", 2.9, -1.8);
    add("rock", -3.1, 1.8);
    applyLight();
    applyQuality();
  }
  status.hidden = true;
  setMode("view");
  cat = new Companion({
    scene,
    camera,
    canvas,
    controls,
    get terrain() {
      return terrain;
    },
    items: () => items,
    builder,
    living,
    hit,
    note,
    queueSave,
    available: () => started && mode === "view" && !$("footer").hidden,
    place: (id) => {
      setMode("build");
      let b = document.querySelector('[data-tool="' + id + '"]');
      b.click();
    },
  });
  cat.restore(saved?.pet);
  if (work?.route) leave(() => {}, true);
  window.__gardenLabTest = {
    state: () => ({
      metrics: { ...renderer.info.render },
      pet: cat.snapshot(),
      activity: cat.action,
      work,
      design: { ...design.settings },
      started,
      routes: structuredClone(builder.list),
      mode,
      items: items.length,
      pending: pending.length,
      hMin: Math.min(...terrain.h),
      hMax: Math.max(...terrain.h),
      hCenter: terrain.height(0, 0),
      night,
      quality,
      camEdit,
      density: [...density],
      wind: wind.value,
      types: items.map((o) => o.type),
      variants: items.map((o) => o.variant),
      sizes: items.map((o) => o.size),
      seeds: items.map((o) => o.seed),
      weights: terrain.weights.map((w) => w[(N * N - 1) / 2]),
      living: {
        reserve: living.state.reserve.length,
        clarity: living.state.ponds.map((p) => p.clarity),
        levels: living.state.ponds.map((p) => p.level),
        ponds: living.state.ponds.length,
        fish: living.state.ponds.reduce((n, p) => n + p.fish.length, 0),
        sand: living.state.sand.reduce((n, v) => n + (v !== 128), 0),
        depth: Math.max(...terrain.waterDepth),
      },
      lastItem: items.length
        ? {
            x: items.at(-1).mesh.position.x,
            z: items.at(-1).mesh.position.z,
            fixed: items.at(-1).body.isFixed(),
          }
        : null,
    }),
    point: (x, z, water = false) => {
      let p = new T.Vector3(
        x,
        water
          ? (living.pondAt(x, z)?.level ?? terrain.height(x, z))
          : terrain.height(x, z),
        z,
      ).project(camera);
      let r = canvas.getBoundingClientRect();
      return {
        x: r.left + ((p.x + 1) * r.width) / 2,
        y: r.top + ((1 - p.y) * r.height) / 2,
      };
    },
  };
  function aquaticPreview(e) {
    if (mode !== "water" || controls.enabled) return;
    let type = living.ui.tool;
    if (!collection.some(([id]) => id === type)) {
      clearPreview();
      return;
    }
    let pos = aquaticHit(e),
      pond = pos && living.pondAt(pos.x, pos.z);
    if (!pond) {
      if (preview) preview.visible = false;
      return;
    }
    if (previewKey !== type) {
      clearPreview();
      let u = living.ui;
      preview = ["classic", "veil"].includes(type)
        ? koi(type, u.fishColor || 0)
        : ["fall", "tiers"].includes(type)
          ? cascade(u.fallWidth || 0.65, u.fallHeight || 0.65, type)
          : waterObject(type);
      preview.userData.waterDraft = true;
      previewKey = type;
      outline(preview);
      scene.add(preview);
    }
    preview.visible = true;
    preview.position.set(
      pos.x,
      ["stone", "under", "shell", "moss"].includes(type)
        ? terrain.height(pos.x, pos.z)
        : pond.level,
      pos.z,
    );
    if (["classic", "veil"].includes(type)) preview.scale.setScalar(0.66);
  }
  canvas.addEventListener("pointermove", aquaticPreview);
  canvas.addEventListener("pointerdown", aquaticPreview);
  canvas.addEventListener("pointerup", () => {
    if (mode === "water" && preview) preview.visible = false;
  });
  $("#tools").addEventListener("click", () => {
    if (mode === "water") clearPreview();
  });
  let lastShadow = -1000;
  let last = performance.now(),
    acc = 0,
    frames = 0,
    fpsTime = last;
  function loop(now) {
    requestAnimationFrame(loop);
    if (document.hidden) {
      last = now;
      acc = 0;
      return;
    }
    peak = Math.max(peak, now - last);
    let dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    if (physicsDirty) batchDirty = true;
    if (acc >= 1 / 60 && physicsDirty) {
      world.step();
      physicsDirty = false;
      acc = 0;
    }
    for (let o of items) {
      if (o.anim < 1) {
        batchDirty = true;
        o.anim = Math.min(1, o.anim + dt * 5);
        o.mesh.scale.setScalar(
          o.size * (0.87 + 0.13 * (1 - Math.pow(1 - o.anim, 3))),
        );
      }
    }
    if (dirty) {
      terrain.update(paintRegion);
      if (cat) cat.trail.epoch = now;
      paintRegion = null;
      dirty = false;
    }
    micro.time.value = now / 1000;
    windTime.value = now / 1000;
    controls.update();
    if (batchDirty) batchRocks();
    design.tick(now / 1000, wind.value, camera);
    for (let o of items)
      if (prop(o.type))
        animateProp(
          o,
          now / 1000,
          wind.value,
          night,
          design.settings,
          camera.position.distanceTo(o.mesh.position) * (1 + pressure * 0.32),
        );
    tickEditor(now);
    routeHandles();
    let rainTarget = living.state.settings.rain ? 1 : 0;
    if (Math.abs(rainTarget - rainMix) > 0.002) {
      rainMix +=
        Math.sign(rainTarget - rainMix) *
        Math.min(dt * 0.48, Math.abs(rainTarget - rainMix));
      for (let o of items)
        if (prop(o.type)) finishSurface(o.mesh, o.coating, o.seed, rainMix);
    }
    builder.tick(dt, night);
    cat.tick(dt, now / 1000, night, quality, pressure);
    living.update(dt, now / 1000, night, Math.min(quality, 2), wind.value);
    living.render(camera, Math.min(quality, 2), controls.target);
    renderer.shadowMap.autoUpdate = false;
    if (now - lastShadow > 50 + pressure * 28 || stroke || drag) {
      renderer.shadowMap.needsUpdate = true;
      lastShadow = now;
    }
    renderer.render(scene, camera);
    frames++;
    if (now - fpsTime > 1000) {
      $("#fps").textContent =
        Math.round((frames * 1000) / (now - fpsTime)) + " FPS";
      stats(now, frames, fpsTime);
      frames = 0;
      fpsTime = now;
    }
  }
  requestAnimationFrame(loop);
  addEventListener("pagehide", () => {
    if (started) save(snapshot()).catch(() => {});
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && started) save(snapshot()).catch(() => {});
  });
  if ("serviceWorker" in navigator && import.meta.env.PROD)
    navigator.serviceWorker
      .register("./sw.js")
      .then(() => navigator.serviceWorker.ready)
      .then(() => {
        document.documentElement.dataset.offline = "ready";
        console.info("Offline worker active");
      })
      .catch((e) => {
        document.documentElement.dataset.offline = "error";
        console.warn("Offline cache failed", e);
      });
}
start().catch((e) => {
  status.hidden = true;
  $("#fatal").hidden = false;
  $("#fatal").textContent = "Не удалось запустить Garden Lab.\n" + e.message;
  console.error(e);
});
