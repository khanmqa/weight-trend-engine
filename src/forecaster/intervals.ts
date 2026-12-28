/** Equal-tailed Gaussian intervals. z is Φ^{-1}((1+p)/2). */

export const NORMAL_Z = {
  50: 0.6744897501960817,
  80: 1.2815515655446004,
  95: 1.959963984540054,
} as const;

/** Standard-normal quantiles Φ^{-1}(α) for hitting-time CDFs. */
export const NORMAL_QUANTILE = {
  0.025: -1.959963984540054,
  0.1: -1.2815515655446004,
  0.25: -0.6744897501960817,
  0.5: 0,
  0.75: 0.6744897501960817,
  0.9: 1.2815515655446004,
  0.975: 1.959963984540054,
} as const;

/** Abramowitz & Stegun 7.1.26. */
function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-ax * ax);
  return sign * y;
}

export function standardNormalCdf(z: number): number {
  if (!Number.isFinite(z)) return z > 0 ? 1 : 0;
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

export function gaussianBands(mean: number, sd: number): {
  lo50: number;
  hi50: number;
  lo80: number;
  hi80: number;
  lo95: number;
  hi95: number;
} {
  const s = Math.max(0, sd);
  return {
    lo50: mean - NORMAL_Z[50] * s,
    hi50: mean + NORMAL_Z[50] * s,
    lo80: mean - NORMAL_Z[80] * s,
    hi80: mean + NORMAL_Z[80] * s,
    lo95: mean - NORMAL_Z[95] * s,
    hi95: mean + NORMAL_Z[95] * s,
  };
}
