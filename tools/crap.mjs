#!/usr/bin/env node
// Quality gates for the modules listed in gated-js.txt (next to this file): per function,
// cyclomatic complexity (ESLint's complexity rule) and CRAP; per module, line (statement) and
// branch coverage (c8's coverage/coverage-final.json, from `npm run coverage`). Ported from
// MUAM's frontend/tools/crap.mjs for plain JavaScript; see docs/QUALITY.md.
//
// CRAP = c^2 (1 - cov)^3 + c, where cov is the function's combined statement and branch
// coverage: covered statements plus covered branch outcomes, over their total, in the
// function's body. A nested function's body counts for it, not for the function around it.
//
// Run from the repository root after `npm run coverage`:
//
//     node tools/crap.mjs                       # check the gates
//     node tools/crap.mjs --table               # Markdown table of every function
//     node tools/crap.mjs --list                # the gated modules
//     node tools/crap.mjs src/storage-policy.js # check these modules instead of the list
//
// Exits 1 when a function or module is over a gate, 2 when there is no coverage report.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { Linter } from "eslint";
import { builtinRules } from "eslint/use-at-your-own-risk";
import { gatedPaths } from "./gated.mjs";

export const MAX_COMPLEXITY = 10;
export const MAX_CRAP = 15;
export const MIN_COVERAGE = 0.9;
export const COVERAGE_REPORT = "coverage/coverage-final.json";

export const crap = (c, cov) => c * c * (1 - cov) ** 3 + c;

// ESLint's complexity rule, unchanged, except that each report also carries the whole function's
// location (the rule itself reports only the function's head).
const complexity = builtinRules.get("complexity");
const SPAN = "|{{sl}}:{{sc}}:{{el}}:{{ec}}|{{alias}}";
const spanRule = {
  meta: { ...complexity.meta, messages: { complex: `${complexity.meta.messages.complex}${SPAN}` } },
  create(context) {
    const report = (d) => {
      const { start, end } = d.node.loc;
      const span = { sl: start.line, sc: start.column, el: end.line, ec: end.column };
      context.report({ ...d, data: { ...d.data, ...span, alias: alias(d.node) } });
    };
    // The context is frozen, so the rule gets an object that inherits from it instead.
    return complexity.create(Object.create(context, { report: { value: report } }));
  },
};

// Where an anonymous function's name sits in what holds it.
const HOLDER_NAME = {
  VariableDeclarator: (h) => h.id,
  Property: (h) => h.key,
  PropertyDefinition: (h) => h.key,
  AssignmentExpression: (h) => h.left.property ?? h.left,
};

/** The name an anonymous function is given by what holds it: `var f = function …`, `{ f: () => … }`. */
function alias(node) {
  const name = HOLDER_NAME[node.parent?.type];
  const id = name ? name(node.parent) : null;
  return id?.type === "Identifier" ? id.name : "";
}

const MESSAGE = /^(?<name>.+?) has a complexity of (?<c>\d+)\..*\|(?<sl>\d+):(?<sc>\d+):(?<el>\d+):(?<ec>\d+)\|(?<alias>.*)$/s;

/** Every function in the source with its complexity and location (columns 0-based). */
export function spans(source, filename = "module.js") {
  const linter = new Linter({ configType: "flat" });
  const sourceType = filename.endsWith(".mjs") ? "module" : "script";
  const config = [
    {
      files: ["**/*.js", "**/*.mjs", "**/*.cjs"],
      languageOptions: { ecmaVersion: "latest", sourceType },
      plugins: { gates: { rules: { complexity: spanRule } } },
      rules: { "gates/complexity": ["error", 0] },
    },
  ];
  const out = [];
  for (const m of linter.verify(source, config, filename)) {
    if (m.fatal) throw new Error(`${filename}:${m.line} ${m.message}`);
    const g = MESSAGE.exec(m.message)?.groups;
    if (!g) continue;
    const start = { line: +g.sl, column: +g.sc };
    const end = { line: +g.el, column: +g.ec };
    out.push({ name: displayName(g.name, g.alias, start), line: start.line, complexity: +g.c, start, end });
  }
  return out;
}

function displayName(kind, alias, start) {
  const quoted = /'(.+)'$/.exec(kind);
  return quoted?.[1] || alias || `${kind.toLowerCase()} at ${start.line}:${start.column + 1}`;
}

const before = (a, b) => a.line < b.line || (a.line === b.line && a.column <= b.column);
const inside = (loc, span) => before(span.start, loc) && before(loc, span.end);

