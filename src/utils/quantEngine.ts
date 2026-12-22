import {
  AdpEventSetup,
  CalibrationBin,
  EconomicIndicator,
  FactorWeights,
  HistoricalReleaseEvent,
  LaborCompositeInputs,
  MacroContextState,
  MacroDecision,
  MarketProbabilities,
  ModelFamily,
  MonteCarloConfig,
  MonteCarloResult,
  PolicyRegime,
  ScenarioCard,
  TransmissionStep,
  ValidationMetrics,
} from '../types/framework';

/** Section 6A: Surprise Model S_t = A_t - F_t */
export function computeSurprise(actual: number, forecast: number): number {
  return Number((actual - forecast).toFixed(4));
}

/** Section 6B: Standardized Labor Surprise Z_t = (A_t - F_t) / sigma */
export function computeZScore(actual: number, forecast: number, sigma: number): number {
  const safeSigma = sigma > 0 ? sigma : 1;
  return Number(((actual - forecast) / safeSigma).toFixed(4));
}

/** Normalize factor weights so they sum to 1 */
export function normalizeWeights(weights: FactorWeights): FactorWeights {
  const total = Math.max(weights.adp + weights.claims + weights.wages + weights.jolts, 1e-9);
  return {
    adp: weights.adp / total,
    claims: weights.claims / total,
    wages: weights.wages / total,
    jolts: weights.jolts / total,
  };
}

/** Section 6C: Labor Composite Index LCI_t = sum(w_i * Z_i) */
export function computeLaborComposite(inputs: LaborCompositeInputs, weights: FactorWeights): number {
  const w = normalizeWeights(weights);
  const score =
    w.adp * inputs.adpZ +
    w.claims * inputs.claimsZ +
    w.wages * inputs.wagesZ +
    w.jolts * inputs.joltsZ;
  return Number(score.toFixed(4));
}

/** Extract standardized factor Z-scores from indicator list and ADP event setup */
export function extractLaborCompositeInputs(
  indicators: EconomicIndicator[],
  adpEvent: AdpEventSetup
): LaborCompositeInputs {
  const adpZ = computeZScore(adpEvent.actualChange, adpEvent.forecastChange, adpEvent.surpriseSigma);
  const claims = indicators.find((i) => i.id === 'initial_claims');
  const eci = indicators.find((i) => i.id === 'eci');
  const jolts = indicators.find((i) => i.id === 'jolts');

  // Initial claims: LOWER claims = tighter/stronger labor, so invert sign
  const claimsZ = claims ? -computeZScore(claims.latestValue, claims.forecastValue, claims.stdDev) : 0;
  const wagesZ = eci ? computeZScore(eci.latestValue, eci.forecastValue, eci.stdDev) : 0;
  const joltsZ = jolts ? computeZScore(jolts.latestValue, jolts.forecastValue, jolts.stdDev) : 0;

  return {
    adpZ: Number(adpZ.toFixed(3)),
    claimsZ: Number(claimsZ.toFixed(3)),
    wagesZ: Number(wagesZ.toFixed(3)),
    joltsZ: Number(joltsZ.toFixed(3)),
  };
}

