// Renders assets/hero.svg: an animated terminal session plus a rotating 3D sphere of stack icons.
//
// GitHub READMEs load SVGs through <img>, so no JavaScript runs on the page. three.js does the 3D work here
// at build time: it projects every icon through a perspective camera for each frame, and the frames are
// baked into CSS keyframes. The browser only replays the keyframes.
//
// Usage: GITHUB_TOKEN=... node render-hero.mjs [--layout wide|compact] [--out ../../assets/hero.svg]

import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Group, MathUtils, Object3D, PerspectiveCamera, Vector3 } from "three";
import subsetFont from "subset-font";

const here = dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, arg, i, all) => {
    if (arg.startsWith("--")) pairs.push([arg.slice(2), all[i + 1]]);
    return pairs;
  }, []),
);

const LOGIN = process.env.PROFILE_LOGIN ?? "weihanchen0725";

// Two layouts share one renderer. The README swaps to "compact" on narrow screens via <picture media>,
// because the wide hero shrinks its text to about 5px on a phone.
const LAYOUTS = {
  wide: {
    w: 960, h: 440, pad: 40, nameSize: 46, barW: 220,
    // Sphere sits right of the longest terminal line (~570px) with a clear gutter.
    sphere: { cx: 785, cy: 248, radius: 122, icon: 46 },
    // eta: null keeps "ETA" on the progress bar's line.
    y: { whoami: 96, name: 150, role: 182, migrate: 236, bar: 258, eta: null, gh: 326, stats: 358, cursor: 404 },
    role: "Software engineer · Supermicro · Santa Clara, CA",
    stats: (s) => `${s.contributions} contributions last year · ${s.repos} public repos · since ${s.since}`,
  },
  compact: {
    w: 480, h: 730, pad: 28, nameSize: 40, barW: 260,
    // Stacked under the terminal output instead of beside it.
    sphere: { cx: 240, cy: 568, radius: 106, icon: 40 },
    y: { whoami: 86, name: 132, role: 160, migrate: 212, bar: 232, eta: 272, gh: 322, stats: 350, cursor: 394 },
    role: "Software engineer · Supermicro",
    stats: (s) => `${s.contributions} contributions · ${s.repos} repos · since ${s.since}`,
  },
};
const LAYOUT_NAME = args.layout ?? "wide";
const L = LAYOUTS[LAYOUT_NAME];
if (!L) throw new Error(`unknown --layout ${LAYOUT_NAME}; expected ${Object.keys(LAYOUTS).join(" or ")}`);
const OUT = resolve(here, args.out ?? `../../assets/${LAYOUT_NAME === "wide" ? "hero" : `hero-${LAYOUT_NAME}`}.svg`);

// Terminal palette. One accent (phosphor green) on one cool grey family.
const C = {
  bg: "#0d1117",
  bar: "#161b22",
  border: "#30363d",
  fg: "#e6edf3",
  muted: "#8b949e",
  dim: "#484f58",
  accent: "#5af78e",
};

// Canvas and layout, in SVG user units, taken from the selected layout.
const W = L.w;
const H = L.h;
const TITLE_H = 44;
const PAD_X = L.pad;
const SPHERE = L.sphere;

// The sphere and README icon row contain the same tools.
const ICONS = [
  "react", "ts", "cs", "dotnet", "nextjs", "postgres", "docker", "linux",
  "vercel", "github", "materialui", "tailwind", "js", "java", "git", "githubactions",
  "sql-server", "mysql", "windows", "apple", "html", "css", "vscode",
];

const SPIN_SECONDS = 36;
const FRAMES = 72;

