/**
 * Offline example: hold-out under-reporting fixture.
 * Run: npx tsx examples/under-report-identifiability.ts
 */
import {
  diagnoseLoggedIntakeIdentifiability,
  namespacedSeed,
  simulatePerson,
} from "../src/index.js";

const series = simulatePerson({
  seed: namespacedSeed("heldOutEvaluation", 3),
  days: 42,
  sex: "female",
  ageYears: 35,
  heightCm: 165,
  startWeightKg: 80,
  trueMaintenanceKcal: 2200,
  dailyIntakeKcal: 1700,
  preset: "underReporting",
  knobs: { underreportNoiseSd: 0 },
});

const report = diagnoseLoggedIntakeIdentifiability(series);
process.stdout.write(JSON.stringify(report, null, 2) + "\n");
