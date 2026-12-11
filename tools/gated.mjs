// The modules held to the quality gates (docs/QUALITY.md): tools/gated-js.txt, one path relative
// to the repository root per line, `#` comments and blank lines ignored. Shared by
// eslint.config.mjs, crap.mjs and quality-baseline.mjs.
import { readFileSync } from "node:fs";

export const GATED = new URL("./gated-js.txt", import.meta.url);

export function gatedPaths(listing = GATED) {
  return readFileSync(listing, "utf8")
    .split("\n")
    .map((line) => line.split("#", 1)[0].trim())
    .filter(Boolean);
}
