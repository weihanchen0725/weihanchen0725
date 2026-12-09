import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { createCalendar, generateSnake, renderSnakeSvg, simulateRound } from "./snake.mjs";

const DAY = 86_400_000;

function snapshot({ start = "2026-01-04", days = 14, count = () => 0 } = {}) {
  const weeks = [];
  let totalContributions = 0;
  for (let i = 0; i < days; i++) {
    const date = new Date(Date.parse(`${start}T00:00:00Z`) + i * DAY);
    if (!weeks.length || date.getUTCDay() === 0) weeks.push({ contributionDays: [] });
    const contributionCount = count(i);
    totalContributions += contributionCount;
    weeks.at(-1).contributionDays.push({
      date: date.toISOString().slice(0, 10),
      contributionCount,
      contributionLevel: contributionCount ? "FIRST_QUARTILE" : "NONE",
    });
  }
  return { login: "weihanchen0725", generatedAt: "2026-12-08T12:00:00.000Z", totalContributions, weeks };
}

const key = ({ x, y }) => `${x},${y}`;
const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

function checkRound(data) {
  const model = generateSnake(data);
  const food = new Map(model.cells.filter((cell) => cell.count > 0).map((cell) => [key(cell), cell]));
  const eaten = new Set();
  assert.equal(model.cycle.length, model.width * 7);
  assert.equal(new Set(model.cycle.map(key)).size, model.cycle.length);
  assert.equal(distance(model.cycle.at(-1), model.cycle[0]), 1);
  assert.equal(model.cells.find((cell) => key(cell) === key(model.frames[0].head)).padding, true);

  for (const [index, frame] of model.frames.entries()) {
    if (food.has(key(frame.head))) eaten.add(key(frame.head));
    assert.equal(frame.consumedCount, eaten.size, `consumption at step ${index}`);
    assert.equal(frame.body.length, 1 + eaten.size, `growth at step ${index}`);
    assert.equal(new Set(frame.body.map(key)).size, frame.body.length, `collision at step ${index}`);
    assert.deepEqual(frame.body[0], frame.head);
    for (const point of frame.body) {
      assert.ok(Number.isInteger(point.x) && point.x >= 0 && point.x < model.width);
      assert.ok(Number.isInteger(point.y) && point.y >= 0 && point.y < 7);
    }
    for (let segment = 1; segment < frame.body.length; segment++) {
      assert.equal(distance(frame.body[segment - 1], frame.body[segment]), 1);
    }
    if (index) {
      assert.equal(distance(model.frames[index - 1].head, frame.head), 1);
      assert.equal(frame.body.length - model.frames[index - 1].body.length, frame.ate ? 1 : 0);
    }
  }
  assert.equal(eaten.size, food.size);
  assert.equal(model.frames.at(-1).body.length, food.size + 1);
  return model;
}

test("calendar dates retain Sunday-first rows and reserve gray padding even for full weeks", () => {
  const input = snapshot({ start: "2026-01-01", days: 10, count: (i) => i === 3 ? 9 : 0 });
  const before = structuredClone(input);
  const board = createCalendar(input);
  assert.equal(board.width, 4);
  assert.equal(board.height, 7);
  assert.equal(board.calendarColumns, 2);
  assert.equal(board.paddingColumns, 2);
  assert.deepEqual(board.cells.filter((cell) => cell.date).map(({ date, x, y }) => [date, x, y]), [
    ["2026-01-01", 0, 4], ["2026-01-02", 0, 5], ["2026-01-03", 0, 6],
    ["2026-01-04", 1, 0], ["2026-01-05", 1, 1], ["2026-01-06", 1, 2],
    ["2026-01-07", 1, 3], ["2026-01-08", 1, 4], ["2026-01-09", 1, 5], ["2026-01-10", 1, 6],
  ]);
  assert.equal(board.cells.filter((cell) => cell.padding).length, 18);
  assert.ok(board.cells.filter((cell) => cell.padding).every((cell) => cell.count === 0 && cell.date === null));
  assert.deepEqual(input, before);
});

for (const [name, data] of [
  ["zero-food", snapshot()],
  ["sparse partial weeks", snapshot({ start: "2026-01-01", days: 27, count: (i) => [0, 2, 8, 26].includes(i) ? 5 : 0 })],
  ["fully green annual calendar", snapshot({ start: "2025-12-07", days: 365, count: () => 1 })],
  ["one green day", snapshot({ start: "2026-01-07", days: 1, count: () => 17 })],
  ["empty calendar", snapshot({ days: 0 })],
]) {
  test(`${name}: every movement is bounded, adjacent, collision-free, and grows only for new food`, () => {
    checkRound(data);
  });
}

