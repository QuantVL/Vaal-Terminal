import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLaborComposite,
  computeMacroDecision,
  computeMarketProbabilities,
  computeScenarios,
  computeSurprise,
  computeTaylorFedRate,
  computeValidationMetrics,
  computeZScore,
  runMonteCarloSimulation,
} from './quantEngine';
import { INITIAL_ADP_EVENT, INITIAL_HISTORICAL_EVENTS, INITIAL_MACRO_CONTEXT } from '../data/seedData';

test('surprise and standardization math match S_t and Z_t formulas', () => {
  assert.equal(computeSurprise(158, 142), 16);
  assert.equal(computeZScore(158, 142, 32), 0.5);
  assert.equal(computeZScore(114, 142, 28), -1);
});

test('labor composite index normalizes weights cleanly', () => {
  const lci = computeLaborComposite(
    { adpZ: 1.0, claimsZ: 0.5, wagesZ: 0.5, joltsZ: 0.0 },
    { adp: 40, claims: 25, wages: 20, jolts: 15 }
  );
  // (0.4*1 + 0.25*0.5 + 0.2*0.5 + 0) = 0.625
  assert.equal(lci, 0.625);
});

test('taylor rule calculates positive inflation gap and projected path', () => {
  const res = computeTaylorFedRate(INITIAL_MACRO_CONTEXT);
  assert.equal(res.inflationGap, 0.9);
  assert.equal(res.projectedPath.length, 6);
  assert.ok(res.taylorImpliedRate > res.currentMidRate);
});

test('monte carlo simulation returns reproducible stats and probabilities summing near 100%', () => {
  const cfg = {
    paths: 10000,
    volatilityMultiplier: 1,
    laborGoldCorrelation: -0.62,
    regime: 'Hawkish' as const,
    seed: 202701,
    deterministic: true,
  };
  const run1 = runMonteCarloSimulation(INITIAL_ADP_EVENT, 0.5, 0.9, cfg);
  const run2 = runMonteCarloSimulation(INITIAL_ADP_EVENT, 0.5, 0.9, cfg);
  assert.equal(run1.adpMean, run2.adpMean);
  assert.equal(run1.goldMeanPct, run2.goldMeanPct);
  const laborSum = run1.probHotLabor + run1.probInlineLabor + run1.probWeakLabor;
  const goldSum = run1.probBullishGold + run1.probNeutralGold + run1.probBearishGold;
  assert.ok(Math.abs(laborSum - 100) < 0.5);
  assert.ok(Math.abs(goldSum - 100) < 0.5);
  assert.ok(run1.adpP05 < run1.adpP50 && run1.adpP50 < run1.adpP95);

  const probs = computeMarketProbabilities(run1, 'econometrics');
  const scenarios = computeScenarios(probs, INITIAL_ADP_EVENT.forecastChange, INITIAL_ADP_EVENT.surpriseSigma);
  assert.equal(scenarios.length, 3);
  const decision = computeMacroDecision(probs, run1, 0.5, INITIAL_MACRO_CONTEXT);
  assert.ok(['Bullish', 'Neutral', 'Bearish'].includes(decision.bias));
});

test('validation metrics compute bounded Brier score and ROC-AUC', () => {
  const metrics = computeValidationMetrics(INITIAL_HISTORICAL_EVENTS);
  assert.ok(metrics.brierScore >= 0 && metrics.brierScore < 0.3);
  assert.ok(metrics.rocAuc > 0.7 && metrics.rocAuc <= 1.0);
  assert.equal(metrics.calibrationBins.length, 5);
  assert.equal(metrics.eventStudyWindow.length, 11);
});
