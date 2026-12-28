import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { identity, invert, multiply, quadForm } from "../../src/estimator/matrix.js";
import { ekfPredict, ekfUpdate } from "../../src/estimator/kalman.js";
import { EKF_NOISE } from "../../src/estimator/noise.js";
import { initialState, observeScale, priorCovariance } from "../../src/estimator/process.js";
import type { ProcessControl } from "../../src/estimator/types.js";

const u: ProcessControl = {
  intakeKcal: 1700,
  intakeQuality: "enough",
  carbGrams: null,
  sodiumMg: 2300,
  tdeePriorKcal: 2200,
  activityFactor: 1.55,
  heightCm: 165,
  ageYears: 35,
  sex: "female",
};

describe("matrix helpers", () => {
  it("inverts identity and a 2×2", () => {
    const i = identity(6);
    const invI = invert(i);
    assert.ok(invI);
    assert.equal(invI[0]?.[0], 1);
    const a = [
      [4, 3],
      [3, 2],
    ];
    const inv = invert(a);
    assert.ok(inv);
    const prod = multiply(a, inv);
    assert.ok(Math.abs((prod[0]?.[0] ?? 0) - 1) < 1e-9);
    assert.ok(Math.abs((prod[1]?.[1] ?? 0) - 1) < 1e-9);
    assert.ok(Math.abs(prod[0]?.[1] ?? 0) < 1e-9);
  });

  it("returns null for a singular matrix", () => {
    assert.equal(
      invert([
        [1, 2],
        [2, 4],
      ]),
      null,
    );
  });
});

describe("ekfPredict / ekfUpdate", () => {
  it("grows random-walk offset variance on predict and shrinks scale variance on a matching update", () => {
    const { x } = initialState(
      { sex: "female", ageYears: 35, heightCm: 165, startWeightKg: 80 },
      1700,
    );
    const P0 = priorCovariance();
    const pred = ekfPredict(x, P0, u, EKF_NOISE);
    const b0 = P0[4]?.[4] ?? 0;
    const bPred = pred.P[4]?.[4] ?? 0;
    assert.ok(bPred > b0, "expenditure offset is a random walk so Q_b adds variance");

    const h = [1, 1, 4, 1, 0, 1];
    const z = observeScale(pred.x);
    const upd = ekfUpdate(pred.x, pred.P, z, EKF_NOISE.rScaleKg);
    const varPred = quadForm(h, pred.P);
    const varUpd = quadForm(h, upd.P);
    assert.ok(varUpd < varPred);
    assert.ok(Math.abs(upd.innovation) < 1e-9);
  });
});