test("reset is a separate event that restores the initial body and clears consumed food", () => {
  const data = snapshot({ days: 21, count: () => 2 });
  const first = generateSnake(data);
  const second = simulateRound(createCalendar(data));
  assert.deepEqual(second.frames, first.frames);
  assert.deepEqual(second.growthSteps, first.growthSteps);
  assert.equal(first.reset.type, "reset");
  assert.equal(first.reset.consumedCount, 0);
  assert.deepEqual(first.reset.body, [first.cycle[0]]);
  assert.deepEqual(first.reset.head, first.frames[0].head);
  assert.ok(first.frames.at(-1).body.length > first.reset.body.length);
  assert.ok(first.round.totalSteps > first.frames.length);
  assert.equal(first.round.totalSteps - first.frames.length, first.round.pauseSteps);
});

test("invalid dates, counts, levels, totals and incoherent weeks are rejected with actionable errors", () => {
  const cases = [
    ["invalid date", (d) => { d.weeks[0].contributionDays[0].date = "2026-02-30"; }, /date/i],
    ["date format", (d) => { d.weeks[0].contributionDays[0].date = "2026-1-4"; }, /date/i],
    ["negative count", (d) => { d.weeks[0].contributionDays[0].contributionCount = -1; }, /count/i],
    ["fractional count", (d) => { d.weeks[0].contributionDays[0].contributionCount = 1.5; }, /count/i],
    ["string count", (d) => { d.weeks[0].contributionDays[0].contributionCount = "1"; }, /count/i],
    ["unsafe count", (d) => { d.weeks[0].contributionDays[0].contributionCount = Number.MAX_SAFE_INTEGER + 1; }, /count/i],
    ["unknown level", (d) => { d.weeks[0].contributionDays[0].contributionLevel = "GREEN"; }, /level/i],
    ["zero green cell", (d) => { d.weeks[0].contributionDays[0].contributionLevel = "FIRST_QUARTILE"; }, /level|count/i],
    ["nonzero NONE cell", (d) => {
      d.weeks[0].contributionDays[0].contributionCount = 1;
      d.totalContributions = 1;
    }, /level|count/i],
    ["wrong total", (d) => { d.totalContributions = 1; }, /total/i],
    ["duplicate date", (d) => { d.weeks[0].contributionDays[1].date = "2026-01-04"; }, /date|consecutive/i],
    ["missing day", (d) => { d.weeks[0].contributionDays.splice(2, 1); }, /date|consecutive/i],
    ["wrong week", (d) => { d.weeks[1].contributionDays.unshift(d.weeks[0].contributionDays.pop()); }, /week/i],
    ["empty week", (d) => { d.weeks[0].contributionDays = []; }, /week/i],
    ["invalid timestamp", (d) => { d.generatedAt = "2026-02-30T12:00:00.000Z"; }, /generatedAt/i],
  ];
  for (const [name, mutate, message] of cases) {
    const data = snapshot();
    mutate(data);
    assert.throws(() => generateSnake(data), message, name);
  }
  assert.throws(() => generateSnake(null), /snapshot/i);
});

