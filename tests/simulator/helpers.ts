import type { SimulateConfig, SimulatedSeries } from "../../src/index.js";

export const BASE_PERSON = {
  sex: "female",
  ageYears: 35,
  heightCm: 165,
  startWeightKg: 80,
  startDate: "2024-01-01",
} as const satisfies Pick<
  SimulateConfig,
  "sex" | "ageYears" | "heightCm" | "startWeightKg" | "startDate"
>;

export function quietConfig(overrides: Partial<SimulateConfig> = {}): SimulateConfig {
  return {
    ...BASE_PERSON,
    seed: 1,
    days: 28,
    trueMaintenanceKcal: 2200,
    dailyIntakeKcal: 2200,
    preset: "consistentTracking",
    ...overrides,
  };
}

export function last<T>(xs: readonly T[]): T {
  const item = xs[xs.length - 1];
  if (item === undefined) throw new Error("empty series");
  return item;
}

export function tissueEnergyBalanceResidual(series: SimulatedSeries): number {
  const { groundTruth } = series;
  if (groundTruth.length < 2) throw new Error("need at least 2 days");
  const start = groundTruth[0];
  const end = last(groundTruth);
  if (!start) throw new Error("missing start");
  let deltaE = 0;
  for (let i = 0; i < groundTruth.length - 1; i += 1) {
    const day = groundTruth[i];
    if (!day) throw new Error("missing day");
    deltaE += day.trueIntakeKcal - day.trueTeeKcal;
  }
  const accounted =
    9400 * (end.fatMassKg - start.fatMassKg) +
    1800 * (end.leanMassKg - start.leanMassKg) +
    4000 * (end.glycogenKg - start.glycogenKg);
  return accounted - deltaE;
}
