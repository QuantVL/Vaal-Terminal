import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeTechnicalConfluence,
  computeATR,
  computeBollingerBands,
  computeEMA,
  computeMACD,
  computeRSI,
  computeSMA,
  findSupportResistance,
} from './technicals';
import { generateSampleXauusdCandles } from '../data/seedData';

test('SMA and EMA produce expected moving averages', () => {
  const vals = [10, 12, 14, 16, 18];
  const sma3 = computeSMA(vals, 3);
  assert.equal(sma3[0], null);
  assert.equal(sma3[1], null);
  assert.equal(sma3[2], 12);
  assert.equal(sma3[4], 16);

  const ema3 = computeEMA(vals, 3);
  assert.equal(ema3[2], 12);
  assert.ok((ema3[4] ?? 0) > 15);
});

test('Bollinger bands, RSI, MACD, ATR and confluence execute cleanly on sample XAU/USD', () => {
  const candles = generateSampleXauusdCandles(120);
  const closes = candles.map((c) => c.close);

  const bb = computeBollingerBands(closes, 20, 2);
  const lastIdx = candles.length - 1;
  assert.ok((bb.upper[lastIdx] ?? 0) > (bb.middle[lastIdx] ?? 0));
  assert.ok((bb.lower[lastIdx] ?? 0) < (bb.middle[lastIdx] ?? 0));

  const rsi = computeRSI(closes, 14);
  assert.ok((rsi[lastIdx] ?? -1) >= 0 && (rsi[lastIdx] ?? 101) <= 100);

  const macd = computeMACD(closes, 12, 26, 9);
  assert.ok(macd.macd[lastIdx] !== null);
  assert.ok(macd.signal[lastIdx] !== null);

  const atr = computeATR(candles, 14);
  assert.ok((atr[lastIdx] ?? 0) > 0);

  const sr = findSupportResistance(candles, 60);
  assert.ok(sr.resistance2 >= sr.resistance1);
  assert.ok(sr.support1 >= sr.support2);

  const conf = analyzeTechnicalConfluence(candles, {
    bias: 'Bearish',
    conviction: 'Moderate',
    headline: 'Test',
    rationale: 'Test',
    dominantDriver: 'Test',
    expectedRangePct: [-1, 0.2],
    timestamp: '2026-12-21T00:00:00Z',
  });
  assert.equal(conf.signals.length, 4);
  assert.equal(conf.lastPrice, 2742.5);
});
