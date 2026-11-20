import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initialTheme, applyTheme, saveTheme, STATUS_COLOR, STORAGE_KEY } from "../src/themeMode.js";

const body = () => { const a = {}; return { a, setAttribute: (k, v) => (a[k] = v), removeAttribute: (k) => delete a[k] }; };
const store = (v) => { const m = { [STORAGE_KEY]: v }; return { m, getItem: (k) => m[k] ?? null, setItem: (k, x) => (m[k] = x) }; };
const mm = (dark) => () => ({ matches: dark });

test("dark sets body arco-theme=dark, light removes it", () => {
  const b = body();
  applyTheme(b, "dark"); assert.equal(b.a["arco-theme"], "dark");
  applyTheme(b, "light"); assert.equal(b.a["arco-theme"], undefined);
});
test("light is the default with no choice and no OS preference", () => {
  assert.equal(initialTheme(store(undefined), mm(false)), "light");
  assert.equal(initialTheme(null, null), "light");
});
test("prefers-color-scheme is used only when the user hasn't chosen", () => {
  assert.equal(initialTheme(store(undefined), mm(true)), "dark");
  assert.equal(initialTheme(store("light"), mm(true)), "light");
  assert.equal(initialTheme(store("dark"), mm(false)), "dark");
});
test("choice persists in localStorage", () => {
  const s = store(undefined); saveTheme(s, "dark"); assert.equal(s.m[STORAGE_KEY], "dark");
  assert.equal(initialTheme(s, mm(false)), "dark");
});
test("status colors map to Arco semantic tokens, no hex", () => {
  assert.equal(STATUS_COLOR.up, "rgb(var(--success-6))");
  assert.equal(STATUS_COLOR.degraded, "rgb(var(--warning-6))");
  assert.equal(STATUS_COLOR.down, "rgb(var(--danger-6))");
  const src = ["../src/App.jsx", "../src/themeMode.js", "../src/poller.js", "../src/theme.css"].map((f) => readFileSync(new URL(f, import.meta.url), "utf8")).join("\n");
  assert.doesNotMatch(src, /#[0-9a-fA-F]{3,8}\b/);
  assert.doesNotMatch(src, /color="(green|red|orange|gray)"/);
});
test("theme.css only overrides Arco variables for light and dark", () => {
  const css = readFileSync(new URL("../src/theme.css", import.meta.url), "utf8");
  assert.match(css, /--primary-6:/);
  assert.match(css, /body\[arco-theme="dark"\]/);
  assert.match(css, /--font-family:/);
});
