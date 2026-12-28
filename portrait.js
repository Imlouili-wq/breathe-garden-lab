import * as T from "three";
import { feline, dispose } from "./feline.js";
let renderer;
export function portrait(p, angle = 0.32) {
  if (!renderer) {
    renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(520, 328);
  }
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-0.78, 0.78, 0.492, -0.492, 0.01, 20),
    cat = feline(p);
  scene.add(cat.root, new T.HemisphereLight(0xfffaff, 0xffdbbd, 1.66));
  let l = new T.DirectionalLight(0xffeee0, 2.1);
  l.position.set(3, 5, 4);
  scene.add(l);
  cat.root.rotation.y = angle;
  cat.root.scale.setScalar(p.age ? 1 : 1.24);
  camera.position.set(0, 1.14, 4);
  camera.lookAt(0, 0.355, -0.1);
  cat.pose(1, 0.5, "Осматривается");
  renderer.render(scene, camera);
  let img = document.createElement("img");
  img.src = renderer.domElement.toDataURL();
  img.alt = p.name;
  dispose(cat.root);
  return img;
}
