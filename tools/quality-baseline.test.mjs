// Tests for the legacy ratchet (quality-baseline.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { check, main, modulesInScope, regressions, snapshot, table, tighten, updated } from "./quality-baseline.mjs";

function quietly(fn) {
  const log = console.log;
  const err = console.error;
  const lines = [];
  console.log = (line) => lines.push(String(line));
  console.error = (line) => lines.push(String(line));
  try {
    return { result: fn(), lines };
  } finally {
    console.log = log;
    console.error = err;
  }
}

const FLOOR = { lines: 0.8, branches: 0.6, overComplexity: 5, overCrap: 7 };

test("regressions: coverage may not fall, counts over a gate may not rise", () => {
  assert.deepEqual(regressions(FLOOR, FLOOR), []);
  assert.deepEqual(regressions(FLOOR, { lines: 0.9, branches: 0.7, overComplexity: 4, overCrap: 6 }), []);
  assert.deepEqual(regressions(FLOOR, { lines: 0.79, branches: 0.59, overComplexity: 6, overCrap: 8 }), [
    "lines coverage 79% < floor 80%",
    "branches coverage 59% < floor 60%",
    "6 functions over complexity 10 (floor 5)",
    "8 functions over CRAP 15 (floor 7)",
  ]);
  assert.deepEqual(regressions({ overComplexity: 2 }, { overComplexity: 2 }), [], "wiring: complexity only");
});

test("tighten keeps the better of each figure", () => {
  assert.deepEqual(tighten(FLOOR, { lines: 0.7, branches: 0.65, overComplexity: 9, overCrap: 3 }), {
    lines: 0.8,
    branches: 0.65,
    overComplexity: 5,
    overCrap: 3,
  });
});

test("check: new modules must be gated, and the baseline must match what exists", () => {
  const current = { "src/a.js": FLOOR, "src/new.js": FLOOR, "src/g.js": FLOOR };
  const baseline = { "src/a.js": FLOOR, "src/gone.js": FLOOR, "src/g.js": FLOOR };
  assert.deepEqual(check(baseline, current, ["src/g.js"]), [
    "src/new.js: new module: add it to tools/gated-js.txt and bring it within the gates",
    "src/gone.js: no longer exists: remove it from the baseline (--update)",
    "src/g.js: on the gated list: remove it from the baseline (--update)",
  ]);
  assert.deepEqual(check({ "src/a.js": FLOOR }, { "src/a.js": { ...FLOOR, overCrap: 8 } }, []), [
    "src/a.js: 8 functions over CRAP 15 (floor 7)",
  ]);
});

test("updated never adopts a new module unless asked, and drops gated and removed ones", () => {
  const current = { "src/a.js": { ...FLOOR, overCrap: 2 }, "src/new.js": FLOOR, "src/g.js": FLOOR };
  const baseline = { "src/a.js": FLOOR, "src/gone.js": FLOOR, "src/g.js": FLOOR };
  assert.deepEqual(updated(baseline, current, ["src/g.js"]), { "src/a.js": { ...FLOOR, overCrap: 2 } });
  assert.deepEqual(Object.keys(updated(baseline, current, ["src/g.js"], true)), ["src/a.js", "src/new.js"]);
});

test("snapshot measures coverage and counts; wiring modules only their complexity", () => {
  const measured = {
    functions: [
      { path: "src/a.js", complexity: 11, crap: 11 },
      { path: "src/a.js", complexity: 3, crap: 20 },
      { path: "w.js", complexity: 12, crap: 200 },
    ],
    modules: [{ path: "src/a.js", lines: 0.12345, branches: 0.5 }],
  };
  assert.deepEqual(snapshot("src/a.js", measured, []), { lines: 0.123, branches: 0.5, overComplexity: 1, overCrap: 1 });
  assert.deepEqual(snapshot("w.js", measured, ["w.js"]), { overComplexity: 1 });
});

