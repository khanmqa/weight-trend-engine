import { NORMAL_QUANTILE, standardNormalCdf } from "./intervals.js";
import type { DateInterval, HittingTimeDistribution, TrajectoryPoint } from "./types.js";

export interface TissueMoment {
  date: string;
  mean: number;
  sd: number;
  /** Civil days after the posterior date. Origin morning is 0. */
  daysAfterOrigin: number;
}

function sdOf(sd: number): number {
  return Math.max(sd, 1e-9);
}

/**
 * Gaussian P(tissue is already on the goal side).
 * Loss: P(tissue ≤ goal). Gain: P(tissue ≥ goal).
 */
export function probabilityOnGoalSide(mean: number, sd: number, goal: number, lose: boolean): number {
  const z = lose ? (goal - mean) / sdOf(sd) : (mean - goal) / sdOf(sd);
  return standardNormalCdf(z);
}

/**
 * First day the α-quantile of tissue is on the goal side.
 * Loss: μ + Φ^{-1}(α) σ ≤ goal. Gain: μ − Φ^{-1}(α) σ ≥ goal.
 */
function firstCrossing(
  moments: readonly TissueMoment[],
  goal: number,
  lose: boolean,
  zAlpha: number,
): TissueMoment | null {
  for (const m of moments) {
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

export function hittingTimeDistribution(args: {
  originDate: string;
  originTissueKg: number;
  originTissueSd: number;
  tissue: readonly TrajectoryPoint[];
  goalKg: number;
  emitPoint: boolean;
}): HittingTimeDistribution {
  const { originDate, originTissueKg, originTissueSd, tissue, goalKg, emitPoint } = args;
  const lose = originTissueKg >= goalKg;

  const origin: TissueMoment = {
    date: originDate,
    mean: originTissueKg,
    sd: originTissueSd,
    daysAfterOrigin: 0,
  };
  const moments: TissueMoment[] = [
    origin,
    ...tissue.map((p, i) => ({
      date: p.date,
      mean: p.mean,
      sd: p.sd,
      daysAfterOrigin: i + 1,
    })),
  ];

  const last = moments[moments.length - 1] ?? origin;
  const pHorizon = probabilityOnGoalSide(last.mean, last.sd, goalKg, lose);

  const t025 = firstCrossing(moments, goalKg, lose, NORMAL_QUANTILE[0.025]);
  const t10 = firstCrossing(moments, goalKg, lose, NORMAL_QUANTILE[0.1]);
  const t25 = firstCrossing(moments, goalKg, lose, NORMAL_QUANTILE[0.25]);
  const t50 = firstCrossing(moments, goalKg, lose, NORMAL_QUANTILE[0.5]);
  const t75 = firstCrossing(moments, goalKg, lose, NORMAL_QUANTILE[0.75]);
  const t90 = firstCrossing(moments, goalKg, lose, NORMAL_QUANTILE[0.9]);
  const t975 = firstCrossing(moments, goalKg, lose, NORMAL_QUANTILE[0.975]);

  const truncated = t50 === null || t90 === null || t975 === null;
  const point = emitPoint && t50 !== null ? t50 : null;

  return {
    quantity: "tissue",
    pointDays: point ? point.daysAfterOrigin : null,
    pointDate: point ? point.date : null,
    interval50: intervalFrom(t25, t75),
    interval80: intervalFrom(t10, t90),
    interval95: intervalFrom(t025, t975),
    probabilityByHorizon: pHorizon,
    truncated,
  };
}
