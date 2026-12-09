const DAY = 86_400_000;
const LEVELS = ["NONE", "FIRST_QUARTILE", "SECOND_QUARTILE", "THIRD_QUARTILE", "FOURTH_QUARTILE"];
const THEMES = {
  dark: {
    background: "#0d1117", empty: "#161b22", padding: "#30363d", foreground: "#e6edf3",
    muted: "#8b949e", snake: "#5af78e",
    greens: ["#12432b", "#1d7a45", "#2fbf65", "#5af78e"],
  },
  light: {
    background: "#ffffff", empty: "#ebedf0", padding: "#d0d7de", foreground: "#1f2328",
    muted: "#59636e", snake: "#09692e",
    greens: ["#9be9a8", "#40c463", "#30a14e", "#216e39"],
  },
};

function invalid(message) {
  throw new Error(`Invalid contribution snapshot: ${message}`);
}

function dateMillis(value, context) {
  const millis = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? Date.parse(`${value}T00:00:00Z`) : NaN;
  if (!Number.isFinite(millis) || new Date(millis).toISOString().slice(0, 10) !== value) {
    invalid(`${context} must be a real YYYY-MM-DD date; received ${JSON.stringify(value)}`);
  }
  return millis;
}

/** Validate an actual GitHub calendar and position dates in Sunday-first rows. */
export function createCalendar(snapshot) {
  if (!snapshot || typeof snapshot !== "object") invalid("expected a snapshot object");
  const { login, generatedAt, totalContributions, weeks } = snapshot;
  if (typeof login !== "string" || !/^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(login)) {
    invalid("login must be a GitHub username");
  }
  if (typeof generatedAt !== "string"
    || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(generatedAt)
    || !Number.isFinite(Date.parse(generatedAt))) {
    invalid("generatedAt must be an ISO timestamp");
  }
  dateMillis(generatedAt.slice(0, 10), "generatedAt");
  if (!Number.isSafeInteger(totalContributions) || totalContributions < 0) {
    invalid("totalContributions must be a nonnegative safe integer");
  }
  if (!Array.isArray(weeks)) invalid("weeks must be an array");

  // Always reserve an entire empty column, then round up to even width for the cycle.
  const width = Math.ceil((weeks.length + 1) / 2) * 2;
  const cells = Array.from({ length: width * 7 }, (_, index) => ({
    x: Math.floor(index / 7), y: index % 7, date: null, count: 0, level: "NONE", padding: true,
  }));
  let total = 0;
  let previousDate = null;
  let startDate = null;
  let endDate = null;
  for (const [x, week] of weeks.entries()) {
    if (!Array.isArray(week?.contributionDays) || week.contributionDays.length < 1 || week.contributionDays.length > 7) {
      invalid(`week ${x + 1} must contain 1–7 contributionDays`);
    }
    let sunday = null;
    for (const [index, day] of week.contributionDays.entries()) {
      const context = `week ${x + 1}, day ${index + 1}`;
      const millis = dateMillis(day?.date, `${context} date`);
      const y = new Date(millis).getUTCDay();
      const weekStart = millis - y * DAY;
      if (sunday !== null && sunday !== weekStart) invalid(`${context} belongs to a different Sunday-first week`);
      sunday = weekStart;
      if (previousDate !== null && millis !== previousDate + DAY) {
        invalid(`${context} date ${day.date} is not consecutive; dates must be unique and ordered without gaps`);
      }
      if (index === 0 && x > 0 && y !== 0) invalid(`${context} must begin a new Sunday-first week`);
      previousDate = millis;
      const count = day.contributionCount;
      if (!Number.isSafeInteger(count) || count < 0) invalid(`${context} contributionCount must be a nonnegative safe integer`);
      if (!LEVELS.includes(day.contributionLevel) || (count === 0) !== (day.contributionLevel === "NONE")) {
        invalid(`${context} contributionLevel must be a GitHub level, with NONE exactly when contributionCount is zero`);
      }
      total += count;
      if (!Number.isSafeInteger(total)) invalid("sum of contribution counts exceeds the safe integer range");
      cells[x * 7 + y] = { x, y, date: day.date, count, level: day.contributionLevel, padding: false };
      startDate ??= day.date;
      endDate = day.date;
    }
  }
  if (total !== totalContributions) invalid(`totalContributions is ${totalContributions}, but daily counts sum to ${total}`);
  return {
    login, generatedAt, totalContributions, startDate, endDate,
    width, height: 7, calendarColumns: weeks.length, paddingColumns: width - weeks.length, cells,
  };
}

