import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  HOLD_OUT_SCENARIOS,
  SEED_NAMESPACES,
  SEED_NAMESPACE_TAG,
  TUNING_SCENARIOS,
  namespacedSeed,
  seedNamespaceOf,
  simulatePerson,
} from "../../src/index.js";
import { quietConfig } from "./helpers.js";

describe("seed namespaces", () => {
  it("keeps development, parameterSelection, validation, and heldOutEvaluation disjoint", () => {
    assert.deepEqual([...SEED_NAMESPACES], [
      "development",
      "parameterSelection",
      "validation",
      "heldOutEvaluation",
    ]);
    const tags = SEED_NAMESPACES.map((n) => SEED_NAMESPACE_TAG[n]);
    assert.equal(new Set(tags).size, 4);
    for (const name of SEED_NAMESPACES) {
      const seed = namespacedSeed(name, 42);
      assert.equal(seedNamespaceOf(seed), name);
    }
  });

  it("does not leak the same local seed across namespaces", () => {
    const local = 11;
    const series = Object.fromEntries(
      SEED_NAMESPACES.map((ns) => [
        ns,
        simulatePerson(
          quietConfig({
            seed: namespacedSeed(ns, local),
            days: 10,
            knobs: { teeIidSd: 80, scaleNoiseSd: 0.2 },
          }),
        ),
      ]),
    );
    const truths = SEED_NAMESPACES.map((ns) => JSON.stringify(series[ns]?.groundTruth));
    assert.equal(new Set(truths).size, 4);
  });

  it("keeps hold-out scenarios out of the tuning set", () => {
    for (const name of HOLD_OUT_SCENARIOS) {
      assert.equal((TUNING_SCENARIOS as readonly string[]).includes(name), false);
    }
    assert.deepEqual([...TUNING_SCENARIOS], ["consistentTracking"]);
  });
});
