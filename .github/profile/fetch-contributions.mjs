import { writeFile } from "node:fs/promises";
import { parseCalendar } from "../../docs/calendar.mjs";

const token = process.env.GITHUB_TOKEN;
if (!token) throw new Error("GITHUB_TOKEN is required to fetch the contribution snapshot.");
const login = process.env.PROFILE_LOGIN ?? "weihanchen0725";
const query = `query($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount contributionLevel } }
      }
    }
  }
}`;
const response = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify({ query, variables: { login } }),
  signal: AbortSignal.timeout(30000),
});
if (!response.ok) throw new Error(`GitHub contribution request failed: HTTP ${response.status}.`);
const body = await response.json();
if (body.errors?.length) throw new Error(body.errors.map(error => error.message).join("; "));
const calendar = body.data?.user?.contributionsCollection?.contributionCalendar;
if (!calendar) throw new Error(`GitHub returned no contribution calendar for ${login}.`);
const snapshot = { login, generatedAt: new Date().toISOString(), ...calendar };
parseCalendar(snapshot);
await writeFile(new URL("../../assets/contributions.json", import.meta.url), `${JSON.stringify(snapshot)}\n`);
console.log(`Saved ${snapshot.totalContributions} contributions for ${login}.`);
