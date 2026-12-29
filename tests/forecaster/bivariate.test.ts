import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bivariateNormalCdf, standardNormalCdf } from "../../src/index.js";

describe("bivariate normal CDF (deterministic)", () => {
  it("factors when ρ = 0", () => {
    const h = 0.3;
    const k = -0.2;
    const got = bivariateNormalCdf(h, k, 0);
    const want = standardNormalCdf(h) * standardNormalCdf(k);
    assert.ok(Math.abs(got - want) < 1e-9);
  });

  it("matches Φ(min(h,k)) at ρ = 1 and the negative-correlation limit at ρ = −1", () => {
    assert.ok(Math.abs(bivariateNormalCdf(0.4, 1.1, 1) - standardNormalCdf(0.4)) < 1e-12);
    const neg = bivariateNormalCdf(0.5, 0.5, -1);
    const want = standardNormalCdf(0.5) + standardNormalCdf(0.5) - 1;
    assert.ok(Math.abs(neg - want) < 1e-12);
  });

  it("matches the closed form Φ₂(0,0,ρ) = 1/4 + arcsin(ρ)/(2π)", () => {
    const rho = 0.5;
    const want = 0.25 + Math.asin(rho) / (2 * Math.PI);
    const got = bivariateNormalCdf(0, 0, rho);
    assert.ok(Math.abs(got - want) < 2e-4, `got ${got} want ${want}`);
  });

  it("is deterministic", () => {
    const a = bivariateNormalCdf(-0.2, 0.7, 0.4);
    const b = bivariateNormalCdf(-0.2, 0.7, 0.4);
    assert.equal(a, b);
  });
});
