import { cp, mkdir, rm } from "node:fs/promises";

const root = new URL("../../", import.meta.url);
const out = new URL(".pages/", root);
await rm(out, { recursive: true, force: true });
await cp(new URL("docs/", root), out, { recursive: true });
await mkdir(new URL("assets/", out), { recursive: true });
for (const name of ["contributions.json", "workflow.svg"]) {
  await cp(new URL(`assets/${name}`, root), new URL(`assets/${name}`, out));
}
await cp(new URL("profile-3d-contrib/profile-terminal.svg", root), new URL("assets/contributions.svg", out));
await mkdir(new URL("vendor/", out), { recursive: true });
for (const name of ["three.module.js", "three.core.js"]) {
  await cp(new URL(`node_modules/three/build/${name}`, import.meta.url), new URL(`vendor/${name}`, out));
}
await cp(new URL("node_modules/three/examples/jsm/controls/OrbitControls.js", import.meta.url), new URL("vendor/OrbitControls.js", out));
await cp(new URL("node_modules/three/LICENSE", import.meta.url), new URL("vendor/three-LICENSE.txt", out));
await cp(new URL("fonts/JetBrainsMono-Regular.ttf", import.meta.url), new URL("assets/JetBrainsMono-Regular.ttf", out));
await cp(new URL("fonts/JetBrainsMono-OFL.txt", import.meta.url), new URL("assets/JetBrainsMono-OFL.txt", out));
console.log("Built .pages with local three.js modules and the generated contribution snapshot.");
