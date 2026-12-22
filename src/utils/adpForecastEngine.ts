import {
  AdpAggregation,
  AdpFeatureSnapshot,
  AdpForecastModelConfig,
  AdpForecastResult,
  AdpHorizonForecast,
  AdpLatestSignalJson,
  AdpSeriesConfig,
  AdpSeriesDataset,
  AdpTransform,
  AdpWalkForwardPoint,
} from '../types/framework';

/** Shift YYYY-MM by delta months */
export function addMonths(ym: string, delta: number): string {
  const [yStr, mStr] = ym.split('-');
  const total = Number(yStr) * 12 + (Number(mStr) - 1) + delta;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${ny}-${String(nm).padStart(2, '0')}`;
}

/**
 * Deterministic ETL & Mixed-Frequency Alignment to Month-Start (YYYY-MM).
 * Daily/Weekly series are grouped by month using 'mean' or 'last'.
 */
export function alignSeriesToMonthly(
  observations: Array<{ date: string; value: number }>,
  agg: AdpAggregation
): Map<string, number> {
  const buckets = new Map<string, Array<{ date: string; value: number }>>();
  for (const obs of observations) {
    if (!obs || !obs.date || !Number.isFinite(obs.value)) continue;
    const ym = obs.date.slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(ym)) continue;
    const list = buckets.get(ym) ?? [];
    list.push(obs);
    buckets.set(ym, list);
  }

  const out = new Map<string, number>();
  for (const [ym, list] of buckets.entries()) {
    list.sort((a, b) => a.date.localeCompare(b.date));
    if (agg === 'last') {
      out.set(ym, list[list.length - 1].value);
    } else {
      const mean = list.reduce((s, o) => s + o.value, 0) / list.length;
      out.set(ym, mean);
    }
  }
  return out;
}

/** Stationarity transform: diff, pct_change (%), or level */
export function applyStationarityTransform(
  values: Array<number | null>,
  transform: AdpTransform
): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  for (let i = 0; i < values.length; i++) {
    const curr = values[i];
    if (curr === null || !Number.isFinite(curr)) continue;
    if (transform === 'level') {
      out[i] = curr;
      continue;
    }
    if (i === 0) continue;
    const prev = values[i - 1];
    if (prev === null || !Number.isFinite(prev)) continue;
    if (transform === 'diff') {
      out[i] = curr - prev;
    } else {
      out[i] = Math.abs(prev) > 1e-9 ? ((curr - prev) / Math.abs(prev)) * 100 : null;
    }
  }
  return out;
}

/**
 * Anti look-ahead Rolling Z-Score:
 * z_{i,t} = (x_{i,t} - mu_{i,t-1}) / sigma_{i,t-1}
 * strictly using window [max(0, t - window), t - 1] (shifted by 1 month).
 */
export function computeShiftedRollingZ(
  values: Array<number | null>,
  window = 36,
  minPeriods = 6
): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  for (let t = 0; t < values.length; t++) {
    const curr = values[t];
    if (curr === null || !Number.isFinite(curr)) continue;
    const start = Math.max(0, t - window);
    const hist: number[] = [];
    for (let k = start; k < t; k++) {
      const v = values[k];
      if (v !== null && Number.isFinite(v)) hist.push(v);
    }
    if (hist.length < minPeriods) continue;
    const mean = hist.reduce((s, v) => s + v, 0) / hist.length;
    const variance = hist.reduce((s, v) => s + (v - mean) * (v - mean), 0) / hist.length;
    const std = Math.sqrt(variance);
    if (std < 1e-8) {
      out[t] = 0;
    } else {
      // Soft clip extreme outliers to keep matrix conditioning stable
      const rawZ = (curr - mean) / std;
      out[t] = Math.max(-4.5, Math.min(4.5, rawZ));
    }
  }
  return out;
}

/** Solve linear system A * x = b via Gaussian elimination with partial pivoting */
function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    // Partial pivot
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxVal) {
        maxVal = v;
        pivotRow = r;
      }
    }
    if (maxVal < 1e-12) continue;
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const diag = M[col][col];
    for (let r = col + 1; r < n; r++) {
      const factor = M[r][col] / diag;
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    if (Math.abs(M[i][i]) < 1e-12) {
      x[i] = 0;
      continue;
    }
    let sum = M[i][n];
    for (let c = i + 1; c < n; c++) sum -= M[i][c] * x[c];
    x[i] = sum / M[i][i];
  }
  return x;
}

/** Fit Ridge regression with unpenalized intercept */
export function fitRidge(
  X: number[][],
  y: number[],
  alpha: number
): { intercept: number; coefs: number[] } {
  const n = X.length;
  const p = n > 0 ? X[0].length : 0;
  if (n === 0 || p === 0) {
    const meanY = n > 0 ? y.reduce((s, v) => s + v, 0) / n : 0;
    return { intercept: meanY, coefs: new Array(p).fill(0) };
  }

  const yMean = y.reduce((s, v) => s + v, 0) / n;
  const xMean = new Array(p).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < p; j++) xMean[j] += X[i][j];
  }
  for (let j = 0; j < p; j++) xMean[j] /= n;

  const XtX: number[][] = Array.from({ length: p }, () => new Array(p).fill(0));
  const Xty: number[] = new Array(p).fill(0);

  for (let i = 0; i < n; i++) {
    const yc = y[i] - yMean;
    for (let j = 0; j < p; j++) {
      const xij = X[i][j] - xMean[j];
      Xty[j] += xij * yc;
      for (let k = j; k < p; k++) {
        const xik = X[i][k] - xMean[k];
        XtX[j][k] += xij * xik;
      }
    }
  }
  for (let j = 0; j < p; j++) {
    for (let k = 0; k < j; k++) XtX[j][k] = XtX[k][j];
    XtX[j][j] += Math.max(alpha, 1e-4);
  }

  const coefs = solveLinearSystem(XtX, Xty);
  let intercept = yMean;
  for (let j = 0; j < p; j++) intercept -= coefs[j] * xMean[j];
  return { intercept, coefs };
}

function predictRidge(model: { intercept: number; coefs: number[] }, x: number[]): number {
  let yHat = model.intercept;
  for (let j = 0; j < model.coefs.length; j++) yHat += model.coefs[j] * (x[j] ?? 0);
  return yHat;
}

/** RidgeCV using expanding time-series validation splits */
export function selectRidgeAlphaCV(
  X: number[][],
  y: number[],
  alphaGrid: number[]
): number {
  const n = X.length;
  if (n < 16) return alphaGrid[Math.floor(alphaGrid.length / 2)] ?? 5;

  const splitPoints: number[] = [];
  const startIdx = Math.max(10, Math.floor(n * 0.55));
  for (let s = startIdx; s < n - 1; s += Math.max(1, Math.floor((n - startIdx) / 4))) {
    splitPoints.push(s);
  }
  if (splitPoints.length === 0) splitPoints.push(Math.floor(n * 0.7));

  let bestAlpha = alphaGrid[0] ?? 5;
  let bestMse = Infinity;

  for (const alpha of alphaGrid) {
    let errSq = 0;
    let count = 0;
    for (const s of splitPoints) {
      const m = fitRidge(X.slice(0, s), y.slice(0, s), alpha);
      const end = Math.min(n, s + 3);
      for (let k = s; k < end; k++) {
        const e = y[k] - predictRidge(m, X[k]);
        errSq += e * e;
        count++;
      }
    }
    const mse = count > 0 ? errSq / count : Infinity;
    if (mse < bestMse) {
      bestMse = mse;
      bestAlpha = alpha;
    }
  }
  return bestAlpha;
}

/**
 * Dynamic Factor Model (DFM + Univariate Kalman Filter) supporting ragged edge.
 * State: f_t = phi * f_{t-1} + eta_t
 * Observation: x_{i,t} = lambda_i * f_t + e_{i,t} (skips NaN / null entries natively!)
 */
export function runDfmKalman(
  featureMatrix: Array<Array<number | null>>,
  targetSeries: Array<number | null>,
  phi = 0.68
): {
  latentFactors: number[];
  targetPredictions: Array<number | null>;
  loadings: number[];
  targetMean: number;
  targetSlope: number;
} {
  const T = targetSeries.length;
  const P = featureMatrix[0]?.length ?? 0;

  // Compute observed target mean/std for mapping latent factor back to ADP MoM (K)
  const validTargets: Array<{ idx: number; val: number }> = [];
  for (let t = 0; t < T; t++) {
    const v = targetSeries[t];
    if (v !== null && Number.isFinite(v)) validTargets.push({ idx: t, val: v });
  }
  const targetMean = validTargets.length
    ? validTargets.reduce((s, o) => s + o.val, 0) / validTargets.length
    : 145;
  const targetStd = validTargets.length > 1
    ? Math.sqrt(validTargets.reduce((s, o) => s + (o.val - targetMean) ** 2, 0) / validTargets.length)
    : 30;

  // Estimate factor loadings (corr sign * magnitude with standardized target)
  const loadings = new Array(P).fill(0);
  for (let j = 0; j < P; j++) {
    let num = 0;
    let denX = 0;
    let denY = 0;
    for (const vt of validTargets) {
      const xVal = featureMatrix[vt.idx]?.[j];
      if (xVal === null || xVal === undefined || !Number.isFinite(xVal)) continue;
      const yStd = (vt.val - targetMean) / (targetStd || 1);
      num += xVal * yStd;
      denX += xVal * xVal;
      denY += yStd * yStd;
    }
    const corr = denX > 1e-6 && denY > 1e-6 ? num / Math.sqrt(denX * denY) : 0;
    // Shrink tiny correlations to avoid injecting pure noise
    loadings[j] = Math.abs(corr) > 0.08 ? corr : 0;
  }

  // Fallback equal modest weights if no correlations pass threshold
  if (loadings.every((l) => l === 0) && P > 0) {
    loadings[0] = -0.5;
    if (P > 1) loadings[1] = -0.4;
  }

  // Sequential scalar Kalman Filter recursion
  const Q = Math.max(0.15, 1 - phi * phi); // state innovation variance
  const R = 0.85; // observation noise variance per standardized indicator
  const latentFactors = new Array(T).fill(0);

  let fPrev = 0;
  let PPrev = 1.0;

  for (let t = 0; t < T; t++) {
    // Predict step
    let fPred = phi * fPrev;
    let PPred = phi * phi * PPrev + Q;

    // Update step across all available indicators at time t (handles ragged edge!)
    for (let j = 0; j < P; j++) {
      const lambda = loadings[j];
      if (Math.abs(lambda) < 1e-6) continue;
      const zObs = featureMatrix[t]?.[j];
      if (zObs === null || zObs === undefined || !Number.isFinite(zObs)) continue;
      const innov = zObs - lambda * fPred;
      const S = lambda * lambda * PPred + R;
      const K = (PPred * lambda) / S;
      fPred = fPred + K * innov;
      PPred = (1 - K * lambda) * PPred;
    }

    latentFactors[t] = Number(fPred.toFixed(4));
    fPrev = fPred;
    PPrev = PPred;
  }

  // Fit scalar OLS: y_t = alpha + beta * f_t on observed target rows
  let sumF = 0;
  let sumY = 0;
  for (const vt of validTargets) {
    sumF += latentFactors[vt.idx];
    sumY += vt.val;
  }
  const fBar = validTargets.length ? sumF / validTargets.length : 0;
  const yBar = validTargets.length ? sumY / validTargets.length : targetMean;
  let covFY = 0;
  let varF = 0;
  for (const vt of validTargets) {
    const df = latentFactors[vt.idx] - fBar;
    covFY += df * (vt.val - yBar);
    varF += df * df;
  }
  const beta = varF > 1e-6 ? covFY / varF : targetStd * 0.6;
  const alpha = yBar - beta * fBar;

  const targetPredictions = latentFactors.map((f) => Number((alpha + beta * f).toFixed(2)));
  return {
    latentFactors,
    targetPredictions,
    loadings: loadings.map((l) => Number(l.toFixed(3))),
    targetMean: Number(alpha.toFixed(2)),
    targetSlope: Number(beta.toFixed(2)),
  };
}

/**
 * Bayesian Vector Autoregression (BVAR) with Minnesota-style shrinkage prior
 * System Y_t = [adpMom_t, z(ICSA)_t, z(JTSJOL)_t, z(T10Y2Y)_t]
 */
function runBvarForecast(
  Y: number[][],
  lag: number,
  tightness: number,
  steps: number
): number[][] {
  const T = Y.length;
  const K = Y[0]?.length ?? 4;
  if (T <= lag + 4) {
    const last = Y[T - 1] ?? new Array(K).fill(0);
    return Array.from({ length: steps }, () => [...last]);
  }

  const meanY = new Array(K).fill(0);
  const stdY = new Array(K).fill(0);
  for (let t = 0; t < T; t++) {
    for (let k = 0; k < K; k++) meanY[k] += Y[t][k];
  }
  for (let k = 0; k < K; k++) meanY[k] /= T;
  for (let t = 0; t < T; t++) {
    for (let k = 0; k < K; k++) stdY[k] += (Y[t][k] - meanY[k]) ** 2;
  }
  for (let k = 0; k < K; k++) stdY[k] = Math.sqrt(stdY[k] / T) || 1;

  // Standardize system
  const Ys = Y.map((row) => row.map((v, k) => (v - meanY[k]) / stdY[k]));

  const rows = T - lag;
  const numReg = K * lag + 1; // + intercept
  const Xmat: number[][] = [];
  for (let t = lag; t < T; t++) {
    const r: number[] = [1];
    for (let l = 1; l <= lag; l++) {
      for (let k = 0; k < K; k++) r.push(Ys[t - l][k]);
    }
    Xmat.push(r);
  }

  // Minnesota prior: own-lag-1 mean shrunk toward moderate persistence (0.55 for stationary diffs), cross-lags toward 0
  const B: number[][] = Array.from({ length: K }, () => new Array(numReg).fill(0));
  const lambda1 = Math.max(0.05, Math.min(1.5, tightness));

  for (let eq = 0; eq < K; eq++) {
    const XtX: number[][] = Array.from({ length: numReg }, () => new Array(numReg).fill(0));
    const Xty: number[] = new Array(numReg).fill(0);
    const priorMean = new Array(numReg).fill(0);
    priorMean[1 + eq] = 0.55; // own first lag prior

    for (let i = 0; i < rows; i++) {
      const yVal = Ys[lag + i][eq];
      for (let j = 0; j < numReg; j++) {
        Xty[j] += Xmat[i][j] * yVal;
        for (let c = j; c < numReg; c++) XtX[j][c] += Xmat[i][j] * Xmat[i][c];
      }
    }
    for (let j = 0; j < numReg; j++) {
      for (let c = 0; c < j; c++) XtX[j][c] = XtX[c][j];
    }

    // Add Minnesota prior precision diag(1 / var_j)
    XtX[0][0] += 0.01; // loose prior on intercept
    for (let l = 1; l <= lag; l++) {
      for (let k = 0; k < K; k++) {
        const idx = 1 + (l - 1) * K + k;
        const crossPenalty = k === eq ? 1 : 0.45;
        const priorVar = Math.max(1e-4, (lambda1 * lambda1 * crossPenalty) / (l * l));
        const prec = 1 / priorVar;
        XtX[idx][idx] += prec;
        Xty[idx] += prec * priorMean[idx];
      }
    }

    B[eq] = solveLinearSystem(XtX, Xty);
  }

  // Iterative multi-step projection
  const history = Ys.slice(-lag).map((r) => [...r]);
  const forecasts: number[][] = [];
  for (let s = 0; s < steps; s++) {
    const reg: number[] = [1];
    for (let l = 1; l <= lag; l++) {
      const row = history[history.length - l];
      for (let k = 0; k < K; k++) reg.push(row[k]);
    }
    const nextStd = new Array(K).fill(0);
    for (let eq = 0; eq < K; eq++) {
      let val = 0;
      for (let j = 0; j < numReg; j++) val += B[eq][j] * reg[j];
      // Guard against explosive draws
      nextStd[eq] = Math.max(-3.5, Math.min(3.5, val));
    }
    history.push(nextStd);
    forecasts.push(nextStd.map((v, k) => Number((v * stdY[k] + meanY[k]).toFixed(2))));
  }
  return forecasts;
}

function computeStats(actuals: number[], preds: number[]): { rmse: number; mae: number; r2: number; stdErr: number } {
  const n = Math.min(actuals.length, preds.length);
  if (n === 0) return { rmse: 28, mae: 22, r2: 0, stdErr: 28 };
  let sq = 0;
  let abs = 0;
  const errs: number[] = [];
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    const e = actuals[i] - preds[i];
    sq += e * e;
    abs += Math.abs(e);
    errs.push(e);
    sumY += actuals[i];
  }
  const rmse = Math.sqrt(sq / n);
  const mae = abs / n;
  const meanY = sumY / n;
  const meanErr = errs.reduce((s, v) => s + v, 0) / n;
  const varErr = errs.reduce((s, v) => s + (v - meanErr) ** 2, 0) / n;
  const ssTot = actuals.slice(0, n).reduce((s, v) => s + (v - meanY) ** 2, 0);
  const r2 = ssTot > 1e-6 ? 1 - sq / ssTot : 0;
  return {
    rmse: Number(rmse.toFixed(2)),
    mae: Number(mae.toFixed(2)),
    r2: Number(Math.max(-1, Math.min(0.99, r2)).toFixed(3)),
    stdErr: Number(Math.max(8, Math.sqrt(varErr)).toFixed(2)),
  };
}

/**
 * Full end-to-end ADP Nowcasting & Forecasting Pipeline:
 * 1. Alignment (mixed-freq -> MS)
 * 2. Stationarity transforms + Anti-look-ahead 36m shifted Rolling Z-Score
 * 3. Walk-forward evaluation of RidgeCV & DFM-Kalman (handling ragged edge)
 * 4. Multi-step Forecasting (BVAR + Direct Ridge + Quantile intervals t+1, t+2, t+3, t+6)
 * 5. Surprise Z_gap Signal + latest_signal.json
 */
export function runAdpForecastPipeline(
  seriesConfigs: AdpSeriesConfig[],
  datasets: Record<string, AdpSeriesDataset>,
  modelConfig: AdpForecastModelConfig,
  marketConsensus: number
): AdpForecastResult {
  const targetCfg = seriesConfigs.find((c) => c.role === 'target') ?? seriesConfigs[0];
  const nowcastCfgs = seriesConfigs.filter((c) => c.role === 'nowcast');
  const leadingCfgs = seriesConfigs.filter((c) => c.role === 'leading');
  const featureCfgs = [...nowcastCfgs, ...leadingCfgs];

  // Align every series to Month-Start
  const alignedMaps = new Map<string, Map<string, number>>();
  const monthSet = new Set<string>();
  let liveSeriesCount = 0;

  for (const cfg of seriesConfigs) {
    const ds = datasets[cfg.id];
    if (!ds) continue;
    if (ds.sourceTag === 'FRED Live' || ds.sourceTag === 'Manual CSV') {
      liveSeriesCount++;
    }
    const map = alignSeriesToMonthly(ds.observations, cfg.agg);
    alignedMaps.set(cfg.id, map);
    for (const ym of map.keys()) monthSet.add(ym);
  }

  const timeline = Array.from(monthSet).sort();
  const T = timeline.length;

  // Build aligned raw matrix with forward-fill for minor reporting lags
  const rawSeriesById = new Map<string, Array<number | null>>();
  const transById = new Map<string, Array<number | null>>();
  const zById = new Map<string, Array<number | null>>();

  for (const cfg of seriesConfigs) {
    const map = alignedMaps.get(cfg.id) ?? new Map<string, number>();
    const raw: Array<number | null> = [];
    let lastValid: number | null = null;
    for (const ym of timeline) {
      if (map.has(ym)) {
        lastValid = map.get(ym)!;
        raw.push(lastValid);
      } else if (cfg.role === 'target') {
        raw.push(null); // Preserve true ragged edge for target
      } else {
        raw.push(lastValid); // Carry forward latest coincident/leading observation
      }
    }
    rawSeriesById.set(cfg.id, raw);
    const transformed = applyStationarityTransform(raw, cfg.transform);
    transById.set(cfg.id, transformed);
    const z = computeShiftedRollingZ(
      transformed,
      Math.max(12, modelConfig.rollingZWindow),
      Math.min(8, Math.max(4, Math.floor(modelConfig.rollingZWindow / 5)))
    );
    zById.set(cfg.id, z);
  }

  const targetDiffRaw = transById.get(targetCfg.id) ?? [];
  // Apply simulated ragged edge (hide latest target month to model H-1 nowcasting)
  const targetSeries = targetDiffRaw.map((v, idx) =>
    modelConfig.simulateRaggedEdge && idx === T - 1 ? null : v
  );

  // Build full standardized feature matrix (replace early missing Z with 0 only for ridge matrix)
  const featureZMatrix: Array<Array<number | null>> = timeline.map((_, t) =>
    featureCfgs.map((cfg) => zById.get(cfg.id)?.[t] ?? null)
  );
  const denseX: number[][] = featureZMatrix.map((row) => row.map((v) => (v !== null && Number.isFinite(v) ? v : 0)));

  // Collect observed training rows for RidgeCV (exclude early rows with no Z scores)
  const trainStartIdx = Math.min(Math.max(10, Math.floor(T * 0.2)), Math.max(0, T - 20));
  const obsIndices: number[] = [];
  for (let t = trainStartIdx; t < T; t++) {
    if (targetSeries[t] !== null && Number.isFinite(targetSeries[t]!)) {
      obsIndices.push(t);
    }
  }

  const XallObs = obsIndices.map((idx) => denseX[idx]);
  const yallObs = obsIndices.map((idx) => targetSeries[idx]!);
  const selectedAlpha = selectRidgeAlphaCV(XallObs, yallObs, modelConfig.ridgeAlphaGrid);
  const fullRidge = fitRidge(XallObs, yallObs, selectedAlpha);

  // Run DFM + Kalman Filter over entire matrix (native ragged-edge handling)
  const dfmAll = runDfmKalman(featureZMatrix, targetSeries, modelConfig.dfmPhi);

  // Walk-Forward Expanding Window Evaluation
  const minEvalStart = Math.min(
    Math.max(trainStartIdx + 12, Math.floor(T * 0.55)),
    Math.max(trainStartIdx + 4, T - 12)
  );
  const wfPoints: AdpWalkForwardPoint[] = [];
  const evalActuals: number[] = [];
  const evalRidge: number[] = [];
  const evalDfm: number[] = [];
  const evalEnsemble: number[] = [];
  const wRidge = Math.max(0, Math.min(1, modelConfig.ensembleRidgeWeight));
  const wDfm = 1 - wRidge;

  for (let t = minEvalStart; t < T; t++) {
    const trIdx: number[] = [];
    for (let k = trainStartIdx; k < t; k++) {
      if (targetSeries[k] !== null && Number.isFinite(targetSeries[k]!)) trIdx.push(k);
    }
    let ridgePred: number | null = null;
    if (trIdx.length >= 8) {
      const m = fitRidge(
        trIdx.map((i) => denseX[i]),
        trIdx.map((i) => targetSeries[i]!),
        selectedAlpha
      );
      ridgePred = Number(predictRidge(m, denseX[t]).toFixed(2));
    }
    const dfmPred = dfmAll.targetPredictions[t];
    const ensPred =
      ridgePred !== null && dfmPred !== null
        ? Number((wRidge * ridgePred + wDfm * dfmPred).toFixed(2))
        : dfmPred ?? ridgePred;
    const actual = targetDiffRaw[t] !== null ? Number(targetDiffRaw[t]!.toFixed(2)) : null;

    wfPoints.push({
      month: timeline[t],
      actual,
      ridgePred,
      dfmPred,
      ensemblePred: ensPred,
      latentFactor: dfmAll.latentFactors[t],
    });

    if (actual !== null && ridgePred !== null && dfmPred !== null && ensPred !== null && !(modelConfig.simulateRaggedEdge && t === T - 1)) {
      evalActuals.push(actual);
      evalRidge.push(ridgePred);
      evalDfm.push(dfmPred);
      evalEnsemble.push(ensPred);
    }
  }

  const ridgeStats = computeStats(evalActuals, evalRidge);
  const dfmStats = computeStats(evalActuals, evalDfm);
  const ensStats = computeStats(evalActuals, evalEnsemble);

  // Latest Nowcast at index T - 1
  const lastIdx = Math.max(0, T - 1);
  const latestRidge = Number(predictRidge(fullRidge, denseX[lastIdx] ?? []).toFixed(2));
  const latestDfm = dfmAll.targetPredictions[lastIdx] ?? latestRidge;
  const latestEnsemble = Number((wRidge * latestRidge + wDfm * latestDfm).toFixed(2));
  const histErrorStd = Math.max(12, ensStats.stdErr);
  const zGap = Number(((latestEnsemble - marketConsensus) / histErrorStd).toFixed(2));
  const signal: 'HAWKISH' | 'DOVISH' | 'NEUTRAL' =
    zGap >= modelConfig.signalZThreshold
      ? 'HAWKISH'
      : zGap <= -modelConfig.signalZThreshold
      ? 'DOVISH'
      : 'NEUTRAL';

  // BVAR System: [adpMom, ICSA_z, JTSJOL_z, T10Y2Y_z]
  const icsaZ = zById.get('ICSA') ?? [];
  const joltsZ = zById.get('JTSJOL') ?? [];
  const spreadZ = zById.get('T10Y2Y') ?? [];
  const bvarData: number[][] = [];
  for (let t = trainStartIdx; t < T; t++) {
    const adpVal =
      t === lastIdx && targetSeries[t] === null
        ? latestEnsemble
        : targetSeries[t] ?? targetDiffRaw[t] ?? latestEnsemble;
    bvarData.push([
      adpVal,
      icsaZ[t] ?? 0,
      joltsZ[t] ?? 0,
      spreadZ[t] ?? 0,
    ]);
  }
  const maxHorizon = Math.max(...modelConfig.forecastHorizons, 6);
  const bvarPaths = runBvarForecast(bvarData, modelConfig.bvarLag, modelConfig.bvarTightness, maxHorizon);

  // Quick BVAR 1-step RMSE estimate on tail
  let bvarSq = 0;
  let bvarCnt = 0;
  for (let cut = Math.max(14, bvarData.length - 10); cut < bvarData.length - 1; cut++) {
    const oneStep = runBvarForecast(bvarData.slice(0, cut), modelConfig.bvarLag, modelConfig.bvarTightness, 1);
    const err = bvarData[cut][0] - (oneStep[0]?.[0] ?? bvarData[cut][0]);
    bvarSq += err * err;
    bvarCnt++;
  }
  const bvarRmse = bvarCnt > 0 ? Number(Math.sqrt(bvarSq / bvarCnt).toFixed(2)) : ensStats.rmse;

  // Base month label for release target
  const lastMonth = timeline[lastIdx] ?? '2026-12';
  const releaseTarget = modelConfig.simulateRaggedEdge ? lastMonth : addMonths(lastMonth, 1);

  // Direct Multi-Step Ridge + Quantile Prediction Intervals (h in [1,2,3,6])
  const horizons: AdpHorizonForecast[] = modelConfig.forecastHorizons.map((h) => {
    const Xh: number[][] = [];
    const yh: number[] = [];
    for (let t = trainStartIdx; t + h < T; t++) {
      const targetFut = targetSeries[t + h];
      if (targetFut === null || !Number.isFinite(targetFut)) continue;
      Xh.push(denseX[t]);
      yh.push(targetFut);
    }

    const alphaH = Math.max(selectedAlpha, 5);
    const modelH = fitRidge(Xh, yh, alphaH);
    const directPred = predictRidge(modelH, denseX[lastIdx] ?? []);

    // Residual std for quantile bands (expanding slightly with horizon)
    let resSq = 0;
    for (let i = 0; i < Xh.length; i++) {
      const e = yh[i] - predictRidge(modelH, Xh[i]);
      resSq += e * e;
    }
    const baseSd = Xh.length > 0 ? Math.sqrt(resSq / Xh.length) : histErrorStd;
    const oosRmse = Number((baseSd * (1 + 0.06 * h)).toFixed(2));
    const bvarMom = bvarPaths[h - 1]?.[0] ?? directPred;
    const median = Number((0.55 * directPred + 0.45 * bvarMom).toFixed(1));

    return {
      horizon: h,
      label: `t+${h}`,
      targetMonth: addMonths(lastMonth, h),
      directRidgeMom: Number(directPred.toFixed(1)),
      bvarMom: Number(bvarMom.toFixed(1)),
      median,
      p10: Number((median - 1.2816 * oosRmse).toFixed(1)),
      p25: Number((median - 0.6745 * oosRmse).toFixed(1)),
      p75: Number((median + 0.6745 * oosRmse).toFixed(1)),
      p90: Number((median + 1.2816 * oosRmse).toFixed(1)),
      oosRmse,
    };
  });

  const bvarProjection = bvarPaths.map((row, idx) => ({
    step: idx + 1,
    label: `t+${idx + 1}`,
    month: addMonths(lastMonth, idx + 1),
    adpMom: Number(row[0].toFixed(1)),
    claimsZ: Number(row[1].toFixed(2)),
    joltsZ: Number(row[2].toFixed(2)),
    spreadZ: Number(row[3].toFixed(2)),
  }));

  // Feature importance snapshot
  const features: AdpFeatureSnapshot[] = featureCfgs.map((cfg, j) => {
    const rawArr = rawSeriesById.get(cfg.id) ?? [];
    const trArr = transById.get(cfg.id) ?? [];
    const zArr = zById.get(cfg.id) ?? [];
    const ds = datasets[cfg.id];
    const lastRaw = rawArr[lastIdx] ?? 0;
    const lastTr = trArr[lastIdx] ?? 0;
    const lastZ = zArr[lastIdx] ?? 0;
    return {
      id: cfg.id,
      shortLabel: cfg.shortLabel,
      role: cfg.role,
      transform: cfg.transform,
      latestRaw: Number(lastRaw.toFixed(cfg.unit === '%' || cfg.unit === 'idx' ? 2 : 1)),
      latestTransformed: Number(lastTr.toFixed(2)),
      rollingZ: Number(lastZ.toFixed(2)),
      ridgeCoef: Number((fullRidge.coefs[j] ?? 0).toFixed(2)),
      sourceTag: ds?.sourceTag ?? 'Calibrated Baseline',
      lastDate: ds?.lastSyncedAt ?? lastMonth,
    };
  });

  // Build outputs/latest_signal.json matching Section 6C of attached framework markdown
  const forecastHorizonsJson: Record<string, { median: number; p10: number; p90: number }> = {};
  for (const h of horizons) {
    forecastHorizonsJson[h.label] = {
      median: h.median,
      p10: h.p10,
      p90: h.p90,
    };
  }

  const generatedAt = new Date().toISOString();
  const latestSignalJson: AdpLatestSignalJson = {
    release_target: releaseTarget,
    generated_at: generatedAt,
    nowcast: {
      ridge_mom: latestRidge,
      dfm_kalman_mom: latestDfm,
      ensemble_mom: latestEnsemble,
      market_consensus: marketConsensus,
      hist_error_std: histErrorStd,
      z_gap: zGap,
      signal,
    },
    forecast_horizons: forecastHorizonsJson,
  };

  return {
    releaseTarget,
    generatedAt,
    alignedMonths: T,
    raggedEdgeActive: modelConfig.simulateRaggedEdge,
    selectedRidgeAlpha: selectedAlpha,
    nowcast: {
      ridgeMom: latestRidge,
      dfmKalmanMom: latestDfm,
      ensembleMom: latestEnsemble,
      marketConsensus,
      histErrorStd,
      zGap,
      signal,
      latentFactorLatest: dfmAll.latentFactors[lastIdx] ?? 0,
    },
    evaluation: {
      ridgeRmse: ridgeStats.rmse,
      dfmRmse: dfmStats.rmse,
      ensembleRmse: ensStats.rmse,
      ensembleMae: ensStats.mae,
      ensembleR2: ensStats.r2,
      bvarRmse,
      evalSampleSize: evalActuals.length,
    },
    horizons,
    walkForwardSeries: wfPoints,
    features,
    bvarProjection,
    latestSignalJson,
    liveSeriesCount,
    totalSeriesCount: seriesConfigs.length,
  };
}
