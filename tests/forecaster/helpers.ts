import {
  FORECAST_HORIZON_DAYS,
  FORECAST_PREFIX_DAYS,
  baselineEvalConfig,
  estimate,
  forecast,
  posteriorFromEstimate,
  type ForecastMetricNamespace,
  type ForecastMetricScenarioName,
  type ForecastResult,
  type SimulatedSeries,
} from "../../src/index.js";

export function priorsOf(series: SimulatedSeries) {
  const r = series.resolved;
  return {
    sex: r.sex,
    ageYears: r.ageYears,
    heightCm: r.heightCm,
    startWeightKg: r.startWeightKg,
    bodyFatRatio: r.bodyFatRatio,
    activityFactor: r.activityFactor,
  };
}

export function longEvalConfig(
  namespace: ForecastMetricNamespace,
  localSeed: number,
  scenarioName: ForecastMetricScenarioName,
  extraDays = FORECAST_HORIZON_DAYS,
) {
  const base = baselineEvalConfig(namespace, localSeed, scenarioName);
  return { ...base, days: FORECAST_PREFIX_DAYS + extraDays };
}

export function prefixObservations(series: SimulatedSeries, prefixDays = FORECAST_PREFIX_DAYS) {
  return series.observations.slice(0, prefixDays);
}

export function suffixTruth(series: SimulatedSeries, prefixDays = FORECAST_PREFIX_DAYS) {
  return series.groundTruth.slice(prefixDays);
}

export function runPrefixForecast(
  series: SimulatedSeries,
  prefixDays = FORECAST_PREFIX_DAYS,
  horizonDays = FORECAST_HORIZON_DAYS,
  extras: {
    dailyIntakeKcal?: number | readonly number[];
    activityFactor?: number;
  } = {},
): { forecast: ForecastResult; goalKg: number } {
  const observations = prefixObservations(series, prefixDays);
  const result = estimate(observations, priorsOf(series));
  const posterior = posteriorFromEstimate(result, priorsOf(series));
  const goalKg = series.resolved.goalKg ?? 72;
  const intake =
    extras.dailyIntakeKcal ??
    series.observations.find((o) => o.intakeKcal !== null && o.intakeQuality !== "empty")
      ?.intakeKcal ??
    1700;
  const fc = forecast(posterior, {
    horizonDays,
    dailyIntakeKcal: intake,
    goalKg,
    ...(extras.activityFactor !== undefined ? { activityFactor: extras.activityFactor } : {}),
  });
  return { forecast: fc, goalKg };
}

export function trueHittingDays(
  series: SimulatedSeries,
  goalKg: number,
  originDate: string,
): number | null {
  const origin = series.groundTruth.find((d) => d.date === originDate);
  const originTissue = origin?.tissueMassKg;
  if (originTissue === undefined) return null;
  const lose = originTissue >= goalKg;
  if (lose ? originTissue <= goalKg : originTissue >= goalKg) return 0;
  for (const day of series.groundTruth) {
    if (day.date <= originDate) continue;
    if (lose ? day.tissueMassKg <= goalKg : day.tissueMassKg >= goalKg) {
      const start = series.groundTruth.find((d) => d.date === originDate);
      if (!start) return null;
      return series.groundTruth.indexOf(day) - series.groundTruth.indexOf(start);
    }
  }
  return null;
}

export function last<T>(xs: readonly T[]): T {
  const item = xs[xs.length - 1];
  if (item === undefined) throw new Error("empty");
  return item;
}
