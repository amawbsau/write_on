#!/usr/bin/env node
// The ratchet for modules not yet on the gated list (docs/QUALITY.md, "Legacy modules"). Each
// is recorded in quality-baseline.json with its line and branch coverage and how many of its
// functions are over the complexity and CRAP gates. Coverage may only rise and those counts may
// only fall: a change that lowers a module's coverage or adds a function over a gate fails. A
// module that is neither listed in gated-js.txt nor recorded here fails too: new modules start
// on the gated list.
//
// Wiring modules (electron/main.js, electron/preload.js) run only inside Electron, where c8
// can't see them: only their complexity count is held, and the Electron journeys cover them.
//
//     node tools/quality-baseline.mjs            # check (after `npm run coverage`)
//     node tools/quality-baseline.mjs --table    # Markdown table: floor and now, per module
//     node tools/quality-baseline.mjs --update   # record improvements (never loosens a floor)
//     node tools/quality-baseline.mjs --update --adopt  # once only: record every module (ADR 0001)
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { COVERAGE_REPORT, MAX_COMPLEXITY, MAX_CRAP, measure, pct, readCoverage } from "./crap.mjs";
import { gatedPaths } from "./gated.mjs";

export const BASELINE = new URL("./quality-baseline.json", import.meta.url);
export const SCOPE = ["src", "electron", "server", "server/lib"];
export const WIRING = ["electron/main.js", "electron/preload.js"];

/** Every JavaScript module in scope, relative to root, sorted. A folder the checkout lacks is skipped. */
export function modulesInScope(root, scope = SCOPE) {
  const out = [];
  for (const dir of scope) {
    if (!existsSync(path.join(root, dir))) continue;
    for (const name of readdirSync(path.join(root, dir))) {
      if (name.endsWith(".js")) out.push(`${dir}/${name}`);
    }
  }
  return out.sort();
}

/** Coverage is kept to 0.1 %, rounded down, so a re-run on another machine compares alike. */
const floor3 = (x) => Math.floor(x * 1000) / 1000;

/** Today's figures for one module from crap.mjs's measurements. */
export function snapshot(file, measured, wiring = WIRING) {
  const fns = measured.functions.filter((f) => f.path === file);
  const entry = { overComplexity: fns.filter((f) => f.complexity > MAX_COMPLEXITY).length };
  if (wiring.includes(file)) return entry;
  const mod = measured.modules.find((m) => m.path === file);
  return {
    lines: floor3(mod.lines),
    branches: floor3(mod.branches),
    ...entry,
    overCrap: fns.filter((f) => f.crap > MAX_CRAP).length,
  };
}

/** Why a module's figures today break its recorded floor (empty when they don't). */
export function regressions(floor, now) {
  const out = [];
  for (const key of ["lines", "branches"]) {
    if (key in floor && now[key] < floor[key]) out.push(`${key} coverage ${pct(now[key])} < floor ${pct(floor[key])}`);
  }
  for (const key of ["overComplexity", "overCrap"]) {
    if (key in floor && now[key] > floor[key]) out.push(`${now[key]} functions ${label(key)} (floor ${floor[key]})`);
  }
  return out;
}

const label = (key) => (key === "overCrap" ? `over CRAP ${MAX_CRAP}` : `over complexity ${MAX_COMPLEXITY}`);

/** The better of each figure: coverage up, counts down. */
export function tighten(floor, now) {
  const out = { ...now };
  for (const key of ["lines", "branches"]) if (key in floor) out[key] = Math.max(floor[key], now[key]);
  for (const key of ["overComplexity", "overCrap"]) if (key in floor) out[key] = Math.min(floor[key], now[key]);
  return out;
}

/** Problems with the baseline as a whole, and per module. */
export function check(baseline, current, gated) {
  const problems = [];
  for (const file of Object.keys(current)) {
    if (gated.includes(file)) continue;
    const floor = baseline[file];
    if (!floor) {
      problems.push(`${file}: new module: add it to tools/gated-js.txt and bring it within the gates`);
      continue;
    }
    for (const reason of regressions(floor, current[file])) problems.push(`${file}: ${reason}`);
  }
  for (const file of Object.keys(baseline)) {
    if (gated.includes(file)) problems.push(`${file}: on the gated list: remove it from the baseline (--update)`);
    else if (!(file in current)) problems.push(`${file}: no longer exists: remove it from the baseline (--update)`);
  }
  return problems;
}

/**
 * The baseline after recording today's improvements; never looser than before. A module not yet
 * recorded is left out (new modules go on the gated list) unless `adopt` is set: that was used
 * once, when the gates were adopted (docs/adr/0001-adopt-muam-quality-gates.md).
 */
export function updated(baseline, current, gated, adopt = false) {
  const out = {};
  for (const file of Object.keys(current).sort()) {
    if (gated.includes(file)) continue;
    if (baseline[file]) out[file] = tighten(baseline[file], current[file]);
    else if (adopt) out[file] = current[file];
  }
  return out;
}

export function table(baseline, current) {
  const rows = [
    "| Module | Lines (floor / now) | Branches (floor / now) | Over complexity (floor / now) | Over CRAP (floor / now) |",
    "|---|---:|---:|---:|---:|",
  ];
  const cell = (floor, now, key, fmt) => (key in now ? `${fmt(floor[key])} / ${fmt(now[key])}` : "n/a");
  const id = (x) => String(x);
  for (const file of Object.keys(baseline).sort()) {
    const now = current[file] || {};
    const floor = baseline[file];
    rows.push(
      `| \`${file}\` | ${cell(floor, now, "lines", pct)} | ${cell(floor, now, "branches", pct)} | ` +
        `${cell(floor, now, "overComplexity", id)} | ${cell(floor, now, "overCrap", id)} |`,
    );
  }
  return rows.join("\n");
}

/** Today's figures for every module in scope. */
export function measureScope(coverage, root) {
  const files = modulesInScope(root);
  const measured = measure(files, coverage, root);
  return Object.fromEntries(files.map((file) => [file, snapshot(file, measured)]));
}

/** Check (or, with update, first record) the baseline; prints problems, returns their number. */
export function run({ baseline, current, gated, update, adopt, save }) {
  const next = update ? updated(baseline, current, gated, adopt) : baseline;
  if (update) save(next);
  const problems = check(next, current, gated);
  for (const p of problems) console.log(p);
  console.log(`${Object.keys(current).length} modules in scope: ${problems.length} problems`);
  return problems.length;
}

export function main(argv = process.argv.slice(2), root = ".", baselineFile = BASELINE, gated = gatedPaths()) {
  const { values } = parseArgs({
    args: argv,
    options: {
      coverage: { type: "string", default: COVERAGE_REPORT },
      update: { type: "boolean", default: false },
      adopt: { type: "boolean", default: false },
      table: { type: "boolean", default: false },
    },
  });
  const coverage = readCoverage(values.coverage, root);
  if (!coverage) return 2;
  const current = measureScope(coverage, root);
  const baseline = JSON.parse(readFileSync(baselineFile, "utf8"));
  if (values.table) {
    console.log(table(baseline, current));
    return 0;
  }
  const save = (next) => {
    writeFileSync(baselineFile, `${JSON.stringify(next, null, 2)}\n`);
    console.log("Recorded the baseline: floors only rise, counts only fall.");
  };
  return run({ baseline, current, gated, update: values.update, adopt: values.adopt, save }) ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main());