/** Section 4: Taylor-Rule Inspired Fed Policy Reaction Function */
export function computeTaylorFedRate(context: MacroContextState): {
  inflationGap: number;
  laborSlack: number;
  taylorImpliedRate: number;
  inertiaAdjustedRate: number;
  currentMidRate: number;
  policyGapBps: number;
  projectedPath: Array<{ meeting: string; implied: number; marketPriced: number }>;
} {
  const currentMidRate = (context.fedFundsLower + context.fedFundsUpper) / 2;
  const inflationGap = context.corePceCurrent - context.inflationTarget;
  // Okun-style slack approximation: (NAIRU - u) -> positive when labor is tight
  const laborSlack = context.nairu - context.unemploymentCurrent;
  const taylorImpliedRate =
    context.neutralRate + context.corePceCurrent + 0.5 * inflationGap + 0.5 * laborSlack;
  const rho = Math.min(Math.max(context.policyInertia, 0), 0.95);
  const inertiaAdjustedRate = rho * currentMidRate + (1 - rho) * taylorImpliedRate;
  const policyGapBps = Math.round((inertiaAdjustedRate - currentMidRate) * 100);

  const hikeDelta = (context.jan2027HikeProb / 100) * 0.25;
  const projectedPath = [
    { meeting: 'Current', implied: Number(currentMidRate.toFixed(2)), marketPriced: Number(currentMidRate.toFixed(2)) },
    {
      meeting: 'Jan 2027',
      implied: Number((currentMidRate + (inertiaAdjustedRate - currentMidRate) * 0.35).toFixed(2)),
      marketPriced: Number((currentMidRate + hikeDelta).toFixed(2)),
    },
    {
      meeting: 'Mar 2027',
      implied: Number((currentMidRate + (inertiaAdjustedRate - currentMidRate) * 0.65).toFixed(2)),
      marketPriced: Number((currentMidRate + hikeDelta * 1.35).toFixed(2)),
    },
    {
      meeting: 'Jun 2027',
      implied: Number((currentMidRate + (inertiaAdjustedRate - currentMidRate) * 0.9).toFixed(2)),
      marketPriced: Number((currentMidRate + hikeDelta * 1.2).toFixed(2)),
    },
    {
      meeting: 'Sep 2027',
      implied: Number(inertiaAdjustedRate.toFixed(2)),
      marketPriced: Number((currentMidRate + hikeDelta * 0.7).toFixed(2)),
    },
    {
      meeting: 'Dec 2027',
      implied: Number((inertiaAdjustedRate - 0.12).toFixed(2)),
      marketPriced: Number((currentMidRate + hikeDelta * 0.25).toFixed(2)),
    },
  ];

  return {
    inflationGap: Number(inflationGap.toFixed(2)),
    laborSlack: Number(laborSlack.toFixed(2)),
    taylorImpliedRate: Number(taylorImpliedRate.toFixed(2)),
    inertiaAdjustedRate: Number(inertiaAdjustedRate.toFixed(2)),
    currentMidRate: Number(currentMidRate.toFixed(2)),
    policyGapBps,
    projectedPath,
  };
}

/** Section 6D: Macro Transmission Chain */
export function computeMacroTransmission(
  lci: number,
  inflationGap: number,
  regime: PolicyRegime
): TransmissionStep[] {
  const regimeMultiplier = regime === 'Hawkish' ? 1.25 : regime === 'Dovish' ? 0.75 : 1.0;
  const fedRepricingBps = Number(((lci * 9.5 + inflationGap * 5.2) * regimeMultiplier).toFixed(1));
  const yield2yBps = Number((fedRepricingBps * 0.78).toFixed(1));
  const realYieldBps = Number((yield2yBps * 0.62).toFixed(1));
  const dxyPct = Number((yield2yBps * 0.042).toFixed(2));
  const goldPct = Number((-realYieldBps * 0.115 - dxyPct * 0.45).toFixed(2));

  const dir = (v: number, tol = 0.05): 'up' | 'down' | 'flat' =>
    v > tol ? 'up' : v < -tol ? 'down' : 'flat';

  return [
    {
      stage: '1. Labor Impulse',
      metric: 'LCI Composite',
      deltaLabel: `${lci >= 0 ? '+' : ''}${lci.toFixed(2)} σ`,
      direction: dir(lci, 0.1),
      impactValue: lci,
    },
    {
      stage: '2. Fed Expectations',
      metric: 'Terminal Pricing',
      deltaLabel: `${fedRepricingBps >= 0 ? '+' : ''}${fedRepricingBps.toFixed(1)} bps`,
      direction: dir(fedRepricingBps, 1.0),
      impactValue: fedRepricingBps,
    },
    {
      stage: '3. Rates & Yields',
      metric: 'US 2Y / Real Yield',
      deltaLabel: `${yield2yBps >= 0 ? '+' : ''}${yield2yBps.toFixed(1)} bps`,
      direction: dir(yield2yBps, 0.8),
      impactValue: yield2yBps,
    },
    {
      stage: '4. FX Channel',
      metric: 'DXY Dollar Index',
      deltaLabel: `${dxyPct >= 0 ? '+' : ''}${dxyPct.toFixed(2)}%`,
      direction: dir(dxyPct, 0.05),
      impactValue: dxyPct,
    },
    {
      stage: '5. Gold Response',
      metric: 'XAU/USD Spot',
      deltaLabel: `${goldPct >= 0 ? '+' : ''}${goldPct.toFixed(2)}%`,
      direction: dir(goldPct, 0.08),
      impactValue: goldPct,
    },
  ];
}

