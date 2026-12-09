import * as THREE from "three";
import { OrbitControls } from "./vendor/OrbitControls.js";

const colors = ["#161b22", "#12432b", "#1d7a45", "#2fbf65", "#5af78e"];

export function createChart(container, days, onSelect, onError) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setClearColor("#0d1117");
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.domElement.setAttribute("aria-label", "3D contribution calendar. Drag to rotate; use the controls below for keyboard access.");
  renderer.domElement.setAttribute("role", "img");
  container.replaceChildren(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, .1, 500);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.maxPolarAngle = Math.PI / 2 - .05;
  controls.minPolarAngle = .15;
  controls.minDistance = 8;
  controls.maxDistance = 180;
  controls.target.set(0, 0, 0);
  const ambient = new THREE.HemisphereLight("#ffffff", "#4b6153", 2);
  const light = new THREE.DirectionalLight("#ffffff", 3);
  light.position.set(-15, 30, 20);
  scene.add(ambient, light);
  const geometry = new THREE.BoxGeometry(.84, 1, .84);
  const material = new THREE.MeshStandardMaterial({ roughness: .8, metalness: 0 });
  const bars = new THREE.InstancedMesh(geometry, material, days.length);
  const matrix = new THREE.Object3D();
  const weeks = days.at(-1).week + 1;
  const maximum = Math.max(1, ...days.map(day => day.count));
  days.forEach((day, index) => {
    const height = .12 + day.count / maximum * 4;
    matrix.position.set(day.week - (weeks - 1) / 2, height / 2, day.row - 3);
    matrix.scale.set(1, height, 1);
    matrix.updateMatrix();
    bars.setMatrixAt(index, matrix.matrix);
    bars.setColorAt(index, new THREE.Color(colors[day.level]));
  });
  scene.add(bars);
  const bounds = new THREE.Box3().setFromObject(bars);
  const center = bounds.getCenter(new THREE.Vector3());
  controls.target.copy(center);
  let selected = -1;
  let frame = 0;
  const render = () => {
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0;
      renderer.render(scene, camera);
    });
  };
  controls.addEventListener("change", render);

  function reset() {
    // View the long calendar diagonally on phones, then fit every corner to the actual camera frustum.
    const direction = new THREE.Vector3(...(camera.aspect < 1.3 ? [1.4, 1.3, .7] : [.55, .9, 1])).normalize();
    const right = new THREE.Vector3().crossVectors(camera.up, direction).normalize();
    const up = new THREE.Vector3().crossVectors(direction, right);
    const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    let distance = controls.minDistance;
    for (const x of [bounds.min.x, bounds.max.x]) {
      for (const y of [bounds.min.y, bounds.max.y]) {
        for (const z of [bounds.min.z, bounds.max.z]) {
          const point = new THREE.Vector3(x, y, z).sub(center);
          distance = Math.max(distance,
            Math.abs(point.dot(right)) / (tangent * camera.aspect) + point.dot(direction),
            Math.abs(point.dot(up)) / tangent + point.dot(direction));
        }
      }
    }
    camera.position.copy(direction.multiplyScalar(distance * 1.12).add(center));
    controls.update();
    render();
  }
  const resize = () => {
    const { width, height } = container.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    reset();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let down;
  let hoverFrame = 0;
  function pick(event) {
    const box = renderer.domElement.getBoundingClientRect();
    pointer.set((event.clientX - box.left) / box.width * 2 - 1, -(event.clientY - box.top) / box.height * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObject(bars)[0];
    renderer.domElement.style.cursor = hit ? "pointer" : "grab";
    if (hit && hit.instanceId !== undefined && hit.instanceId !== selected) onSelect(hit.instanceId);
  }
  renderer.domElement.addEventListener("pointerdown", event => { down = { x: event.clientX, y: event.clientY }; });
  renderer.domElement.addEventListener("pointerup", event => {
    if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) < 8) pick(event);
    down = null;
  });
  renderer.domElement.addEventListener("pointercancel", () => { down = null; });
  renderer.domElement.addEventListener("pointermove", event => {
    if (event.pointerType !== "mouse" || event.buttons || hoverFrame) return;
    hoverFrame = requestAnimationFrame(() => { hoverFrame = 0; pick(event); });
  });
  renderer.domElement.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    onError("The browser lost the 3D graphics context. Reload to restore it, or use the daily data table.");
  });
  window.addEventListener("pagehide", event => {
    if (event.persisted) return;
    observer.disconnect();
    controls.dispose();
    geometry.dispose();
    material.dispose();
    renderer.dispose();
    cancelAnimationFrame(frame);
    cancelAnimationFrame(hoverFrame);
  }, { once: true });
  return {
    select(index) {
      if (selected >= 0) bars.setColorAt(selected, new THREE.Color(colors[days[selected].level]));
      selected = index;
      bars.setColorAt(index, new THREE.Color("#e6edf3"));
      bars.instanceColor.needsUpdate = true;
      render();
    },
    rotate(angle) {
      camera.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
      controls.update();
      render();
    },
    zoom(factor) {
      camera.position.sub(controls.target).multiplyScalar(factor).clampLength(controls.minDistance, controls.maxDistance).add(controls.target);
      controls.update();
      render();
    },
    reset,
  };
}
