import { upgrade, reconcile } from "./basin.js";
import * as T from "three";
import { N, points, inside, sample, clamp } from "./terrain-math.js";
import {
  RES,
  EXT,
  PIX,
  hydrate,
  serialize,
  drawLine,
  clearPatch,
  depthGrid,
  wetDepth,
  capacity,
  validPosition,
  nearestWet,
} from "./water-state.js";
import {
  koi,
  aquaticPlant,
  dragonfly,
  cascade,
  shell,
  isSharedResource,
} from "./water-art.js";
const colors = ["#8dd0e3", "#4d8acb", "#e6adc6", "#75d1c5"];
const rand = (i) => {
  let v = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const pondVertex = `attribute float waterDepth;varying float vDepth;varying vec3 vWorld;varying vec4 vClip;void main(){vDepth=waterDepth;vWorld=(modelMatrix*vec4(position,1.)).xyz;vClip=projectionMatrix*viewMatrix*vec4(vWorld,1.);gl_Position=vClip;}`;
import { pondFragment } from "./optics.js";
import { floorObject, pebble, bubbleMaterial } from "./water-art.js";
function pondGeometry(p, h) {
  let pos = [],
    depth = [];
  let grid = p.grid;
  function emit(ids) {
    let vs = ids.map((k) => ({
        x: points[k][0],
        z: points[k][1],
        d: grid[k] || Math.min(0, p.level - h[k]),
      })),
      poly = [];
    let threshold = 0.0001;
    for (let i = 0; i < 3; i++) {
      let a = vs[i],
        b = vs[(i + 1) % 3],
        aa = a.d > threshold,
        bb = b.d > threshold;
      if (aa) poly.push(a);
      if (aa !== bb) {
        let t = (threshold - a.d) / (b.d - a.d);
        poly.push({
          x: a.x + (b.x - a.x) * t,
          z: a.z + (b.z - a.z) * t,
          d: threshold,
        });
      }
    }
    for (let i = 1; i < poly.length - 1; i++)
      for (let q of [poly[0], poly[i], poly[i + 1]]) {
        pos.push(q.x, p.level, q.z);
        depth.push(q.d);
      }
  }
  for (let j = 0; j < N - 1; j++)
    for (let i = 0; i < N - 1; i++) {
      let k = j * N + i;
      if (grid[k] || grid[k + 1] || grid[k + N] || grid[k + N + 1]) {
        emit([k, k + N, k + 1]);
        emit([k + 1, k + N, k + N + 1]);
      }
    }
  let g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("waterDepth", new T.Float32BufferAttribute(depth, 1));
  g.computeBoundingSphere();
  return g;
}
export class LivingWater {
  constructor(scene, renderer, terrain) {
    this.scene = scene;
    this.renderer = renderer;
    this.state = hydrate();
    this.ui = this.state.settings.ui = {};
    this.group = new T.Group();
    scene.add(this.group);
    this.surfaces = [];
    this.live = [];
    this.taps = Array.from({ length: 12 }, () => new T.Vector4(0, 0, -100, 0));
    this.time = 0;
    this.next = 1;
    this.selected = null;
    this.tex = new T.DataTexture(
      this.state.sand,
      RES,
      RES,
      T.RedFormat,
      T.UnsignedByteType,
    );
    this.tex.minFilter = this.tex.magFilter = T.LinearFilter;
    this.tex.needsUpdate = true;
    this.sandUniforms = {
      sandMap: { value: this.tex },
      sandTime: { value: 0 },
      sandWave: { value: 0 },
      sandOrigin: { value: new T.Vector2() },
      sandAge: { value: -1 },
    };
    this.ref = new T.WebGLRenderTarget(1, 1, { depthBuffer: true });
    this.ref.depthTexture = new T.DepthTexture(1, 1, T.UnsignedIntType);
    this.planes = new T.Vector2();
    this.mirror = new T.WebGLRenderTarget(1, 1, { depthBuffer: true });
    this.mirrorVP = new T.Matrix4();
    this.attach(terrain);
  }
  attach(terrain) {
    this.terrain = terrain;
    terrain.waterDepth = new Float32Array(N * N);
    terrain.g.setAttribute(
      "wetness",
      new T.BufferAttribute(new Float32Array(N * N), 1),
    );
    terrain.effective = terrain.h;
    let old = terrain.mesh.material.onBeforeCompile,
      u = this.sandUniforms;
    terrain.mesh.material.onBeforeCompile = (s) => {
      old(s);
      Object.assign(s.uniforms, u);
      s.vertexShader =
        "attribute float wetness; varying float vWet; uniform sampler2D sandMap;\n" +
        s.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvWet=wetness; float sh=(texture2D(sandMap,(position.xz+6.)/12.).r-.50196)*.025; transformed.y+=sh*(1.-smoothstep(.15,.55,green))*(1.-smoothstep(.005,.04,wetness));",
        );
      s.fragmentShader =
        "varying float vWet;\n" +
        `uniform sampler2D sandMap;uniform float sandTime,sandWave,sandAge;uniform vec2 sandOrigin;float sandH(vec2 p){float h=(texture2D(sandMap,(p+6.)/12.).r-.50196)*.115;float d=length(p-sandOrigin);float w=sandWave>0.5?sin(p.x*10.+p.y*3.-sandTime*1.4)*.009*(1.-smoothstep(1.,1.8,d)):0.;if(sandAge>=0.&&sandAge<5.)w+=sin((d-sandAge*.75)*19.)*.014*exp(-pow((d-sandAge*.75)*3.,2.))*exp(-sandAge*.5);return h+w;}\n` +
        s.fragmentShader.replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>\nfloat sm=(1.-smoothstep(.15,.55,vGreen))*(1.-smoothstep(.005,.04,vWet));float hh=sandH(vLocal.xz)*sm;vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition);vec3 rx=cross(py,normal),ry=cross(normal,px);float det=dot(px,rx);if(abs(det)>1e-10)normal=normalize(abs(det)*normal-sign(det)*(dFdx(hh)*rx+dFdy(hh)*ry));`,
        );
      s.fragmentShader = s.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float waterMask=smoothstep(.0,.075,vWet);
diffuseColor.rgb*=mix(vec3(1.),vec3(.59,.79,.84),waterMask);
diffuseColor.rgb*=1.-.18*smoothstep(.0,.016,vWet)*(1.-smoothstep(.017,.079,vWet));`,
      );
    };
    terrain.mesh.material.customProgramCacheKey = () => "garden-sand-04";
    terrain.mesh.material.needsUpdate = true;
  }
  load(s) {
    this.state = hydrate(s);
    this.ui = this.state.settings.ui ??= {};
    this.tex.image.data = this.state.sand;
    this.tex.needsUpdate = true;
    this.selected = null;
    this.waveStart = undefined;
    if (!this.live.length) this.attract = null;
    this.taps.forEach((a) => a.set(0, 0, -100, 0));
    this.sandUniforms.sandOrigin.value.set(
      this.state.settings.waveX || 0,
      this.state.settings.waveZ || 0,
    );
    this.next = 1 + Math.max(0, ...this.state.ponds.map((p) => p.id));
    upgrade(this.terrain.h, this.state);
    this.reflow();
  }
  snapshot() {
    return serialize(this.state);
  }
  allowed(x, z) {
    return (
      inside(x, z, 0.05) &&
      this.terrain.green(x, z) < 0.49 &&
      !this.pondAt(x, z) &&
      !this.isSandBlocked?.(x, z)
    );
  }
  pondAt(x, z) {
    return this.state.ponds.find((p) => wetDepth(p, x, z) > 0.0001);
  }
  active() {
    return this.state.ponds.find((p) => p.id === this.selected);
  }
  sandLine(p, q, kind, width, depth) {
    drawLine(this.state.sand, p, q, width, depth, kind, (x, z) =>
      this.allowed(x, z),
    );
    this.tex.needsUpdate = true;
  }
  pattern(kind, x, z, width, depth, rock) {
    let r = width * 3,
      draw = (a, b) => this.sandLine(a, b, "finger", width * 0.42, depth);
    if (kind === "contour") {
      if (!rock) return false;
      x = rock.x;
      z = rock.z;
      r = Math.max(r, rock.radius + 0.12);
    }
    if (kind === "circle" || kind === "contour") {
      for (let i = 0; i < 4; i++) {
        let rr = kind === "contour" ? r + i * width * 0.7 : (r * (i + 1)) / 4;
        for (let j = 0; j < 90; j++) {
          let a = (j / 90) * 6.283,
            b = ((j + 1) / 90) * 6.283;
          draw(
            { x: x + Math.cos(a) * rr, z: z + Math.sin(a) * rr },
            { x: x + Math.cos(b) * rr, z: z + Math.sin(b) * rr },
          );
        }
      }
    } else {
      for (let k = -3; k <= 3; k++)
        for (let j = 0; j < 50; j++) {
          let a = ((j / 50) * 2 - 1) * r,
            b = (((j + 1) / 50) * 2 - 1) * r;
          let offset = (t) =>
            k * width * 0.65 +
            (kind === "wave" ? Math.sin(t * 5) * width * 0.6 : 0);
          draw({ x: x + a, z: z + offset(a) }, { x: x + b, z: z + offset(b) });
        }
    }
    return true;
  }
  clear(x, z) {
    clearPatch(this.state.sand, x, z, (a, b) => this.allowed(a, b));
    this.tex.needsUpdate = true;
  }
  reflow() {
    reconcile(this.terrain.h, this.state, () => this.next++);
    this.rebuild();
  }
  rebuild() {
    this.swimmers = new Map();
    for (const o of this.live)
      if (
        o.kind === "fish" &&
        o.f.id != null &&
        this.state.ponds.some(
          (p) =>
            p.fish.some(
              (f) =>
                f.id === o.f.id && f.type === o.f.type && f.color === o.f.color,
            ) && validPosition(p, o.x, o.z, 0.19),
        )
      ) {
        this.swimmers.set(o.f.id, o);
        this.group.remove(o.g);
      }
    for (let o of [...this.group.children]) {
      this.group.remove(o);
      o.traverse((m) => {
        if (m.isMesh) {
          if (m.isInstancedMesh) m.dispose();
          if (!isSharedResource(m.geometry)) m.geometry.dispose();
          if (!isSharedResource(m.material)) m.material.dispose();
        }
      });
    }
    this.surfaces = [];
    this.live = [];
    for (let p of this.state.ponds) p.grid = depthGrid(p);
    this.terrain.effective = this.terrain.h;
    this.terrain.waterDepth = new Float32Array(N * N);
    for (let p of this.state.ponds)
      for (let [k, d] of Object.entries(p.cells))
        this.terrain.waterDepth[k] = d;
    this.terrain.g.attributes.wetness.array.set(this.terrain.waterDepth);
    this.terrain.g.attributes.wetness.needsUpdate = true;
    this.terrain.update();
    for (let p of this.state.ponds) {
      if (!Object.keys(p.cells).length) continue;
      let u = {
        sceneDepth: { value: this.ref.depthTexture },
        planes: { value: this.planes },
        clarity: { value: p.clarity ?? 0.55 },
        refraction: { value: this.ref.texture },
        reflection: { value: this.mirror.texture },
        mirrorVP: { value: this.mirrorVP },
        tint: { value: new T.Color(colors[p.color] || colors[0]) },
        time: { value: 0 },
        flow: { value: p.flow },
        night: { value: 0 },
        hasMirror: { value: 0 },
        taps: { value: this.taps },
      };
      let w = new T.Mesh(
        pondGeometry(p, this.terrain.h),
        new T.ShaderMaterial({
          uniforms: u,
          vertexShader: pondVertex,
          fragmentShader: pondFragment,
          side: T.FrontSide,
          transparent: true,
          depthWrite: false,
        }),
      );
      w.userData.owned = true;
      w.renderOrder = 10;
      this.group.add(w);
      this.surfaces.push({ p, w });
      this.buildLife(p);
    }
  }
  addFish(p, x, z, type, color, quality) {
    if (
      !p ||
      !validPosition(p, x, z, 0.2) ||
      p.fish.length >= Math.min(capacity(p), [7, 10, 14][quality])
    )
      return false;
    p.fish.push({ id: Date.now() + Math.random(), x, z, type, color });
    return true;
  }
  addDecor(p, x, z, type) {
    if (!p || !validPosition(p, x, z, 0.035) || p.decor.length >= 50)
      return false;
    p.decor.push({ id: Date.now() + Math.random(), x, z, type });
    return true;
  }
  addFall(p, x, z, width, height, kind = "fall") {
    if (!p || !validPosition(p, x, z, 0.04) || p.falls.length >= 3)
      return false;
    p.falls.push({ id: Date.now() + Math.random(), x, z, width, height, kind });
    return true;
  }
  remove(p, x, z) {
    if (!p) return false;
    let best = null,
      dd = 0.8;
    for (let a of [p.fish, p.decor, p.falls])
      for (let o of a) {
        let current = this.live.find((v) => v.f === o),
          d = Math.hypot((current?.x ?? o.x) - x, (current?.z ?? o.z) - z);
        if (d < dd) {
          dd = d;
          best = [a, o];
        }
      }
    if (!best) return false;
    best[0].splice(best[0].indexOf(best[1]), 1);
    return true;
  }
  buildLife(p) {
    let all = Object.keys(p.cells).map(Number),
      cell = all.filter((k) => p.cells[k] > 0.078);
    let stones = new T.InstancedMesh(
      pebble(2),
      new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        roughness: 0.97,
      }),
      Math.min(65, Math.floor(cell.length / 7)),
    );
    let dummy = new T.Object3D();
    const shade = new T.InstancedMesh(
      new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
        vertexShader: `varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec2 v;void main(){gl_FragColor=vec4(.036,.054,.04,.55*pow(max(0.,1.-dot(v,v)),2.));}`,
      }),
      stones.count + p.decor.length,
    );
    let shadows = 0;
    const contact = (x, z, a, b, angle) => {
      dummy.position.set(x, this.terrain.height(x, z) + 0.005, z);
      dummy.quaternion.setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        this.terrain.normal(x, z),
      );
      dummy.rotateY(angle);
      dummy.scale.set(a * 1.72, 1, b * 1.72);
      dummy.updateMatrix();
      shade.setMatrixAt(shadows++, dummy.matrix);
    };
    for (let i = 0; i < stones.count; i++) {
      let k = cell[Math.floor(rand(i + p.id * 79) * cell.length)],
        [x, z] = points[k];
      let a = 0.03 + rand(i + 9) * 0.083,
        b = 0.03 + rand(i + 2) * 0.054;
      contact(x, z, a, b, i);
      dummy.position.y = this.terrain.height(x, z) - 0.003;
      dummy.scale.set(
        a,
        Math.min(p.cells[k] * 0.48, 0.022 + rand(i + 4) * 0.03),
        b,
      );
      dummy.updateMatrix();
      stones.setMatrixAt(i, dummy.matrix);
      stones.setColorAt(
        i,
        new T.Color(["#988371", "#748881", "#ad9980", "#b38a83"][i % 4]),
      );
    }
    stones.userData.owned = true;
    this.group.add(stones);
    if (p.bank === "stone") {
      let rim = all.filter((k) => p.cells[k] < 0.1);
      let m = new T.InstancedMesh(
        pebble(3),
        new T.MeshStandardMaterial({
          color: "#a7a493",
          side: T.DoubleSide,
          roughness: 1,
        }),
        Math.min(65, rim.length),
      );
      for (let i = 0; i < m.count; i++) {
        let k = rim[Math.floor((i * rim.length) / m.count)],
          [x, z] = points[k];
        dummy.position.set(x, p.level - 0.015, z);
        dummy.scale.set(0.12, 0.085, 0.1);
        dummy.rotation.set(i, 0.7 * i, 0);
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
      }
      m.userData.owned = true;
      this.group.add(m);
    }
    for (let f of p.fish) {
      const old = this.swimmers.get(f.id);
      if (old) {
        old.p = p;
        old.f = f;
        f.x = old.x;
        f.z = old.z;
        this.group.add(old.g);
        this.live.push(old);
        this.swimmers.delete(f.id);
        continue;
      }
      let n = nearestWet(p, f.x, f.z, 0.2);
      if (!n) continue;
      let g = koi(f.type, f.color);
      g.scale.setScalar(0.66);
      g.position.set(n.x, p.level - 0.13, n.z);
      this.group.add(g);
      this.live.push({
        kind: "fish",
        g,
        p,
        f,
        x: n.x,
        z: n.z,
        angle: rand(f.id) * 6.28,
        phase: rand(f.id + 1) * 6.28,
        target: n,
        change: 0,
      });
    }
    for (let f of p.decor) {
      let n = nearestWet(p, f.x, f.z, 0.035);
      if (!n) continue;
      if (validPosition(p, f.x, f.z, 0.04)) n = { x: f.x, z: f.z };
      let g = waterObject(f.type);
      if (["moss", "stone", "shell"].includes(f.type)) {
        contact(n.x, n.z, 0.107, 0.079, f.rotation || 0);
        g.position.set(
          n.x,
          this.terrain.height(n.x, n.z) +
            (f.type === "shell" ? -0.004 : -0.009),
          n.z,
        );
        g.quaternion.setFromUnitVectors(
          new T.Vector3(0, 1, 0),
          this.terrain.normal(n.x, n.z),
        );
        g.rotateY(f.rotation || 0);
        g.scale.multiplyScalar(Math.min(1, wetDepth(p, n.x, n.z) / 0.098));
        this.group.add(g);
        this.live.push({ kind: "bed", g, p, f, x: n.x, z: n.z });
        continue;
      }
      if (f.type === "under")
        g.scale.setScalar(Math.min(1, wetDepth(p, n.x, n.z) / 0.36));
      this.group.add(g);
      this.live.push({
        kind: f.type === "dragon" ? "dragon" : "plant",
        g,
        p,
        f,
        x: n.x,
        z: n.z,
        phase: rand(f.id) * 6.28,
      });
    }
    shade.count = shadows;
    this.group.add(shade);
    for (let f of p.falls) {
      let n = nearestWet(p, f.x, f.z, 0.04);
      if (!n) continue;
      if (validPosition(p, f.x, f.z, 0.04)) n = { x: f.x, z: f.z };
      let g = cascade(f.width, f.height, f.kind, wetDepth(p, n.x, n.z));
      g.position.set(n.x, p.level, n.z);
      this.group.add(g);
      this.live.push({ kind: "fall", g, p, f, x: n.x, z: n.z });
      let spray = new T.InstancedMesh(
        new T.SphereGeometry(0.017, 6, 5),
        new T.MeshBasicMaterial({
          color: "#e4ffff",
          transparent: true,
          opacity: 0.66,
          depthWrite: false,
        }),
        10,
      );
      spray.userData.owned = true;
      this.group.add(spray);
      this.live.push({
        kind: "spray",
        x: n.x,
        z: n.z,
        g: spray,
        p,
        f,
        dummy: new T.Object3D(),
      });
    }
    let n = nearestWet(p, 0, 0, 0.06);
    if (n && !p.decor.some((f) => f.type === "dragon")) {
      let g = dragonfly();
      this.group.add(g);
      this.live.push({
        kind: "dragon",
        g,
        p,
        x: n.x,
        z: n.z,
        phase: rand(p.id) * 6,
      });
    }
    let bubbles = new T.InstancedMesh(
      new T.SphereGeometry(0.017, 8, 6),
      bubbleMaterial(),
      Math.min(16, Math.floor(cell.length / 30)),
    );
    bubbles.userData.owned = true;
    this.group.add(bubbles);
    this.live.push({
      kind: "bubbles",
      g: bubbles,
      p,
      cell,
      dummy: new T.Object3D(),
    });
  }
  wave(x, z, feed = false) {
    let p = this.pondAt(x, z);
    if (!p) return;
    let a = this.taps.shift();
    a.set(x, z, this.time, 1);
    this.taps.push(a);
    this.attract = { p: p.id, x, z, until: this.time + (feed ? 9 : 4) };
    if (
      this.live.filter((o) => o.kind === "splash" || o.kind === "food").length >
      24
    )
      return;
    if (feed) {
      let g = new T.InstancedMesh(
          new T.SphereGeometry(0.018, 7, 5),
          new T.MeshStandardMaterial({ color: "#caa776" }),
          12,
        ),
        d = new T.Object3D();
      for (let i = 0; i < 12; i++) {
        d.position.set(
          x + (rand(i) - 0.5) * 0.24,
          p.level + 0.012,
          z + (rand(i + 30) - 0.5) * 0.24,
        );
        d.updateMatrix();
        g.setMatrixAt(i, d.matrix);
      }
      g.userData.owned = true;
      this.group.add(g);
      this.live.push({ kind: "food", g, p, end: this.time + 8 });
    }
    let g = new T.InstancedMesh(
      new T.SphereGeometry(0.022, 6, 5),
      new T.MeshBasicMaterial({
        color: "#d9f6f9",
        transparent: true,
        opacity: 0.75,
      }),
      8,
    );
    g.userData.owned = true;
    this.group.add(g);
    this.live.push({
      kind: "splash",
      g,
      p,
      x,
      z,
      start: this.time,
      dummy: new T.Object3D(),
    });
  }
  update(dt, time, night, quality, wind) {
    this.time = time;
    if (
      this.state.settings.rain &&
      this.state.ponds.length &&
      time - (this.rainTime || 0) > 0.4
    ) {
      this.rainTime = time;
      let p =
          this.state.ponds[Math.floor(rand(time) * this.state.ponds.length)],
        keys = Object.keys(p.cells),
        k = keys[Math.floor(rand(time + 9) * keys.length)];
      if (k) {
        let a = this.taps.shift();
        a.set(points[k][0], points[k][1], time, 0.32);
        this.taps.push(a);
      }
    }
    let u = this.sandUniforms;
    u.sandTime.value = time;
    u.sandWave.value = this.state.settings.waves ? 1 : 0;
    u.sandAge.value = this.waveStart === undefined ? -1 : time - this.waveStart;
    if (
      this.state.settings.wind &&
      wind > 0 &&
      time - (this.lastFade || 0) > 1
    ) {
      this.lastFade = time;
      for (let i = 0; i < this.state.sand.length; i++) {
        let v = this.state.sand[i];
        if (v !== 128 && rand(i + Math.floor(time) * 43) < wind * 0.3)
          this.state.sand[i] += Math.sign(128 - v);
      }
      this.tex.needsUpdate = true;
      this.onFade?.();
    }
    for (let { p, w } of this.surfaces) {
      let s = w.material.uniforms;
      s.time.value = time;
      s.flow.value = p.flow;
      s.clarity.value = p.clarity ?? 0.55;
      s.night.value = +night;
      s.tint.value.set(colors[p.color] || colors[0]);
    }
    for (let o of [...this.live]) {
      let { g, p, f } = o;
      if (o.kind === "fish") {
        let attract =
          this.attract?.p === p.id && this.attract.until > time
            ? this.attract
            : null;
        if (
          attract ||
          time > o.change ||
          Math.hypot(o.target.x - o.x, o.target.z - o.z) < 0.13
        ) {
          let near = attract ? nearestWet(p, attract.x, attract.z, 0.2) : null;
          if (!near) {
            let ks = Object.keys(p.cells).filter((k) => p.cells[k] > 0.22);
            let k = ks[Math.floor(rand(o.phase * 99 + time) * ks.length)];
            if (k) near = { x: points[k][0], z: points[k][1] };
          }
          if (!attract && Math.sin(time * 0.28 + o.phase) > 0.45) {
            let buddy = this.live.find(
              (v) =>
                v !== o &&
                v.kind === "fish" &&
                v.p === p &&
                Math.hypot(v.x - o.x, v.z - o.z) < 1.5,
            );
            if (buddy && validPosition(p, buddy.target.x, buddy.target.z, 0.2))
              near = buddy.target;
          }
          if (near) o.target = near;
          o.change = time + 3 + rand(time + o.phase) * 4;
        }
        let a = Math.atan2(o.target.x - o.x, o.target.z - o.z),
          diff = Math.atan2(Math.sin(a - o.angle), Math.cos(a - o.angle));
        for (let v of this.live)
          if (
            v !== o &&
            v.kind === "fish" &&
            v.p === p &&
            Math.hypot(v.x - o.x, v.z - o.z) < 0.25
          )
            diff += 0.4 * Math.sign(Math.sin(o.angle - v.angle) || 1);
        let obstacles = [
          ...(this.blocks?.(p) ?? []),
          ...p.decor
            .filter((q) => ["stone", "shell", "moss"].includes(q.type))
            .map((q) => ({ ...q, r: 0.14 })),
          ...p.falls.map((q) => ({ ...q, r: q.width * 0.68 })),
        ];
        for (const q of obstacles) {
          const dx = q.x - o.x,
            dz = q.z - o.z,
            d = Math.hypot(dx, dz);
          if (
            d < q.r + 0.32 &&
            dx * Math.sin(o.angle) + dz * Math.cos(o.angle) >= 0
          )
            diff +=
              Math.sign(dz * Math.sin(o.angle) - dx * Math.cos(o.angle) || 1) *
              4;
        }
        o.angle += clamp(diff, -1.8 * dt, 1.8 * dt);
        let rest = !attract && Math.sin(time * 0.23 + o.phase) > 0.85,
          speed = (o.speed = T.MathUtils.lerp(
            o.speed || 0,
            rest ? 0.035 : 0.18 + 0.06 * Math.sin(o.phase),
            Math.min(1, dt * 2),
          ));
        let x = o.x + Math.sin(o.angle) * speed * dt,
          z = o.z + Math.cos(o.angle) * speed * dt;
        if (
          validPosition(p, x, z, 0.19) &&
          !this.live.some(
            (v) =>
              v !== o &&
              v.p === p &&
              v.kind === "fish" &&
              Math.hypot(v.x - x, v.z - z) <
                Math.min(0.284, Math.hypot(v.x - o.x, v.z - o.z)),
          ) &&
          [-0.32, 0.24].every((d) =>
            validPosition(
              p,
              x + Math.sin(o.angle) * d,
              z + Math.cos(o.angle) * d,
              0.107,
            ),
          ) &&
          !obstacles.some(
            (q) =>
              Math.hypot(x - q.x, z - q.z) <
              Math.min(q.r, Math.hypot(o.x - q.x, o.z - q.z)),
          )
        ) {
          o.x = x;
          o.z = z;
        } else {
          o.change = 0;
          o.angle += dt * 2;
        }
        let d = wetDepth(p, o.x, o.z),
          y =
            p.level -
            (rest
              ? Math.max(0.102, d - 0.123)
              : Math.min(
                  0.156 + 0.022 * Math.sin(time * 0.7 + o.phase),
                  d * 0.53,
                ));
        f.x = o.x;
        f.z = o.z;
        g.position.set(
          o.x,
          clamp(
            T.MathUtils.lerp(g.position.y, y, Math.min(1, dt * 1.8)),
            p.level - d + 0.091,
            p.level - 0.097,
          ),
          o.z,
        );
        let beat = time * 4.4 + o.phase;
        g.rotation.y = o.angle + 0.058 * Math.sin(beat);
        g.userData.tail.rotation.x = 0.1 * Math.sin(beat - 0.8);
        g.userData.tail.children[0].rotation.z = 0.15 * Math.sin(beat - 1);
        g.userData.tail.position.x = 0.022 * Math.sin(beat - 3.1);
        g.userData.moving.forEach((part, i) => {
          let phase = beat - (i === 1 ? 3.1 : i * 0.38);
          part.morphTargetInfluences[0] = Math.cos(phase);
          part.morphTargetInfluences[1] = Math.sin(phase);
        });
        g.userData.tail.rotation.y = Math.sin(beat - 1.6) * 0.32;
        g.userData.body.rotation.y = 0;
        g.userData.fins.forEach(
          (v, i) => (v.rotation.z = Math.sin(time * 4 + o.phase + i) * 0.3),
        );
      } else if (o.kind === "plant") {
        if (f.type === "bubble") {
          let d = wetDepth(p, o.x, o.z);
          g.position.set(
            o.x,
            p.level - d + d * ((time * 0.38 + o.phase) % 1),
            o.z,
          );
          continue;
        }
        let floating = ["lotus", "lily", "leaf", "waterFlower"].includes(
          f.type,
        );
        if (f.type === "leaf") {
          let x = o.x + Math.sin(time * 0.22 + o.phase) * dt * p.flow * 0.06,
            z = o.z + Math.cos(time * 0.18 + o.phase) * dt * p.flow * 0.06;
          if (validPosition(p, x, z, 0.06)) {
            o.x = x;
            o.z = z;
            f.x = x;
            f.z = z;
          }
        }
        let rip = 0;
        for (let a of this.taps) {
          let age = time - a.z;
          if (age >= 0 && age < 3)
            rip +=
              Math.sin((Math.hypot(o.x - a.x, o.z - a.y) - age * 0.75) * 36) *
              Math.exp(-age) *
              Math.exp(
                -Math.pow(
                  (Math.hypot(o.x - a.x, o.z - a.y) - age * 0.75) * 6,
                  2,
                ),
              ) *
              0.012 *
              a.w;
        }
        g.position.set(
          o.x,
          floating
            ? p.level + 0.008 + Math.sin(time * 1.5 + o.phase) * 0.008 + rip
            : p.level - wetDepth(p, o.x, o.z) + 0.015,
          o.z,
        );
        if (f.type === "under")
          g.children.forEach(
            (b, j) =>
              (b.rotation.z = 0.13 * p.flow * Math.sin(time + j + o.phase)),
          );
        g.rotation.x =
          Math.sin(time + o.phase) * 0.035 * (floating ? 1 : p.flow);
        g.rotation.z = Math.cos(time + o.phase) * 0.035;
      } else if (o.kind === "fall") g.userData.water.uniforms.time.value = time;
      else if (o.kind === "spray") {
        for (let i = 0; i < g.count; i++) {
          let t = (time * 1.6 + rand(i + 9)) % 1;
          o.dummy.position.set(
            o.x +
              (rand(i + 23) - 0.5) * f.width +
              t * (rand(i + 45) - 0.5) * 0.24,
            p.level + 0.015 + Math.sin(t * Math.PI) * 0.11,
            o.z + 0.225 + t * 0.12,
          );
          o.dummy.scale.setScalar(Math.max(0.05, 1 - t));
          o.dummy.updateMatrix();
          g.setMatrixAt(i, o.dummy.matrix);
        }
        g.instanceMatrix.needsUpdate = true;
      } else if (o.kind === "dragon") {
        g.position.set(
          o.x + Math.sin(time * 0.7 + o.phase) * 0.45,
          p.level + 0.28 + Math.sin(time * 1.7) * 0.07,
          o.z + Math.cos(time * 0.6 + o.phase) * 0.38,
        );
        g.rotation.y = time * 0.6;
        g.userData.wings.forEach(
          (w, i) => (w.rotation.z = Math.sin(time * 38) * 0.7 * (i ? 1 : -1)),
        );
      } else if (o.kind === "bubbles") {
        for (let i = 0; i < g.count; i++) {
          let k = o.cell[Math.floor(rand(i + 77) * o.cell.length)],
            d = p.cells[k],
            t = (time * 0.22 + rand(i + 9)) % 1;
          o.dummy.position.set(
            points[k][0] + Math.sin(time + i) * 0.018,
            p.level - d + d * t,
            points[k][1],
          );
          o.dummy.scale.setScalar(
            (0.35 + rand(i) * 0.65) * Math.sin(t * 3.14159) ** 0.38,
          );
          o.dummy.updateMatrix();
          g.setMatrixAt(i, o.dummy.matrix);
        }
        g.instanceMatrix.needsUpdate = true;
      } else if (o.kind === "splash") {
        let age = time - o.start;
        if (age > 0.65) {
          this.group.remove(g);
          g.geometry.dispose();
          g.material.dispose();
          this.live.splice(this.live.indexOf(o), 1);
          continue;
        }
        for (let i = 0; i < g.count; i++) {
          let a = (i * 6.283) / g.count;
          o.dummy.position.set(
            o.x + Math.cos(a) * age * 0.4,
            p.level + Math.max(0, age * 0.85 - age * age * 1.4),
            o.z + Math.sin(a) * age * 0.4,
          );
          o.dummy.scale.setScalar(1 - age);
          o.dummy.updateMatrix();
          g.setMatrixAt(i, o.dummy.matrix);
        }
        g.instanceMatrix.needsUpdate = true;
      } else if (o.kind === "food" && time > o.end) {
        this.group.remove(g);
        g.geometry.dispose();
        g.material.dispose();
        this.live.splice(this.live.indexOf(o), 1);
      }
    }
  }
  render(camera, quality, target) {
    if (!this.surfaces.length) return;
    let r = this.renderer,
      sz = r.getDrawingBufferSize(new T.Vector2()),
      ratio = [0.55, 0.8, 1][quality],
      w = Math.max(2, Math.floor(sz.x * ratio)),
      h = Math.max(2, Math.floor(sz.y * ratio));
    if (this.ref.width !== w || this.ref.height !== h) {
      this.ref.setSize(w, h);
      this.mirror.setSize(Math.min(w, 768), Math.min(h, 768));
    }
    this.planes.set(camera.near, camera.far);
    for (let o of this.surfaces) o.w.visible = false;
    let auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    try {
      r.setRenderTarget(this.ref);
      r.render(this.scene, camera);
      let focus =
          this.surfaces.find((s) => s.p.id === this.selected) ||
          this.surfaces[0],
        mirror = camera.clone(),
        level = focus.p.level;
      mirror.position.y = 2 * level - camera.position.y;
      let look = target.clone();
      look.y = 2 * level - target.y;
      mirror.up.set(0, -1, 0);
      mirror.lookAt(look);
      mirror.updateMatrixWorld();
      this.mirrorVP.multiplyMatrices(
        mirror.projectionMatrix,
        mirror.matrixWorldInverse,
      );
      const cameraKey =
        camera.matrixWorld.elements.join(",") + ":" + level + ":" + quality;
      if (
        quality > 0 &&
        (this.cameraKey !== cameraKey ||
          this.time - (this.lastMirror ?? -1) > (quality === 1 ? 0.12 : 0.05))
      ) {
        this.lastMirror = this.time;
        this.cameraKey = cameraKey;
        let clip = r.clippingPlanes;
        r.clippingPlanes = [new T.Plane(new T.Vector3(0, 1, 0), -level)];
        r.setRenderTarget(this.mirror);
        r.render(this.scene, mirror);
        r.clippingPlanes = clip;
      }
      for (let o of this.surfaces)
        o.w.material.uniforms.hasMirror.value =
          quality > 0 && Math.abs(o.p.level - level) < 0.03 ? 1 : 0;
    } finally {
      r.shadowMap.autoUpdate = auto;
      r.clippingPlanes = [];
      r.setRenderTarget(null);
      for (let o of this.surfaces) o.w.visible = true;
    }
  }
}

export function waterObject(type) {
  if (type === "classic" || type === "veil") return koi(type, 0);
  if (type === "fall" || type === "tiers") return cascade(0.65, 0.65, type);
  if (type === "dragon") return dragonfly();
  if (type === "shell") return shell();
  if (type === "bubble")
    return new T.Mesh(new T.SphereGeometry(0.027, 12, 10), bubbleMaterial());
  if (type === "moss" || type === "stone") return floorObject(type);
  return aquaticPlant(type);
}
