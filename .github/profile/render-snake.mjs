// Usage: node .github/profile/render-snake.mjs
// Reads the real shared snapshot; never fetches data or invents a fallback calendar.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { generateSnake, renderSnakeSvg } from "./snake.mjs";

const snapshotUrl = new URL("../../assets/contributions.json", import.meta.url);

try {
  const snapshot = JSON.parse(await readFile(snapshotUrl, "utf8"));
  const model = generateSnake(snapshot);
  const outputs = ["dark", "light"].map((theme) => ({
    url: new URL(`../../assets/snake-${theme}.svg`, import.meta.url),
    svg: renderSnakeSvg(model, { theme }),
  }));
  for (const { url, svg } of outputs) {
    await writeFile(url, svg, "utf8");
    console.log(`Rendered ${fileURLToPath(url)} (${Buffer.byteLength(svg)} bytes)`);
  }
} catch (error) {
  console.error(`Snake render failed (${fileURLToPath(snapshotUrl)}): ${error.message}`);
  process.exitCode = 1;
}
