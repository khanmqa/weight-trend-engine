import { bivariateNormalCdf } from "./bivariate.js";
import { NORMAL_QUANTILE, standardNormalCdf } from "./intervals.js";
import type {
  DateInterval,
  HittingTimeDistribution,
  HittingTimeMethod,
  TrajectoryPoint,
} from "./types.js";

export interface TissueMoment {
  date: string;
  mean: number;
  sd: number | null;
  /** Civil days after the posterior date. Origin morning is 0. */
  daysAfterOrigin: number;
}

function sdOf(sd: number): number {
  return Math.max(sd, 1e-9);
}

function momentsHaveSd(moments: readonly TissueMoment[]): boolean {
  return moments.every((m) => m.sd !== null && Number.isFinite(m.sd) && m.sd >= 0);
}

/**
 * Gaussian P(tissue is already on the goal side).
 * Loss: P(tissue ≤ goal). Gain: P(tissue ≥ goal).
 * This is occupancy, not first-passage.
 */
export function probabilityOnGoalSide(mean: number, sd: number, goal: number, lose: boolean): number {
  const z = lose ? (goal - mean) / sdOf(sd) : (mean - goal) / sdOf(sd);
  return standardNormalCdf(z);
}

/**
 * First day the α-quantile of tissue is on the goal side.
 * Loss: μ + Φ^{-1}(α) σ ≤ goal. Gain: μ − Φ^{-1}(α) σ ≥ goal.
 *
 * This inverts the **marginal occupancy** CDF F(t)≈Φ((goal−μ_t)/σ_t), which
 * is not P(T ≤ t) for the true first-passage T.
 */
function firstOccupancyCrossing(
  moments: readonly TissueMoment[],
  goal: number,
  lose: boolean,
  zAlpha: number,
): TissueMoment | null {
  for (const m of moments) {
    if (m.sd === null) continue;
    const band = lose ? m.mean + zAlpha * sdOf(m.sd) : m.mean - zAlpha * sdOf(m.sd);
    if (lose ? band <= goal : band >= goal) return m;
  }
  return null;
}

function intervalFrom(lo: TissueMoment | null, hi: TissueMoment | null): DateInterval {
  return {
    loDays: lo ? lo.daysAfterOrigin : null,
    hiDays: hi ? hi.daysAfterOrigin : null,
    loDate: lo ? lo.date : null,
    hiDate: hi ? hi.date : null,
  };
}

const EMPTY_INTERVAL: DateInterval = { loDays: null, hiDays: null, loDate: null, hiDate: null };

function withheldDistribution(method: HittingTimeMethod): HittingTimeDistribution {
  return {
    quantity: "tissue",
    method,
    pointDays: null,
    pointDate: null,
    interval50: EMPTY_INTERVAL,
    interval80: EMPTY_INTERVAL,
    interval95: EMPTY_INTERVAL,
    probabilityByHorizon: null,
    truncated: true,
  };
}

function standardizedBarrier(mean: number, sd: number, goal: number, lose: boolean): number {
  // Loss survival is X > goal ⇔ Z > (goal−μ)/σ.
  // Gain survival is X < goal ⇔ Z < (goal−μ)/σ ⇔ −Z > (μ−goal)/σ.
  return lose ? (goal - mean) / sdOf(sd) : (mean - goal) / sdOf(sd);
}

/**
 * Lag-1 Markov first-passage CDF: P(T > t) ≈ P(S_0) ∏ P(S_s | S_{s-1})
 * with S = "still on the start side" and bivariate Gaussian joints.
 *
 * `lag1Rho[s]` is Corr(tissue_{s+1}, tissue_s) for s = 0..n-2 (origin is s=0).
 */
export function markovFirstPassageCdf(
  moments: readonly TissueMoment[],
  goal: number,
  lose: boolean,
  lag1Rho: readonly number[],
): number[] {
  const n = moments.length;
  const cdf = Array.from({ length: n }, () => 1);
  if (n === 0) return cdf;

  const survival = (i: number): number => {
    const m = moments[i];
    if (!m || m.sd === null) return 0;
    const c = standardizedBarrier(m.mean, m.sd, goal, lose);
    return 1 - standardNormalCdf(c);
  };

  const jointSurvival = (i: number, j: number, rho: number): number => {
    const a = moments[i];
    const b = moments[j];
    if (!a || !b || a.sd === null || b.sd === null) return 0;
    const c1 = standardizedBarrier(a.mean, a.sd, goal, lose);
    const c2 = standardizedBarrier(b.mean, b.sd, goal, lose);
    return bivariateNormalCdf(-c1, -c2, rho);
  };

  let pSurvive = survival(0);
  cdf[0] = 1 - pSurvive;
  for (let t = 1; t < n; t += 1) {
    const prev = survival(t - 1);
    const rho = lag1Rho[t - 1] ?? 0;
    const clamped = rho > 1 ? 1 : rho < -1 ? -1 : rho;
    const joint = jointSurvival(t - 1, t, clamped);
    const cond = prev > 1e-15 ? Math.min(1, Math.max(0, joint / prev)) : 0;
    pSurvive *= cond;
    if (pSurvive < 0) pSurvive = 0;
    cdf[t] = 1 - pSurvive;
  }
  return cdf;
}

function firstCdfCrossing(
  moments: readonly TissueMoment[],
  cdf: readonly number[],
  alpha: number,
): TissueMoment | null {
  for (let i = 0; i < moments.length; i += 1) {
    const p = cdf[i] ?? 0;
    if (p >= alpha) return moments[i] ?? null;
  }
  return null;
}

