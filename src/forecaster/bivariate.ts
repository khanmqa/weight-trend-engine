/**
 * Deterministic standard bivariate normal CDF. No RNG.
 *
 * Φ₂(h, k, ρ) = P(Z₁ ≤ h, Z₂ ≤ k) for (Z₁, Z₂) ~ N(0, [[1,ρ],[ρ,1]]).
 * Uses the Drezner 1-D integral plus Gauss–Legendre quadrature, with
 * closed limits at |ρ| → 1.
 */
import { standardNormalCdf } from "./intervals.js";

const INV_2PI = 1 / (2 * Math.PI);

/** 8-point Gauss–Legendre abscissae on (0, 1] and matching weights. Positive half of [-1,1]. */
const GL8_X = [
  0.1834346424956498, 0.525532409916329, 0.7966664774136267, 0.9602898564975363,
] as const;
const GL8_W = [
  0.362683783378362, 0.3137066458778873, 0.2223810344533745, 0.1012285362903763,
] as const;

function clampRho(rho: number): number {
  if (!Number.isFinite(rho)) return 0;
  if (rho > 1) return 1;
  if (rho < -1) return -1;
  return rho;
}

function integrand(h: number, k: number, r: number): number {
  const omr2 = 1 - r * r;
  if (omr2 <= 1e-16) return 0;
  const quad = (h * h + k * k - 2 * h * k * r) / (2 * omr2);
  return Math.exp(-quad) / Math.sqrt(omr2);
}

function integrateDrezner(h: number, k: number, rho: number): number {
  // ∫_0^ρ g(r) dr via GL on [-1,1] mapped to [0, ρ].
  const half = rho / 2;
  const mid = rho / 2;
  let s = 0;
  for (let i = 0; i < GL8_X.length; i += 1) {
    const x = GL8_X[i] ?? 0;
    const w = GL8_W[i] ?? 0;
    s += w * integrand(h, k, mid + half * x);
    s += w * integrand(h, k, mid - half * x);
  }
  return half * s;
}

/**
 * P(Z₁ ≤ h, Z₂ ≤ k). Deterministic.
 */
export function bivariateNormalCdf(h: number, k: number, rho: number): number {
  if (!Number.isFinite(h) && !Number.isFinite(k)) {
    if (h > 0 && k > 0) return 1;
    return 0;
  }
  if (!Number.isFinite(h)) return h > 0 ? standardNormalCdf(k) : 0;
  if (!Number.isFinite(k)) return k > 0 ? standardNormalCdf(h) : 0;

  const r = clampRho(rho);
  if (Math.abs(r) < 1e-15) return standardNormalCdf(h) * standardNormalCdf(k);
  if (r >= 0.999) return standardNormalCdf(Math.min(h, k));
  if (r <= -0.999) {
    const sum = standardNormalCdf(h) + standardNormalCdf(k) - 1;
    return sum > 0 ? sum : 0;
  }

  const product = standardNormalCdf(h) * standardNormalCdf(k);
  const integral = integrateDrezner(h, k, r);
  const value = product + INV_2PI * integral;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

/**
 * P(Z₁ > c₁, Z₂ > c₂) = Φ₂(−c₁, −c₂, ρ).
 */
export function bivariateNormalSurvival(c1: number, c2: number, rho: number): number {
  return bivariateNormalCdf(-c1, -c2, rho);
}
