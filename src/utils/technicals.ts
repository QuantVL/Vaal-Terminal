import { MacroDecision, OhlcvCandle } from '../types/framework';

export function computeSMA(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = Number((sum / period).toFixed(2));
  }
  return out;
}

export function computeEMA(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return out;
  const k = 2 / (period + 1);
  let seedSum = 0;
  for (let i = 0; i < period; i++) seedSum += values[i];
  let prev = seedSum / period;
  out[period - 1] = Number(prev.toFixed(2));
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = Number(prev.toFixed(2));
  }
  return out;
}

export function computeBollingerBands(
  values: number[],
  period = 20,
  multiplier = 2
): { upper: Array<number | null>; middle: Array<number | null>; lower: Array<number | null> } {
  const middle = computeSMA(values, period);
  const upper: Array<number | null> = new Array(values.length).fill(null);
  const lower: Array<number | null> = new Array(values.length).fill(null);

  for (let i = period - 1; i < values.length; i++) {
    const mid = middle[i];
    if (mid === null) continue;
    let sqSum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const diff = values[j] - mid;
      sqSum += diff * diff;
    }
    const sd = Math.sqrt(sqSum / period);
    upper[i] = Number((mid + multiplier * sd).toFixed(2));
    lower[i] = Number((mid - multiplier * sd).toFixed(2));
  }
  return { upper, middle, lower };
}

export function computeRSI(values: number[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length <= period) return out;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const change = values[i] - values[i - 1];
    if (change >= 0) gainSum += change;
    else lossSum -= change;
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  out[period] = avgLoss === 0 ? 100 : Number((100 - 100 / (1 + avgGain / avgLoss)).toFixed(2));

  for (let i = period + 1; i < values.length; i++) {
    const change = values[i] - values[i - 1];
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? -change : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : Number((100 - 100 / (1 + avgGain / avgLoss)).toFixed(2));
  }
  return out;
}

export function computeMACD(
  values: number[],
  fast = 12,
  slow = 26,
  signalPeriod = 9
): {
  macd: Array<number | null>;
  signal: Array<number | null>;
  histogram: Array<number | null>;
} {
  const fastEma = computeEMA(values, fast);
  const slowEma = computeEMA(values, slow);
  const macd: Array<number | null> = new Array(values.length).fill(null);
  const validMacd: number[] = [];
  const validIndices: number[] = [];

  for (let i = 0; i < values.length; i++) {
    if (fastEma[i] !== null && slowEma[i] !== null) {
      const m = Number(((fastEma[i] as number) - (slowEma[i] as number)).toFixed(2));
      macd[i] = m;
      validMacd.push(m);
      validIndices.push(i);
    }
  }

  const signalVals = computeEMA(validMacd, signalPeriod);
  const signal: Array<number | null> = new Array(values.length).fill(null);
  const histogram: Array<number | null> = new Array(values.length).fill(null);

  for (let j = 0; j < validIndices.length; j++) {
    const idx = validIndices[j];
    const sig = signalVals[j];
    if (sig !== null && macd[idx] !== null) {
      signal[idx] = sig;
      histogram[idx] = Number(((macd[idx] as number) - sig).toFixed(2));
    }
  }

  return { macd, signal, histogram };
}

