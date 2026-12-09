const levels = ["NONE", "FIRST_QUARTILE", "SECOND_QUARTILE", "THIRD_QUARTILE", "FOURTH_QUARTILE"];

export function parseCalendar(value) {
  if (!value || typeof value.login !== "string" || !/^[a-z\d-]+$/i.test(value.login) ||
      typeof value.generatedAt !== "string" || !Number.isFinite(Date.parse(value.generatedAt)) ||
      !Array.isArray(value.weeks) || value.weeks.length < 1 || value.weeks.length > 54) {
    throw new Error("The contribution snapshot has an invalid header.");
  }
  const days = [];
  for (const [week, entry] of value.weeks.entries()) {
    if (!Array.isArray(entry?.contributionDays) || entry.contributionDays.length < 1 ||
        entry.contributionDays.length > 7) throw new Error(`Invalid contribution week ${week + 1}.`);
    for (const day of entry.contributionDays) {
      const time = typeof day.date === "string" ? Date.parse(`${day.date}T00:00:00Z`) : NaN;
      if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== day.date ||
          !Number.isSafeInteger(day.contributionCount) || day.contributionCount < 0 ||
          !levels.includes(day.contributionLevel)) throw new Error("Invalid contribution day.");
      const previous = days.at(-1);
      if (previous && time - previous.time !== 86400000) {
        throw new Error("Contribution dates must be consecutive and unique.");
      }
      const row = new Date(time).getUTCDay();
      if (previous && week !== previous.week + (row === 0 ? 1 : 0)) {
        throw new Error("Contribution weeks must start on Sunday.");
      }
      days.push({ date: day.date, time, count: day.contributionCount, level: levels.indexOf(day.contributionLevel), week, row });
    }
  }
  const total = days.reduce((sum, day) => sum + day.count, 0);
  if (!Number.isSafeInteger(value.totalContributions) || value.totalContributions !== total) {
    throw new Error("The contribution total does not match the daily counts.");
  }
  return { login: value.login, generatedAt: value.generatedAt, total, days };
}
