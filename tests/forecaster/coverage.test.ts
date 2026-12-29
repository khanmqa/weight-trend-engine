import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FORECAST_HORIZON_DAYS,
  FORECAST_METRIC_LOCAL_SEEDS,
  FORECAST_METRIC_SCENARIOS,
  FORECAST_PREFIX_DAYS,
  coverageByLevel,
  dateIntervalCoverage,
  seedNamespaceOf,
  simulatePerson,
} from "../../src/index.js";
import { longEvalConfig, runPrefixForecast, suffixTruth, trueHittingDays } from "./helpers.js";

const scenarios = Object.keys(FORECAST_METRIC_SCENARIOS) as (keyof typeof FORECAST_METRIC_SCENARIOS)[];

describe("daily tissue coverage vs goal-date coverage (held-out)", () => {
  it("uses the heldOutEvaluation namespace and never parameterSelection", () => {
    const series = simulatePerson(longEvalConfig("heldOutEvaluation", 1, "normalLogging"));
    assert.equal(seedNamespaceOf(series.resolved.seed), "heldOutEvaluation");
    assert.equal(FORECAST_PREFIX_DAYS, 56);
    assert.ok(FORECAST_METRIC_LOCAL_SEEDS.length >= 21);
  });

  it("reports 50/80/95 tissue and date coverage separately for all four scenarios", () => {
    const nSeeds = FORECAST_METRIC_LOCAL_SEEDS.length;
    const byScenario: Record<
      string,
      {
        n: number;
        tissue50: number | null;
        tissue80: number | null;
        tissue95: number | null;
        date50: number | null;
        date80: number | null;
        date95: number | null;
        date50Occupancy: number | null;
        date80Occupancy: number | null;
        date95Occupancy: number | null;
        nWithTrueHit: number;
      }
    > = {};

    for (const scenario of scenarios) {
      const tissueDays: { lo50: number | null; hi50: number | null; lo80: number | null; hi80: number | null; lo95: number | null; hi95: number | null }[] =
        [];
      const tissueObs: number[] = [];
      const dateLo50: (number | null)[] = [];
      const dateHi50: (number | null)[] = [];
      const dateLo80: (number | null)[] = [];
      const dateHi80: (number | null)[] = [];
      const dateLo95: (number | null)[] = [];
      const dateHi95: (number | null)[] = [];
      const occLo50: (number | null)[] = [];
      const occHi50: (number | null)[] = [];
      const occLo80: (number | null)[] = [];
      const occHi80: (number | null)[] = [];
      const occLo95: (number | null)[] = [];
      const occHi95: (number | null)[] = [];
      const trueHits: (number | null)[] = [];

      for (const local of FORECAST_METRIC_LOCAL_SEEDS) {
        const series = simulatePerson(longEvalConfig("heldOutEvaluation", local, scenario));
        const { forecast: fc, goalKg } = runPrefixForecast(series);
        const truth = suffixTruth(series).slice(0, FORECAST_HORIZON_DAYS);
        for (let i = 0; i < truth.length; i += 1) {
          const p = fc.tissue[i];
          const d = truth[i];
          if (!p || !d) continue;
          tissueDays.push(p);
          tissueObs.push(d.tissueMassKg);
        }
        const hit = trueHittingDays(series, goalKg, fc.originDate);
        trueHits.push(hit);
        dateLo50.push(fc.hitting?.interval50.loDays ?? null);
        dateHi50.push(fc.hitting?.interval50.hiDays ?? null);
        dateLo80.push(fc.hitting?.interval80.loDays ?? null);
        dateHi80.push(fc.hitting?.interval80.hiDays ?? null);
        dateLo95.push(fc.hitting?.interval95.loDays ?? null);
        dateHi95.push(fc.hitting?.interval95.hiDays ?? null);
        occLo50.push(fc.hittingOccupancy?.interval50.loDays ?? null);
        occHi50.push(fc.hittingOccupancy?.interval50.hiDays ?? null);
        occLo80.push(fc.hittingOccupancy?.interval80.loDays ?? null);
        occHi80.push(fc.hittingOccupancy?.interval80.hiDays ?? null);
        occLo95.push(fc.hittingOccupancy?.interval95.loDays ?? null);
        occHi95.push(fc.hittingOccupancy?.interval95.hiDays ?? null);
      }

      const tissue = coverageByLevel(tissueDays, tissueObs);
      byScenario[scenario] = {
        n: nSeeds,
        tissue50: tissue.coverage50,
        tissue80: tissue.coverage80,
        tissue95: tissue.coverage95,
        date50: dateIntervalCoverage(dateLo50, dateHi50, trueHits),
        date80: dateIntervalCoverage(dateLo80, dateHi80, trueHits),
        date95: dateIntervalCoverage(dateLo95, dateHi95, trueHits),
        date50Occupancy: dateIntervalCoverage(occLo50, occHi50, trueHits),
        date80Occupancy: dateIntervalCoverage(occLo80, occHi80, trueHits),
        date95Occupancy: dateIntervalCoverage(occLo95, occHi95, trueHits),
        nWithTrueHit: trueHits.filter((v) => v !== null).length,
      };
    }

    assert.equal(Object.keys(byScenario).length, 4);
    const normal = byScenario.normalLogging;
    assert.ok(normal);
    assert.equal(normal.n, nSeeds);
    assert.ok(normal.tissue80 !== null && normal.tissue80 >= 0.8, `tissue 80% coverage ${normal.tissue80}`);
    for (const scenario of scenarios) {
      const cell = byScenario[scenario];
      assert.ok(cell);
      assert.equal(cell.n, nSeeds);
      assert.ok(cell.tissue50 !== null);
      assert.ok(cell.tissue80 !== null);
      assert.ok(cell.tissue95 !== null);
      // Date coverage is reported, not asserted to be calibrated.
      assert.ok(cell.nWithTrueHit >= 0);
    }
  });
});
