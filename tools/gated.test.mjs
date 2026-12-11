// The gated list is sorted, has no repeats, and names files that exist (as MUAM's gated.test.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gatedPaths } from "./gated.mjs";

const ROOT = new URL("..", import.meta.url).pathname;

test("gated-js.txt is sorted, without repeats, and every module exists", () => {
  const paths = gatedPaths();
  assert.ok(paths.length > 0);
  assert.deepEqual(paths, [...new Set(paths)].sort());
  for (const p of paths) assert.ok(existsSync(path.join(ROOT, p)), `${p} exists`);
});

test("gatedPaths ignores comments and blank lines", () => {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "gated-")), "list.txt");
  writeFileSync(file, "# heading\n\nsrc/a.js  # why\n  src/b.js\n");
  assert.deepEqual(gatedPaths(file), ["src/a.js", "src/b.js"]);
});