// Evaluate the emitted discrete animation schedule, not an implementation helper.
function svgSchedule(svg) {
  const motion = /@keyframes travel\{([\s\S]*?)\}\n/.exec(svg)?.[1];
  assert.ok(motion, "one reusable motion track");
  const positions = [...motion.matchAll(/([\d.]+)%\{transform:translate\((\d+)px,(\d+)px\)\}/g)]
    .map(([, percent, x, y]) => ({ percent: +percent, x: +x, y: +y }));
  const gates = new Map([...svg.matchAll(/@keyframes (grow\d+)\{0%\{visibility:var\(--before\)\}([\d.]+)%/g)]
    .map(([, name, percent]) => [name, +percent]));
  const segments = [...svg.matchAll(/<rect class="segment(?: head)?"[^>]*style="--lag:([\d.]+)s;animation-name:travel(?:,(grow\d+))?"/g)]
    .map(([, lag, gate]) => ({ lag: +lag, born: gate ? gates.get(gate) : 0 }));
  return { positions, segments, gates };
}

test("SVG animation matches the simulator across two rounds without motion through gaps", () => {
  const model = generateSnake(snapshot({ start: "2026-01-01", days: 12, count: (i) => [0, 3, 5, 11].includes(i) ? 2 : 0 }));
  const svg = renderSnakeSvg(model);
  const { positions, segments } = svgSchedule(svg);
  assert.equal(segments.length, model.foodCount + 1);
  assert.match(svg, /steps\(1,end\)/);
  assert.equal((svg.match(/@keyframes travel\{/g) ?? []).length, 1);
  for (const roundIndex of [0, 1]) {
    for (const [step, frame] of model.frames.entries()) {
      for (const fraction of [0, 0.001, 0.5, 0.999]) {
        const time = (roundIndex * model.round.totalSteps + step + fraction) * model.round.stepSeconds;
        const percent = time / model.round.durationSeconds * 100 % 100;
        const visible = segments.filter((segment) => percent >= segment.born);
        assert.equal(visible.length, frame.body.length, `visible length at ${step}+${fraction}`);
        const actual = visible.map((segment) => {
          const phase = (time - segment.lag) / model.round.durationSeconds * 100 % 100;
          const point = positions.findLast((position) => position.percent <= phase);
          assert.ok(point, `position exists at ${step}`);
          return { x: point.x / 13, y: point.y / 13 };
        });
        assert.deepEqual(actual, frame.body, `rendered body at ${step}+${fraction}`);
      }
    }
  }
  const hiddenAt = /@keyframes rounds\{0%\{opacity:1\}([\d.]+)%\{opacity:0\}/.exec(svg);
  assert.equal(+hiddenAt[1] / 100 * model.round.totalSteps, model.frames.length);
  assert.match(svg, /@media \(prefers-reduced-motion:reduce\)[\s\S]*\.snake[^}]*display:none/);
  assert.match(svg, /@media \(prefers-reduced-motion:reduce\)[\s\S]*\.food\{animation:none;visibility:visible\}/);
});

test("both themes preserve real totals, distinguish padding, remain static without motion, and stay compact", (t) => {
  const model = generateSnake(snapshot({ days: 365, count: () => 3 }));
  for (const theme of ["dark", "light"]) {
    const svg = renderSnakeSvg(model, { theme });
    const { gates, segments } = svgSchedule(svg);
    assert.ok(Buffer.byteLength(svg) < 250_000, `${theme}: ${Buffer.byteLength(svg)} bytes`);
    t.diagnostic(`${theme} fully green annual SVG: ${Buffer.byteLength(svg)} bytes`);
    assert.equal(gates.size, 365);
    assert.equal(segments.length, 366);
    assert.equal((svg.match(/class="food"/g) ?? []).length, 365);
    assert.match(svg, /1095 contributions/);
    assert.match(svg, /padding/i);
    assert.match(svg, /class="padding"/);
    assert.match(svg, /role="img" aria-labelledby="title description"/);
    assert.doesNotMatch(svg, /<script|<foreignObject|javascript:|https?:\/\/(?!www\.w3\.org)/i);
    assert.equal(renderSnakeSvg(model, { theme }), svg);
  }
  for (const theme of ["unknown", "__proto__", "constructor"]) {
    assert.throws(() => renderSnakeSvg(model, { theme }), /theme/i);
  }
});

test("CLI uses module-relative paths and never substitutes fabricated data on missing or invalid input", async () => {
  const directory = await mkdtemp(".snake-cli-test-");
  const profile = join(directory, ".github", "profile");
  const assets = join(directory, "assets");
  try {
    await mkdir(profile, { recursive: true });
    await mkdir(assets);
    for (const file of ["snake.mjs", "render-snake.mjs"]) {
      await copyFile(new URL(file, import.meta.url), join(profile, file));
    }
    const run = () => execFileSync(process.execPath, ["../.github/profile/render-snake.mjs"], {
      cwd: assets, encoding: "utf8", stdio: "pipe",
    });
    assert.throws(run, (error) => {
      assert.equal(error.status, 1);
      assert.match(error.stderr, /Snake render failed[\s\S]*contributions\.json/);
      return true;
    });
    await assert.rejects(readFile(join(assets, "snake-dark.svg")), { code: "ENOENT" });
    const data = snapshot({ start: "2026-01-01", days: 9, count: (i) => i === 3 ? 5 : 0 });
    await writeFile(join(assets, "contributions.json"), JSON.stringify(data));
    const log = run();
    assert.match(log, /snake-dark\.svg/);
    assert.match(log, /snake-light\.svg/);
    const expected = new Map();
    for (const theme of ["dark", "light"]) {
      const svg = await readFile(join(assets, `snake-${theme}.svg`), "utf8");
      assert.equal(svg, renderSnakeSvg(generateSnake(data), { theme }));
      expected.set(theme, svg);
    }
    data.totalContributions++;
    await writeFile(join(assets, "contributions.json"), JSON.stringify(data));
    assert.throws(run, (error) => {
      assert.equal(error.status, 1);
      assert.match(error.stderr, /totalContributions/);
      return true;
    });
    for (const [theme, svg] of expected) {
      assert.equal(await readFile(join(assets, `snake-${theme}.svg`), "utf8"), svg);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