export function computeATR(candles: OhlcvCandle[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(candles.length).fill(null);
  if (candles.length <= period) return out;
  const trs: number[] = [candles[0].high - candles[0].low];
  for (let i = 1; i < candles.length; i++) {
    const prevClose = candles[i - 1].close;
    const tr = Math.max(
      candles[i].high - candles[i].low,
      Math.abs(candles[i].high - prevClose),
      Math.abs(candles[i].low - prevClose)
    );
    trs.push(tr);
  }
  let atrSum = 0;
  for (let i = 0; i < period; i++) atrSum += trs[i];
  let atr = atrSum / period;
  out[period - 1] = Number(atr.toFixed(2));
  for (let i = period; i < candles.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
    out[i] = Number(atr.toFixed(2));
  }
  return out;
}

export function findSupportResistance(
  candles: OhlcvCandle[],
  lookback = 60
): {
  support1: number;
  support2: number;
  resistance1: number;
  resistance2: number;
  pivot: number;
} {
  const slice = candles.slice(-Math.min(lookback, candles.length));
  if (slice.length === 0) {
    return { support1: 0, support2: 0, resistance1: 0, resistance2: 0, pivot: 0 };
  }
  const high = Math.max(...slice.map((c) => c.high));
  const low = Math.min(...slice.map((c) => c.low));
  const close = slice[slice.length - 1].close;
  const pivot = (high + low + close) / 3;
  const resistance1 = 2 * pivot - low;
  const support1 = 2 * pivot - high;
  const resistance2 = pivot + (high - low);
  const support2 = pivot - (high - low);

  return {
    support1: Number(support1.toFixed(2)),
    support2: Number(support2.toFixed(2)),
    resistance1: Number(resistance1.toFixed(2)),
    resistance2: Number(resistance2.toFixed(2)),
    pivot: Number(pivot.toFixed(2)),
  };
}

export interface TechnicalConfluence {
  lastPrice: number;
  changePct1D: number;
  changePct1M: number;
  sma20: number | null;
  sma50: number | null;
  ema21: number | null;
  rsi14: number | null;
  macdHistogram: number | null;
  atr14: number | null;
  technicalBias: 'Bullish' | 'Neutral' | 'Bearish';
  confluenceStatus: 'Aligned Bullish' | 'Aligned Bearish' | 'Divergent' | 'Consolidating';
  score: number; // -4 to +4
  signals: Array<{ label: string; value: string; reading: 'Bullish' | 'Neutral' | 'Bearish' }>;
  levels: { support1: number; support2: number; resistance1: number; resistance2: number; pivot: number };
}

export function analyzeTechnicalConfluence(
  candles: OhlcvCandle[],
  macroDecision: MacroDecision
): TechnicalConfluence {
  const closes = candles.map((c) => c.close);
  const n = closes.length;
  const lastPrice = n > 0 ? closes[n - 1] : 0;
  const prevPrice = n > 1 ? closes[n - 2] : lastPrice;
  const monthAgoPrice = n > 21 ? closes[n - 22] : closes[0] ?? lastPrice;

  const sma20Arr = computeSMA(closes, 20);
  const sma50Arr = computeSMA(closes, 50);
  const ema21Arr = computeEMA(closes, 21);
  const rsiArr = computeRSI(closes, 14);
  const macdObj = computeMACD(closes, 12, 26, 9);
  const atrArr = computeATR(candles, 14);
  const levels = findSupportResistance(candles, 60);

  const sma20 = sma20Arr[n - 1] ?? null;
  const sma50 = sma50Arr[n - 1] ?? null;
  const ema21 = ema21Arr[n - 1] ?? null;
  const rsi14 = rsiArr[n - 1] ?? null;
  const macdHist = macdObj.histogram[n - 1] ?? null;
  const atr14 = atrArr[n - 1] ?? null;

  let score = 0;
  const signals: TechnicalConfluence['signals'] = [];

  if (sma20 !== null && sma50 !== null) {
    const r = lastPrice > sma20 && sma20 > sma50 ? 'Bullish' : lastPrice < sma20 && sma20 < sma50 ? 'Bearish' : 'Neutral';
    score += r === 'Bullish' ? 1 : r === 'Bearish' ? -1 : 0;
    signals.push({
      label: 'Trend (Price vs SMA 20/50)',
      value: `${lastPrice.toFixed(1)} / ${sma20.toFixed(1)} / ${sma50.toFixed(1)}`,
      reading: r,
    });
  }

  if (ema21 !== null) {
    const r = lastPrice > ema21 * 1.002 ? 'Bullish' : lastPrice < ema21 * 0.998 ? 'Bearish' : 'Neutral';
    score += r === 'Bullish' ? 1 : r === 'Bearish' ? -1 : 0;
    signals.push({
      label: 'Short Momentum (EMA 21)',
      value: `$${ema21.toFixed(2)}`,
      reading: r,
    });
  }

  if (rsi14 !== null) {
    const r = rsi14 > 55 && rsi14 < 72 ? 'Bullish' : rsi14 < 45 && rsi14 > 28 ? 'Bearish' : 'Neutral';
    score += r === 'Bullish' ? 1 : r === 'Bearish' ? -1 : 0;
    signals.push({
      label: 'RSI (14) Regime',
      value: `${rsi14.toFixed(1)}${rsi14 >= 70 ? ' (Overbought)' : rsi14 <= 30 ? ' (Oversold)' : ''}`,
      reading: r,
    });
  }

  if (macdHist !== null) {
    const r = macdHist > 0.5 ? 'Bullish' : macdHist < -0.5 ? 'Bearish' : 'Neutral';
    score += r === 'Bullish' ? 1 : r === 'Bearish' ? -1 : 0;
    signals.push({
      label: 'MACD Histogram',
      value: `${macdHist >= 0 ? '+' : ''}${macdHist.toFixed(2)}`,
      reading: r,
    });
  }

  const technicalBias: TechnicalConfluence['technicalBias'] =
    score >= 2 ? 'Bullish' : score <= -2 ? 'Bearish' : 'Neutral';

  let confluenceStatus: TechnicalConfluence['confluenceStatus'] = 'Consolidating';
  if (macroDecision.bias === 'Bullish' && technicalBias === 'Bullish') {
    confluenceStatus = 'Aligned Bullish';
  } else if (macroDecision.bias === 'Bearish' && technicalBias === 'Bearish') {
    confluenceStatus = 'Aligned Bearish';
  } else if (
    (macroDecision.bias === 'Bullish' && technicalBias === 'Bearish') ||
    (macroDecision.bias === 'Bearish' && technicalBias === 'Bullish')
  ) {
    confluenceStatus = 'Divergent';
  }

  return {
    lastPrice: Number(lastPrice.toFixed(2)),
    changePct1D: prevPrice > 0 ? Number((((lastPrice - prevPrice) / prevPrice) * 100).toFixed(2)) : 0,
    changePct1M: monthAgoPrice > 0 ? Number((((lastPrice - monthAgoPrice) / monthAgoPrice) * 100).toFixed(2)) : 0,
    sma20,
    sma50,
    ema21,
    rsi14,
    macdHistogram: macdHist,
    atr14,
    technicalBias,
    confluenceStatus,
    score,
    signals,
    levels,
  };
}
