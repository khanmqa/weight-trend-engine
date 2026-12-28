/**
 * Offline example: one person, development seed, quiet tracking.
 * Run: npx tsx examples/simulate-person.ts
 */
import { namespacedSeed, simulatePerson } from "../src/index.js";

const series = simulatePerson({
  seed: namespacedSeed("development", 1),
  days: 28,
  sex: "female",
  ageYears: 35,
  heightCm: 165,
  startWeightKg: 80,
  trueMaintenanceKcal: 2200,
  dailyIntakeKcal: 1700,
  goalKg: 72,
  preset: "consistentTracking",
});

const start = series.groundTruth[0];
const end = series.groundTruth[series.groundTruth.length - 1];
if (!start || !end) throw new Error("empty series");

process.stdout.write(
  JSON.stringify(
    {
      namespace: "development",
      days: series.groundTruth.length,
      startTissueKg: start.tissueMassKg,
      endTissueKg: end.tissueMassKg,
      startScaleKg: start.scaleWeightKg,
      endScaleKg: end.scaleWeightKg,
      trueMaintenanceKcal: series.resolved.trueMaintenanceKcal,
      observedDays: series.observations.filter((o) => o.scaleKg !== null).length,
    },
    null,
    2,
  ) + "\n",
);
