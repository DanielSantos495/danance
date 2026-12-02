import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { cruise, type IConfiguration } from "dependency-cruiser";
import { describe, expect, it } from "vitest";

// The rule set is a CommonJS file (dependency-cruiser's native format), so we load it
// with `require`, the same way `depcruise` does when it runs `pnpm deps:check`.
const require = createRequire(import.meta.url);
const ruleSet = require("../../.dependency-cruiser.cjs") as IConfiguration;

// Runs the cruiser programmatically and returns the unique names of the rules that fired.
// `baseDir` is the folder that `^src/...` and `^app/...` patterns are relative to, so
// pointing it at the fixture folder lets us test the rules against known-bad code.
async function violatedRules(baseDir: string): Promise<string[]> {
  // Cruise only the roots that exist: `src/` is added by later tasks, and the cruiser
  // throws on a missing folder.
  const roots = ["src", "app"].filter((root) => existsSync(join(baseDir, root)));
  const result = await cruise(roots, {
    baseDir,
    ruleSet,
    // Without `validate: true` the cruiser only maps imports and never checks the rules.
    validate: true,
    tsConfig: { fileName: "tsconfig.json" },
  });
  if (typeof result.output === "string") throw new Error("Expected object output");
  const names = result.output.summary.violations.map((violation) => violation.rule.name);
  return [...new Set(names)].sort();
}

describe("layer dependency rules", () => {
  it("reports every layer violation in the fixture", async () => {
    expect(await violatedRules("tests/architecture/fixture")).toEqual(
      expect.arrayContaining([
        "app-uses-composition-not-infra",
        "application-depends-inward",
        "domain-is-pure",
        "ports-depend-on-domain-only",
      ]),
    );
  });

  it("finds no violations in the real codebase", async () => {
    expect(await violatedRules(".")).toEqual([]);
  });
});
