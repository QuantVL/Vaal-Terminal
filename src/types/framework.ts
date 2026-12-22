export type Language = 'id' | 'en';

export type NavSection =
  | 'dashboard'
  | 'macro'
  | 'indicators'
  | 'forecast'
  | 'engine'
  | 'assets'
  | 'calendar'
  | 'compare'
  | 'results'
  | 'apis';

export type IndicatorCategory = 'labor' | 'inflation' | 'growth' | 'market';

export type DataSourceTag = 'Calibrated Baseline' | 'FRED Live' | 'BLS Live' | 'IMF Live' | 'Manual';

export interface TimeSeriesPoint {
  date: string;
  value: number;
  consensus?: number;
}

export interface EconomicIndicator {
  id: string;
  name: string;
  shortName: string;
  category: IndicatorCategory;
  unit: string;
  frequency: 'Weekly' | 'Monthly' | 'Quarterly' | 'Daily';
  latestValue: number;
  previousValue: number;
  forecastValue: number;
  targetValue?: number;
  stdDev: number;
  weightInLci?: number;
  fredSeriesId?: string;
  blsSeriesId?: string;
  imfCode?: string;
  sourceTag: DataSourceTag;
  lastUpdated: string;
  description: string;
  higherIsHawkish: boolean;
  history: TimeSeriesPoint[];
}

export type MacroRegimeLabel = 'Elevated' | 'Moderating' | 'Anchored';
export type GrowthRegimeLabel = 'Resilient' | 'Soft Landing' | 'Slowing';
export type LaborRegimeLabel = 'Hot' | 'Relatively Stable' | 'Cooling';
export type PolicyRegime = 'Hawkish' | 'Neutral' | 'Dovish';
export type ModelFamily = 'econometrics' | 'timeseries' | 'bayesian' | 'markov';

export interface MacroContextState {
  inflationStatus: MacroRegimeLabel;
  growthStatus: GrowthRegimeLabel;
  laborStatus: LaborRegimeLabel;
  fedFundsLower: number;
  fedFundsUpper: number;
  neutralRate: number;
  inflationTarget: number;
  corePceCurrent: number;
  unemploymentCurrent: number;
  nairu: number;
  policyInertia: number;
  jan2027HikeProb: number; // %
  marketNote: string;
}

export interface AdpEventSetup {
  releaseDate: string;
  actualChange: number; // in thousands (K)
  forecastChange: number; // in thousands (K)
  priorRevision: number; // in thousands (K)
  fourWeekMA: number; // in thousands (K)
  surpriseSigma: number; // in thousands (K)
  inlineBandSigma: number; // threshold for in-line classification
}

export interface FactorWeights {
  adp: number;
  claims: number;
  wages: number;
  jolts: number;
}

export interface LaborCompositeInputs {
  adpZ: number;
  claimsZ: number;
  wagesZ: number;
  joltsZ: number;
}

export interface TransmissionStep {
  stage: string;
  metric: string;
  deltaLabel: string;
  direction: 'up' | 'down' | 'flat';
  impactValue: number;
}

export interface MarketProbabilities {
  adpStrong: number;
  adpInline: number;
  adpWeak: number;
  goldBullish: number;
  goldNeutral: number;
  goldBearish: number;
}

export interface MonteCarloConfig {
  paths: number; // 10000 - 50000
  volatilityMultiplier: number; // 0.5 - 2.0
  laborGoldCorrelation: number; // -0.9 to 0.2
  regime: PolicyRegime;
  seed: number;
  deterministic: boolean;
}

export interface HistogramBin {
  rangeLabel: string;
  midpoint: number;
  adpCount: number;
  goldCount: number;
}

export interface MonteCarloResult {
  paths: number;
  adpMean: number;
  adpStd: number;
  adpP05: number;
  adpP25: number;
  adpP50: number;
  adpP75: number;
  adpP95: number;
  goldMeanPct: number;
  goldStdPct: number;
  goldP05Pct: number;
  goldP25Pct: number;
  goldP50Pct: number;
  goldP75Pct: number;
  goldP95Pct: number;
  probHotLabor: number;
  probInlineLabor: number;
  probWeakLabor: number;
  probBullishGold: number;
  probNeutralGold: number;
  probBearishGold: number;
  adpBins: Array<{ range: string; count: number; midpoint: number }>;
  goldBins: Array<{ range: string; count: number; midpoint: number }>;
  runtimeMs: number;
}

