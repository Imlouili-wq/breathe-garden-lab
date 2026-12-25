import * as T from "three";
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
  paletteFor,
  hasColor,
  defaultVariant,
} from "./art.js";
import { load, save } from "./storage.js";
import { fill, recover } from "./basin.js";
import { collection } from "./water-ui.js";
import { LivingWater, waterObject } from "./water.js";
import { installLivingPanel } from "./water-ui.js";
import { sizeOf, seedOf, migrateItem, densitiesOf } from "./botanical-state.js";
const $ = (s) => document.querySelector(s),
  status = $("#status");
async function start() {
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
  controls.minDistance = 9;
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
  let floor = new T.Mesh(
    new T.PlaneGeometry(200, 200),
    new T.MeshStandardMaterial({ color: "#bccdb6", roughness: 1 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.52;
  floor.receiveShadow = true;
  scene.add(floor);
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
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
  const living = new LivingWater(scene, renderer, terrain);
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
  const micro = new MicroNature(scene);
  function refreshNature() {
    earth.update(terrain);
    micro.update(terrain, density, quality);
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
  function syncItem(o) {
    let { p, q } = groundPose(
      o.type,
      o.mesh.position.x,
      o.mesh.position.z,
      o.rotation,
      o.size,
    );
    o.mesh.position.copy(p);
    o.mesh.quaternion.copy(q);
    o.body.setTranslation(p, true);
    o.body.setRotation(q, true);
    updateContact(o);
  }
  function removeItem(o) {
    scene.remove(o.mesh);
    if (o.contact) {
      scene.remove(o.contact);
      o.contact.geometry.dispose();
    }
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
    let a =
      type === "rock"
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
    let a = o.contact.geometry.attributes.position,
      uv = o.contact.geometry.attributes.uv,
      x = o.mesh.position.x,
      z = o.mesh.position.z,
      r = o.contactRadius;
    for (let i = 0; i < a.count; i++) {
      let u = x + (uv.getX(i) - 0.5) * 2 * r,
        v = z + (uv.getY(i) - 0.5) * 2 * r;
      if (!inside(u, v)) [u, v] = fit(u, v, 0);
      a.setXYZ(i, u, terrain.height(u, v) + 0.016, v);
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
    let mesh = makeDecor(type, variant);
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
    if (isPlant(type) || type === "rock") {
      let r =
        type === "rock"
          ? (rockBounds[variant % 6] || rockBounds[0])[0]
          : plantCollider(type)[0];
      o.contactRadius = (r + 0.055) * size;
      o.contact = new T.Mesh(new T.PlaneGeometry(1, 1, 6, 6), contactMat);
      o.contact.frustumCulled = false;
      scene.add(o.contact);
      updateContact(o);
    }
    items.push(o);
    if (animate) mesh.scale.setScalar(0.87 * size);
    return o;
  }
  function snapshot() {
    return {
      v: 2,
      botanical: 1,
      living: living.snapshot(),
      h: Array.from(terrain.h),
      original: Array.from(terrain.original),
      weights: terrain.weights.map((a) => Array.from(a)),
      items: items.map((o) => ({
        id: o.id,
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
    living.load(s.living);
    terrain.update();
    rebuildCollider();
    for (let raw of s.items || []) {
      let o = migrateItem(raw, !s.botanical);
      add(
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
    }
    night = !!s.night;
    quality = Number.isInteger(s.quality) ? clamp(s.quality, 0, 2) : 1;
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
  function checkpoint() {
    undo.push(snapshot());
    if (undo.length > 8) undo.shift();
    redo = [];
  }
  function history(which) {
    let selected = living.selected;
    let src = which === "undo" ? undo : redo,
      dst = which === "undo" ? redo : undo;
    if (!src.length) return;
    dst.push(snapshot());
    if (dst.length > 8) dst.shift();
    loadSnapshot(src.pop());
    if (living.state.ponds.some((p) => p.id === selected))
      living.selected = selected;
    setMode(mode, true);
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
    let c = night ? "#192d40" : "#dce6d5";
    scene.background.set(c);
    scene.fog.color.set(c);
    floor.material.color.set(night ? "#263d45" : "#bccdb6");
    hemi.color.set(night ? "#9bbbe9" : "#fff1d2");
    hemi.intensity = night ? 1.05 : 2.05;
    sun.color.set(night ? "#a7c7ff" : "#fff0d3");
    sun.intensity = night ? 1.15 : 3.1;
    for (let o of items)
      if (o.type === "lantern") {
        let b = o.mesh.userData.bulb;
        b.material.emissiveIntensity = night ? 2.2 : 0;
        if (!o.light) {
          o.light = new T.PointLight("#ffc777", 0, 4, 2);
          o.light.position.set(0, 1.05, 0);
          o.mesh.add(o.light);
        }
        o.light.intensity = night ? 8 : 0;
      }
    document.body.classList.toggle("dark", night);
    $("#night").innerHTML = icon(night ? "sun" : "moon");
  }
  let framed = false;
  function resize() {
    let w = innerWidth,
      h = innerHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    if (!framed) {
      let dist = Math.max(26, 18 / Math.max(0.4, camera.aspect));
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
    renderer.setPixelRatio(Math.min(devicePixelRatio, [1, 1.35, 1.8][quality]));
    sun.shadow.mapSize.setScalar([512, 1024, 2048][quality]);
    if (sun.shadow.map) {
      sun.shadow.map.dispose();
      sun.shadow.map = null;
    }
    $("#quality").innerHTML = icon("quality");
    $("#quality").title = ["Низкое", "Среднее", "Высокое"][quality];
    $("#quality").setAttribute(
      "aria-label",
      "Качество: " + $("#quality").title,
    );
    resize();
    micro.update(terrain, density, quality);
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
    quality = (quality + 1) % 3;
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
  const builds = [
    ["rock", "Камень", 0],
    ["rock1", "Мшистый", 1],
    ["rock2", "Слоистый", 2],
    ["rock3", "Вертикальный", 3],
    ["rock4", "Плоский", 4],
    ["rock5", "Камушек", 5],
    ...plantCatalog,
    ["lantern", "Фонарь", 0],
    ["plank", "Дощечка", 0],
    ["delete", "Удалить", 0],
  ];
  const categoryOf = (id) =>
    plantCatalog.find((a) => a[0] === id)?.[3] ||
    (id.startsWith("rock")
      ? "Камни"
      : id === "lantern"
        ? "Свет"
        : id === "plank"
          ? "Дорожки"
          : "");
  let category = "Все";
  const thumbs = {};
  function createThumbs() {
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
        if (id === "delete") continue;
        let ob = id.startsWith("pond-")
          ? waterObject(id.slice(5))
          : makeDecor(id.startsWith("rock") ? "rock" : id, v);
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
      preview = null;
      previewKey = "";
    }
    if (brushRing) brushRing.visible = false;
  }
  function syncCamera() {
    controls.enabled = mode === "view" || camEdit;
    $("#camera").classList.toggle("active", controls.enabled);
    $("#camera").setAttribute("aria-pressed", String(controls.enabled));
    if (controls.enabled) clearPreview();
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
    if (pos && mode === "build" && !controls.enabled) showPreview(pos.x, pos.z);
  }
  function updateBonsaiPalette() {
    let p = $("#bonsaiPalette");
    if (!p) return;
    p.replaceChildren();
    p.hidden = !isPlant(tool);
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
    input.setAttribute("aria-label", "Размер растения");
    let out = document.createElement("span");
    out.textContent = Math.round(placeSize * 100) + "%";
    input.oninput = () => {
      placeSize = sizeOf(+input.value);
      out.textContent = Math.round(placeSize * 100) + "%";
      if (preview) preview.scale.setScalar(placeSize);
    };
    label.append("Размер", input, out);
    p.append(label);
  }

  function setMode(m, keep = false) {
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
      installLivingPanel(
        panel,
        m,
        living,
        checkpoint,
        waterCommit,
        queueSave,
        () => quality,
        thumbs,
      );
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
          tool = id;
          variant = v || 0;
          placeSize = 1;
          previewPoint = null;
          clearPreview();
          updateBonsaiPalette();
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
              micro.update(terrain, density, quality);
              queueSave();
            }),
        );
        details.append(content);
        panel.append(details);
      }
    }
    syncCamera();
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
  createThumbs();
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
    if (mode !== "build" || tool === "delete" || !inside(x, z, 0.35)) {
      clearPreview();
      return;
    }
    showPreview(x, z);
  }
  function showPreview(x, z) {
    previewPoint = { x, z };
    if (previewKey !== tool) {
      clearPreview();
      preview = makeDecor(tool.startsWith("rock") ? "rock" : tool, variant);
      preview.traverse((o) => {
        if (o.isMesh) o.castShadow = false;
      });
      let halo = new T.Mesh(
        new T.RingGeometry(0.54, 0.65, 48),
        new T.MeshBasicMaterial({
          color: "#fff2a1",
          transparent: true,
          opacity: 0.48,
          side: T.DoubleSide,
          depthWrite: false,
        }),
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 0.045;
      preview.add(halo);
      scene.add(preview);
      previewKey = tool;
    }
    let size = isPlant(tool) ? placeSize : 1,
      pose = groundPose(tool.startsWith("rock") ? "rock" : tool, x, z, 0, size);
    preview.position.copy(pose.p);
    preview.quaternion.copy(pose.q);
    preview.scale.setScalar(size);
  }

  function brush(e) {
    let h = hit(e, [terrain.mesh]);
    if (!h) return;
    let { x, z } = h.point;
    if (tool.startsWith("mat"))
      terrain.paint(
        x,
        z,
        radius,
        +tool.slice(3),
        Math.min(0.5, strength * 9),
        soft,
      );
    else {
      sculpt(terrain.h, x, z, radius, strength, tool, soft, terrain.original);
    }
    if (living.state.ponds.length) living.reflow();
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
      let pt = aquaticHit(e);
      if (pt) living.wave(pt.x, pt.z);
    }
    viewStart = null;
  });
  let press = null;
  canvas.addEventListener("pointerdown", (e) => {
    if (["sand", "water", "pool"].includes(mode)) return;
    if (!started || controls.enabled || !e.isPrimary) return;
    e.preventDefault();
    if (mode === "land") {
      checkpoint();
      stroke = true;
      canvas.setPointerCapture(e.pointerId);
      brush(e);
      return;
    }
    if (mode === "build") {
      press = { x: e.clientX, y: e.clientY, id: e.pointerId };
      canvas.setPointerCapture(e.pointerId);
      previewAt(e);
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (["sand", "water", "pool"].includes(mode) || controls.enabled) return;
    if (stroke && mode === "land") brush(e);
    else previewAt(e);
  });
  function end(e) {
    if (["sand", "water", "pool"].includes(mode)) return;
    if (stroke) {
      stroke = false;
      if (dirty) {
        terrain.update();
        dirty = false;
      }
      rebuildCollider();
      for (let o of items) syncItem(o);
      refreshNature();
      queueSave();
      return;
    }
    if (!press) return;
    let p = press;
    press = null;
    if (e.type !== "pointerup" || controls.enabled || mode !== "build") return;
    if (tool === "delete") {
      let h = hit(
        e,
        items.map((o) => o.mesh),
      );
      if (h) {
        let a = h.object;
        while (a.parent && !items.some((o) => o.mesh === a)) a = a.parent;
        let o = items.find((o) => o.mesh === a);
        if (o) {
          checkpoint();
          removeItem(o);
          queueSave();
        }
      }
    } else {
      let h = hit(e, [terrain.mesh]);
      if (
        h &&
        inside(h.point.x, h.point.z, 0.35) &&
        terrain.wet(h.point.x, h.point.z) < 0.012 &&
        items.length < 80
      ) {
        let type = tool.startsWith("rock") ? "rock" : tool;
        let pos = h.point,
          size = isPlant(type) ? placeSize : 1,
          pose = groundPose(type, pos.x, pos.z, 0, size);
        let d = desc(type, variant, size),
          shape = d.shape;
        let overlap = false;
        try {
          if (world.intersectionWithShape && shape) {
            let center = pose.p
              .clone()
              .add(
                new T.Vector3(
                  0,
                  dimensions(type, variant, size).y,
                  0,
                ).applyQuaternion(pose.q),
              );
            overlap = !!world.intersectionWithShape(
              center,
              pose.q,
              shape,
              undefined,
              undefined,
              collider,
              undefined,
              (c) => c.handle !== collider.handle,
            );
          }
        } catch (e) {
          console.warn("Placement query", e);
        }
        if (!overlap) {
          checkpoint();
          add(type, pos.x, pos.z, variant, false, 0, true, size);
          clearPreview();
          applyLight();
          queueSave();
        }
      }
    }
  }
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("lostpointercapture", end);
  canvas.addEventListener("pointerleave", () => {
    if (!stroke && !press) clearPreview();
  });
  // Living tools are separate from terrain and placement gestures.
  let aquaticStroke = null;
  const pointers = new Map();
  let pinch = null;
  function aquaticHit(e) {
    return hit(e, [...living.surfaces.map((a) => a.w), terrain.mesh])?.point;
  }
  function waterCommit() {
    living.rebuild();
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
      ? living.addFish(pond, p.x, p.z, kind, cfg.fishColor || 0, quality)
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
    if (undo.length > 8) undo.shift();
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
  let saved;
  try {
    saved = await load();
  } catch (e) {
    console.warn("Storage unavailable", e);
  }
  if (saved?.v === 1 || saved?.v === 2) {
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
      saved.v === 1 ||
      !saved.botanical ||
      saved.living?.format !== 1 ||
      saved.living?.aquatic !== 2
    )
      await save(snapshot());
  } else {
    add("bonsai", -2.7, -2.2);
    add("lantern", 2.9, -1.8);
    add("rock", -3.1, 1.8);
    applyLight();
    applyQuality();
  }
  status.hidden = true;
  setMode("view");
  window.__gardenLabTest = {
    state: () => ({
      started,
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
    let dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    while (acc >= 1 / 60) {
      world.step();
      acc -= 1 / 60;
    }
    for (let o of items) {
      if (o.anim < 1) {
        o.anim = Math.min(1, o.anim + dt * 5);
        o.mesh.scale.setScalar(
          o.size * (0.87 + 0.13 * (1 - Math.pow(1 - o.anim, 3))),
        );
      }
    }
    if (dirty) {
      terrain.update();
      dirty = false;
    }
    micro.time.value = now / 1000;
    windTime.value = now / 1000;
    controls.update();
    living.update(dt, now / 1000, night, quality, wind.value);
    living.render(camera, quality, controls.target);
    renderer.render(scene, camera);
    frames++;
    if (now - fpsTime > 1000) {
      $("#fps").textContent =
        Math.round((frames * 1000) / (now - fpsTime)) + " FPS";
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