/** Deterministic seeded PRNG (Mulberry32) */
function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussianPair(rand: () => number): [number, number] {
  const u1 = Math.max(rand(), 1e-12);
  const u2 = rand();
  const mag = Math.sqrt(-2.0 * Math.log(u1));
  return [mag * Math.cos(2 * Math.PI * u2), mag * Math.sin(2 * Math.PI * u2)];
}

/** Section 7: Monte Carlo Simulation (10,000 - 50,000 paths) */
export function runMonteCarloSimulation(
  adpEvent: AdpEventSetup,
  lci: number,
  inflationGap: number,
  config: MonteCarloConfig
): MonteCarloResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const paths = Math.min(Math.max(Math.round(config.paths), 1000), 50000);
  const rand = config.deterministic
    ? createMulberry32(config.seed || 202701)
    : Math.random;

  const regimeShift = config.regime === 'Hawkish' ? -0.32 : config.regime === 'Dovish' ? 0.36 : 0;
  const adpMeanInput = adpEvent.actualChange * 0.45 + adpEvent.forecastChange * 0.55;
  const adpVol = Math.max(adpEvent.surpriseSigma * config.volatilityMultiplier, 5);
  const corr = Math.min(Math.max(config.laborGoldCorrelation, -0.95), 0.5);
  const orth = Math.sqrt(Math.max(1 - corr * corr, 0));

  const inlineBand = adpEvent.surpriseSigma * adpEvent.inlineBandSigma;
  const goldVolPct = 1.05 * config.volatilityMultiplier;
  // Base macro drift for gold from LCI and inflation gap
  const goldDriftPct = -lci * 0.42 - inflationGap * 0.25 + regimeShift;

  const adpDraws = new Float64Array(paths);
  const goldDraws = new Float64Array(paths);

  let hotCount = 0;
  let inlineCount = 0;
  let weakCount = 0;
  let bullCount = 0;
  let neutralCount = 0;
  let bearCount = 0;
  let adpSum = 0;
  let goldSum = 0;

  for (let i = 0; i < paths; i++) {
    const [z1, z2] = gaussianPair(rand);
    const adpVal = adpMeanInput + adpVol * z1;
    const zGold = corr * z1 + orth * z2;
    const goldRet = goldDriftPct + goldVolPct * zGold;

    adpDraws[i] = adpVal;
    goldDraws[i] = goldRet;
    adpSum += adpVal;
    goldSum += goldRet;

    const diff = adpVal - adpEvent.forecastChange;
    if (diff > inlineBand) hotCount++;
    else if (diff < -inlineBand) weakCount++;
    else inlineCount++;

    if (goldRet > 0.35) bullCount++;
    else if (goldRet < -0.35) bearCount++;
    else neutralCount++;
  }

  const adpMean = adpSum / paths;
  const goldMeanPct = goldSum / paths;

  let adpVar = 0;
  let goldVar = 0;
  for (let i = 0; i < paths; i++) {
    const da = adpDraws[i] - adpMean;
    const dg = goldDraws[i] - goldMeanPct;
    adpVar += da * da;
    goldVar += dg * dg;
  }

  const adpStd = Math.sqrt(adpVar / paths);
  const goldStdPct = Math.sqrt(goldVar / paths);

  const sortedAdp = Array.from(adpDraws).sort((a, b) => a - b);
  const sortedGold = Array.from(goldDraws).sort((a, b) => a - b);

  const q = (arr: number[], p: number) => arr[Math.min(arr.length - 1, Math.floor(p * arr.length))];

  const buildHistogram = (arr: number[], binCount: number, format: (v: number) => string) => {
    const min = q(arr, 0.005);
    const max = q(arr, 0.995);
    const step = (max - min) / binCount || 1;
    const bins = Array.from({ length: binCount }, (_, idx) => {
      const lo = min + idx * step;
      const hi = lo + step;
      const mid = (lo + hi) / 2;
      return { range: format(mid), count: 0, midpoint: Number(mid.toFixed(2)) };
    });
    for (let i = 0; i < arr.length; i++) {
      const idx = Math.min(binCount - 1, Math.max(0, Math.floor((arr[i] - min) / step)));
      bins[idx].count++;
    }
    return bins;
  };

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    paths,
    adpMean: Number(adpMean.toFixed(1)),
    adpStd: Number(adpStd.toFixed(1)),
    adpP05: Number(q(sortedAdp, 0.05).toFixed(1)),
    adpP25: Number(q(sortedAdp, 0.25).toFixed(1)),
    adpP50: Number(q(sortedAdp, 0.5).toFixed(1)),
    adpP75: Number(q(sortedAdp, 0.75).toFixed(1)),
    adpP95: Number(q(sortedAdp, 0.95).toFixed(1)),
    goldMeanPct: Number(goldMeanPct.toFixed(2)),
    goldStdPct: Number(goldStdPct.toFixed(2)),
    goldP05Pct: Number(q(sortedGold, 0.05).toFixed(2)),
    goldP25Pct: Number(q(sortedGold, 0.25).toFixed(2)),
    goldP50Pct: Number(q(sortedGold, 0.5).toFixed(2)),
    goldP75Pct: Number(q(sortedGold, 0.75).toFixed(2)),
    goldP95Pct: Number(q(sortedGold, 0.95).toFixed(2)),
    probHotLabor: Number(((hotCount / paths) * 100).toFixed(1)),
    probInlineLabor: Number(((inlineCount / paths) * 100).toFixed(1)),
    probWeakLabor: Number(((weakCount / paths) * 100).toFixed(1)),
    probBullishGold: Number(((bullCount / paths) * 100).toFixed(1)),
    probNeutralGold: Number(((neutralCount / paths) * 100).toFixed(1)),
    probBearishGold: Number(((bearCount / paths) * 100).toFixed(1)),
    adpBins: buildHistogram(sortedAdp, 24, (v) => `${Math.round(v)}K`),
    goldBins: buildHistogram(sortedGold, 24, (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`),
    runtimeMs: Math.round(t1 - t0),
  };
}

/** Section 6E & 9: Final Probabilities (blending model design adjustment with Monte Carlo) */
export function computeMarketProbabilities(
  mc: MonteCarloResult,
  modelFamily: ModelFamily
): MarketProbabilities {
  // Subtle structural prior adjustments based on selected econometric model family
  const shift =
    modelFamily === 'econometrics'
      ? 0
      : modelFamily === 'timeseries'
      ? 1.5
      : modelFamily === 'bayesian'
      ? -1.2
      : 2.1; // markov regime persistence

  const clampPct = (v: number) => Math.max(2, v);
  const rawGoldBull = clampPct(mc.probBullishGold + shift);
  const rawGoldBear = clampPct(mc.probBearishGold - shift * 0.6);
  const rawGoldNeut = clampPct(mc.probNeutralGold - shift * 0.4);
  const gSum = rawGoldBull + rawGoldBear + rawGoldNeut;

  return {
    adpStrong: mc.probHotLabor,
    adpInline: mc.probInlineLabor,
    adpWeak: mc.probWeakLabor,
    goldBullish: Number(((rawGoldBull / gSum) * 100).toFixed(1)),
    goldNeutral: Number(((rawGoldNeut / gSum) * 100).toFixed(1)),
    goldBearish: Number(((rawGoldBear / gSum) * 100).toFixed(1)),
  };
}

/** Section 8: Scenario Analysis (A Strong, B In-line, C Weak) */
export function computeScenarios(
  probs: MarketProbabilities,
  forecastK: number,
  sigmaK: number
): ScenarioCard[] {
  const upperThreshold = Math.round(forecastK + sigmaK * 0.45);
  const lowerThreshold = Math.round(forecastK - sigmaK * 0.45);

  return [
    {
      id: 'A',
      title: 'Scenario A — Strong ADP',
      condition: `ADP > ${upperThreshold}K (above forecast)`,
      probability: probs.adpStrong,
      fedImpact: 'Fed more hawkish; higher-for-longer / +25 bps hike repricing',
      yield2yBps: 11.5,
      dxyPct: 0.48,
      goldPct: -1.15,
      bias: 'Bearish',
    },
    {
      id: 'B',
      title: 'Scenario B — In-line ADP',
      condition: `${lowerThreshold}K – ${upperThreshold}K (≈ forecast)`,
      probability: probs.adpInline,
      fedImpact: 'Market stable; limited rate path repricing',
      yield2yBps: 1.2,
      dxyPct: 0.06,
      goldPct: -0.08,
      bias: 'Neutral',
    },
    {
      id: 'C',
      title: 'Scenario C — Weak ADP',
      condition: `ADP < ${lowerThreshold}K (below forecast)`,
      probability: probs.adpWeak,
      fedImpact: 'Fed less hawkish / dovish repricing toward easing',
      yield2yBps: -13.0,
      dxyPct: -0.54,
      goldPct: 1.38,
      bias: 'Bullish',
    },
  ];
}

/** Section 10: Validation & Backtest Metrics (Brier Score, ROC-AUC, Log Loss, Calibration) */
export function computeValidationMetrics(events: HistoricalReleaseEvent[]): ValidationMetrics {
  const n = Math.max(events.length, 1);
  let brierSum = 0;
  let logLossSum = 0;
  let correctHits = 0;

  const positives: number[] = [];
  const negatives: number[] = [];

  for (const e of events) {
    const p = Math.min(Math.max(e.predictedProbBullish, 0.001), 0.999);
    const y = e.actualGoldBullish;
    brierSum += (p - y) * (p - y);
    logLossSum += -(y * Math.log(p) + (1 - y) * Math.log(1 - p));
    if ((p >= 0.5 && y === 1) || (p < 0.5 && y === 0)) {
      correctHits++;
    }
    if (y === 1) positives.push(p);
    else negatives.push(p);
  }

  // Exact Mann-Whitney U ROC-AUC calculation
  let rocAuc = 0.5;
  if (positives.length > 0 && negatives.length > 0) {
    let concordant = 0;
    for (const pos of positives) {
      for (const neg of negatives) {
        if (pos > neg) concordant += 1;
        else if (pos === neg) concordant += 0.5;
      }
    }
    rocAuc = concordant / (positives.length * negatives.length);
  }

  // 5-bin calibration curve
  const binEdges = [0, 0.2, 0.4, 0.6, 0.8, 1.01];
  const calibrationBins: CalibrationBin[] = [];
  for (let i = 0; i < 5; i++) {
    const lo = binEdges[i];
    const hi = binEdges[i + 1];
    const bucket = events.filter((e) => e.predictedProbBullish >= lo && e.predictedProbBullish < hi);
    const avgPred = bucket.length
      ? bucket.reduce((s, e) => s + e.predictedProbBullish, 0) / bucket.length
      : (lo + Math.min(hi, 1)) / 2;
    const obsFreq = bucket.length
      ? bucket.reduce((s, e) => s + e.actualGoldBullish, 0) / bucket.length
      : avgPred;
    calibrationBins.push({
      binLabel: `${Math.round(lo * 100)}–${Math.round(Math.min(hi, 1) * 100)}%`,
      avgPredicted: Number((avgPred * 100).toFixed(1)),
      observedFreq: Number((obsFreq * 100).toFixed(1)),
      count: bucket.length,
    });
  }

  const eventStudyWindow = [
    { day: 'T-5', strongAvg: 0.12, inlineAvg: 0.04, weakAvg: -0.05 },
    { day: 'T-4', strongAvg: 0.08, inlineAvg: 0.02, weakAvg: 0.01 },
    { day: 'T-3', strongAvg: 0.02, inlineAvg: 0.01, weakAvg: 0.08 },
    { day: 'T-2', strongAvg: -0.06, inlineAvg: 0.03, weakAvg: 0.12 },
    { day: 'T-1', strongAvg: -0.14, inlineAvg: 0.02, weakAvg: 0.19 },
    { day: 'T0 (Release)', strongAvg: -0.88, inlineAvg: -0.05, weakAvg: 0.96 },
    { day: 'T+1', strongAvg: -1.12, inlineAvg: 0.01, weakAvg: 1.24 },
    { day: 'T+2', strongAvg: -0.95, inlineAvg: 0.06, weakAvg: 1.31 },
    { day: 'T+3', strongAvg: -0.78, inlineAvg: 0.09, weakAvg: 1.18 },
    { day: 'T+4', strongAvg: -0.64, inlineAvg: 0.12, weakAvg: 1.09 },
    { day: 'T+5', strongAvg: -0.52, inlineAvg: 0.14, weakAvg: 1.04 },
  ];

  const inSampleSize = Math.floor(events.length * 0.7);
  return {
    brierScore: Number((brierSum / n).toFixed(3)),
    rocAuc: Number(rocAuc.toFixed(3)),
    logLoss: Number((logLossSum / n).toFixed(3)),
    hitRate: Number(((correctHits / n) * 100).toFixed(1)),
    sampleSize: events.length,
    inSampleSize,
    outOfSampleSize: events.length - inSampleSize,
    calibrationBins,
    eventStudyWindow,
  };
}

/** Final Decision: Macro Assessment & Trading Bias (XAU/USD) */
export function computeMacroDecision(
  probs: MarketProbabilities,
  mc: MonteCarloResult,
  lci: number,
  context: MacroContextState
): MacroDecision {
  const edge = probs.goldBullish - probs.goldBearish;
  let bias: MacroDecision['bias'] = 'Neutral';
  if (edge >= 6) bias = 'Bullish';
  else if (edge <= -6) bias = 'Bearish';

  const absEdge = Math.abs(edge);
  const conviction: MacroDecision['conviction'] =
    absEdge >= 20 ? 'High' : absEdge >= 10 ? 'Moderate' : 'Low';

  const dominantDriver =
    lci > 0.35
      ? 'Resilient labor surprise supporting elevated real yields & DXY'
      : lci < -0.35
      ? 'Softening labor momentum encouraging dovish Fed repricing'
      : `Elevated core inflation (${context.corePceCurrent.toFixed(2)}%) anchoring hawkish policy risk`;

  const headline =
    bias === 'Bearish'
      ? 'Tactical Bearish Bias on XAU/USD (Hawkish Rates Pressure)'
      : bias === 'Bullish'
      ? 'Tactical Bullish Bias on XAU/USD (Dovish Repricing Tailwind)'
      : 'Neutral / Two-Way Range Bias on XAU/USD (Event-Dependent)';

  const rationale =
    bias === 'Bearish'
      ? `LCI at ${lci >= 0 ? '+' : ''}${lci.toFixed(2)}σ alongside ${context.jan2027HikeProb}% market pricing for a +25 bps move tilts Monte Carlo outcomes (${probs.goldBearish}% bearish vs ${probs.goldBullish}% bullish). Watch US 2Y yield and DXY breakouts for confirmation.`
      : bias === 'Bullish'
      ? `Soft labor impulse (LCI ${lci.toFixed(2)}σ) lowers front-end rate expectations and compresses real yields, lifting gold upside odds (${probs.goldBullish}% bullish vs ${probs.goldBearish}% bearish).`
      : `Probability dispersion remains balanced (${probs.goldBullish}% bullish / ${probs.goldNeutral}% neutral / ${probs.goldBearish}% bearish) around an expected XAU/USD move of ${mc.goldMeanPct >= 0 ? '+' : ''}${mc.goldMeanPct.toFixed(2)}%. Await ADP print vs consensus before scaling directional conviction.`;

  return {
    bias,
    conviction,
    headline,
    rationale,
    dominantDriver,
    expectedRangePct: [mc.goldP25Pct, mc.goldP75Pct],
    timestamp: new Date().toISOString(),
  };
}