export interface ScenarioCard {
  id: 'A' | 'B' | 'C';
  title: string;
  condition: string;
  probability: number;
  fedImpact: string;
  yield2yBps: number;
  dxyPct: number;
  goldPct: number;
  bias: 'Bullish' | 'Neutral' | 'Bearish';
}

export interface HistoricalReleaseEvent {
  date: string;
  actual: number;
  forecast: number;
  surpriseZ: number;
  predictedProbBullish: number;
  goldReturn24hPct: number;
  actualGoldBullish: 0 | 1;
}

export interface CalibrationBin {
  binLabel: string;
  avgPredicted: number;
  observedFreq: number;
  count: number;
}

export interface ValidationMetrics {
  brierScore: number;
  rocAuc: number;
  logLoss: number;
  hitRate: number;
  sampleSize: number;
  inSampleSize: number;
  outOfSampleSize: number;
  calibrationBins: CalibrationBin[];
  eventStudyWindow: Array<{ day: string; strongAvg: number; inlineAvg: number; weakAvg: number }>;
}

export interface MacroDecision {
  bias: 'Bullish' | 'Neutral' | 'Bearish';
  conviction: 'High' | 'Moderate' | 'Low';
  headline: string;
  rationale: string;
  dominantDriver: string;
  expectedRangePct: [number, number];
  timestamp: string;
}

