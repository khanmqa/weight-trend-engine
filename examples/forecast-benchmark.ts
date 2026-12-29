/**
 * Offline Phase 5 forecast vs Phase 3 linear-path / first-last.
 * Prefix estimate (56 days) then open-loop forecast.
 * Development / validation / held-out only — never parameterSelection.
 * Run: npx tsx examples/forecast-benchmark.ts
 */
import {
  FORECAST_HORIZON_DAYS,
  FORECAST_LONG_HORIZON_DAYS,
  FORECAST_METRIC_LOCAL_SEEDS,
  FORECAST_METRIC_NAMESPACES,
  FORECAST_METRIC_SCENARIOS,
  FORECAST_PREFIX_DAYS,
  FORECAST_STRESS_HORIZON_DAYS,
  baselineEvalConfig,
  coverageByLevel,
  dateIntervalCoverage,
  estimate,
  firstLast,
  forecast,
  isoDaysBetween,
  linearPathWeeks,
  posteriorFromEstimate,
  priorsFromResolved,
  rmse,
  simulatePerson,
  type ForecastMetricScenarioName,
  type ForecastResult,
  type SimulatedSeries,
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

function pathRemainingDays(series: SimulatedSeries, originDate: string, goalKg: number): number {
  const pathTotal =
    linearPathWeeks(series.resolved.startWeightKg, goalKg, series.resolved.goalRateKgPerWeek ?? 0.5) * 7;
  return Math.max(0, pathTotal - isoDaysBetween(series.resolved.startDate, originDate));
}

function firstLastRemainingDays(
  prefix: SimulatedSeries["observations"],
  series: SimulatedSeries,
  goalKg: number,
): number | null {
  const priors = priorsFromResolved(series.resolved);
  const fl = firstLast({ observations: prefix, priors });
  const lastScale = [...prefix].reverse().find((o) => o.scaleKg !== null)?.scaleKg ?? null;
  if (lastScale === null || fl.rateKgPerDay === null || Math.abs(fl.rateKgPerDay) < 1e-9) return null;
  return Math.max(0, (goalKg - lastScale) / fl.rateKgPerDay);
}

function personOf(series: SimulatedSeries) {
  return {
    sex: series.resolved.sex,
    ageYears: series.resolved.ageYears,
    heightCm: series.resolved.heightCm,
    startWeightKg: series.resolved.startWeightKg,
    bodyFatRatio: series.resolved.bodyFatRatio,
    activityFactor: series.resolved.activityFactor,
  };
}

function runForecast(
  series: SimulatedSeries,
  horizonDays: number,
  extras: { dailyIntakeKcal?: number | readonly number[]; activityFactor?: number } = {},
): { fc: ForecastResult; goalKg: number; prefix: SimulatedSeries["observations"] } {
  const prefix = series.observations.slice(0, FORECAST_PREFIX_DAYS);
  const person = personOf(series);
  const result = estimate(prefix, person);
  const posterior = posteriorFromEstimate(result, person);
  const goalKg = series.resolved.goalKg ?? 72;
  const intake =
    extras.dailyIntakeKcal ??
    prefix.find((o) => o.intakeKcal !== null && o.intakeQuality !== "empty")?.intakeKcal ??
    1700;
  const fc = forecast(posterior, {
    horizonDays,
    dailyIntakeKcal: intake,
    goalKg,
    ...(extras.activityFactor !== undefined ? { activityFactor: extras.activityFactor } : {}),
  });
  return { fc, goalKg, prefix };
}

interface Cell {
  namespace: string;
  scenario: string;
  nSeeds: number;
  nTissuePairs: number;
  nDatePairs80: number;
  meanTissueRmseKg: number | null;
  meanScaleRmseKg: number | null;
  tissueCoverage50: number | null;
  tissueCoverage80: number | null;
  tissueCoverage95: number | null;
  dateCoverage50Markov: number | null;
  dateCoverage80Markov: number | null;
  dateCoverage95Markov: number | null;
  dateCoverage50Occupancy: number | null;
  dateCoverage80Occupancy: number | null;
  dateCoverage95Occupancy: number | null;
  meanHitAbsErrorDays: number | null;
  meanPathHitAbsErrorDays: number | null;
  meanFirstLastHitAbsErrorDays: number | null;
  identifiableCount: number;
  insufficientCount: number;
}

const scenarios = Object.keys(FORECAST_METRIC_SCENARIOS) as ForecastMetricScenarioName[];
const cells: Cell[] = [];

for (const namespace of FORECAST_METRIC_NAMESPACES) {
  for (const scenario of scenarios) {
    const tissueRmses: (number | null)[] = [];
    const scaleRmses: (number | null)[] = [];
    const tissueBands: { lo50: number | null; hi50: number | null; lo80: number | null; hi80: number | null; lo95: number | null; hi95: number | null }[] =
      [];
    const tissueObs: number[] = [];
    const dateLo = { 50: [] as (number | null)[], 80: [] as (number | null)[], 95: [] as (number | null)[] };
    const dateHi = { 50: [] as (number | null)[], 80: [] as (number | null)[], 95: [] as (number | null)[] };
    const occLo = { 50: [] as (number | null)[], 80: [] as (number | null)[], 95: [] as (number | null)[] };
    const occHi = { 50: [] as (number | null)[], 80: [] as (number | null)[], 95: [] as (number | null)[] };
    const trueHits: (number | null)[] = [];
    const ekfHitErr: (number | null)[] = [];
    const pathHitErr: (number | null)[] = [];
    const flHitErr: (number | null)[] = [];
    let identifiable = 0;
    let insufficient = 0;

    for (const local of FORECAST_METRIC_LOCAL_SEEDS) {
      const config = baselineEvalConfig(namespace, local, scenario);
      const series = simulatePerson({ ...config, days: FORECAST_PREFIX_DAYS + FORECAST_HORIZON_DAYS });
      const { fc, goalKg, prefix } = runForecast(series, FORECAST_HORIZON_DAYS);
      const suffix = series.groundTruth.slice(FORECAST_PREFIX_DAYS, FORECAST_PREFIX_DAYS + FORECAST_HORIZON_DAYS);
      tissueRmses.push(rmse(fc.tissue.map((p) => p.mean), suffix.map((d) => d.tissueMassKg)));
      scaleRmses.push(rmse(fc.scale.map((p) => p.mean), suffix.map((d) => d.scaleWeightKg)));
      for (let i = 0; i < suffix.length; i += 1) {
        const p = fc.tissue[i];
        const d = suffix[i];
        if (!p || !d) continue;
        tissueBands.push(p);
        tissueObs.push(d.tissueMassKg);
      }
      if (fc.identifiable) identifiable += 1;
      else insufficient += 1;

      const dates = series.groundTruth.map((d) => d.date);
      const tissue = series.groundTruth.map((d) => d.tissueMassKg);
      const truthHit = trueHitDays(dates, tissue, fc.originDate, goalKg);
      trueHits.push(truthHit);
      dateLo[50].push(fc.hitting?.interval50.loDays ?? null);
      dateHi[50].push(fc.hitting?.interval50.hiDays ?? null);
      dateLo[80].push(fc.hitting?.interval80.loDays ?? null);
      dateHi[80].push(fc.hitting?.interval80.hiDays ?? null);
      dateLo[95].push(fc.hitting?.interval95.loDays ?? null);
      dateHi[95].push(fc.hitting?.interval95.hiDays ?? null);
      occLo[50].push(fc.hittingOccupancy?.interval50.loDays ?? null);
      occHi[50].push(fc.hittingOccupancy?.interval50.hiDays ?? null);
      occLo[80].push(fc.hittingOccupancy?.interval80.loDays ?? null);
      occHi[80].push(fc.hittingOccupancy?.interval80.hiDays ?? null);
      occLo[95].push(fc.hittingOccupancy?.interval95.loDays ?? null);
      occHi[95].push(fc.hittingOccupancy?.interval95.hiDays ?? null);

      const ekfHit = fc.hitting?.pointDays ?? null;
      ekfHitErr.push(truthHit === null || ekfHit === null ? null : Math.abs(ekfHit - truthHit));
      pathHitErr.push(truthHit === null ? null : Math.abs(pathRemainingDays(series, fc.originDate, goalKg) - truthHit));
      const flDays = firstLastRemainingDays(prefix, series, goalKg);
      flHitErr.push(truthHit === null || flDays === null ? null : Math.abs(flDays - truthHit));
    }

    const tissueCov = coverageByLevel(tissueBands, tissueObs);
    let nDatePairs80 = 0;
    for (let i = 0; i < trueHits.length; i += 1) {
      if (trueHits[i] === null) continue;
      if (dateLo[80][i] === null && dateHi[80][i] === null) continue;
      nDatePairs80 += 1;
    }

    cells.push({
      namespace,
      scenario,
      nSeeds: FORECAST_METRIC_LOCAL_SEEDS.length,
      nTissuePairs: tissueCov.n,
      nDatePairs80,
      meanTissueRmseKg: meanOf(tissueRmses),
      meanScaleRmseKg: meanOf(scaleRmses),
      tissueCoverage50: tissueCov.coverage50,
      tissueCoverage80: tissueCov.coverage80,
      tissueCoverage95: tissueCov.coverage95,
      dateCoverage50Markov: dateIntervalCoverage(dateLo[50], dateHi[50], trueHits),
      dateCoverage80Markov: dateIntervalCoverage(dateLo[80], dateHi[80], trueHits),
      dateCoverage95Markov: dateIntervalCoverage(dateLo[95], dateHi[95], trueHits),
      dateCoverage50Occupancy: dateIntervalCoverage(occLo[50], occHi[50], trueHits),
      dateCoverage80Occupancy: dateIntervalCoverage(occLo[80], occHi[80], trueHits),
      dateCoverage95Occupancy: dateIntervalCoverage(occLo[95], occHi[95], trueHits),
      meanHitAbsErrorDays: meanOf(ekfHitErr),
      meanPathHitAbsErrorDays: meanOf(pathHitErr),
      meanFirstLastHitAbsErrorDays: meanOf(flHitErr),
      identifiableCount: identifiable,
      insufficientCount: insufficient,
    });
  }
}

function scoreStress(
  name: string,
  make: (local: number) => {
    series: SimulatedSeries;
    horizon: number;
    extras?: { dailyIntakeKcal?: number | readonly number[]; activityFactor?: number };
  },
) {
  const tissueBands: {
    lo50: number | null;
    hi50: number | null;
    lo80: number | null;
    hi80: number | null;
    lo95: number | null;
    hi95: number | null;
  }[] = [];
  const tissueObs: number[] = [];
  const dateLo80: (number | null)[] = [];
  const dateHi80: (number | null)[] = [];
  const trueHits: (number | null)[] = [];
  const seeds = FORECAST_METRIC_LOCAL_SEEDS.slice(0, 21);
  for (const local of seeds) {
    const { series, horizon, extras } = make(local);
    const { fc, goalKg } = runForecast(series, horizon, extras ?? {});
    const suffix = series.groundTruth.slice(FORECAST_PREFIX_DAYS, FORECAST_PREFIX_DAYS + horizon);
    for (let i = 0; i < suffix.length; i += 1) {
      const p = fc.tissue[i];
      const d = suffix[i];
      if (!p || !d) continue;
      tissueBands.push(p);
      tissueObs.push(d.tissueMassKg);
    }
    const dates = series.groundTruth.map((d) => d.date);
    const tissue = series.groundTruth.map((d) => d.tissueMassKg);
    const hit = trueHitDays(dates, tissue, fc.originDate, goalKg);
    trueHits.push(hit);
    dateLo80.push(fc.hitting?.interval80.loDays ?? null);
    dateHi80.push(fc.hitting?.interval80.hiDays ?? null);
  }
  const tissueCov = coverageByLevel(tissueBands, tissueObs);
  return {
    name,
    nSeeds: seeds.length,
    nTissuePairs: tissueCov.n,
    tissueCoverage50: round(tissueCov.coverage50, 3),
    tissueCoverage80: round(tissueCov.coverage80, 3),
    tissueCoverage95: round(tissueCov.coverage95, 3),
    dateCoverage80Markov: round(dateIntervalCoverage(dateLo80, dateHi80, trueHits), 3),
  };
}

function heldOutConfig(local: number, extra: Record<string, unknown> = {}) {
  const config = baselineEvalConfig("heldOutEvaluation", local, "normalLogging");
  return { ...config, ...extra };
}

const stress = [
  scoreStress("alternateIntake", (local) => {
    const days = FORECAST_PREFIX_DAYS + FORECAST_HORIZON_DAYS;
    const intake = Array.from({ length: days }, (_, i) => (i % 2 === 0 ? 1400 : 2000));
    return {
      series: simulatePerson({ ...heldOutConfig(local), days, dailyIntakeKcal: intake }),
      horizon: FORECAST_HORIZON_DAYS,
      extras: { dailyIntakeKcal: intake.slice(FORECAST_PREFIX_DAYS) },
    };
  }),
  scoreStress("highActivity", (local) => ({
    series: simulatePerson({
      ...heldOutConfig(local, { days: FORECAST_PREFIX_DAYS + FORECAST_HORIZON_DAYS }),
      activityFactor: 1.9,
    }),
    horizon: FORECAST_HORIZON_DAYS,
    extras: { activityFactor: 1.9 },
  })),
  scoreStress("adaptation", (local) => ({
    series: simulatePerson({
      ...heldOutConfig(local, { days: FORECAST_PREFIX_DAYS + FORECAST_HORIZON_DAYS, preset: "adaptation" }),
    }),
    horizon: FORECAST_HORIZON_DAYS,
  })),
  scoreStress("horizon224", (local) => ({
    series: simulatePerson({
      ...heldOutConfig(local, { days: FORECAST_PREFIX_DAYS + FORECAST_STRESS_HORIZON_DAYS }),
    }),
    horizon: FORECAST_STRESS_HORIZON_DAYS,
  })),
  scoreStress("horizon364", (local) => ({
    series: simulatePerson({
      ...heldOutConfig(local, { days: FORECAST_PREFIX_DAYS + FORECAST_LONG_HORIZON_DAYS }),
    }),
    horizon: FORECAST_LONG_HORIZON_DAYS,
  })),
];

const report = cells.map((c) => ({
  ...c,
  meanTissueRmseKg: round(c.meanTissueRmseKg, 4),
  meanScaleRmseKg: round(c.meanScaleRmseKg, 4),
  tissueCoverage50: round(c.tissueCoverage50, 3),
  tissueCoverage80: round(c.tissueCoverage80, 3),
  tissueCoverage95: round(c.tissueCoverage95, 3),
  dateCoverage50Markov: round(c.dateCoverage50Markov, 3),
  dateCoverage80Markov: round(c.dateCoverage80Markov, 3),
  dateCoverage95Markov: round(c.dateCoverage95Markov, 3),
  dateCoverage50Occupancy: round(c.dateCoverage50Occupancy, 3),
  dateCoverage80Occupancy: round(c.dateCoverage80Occupancy, 3),
  dateCoverage95Occupancy: round(c.dateCoverage95Occupancy, 3),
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
        nSeeds: FORECAST_METRIC_LOCAL_SEEDS.length,
        prefixDays: FORECAST_PREFIX_DAYS,
        horizonDays: FORECAST_HORIZON_DAYS,
        excluded: ["parameterSelection"],
        hittingQuantity: "tissue",
        hittingMethods: ["markovFirstPassage", "marginalOccupancy"],
        sameOrigin: true,
        trueCrossing: "tissue",
        dateCoverageIsNotClaimedCalibrated: true,
      },
      cells: report,
      stress,
    },
    null,
    2,
  ) + "\n",
);
