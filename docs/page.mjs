import { parseCalendar } from "./calendar.mjs";

const status = document.querySelector("#snapshot-status");
const error = document.querySelector("#error");
const activate = document.querySelector("#activate");
const slider = document.querySelector("#day");
const output = document.querySelector("#selected-day");
const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });
let calendar;
let chart;
let reloadRequired = false;

function showError(message) {
  error.textContent = message;
  error.hidden = false;
}

function describe(index) {
  const day = calendar.days[index];
  return `${dateFormat.format(new Date(day.time))}: ${day.count.toLocaleString()} contribution${day.count === 1 ? "" : "s"}`;
}

function selectDay(index) {
  slider.value = String(index);
  slider.setAttribute("aria-valuetext", describe(index));
  output.textContent = describe(index);
  chart?.select(index);
}

try {
  const response = await fetch("./assets/contributions.json", { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  calendar = parseCalendar(await response.json());
  status.textContent = `${calendar.total.toLocaleString()} contributions. Updated ${dateFormat.format(new Date(calendar.generatedAt))}.`;
  slider.max = String(calendar.days.length - 1);
  selectDay(calendar.days.length - 1);
  const rows = document.createDocumentFragment();
  for (const day of calendar.days) {
    const row = document.createElement("tr");
    for (const text of [day.date, day.count.toLocaleString()]) {
      const cell = document.createElement("td");
      cell.textContent = text;
      row.append(cell);
    }
    rows.append(row);
  }
  document.querySelector("#data-rows").append(rows);
  document.querySelector("#daily-data").hidden = false;
  activate.textContent = "Explore in 3D";
  activate.disabled = false;
} catch (cause) {
  status.textContent = "Contribution data could not be loaded.";
  activate.hidden = true;
  showError(`The static calendar is still available. Reload to retry. ${cause.message}`);
  console.error("Contribution snapshot failed:", cause);
}

// Keep three.js out of the initial download until the visitor requests the interactive chart.
activate.addEventListener("click", async () => {
  // Browsers can cache a failed module graph, so retry it with a fresh document.
  if (reloadRequired) {
    location.reload();
    return;
  }
  activate.disabled = true;
  activate.textContent = "Starting 3D...";
  error.hidden = true;
  const scene = document.querySelector("#scene");
  try {
    const { createChart } = await import("./contributions.mjs");
    scene.hidden = false;
    chart = createChart(scene, calendar.days, selectDay, showError);
    document.querySelector("#fallback").hidden = true;
    activate.hidden = true;
    document.querySelector("#controls").hidden = false;
    selectDay(Number(slider.value));
    document.querySelector("#rotate-left").focus();
  } catch (cause) {
    scene.hidden = true;
    activate.disabled = false;
    reloadRequired = true;
    activate.textContent = "Reload page";
    showError(`The 3D view could not start. Use the static calendar or the daily data table. ${cause.message}`);
    console.error("3D initialization failed:", cause);
  }
});

slider.addEventListener("input", () => selectDay(Number(slider.value)));
document.querySelector("#rotate-left").addEventListener("click", () => chart.rotate(-Math.PI / 8));
document.querySelector("#rotate-right").addEventListener("click", () => chart.rotate(Math.PI / 8));
document.querySelector("#zoom-in").addEventListener("click", () => chart.zoom(.8));
document.querySelector("#zoom-out").addEventListener("click", () => chart.zoom(1.25));
document.querySelector("#reset").addEventListener("click", () => chart.reset());