/** Combined statement and branch coverage of a function's own body; 1 when it holds nothing. */
export function functionCoverage(span, others, report) {
  const nested = others.filter((o) => o !== span && inside(o.start, span) && inside(o.end, span));
  const mine = (loc) => inside(loc, span) && !nested.some((o) => inside(loc, o));
  let hit = 0;
  let total = 0;
  for (const [k, loc] of Object.entries(report.statementMap)) {
    if (!mine(loc.start)) continue;
    total += 1;
    hit += report.s[k] > 0 ? 1 : 0;
  }
  for (const [k, branch] of Object.entries(report.branchMap)) {
    if (!mine(branch.loc.start)) continue;
    total += report.b[k].length;
    hit += report.b[k].filter((n) => n > 0).length;
  }
  return total ? hit / total : 1;
}

/** Statement and branch coverage of a whole module; a module the tests never load has none. */
export function moduleCoverage(report) {
  if (!report) return { lines: 0, branches: 0 };
  const s = Object.values(report.s);
  const b = Object.values(report.b).flat();
  const ratio = (counts) => (counts.length ? counts.filter((n) => n > 0).length / counts.length : 1);
  return { lines: ratio(s), branches: ratio(b) };
}

export function functionFailures(f) {
  const out = [];
  if (f.complexity > MAX_COMPLEXITY) out.push(`complexity ${f.complexity} > ${MAX_COMPLEXITY}`);
  if (f.crap > MAX_CRAP) out.push(`CRAP ${f.crap.toFixed(1)} > ${MAX_CRAP}`);
  return out;
}

export const pct = (x) => `${Math.round(x * 1000) / 10}%`;

export function moduleFailures(m) {
  return [
    ["line", m.lines],
    ["branch", m.branches],
  ]
    .filter(([, value]) => value < MIN_COVERAGE)
    .map(([kind, value]) => `${kind} coverage ${pct(value)} < ${pct(MIN_COVERAGE)}`);
}

/** Per-function and per-module measurements for the given paths (relative to root). */
export function measure(paths, coverage, root) {
  const byFile = new Map(Object.entries(coverage).map(([k, v]) => [path.resolve(root, k), v]));
  const functions = [];
  const modules = [];
  for (const file of paths) {
    const report = byFile.get(path.resolve(root, file));
    const found = spans(readFileSync(path.resolve(root, file), "utf8"), file);
    for (const span of found) {
      const cov = report ? functionCoverage(span, found, report) : 0;
      const { name, line, complexity: c } = span;
      functions.push({ path: file, name, line, complexity: c, coverage: cov, crap: crap(c, cov) });
    }
    modules.push({ path: file, ...moduleCoverage(report) });
  }
  return { functions, modules };
}

export function table(functions) {
  const rows = ["| Module | Function | Complexity | Coverage | CRAP |", "|---|---|---:|---:|---:|"];
  const sorted = [...functions].sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line);
  for (const f of sorted) {
    rows.push(`| \`${f.path}\` | \`${f.name}\` | ${f.complexity} | ${pct(f.coverage)} | ${f.crap.toFixed(1)} |`);
  }
  return rows.join("\n");
}

export function reportFailures({ functions, modules }, print = console.log) {
  let failed = 0;
  for (const m of modules) {
    for (const reason of moduleFailures(m)) {
      print(`${m.path}: ${reason}`);
      failed += 1;
    }
  }
  for (const f of functions) {
    for (const reason of functionFailures(f)) {
      print(`${f.path}:${f.line} ${f.name}: ${reason}`);
      failed += 1;
    }
  }
  return failed;
}

/** The coverage report, read from file, or null (with a message) when there is none. */
export function readCoverage(file, root = ".") {
  if (!existsSync(path.resolve(root, file))) {
    console.error(`${file} not found: run \`npm run coverage\` first`);
    return null;
  }
  return JSON.parse(readFileSync(path.resolve(root, file), "utf8"));
}

export function main(argv = process.argv.slice(2)) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      coverage: { type: "string", default: COVERAGE_REPORT },
      gated: { type: "string" },
      root: { type: "string", default: "." },
      table: { type: "boolean", default: false },
      list: { type: "boolean", default: false },
    },
  });
  const paths = positionals.length ? positionals : gatedPaths(values.gated);
  if (values.list) {
    console.log(paths.join("\n"));
    return 0;
  }
  const coverage = readCoverage(values.coverage, values.root);
  if (!coverage) return 2;
  const result = measure(paths, coverage, values.root);
  if (values.table) {
    console.log(table(result.functions));
    return 0;
  }
  const failed = reportFailures(result);
  console.log(`${paths.length} modules, ${result.functions.length} functions: ${failed} over a gate`);
  return failed ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main());