export interface OhlcvCandle {
  time: string; // YYYY-MM-DD or ISO timestamp
  timestampMs: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface ColumnMap {
  time: string;
  open: string;
  high: string;
  low: string;
  close: string;
  volume: string;
}

export interface CountryMacroRecord {
  iso3: string;
  iso2: string;
  name: string;
  region: 'North America' | 'Europe' | 'Asia-Pacific';
  policyRate: number;
  headlineCpi: number;
  coreCpi: number;
  gdpGrowth: number;
  unemployment: number;
  realRate: number;
  debtToGdp: number;
  goldReservesTonnes: number;
  centralBankStance: 'Hawkish' | 'Hold' | 'Easing';
  historicalCpi: Record<string, number>;
  historicalGdp: Record<string, number>;
  source: 'Calibrated Baseline' | 'IMF Live';
}

export interface ApiConfigState {
  fredApiKey: string;
  blsApiKey: string;
  imfSubscriptionKey: string;
  imfDataset: string;
  imfIndicator: string;
  imfFrequency: 'A' | 'Q' | 'M';
  imfAreas: string[];
  fredStartDate: string;
  blsStartYear: string;
  blsEndYear: string;
}

export type AdpSeriesRole = 'target' | 'nowcast' | 'leading';
export type AdpAggregation = 'mean' | 'last';
export type AdpTransform = 'diff' | 'pct_change' | 'level';

export interface AdpSeriesConfig {
  id: string;
  label: string;
  shortLabel: string;
  category: string;
  role: AdpSeriesRole;
  frequency: 'Daily' | 'Weekly' | 'Monthly';
  agg: AdpAggregation;
  transform: AdpTransform;
  unit: string;
  description: string;
}

export interface AdpSeriesDataset {
  seriesId: string;
  observations: Array<{ date: string; value: number }>;
  sourceTag: 'Calibrated Baseline' | 'FRED Live' | 'Manual CSV';
  lastSyncedAt: string;
}

export interface AdpForecastModelConfig {
  rollingZWindow: number;
  minTrainMonths: number;
  ridgeAlphaGrid: number[];
  dfmPhi: number;
  ensembleRidgeWeight: number; // 0..1 (rest goes to DFM-Kalman)
  bvarLag: number;
  bvarTightness: number; // Minnesota prior tightness
  forecastHorizons: number[]; // e.g., [1, 2, 3, 6]
  signalZThreshold: number; // e.g., 1.5
  simulateRaggedEdge: boolean;
  useForecastInQuant: boolean;
}

export interface AdpHorizonForecast {
  horizon: number; // 1, 2, 3, 6
  label: string; // 't+1'
  targetMonth: string; // YYYY-MM
  directRidgeMom: number;
  bvarMom: number;
  median: number;
  p10: number;
  p25: number;
  p75: number;
  p90: number;
  oosRmse: number;
}

export interface AdpWalkForwardPoint {
  month: string;
  actual: number | null;
  ridgePred: number | null;
  dfmPred: number | null;
  ensemblePred: number | null;
  latentFactor: number | null;
}

export interface AdpFeatureSnapshot {
  id: string;
  shortLabel: string;
  role: AdpSeriesRole;
  transform: AdpTransform;
  latestRaw: number;
  latestTransformed: number;
  rollingZ: number;
  ridgeCoef: number;
  sourceTag: 'Calibrated Baseline' | 'FRED Live' | 'Manual CSV';
  lastDate: string;
}

export interface AdpLatestSignalJson {
  release_target: string;
  generated_at: string;
  nowcast: {
    ridge_mom: number;
    dfm_kalman_mom: number;
    ensemble_mom: number;
    market_consensus: number;
    hist_error_std: number;
    z_gap: number;
    signal: 'HAWKISH' | 'DOVISH' | 'NEUTRAL';
  };
  forecast_horizons: Record<string, { median: number; p10: number; p90: number }>;
}

export interface AdpForecastResult {
  releaseTarget: string;
  generatedAt: string;
  alignedMonths: number;
  raggedEdgeActive: boolean;
  selectedRidgeAlpha: number;
  nowcast: {
    ridgeMom: number;
    dfmKalmanMom: number;
    ensembleMom: number;
    marketConsensus: number;
    histErrorStd: number;
    zGap: number;
    signal: 'HAWKISH' | 'DOVISH' | 'NEUTRAL';
    latentFactorLatest: number;
  };
  evaluation: {
    ridgeRmse: number;
    dfmRmse: number;
    ensembleRmse: number;
    ensembleMae: number;
    ensembleR2: number;
    bvarRmse: number;
    evalSampleSize: number;
  };
  horizons: AdpHorizonForecast[];
  walkForwardSeries: AdpWalkForwardPoint[];
  features: AdpFeatureSnapshot[];
  bvarProjection: Array<{ step: number; label: string; month: string; adpMom: number; claimsZ: number; joltsZ: number; spreadZ: number }>;
  latestSignalJson: AdpLatestSignalJson;
  liveSeriesCount: number;
  totalSeriesCount: number;
}

export type Mt5Timeframe = 'M1' | 'M5' | 'M15' | 'M30' | 'H1' | 'H4' | 'D1' | 'W1';

export interface Mt5AssetQuote {
  symbol: string;
  description: string;
  category: 'Metals' | 'FX' | 'Indices' | 'Commodities';
  digits: number;
  bid: number;
  ask: number;
  spreadPts: number;
  last: number;
  tickVolume: number;
  dailyChangePct: number;
  depthSupported: boolean;
  updatedAt: string;
  source: 'MT5 Bridge Live' | 'Calibrated Preview';
}

export interface Mt5Tick {
  timeMs: number;
  timeIso: string;
  bid: number;
  ask: number;
  last: number;
  volume: number;
  flags: number;
}

export interface Mt5DepthLevel {
  type: 'BUY' | 'SELL';
  price: number;
  volume: number;
}

export interface Mt5BridgeStatus {
  connected: boolean;
  mode: 'offline_preview' | 'push_live' | 'poll_live';
  tokenRequired: boolean;
  lastHeartbeat: string | null;
  lastCalendarSnapshot: string | null;
  symbols: string[];
  calendarEventCount: number;
  broker: string | null;
  accountServer: string | null;
}

export type MqlCalendarImportance = 'NONE' | 'LOW' | 'MODERATE' | 'HIGH';

export interface MqlCalendarHistoryPoint {
  valueId: string;
  time: string;
  actual: number | null;
  forecast: number | null;
  previous: number | null;
  revisedPrevious: number | null;
}

export interface MqlCalendarEventItem {
  eventId: string;
  name: string;
  countryCode: string;
  currency: string;
  importance: MqlCalendarImportance;
  sector: string;
  eventCode: string;
  valueId: string;
  releaseTime: string;
  actual: number | null;
  forecast: number | null;
  previous: number | null;
  revisedPrevious: number | null;
  unit: string;
  multiplier: string;
  history: MqlCalendarHistoryPoint[];
  snapshotAt: string;
  source: 'MQL5 Calendar Live' | 'Calibrated Preview';
}
