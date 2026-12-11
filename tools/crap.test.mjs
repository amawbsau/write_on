// Tests for the gate tool (crap.mjs), with small sources and hand-made coverage reports.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  crap,
  functionCoverage,
  functionFailures,
  main,
  measure,
  moduleCoverage,
  moduleFailures,
  readCoverage,
  reportFailures,
  spans,
  table,
} from "./crap.mjs";

const SOURCE = [
  "function outer(a) {", //                 1
  "  if (a) return 1;", //                  2
  "  var inner = function () {", //         3
  "    return a ? 2 : 3;", //               4
  "  };", //                                5
  "  return inner();", //                   6
  "}", //                                   7
  "var obj = { method: () => 1 };", //      8
  "obj.later = function () { return 0; };", // 9
].join("\n");

test("crap is c² (1 − cov)³ + c", () => {
  assert.equal(crap(4, 1), 4);
  assert.equal(crap(4, 0), 20);
  assert.equal(crap(2, 0.5), 2.5);
});

test("spans names every function, anonymous ones by what holds them", () => {
  const found = spans(SOURCE, "a.js");
  assert.deepEqual(
    found.map((f) => [f.name, f.complexity, f.line]),
    [
      ["outer", 2, 1],
      ["inner", 2, 3],
      ["method", 1, 8],
      ["later", 1, 9],
    ],
  );
  assert.deepEqual(found[1].end, { line: 5, column: 3 });
});

test("spans parses .mjs as a module and reports unnamed callbacks by place", () => {
  const found = spans("export const f = (x) => x;\n[1].map(function (y) { return y; });", "m.mjs");
  assert.deepEqual(found.map((f) => f.name), ["f", "function at 2:9"]);
});

test("spans throws on a syntax error", () => {
  assert.throws(() => spans("function (", "bad.js"), /bad\.js:1/);
});

// A coverage report for SOURCE: statements on lines 2, 4 and 6, one branch on line 2 and one on 4.
function report(hits) {
  const at = (line, column = 2) => ({ start: { line, column }, end: { line, column: 20 } });
  return {
    statementMap: { 0: at(2), 1: at(4, 4), 2: at(6) },
    s: { 0: hits.s2, 1: hits.s4, 2: hits.s6 },
    branchMap: { 0: { loc: at(2) }, 1: { loc: at(4, 4) } },
    b: { 0: hits.b2, 1: hits.b4 },
  };
}

test("functionCoverage counts a function's own statements and branches, not a nested function's", () => {
  const found = spans(SOURCE, "a.js");
  const cov = report({ s2: 1, s4: 0, s6: 1, b2: [1, 0], b4: [0, 0] });
  assert.equal(functionCoverage(found[0], found, cov), 3 / 4); // outer: s2, s6, b2 (one of two)
  assert.equal(functionCoverage(found[1], found, cov), 0); // inner: s4 and b4 unhit
  assert.equal(functionCoverage(found[2], found, cov), 1); // method: nothing to cover
});

test("moduleCoverage is statements and branches hit; none for a module never loaded", () => {
  assert.deepEqual(moduleCoverage(report({ s2: 1, s4: 0, s6: 1, b2: [1, 1], b4: [0, 1] })), {
    lines: 2 / 3,
    branches: 3 / 4,
  });
  assert.deepEqual(moduleCoverage(undefined), { lines: 0, branches: 0 });
  assert.deepEqual(moduleCoverage({ s: {}, b: {} }), { lines: 1, branches: 1 });
});

test("failures name each gate a function or module is over", () => {
  assert.deepEqual(functionFailures({ complexity: 11, crap: 16 }), ["complexity 11 > 10", "CRAP 16.0 > 15"]);
  assert.deepEqual(functionFailures({ complexity: 10, crap: 15 }), []);
  assert.deepEqual(moduleFailures({ lines: 0.85, branches: 0.95 }), ["line coverage 85% < 90%"]);
  const lines = [];
  const n = reportFailures(
    { functions: [{ path: "a.js", line: 3, name: "f", complexity: 12, crap: 12 }], modules: [{ path: "a.js", lines: 1, branches: 0.5 }] },
    (line) => lines.push(line),
  );
  assert.equal(n, 2);
  assert.deepEqual(lines, ["a.js: branch coverage 50% < 90%", "a.js:3 f: complexity 12 > 10"]);
});

function fixture() {
  const root = mkdtempSync(path.join(tmpdir(), "crap-"));
  writeFileSync(path.join(root, "a.js"), SOURCE);
  const cov = { [path.join(root, "a.js")]: report({ s2: 1, s4: 1, s6: 1, b2: [1, 1], b4: [1, 1] }) };
  writeFileSync(path.join(root, "cov.json"), JSON.stringify(cov));
  return { root, cov };
}

test("measure and table give per-function rows in file order", () => {
  const { root, cov } = fixture();
  const result = measure(["a.js", "b.js"].slice(0, 1), cov, root);
  assert.equal(result.functions.length, 4);
  assert.deepEqual(result.modules, [{ path: "a.js", lines: 1, branches: 1 }]);
  const rows = table(result.functions).split("\n");
  assert.equal(rows[2], "| `a.js` | `outer` | 2 | 100% | 2.0 |");
});

test("main checks, lists and tabulates; it needs a coverage report", () => {
  const { root } = fixture();
  const quiet = (fn) => {
    const log = console.log;
    const err = console.error;
    console.log = () => {};
    console.error = () => {};
    try {
      return fn();
    } finally {
      console.log = log;
      console.error = err;
    }
  };
  assert.equal(quiet(() => main(["--root", root, "--coverage", "cov.json", "a.js"])), 0);
  assert.equal(quiet(() => main(["--root", root, "--coverage", "cov.json", "--table", "a.js"])), 0);
  assert.equal(quiet(() => main(["--list", "a.js"])), 0);
  assert.equal(quiet(() => main(["--root", root, "--coverage", "missing.json", "a.js"])), 2);
  assert.equal(quiet(() => readCoverage("missing.json", root)), null);
});
