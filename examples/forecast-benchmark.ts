/**
 * Offline Phase 5 forecast vs Phase 3 linear-path / first-last.
 * Prefix estimate (56 days) then 112-day open-loop forecast.
 * Development / validation / held-out only — never parameterSelection.
 * Run: npx tsx examples/forecast-benchmark.ts
 */
import {
  FORECAST_HORIZON_DAYS,
  FORECAST_METRIC_LOCAL_SEEDS,
  FORECAST_METRIC_NAMESPACES,
  FORECAST_METRIC_SCENARIOS,
  FORECAST_PREFIX_DAYS,
  baselineEvalConfig,
  estimate,
  firstLast,
  forecast,
  intervalCoverage,
  isoDaysBetween,
  linearPathWeeks,
  posteriorFromEstimate,
  priorsFromResolved,
  rmse,
  simulatePerson,
} from "../src/index.js";

function meanOf(values: readonly (number | null)[]): number | null {
  const xs = values.filter((v): v is number => v !== null);
  if (xs.length === 0) return null;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

function round(value: number | null, digits: number): number | null {
  if (value === null) return null;
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

function trueHitDays(
  dates: readonly string[],
  tissue: readonly number[],
  originDate: string,
  goalKg: number,
): number | null {
  const originIdx = dates.indexOf(originDate);
  if (originIdx < 0) return null;
  const originTissue = tissue[originIdx];
  if (originTissue === undefined) return null;
  const lose = originTissue >= goalKg;
  if (lose ? originTissue <= goalKg : originTissue >= goalKg) return 0;
  for (let i = originIdx + 1; i < dates.length; i += 1) {
    const t = tissue[i];
    if (t === undefined) continue;
    if (lose ? t <= goalKg : t >= goalKg) return i - originIdx;
  }
  return null;
}

interface Cell {
  namespace: string;
  scenario: string;
  n: number;
  meanTissueRmseKg: number | null;
  meanScaleRmseKg: number | null;
  meanCoverage80Tissue: number | null;
  meanHitAbsErrorDays: number | null;
  meanPathHitAbsErrorDays: number | null;
  meanFirstLastHitAbsErrorDays: number | null;
  identifiableCount: number;
  insufficientCount: number;
}

const scenarios = Object.keys(FORECAST_METRIC_SCENARIOS) as (keyof typeof FORECAST_METRIC_SCENARIOS)[];
const cells: Cell[] = [];

for (const namespace of FORECAST_METRIC_NAMESPACES) {
  for (const scenario of scenarios) {
    const tissueRmses: (number | null)[] = [];
    const scaleRmses: (number | null)[] = [];
    const coverages: (number | null)[] = [];
    const ekfHitErr: (number | null)[] = [];
    const pathHitErr: (number | null)[] = [];
    const flHitErr: (number | null)[] = [];
    let identifiable = 0;
    let insufficient = 0;

    for (const local of FORECAST_METRIC_LOCAL_SEEDS) {
      const config = baselineEvalConfig(namespace, local, scenario);
      const series = simulatePerson({ ...config, days: FORECAST_PREFIX_DAYS + FORECAST_HORIZON_DAYS });
      const prefix = series.observations.slice(0, FORECAST_PREFIX_DAYS);
      const person = {
        sex: series.resolved.sex,
        ageYears: series.resolved.ageYears,
        heightCm: series.resolved.heightCm,
        startWeightKg: series.resolved.startWeightKg,
        bodyFatRatio: series.resolved.bodyFatRatio,
        activityFactor: series.resolved.activityFactor,
      };
      const result = estimate(prefix, person);
      const posterior = posteriorFromEstimate(result, person);
      const goalKg = series.resolved.goalKg ?? 72;
      const intake =
        prefix.find((o) => o.intakeKcal !== null && o.intakeQuality !== "empty")?.intakeKcal ?? 1700;
      const fc = forecast(posterior, { horizonDays: FORECAST_HORIZON_DAYS, dailyIntakeKcal: intake, goalKg });
      const suffix = series.groundTruth.slice(FORECAST_PREFIX_DAYS, FORECAST_PREFIX_DAYS + FORECAST_HORIZON_DAYS);
      tissueRmses.push(rmse(fc.tissue.map((p) => p.mean), suffix.map((d) => d.tissueMassKg)));
      scaleRmses.push(rmse(fc.scale.map((p) => p.mean), suffix.map((d) => d.scaleWeightKg)));
      coverages.push(
        intervalCoverage(
          fc.tissue.map((p) => p.lo80),
          fc.tissue.map((p) => p.hi80),
          suffix.map((d) => d.tissueMassKg),
        ),
      );
      if (fc.identifiable) identifiable += 1;
      else insufficient += 1;

      const dates = series.groundTruth.map((d) => d.date);
      const tissue = series.groundTruth.map((d) => d.tissueMassKg);
      const truthHit = trueHitDays(dates, tissue, fc.originDate, goalKg);
      const ekfHit = fc.hitting?.pointDays ?? null;
      ekfHitErr.push(truthHit === null || ekfHit === null ? null : Math.abs(ekfHit - truthHit));

      const pathTotal =
        linearPathWeeks(series.resolved.startWeightKg, goalKg, series.resolved.goalRateKgPerWeek ?? 0.5) * 7;
      const pathRemain = pathTotal - isoDaysBetween(series.resolved.startDate, fc.originDate);
      pathHitErr.push(truthHit === null ? null : Math.abs(Math.max(0, pathRemain) - truthHit));

      const priors = priorsFromResolved(series.resolved);
      const fl = firstLast({ observations: prefix, priors });
      const lastScale = [...prefix].reverse().find((o) => o.scaleKg !== null)?.scaleKg ?? null;
      const flDays =
        lastScale === null || fl.rateKgPerDay === null || Math.abs(fl.rateKgPerDay) < 1e-9
          ? null
          : Math.max(0, (goalKg - lastScale) / fl.rateKgPerDay);
      flHitErr.push(truthHit === null || flDays === null ? null : Math.abs(flDays - truthHit));
    }

    cells.push({
      namespace,
      scenario,
      n: FORECAST_METRIC_LOCAL_SEEDS.length,
      meanTissueRmseKg: meanOf(tissueRmses),
      meanScaleRmseKg: meanOf(scaleRmses),
      meanCoverage80Tissue: meanOf(coverages),
      meanHitAbsErrorDays: meanOf(ekfHitErr),
      meanPathHitAbsErrorDays: meanOf(pathHitErr),
      meanFirstLastHitAbsErrorDays: meanOf(flHitErr),
      identifiableCount: identifiable,
      insufficientCount: insufficient,
    });
  }
}

const report = cells.map((c) => ({
  ...c,
  meanTissueRmseKg: round(c.meanTissueRmseKg, 4),
  meanScaleRmseKg: round(c.meanScaleRmseKg, 4),
  meanCoverage80Tissue: round(c.meanCoverage80Tissue, 3),
  meanHitAbsErrorDays: round(c.meanHitAbsErrorDays, 1),
  meanPathHitAbsErrorDays: round(c.meanPathHitAbsErrorDays, 1),
  meanFirstLastHitAbsErrorDays: round(c.meanFirstLastHitAbsErrorDays, 1),
}));

process.stdout.write(
  JSON.stringify(
    {
      protocol: {
        namespaces: FORECAST_METRIC_NAMESPACES,
        scenarios,
        localSeeds: FORECAST_METRIC_LOCAL_SEEDS,
        prefixDays: FORECAST_PREFIX_DAYS,
        horizonDays: FORECAST_HORIZON_DAYS,
        excluded: ["parameterSelection"],
        hittingQuantity: "tissue",
      },
      cells: report,
    },
    null,
    2,
  ) + "\n",
);
