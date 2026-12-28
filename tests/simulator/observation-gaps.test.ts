import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { namespacedSeed, simulatePerson } from "../../src/index.js";
import { quietConfig } from "./helpers.js";

describe("missing, irregular, and extreme-noise observations", () => {
  it("stores missing weigh-ins as absent scale, not 0", () => {
    const series = simulatePerson(
      quietConfig({
        seed: namespacedSeed("validation", 4),
        days: 30,
        knobs: { missingWeighInProb: 0.5 },
      }),
    );
    const missing = series.observations.filter((o) => o.scaleKg === null);
    const present = series.observations.filter((o) => o.scaleKg !== null);
    assert.ok(missing.length > 0);
    assert.ok(present.length > 0);
    assert.ok(missing.every((o) => o.scaleKg !== 0));
    assert.equal(series.groundTruth.length, 30);
  });

  it("does not assume a daily scale reading under irregular weigh-ins", () => {
    const series = simulatePerson(
      quietConfig({
        seed: namespacedSeed("heldOutEvaluation", 5),
        days: 40,
        preset: "irregularWeighIns",
      }),
    );
    const present = series.observations.filter((o) => o.scaleKg !== null).length;
    assert.ok(present < series.observations.length);
    assert.ok(present > 0);
  });

  it("lets extreme scale and water noise move observations without rewriting tissue truth vs a quiet twin", () => {
    const seed = namespacedSeed("validation", 6);
    const quiet = simulatePerson(quietConfig({ seed, days: 25, dailyIntakeKcal: 1800 }));
    const noisy = simulatePerson(
      quietConfig({
        seed,
        days: 25,
        dailyIntakeKcal: 1800,
        knobs: { scaleNoiseSd: 1.2, waterNoiseSd: 0.6 },
      }),
    );
    assert.deepEqual(
      quiet.groundTruth.map((d) => d.tissueMassKg),
      noisy.groundTruth.map((d) => d.tissueMassKg),
    );
    assert.notDeepEqual(
      quiet.groundTruth.map((d) => d.scaleWeightKg),
      noisy.groundTruth.map((d) => d.scaleWeightKg),
    );
    const obsErr = noisy.observations
      .map((o, i) => (o.scaleKg === null ? 0 : Math.abs(o.scaleKg - noisy.groundTruth[i]!.scaleWeightKg)))
      .reduce((a, b) => a + b, 0);
    assert.ok(obsErr > 1);
  });
});
