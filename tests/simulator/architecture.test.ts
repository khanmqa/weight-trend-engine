import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { addIsoDays, isIsoDate } from "../../src/index.js";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const srcRoot = join(repoRoot, "src");
const testsRoot = join(repoRoot, "tests");
const examplesRoot = join(repoRoot, "examples");

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else if (name.endsWith(".ts")) out.push(path);
  }
  return out;
}

const FORBIDDEN = [
  /supabase/i,
  /from ["']expo/,
  /vercel/i,
  /openai/i,
  /@google\/generative/i,
  /from ["']react/,
  /from ["']react-native/,
  /process\.env/,
  /\bfetch\s*\(/,
];

const FEATURES = ["simulator", "estimator", "forecaster", "evaluation", "baselines"] as const;

describe("architecture constraints", () => {
  it("has no app, network, or AI imports under src/, tests/, examples/", () => {
    for (const root of [srcRoot, testsRoot, examplesRoot]) {
      for (const file of walk(root)) {
        if (file.endsWith("architecture.test.ts")) continue;
        const text = readFileSync(file, "utf8");
        for (const pattern of FORBIDDEN) {
          assert.equal(pattern.test(text), false, `${relative(repoRoot, file)} matched ${pattern}`);
        }
        assert.equal(/from ["']@\/lib/.test(text), false, relative(repoRoot, file));
      }
    }
  });

  it("keeps feature modules independent of sibling features", () => {
    for (const feature of FEATURES) {
      const dir = join(srcRoot, feature);
      for (const file of walk(dir)) {
        const text = readFileSync(file, "utf8");
        for (const other of FEATURES) {
          if (other === feature) continue;
          if (feature === "evaluation") {
            const internals = new RegExp(String.raw`from ["']\.\./${other}/(?!index\.js["'])`);
            assert.equal(
              internals.test(text),
              false,
              `${relative(srcRoot, file)} imports sibling ${other} internals`,
            );
            continue;
          }
          const pattern = new RegExp(`from ["']\\.\\./${other}/`);
          assert.equal(
            pattern.test(text),
            false,
            `${relative(srcRoot, file)} imports sibling ${other}`,
          );
        }
      }
    }
  });

  it("uses the approved src/ and tests/{module}/ tree", () => {
    const srcEntries = readdirSync(srcRoot);
    assert.ok(srcEntries.includes("types.ts"));
    assert.ok(srcEntries.includes("constants.ts"));
    assert.ok(srcEntries.includes("math.ts"));
    assert.ok(srcEntries.includes("index.ts"));
    assert.equal(srcEntries.includes("dates.ts"), false);
    for (const feature of FEATURES) {
      assert.ok(statSync(join(srcRoot, feature)).isDirectory(), `src/${feature}`);
      assert.ok(statSync(join(testsRoot, feature)).isDirectory(), `tests/${feature}`);
    }
  });

  it("uses civil YYYY-MM-DD dates", () => {
    assert.equal(isIsoDate("2024-02-29"), true);
    assert.equal(isIsoDate("2023-02-29"), false);
    assert.equal(isIsoDate("2024-1-1"), false);
    assert.equal(addIsoDays("2023-12-31", 1), "2024-01-01");
  });
});
