/**
 * Score a baseline fit against independently supplied truth arrays.
 * Does not import the simulator or estimator.
 */
import { meanAbsoluteError, rootMeanSquareError } from "../math.js";
import type { SimulatedSeries } from "../types.js";
import { priorsFromResolved } from "./protocol.js";
import type {
  BaselineFit,
  BaselinePredictor,
  BaselineScore,
  BaselineTruth,
} from "./types.js";

function pairedErrors(
  predicted: readonly (number | null)[],
  truth: readonly number[],
): number[] {
  const n = Math.min(predicted.length, truth.length);
  const errors: number[] = [];
  for (let i = 0; i < n; i += 1) {
    const p = predicted[i];
    const t = truth[i];
    if (p === null || p === undefined || t === undefined) continue;
    errors.push(p - t);
  }
  return errors;
}

function seriesDelta(values: readonly number[]): number | null {
  if (values.length < 2) return null;
  const first = values[0];
  const last = values[values.length - 1];
  if (first === undefined || last === undefined) return null;
  return last - first;
}

export function truthFromSeries(series: SimulatedSeries): BaselineTruth {
  return {
    dates: series.groundTruth.map((d) => d.date),
    scaleKg: series.groundTruth.map((d) => d.scaleWeightKg),
    tissueKg: series.groundTruth.map((d) => d.tissueMassKg),
    trueMaintenanceKcal: series.resolved.trueMaintenanceKcal,
  };
}

export function scoreSeries(series: SimulatedSeries, predictor: BaselinePredictor): BaselineScore {
  const fit = predictor({
    observations: series.observations,
    priors: priorsFromResolved(series.resolved),
  });
  return scoreFit(fit, truthFromSeries(series));
}

export function scoreFit(fit: BaselineFit, truth: BaselineTruth): BaselineScore {
  const predicted = fit.estimates.map((e) => e.estimatedScaleKg);
  const scaleErrors = pairedErrors(predicted, truth.scaleKg);
  const tissueErrors = pairedErrors(predicted, truth.tissueKg);
  const trueScaleDeltaKg = seriesDelta(truth.scaleKg);
  const trueTissueDeltaKg = seriesDelta(truth.tissueKg);
  const predictedDeltaKg = fit.deltaKg;
  const maintenanceAbsErrorKcal =
    fit.impliedMaintenanceKcal === null
      ? null
      : Math.abs(fit.impliedMaintenanceKcal - truth.trueMaintenanceKcal);

  return {
    name: fit.name,
    nPairedScale: scaleErrors.length,
    rmseScaleKg: scaleErrors.length === 0 ? null : rootMeanSquareError(scaleErrors),
    maeScaleKg: scaleErrors.length === 0 ? null : meanAbsoluteError(scaleErrors),
    nPairedTissue: tissueErrors.length,
    rmseTissueKg: tissueErrors.length === 0 ? null : rootMeanSquareError(tissueErrors),
    maeTissueKg: tissueErrors.length === 0 ? null : meanAbsoluteError(tissueErrors),
    predictedDeltaKg,
    trueScaleDeltaKg,
    trueTissueDeltaKg,
    scaleDeltaErrorKg:
      predictedDeltaKg === null || trueScaleDeltaKg === null
        ? null
        : predictedDeltaKg - trueScaleDeltaKg,
    tissueDeltaErrorKg:
      predictedDeltaKg === null || trueTissueDeltaKg === null
        ? null
        : predictedDeltaKg - trueTissueDeltaKg,
    impliedMaintenanceKcal: fit.impliedMaintenanceKcal,
    trueMaintenanceKcal: truth.trueMaintenanceKcal,
    maintenanceAbsErrorKcal,
    identifiability: fit.identifiability,
    reason: fit.reason,
  };
}
