import { mean } from "../math.js";
import { FORECAST_MAX_DAYS } from "./protocol.js";
import type { ForecastScenario, ScenarioDescription } from "./types.js";

function asSeries(value: number | readonly number[] | undefined, n: number): number[] | null {
  if (value === undefined) return null;
  if (typeof value === "number") return Array.from({ length: n }, () => value);
  if (value.length !== n) {
    throw new Error(`forecast: daily series length ${value.length} must equal horizonDays ${n}`);
  }
  return [...value];
}

export function plannedIntakeKcal(scenario: ForecastScenario, horizonDays: number): number[] {
  const series = asSeries(scenario.dailyIntakeKcal, horizonDays);
  if (series === null) throw new Error("forecast: dailyIntakeKcal is required");
  for (const kcal of series) {
    if (!Number.isFinite(kcal)) throw new Error("forecast: dailyIntakeKcal must be finite");
  }
  return series;
}

export function plannedCarbGrams(scenario: ForecastScenario, horizonDays: number): number[] | null {
  return asSeries(scenario.dailyCarbGrams, horizonDays);
}

export function plannedSodiumMg(scenario: ForecastScenario, horizonDays: number): number[] | null {
  return asSeries(scenario.dailySodiumMg, horizonDays);
}

export function capHorizon(requested: number): { horizonDays: number; truncatedToMaxPath: boolean } {
  if (!Number.isFinite(requested) || requested < 1) {
    throw new Error("forecast: horizonDays must be a positive integer");
  }
  const raw = Math.floor(requested);
  const horizonDays = Math.min(raw, FORECAST_MAX_DAYS);
  return { horizonDays, truncatedToMaxPath: raw > FORECAST_MAX_DAYS };
}

export function describeScenario(scenario: ForecastScenario): ScenarioDescription {
  const { horizonDays, truncatedToMaxPath } = capHorizon(scenario.horizonDays);
  const intake = plannedIntakeKcal(scenario, horizonDays);
  const description: ScenarioDescription = {
    horizonDays,
    requestedHorizonDays: Math.floor(scenario.horizonDays),
    meanIntakeKcal: mean(intake),
    activityFactor: scenario.activityFactor ?? null,
    goalKg: scenario.goalKg ?? null,
    truncatedToMaxPath,
  };
  return description;
}
