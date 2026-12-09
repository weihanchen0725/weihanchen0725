import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("both generated globes match the README technology icons", async () => {
  const readme = await readFile(new URL("../../README.md", import.meta.url), "utf8");
  const icons = [...readme.matchAll(/src="https:\/\/skillicons\.dev\/icons\?i=([^"]+)"/g)]
    .map(([, name]) => name);
  if (readme.includes('src="./assets/sql-server.svg"')) icons.push("sql-server");
  assert.equal(new Set(icons).size, icons.length, "README icons must be unique");
  assert.ok(icons.length > 0, "README must contain technology icons");
  for (const name of ["hero.svg", "hero-compact.svg"]) {
    const svg = await readFile(new URL(`../../assets/${name}`, import.meta.url), "utf8");
    const symbols = [...svg.matchAll(/<symbol id="ic-([^"]+)"/g)].map(([, icon]) => icon);
    assert.equal(new Set(symbols).size, symbols.length, `${name} icons must be unique`);
    assert.deepEqual(symbols.sort(), [...icons].sort(), `${name} must match the README icon row`);
  }
});