function occupancyDistribution(
  moments: readonly TissueMoment[],
  goal: number,
  lose: boolean,
  emitPoint: boolean,
): HittingTimeDistribution {
  const last = moments[moments.length - 1];
  const pHorizon =
    last && last.sd !== null ? probabilityOnGoalSide(last.mean, last.sd, goal, lose) : null;

  const t025 = firstOccupancyCrossing(moments, goal, lose, NORMAL_QUANTILE[0.025]);
  const t10 = firstOccupancyCrossing(moments, goal, lose, NORMAL_QUANTILE[0.1]);
  const t25 = firstOccupancyCrossing(moments, goal, lose, NORMAL_QUANTILE[0.25]);
  const t50 = firstOccupancyCrossing(moments, goal, lose, NORMAL_QUANTILE[0.5]);
  const t75 = firstOccupancyCrossing(moments, goal, lose, NORMAL_QUANTILE[0.75]);
  const t90 = firstOccupancyCrossing(moments, goal, lose, NORMAL_QUANTILE[0.9]);
  const t975 = firstOccupancyCrossing(moments, goal, lose, NORMAL_QUANTILE[0.975]);

  const truncated = t50 === null || t90 === null || t975 === null;
  const point = emitPoint && t50 !== null ? t50 : null;

  return {
    quantity: "tissue",
    method: "marginalOccupancy",
    pointDays: point ? point.daysAfterOrigin : null,
    pointDate: point ? point.date : null,
    interval50: intervalFrom(t25, t75),
    interval80: intervalFrom(t10, t90),
    interval95: intervalFrom(t025, t975),
    probabilityByHorizon: pHorizon,
    truncated,
  };
}

function markovDistribution(
  moments: readonly TissueMoment[],
  goal: number,
  lose: boolean,
  emitPoint: boolean,
  lag1Rho: readonly number[],
): HittingTimeDistribution {
  const cdf = markovFirstPassageCdf(moments, goal, lose, lag1Rho);
  const t025 = firstCdfCrossing(moments, cdf, 0.025);
  const t10 = firstCdfCrossing(moments, cdf, 0.1);
  const t25 = firstCdfCrossing(moments, cdf, 0.25);
  const t50 = firstCdfCrossing(moments, cdf, 0.5);
  const t75 = firstCdfCrossing(moments, cdf, 0.75);
  const t90 = firstCdfCrossing(moments, cdf, 0.9);
  const t975 = firstCdfCrossing(moments, cdf, 0.975);
  const truncated = t50 === null || t90 === null || t975 === null;
  const point = emitPoint && t50 !== null ? t50 : null;
  const pHorizon = cdf[cdf.length - 1] ?? null;

  return {
    quantity: "tissue",
    method: "markovFirstPassage",
    pointDays: point ? point.daysAfterOrigin : null,
    pointDate: point ? point.date : null,
    interval50: intervalFrom(t25, t75),
    interval80: intervalFrom(t10, t90),
    interval95: intervalFrom(t025, t975),
    probabilityByHorizon: pHorizon,
    truncated,
  };
}

export function momentsFromTrajectory(
  originDate: string,
  originTissueKg: number,
  originTissueSd: number | null,
  tissue: readonly TrajectoryPoint[],
): TissueMoment[] {
  const origin: TissueMoment = {
    date: originDate,
    mean: originTissueKg,
    sd: originTissueSd,
    daysAfterOrigin: 0,
  };
  return [
    origin,
    ...tissue.map((p, i) => ({
      date: p.date,
      mean: p.mean,
      sd: p.sd,
      daysAfterOrigin: i + 1,
    })),
  ];
}

export function hittingTimeDistribution(args: {
  originDate: string;
  originTissueKg: number;
  originTissueSd: number | null;
  tissue: readonly TrajectoryPoint[];
  goalKg: number;
  emitPoint: boolean;
  method?: HittingTimeMethod;
  lag1Rho?: readonly number[];
}): HittingTimeDistribution {
  const {
    originDate,
    originTissueKg,
    originTissueSd,
    tissue,
    goalKg,
    emitPoint,
    method = "markovFirstPassage",
    lag1Rho = [],
  } = args;
  const lose = originTissueKg >= goalKg;
  const moments = momentsFromTrajectory(originDate, originTissueKg, originTissueSd, tissue);
  if (!momentsHaveSd(moments)) {
    return withheldDistribution(method);
  }
  if (method === "marginalOccupancy") {
    return occupancyDistribution(moments, goalKg, lose, emitPoint);
  }
  return markovDistribution(moments, goalKg, lose, emitPoint, lag1Rho);
}

export function hittingTimeBoth(args: {
  originDate: string;
  originTissueKg: number;
  originTissueSd: number | null;
  tissue: readonly TrajectoryPoint[];
  goalKg: number;
  emitPoint: boolean;
  lag1Rho: readonly number[];
}): { markov: HittingTimeDistribution; occupancy: HittingTimeDistribution } {
  const shared = {
    originDate: args.originDate,
    originTissueKg: args.originTissueKg,
    originTissueSd: args.originTissueSd,
    tissue: args.tissue,
    goalKg: args.goalKg,
    emitPoint: args.emitPoint,
    lag1Rho: args.lag1Rho,
  };
  return {
    markov: hittingTimeDistribution({ ...shared, method: "markovFirstPassage" }),
    occupancy: hittingTimeDistribution({ ...shared, method: "marginalOccupancy" }),
  };
}
