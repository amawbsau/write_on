// Lint for all code, and the complexity gate for the modules on tools/gated-js.txt
// (docs/QUALITY.md). Recommended rules catch real faults (undefined names, duplicate keys,
// unreachable code); style is left to review.
import js from "@eslint/js";
import globals from "globals";
import { gatedPaths } from "./tools/gated.mjs";

export default [
  { ignores: ["node_modules/**", "dist/**", "coverage/**", "test-results/**", "write_on.html"] },
  js.configs.recommended,
  {
    files: ["**/*.js"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "commonjs",
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      "no-empty": ["error", { allowEmptyCatch: true }],
      "no-unused-vars": ["error", { args: "none", caughtErrors: "none" }],
    },
  },
  {
    files: ["**/*.mjs"],
    languageOptions: { ecmaVersion: "latest", sourceType: "module", globals: { ...globals.node } },
  },
  {
    files: gatedPaths(),
    rules: { complexity: ["error", 10] },
  },
];
