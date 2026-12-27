import * as T from "three";
import { points } from "./terrain-math.js";
export const worlds = [
  ["Сказочный лес", "#6fa9af", "#fff5c3", "#a1b679", "#386958", "#fff0bb", 0],
  ["Японские горы", "#789fc3", "#f9efda", "#98b0b4", "#456678", "#fff6e2", 1],
  ["Розовый закат", "#a085be", "#ffccae", "#d88795", "#79557d", "#ffc18f", 2],
  ["Звёздное небо", "#15183e", "#947fb3", "#535882", "#23264f", "#b5c6ff", 3],
  ["Цветущая сакура", "#90bad1", "#ffe9dc", "#efb3bf", "#a46880", "#ffded2", 2],
  ["Бамбуковый лес", "#639491", "#f8f2af", "#94b479", "#315d4a", "#fff3b6", 0],
  ["Туманная долина", "#88a9bd", "#e3edf0", "#95b2b2", "#587581", "#e1efff", 1],
];
const tau = Math.PI * 2;
const rng = (seed) => () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
const maps = import.meta.glob("./gardenSky*.jpg", {
  eager: true,
  query: "?url",
  import: "default",
});
export function preview(i) {
  let img = document.createElement("img");
  img.src = maps["./gardenSkyThumb" + i + ".jpg"];
  img.alt = "";
  return img;
}
export function sky(scene) {
  const u = {
    a: { value: null },
    b: { value: null },
    fade: { value: 1 },
    blur: { value: 0 },
    fog: { value: 0 },
    beam: { value: 0 },
    t: { value: 0 },
    stars: { value: 0 },
    mist: { value: new T.Color() },
  };
  const m = new T.ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    uniforms: u,
    vertexShader: `
 varying vec2 v; varying vec3 aim;varying float aspect;
 void main(){v=position.xy;aspect=projectionMatrix[1][1]/projectionMatrix[0][0];aim=-vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);gl_Position=vec4(position.xy,1.,1.);}`,
    fragmentShader: `
 varying vec2 v;varying float aspect;varying vec3 aim;uniform sampler2D a,b;uniform vec3 mist;uniform float fade,blur,fog,beam,t,stars;
 float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.54);}
 void main(){
 float x=atan(aim.x,-aim.z)+v.x*aspect*.647;
 vec2 p=vec2(x/6.2831853+.5,.564+v.y*.309+aim.y*.13);
 p.x+=.001*sin(x*23.+t*.6)*sin(p.y*18.+t*.17);vec3 col=textureLod(b,p,blur).rgb;if(fade<1.)col=mix(textureLod(a,p,blur).rgb,col,fade);
 float shafts=pow(.5+.5*sin(x*38.+v.y*5.+sin(x*15.+t*.08)),6.);
 col+=beam*vec3(1.,.89,.56)*(.09*shafts+.035)*(.66+v.y*.35);
 col=mix(col,mist,fog*(.35+.065*sin(v.y*7.+t*.14+sin(x*8.))));
 vec2 grid=p*vec2(171.,57.);float n=hash(floor(grid));
 col+=stars*step(.91,n)*(.63+.36*sin(t*1.7+n*670.))*exp(-length(fract(grid)-.5)*22.);
 gl_FragColor=vec4(col,1.);
 #include <colorspace_fragment>
 }`,
  });
  let quad = new T.Mesh(new T.PlaneGeometry(2, 2), m);
  quad.frustumCulled = false;
  quad.renderOrder = -9999;
  quad.raycast = () => {};
  scene.add(quad);
  let key = "",
    start = 0,
    request = 0;
  const loader = new T.TextureLoader();
  const motes = new T.BufferGeometry(),
    pts = [],
    random = rng(137);
  for (let i = 0; i < 98; i++) {
    let r = 6 + random() * 7;
    pts.push(r * Math.cos(i * 2.4), random() * 7 - 3, r * Math.sin(i * 2.4));
  }
  motes.setAttribute("position", new T.Float32BufferAttribute(pts, 3));
  let fire = new T.Points(
    motes,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { t: u.t, f: { value: 1 } },
      vertexShader: `uniform float t;varying float k;void main(){float a=position.x+t*.72;k=.55+.45*sin(a*2.+position.z);vec4 p=modelViewMatrix*vec4(position+vec3(.29*sin(a),.34*cos(a),.28*sin(a*.6)),1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(280./-p.z,3.,22.);}`,
      fragmentShader: `uniform float f;varying float k;void main(){float r=distance(gl_PointCoord,vec2(.5));gl_FragColor=vec4(1.,.93,.55,f*k*(1.-smoothstep(.0,.48,r)));}`,
    }),
  );
  scene.add(fire);
  const trees = new T.InstancedMesh(
    new T.SphereGeometry(1, 8, 5),
    new T.MeshStandardMaterial({
      roughness: 1,
      transparent: true,
      opacity: 0.41,
      depthWrite: false,
    }),
    180,
  );
  let d = new T.Object3D();
  for (let i = 0; i < 180; i++) {
    let a = i * 2.399,
      r = 8 + random() * 10;
    d.position.set(
      r * Math.cos(a) + random() * 2,
      -6 + random() * 10,
      r * Math.sin(a) + random() * 2,
    );
    d.scale.set(0.034 + random() * 0.063, 0.016, 0.095 + random() * 0.105);
    d.rotation.set(i * 0.3, i, i * 1.7);
    d.updateMatrix();
    trees.setMatrixAt(i, d.matrix);
    trees.setColorAt(i, new T.Color().setScalar(0.62 + random() * 0.42));
  }
  scene.add(trees);
  return {
    update(s, night) {
      let id = s.env,
        w = worlds[id],
        k = id + ":" + night;
      if (k !== key) {
        const serial = ++request;
        loader.load(
          maps["./gardenSky" + (id + (night ? 7 : 0)) + ".jpg"],
          (map) => {
            if (serial !== request) {
              map.dispose();
              return;
            }
            map.colorSpace = T.SRGBColorSpace;
            map.wrapS = T.RepeatWrapping;

            if (u.a.value !== u.b.value) u.a.value?.dispose();
            u.a.value = u.b.value || map;
            u.b.value = map;
            start = u.a.value === map ? -2 : performance.now() / 1000;
            u.fade.value = start < 0 ? 1 : 0;
          },
        );
        key = k;
        trees.material.color.set(id === 4 ? "#ffbbd9" : w[3]);
        trees.count = [54, 12, 18, 0, 85, 53, 14][id];
        trees.visible = id !== 3;
      }
      u.blur.value = s.blur * 5.5;
      u.fog.value = s.fog * (id === 6 ? 1.6 : 1);
      u.beam.value = night || id === 3 ? 0 : s.beam;
      u.stars.value = night || id === 3 ? s.stars : 0;
      u.mist.value.set(night ? "#475279" : w[2]);
      fire.visible = night || id === 3;
      fire.material.uniforms.f.value = s.flies;
    },
    tick(t, wind) {
      u.t.value = t;
      u.fade.value = T.MathUtils.smoothstep(t - start, 0, 1.05);
      trees.rotation.y = 0.055 * wind * Math.sin(t * 0.55);
      trees.position.y = 0.43 * wind * Math.sin(t * 0.76);
    },
  };
}
export const soils = ["#8c7058", "#ad9575", "#70604a", "#9b7563"];
export function pedestal(earth, s, mode) {
  const key = [mode, s.shape, s.soil].join();
  if (earth.key === key) return;
  earth.key = key;
  const group = earth.group;
  for (let m of group.children) {
    m.geometry.dispose();
    m.material.dispose();
  }
  group.clear();
  let rand = rng(43),
    n = earth.edge.length,
    shade = soils[s.soil],
    base = ["#567141", "#737570", "#573527", shade][mode];
  let rings = [
    [0, 0, "#839852"],
    [0.32, -0.035, "#819d56"],
    [0.85, -0.093, "#658440"],
    [1, -0.21, "#536c3b"],
    [0.99, -0.31, shade],
    [0.96, -0.55, shade],
    [0.95, -0.85, shade],
    [0.89, -1.16, shade],
    [0.87, -1.26, "#46352c"],
  ];
  if (mode === 3)
    rings.push(
      [0.63, -1.61, shade],
      [0.28, -1.97, "#523c33"],
      [0, -2.16, "#43372f"],
    );
  else
    rings.push(
      [1, -1.26, base],
      [1.026, -1.32, base],
      [1.032, -1.41, base],
      [1.03, -1.45, mode === 2 ? "#b18b52" : base],
      [1.03, -1.48, base],
      [1, -1.64, base],
      [0.9, -1.67, base],
      [0.897, -1.79, base],
      [0, -1.79, base],
    );
  const g = (earth.g = new T.BufferGeometry()),
    indices = [],
    pos = [],
    col = [],
    edge = [];
  for (let i = 0; i < n; i++) {
    let [x, z] = points[earth.edge[i]],
      r = Math.hypot(x, z),
      a = Math.atan2(z, x),
      c = Math.cos(a),
      d = Math.sin(a);
    let radius = [
      r + 0.32,
      Math.max(r + 0.12, 6.04),
      r + 0.51 + 0.35 * Math.cos(a * 3 + 1) + 0.09 * Math.sin(7 * a),
      Math.max(r + 0.16, 7.23 / Math.hypot(c, 1.34 * d)),
    ][s.shape];
    let irregular =
      0.07 * Math.sin(a * 17) + 0.039 * Math.cos(a * 29) + 0.023 * rand();
    edge.push([c, d, radius + irregular, a]);
    for (let [j, [f, y, color]] of rings.entries()) {
      let k = i * rings.length + j,
        l = ((i + 1) % n) * rings.length + j;
      if (j) indices.push(k - 1, l - 1, k, k, l - 1, l);
      let natural = j < 9 || mode === 3;
      let h =
        j < 3
          ? r + (radius + irregular - r) * f
          : (radius + irregular * (natural ? 1.2 : mode === 2 ? 0 : 1)) * f;
      pos.push(
        h * c,
        y +
          (natural && j > 1 && j < 7 ? irregular * (j === 5 ? 1.23 : 0.53) : 0),
        h * d,
      );
      let tint = new T.Color(color).multiplyScalar(
        (natural
          ? 0.89 + 0.14 * rand() + 0.085 * Math.sin(33 * a + j)
          : 0.97 + 0.026 * Math.cos(21 * a)) *
          ([1, 1, 1, 1, 0.95, 0.77, 0.89, 0.53, 0.44][j] ?? 1),
      );
      if (j === 4)
        tint.lerp(new T.Color("#587438"), 0.38 + 0.35 * Math.sin(a * 11));
      col.push(...tint.toArray());
    }
  }
  g.setIndex(indices);
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  let mat = new T.MeshStandardMaterial({
    roughness: 0.96,
    vertexColors: true,
    side: T.DoubleSide,
  });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader =
      "varying vec3 earthP;\n" +
      sh.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nearthP=position;",
      );
    sh.fragmentShader =
      "varying vec3 earthP;\n" +
      sh.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
 float w=sin(earthP.x*6.+earthP.z*5.)+.6*sin(earthP.z*12.-earthP.x*7.);
 float grain=sin(earthP.y*84.+w)*.044+sin(earthP.y*24.+w)*.048;
 diffuseColor.rgb*=1.+grain+.045*sin(earthP.x*75.+w)*cos(earthP.z*77.-earthP.y*120.);`,
      );
  };
  let mesh = new T.Mesh(g, mat);
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  let obj = new T.Object3D();
  for (let kind = 0; kind < 3; kind++) {
    let count = [280, 252, 116][kind],
      m = new T.InstancedMesh(
        new T.SphereGeometry(1, 8, 6),
        new T.MeshStandardMaterial({ roughness: 0.95 }),
        count,
      );
    for (let i = 0; i < count; i++) {
      let [c, d, r, a] = edge[Math.floor(rand() * n)],
        l = rand();
      let rad = r + (kind === 0 ? -0.048 : kind === 1 ? -0.118 : 0.008),
        y = kind === 0 ? -0.15 : kind === 1 ? 0.018 : -0.16 - l * 0.16;
      obj.position.set(rad * c, y, rad * d);
      obj.rotation.set(
        kind === 1 ? 0.22 + rand() : 0,
        -a + Math.PI / 2,
        kind === 1 ? rand() * 1.8 - 0.9 : 0.06 * Math.sin(i),
      );
      if (kind === 0)
        obj.scale.set(0.12 + l * 0.22, 0.08 + rand() * 0.106, 0.12);
      if (kind === 1) obj.scale.set(0.029, 0.086 + l * 0.133, 0.043);
      if (kind === 2)
        obj.scale.set(0.04 + rand() * 0.046, 0.11 + l * 0.23, 0.06);
      obj.updateMatrix();
      m.setMatrixAt(i, obj.matrix);
      m.setColorAt(
        i,
        new T.Color(["#64863e", "#b6c66b", "#618343"][kind]).multiplyScalar(
          0.64 + 0.55 * rand(),
        ),
      );
    }
    m.receiveShadow = true;
    group.add(m);
  }
  earth.stride = rings.length;
  earth.update(earth.terrain);
}
