import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Calendar,
  CandlestickChart,
  ClipboardCheck,
  Compass,
  Database,
  Download,
  FileText,
  Globe2,
  LayoutDashboard,
  Menu,
  Play,
  RefreshCw,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  AdpEventSetup,
  AdpForecastModelConfig,
  AdpSeriesDataset,
  ApiConfigState,
  CountryMacroRecord,
  EconomicIndicator,
  FactorWeights,
  Language,
  MacroContextState,
  ModelFamily,
  MonteCarloConfig,
  MqlCalendarEventItem,
  Mt5AssetQuote,
  Mt5BridgeStatus,
  Mt5DepthLevel,
  Mt5Tick,
  Mt5Timeframe,
  NavSection,
  OhlcvCandle,
} from './types/framework';
import {
  INITIAL_ADP_EVENT,
  INITIAL_API_CONFIG,
  INITIAL_COUNTRIES,
  INITIAL_HISTORICAL_EVENTS,
  INITIAL_INDICATORS,
  INITIAL_MACRO_CONTEXT,
  generateSampleXauusdCandles,
} from './data/seedData';
import {
  ADP_SERIES_CONFIG,
  DEFAULT_ADP_FORECAST_CONFIG,
  buildInitialAdpDatasets,
} from './data/adpForecastSeed';
import {
  buildPreviewAssets,
  buildPreviewCalendarEvents,
  generatePreviewCandles,
  generatePreviewDepth,
  generatePreviewTicks,
} from './data/mt5Seed';
import { mergeTickStream } from './utils/mt5Bridge';
import { runAdpForecastPipeline } from './utils/adpForecastEngine';
import {
  computeLaborComposite,
  computeMacroDecision,
  computeMacroTransmission,
  computeMarketProbabilities,
  computeScenarios,
  computeSurprise,
  computeTaylorFedRate,
  computeValidationMetrics,
  computeZScore,
  extractLaborCompositeInputs,
  runMonteCarloSimulation,
} from './utils/quantEngine';
import { analyzeTechnicalConfluence } from './utils/technicals';
import { downloadCsv, exportResearchPdf } from './utils/exportUtils';
import {
  FullLiveSyncSummary,
  round2,
  syncAllLiveData,
  transformObservationsForIndicator,
} from './utils/liveSync';
import { UI_COPY } from './utils/i18n';
import { DashboardView } from './components/DashboardView';
import { MacroSetupView } from './components/MacroSetupView';
import { IndicatorsView } from './components/IndicatorsView';
import { AdpForecastView } from './components/AdpForecastView';
import { QuantEngineView } from './components/QuantEngineView';
import { AssetsView } from './components/AssetsView';
import { EconomicCalendarView } from './components/EconomicCalendarView';
import { CountryCompareView } from './components/CountryCompareView';
import { AnalysisResultsView } from './components/AnalysisResultsView';
import { ApiSourcesView } from './components/ApiSourcesView';

const NAV_ITEMS: Array<{ id: NavSection; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', icon: LayoutDashboard },
  { id: 'macro', icon: Compass },
  { id: 'indicators', icon: Activity },
  { id: 'forecast', icon: TrendingUp },
  { id: 'engine', icon: BarChart3 },
  { id: 'assets', icon: CandlestickChart },
  { id: 'calendar', icon: Calendar },
  { id: 'compare', icon: Globe2 },
  { id: 'results', icon: ClipboardCheck },
  { id: 'apis', icon: Database },
];

const PIPELINE_STEPS = [
  '1/11 Macro Context & Fed Pricing',
  '2/11 Labor, Inflation, Growth & Market Inputs',
  '3/11 ADP Weekly & Monthly Setup',
  '4/11 ADP Nowcast (RidgeCV + DFM Kalman) & Forecast (BVAR)',
  '5/11 Taylor-Rule Reaction Function',
  '6/11 Econometric Model Design',
  '7/11 Labor Composite & Transmission Chain',
  '8/11 Executing Monte Carlo Simulation',
  '9/11 Scenario Analysis (A / B / C)',
  '10/11 Final Direction Probabilities',
  '11/11 Validation, Backtest & XAU/USD Decision',
];

const LOCAL_BRIDGE_URL_KEY = 'vaal_mt5_local_bridge_url';
const LOCAL_BRIDGE_ENABLED_KEY = 'vaal_mt5_local_bridge_enabled';
const DEFAULT_LOCAL_BRIDGE_URL = 'http://127.0.0.1:8765';

function normalizeBridgeUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export default function App() {
  const [lang, setLang] = useState<Language>('id');
  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [engineTab, setEngineTab] = useState<'model' | 'montecarlo' | 'scenarios'>('model');
  const [apiTab, setApiTab] = useState<'fred' | 'bls' | 'imf' | 'mt5' | 'calendar' | 'blueprint'>('fred');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [macroContext, setMacroContext] = useState<MacroContextState>(INITIAL_MACRO_CONTEXT);
  const [adpEvent, setAdpEvent] = useState<AdpEventSetup>(INITIAL_ADP_EVENT);
  const [indicators, setIndicators] = useState<EconomicIndicator[]>(INITIAL_INDICATORS);
  const [modelFamily, setModelFamily] = useState<ModelFamily>('econometrics');
  const [weights, setWeights] = useState<FactorWeights>({ adp: 40, claims: 25, wages: 20, jolts: 15 });
  const [mcConfig, setMcConfig] = useState<MonteCarloConfig>({
    paths: 20000,
    volatilityMultiplier: 1.0,
    laborGoldCorrelation: -0.64,
    regime: 'Hawkish',
    seed: 202701,
    deterministic: true,
  });
  const [mcRunCounter, setMcRunCounter] = useState(0);

  const [countries, setCountries] = useState<CountryMacroRecord[]>(INITIAL_COUNTRIES);
  const [apiConfig, setApiConfig] = useState<ApiConfigState>(INITIAL_API_CONFIG);
  const [adpDatasets, setAdpDatasets] = useState<Record<string, AdpSeriesDataset>>(() => buildInitialAdpDatasets());
  const [adpModelConfig, setAdpModelConfig] = useState<AdpForecastModelConfig>(DEFAULT_ADP_FORECAST_CONFIG);
  const [candles, setCandles] = useState<OhlcvCandle[]>(() => generateSampleXauusdCandles(260));
  const [assets, setAssets] = useState<Mt5AssetQuote[]>(() => buildPreviewAssets());
  const [activeSymbol, setActiveSymbol] = useState<string>('XAUUSD');
  const [activeTimeframe, setActiveTimeframe] = useState<Mt5Timeframe>('D1');
  const [ticks, setTicks] = useState<Mt5Tick[]>(() => {
    const initial = buildPreviewAssets()[0];
    return generatePreviewTicks(initial, 80);
  });
  const [depth, setDepth] = useState<Mt5DepthLevel[]>(() => {
    const initial = buildPreviewAssets()[0];
    return generatePreviewDepth(initial);
  });
  const [depthSupported, setDepthSupported] = useState<boolean>(true);
  const [marketSource, setMarketSource] = useState<'MT5 Bridge Live' | 'Calibrated Preview'>('Calibrated Preview');
  const [mt5Status, setMt5Status] = useState<Mt5BridgeStatus | null>(null);
  const [localBridgeUrl, setLocalBridgeUrl] = useState<string>(() => {
    try {
      const saved = window.localStorage.getItem(LOCAL_BRIDGE_URL_KEY);
      return saved ? (normalizeBridgeUrl(saved) ?? DEFAULT_LOCAL_BRIDGE_URL) : DEFAULT_LOCAL_BRIDGE_URL;
    } catch {
      return DEFAULT_LOCAL_BRIDGE_URL;
    }
  });
  const [localBridgeEnabled, setLocalBridgeEnabled] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(LOCAL_BRIDGE_ENABLED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [localBridgeError, setLocalBridgeError] = useState<string | null>(null);
  const [pollingIntervalMs, setPollingIntervalMs] = useState<number>(2000);
  const [lastPollAt, setLastPollAt] = useState<string | null>(null);
  const [customCandlesBySymbol, setCustomCandlesBySymbol] = useState<Record<string, { candles: OhlcvCandle[]; label: string }>>({});

  const [calendarEvents, setCalendarEvents] = useState<MqlCalendarEventItem[]>(() => buildPreviewCalendarEvents());
  const [calendarSource, setCalendarSource] = useState<'MQL5 Calendar Live' | 'Calibrated Preview'>('Calibrated Preview');
  const [calendarSnapshotAt, setCalendarSnapshotAt] = useState<string | null>(() => new Date().toISOString());

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState(0);
  const [analysisStepLabel, setAnalysisStepLabel] = useState('');
  const [lastRunTime, setLastRunTime] = useState<string | null>(null);
  const [isSyncingLive, setIsSyncingLive] = useState(false);
  const [liveSyncSummary, setLiveSyncSummary] = useState<FullLiveSyncSummary | null>(null);
  const didAutoSyncRef = useRef(false);

  const copy = UI_COPY[lang];

  // ADP Nowcasting & Forecasting Pipeline (feeds Quant Engine & Monte Carlo when enabled)
  const adpForecast = useMemo(
    () => runAdpForecastPipeline(ADP_SERIES_CONFIG, adpDatasets, adpModelConfig, adpEvent.forecastChange),
    [adpDatasets, adpModelConfig, adpEvent.forecastChange]
  );

  // Effective ADP event passed into Quant Engine & Monte Carlo
  const effectiveAdpEvent = useMemo<AdpEventSetup>(() => {
    if (!adpModelConfig.useForecastInQuant) return adpEvent;
    return {
      ...adpEvent,
      actualChange: Math.round(adpForecast.nowcast.ensembleMom),
      surpriseSigma: Math.max(12, Math.round(adpForecast.nowcast.histErrorStd)),
    };
  }, [adpEvent, adpForecast, adpModelConfig.useForecastInQuant]);

  // Derived quantitative pipeline calculations
  const surprise = useMemo(
    () => computeSurprise(effectiveAdpEvent.actualChange, effectiveAdpEvent.forecastChange),
    [effectiveAdpEvent.actualChange, effectiveAdpEvent.forecastChange]
  );

  const zScore = useMemo(
    () => computeZScore(effectiveAdpEvent.actualChange, effectiveAdpEvent.forecastChange, effectiveAdpEvent.surpriseSigma),
    [effectiveAdpEvent.actualChange, effectiveAdpEvent.forecastChange, effectiveAdpEvent.surpriseSigma]
  );

  const lciInputs = useMemo(
    () => extractLaborCompositeInputs(indicators, effectiveAdpEvent),
    [indicators, effectiveAdpEvent]
  );

  const lci = useMemo(
    () => computeLaborComposite(lciInputs, weights),
    [lciInputs, weights]
  );

  const taylor = useMemo(() => computeTaylorFedRate(macroContext), [macroContext]);

  const transmission = useMemo(
    () => computeMacroTransmission(lci, taylor.inflationGap, mcConfig.regime),
    [lci, taylor.inflationGap, mcConfig.regime]
  );

  const monteCarlo = useMemo(() => {
    void mcRunCounter;
    return runMonteCarloSimulation(effectiveAdpEvent, lci, taylor.inflationGap, mcConfig);
  }, [effectiveAdpEvent, lci, taylor.inflationGap, mcConfig, mcRunCounter]);

  const probabilities = useMemo(
    () => computeMarketProbabilities(monteCarlo, modelFamily),
    [monteCarlo, modelFamily]
  );

  const scenarios = useMemo(
    () => computeScenarios(probabilities, effectiveAdpEvent.forecastChange, effectiveAdpEvent.surpriseSigma),
    [probabilities, effectiveAdpEvent.forecastChange, effectiveAdpEvent.surpriseSigma]
  );

  const validation = useMemo(
    () => computeValidationMetrics(INITIAL_HISTORICAL_EVENTS),
    []
  );

  const decision = useMemo(
    () => computeMacroDecision(probabilities, monteCarlo, lci, macroContext),
    [probabilities, monteCarlo, lci, macroContext]
  );

  const activeCandles = customCandlesBySymbol[activeSymbol]?.candles ?? candles;

  const confluence = useMemo(
    () => analyzeTechnicalConfluence(activeCandles, decision),
    [activeCandles, decision]
  );

  const loadPreviewForSelection = useCallback((symbol: string, tf: Mt5Timeframe, pool: Mt5AssetQuote[]) => {
    const found = pool.find((a) => a.symbol === symbol) ?? pool[0];
    if (!found) return;
    setCandles(generatePreviewCandles(found, tf, 200));
    setTicks(generatePreviewTicks(found, 80));
    setDepth(generatePreviewDepth(found));
    setDepthSupported(found.depthSupported);
    setMarketSource('Calibrated Preview');
    setLastPollAt(new Date().toISOString());
  }, []);

  const fetchMt5Market = useCallback(
    async (
      symbol: string,
      tf: Mt5Timeframe,
      mergeTicks = false,
      override?: { enabled: boolean; baseUrl: string }
    ): Promise<boolean> => {
      const useLocal = override ? override.enabled : localBridgeEnabled;
      const base = useLocal
        ? normalizeBridgeUrl(override ? override.baseUrl : localBridgeUrl) ?? DEFAULT_LOCAL_BRIDGE_URL
        : '/api/mt5';

      try {
        const [statusRes, assetsRes, marketRes] = await Promise.all([
          fetch(`${base}/status`),
          fetch(`${base}/assets`),
          fetch(`${base}/market?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(tf)}`),
        ]);

        let statusOk = false;
        if (statusRes.ok) {
          const st = (await statusRes.json()) as Mt5BridgeStatus;
          setMt5Status(st);
          statusOk = Boolean(st.connected);
          if (useLocal) setLocalBridgeError(null);
        }

        let liveQuotes: Mt5AssetQuote[] = [];
        if (assetsRes.ok) {
          const aj = await assetsRes.json();
          const list = Array.isArray(aj.quotes)
            ? aj.quotes
            : Array.isArray(aj.assets)
              ? aj.assets
              : [];
          if (list.length > 0) {
            liveQuotes = list as Mt5AssetQuote[];
            setAssets(liveQuotes);
          }
        }

        if (marketRes.ok) {
          const mj = await marketRes.json();
          if (mj.source === 'MT5 Bridge Live' && mj.quote) {
            setMarketSource('MT5 Bridge Live');
            setDepthSupported(Boolean(mj.quote.depthSupported));
            if (Array.isArray(mj.depth)) setDepth(mj.depth as Mt5DepthLevel[]);
            if (Array.isArray(mj.candles) && mj.candles.length > 0) setCandles(mj.candles as OhlcvCandle[]);
            if (Array.isArray(mj.ticks)) {
              const incoming = mj.ticks as Mt5Tick[];
              setTicks((prev) => (mergeTicks ? mergeTickStream(prev, incoming, 300) : incoming));
            }
            if (useLocal) setLocalBridgeError(null);
            setLastPollAt(new Date().toISOString());
            return true;
          }
        }

        if (useLocal && !statusRes.ok) {
          setLocalBridgeError(
            lang === 'id'
              ? `Bridge lokal merespons HTTP ${statusRes.status}. Pastikan vaal_mt5_bridge.py versi terbaru sedang berjalan.`
              : `Local bridge responded HTTP ${statusRes.status}. Make sure the latest vaal_mt5_bridge.py is running.`
          );
        }

        // Fall back honestly to Calibrated Preview if MT5 bridge hasn't supplied this symbol yet
        if (!mergeTicks) {
          loadPreviewForSelection(symbol, tf, liveQuotes.length > 0 ? liveQuotes : buildPreviewAssets());
        } else {
          setLastPollAt(new Date().toISOString());
        }
        return statusOk;
      } catch {
        if (useLocal) {
          setMt5Status(null);
          setLocalBridgeError(
            lang === 'id'
              ? `Tidak bisa terhubung ke ${base}. Pastikan "python vaal_mt5_bridge.py" aktif di PC Anda dan izinkan akses jaringan lokal di browser (Chrome).`
              : `Cannot reach ${base}. Make sure "python vaal_mt5_bridge.py" is running on your PC and allow local network access in your browser.`
          );
        }
        if (!mergeTicks) {
          loadPreviewForSelection(symbol, tf, buildPreviewAssets());
        }
        return false;
      }
    },
    [lang, loadPreviewForSelection, localBridgeEnabled, localBridgeUrl]
  );

  const fetchMqlCalendar = useCallback(
    async (override?: { enabled: boolean; baseUrl: string }) => {
      const useLocal = override ? override.enabled : localBridgeEnabled;
      const base = useLocal
        ? normalizeBridgeUrl(override ? override.baseUrl : localBridgeUrl) ?? DEFAULT_LOCAL_BRIDGE_URL
        : '/api/mt5';
      try {
        const res = await fetch(`${base}/calendar`);
        if (!res.ok) return;
        const json = await res.json();
        if (json.source === 'MQL5 Calendar Live' && Array.isArray(json.events) && json.events.length > 0) {
          setCalendarEvents(json.events as MqlCalendarEventItem[]);
          setCalendarSource('MQL5 Calendar Live');
          setCalendarSnapshotAt(json.snapshotAt || new Date().toISOString());
        } else {
          setCalendarSource('Calibrated Preview');
          setCalendarSnapshotAt(new Date().toISOString());
        }
      } catch {
        // Keep preview calendar events
      }
    },
    [localBridgeEnabled, localBridgeUrl]
  );

  const handleConnectLocalBridge = useCallback(
    async (rawUrl: string): Promise<boolean> => {
      const normalized = normalizeBridgeUrl(rawUrl);
      if (!normalized) {
        setLocalBridgeError(
          lang === 'id'
            ? 'URL bridge tidak valid. Gunakan format seperti http://127.0.0.1:8765'
            : 'Invalid bridge URL. Use format like http://127.0.0.1:8765'
        );
        return false;
      }
      setLocalBridgeUrl(normalized);
      setLocalBridgeEnabled(true);
      setLocalBridgeError(null);
      try {
        window.localStorage.setItem(LOCAL_BRIDGE_URL_KEY, normalized);
        window.localStorage.setItem(LOCAL_BRIDGE_ENABLED_KEY, 'true');
      } catch {
        // Ignore storage errors
      }
      const [ok] = await Promise.all([
        fetchMt5Market(activeSymbol, activeTimeframe, false, { enabled: true, baseUrl: normalized }),
        fetchMqlCalendar({ enabled: true, baseUrl: normalized }),
      ]);
      return ok;
    },
    [activeSymbol, activeTimeframe, fetchMt5Market, fetchMqlCalendar, lang]
  );

  const handleDisconnectLocalBridge = useCallback(() => {
    setLocalBridgeEnabled(false);
    setLocalBridgeError(null);
    try {
      window.localStorage.setItem(LOCAL_BRIDGE_ENABLED_KEY, 'false');
    } catch {
      // Ignore storage errors
    }
    void fetchMt5Market(activeSymbol, activeTimeframe, false, { enabled: false, baseUrl: '' });
    void fetchMqlCalendar({ enabled: false, baseUrl: '' });
  }, [activeSymbol, activeTimeframe, fetchMt5Market, fetchMqlCalendar]);

  useEffect(() => {
    void fetchMt5Market(activeSymbol, activeTimeframe, false);
  }, [activeSymbol, activeTimeframe, fetchMt5Market]);

  useEffect(() => {
    void fetchMqlCalendar();
  }, [fetchMqlCalendar]);

  useEffect(() => {
    if (pollingIntervalMs <= 0) return;
    if (activeNav !== 'assets') return;
    const id = window.setInterval(() => {
      void fetchMt5Market(activeSymbol, activeTimeframe, true);
    }, pollingIntervalMs);
    return () => window.clearInterval(id);
  }, [pollingIntervalMs, activeNav, activeSymbol, activeTimeframe, fetchMt5Market]);

  const handleNavigate = useCallback((section: NavSection, subTab?: string) => {
    setActiveNav(section);
    setMobileMenuOpen(false);
    if (section === 'engine' && (subTab === 'model' || subTab === 'montecarlo' || subTab === 'scenarios')) {
      setEngineTab(subTab);
    }
    if (
      section === 'apis' &&
      (subTab === 'fred' ||
        subTab === 'bls' ||
        subTab === 'imf' ||
        subTab === 'mt5' ||
        subTab === 'calendar' ||
        subTab === 'blueprint')
    ) {
      setApiTab(subTab);
    }
  }, []);

  const handleSyncAllLiveData = useCallback(async (): Promise<FullLiveSyncSummary> => {
    setIsSyncingLive(true);
    try {
      const result = await syncAllLiveData({
        indicators,
        countries,
        apiConfig,
        adpSeriesConfigs: ADP_SERIES_CONFIG,
      });

      if (result.indicatorUpdates.length > 0) {
        const updateMap = new Map<string, { observations: Array<{ date: string; value: number }>; sourceTag: 'FRED Live' | 'BLS Live' }>();
        for (const u of result.indicatorUpdates) {
          updateMap.set(u.indicatorId, { observations: u.observations, sourceTag: u.sourceTag });
        }

        setIndicators((prev) =>
          prev.map((ind) => {
            const u = updateMap.get(ind.id);
            if (!u || u.observations.length === 0) return ind;
            const latest = u.observations[u.observations.length - 1];
            const previous = u.observations[u.observations.length - 2] ?? latest;
            return {
              ...ind,
              latestValue: latest.value,
              previousValue: previous.value,
              lastUpdated: latest.date,
              sourceTag: u.sourceTag,
              history: u.observations.slice(-36).map((o) => ({ date: o.date, value: o.value })),
            };
          })
        );

        const corePceUpd = updateMap.get('core_pce')?.observations;
        const unempUpd = updateMap.get('unemployment_rate')?.observations;
        const adpWeeklyUpd = updateMap.get('adp_weekly')?.observations;
        const adp4wmaUpd = updateMap.get('adp_4wma')?.observations;

        setMacroContext((prev) => ({
          ...prev,
          ...(result.fedBounds?.lower !== undefined ? { fedFundsLower: result.fedBounds.lower } : {}),
          ...(result.fedBounds?.upper !== undefined ? { fedFundsUpper: result.fedBounds.upper } : {}),
          ...(corePceUpd?.length ? { corePceCurrent: corePceUpd[corePceUpd.length - 1].value } : {}),
          ...(unempUpd?.length ? { unemploymentCurrent: unempUpd[unempUpd.length - 1].value } : {}),
        }));

        if (adpWeeklyUpd?.length || adp4wmaUpd?.length) {
          setAdpEvent((prev) => ({
            ...prev,
            ...(adpWeeklyUpd?.length
              ? {
                  actualChange: Math.round(adpWeeklyUpd[adpWeeklyUpd.length - 1].value),
                  releaseDate: adpWeeklyUpd[adpWeeklyUpd.length - 1].date,
                }
              : {}),
            ...(adp4wmaUpd?.length
              ? { fourWeekMA: Math.round(adp4wmaUpd[adp4wmaUpd.length - 1].value) }
              : {}),
          }));
        }
      } else if (result.fedBounds) {
        setMacroContext((prev) => ({
          ...prev,
          ...(result.fedBounds?.lower !== undefined ? { fedFundsLower: result.fedBounds.lower } : {}),
          ...(result.fedBounds?.upper !== undefined ? { fedFundsUpper: result.fedBounds.upper } : {}),
        }));
      }

      if (Object.keys(result.adpDatasetUpdates).length > 0) {
        setAdpDatasets((prev) => ({ ...prev, ...result.adpDatasetUpdates }));
      }

      if (result.summary.imfCountriesSynced > 0) {
        setCountries(result.countryUpdates);
      }

      setLiveSyncSummary(result.summary);
      return result.summary;
    } finally {
      setIsSyncingLive(false);
    }
  }, [apiConfig, countries, indicators]);

  // Automatically sync live public/env-configured API data once on initial load
  useEffect(() => {
    if (didAutoSyncRef.current) return;
    didAutoSyncRef.current = true;
    void handleSyncAllLiveData();
  }, [handleSyncAllLiveData]);

  const handleStartAnalysis = useCallback(() => {
    if (isAnalyzing) return;
    setIsAnalyzing(true);
    setAnalysisProgress(0);
    setAnalysisStepLabel('Syncing live FRED, BLS & IMF data...');

    void handleSyncAllLiveData();

    let step = 0;
    const timer = window.setInterval(() => {
      step++;
      if (step >= PIPELINE_STEPS.length) {
        window.clearInterval(timer);
        setMcConfig((prev) => ({
          ...prev,
          seed: prev.seed + 1,
          deterministic: false,
        }));
        setMcRunCounter((c) => c + 1);
        setAnalysisProgress(100);
        setAnalysisStepLabel('Complete');
        setLastRunTime(new Date().toTimeString().slice(0, 8));
        window.setTimeout(() => {
          setIsAnalyzing(false);
        }, 250);
      } else {
        setAnalysisStepLabel(PIPELINE_STEPS[step]);
        setAnalysisProgress(Math.round(((step + 1) / PIPELINE_STEPS.length) * 100));
      }
    }, 110);
  }, [handleSyncAllLiveData, isAnalyzing]);

  const handleUpdateIndicatorValue = useCallback((id: string, newValue: number) => {
    setIndicators((prev) =>
      prev.map((ind) => {
        if (ind.id !== id) return ind;
        const nextHistory = [...ind.history];
        if (nextHistory.length > 0) {
          nextHistory[nextHistory.length - 1] = {
            ...nextHistory[nextHistory.length - 1],
            value: newValue,
          };
        }
        return {
          ...ind,
          previousValue: ind.latestValue,
          latestValue: newValue,
          sourceTag: 'Manual',
          lastUpdated: new Date().toISOString().slice(0, 10),
          history: nextHistory,
        };
      })
    );
    if (id === 'adp_weekly') {
      setAdpEvent((prev) => ({ ...prev, actualChange: newValue }));
    }
    if (id === 'core_pce') {
      setMacroContext((prev) => ({ ...prev, corePceCurrent: newValue }));
    }
    if (id === 'unemployment_rate') {
      setMacroContext((prev) => ({ ...prev, unemploymentCurrent: newValue }));
    }
  }, []);

  const handleSyncIndicatorSeries = useCallback(
    (
      indicatorId: string,
      observations: Array<{ date: string; value: number }>,
      sourceTag: 'FRED Live' | 'BLS Live' | 'IMF Live'
    ) => {
      if (observations.length === 0) return;
      const converted =
        sourceTag === 'FRED Live'
          ? transformObservationsForIndicator(indicatorId, 'FRED', observations)
          : sourceTag === 'BLS Live'
            ? transformObservationsForIndicator(indicatorId, 'BLS', observations)
            : observations;
      if (converted.length === 0) return;

      const latest = converted[converted.length - 1];
      const previous = converted[converted.length - 2] ?? latest;
      setIndicators((prev) =>
        prev.map((ind) => {
          if (ind.id !== indicatorId) return ind;
          return {
            ...ind,
            latestValue: Number(latest.value.toFixed(2)),
            previousValue: Number(previous.value.toFixed(2)),
            lastUpdated: latest.date,
            sourceTag,
            history: converted.slice(-36).map((o) => ({ date: o.date, value: Number(o.value.toFixed(2)) })),
          };
        })
      );
      if (indicatorId === 'core_pce') {
        setMacroContext((prev) => ({ ...prev, corePceCurrent: latest.value }));
      }
      if (indicatorId === 'unemployment_rate') {
        setMacroContext((prev) => ({ ...prev, unemploymentCurrent: latest.value }));
      }
      if (indicatorId === 'adp_weekly') {
        setAdpEvent((prev) => ({ ...prev, actualChange: Math.round(latest.value), releaseDate: latest.date }));
      }
    },
    []
  );

  const handleSyncAdpForecastSeries = useCallback(
    (
      seriesId: string,
      observations: Array<{ date: string; value: number }>,
      sourceTag: 'FRED Live' | 'Manual CSV' = 'FRED Live'
    ) => {
      if (observations.length === 0) return;
      const lastDate = observations[observations.length - 1].date;
      setAdpDatasets((prev) => ({
        ...prev,
        [seriesId]: {
          seriesId,
          observations,
          sourceTag,
          lastSyncedAt: lastDate,
        },
      }));
      // Also mirror into main indicator list if matching FRED series exists
      if (sourceTag === 'FRED Live') {
        const matched = indicators.find((i) => i.fredSeriesId?.toUpperCase() === seriesId.toUpperCase());
        if (matched) {
          handleSyncIndicatorSeries(matched.id, observations, 'FRED Live');
        }
      }
    },
    [indicators, handleSyncIndicatorSeries]
  );

  const handleSyncSingleAdpSeries = useCallback(
    async (seriesId: string): Promise<{ ok: boolean; message: string }> => {
      try {
        // NPPTTL was discontinued on FRED after 2022-05 -> use live ADPMNUSNERSA scaled to K
        const upstreamId = seriesId.toUpperCase() === 'NPPTTL' ? 'ADPMNUSNERSA' : seriesId;
        const res = await fetch('/api/proxy/fred', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            seriesId: upstreamId,
            observationStart: '2020-01-01',
            limit: 1000,
            apiKey: apiConfig.fredApiKey,
          }),
        });
        const json = await res.json();
        if (!res.ok) return { ok: false, message: json?.error || `Failed to sync ${seriesId}.` };
        const rawObs: Array<{ date: string; value: number }> = Array.isArray(json.observations) ? json.observations : [];
        if (rawObs.length === 0) return { ok: false, message: `${seriesId}: 0 observations returned.` };
        const obs =
          upstreamId === 'ADPMNUSNERSA'
            ? rawObs.map((o) => ({ date: o.date, value: round2(o.value / 1000) }))
            : rawObs;
        handleSyncAdpForecastSeries(seriesId, obs, 'FRED Live');
        return { ok: true, message: `${seriesId}: ${obs.length} observations synced from FRED (${upstreamId}).` };
      } catch (err) {
        return { ok: false, message: err instanceof Error ? err.message : `Unable to fetch ${seriesId}.` };
      }
    },
    [apiConfig.fredApiKey, handleSyncAdpForecastSeries]
  );

  const handleSyncAllAdpSeries = useCallback(async (): Promise<{ synced: number; failed: string[] }> => {
    const failed: string[] = [];
    let synced = 0;
    const results = await Promise.all(
      ADP_SERIES_CONFIG.map(async (cfg) => {
        const r = await handleSyncSingleAdpSeries(cfg.id);
        return { id: cfg.id, ok: r.ok };
      })
    );
    for (const item of results) {
      if (item.ok) synced++;
      else failed.push(item.id);
    }
    return { synced, failed };
  }, [handleSyncSingleAdpSeries]);

  const handleExportSummaryCsv = useCallback(() => {
    downloadCsv(
      `VaalADPTerminal_ADP_Macro_Snapshot_${new Date().toISOString().slice(0, 10)}.csv`,
      ['Category', 'Indicator', 'Latest', 'Forecast', 'Previous', 'Unit', 'Source', 'Updated'],
      indicators.map((ind) => [
        ind.category,
        ind.name,
        ind.latestValue,
        ind.forecastValue,
        ind.previousValue,
        ind.unit,
        ind.sourceTag,
        ind.lastUpdated,
      ])
    );
  }, [indicators]);

  const handleExportPdf = useCallback(() => {
    exportResearchPdf({
      macroContext,
      adpEvent: effectiveAdpEvent,
      lci,
      indicators,
      probabilities,
      monteCarlo,
      scenarios,
      validation,
      decision,
      confluence,
      countries,
      adpForecast,
      useForecastInQuant: adpModelConfig.useForecastInQuant,
      activeSymbol,
    });
  }, [macroContext, effectiveAdpEvent, lci, indicators, probabilities, monteCarlo, scenarios, validation, decision, confluence, countries, adpForecast, adpModelConfig.useForecastInQuant, activeSymbol]);

  return (
    <div className="min-h-screen flex bg-[#F6F7F9] text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-200">
        <div className="px-5 py-5 border-b border-slate-200">
          <div className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            {copy.brand}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
            {copy.subtitle}
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1" aria-label="Main navigation">
          {NAV_ITEMS.map(({ id, icon: Icon }) => {
            const active = activeNav === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleNavigate(id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#0F2942] text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{copy.nav[id]}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500">{lang === 'id' ? 'Bahasa' : 'Language'}</span>
            <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setLang('id')}
                className={`px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer ${
                  lang === 'id' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                ID
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer ${
                  lang === 'en' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                EN
              </button>
            </div>
          </div>
          <p className="text-[10.5px] text-slate-500 leading-relaxed">
            {copy.disclaimer}
          </p>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[82vw] bg-white h-full border-r border-slate-200 flex flex-col">
            <div className="px-4 py-4 border-b border-slate-200 flex items-center justify-between">
              <span className="font-display text-base font-bold text-slate-900">{copy.brand}</span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map(({ id, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleNavigate(id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs font-medium rounded-lg cursor-pointer ${
                    activeNav === id ? 'bg-[#0F2942] text-white' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{copy.nav[id]}</span>
                </button>
              ))}
            </nav>
            <div className="p-4 border-t border-slate-200 flex items-center justify-between text-xs">
              <span className="text-slate-500">Language</span>
              <div className="inline-flex p-0.5 bg-slate-100 rounded-md">
                <button type="button" onClick={() => setLang('id')} className={`px-2 py-0.5 rounded text-[11px] font-medium ${lang === 'id' ? 'bg-white shadow-sm' : ''}`}>ID</button>
                <button type="button" onClick={() => setLang('en')} className={`px-2 py-0.5 rounded text-[11px] font-medium ${lang === 'en' ? 'bg-white shadow-sm' : ''}`}>EN</button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (Clean 3-zone SaaS Dashboard Contract) */}
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 text-slate-600 hover:text-slate-900 cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-sm sm:text-base font-semibold text-slate-900 truncate whitespace-nowrap [text-wrap:nowrap]">
              {copy.nav[activeNav]}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportSummaryCsv}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              PDF
            </button>
            {activeNav !== 'dashboard' && (
              <button
                type="button"
                onClick={handleStartAnalysis}
                disabled={isAnalyzing}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0F2942] hover:bg-[#173B5E] disabled:opacity-65 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isAnalyzing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{isAnalyzing ? copy.runningAnalysis : copy.startAnalysis}</span>
                <span className="sm:hidden">Start</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeNav === 'dashboard' && (
            <DashboardView
              lang={lang}
              macroContext={macroContext}
              adpEvent={effectiveAdpEvent}
              indicators={indicators}
              lci={lci}
              surprise={surprise}
              zScore={zScore}
              probabilities={probabilities}
              monteCarlo={monteCarlo}
              scenarios={scenarios}
              validation={validation}
              decision={decision}
              confluence={confluence}
              isAnalyzing={isAnalyzing}
              analysisProgress={analysisProgress}
              analysisStepLabel={analysisStepLabel}
              lastRunTime={lastRunTime}
              onStartAnalysis={handleStartAnalysis}
              onNavigate={handleNavigate}
              onExportCsv={handleExportSummaryCsv}
            />
          )}

          {activeNav === 'macro' && (
            <MacroSetupView
              lang={lang}
              macroContext={macroContext}
              adpEvent={adpEvent}
              historicalEvents={INITIAL_HISTORICAL_EVENTS}
              onChangeMacro={(patch) => setMacroContext((prev) => ({ ...prev, ...patch }))}
              onChangeAdp={(patch) => setAdpEvent((prev) => ({ ...prev, ...patch }))}
            />
          )}

          {activeNav === 'indicators' && (
            <IndicatorsView
              lang={lang}
              indicators={indicators}
              onUpdateIndicatorValue={handleUpdateIndicatorValue}
            />
          )}

          {activeNav === 'forecast' && (
            <AdpForecastView
              lang={lang}
              forecast={adpForecast}
              modelConfig={adpModelConfig}
              marketConsensus={adpEvent.forecastChange}
              hasFredKey={Boolean(apiConfig.fredApiKey.trim())}
              onChangeModelConfig={(patch) => setAdpModelConfig((prev) => ({ ...prev, ...patch }))}
              onChangeConsensus={(value) => setAdpEvent((prev) => ({ ...prev, forecastChange: value }))}
              onSyncAllAdpSeries={handleSyncAllAdpSeries}
              onSyncSingleSeries={handleSyncSingleAdpSeries}
              onUploadManualCsv={(seriesId, obs) => handleSyncAdpForecastSeries(seriesId, obs, 'Manual CSV')}
              onNavigate={handleNavigate}
            />
          )}

          {activeNav === 'engine' && (
            <QuantEngineView
              key={engineTab}
              lang={lang}
              initialTab={engineTab}
              modelFamily={modelFamily}
              onChangeModelFamily={setModelFamily}
              weights={weights}
              onChangeWeights={setWeights}
              lciInputs={lciInputs}
              lci={lci}
              surprise={surprise}
              zScore={zScore}
              transmission={transmission}
              probabilities={probabilities}
              mcConfig={mcConfig}
              onChangeMcConfig={(patch) => setMcConfig((prev) => ({ ...prev, ...patch }))}
              onRunMonteCarlo={() => {
                setMcConfig((prev) => ({ ...prev, deterministic: false, seed: prev.seed + 1 }));
                setMcRunCounter((c) => c + 1);
              }}
              monteCarlo={monteCarlo}
              scenarios={scenarios}
              validation={validation}
              historicalEvents={INITIAL_HISTORICAL_EVENTS}
              adpForecast={adpForecast}
              useForecastInQuant={adpModelConfig.useForecastInQuant}
              onToggleUseForecast={(enabled) => setAdpModelConfig((prev) => ({ ...prev, useForecastInQuant: enabled }))}
            />
          )}

          {activeNav === 'assets' && (
            <AssetsView
              lang={lang}
              assets={assets}
              activeSymbol={activeSymbol}
              activeTimeframe={activeTimeframe}
              candles={activeCandles}
              ticks={ticks}
              depth={depth}
              depthSupported={depthSupported}
              marketSource={marketSource}
              pollingIntervalMs={pollingIntervalMs}
              lastPollAt={lastPollAt}
              customDatasetLabel={customCandlesBySymbol[activeSymbol]?.label ?? null}
              macroDecision={decision}
              confluence={confluence}
              onSelectSymbol={(symbol) => setActiveSymbol(symbol)}
              onSelectTimeframe={(tf) => setActiveTimeframe(tf)}
              onChangePollingMs={(ms) => setPollingIntervalMs(ms)}
              onRefreshMarket={() => void fetchMt5Market(activeSymbol, activeTimeframe, false)}
              onOpenApiSetup={() => handleNavigate('apis', 'mt5')}
              onUploadCustomCandles={(nextCandles, label) => {
                setCustomCandlesBySymbol((prev) => ({
                  ...prev,
                  [activeSymbol]: { candles: nextCandles, label },
                }));
              }}
              onClearCustomCandles={() => {
                setCustomCandlesBySymbol((prev) => {
                  const next = { ...prev };
                  delete next[activeSymbol];
                  return next;
                });
              }}
            />
          )}

          {activeNav === 'calendar' && (
            <EconomicCalendarView
              lang={lang}
              events={calendarEvents}
              calendarSource={calendarSource}
              snapshotAt={calendarSnapshotAt}
              onRefreshCalendar={() => void fetchMqlCalendar()}
              onOpenApiSetup={() => handleNavigate('apis', 'calendar')}
            />
          )}

          {activeNav === 'compare' && (
            <CountryCompareView
              lang={lang}
              countries={countries}
              imfSubscriptionKey={apiConfig.imfSubscriptionKey}
              onUpdateCountries={setCountries}
            />
          )}

          {activeNav === 'results' && (
            <AnalysisResultsView
              lang={lang}
              macroContext={macroContext}
              adpEvent={effectiveAdpEvent}
              adpForecast={adpForecast}
              useForecastInQuant={adpModelConfig.useForecastInQuant}
              indicators={indicators}
              lci={lci}
              surprise={surprise}
              zScore={zScore}
              taylor={taylor}
              transmission={transmission}
              probabilities={probabilities}
              monteCarlo={monteCarlo}
              scenarios={scenarios}
              validation={validation}
              decision={decision}
              confluence={confluence}
              countries={countries}
              activeSymbol={activeSymbol}
              lastRunTime={lastRunTime}
              onNavigate={handleNavigate}
            />
          )}

          {activeNav === 'apis' && (
            <ApiSourcesView
              lang={lang}
              initialTab={apiTab}
              apiConfig={apiConfig}
              indicators={indicators}
              countries={countries}
              mt5Status={mt5Status}
              localBridgeUrl={localBridgeUrl}
              localBridgeEnabled={localBridgeEnabled}
              localBridgeError={localBridgeError}
              onConnectLocalBridge={handleConnectLocalBridge}
              onDisconnectLocalBridge={handleDisconnectLocalBridge}
              onChangeApiConfig={(patch) => setApiConfig((prev) => ({ ...prev, ...patch }))}
              onSyncIndicatorSeries={handleSyncIndicatorSeries}
              onSyncAdpForecastSeries={(seriesId, obs) => handleSyncAdpForecastSeries(seriesId, obs, 'FRED Live')}
              onSyncAllAdpSeries={handleSyncAllAdpSeries}
              onSyncAllLiveData={handleSyncAllLiveData}
              onUpdateCountries={setCountries}
              isSyncingLive={isSyncingLive}
              liveSyncSummary={liveSyncSummary}
              adpLiveCount={adpForecast.liveSeriesCount}
            />
          )}
        </main>

        <footer className="px-4 sm:px-6 py-4 border-t border-slate-200 bg-white text-[11px] text-slate-500 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <span>{copy.disclaimer}</span>
          <span className="whitespace-nowrap shrink-0">Vaal ADP Terminal Research Workbench</span>
        </footer>
      </div>
    </div>
  );
}