// ---------------------------------------------------------------------------------------------
// Live numbers. Missing token or API failure falls back to a line that still reads as a terminal.
// ---------------------------------------------------------------------------------------------
async function fetchStats() {
  const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;
  if (!token) return null;
  const query = `query($login: String!) {
    user(login: $login) {
      createdAt
      repositories(ownerAffiliations: OWNER, privacy: PUBLIC) { totalCount }
      contributionsCollection { contributionCalendar { totalContributions } }
    }
  }`;
  try {
    const res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables: { login: LOGIN } }),
    });
    const json = await res.json();
    const user = json?.data?.user;
    if (!user) throw new Error(JSON.stringify(json?.errors ?? json));
    return {
      contributions: user.contributionsCollection.contributionCalendar.totalContributions,
      repos: user.repositories.totalCount,
      since: new Date(user.createdAt).getUTCFullYear(),
    };
  } catch (error) {
    console.warn(`stats unavailable, using fallback line: ${error.message}`);
    return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Icon handling. Icons stay isolated as base64 <image> data so their internal ids never collide.
// ---------------------------------------------------------------------------------------------
async function loadIcons() {
  return Promise.all(
    ICONS.map(async (name) => {
      const path = name === "sql-server" ? join(here, "../../assets/sql-server.svg") : join(here, "icons", `${name}.svg`);
      const raw = await readFile(path);
      return { name, data: raw.toString("base64") };
    }),
  );
}

// ---------------------------------------------------------------------------------------------
// three.js scene: a tilted group spinning about its own Y axis, viewed by a perspective camera.
// ---------------------------------------------------------------------------------------------
const camera = new PerspectiveCamera(32, 1, 0.1, 100);
camera.position.set(0, 0, 4.2);
camera.lookAt(0, 0, 0);
camera.updateProjectionMatrix();
camera.updateMatrixWorld(true);

const tilt = new Group();
tilt.rotation.set(MathUtils.degToRad(20), 0, MathUtils.degToRad(-10));
const spin = new Group();
tilt.add(spin);

// Fibonacci lattice spreads the icons evenly, so none of them bunch up at the poles.
const nodes = ICONS.map((_, i) => {
  const y = 1 - (2 * (i + 0.5)) / ICONS.length;
  const r = Math.sqrt(1 - y * y);
  const theta = Math.PI * (3 - Math.sqrt(5)) * i;
  const node = new Object3D();
  node.position.set(Math.cos(theta) * r, y, Math.sin(theta) * r);
  spin.add(node);
  return node;
});

// Pixels per NDC unit, chosen so the unit sphere's equator lands on SPHERE.radius.
const edge = new Vector3(1, 0, 0).project(camera);
const ndcScale = SPHERE.radius / edge.x;
const toScreen = (world) => {
  const ndc = world.clone().project(camera);
  return { x: SPHERE.cx + ndc.x * ndcScale, y: SPHERE.cy - ndc.y * ndcScale };
};

function sampleFrames() {
  const frames = [];
  for (let f = 0; f <= FRAMES; f++) {
    spin.rotation.y = (f / FRAMES) * Math.PI * 2;
    tilt.updateMatrixWorld(true);
    frames.push(
      nodes.map((node) => {
        const world = node.getWorldPosition(new Vector3());
        const depth = (world.z + 1) / 2; // 0 = far side, 1 = nearest the camera
        const perspective = camera.position.z / (camera.position.z - world.z);
        return { ...toScreen(world), depth, scale: perspective * (0.55 + 0.45 * depth) };
      }),
    );
  }
  return frames;
}

// Latitude rings never move while the sphere spins about its axis, so they render once, split into
// the half facing the camera and the half behind the sphere.
function latitudeRings() {
  tilt.updateMatrixWorld(true);
  const paths = { front: [], back: [] };
  for (const lat of [-60, -30, 0, 30, 60]) {
    const y = Math.sin(MathUtils.degToRad(lat));
    const r = Math.cos(MathUtils.degToRad(lat));
    let side = null;
    let current = [];
    for (let s = 0; s <= 120; s++) {
      const a = (s / 120) * Math.PI * 2;
      const world = new Vector3(Math.cos(a) * r, y, Math.sin(a) * r).applyMatrix4(tilt.matrixWorld);
      const facing = world.clone().dot(camera.position.clone().sub(world)) > 0 ? "front" : "back";
      const p = toScreen(world);
      if (facing !== side && current.length) {
        current.push(p);
        paths[side].push(current);
        current = [];
      }
      side = facing;
      current.push(p);
    }
    if (current.length) paths[side].push(current);
  }
  const d = (list) =>
    list.map((pts) => pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("")).join("");
  return { front: d(paths.front), back: d(paths.back) };
}

// Apparent outline of a sphere seen in perspective: the cone tangent to it from the camera.
function silhouetteRadius() {
  const halfAngle = Math.asin(1 / camera.position.z);
  return (Math.tan(halfAngle) / Math.tan(MathUtils.degToRad(camera.fov / 2))) * ndcScale;
}

// ---------------------------------------------------------------------------------------------
// SVG assembly
// ---------------------------------------------------------------------------------------------
const n1 = (v) => (Math.round(v * 10) / 10).toString();
const n2 = (v) => (Math.round(v * 100) / 100).toString();
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function sphereMarkup(icons, frames) {
  const keyframes = [];
  const front = [];
  const back = [];
  const half = SPHERE.icon / 2;

  icons.forEach((icon, i) => {
    const move = [];
    const opFront = [];
    const opBack = [];
    frames.forEach((frame, f) => {
      const p = frame[i];
      const pct = `${n2((f / FRAMES) * 100)}%`;
      const alpha = 0.16 + 0.84 * Math.pow(p.depth, 1.6);
      move.push(`${pct}{transform:translate(${n1(p.x)}px,${n1(p.y)}px) scale(${n2(p.scale)})}`);
      opFront.push(`${pct}{opacity:${p.depth >= 0.5 ? n2(alpha) : 0}}`);
      opBack.push(`${pct}{opacity:${p.depth < 0.5 ? n2(alpha) : 0}}`);
    });
    keyframes.push(`@keyframes m${i}{${move.join("")}}`);
    keyframes.push(`@keyframes f${i}{${opFront.join("")}}`);
    keyframes.push(`@keyframes b${i}{${opBack.join("")}}`);

    // The static transform equals frame 0, so reduced motion shows a still, correctly placed sphere.
    const p0 = frames[0][i];
    const still = `transform:translate(${n1(p0.x)}px,${n1(p0.y)}px) scale(${n2(p0.scale)})`;
    const a0 = n2(0.16 + 0.84 * Math.pow(p0.depth, 1.6));
    const use = (layer, opacity) =>
      `<use href="#ic-${icon.name}" x="-${half}" y="-${half}" width="${SPHERE.icon}" height="${SPHERE.icon}" ` +
      `class="spin" style="${still};opacity:${opacity};animation-name:m${i},${layer}${i}"/>`;
    front.push(use("f", p0.depth >= 0.5 ? a0 : 0));
    back.push(use("b", p0.depth < 0.5 ? a0 : 0));
  });

  const symbols = icons
    .map(
      (icon) =>
        `<symbol id="ic-${icon.name}" viewBox="0 0 256 256"><image width="256" height="256" href="data:image/svg+xml;base64,${icon.data}"/></symbol>`,
    )
    .join("");

  return { keyframes: keyframes.join("\n"), symbols, front: front.join("\n"), back: back.join("\n") };
}

// A terminal line types itself out: a background-coloured cover slides right one character at a time.
// The prompt stays hidden until the previous command finishes, as in a real shell.
let typeIndex = 0;
function typedLine({ x, y, size, prompt, command, start, cps = 30 }) {
  const charW = size * 0.6;
  const width = (command.length + 1) * charW;
  const duration = Math.max(0.3, command.length / cps);
  const id = typeIndex++;
  return {
    markup:
      `<text x="${x}" y="${y}" class="t" font-size="${size}" style="animation:appear .01s linear ${n2(Math.max(0, start - 0.2))}s both"><tspan class="p">${prompt}</tspan> ${esc(command)}</text>` +
      `<rect x="${x + 2 * charW}" y="${y - size}" width="${width}" height="${size * 1.45}" fill="${C.bg}" ` +
      `class="cover" style="--w:${n1(width)}px;animation:type${id} ${n2(duration)}s steps(${command.length}) ${start}s both"/>`,
    keyframes: `@keyframes type${id}{from{transform:translateX(0)}to{transform:translateX(${n1(width)}px)}}`,
    end: start + duration,
  };
}

async function render() {
  const [stats, icons, regular, bold] = await Promise.all([
    fetchStats(),
    loadIcons(),
    readFile(join(here, "fonts", "JetBrainsMono-Regular.ttf")),
    readFile(join(here, "fonts", "JetBrainsMono-Bold.ttf")),
  ]);

  // Each layout words the stats line to fit its width at 15px.
  const statsLine = stats
    ? L.stats({ ...stats, contributions: stats.contributions.toLocaleString("en-US") })
    : "API rate limited. Retrying after coffee.";

  const size = 17;
  const x = PAD_X;
  const Y = L.y;
  const lines = [];
  const kf = [];

  // Timeline: the whole session finishes in about 6 seconds; the pause before "ETA" is the joke's beat.
  const whoami = typedLine({ x, y: Y.whoami, size, prompt: "$", command: "whoami", start: 0.3 });
  const nameAt = whoami.end + 0.15;
  const migrate = typedLine({
    x, y: Y.migrate, size, prompt: "$", command: "./migrate --from webforms --to react", start: nameAt + 0.45,
  });
  const barStart = migrate.end + 0.2;
  const barDuration = 1.4;
  const etaAt = barStart + barDuration + 0.7;
  const gh = typedLine({ x, y: Y.gh, size, prompt: "$", command: `gh api graphql -F login=${LOGIN}`, start: etaAt + 0.45 });
  const outAt = gh.end + 0.25;
  const cursorAt = outAt + 0.3;

  for (const line of [whoami, migrate, gh]) {
    lines.push(line.markup);
    kf.push(line.keyframes);
  }

  const appear = (t) => `animation:appear .01s linear ${n2(t)}s both`;
  const barX = x;
  const barY = Y.bar;
  // Bar width is per layout; on wide it stays short so "ETA: please stop asking" clears the sphere.
  const barW = L.barW;
  const barH = 14;
  // ETA either trails the bar (wide) or drops to its own line (compact).
  const etaX = Y.eta == null ? barX + barW + 66 : x;
  const etaY = Y.eta == null ? barY + 12 : Y.eta;

  lines.push(
    `<text x="${x}" y="${Y.name}" class="name" style="${appear(nameAt)}">Wei-Han Chen</text>`,
    `<text x="${x}" y="${Y.role}" class="t m" font-size="${size}" style="${appear(nameAt)}">${esc(L.role)}</text>`,
    `<g style="${appear(barStart)}">` +
      `<rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="2" fill="none" stroke="${C.border}"/>` +
      `<rect x="${barX + 3}" y="${barY + 3}" width="${n1((barW - 6) * 0.99)}" height="${barH - 6}" rx="1" fill="${C.accent}" class="fill" style="animation:fill ${barDuration}s cubic-bezier(.16,1,.3,1) ${n2(barStart)}s both"/>` +
      `</g>`,
    `<text x="${barX + barW + 16}" y="${barY + 12}" class="t" font-size="${size}" style="${appear(barStart + barDuration)}">99%</text>`,
    `<text x="${etaX}" y="${etaY}" class="t m" font-size="${size}" style="${appear(etaAt)}">ETA: please stop asking</text>`,
    `<text x="${x}" y="${Y.stats}" class="t m" font-size="15" style="${appear(outAt)}">${esc(statsLine)}</text>`,
    `<g style="${appear(cursorAt)}"><text x="${x}" y="${Y.cursor}" class="t" font-size="${size}"><tspan class="p">$</tspan></text>` +
      `<rect x="${x + 2 * size * 0.6}" y="${Y.cursor - size + 2}" width="${size * 0.6}" height="${size + 2}" fill="${C.accent}" class="cursor"/></g>`,
  );

  // Subset the font to the glyphs this SVG uses; the full TTFs would add ~230 KB.
  const glyphs = [...new Set(lines.join("").replace(/<[^>]+>/g, "") + "weihan@supermicro:~/legacy$0123456789,·")].join("");
  const [reg, bld] = await Promise.all([
    subsetFont(regular, glyphs, { targetFormat: "woff2" }),
    subsetFont(bold, "Wei-Han Chen", { targetFormat: "woff2" }),
  ]);

  const frames = sampleFrames();
  const sphere = sphereMarkup(icons, frames);
  const rings = latitudeRings();
  const silhouette = silhouetteRadius();

  const css = `
@font-face{font-family:"JBM";src:url(data:font/woff2;base64,${Buffer.from(reg).toString("base64")}) format("woff2");font-weight:400}
@font-face{font-family:"JBM";src:url(data:font/woff2;base64,${Buffer.from(bld).toString("base64")}) format("woff2");font-weight:700}
text{font-family:"JBM",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:pre}
.t{fill:${C.fg}}
.m{fill:${C.muted}}
.p{fill:${C.accent};font-weight:700}
.title{fill:${C.muted};font-size:13px}
.name{fill:${C.fg};font-size:${L.nameSize}px;font-weight:700;letter-spacing:-0.02em}
.cover{transform:translateX(var(--w))}
.fill{transform-box:fill-box;transform-origin:0 50%}
.cursor{animation:blink 1.1s steps(1) infinite}
.spin{animation-duration:${SPIN_SECONDS}s;animation-timing-function:linear;animation-iteration-count:infinite}
@keyframes appear{from{opacity:0}to{opacity:1}}
@keyframes fill{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes blink{0%{opacity:1}50%{opacity:0}}
${kf.join("\n")}
${sphere.keyframes}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="title desc">
<title id="title">Wei-Han Chen, software engineer at Supermicro</title>
<desc id="desc">A terminal session. whoami prints Wei-Han Chen, software engineer at Supermicro in Santa Clara, California. A Web Forms to React migration progress bar stops at 99 percent with the note: ETA, please stop asking. A GitHub stats query prints: ${esc(statsLine)}. Beside it, a 3D sphere of the technologies he uses rotates slowly.</desc>
<style>${css}</style>
<defs>
<clipPath id="win"><rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="14"/></clipPath>
${sphere.symbols}
</defs>
<g clip-path="url(#win)">
<rect width="${W}" height="${H}" fill="${C.bg}"/>
<rect width="${W}" height="${TITLE_H}" fill="${C.bar}"/>
<line x1="0" y1="${TITLE_H + 0.5}" x2="${W}" y2="${TITLE_H + 0.5}" stroke="${C.border}"/>
<circle cx="24" cy="22" r="6" fill="${C.border}"/><circle cx="44" cy="22" r="6" fill="${C.border}"/><circle cx="64" cy="22" r="6" fill="${C.border}"/>
<text x="${W / 2}" y="27" text-anchor="middle" class="title">weihan@supermicro: ~/legacy</text>
${lines.join("\n")}
<g fill="none" stroke="${C.accent}" stroke-linecap="round">
<circle cx="${SPHERE.cx}" cy="${SPHERE.cy}" r="${n1(silhouette)}" stroke-opacity=".22"/>
<path d="${rings.back}" stroke-opacity=".07" stroke-dasharray="2 5"/>
</g>
${sphere.back}
<path d="${rings.front}" fill="none" stroke="${C.accent}" stroke-opacity=".2"/>
${sphere.front}
</g>
<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="14.5" fill="none" stroke="${C.border}"/>
</svg>
`;

  await writeFile(OUT, svg);
  console.log(`wrote ${OUT} (${LAYOUT_NAME}, ${(svg.length / 1024).toFixed(1)} KB, stats=${stats ? "live" : "fallback"})`);
}

await render();
