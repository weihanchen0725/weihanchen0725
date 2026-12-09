import test from "node:test";
import assert from "node:assert/strict";
import { parseCalendar } from "../../docs/calendar.mjs";

const snapshot = () => ({
  login: "weihanchen0725", generatedAt: "2026-12-09T00:00:00Z", totalContributions: 3,
  weeks: [
    { contributionDays: [{ date: "2026-12-05", contributionCount: 0, contributionLevel: "NONE" }] },
    { contributionDays: [
      { date: "2026-12-06", contributionCount: 3, contributionLevel: "FOURTH_QUARTILE" },
      { date: "2026-12-07", contributionCount: 0, contributionLevel: "NONE" },
    ] },
  ],
});

test("maps partial weeks to the correct rows without inventing contributions", () => {
  const result = parseCalendar(snapshot());
  assert.equal(result.total, 3);
  assert.deepEqual(result.days.map(({ week, row, count }) => [week, row, count]), [[0, 6, 0], [1, 0, 3], [1, 1, 0]]);
});

test("rejects malformed, missing, duplicate, or inconsistent daily data", () => {
  for (const change of [
    value => { value.totalContributions = 8; },
    value => { value.weeks[1].contributionDays[0].contributionCount = -1; },
    value => { value.weeks[1].contributionDays[0].date = "2026-02-30"; },
    value => { value.weeks[1].contributionDays[0].date = "2026-12-05"; },
    value => { value.weeks[1].contributionDays[0].date = "2026-12-08"; },
    value => { value.weeks[1].contributionDays[0].contributionLevel = "unknown"; },
    value => { value.weeks[0].contributionDays.push(value.weeks[1].contributionDays.shift()); },
  ]) {
    const value = snapshot();
    change(value);
    assert.throws(() => parseCalendar(value));
  }
});