function hamiltonianCycle(width) {
  const cycle = [{ x: width - 1, y: 0 }];
  for (let x = width - 1; x >= 0; x--) {
    for (let row = 1; row < 7; row++) cycle.push({ x, y: x % 2 ? row : 7 - row });
  }
  for (let x = 0; x < width - 1; x++) cycle.push({ x, y: 0 });
  return cycle;
}

/** Simulate one round. The reset is an event, never a movement frame. */
export function simulateRound(calendar) {
  const cycle = hamiltonianCycle(calendar.width);
  const food = new Map(calendar.cells.filter((cell) => cell.count > 0).map((cell) => [`${cell.x},${cell.y}`, cell]));
  const consumed = new Set();
  const growthSteps = [];
  const body = [cycle[0]];
  const frames = [];
  const pauseSteps = 16;
  // Binary-exact ticks and percentages synchronize delayed segments and growth gates.
  // Extra cruising steps show the completed snake before a two-second reset gap.
  const totalSteps = 2 ** Math.ceil(Math.log2(cycle.length + pauseSteps + 8));
  const round = { totalSteps, pauseSteps, stepSeconds: 0.125, durationSeconds: totalSteps / 8 };
  for (let step = 0; step < totalSteps - pauseSteps; step++) {
    const head = cycle[step % cycle.length];
    const key = `${head.x},${head.y}`;
    const ate = food.has(key) && !consumed.has(key) ? food.get(key).date : null;
    if (ate) {
      consumed.add(key);
      growthSteps.push(step);
    }
    if (step) {
      body.unshift(head);
      if (!ate) body.pop();
    }
    frames.push({ step, head, body: [...body], ate, consumedCount: consumed.size });
  }
  return {
    cycle, frames, growthSteps, foodCount: food.size, round,
    reset: { type: "reset", head: cycle[0], body: [cycle[0]], consumedCount: 0 },
  };
}

export function generateSnake(snapshot) {
  const calendar = createCalendar(snapshot);
  return { ...calendar, ...simulateRound(calendar) };
}

const escapeXml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
})[character]);

