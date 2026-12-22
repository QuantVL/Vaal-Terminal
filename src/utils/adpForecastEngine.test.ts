import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alignSeriesToMonthly,
  applyStationarityTransform,
  computeShiftedRollingZ,
  fitRidge,
  runAdpForecastPipeline,
} from './adpForecastEngine.ts';
import {
  ADP_SERIES_CONFIG,
  DEFAULT_ADP_FORECAST_CONFIG,
  buildInitialAdpDatasets,
} from '../data/adpForecastSeed.ts';

test('alignSeriesToMonthly aggregates daily/weekly observations by mean and last', () => {
  const obs = [
    { date: '2026-01-03', value: 210 },
    { date: '2026-01-10', value: 220 },
    { date: '2026-01-24', value: 230 },
    { date: '2026-02-07', value: 200 },
  ];
  const meanMap = alignSeriesToMonthly(obs, 'mean');
  assert.equal(meanMap.get('2026-01'), 220);
  assert.equal(meanMap.get('2026-02'), 200);

  const lastMap = alignSeriesToMonthly(obs, 'last');
  assert.equal(lastMap.get('2026-01'), 230);
});

test('applyStationarityTransform handles diff, pct_change, and level', () => {
  assert.deepEqual(applyStationarityTransform([100, 110, 121], 'diff'), [null, 10, 11]);
  assert.deepEqual(applyStationarityTransform([100, 110, 121], 'pct_change'), [null, 10, 10]);
  assert.deepEqual(applyStationarityTransform([100, 110, 121], 'level'), [100, 110, 121]);
});

test('computeShiftedRollingZ strictly excludes current observation (no look-ahead)', () => {
  const series = [10, 10, 10, 10, 10, 10, 12];
  // With minPeriods=6, index 6 uses [10,10,10,10,10,10] (std=0 -> z=0) instead of including 12
  const z = computeShiftedRollingZ(series, 36, 6);
  assert.equal(z[5], null);
  assert.equal(z[6], 0);
});

test('fitRidge recovers simple linear trend', () => {
  const X = [[0], [1], [2], [3], [4]];
  const y = [2, 5, 8, 11, 14];
  const model = fitRidge(X, y, 0.001);
  assert.ok(Math.abs(model.intercept - 2) < 0.05);
  assert.ok(Math.abs(model.coefs[0] - 3) < 0.05);
});

test('runAdpForecastPipeline produces finite nowcast, walk-forward metrics, horizons, and signal JSON', () => {
  const datasets = buildInitialAdpDatasets();
  const res = runAdpForecastPipeline(ADP_SERIES_CONFIG, datasets, DEFAULT_ADP_FORECAST_CONFIG, 142);

  assert.equal(res.totalSeriesCount, 13);
  assert.ok(Number.isFinite(res.nowcast.ridgeMom));
  assert.ok(Number.isFinite(res.nowcast.dfmKalmanMom));
  assert.ok(Number.isFinite(res.nowcast.ensembleMom));
  assert.ok(res.nowcast.histErrorStd >= 12);
  assert.ok(['HAWKISH', 'DOVISH', 'NEUTRAL'].includes(res.nowcast.signal));
  assert.equal(res.horizons.length, 4);
  for (const h of res.horizons) {
    assert.ok(h.p10 < h.median && h.median < h.p90, `Expected p10 < median < p90 for ${h.label}`);
  }
  assert.ok(res.latestSignalJson.forecast_horizons['t+1']);
  assert.ok(res.latestSignalJson.forecast_horizons['t+6']);
  assert.ok(res.evaluation.ensembleRmse > 0);
  assert.ok(res.evaluation.evalSampleSize > 0);
});
