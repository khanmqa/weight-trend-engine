/**
 * Open-loop process noise. Diagonal entries match Phase 4 `EKF_NOISE`
 * (docs/phase4-estimator.md). They are a priori, not a held-out fit.
 *
 * `qOpenLoop*` is extra daily SD applied only during forecast (no scale
 * updates). Filter Q is a one-step residual; Hall vs true TEE walk/adaptation
 * accumulates in open loop. Chosen on the development namespace, then locked
 * before held-out coverage claims.
 */
export const FORECAST_NOISE = {
  qFatKg: 0.008,
  qLeanKg: 0.005,
  qGlycogenKg: 0.05,
  qWaterKg: 0.14,
  qOffsetKcal: 30,
  qBiasKg: 0.008,
  /**
   * Extra fat/lean SD, kg/day, added in quadrature on every forecast step.
   * Filter Q is a one-step residual; open-loop Hall vs TEE walk/adaptation
   * accumulates. Locked from the development namespace before held-out claims.
   */
  qOpenLoopFatKg: 0.025,
  qOpenLoopLeanKg: 0.015,
  /** Extra offset walk when maintenance was not identifiable. */
  qOffsetKcalInsufficient: 80,
  /** Multiply initial P when identifiability.status is insufficient. */
  insufficientCovarianceScale: 2,
  /** Wide tissue SD (kg) when P is ill-conditioned / unusable. */
  unusableTissueSdKg: 3,
  unusableScaleSdKg: 3.5,
} as const;

export type ForecastNoise = typeof FORECAST_NOISE;
