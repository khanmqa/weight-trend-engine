import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  estimate,
  forecast,
  gaussianBands,
  hittingTimeDistribution,
  posteriorFromEstimate,
  simulatePerson,
} from "../../src/index.js";
import { longEvalConfig, priorsOf, runPrefixForecast } from "./helpers.js";
import type { TrajectoryPoint } from "../../src/index.js";

describe("tissue hitting times", () => {
  it("uses tissue, not scale, as the goal quantity", () => {
    const series = simulatePerson(longEvalConfig("heldOutEvaluation", 1, "normalLogging"));
    const { forecast: fc, goalKg } = runPrefixForecast(series);
    assert.ok(fc.hitting);
    assert.equal(fc.hitting.quantity, "tissue");
    const lastTissue = fc.tissue[fc.tissue.length - 1];
    const lastScale = fc.scale[fc.scale.length - 1];
    assert.ok(lastTissue && lastScale);
    assert.ok(lastScale.mean - lastTissue.mean > 0.3);
    assert.ok(goalKg < lastScale.mean || fc.hitting.pointDays !== null || fc.hitting.truncated);
  });

  it("emits 50/80/95 date intervals nested when identifiable", () => {
    const series = simulatePerson(longEvalConfig("heldOutEvaluation", 2, "normalLogging"));
    const { forecast: fc } = runPrefixForecast(series);
    assert.equal(fc.identifiable, true);
    assert.ok(fc.hitting);
    assert.notEqual(fc.hitting.pointDays, null);
    const i50 = fc.hitting.interval50;
    const i80 = fc.hitting.interval80;
    const i95 = fc.hitting.interval95;
    assert.ok(i50.loDays !== null);
    assert.ok(i80.loDays !== null);
    assert.ok(i95.loDays !== null);
    assert.ok((i95.loDays ?? 0) <= (i80.loDays ?? 0));
    assert.ok((i80.loDays ?? 0) <= (i50.loDays ?? 0));
    if (i50.hiDays !== null && i80.hiDays !== null) {
      assert.ok(i50.hiDays <= i80.hiDays);
    }
    if (i80.hiDays !== null && i95.hiDays !== null) {
      assert.ok(i80.hiDays <= i95.hiDays);
    }
    if (i80.hiDays === null || i95.hiDays === null) {
      assert.equal(fc.hitting.truncated, true);
    }
  });

  it("never emits a point date without intervals", () => {
    const series = simulatePerson(longEvalConfig("heldOutEvaluation", 1, "normalLogging"));
    const { forecast: fc } = runPrefixForecast(series);
    assert.ok(fc.hitting);
    if (fc.hitting.pointDate !== null) {
      assert.ok(fc.hitting.interval80.loDate !== null || fc.hitting.interval80.hiDate !== null);
    }
  });

  it("hits day 0 when tissue is already at the goal", () => {
    const series = simulatePerson(longEvalConfig("development", 1, "normalLogging"));
    const result = estimate(series.observations.slice(0, 56), priorsOf(series));
    const posterior = posteriorFromEstimate(result, priorsOf(series));
    const last = result.days[result.days.length - 1];
    assert.ok(last);
    const fc = forecast(posterior, {
      horizonDays: 14,
      dailyIntakeKcal: 1700,
      goalKg: last.tissueKg,
    });
    assert.ok(fc.hitting);
    assert.equal(fc.hitting.pointDays, 0);
    assert.equal(fc.hitting.pointDate, posterior.date);
  });

  it("gaussian bands match 50/80/95 z-widths", () => {
    const b = gaussianBands(10, 2);
    assert.ok(Math.abs(b.hi80 - 10 - 1.2815515655446004 * 2) < 1e-12);
    assert.ok(Math.abs(10 - b.lo50 - 0.6744897501960817 * 2) < 1e-12);
  });

  it("labels hitting as a Markov first-passage approximation, with occupancy alongside", () => {
    const series = simulatePerson(longEvalConfig("heldOutEvaluation", 1, "normalLogging"));
    const { forecast: fc } = runPrefixForecast(series);
    assert.equal(fc.hitting?.method, "markovFirstPassage");
    assert.equal(fc.hittingOccupancy?.method, "marginalOccupancy");
    assert.ok(fc.hitting);
    assert.ok(fc.hittingOccupancy);
  });

  it("does not treat occupancy as first-passage when days are independent", () => {
    const sd = 8 / 2.053748910631823; // Φ(c)≈0.02 for mean 80, goal 72
    const tissue: TrajectoryPoint[] = [];
    for (let i = 1; i <= 80; i += 1) {
      const date = `2024-01-${String(i + 1).padStart(2, "0")}`;
      tissue.push({ date, mean: 80, sd, ...gaussianBands(80, sd) });
    }
    const rho0 = Array.from({ length: 80 }, () => 0);
    const occupancy = hittingTimeDistribution({
      originDate: "2024-01-01",
      originTissueKg: 80,
      originTissueSd: sd,
      tissue,
      goalKg: 72,
      emitPoint: true,
      method: "marginalOccupancy",
      lag1Rho: rho0,
    });
    const markov = hittingTimeDistribution({
      originDate: "2024-01-01",
      originTissueKg: 80,
      originTissueSd: sd,
      tissue,
      goalKg: 72,
      emitPoint: true,
      method: "markovFirstPassage",
      lag1Rho: rho0,
    });
    assert.equal(occupancy.method, "marginalOccupancy");
    assert.equal(occupancy.truncated, true);
    assert.equal(occupancy.pointDays, null);
    assert.equal(markov.method, "markovFirstPassage");
    assert.notEqual(markov.pointDays, null);
    assert.ok((markov.pointDays ?? 0) > 20);
    assert.ok((markov.probabilityByHorizon ?? 0) > (occupancy.probabilityByHorizon ?? 0) + 0.3);
  });
});