/** Render CSS-only motion, with the original complete calendar as the static fallback. */
export function renderSnakeSvg(model, { theme = "dark" } = {}) {
  if (!Object.hasOwn(THEMES, theme)) throw new Error(`Unknown snake theme: ${theme}; expected dark or light`);
  const colors = THEMES[theme];
  const pitch = 13;
  const size = 10;
  const width = Math.max(480, model.width * pitch - 3 + 40);
  const duration = `${model.round.durationSeconds}s`;
  const percent = (step) => 100 * step / model.round.totalSteps;
  const transform = ({ x, y }) => `transform:translate(${x * pitch}px,${y * pitch}px)`;
  const motion = model.frames.map(({ step, head }) => `${percent(step)}%{${transform(head)}}`).join("");
  const gates = model.growthSteps.map((step, index) =>
    `@keyframes grow${index + 1}{0%{visibility:var(--before)}${percent(step)}%{visibility:var(--after)}100%{visibility:var(--after)}}`,
  ).join("\n");
  const foodGates = new Map(model.growthSteps.map((step, index) => {
    const { head } = model.frames[step];
    return [`${head.x},${head.y}`, index + 1];
  }));
  const cells = model.cells.map((cell) =>
    `<rect${cell.padding ? ' class="padding"' : ""} x="${cell.x * pitch}" y="${cell.y * pitch}" width="${size}" height="${size}" rx="2" fill="${cell.padding ? colors.padding : colors.empty}"/>`,
  ).join("");
  const food = model.cells.filter((cell) => cell.count > 0).map((cell) =>
    `<rect class="food" x="${cell.x * pitch}" y="${cell.y * pitch}" width="${size}" height="${size}" rx="2" fill="${colors.greens[LEVELS.indexOf(cell.level) - 1]}" style="animation-name:grow${foodGates.get(`${cell.x},${cell.y}`)}"><title>${cell.date}: ${cell.count} contributions</title></rect>`,
  ).join("");
  const segments = Array.from({ length: model.foodCount + 1 }, (_, index) =>
    `<rect class="segment${index === 0 ? " head" : ""}" x="1" y="1" width="8" height="8" rx="2" style="--lag:${index * model.round.stepSeconds}s;animation-name:travel${index ? `,grow${index}` : ""}"/>`,
  ).join("");
  const legend = [colors.empty, ...colors.greens].map((color, index) =>
    `<rect x="${width - 82 + index * 13}" y="161" width="10" height="10" rx="2" fill="${color}"/>`,
  ).join("");
  const dates = model.startDate ? `${model.startDate} through ${model.endDate}` : "an empty calendar";
  const description = `${model.login}: ${model.totalContributions} contributions across ${model.foodCount} green days, ${dates}. `
    + `Rows run Sunday through Saturday. ${model.paddingColumns} extra empty gray week columns and gray missing-date cells are padding, not contributions. `
    + "The head starts in empty padding and moves one grid cell at a time along a collision-free cycle, growing once for each previously uneaten green day. "
    + "After all food is consumed it cruises without growing, disappears for two seconds, then resets as a separate round without a connecting move. "
    + "Reduced motion shows the complete original calendar without a snake.";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="198" viewBox="0 0 ${width} 198" role="img" aria-labelledby="title description">
<title id="title">${escapeXml(model.login)} · contribution snake</title>
<desc id="description">${escapeXml(description)}</desc>
<style>
text{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;fill:${colors.foreground};font-size:11px}
.muted{fill:${colors.muted};font-size:10px}
.snake{display:inline;animation:rounds ${duration} steps(1,end) infinite}
.segment{fill:${colors.snake};--before:hidden;--after:visible;animation-duration:${duration};animation-timing-function:steps(1,end);animation-iteration-count:infinite;animation-delay:var(--lag),0s;animation-fill-mode:both}
.head{fill:${colors.foreground}}
.food{--before:visible;--after:hidden;animation-duration:${duration};animation-timing-function:steps(1,end);animation-iteration-count:infinite}
.static-note{display:none}
@keyframes travel{${motion}100%{${transform(model.frames.at(-1).head)}}}
@keyframes rounds{0%{opacity:1}${percent(model.frames.length)}%{opacity:0}100%{opacity:0}}
${gates}
@media (prefers-reduced-motion:reduce){.snake{display:none;animation:none}.segment{animation:none}.food{animation:none;visibility:visible}.motion-note{display:none}.static-note{display:inline}}
</style>
<rect width="${width}" height="198" rx="8" fill="${colors.background}"/>
<text x="20" y="27">$ contribution-snake</text>
<text class="muted" x="${width - 20}" y="27" text-anchor="end">${model.totalContributions} contributions · ${model.foodCount} green days</text>
<text class="muted" x="20" y="45">${escapeXml(dates)}</text>
<g transform="translate(20,58)">${cells}${food}<g class="snake" display="none">${segments}</g></g>
<text class="muted" x="20" y="169">Sunday to Saturday. Light gray cells are padding.</text>${legend}
<text class="muted motion-note" x="20" y="187">Consumes green cells, grows once per cell, then restarts.</text>
<text class="muted static-note" x="20" y="187">Static calendar · reduced motion</text>
</svg>
`;
}