test("table shows floor and now; n/a where a figure is not held", () => {
  const rows = table({ "src/a.js": FLOOR, "w.js": { overComplexity: 1 } }, { "src/a.js": FLOOR, "w.js": { overComplexity: 1 } });
  assert.match(rows, /\| `src\/a.js` \| 80% \/ 80% \| 60% \/ 60% \| 5 \/ 5 \| 7 \/ 7 \|/);
  assert.match(rows, /\| `w.js` \| n\/a \| n\/a \| 1 \/ 1 \| n\/a \|/);
});

test("modulesInScope lists .js files under the scope's folders, sorted", () => {
  const root = mkdtempSync(path.join(tmpdir(), "scope-"));
  mkdirSync(path.join(root, "src"));
  mkdirSync(path.join(root, "electron"));
  writeFileSync(path.join(root, "src", "b.js"), "");
  writeFileSync(path.join(root, "src", "a.js"), "");
  writeFileSync(path.join(root, "src", "styles.css"), "");
  writeFileSync(path.join(root, "electron", "main.js"), "");
  assert.deepEqual(modulesInScope(root, ["src", "electron"]), ["electron/main.js", "src/a.js", "src/b.js"]);
});

test("modulesInScope skips a folder in scope that the checkout doesn't have", () => {
  const root = mkdtempSync(path.join(tmpdir(), "scope-"));
  mkdirSync(path.join(root, "src"));
  writeFileSync(path.join(root, "src", "a.js"), "");
  assert.deepEqual(modulesInScope(root, ["src", "server"]), ["src/a.js"]);
});

test("the hosted app's server is in scope, so a new server module must be gated (ADR 0006)", () => {
  const root = new URL("..", import.meta.url).pathname;
  const modules = modulesInScope(root);
  assert.ok(modules.includes("server/main.js"));
  assert.ok(modules.includes("server/lib/config.js"));
});

test("main needs a coverage report", () => {
  assert.equal(quietly(() => main(["--coverage", "no-such-report.json"])).result, 2);
});

// A checkout with one legacy module (src/a.js, half covered) and one gated (src/g.js).
function checkout(baseline) {
  const root = mkdtempSync(path.join(tmpdir(), "baseline-"));
  mkdirSync(path.join(root, "src"));
  mkdirSync(path.join(root, "electron"));
  writeFileSync(path.join(root, "src", "a.js"), "function a(x) {\n  return x;\n}\n");
  writeFileSync(path.join(root, "src", "g.js"), "");
  const statement = { start: { line: 2, column: 2 }, end: { line: 2, column: 11 } };
  const report = { statementMap: { 0: statement, 1: statement }, s: { 0: 1, 1: 0 }, branchMap: {}, b: {} };
  writeFileSync(path.join(root, "cov.json"), JSON.stringify({ [path.join(root, "src", "a.js")]: report }));
  const file = path.join(root, "baseline.json");
  writeFileSync(file, JSON.stringify(baseline));
  return { root, file };
}

const NOW_A = { lines: 0.5, branches: 1, overComplexity: 0, overCrap: 0 };

test("main passes a checkout that holds its floors, and fails one that doesn't", () => {
  const ok = checkout({ "src/a.js": NOW_A });
  assert.equal(quietly(() => main(["--coverage", "cov.json"], ok.root, ok.file, ["src/g.js"])).result, 0);
  const worse = checkout({ "src/a.js": { ...NOW_A, lines: 0.6 } });
  const run = quietly(() => main(["--coverage", "cov.json"], worse.root, worse.file, ["src/g.js"]));
  assert.equal(run.result, 1);
  assert.equal(run.lines[0], "src/a.js: lines coverage 50% < floor 60%");
});

test("main --update records improvements only, and --table shows them", () => {
  const c = checkout({ "src/a.js": { ...NOW_A, lines: 0.4, overCrap: 3 } });
  assert.equal(quietly(() => main(["--coverage", "cov.json", "--update"], c.root, c.file, ["src/g.js"])).result, 0);
  assert.deepEqual(JSON.parse(readFileSync(c.file, "utf8")), { "src/a.js": NOW_A });
  const shown = quietly(() => main(["--coverage", "cov.json", "--table"], c.root, c.file, ["src/g.js"]));
  assert.equal(shown.result, 0);
  assert.match(shown.lines[0], /\| `src\/a.js` \| 50% \/ 50% \|/);
});
