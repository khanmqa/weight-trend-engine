import { mae, rmse } from "../../src/index.js";
import type { EstimatorResult, SimulatedSeries } from "../../src/index.js";

export function scoreEstimator(series: SimulatedSeries, result: EstimatorResult) {
  const predScale = result.days.map((d) => d.scaleKg);
  const predTissue = result.days.map((d) => d.tissueKg);
  const trueScale = series.groundTruth.map((d) => d.scaleWeightKg);
  const trueTissue = series.groundTruth.map((d) => d.tissueMassKg);
  const trueTdee = series.resolved.trueMaintenanceKcal;
  return {
    rmseScaleKg: rmse(predScale, trueScale),
    maeScaleKg: mae(predScale, trueScale),
    rmseTissueKg: rmse(predTissue, trueTissue),
    maeTissueKg: mae(predTissue, trueTissue),
    identifiability: result.identifiability.status,
    impliedMaintenanceKcal: result.impliedMaintenanceKcal,
    posteriorTdeeKcal: result.posteriorTdeeKcal,
    maintenanceAbsErrorKcal:
      result.impliedMaintenanceKcal === null
        ? null
        : Math.abs(result.impliedMaintenanceKcal - trueTdee),
    posteriorTdeeAbsErrorKcal: Math.abs(result.posteriorTdeeKcal - trueTdee),
    flags: result.identifiability.flags,
  };
}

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
