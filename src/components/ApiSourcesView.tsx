import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, ExternalLink, Eye, EyeOff, RefreshCw } from 'lucide-react';
import {
  ApiConfigState,
  CountryMacroRecord,
  EconomicIndicator,
  Language,
  Mt5BridgeStatus,
} from '../types/framework';
import { IMF_DATA_SUPPORT_URL } from '../data/seedData';
import { downloadTextFile } from '../utils/exportUtils';
import {
  BLS_PUBLIC_SERIES_IDS,
  FullLiveSyncSummary,
  IMF_DATAMAPPER_INDICATORS,
  applyImfDataMapperToCountries,
} from '../utils/liveSync';
import { ADP_SERIES_CONFIG } from '../data/adpForecastSeed';
import {
  MQL5_CALENDAR_DOCS,
  generateMql5CalendarEaScript,
  generateMt5PythonBridgeScript,
} from '../data/mt5Seed';

type ApiTab = 'fred' | 'bls' | 'imf' | 'mt5' | 'calendar' | 'blueprint';

interface ApiSourcesViewProps {
  lang: Language;
  initialTab?: ApiTab;
  apiConfig: ApiConfigState;
  indicators: EconomicIndicator[];
  countries: CountryMacroRecord[];
  mt5Status?: Mt5BridgeStatus | null;
  localBridgeUrl?: string;
  localBridgeEnabled?: boolean;
  localBridgeError?: string | null;
  onConnectLocalBridge?: (url: string) => Promise<boolean>;
  onDisconnectLocalBridge?: () => void;
  onChangeApiConfig: (patch: Partial<ApiConfigState>) => void;
  onSyncIndicatorSeries: (
    indicatorId: string,
    observations: Array<{ date: string; value: number }>,
    sourceTag: 'FRED Live' | 'BLS Live' | 'IMF Live'
  ) => void;
  onSyncAdpForecastSeries?: (
    seriesId: string,
    observations: Array<{ date: string; value: number }>
  ) => void;
  onSyncAllAdpSeries?: () => Promise<{ synced: number; failed: string[] }>;
  onSyncAllLiveData?: () => Promise<FullLiveSyncSummary>;
  onUpdateCountries?: (updated: CountryMacroRecord[]) => void;
  isSyncingLive?: boolean;
  liveSyncSummary?: FullLiveSyncSummary | null;
  adpLiveCount?: number;
}

interface EnvStatus {
  fredEnvConfigured: boolean;
  blsEnvConfigured: boolean;
  imfEnvConfigured: boolean;
}

export function ApiSourcesView({
  lang,
  initialTab = 'fred',
  apiConfig,
  indicators,
  countries,
  mt5Status = null,
  localBridgeUrl = 'http://127.0.0.1:8765',
  localBridgeEnabled = false,
  localBridgeError = null,
  onConnectLocalBridge,
  onDisconnectLocalBridge,
  onChangeApiConfig,
  onSyncIndicatorSeries,
  onSyncAdpForecastSeries,
  onSyncAllAdpSeries,
  onSyncAllLiveData,
  onUpdateCountries,
  isSyncingLive = false,
  liveSyncSummary = null,
  adpLiveCount = 0,
}: ApiSourcesViewProps) {
  const isId = lang === 'id';
  const [tab, setTab] = useState<ApiTab>(initialTab);
  const [copiedMt5, setCopiedMt5] = useState(false);
  const [copiedMt5Url, setCopiedMt5Url] = useState(false);
  const [copiedEa, setCopiedEa] = useState(false);
  const [copiedEaUrl, setCopiedEaUrl] = useState(false);
  const [bridgeUrlInput, setBridgeUrlInput] = useState(localBridgeUrl);
  const [isConnectingBridge, setIsConnectingBridge] = useState(false);

  useEffect(() => {
    setBridgeUrlInput(localBridgeUrl);
  }, [localBridgeUrl]);

  const appBaseUrl = typeof window !== 'undefined' ? window.location.origin : 'https://your-app-url';
  const normalizedLocalBase = localBridgeUrl.replace(/\/+$/, '');
  const mt5PushIngestUrl = `${appBaseUrl}/api/mt5/ingest/market`;
  const calendarLocalIngestUrl = `${normalizedLocalBase}/ingest/calendar`;
  const calendarPushIngestUrl = `${appBaseUrl}/api/mt5/ingest/calendar`;
  const mt5BridgeScript = useMemo(() => generateMt5PythonBridgeScript(appBaseUrl), [appBaseUrl]);
  const mql5EaScript = useMemo(() => generateMql5CalendarEaScript(appBaseUrl), [appBaseUrl]);

  const handleConnectBridgeClick = async () => {
    if (!onConnectLocalBridge) return;
    setIsConnectingBridge(true);
    try {
      await onConnectLocalBridge(bridgeUrlInput);
    } finally {
      setIsConnectingBridge(false);
    }
  };

  const handleCopyText = async (text: string, setter: (v: boolean) => void) => {
    try {
      await navigator.clipboard.writeText(text);
      setter(true);
      setTimeout(() => setter(false), 1800);
    } catch {
      // Clipboard fallback ignored gracefully
    }
  };
  const [showFredKey, setShowFredKey] = useState(false);
  const [showBlsKey, setShowBlsKey] = useState(false);
  const [showImfKey, setShowImfKey] = useState(false);
  const [envStatus, setEnvStatus] = useState<EnvStatus>({
    fredEnvConfigured: false,
    blsEnvConfigured: false,
    imfEnvConfigured: false,
  });

  const [fredSeriesInput, setFredSeriesInput] = useState('PCEPILFE');
  const [blsSeriesInput, setBlsSeriesInput] = useState(BLS_PUBLIC_SERIES_IDS.join(', '));
  const [statusLog, setStatusLog] = useState<string | null>(null);
  const [errorLog, setErrorLog] = useState<string | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [copiedPy, setCopiedPy] = useState(false);

  const liveMacroCount = indicators.filter((i) => i.sourceTag === 'FRED Live' || i.sourceTag === 'BLS Live' || i.sourceTag === 'IMF Live').length;
  const liveCountriesCount = countries.filter((c) => c.source === 'IMF Live').length;

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    fetch('/api/config/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setEnvStatus(data);
      })
      .catch(() => {});
  }, []);

  const handleTestFred = async () => {
    setIsTesting(true);
    setStatusLog(null);
    setErrorLog(null);
    try {
      const res = await fetch('/api/proxy/fred', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seriesId: fredSeriesInput.trim(),
          observationStart: '2022-01-01',
          limit: 240,
          apiKey: apiConfig.fredApiKey,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'FRED request failed.');
      const normalizedId = fredSeriesInput.trim().toUpperCase();
      const matched = indicators.find(
        (i) => i.fredSeriesId?.toUpperCase() === normalizedId
      );
      if (matched && Array.isArray(json.observations) && json.observations.length > 0) {
        onSyncIndicatorSeries(matched.id, json.observations, 'FRED Live');
      }
      const matchedAdp = ADP_SERIES_CONFIG.find((c) => c.id.toUpperCase() === normalizedId);
      if (matchedAdp && onSyncAdpForecastSeries && Array.isArray(json.observations) && json.observations.length > 0) {
        onSyncAdpForecastSeries(matchedAdp.id, json.observations);
      }
      const lastObs = json.observations?.[json.observations.length - 1];
      setStatusLog(
        `FRED ${json.seriesId}: ${json.count} observations fetched.` +
          (lastObs ? ` Latest: ${lastObs.value} (${lastObs.date}).` : '') +
          (matched ? ` Updated "${matched.shortName}".` : '') +
          (matchedAdp ? ` Synced to ADP Forecast model.` : '')
      );
    } catch (err) {
      setErrorLog(err instanceof Error ? err.message : 'Unable to connect to FRED.');
    } finally {
      setIsTesting(false);
    }
  };

  const handleBatchSyncAdp = async () => {
    if (!onSyncAllAdpSeries) return;
    setIsTesting(true);
    setStatusLog(null);
    setErrorLog(null);
    try {
      const result = await onSyncAllAdpSeries();
      if (result.synced > 0) {
        setStatusLog(
          `${result.synced}/${ADP_SERIES_CONFIG.length} seri model ADP Forecasting berhasil disinkronkan dari FRED API.` +
            (result.failed.length ? ` Gagal: ${result.failed.join(', ')}.` : '')
        );
      } else {
        setErrorLog(
          `Sinkronisasi FRED gagal (${result.failed.join(', ') || 'periksa FRED API key'}).`
        );
      }
    } catch (err) {
      setErrorLog(err instanceof Error ? err.message : 'Gagal sinkronisasi batch FRED.');
    } finally {
      setIsTesting(false);
    }
  };

  const handleTestBls = async () => {
    setIsTesting(true);
    setStatusLog(null);
    setErrorLog(null);
    try {
      const ids = blsSeriesInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch('/api/proxy/bls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seriesIds: ids,
          startYear: apiConfig.blsStartYear,
          endYear: apiConfig.blsEndYear,
          registrationKey: apiConfig.blsApiKey,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'BLS API request failed.');
      let updatedNames: string[] = [];
      for (const s of json.series ?? []) {
        const matched = indicators.find(
          (i) => i.blsSeriesId?.toUpperCase() === String(s.seriesId).toUpperCase()
        );
        if (matched && s.observations?.length > 0) {
          onSyncIndicatorSeries(matched.id, s.observations, 'BLS Live');
          updatedNames.push(matched.shortName);
        }
      }
      setStatusLog(
        `BLS Public API v2 (${json.status}): ${(json.series ?? []).length} series retrieved.` +
          (updatedNames.length ? ` Synced: ${updatedNames.join(', ')}.` : '')
      );
    } catch (err) {
      setErrorLog(err instanceof Error ? err.message : 'Unable to connect to BLS API.');
    } finally {
      setIsTesting(false);
    }
  };

  const handleTestImfSdmx = async () => {
    setIsTesting(true);
    setStatusLog(null);
    setErrorLog(null);
    try {
      const areaKey = apiConfig.imfAreas.join('+') || 'USA';
      const indPart = apiConfig.imfIndicator.trim();
      const sdmxKey = indPart
        ? `${areaKey}.${indPart}.${apiConfig.imfFrequency}`
        : `${areaKey}`;
      const res = await fetch('/api/proxy/imf/sdmx', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataset: apiConfig.imfDataset,
          frequency: apiConfig.imfFrequency,
          area: areaKey,
          indicator: indPart,
          key: sdmxKey,
          startPeriod: '2024-01',
          subscriptionKey: apiConfig.imfSubscriptionKey,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'IMF SDMX request failed.');
      const latestText =
        json.latestPeriod && json.latestValue !== null && json.latestValue !== undefined
          ? ` Latest: ${Number(json.latestValue).toFixed(2)} (${json.latestPeriod}).`
          : '';
      setStatusLog(
        `IMF SDMX 3.0 ${json.dataset} (${json.key}): ${json.seriesCount ?? 0} series, ${json.observationCount ?? 0} observations retrieved.${latestText}`
      );
    } catch (err) {
      setErrorLog(err instanceof Error ? err.message : 'Unable to reach IMF SDMX 3.0 endpoint.');
    } finally {
      setIsTesting(false);
    }
  };

  const handleSyncImfCountries = async () => {
    if (!onUpdateCountries) return;
    setIsTesting(true);
    setStatusLog(null);
    setErrorLog(null);
    try {
      const imfCodes = countries.map((c) => (c.iso3 === 'EUR' ? 'EURO' : c.iso3));
      const dataByIndicator: Partial<
        Record<(typeof IMF_DATAMAPPER_INDICATORS)[number], Record<string, Record<string, number>>>
      > = {};

      await Promise.all(
        IMF_DATAMAPPER_INDICATORS.map(async (ind) => {
          const res = await fetch('/api/proxy/imf/datamapper', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              indicator: ind,
              countries: imfCodes,
              subscriptionKey: apiConfig.imfSubscriptionKey,
            }),
          });
          if (!res.ok) {
            const errJson = await res.json().catch(() => null);
            throw new Error(errJson?.error || `IMF ${ind} failed.`);
          }
          const json = (await res.json()) as {
            data?: { values?: Record<string, Record<string, Record<string, number>>> };
          };
          const values = json.data?.values?.[ind];
          if (values) dataByIndicator[ind] = values;
        })
      );

      const merged = applyImfDataMapperToCountries(countries, dataByIndicator);
      onUpdateCountries(merged.updated);
      setStatusLog(
        isId
          ? `IMF DataMapper publik: ${merged.updatedCount}/${countries.length} negara berhasil disinkronkan (CPI, GDP, Pengangguran, Utang/GDP).`
          : `IMF public DataMapper: synced ${merged.updatedCount}/${countries.length} economies (CPI, GDP, Unemployment, Debt/GDP).`
      );
    } catch (err) {
      setErrorLog(err instanceof Error ? err.message : 'Unable to sync IMF DataMapper.');
    } finally {
      setIsTesting(false);
    }
  };

  const handleSyncEverything = async () => {
    if (!onSyncAllLiveData) return;
    setStatusLog(null);
    setErrorLog(null);
    const s = await onSyncAllLiveData();
    const parts = [
      `FRED Makro: ${s.fredMacroSynced}`,
      `ADP Forecast: ${s.fredAdpSynced}/13`,
      `BLS Publik: ${s.blsSynced}`,
      `IMF Negara: ${s.imfCountriesSynced}/${countries.length}`,
    ];
    if (s.fedTargetSynced) parts.push('Fed Funds Target: Live');
    setStatusLog(
      (isId ? 'Sinkronisasi selesai — ' : 'Live sync completed — ') +
        parts.join(' | ') +
        ` (${s.syncedAt})`
    );
    if (s.errors.length > 0) {
      setErrorLog(s.errors.slice(0, 4).join(' | '));
    }
  };

  const activeAreaKey = apiConfig.imfAreas.join('+') || 'USA';
  const activeSdmxKey = apiConfig.imfIndicator.trim()
    ? `${activeAreaKey}.${apiConfig.imfIndicator.trim()}.${apiConfig.imfFrequency}`
    : activeAreaKey;

  const pythonScript = `"""
IMF API Python Client (SDMX 3.0 JSON + DataMapper)
Reference: ${IMF_DATA_SUPPORT_URL}
Install: pip install requests pandas
"""
import os
import requests
import pandas as pd

SUBSCRIPTION_KEY = os.getenv("IMF_SUBSCRIPTION_KEY", "")  # Optional for public endpoints
DATASET = "${apiConfig.imfDataset}"
SDMX_KEY = "${activeSdmxKey}"

headers = {"Accept": "application/vnd.sdmx.data+json;version=2.0.0"}
if SUBSCRIPTION_KEY:
    headers["Ocp-Apim-Subscription-Key"] = SUBSCRIPTION_KEY

# 1. IMF SDMX 3.0 Data Endpoint (api.imf.org)
sdmx_url = (
    f"https://api.imf.org/external/sdmx/3.0/data/dataflow/"
    f"IMF.STA/{DATASET}/+/{SDMX_KEY}?c[TIME_PERIOD]=ge:2024-01"
)
resp = requests.get(sdmx_url, headers=headers, timeout=20)
resp.raise_for_status()
payload = resp.json()
series_map = payload["data"]["dataSets"][0].get("series", {})
print("SDMX 3.0 Status:", resp.status_code, "| Series count:", len(series_map))

# 2. IMF DataMapper API (Cross-Country Headline CPI & Real GDP)
dm_countries = ["USA", "EUR", "GBR", "JPN", "CHN", "IDN"]
dm_url = f"https://www.imf.org/external/datamapper/api/v1/PCPIPCH/{'/'.join(dm_countries)}"
dm_resp = requests.get(dm_url, timeout=20)
dm_resp.raise_for_status()
cpi_values = dm_resp.json().get("values", {}).get("PCPIPCH", {})
df_cpi = pd.DataFrame(cpi_values)
print(df_cpi.tail(5))
df_cpi.to_csv("imf_cross_country_cpi.csv")
`;

  const handleCopyPython = async () => {
    try {
      await navigator.clipboard.writeText(pythonScript);
      setCopiedPy(true);
      setTimeout(() => setCopiedPy(false), 1800);
    } catch {
      // Clipboard fallback ignored gracefully
    }
  };

  return (
    <div className="space-y-6">
      {/* Unified Live Sync Banner */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-slate-900">
            {isId ? 'Sinkronisasi Semua Data Live (FRED + BLS Publik + IMF Publik)' : 'Sync All Live Data (FRED + Public BLS + Public IMF)'}
          </h2>
          <p className="text-xs text-slate-500">
            {isId
              ? 'Hanya FRED yang membutuhkan API key (tersedia di server .env atau input di tab FRED). BLS dan IMF menggunakan public API tanpa API key.'
              : 'Only FRED requires an API key (via server .env or FRED tab). BLS and IMF use public APIs with no key required.'}
          </p>
          <div className="text-[11px] font-medium text-slate-600 pt-0.5">
            {isId ? 'Status Live Saat Ini:' : 'Current Live Coverage:'}{' '}
            <strong className="text-[#0F766E]">{liveMacroCount}/{indicators.length}</strong>{' '}
            {isId ? 'indikator makro' : 'macro indicators'} ·{' '}
            <strong className="text-[#0F766E]">{adpLiveCount}/{ADP_SERIES_CONFIG.length}</strong>{' '}
            ADP forecast ·{' '}
            <strong className="text-[#0F766E]">{liveCountriesCount}/{countries.length}</strong>{' '}
            {isId ? 'negara IMF' : 'IMF economies'}
            {liveSyncSummary?.syncedAt ? ` · ${isId ? 'Terakhir:' : 'Last:'} ${liveSyncSummary.syncedAt}` : ''}
          </div>
        </div>
        {onSyncAllLiveData && (
          <button
            type="button"
            onClick={handleSyncEverything}
            disabled={isSyncingLive || isTesting}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0F2942] hover:bg-[#173B5E] disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncingLive ? 'animate-spin' : ''}`} />
            {isSyncingLive
              ? isId ? 'Menyinkronkan...' : 'Syncing...'
              : isId ? 'Sinkronkan Semua Data Live' : 'Sync All Live Data'}
          </button>
        )}
      </section>

      <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
        {([
          { id: 'fred', label: 'FRED API' },
          { id: 'bls', label: 'BLS Public API v2' },
          { id: 'imf', label: 'IMF Python API' },
          { id: 'mt5', label: 'MT5 Python' },
          { id: 'calendar', label: 'MQL5 Calendar EA' },
          { id: 'blueprint', label: isId ? 'Blueprint Asli' : 'Original Blueprint' },
        ] as const).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setTab(item.id);
              setStatusLog(null);
              setErrorLog(null);
            }}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === item.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* FRED API Tab */}
      {tab === 'fred' && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              FRED — Federal Reserve Economic Data API
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isId
                ? 'Kunci hanya dikirim melalui proxy server (/api/proxy/fred) dan tidak disimpan ke localStorage.'
                : 'Requests are routed through the server proxy (/api/proxy/fred). Runtime keys stay in memory only.'}
            </p>
            <div className="text-xs text-slate-600 mt-2">
              Server <code className="font-mono bg-slate-100 px-1 rounded">.env</code> status:{' '}
              <strong>{envStatus.fredEnvConfigured ? 'FRED_API_KEY configured' : 'Not set (provide key below)'}</strong>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="fred-key" className="block text-xs font-medium text-slate-700 mb-1.5">
                FRED API Key
              </label>
              <div className="relative">
                <input
                  id="fred-key"
                  type={showFredKey ? 'text' : 'password'}
                  value={apiConfig.fredApiKey}
                  onChange={(e) => onChangeApiConfig({ fredApiKey: e.target.value })}
                  placeholder="Enter 32-character FRED key"
                  className="w-full px-3 pr-10 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
                />
                <button
                  type="button"
                  aria-label={showFredKey ? 'Hide FRED API key' : 'Show FRED API key'}
                  onClick={() => setShowFredKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showFredKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="fred-series" className="block text-xs font-medium text-slate-700 mb-1.5">
                FRED Series ID
              </label>
              <select
                id="fred-series"
                value={fredSeriesInput}
                onChange={(e) => setFredSeriesInput(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
              >
                <optgroup label="Macro & Market Indicators">
                  <option value="PCEPILFE">PCEPILFE — Core PCE Index</option>
                  <option value="PCEPI">PCEPI — Headline PCE Index</option>
                  <option value="UNRATE">UNRATE — Unemployment Rate</option>
                  <option value="DGS2">DGS2 — US 2-Year Yield</option>
                  <option value="DGS10">DGS10 — US 10-Year Yield</option>
                  <option value="DFII10">DFII10 — 10Y Real Yield (TIPS)</option>
                  <option value="DTWEXBGS">DTWEXBGS — Broad Dollar Index</option>
                  <option value="VIXCLS">VIXCLS — CBOE VIX</option>
                  <option value="GDPC1">GDPC1 — Real GDP</option>
                </optgroup>
                <optgroup label="ADP Forecasting Pipeline (13 Series)">
                  {ADP_SERIES_CONFIG.map((cfg) => (
                    <option key={cfg.id} value={cfg.id}>
                      {cfg.id} — {cfg.label} ({cfg.role})
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleTestFred}
              disabled={isTesting}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F2942] hover:bg-[#173B5E] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`} />
              {isTesting ? 'Fetching...' : isId ? 'Test & Sinkronkan Seri FRED' : 'Test & Sync FRED Series'}
            </button>
            {onSyncAllAdpSeries && (
              <button
                type="button"
                onClick={handleBatchSyncAdp}
                disabled={isTesting}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0F2942] bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`} />
                {isId
                  ? `Sinkronkan 13 Seri ADP Forecast (${adpLiveCount}/13 Live)`
                  : `Sync All 13 ADP Forecast Series (${adpLiveCount}/13 Live)`}
              </button>
            )}
            <a
              href="https://fred.stlouisfed.org/docs/api/api_key.html"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0F2942] hover:underline"
            >
              FRED API Key Docs
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          {statusLog && <div className="text-xs text-[#0F766E] font-medium bg-teal-50 border border-teal-200 rounded-lg px-3.5 py-2.5">{statusLog}</div>}
          {errorLog && <div className="text-xs text-[#BE123C] font-medium bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2.5">{errorLog}</div>}
        </section>
      )}

      {/* BLS Public API v2 Tab */}
      {tab === 'bls' && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              BLS — Bureau of Labor Statistics Public API v2
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isId
                ? 'Menggunakan API publik resmi BLS v2 secara langsung — tidak memerlukan API key.'
                : 'Uses the official public BLS v2 API directly — no API key required.'}
            </p>
            <div className="text-xs text-[#0F766E] font-medium mt-2">
              {isId ? 'Mode Publik Aktif (tanpa API key)' : 'Public Mode Active (no API key needed)'}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4">
            <div>
              <label htmlFor="bls-series" className="block text-xs font-medium text-slate-700 mb-1.5">
                BLS Series IDs (comma-separated)
              </label>
              <input
                id="bls-series"
                type="text"
                value={blsSeriesInput}
                onChange={(e) => setBlsSeriesInput(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
              />
            </div>
          </div>

          <details className="text-xs text-slate-600">
            <summary className="cursor-pointer font-medium text-slate-500 hover:text-slate-800">
              {isId ? 'Opsi lanjutan: registration key opsional (kuota lebih besar)' : 'Advanced: optional registration key (higher quota)'}
            </summary>
            <div className="mt-2 max-w-sm relative">
              <input
                id="bls-key"
                type={showBlsKey ? 'text' : 'password'}
                value={apiConfig.blsApiKey}
                onChange={(e) => onChangeApiConfig({ blsApiKey: e.target.value })}
                placeholder="Optional BLS v2 key"
                className="w-full px-3 pr-10 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
              />
              <button
                type="button"
                aria-label={showBlsKey ? 'Hide BLS API key' : 'Show BLS API key'}
                onClick={() => setShowBlsKey((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showBlsKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </details>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
            <div>
              <label htmlFor="bls-start" className="block font-sans font-medium text-slate-700 mb-1">Start Year</label>
              <input
                id="bls-start"
                type="text"
                value={apiConfig.blsStartYear}
                onChange={(e) => onChangeApiConfig({ blsStartYear: e.target.value })}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="bls-end" className="block font-sans font-medium text-slate-700 mb-1">End Year</label>
              <input
                id="bls-end"
                type="text"
                value={apiConfig.blsEndYear}
                onChange={(e) => onChangeApiConfig({ blsEndYear: e.target.value })}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleTestBls}
              disabled={isTesting}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F2942] hover:bg-[#173B5E] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`} />
              {isTesting ? 'Fetching...' : isId ? 'Fetch Data BLS Public API' : 'Fetch BLS Public Data'}
            </button>
            <a
              href="https://www.bls.gov/developers/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0F2942] hover:underline"
            >
              BLS Developer Portal
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          {statusLog && <div className="text-xs text-[#0F766E] font-medium bg-teal-50 border border-teal-200 rounded-lg px-3.5 py-2.5">{statusLog}</div>}
          {errorLog && <div className="text-xs text-[#BE123C] font-medium bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2.5">{errorLog}</div>}
        </section>
      )}

      {/* IMF Python API Tab */}
      {tab === 'imf' && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                IMF Python API &amp; SDMX Integration
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 max-w-[68ch]">
                {isId
                  ? 'Konfigurasi dataset SDMX IMF dan buat skrip Python siap pakai sesuai dokumentasi resmi IMF Data Support.'
                  : 'Configure IMF SDMX parameters and generate ready-to-run Python code referencing the official IMF Data Support guide.'}
              </p>
            </div>
            <a
              href={IMF_DATA_SUPPORT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F2942] border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
            >
              IMF Data Support Docs
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="imf-dataset" className="block text-xs font-medium text-slate-700 mb-1">Dataset / Flow</label>
              <select
                id="imf-dataset"
                value={apiConfig.imfDataset}
                onChange={(e) => {
                  const next = e.target.value;
                  const presetIndicator: Record<string, string> = {
                    CPI: 'CPI._T.IX',
                    MFS_IR: '',
                    ER: '',
                    IL: '',
                    LS: '',
                    BOP: '',
                  };
                  onChangeApiConfig({
                    imfDataset: next,
                    imfIndicator: presetIndicator[next] ?? '',
                  });
                }}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
              >
                <option value="CPI">CPI (Consumer Price Index)</option>
                <option value="MFS_IR">MFS_IR (Interest Rates)</option>
                <option value="ER">ER (Exchange Rates)</option>
                <option value="IL">IL (International Liquidity)</option>
                <option value="LS">LS (Labor Statistics)</option>
                <option value="BOP">BOP (Balance of Payments)</option>
              </select>
            </div>
            <div>
              <label htmlFor="imf-freq" className="block text-xs font-medium text-slate-700 mb-1">Frequency</label>
              <select
                id="imf-freq"
                value={apiConfig.imfFrequency}
                onChange={(e) => onChangeApiConfig({ imfFrequency: e.target.value as 'A' | 'Q' | 'M' })}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
              >
                <option value="M">M (Monthly)</option>
                <option value="Q">Q (Quarterly)</option>
                <option value="A">A (Annual)</option>
              </select>
            </div>
            <div>
              <label htmlFor="imf-ind" className="block text-xs font-medium text-slate-700 mb-1">Indicator Key (Optional)</label>
              <input
                id="imf-ind"
                type="text"
                value={apiConfig.imfIndicator}
                placeholder="Blank = all series"
                onChange={(e) => onChangeApiConfig({ imfIndicator: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="text-xs text-[#0F766E] font-medium">
            {isId ? 'Mode Publik Aktif — SDMX 3.0 & DataMapper tidak memerlukan API key.' : 'Public Mode Active — SDMX 3.0 & DataMapper require no API key.'}
          </div>

          <details className="text-xs text-slate-600">
            <summary className="cursor-pointer font-medium text-slate-500 hover:text-slate-800">
              {isId ? 'Opsi lanjutan: subscription key opsional' : 'Advanced: optional subscription key'}
            </summary>
            <div className="mt-2 max-w-sm relative">
              <input
                id="imf-sub-key"
                type={showImfKey ? 'text' : 'password'}
                value={apiConfig.imfSubscriptionKey}
                onChange={(e) => onChangeApiConfig({ imfSubscriptionKey: e.target.value })}
                placeholder={envStatus.imfEnvConfigured ? 'Set in .env' : 'Optional'}
                className="w-full px-3 pr-9 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                aria-label={showImfKey ? 'Hide IMF key' : 'Show IMF key'}
                onClick={() => setShowImfKey((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showImfKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </details>

          <div className="flex flex-wrap items-center gap-3">
            {onUpdateCountries && (
              <button
                type="button"
                onClick={handleSyncImfCountries}
                disabled={isTesting}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F2942] hover:bg-[#173B5E] disabled:opacity-60 rounded-lg cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`} />
                {isTesting ? 'Syncing...' : isId ? `Sync IMF DataMapper (${countries.length} Negara)` : `Sync IMF DataMapper (${countries.length} Economies)`}
              </button>
            )}
            <button
              type="button"
              onClick={handleTestImfSdmx}
              disabled={isTesting}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0F2942] bg-slate-100 hover:bg-slate-200 border border-slate-300 disabled:opacity-60 rounded-lg cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`} />
              {isTesting ? 'Testing...' : 'Test IMF SDMX Proxy'}
            </button>
          </div>

          {statusLog && <div className="text-xs text-[#0F766E] font-medium bg-teal-50 border border-teal-200 rounded-lg px-3.5 py-2.5">{statusLog}</div>}
          {errorLog && <div className="text-xs text-[#BE123C] font-medium bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2.5">{errorLog}</div>}

          {/* Live Generated Python Snippet */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 border-b border-slate-200">
              <span className="text-xs font-semibold text-slate-800">
                imf_macro_fetch.py (Generated from active config)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyPython}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer"
                >
                  {copiedPy ? <Check className="w-3.5 h-3.5 text-[#0F766E]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedPy ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={() => downloadTextFile('imf_macro_fetch.py', pythonScript, 'text/x-python')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  .py
                </button>
              </div>
            </div>
            <pre className="p-4 text-xs font-mono leading-relaxed bg-[#0F172A] text-slate-100 overflow-x-auto">
              <code>{pythonScript}</code>
            </pre>
          </div>
        </section>
      )}

      {/* MT5 Python Bridge Tab */}
      {tab === 'mt5' && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900">
                {isId ? 'Koneksi MT5 Python (Local Bridge Server)' : 'MT5 Python Connection (Local Bridge Server)'}
              </h2>
              <p className="text-xs text-slate-500 max-w-2xl">
                {isId
                  ? 'Library MetaTrader5 resmi hanya berjalan di Windows bersama aplikasi MT5. Skrip baru ini menjalankan server lokal di komputer Anda (127.0.0.1:8765) agar browser dapat membaca data langsung — tanpa token, tanpa ngrok, dan tanpa terhalang redirect login preview.'
                  : 'The official MetaTrader5 Python library runs on Windows alongside the MT5 terminal. This updated script serves data locally (127.0.0.1:8765) so your browser reads directly with no token, no ngrok, and no preview auth redirect.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href={MQL5_CALENDAR_DOCS.pythonMt5}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F2942] border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                MT5 Docs
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                onClick={() => void handleCopyText(mt5BridgeScript, setCopiedMt5)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                {copiedMt5 ? <Check className="w-3.5 h-3.5 text-[#0F766E]" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedMt5 ? 'Copied' : isId ? 'Salin Skrip' : 'Copy Script'}
              </button>
              <button
                type="button"
                onClick={() => downloadTextFile('vaal_mt5_bridge.py', mt5BridgeScript, 'text/x-python;charset=utf-8;')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F2942] hover:bg-[#173B5E] rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                vaal_mt5_bridge.py
              </button>
            </div>
          </div>

          {/* Local Bridge Mode Card (Recommended for AI Studio Preview) */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-slate-900">
                {isId ? 'Mode Lokal — Direkomendasikan untuk Preview AI Studio' : 'Local Bridge Mode — Recommended for AI Studio Preview'}
              </div>
              <p className="text-[11.5px] text-slate-600 leading-relaxed max-w-3xl">
                {isId
                  ? 'URL preview AI Studio (ais-dev / ais-pre) mengarahkan request POST dari Python/MQL5 ke halaman cek cookie (HTTP 302 __cookie_check.html), sehingga push langsung ke cloud tidak bisa masuk. Jalankan vaal_mt5_bridge.py tanpa env var lalu hubungkan browser ke alamat lokal di bawah ini.'
                  : 'AI Studio preview URLs (ais-dev / ais-pre) redirect external Python/MQL5 POST requests to a cookie check (HTTP 302 __cookie_check.html). Run vaal_mt5_bridge.py without env vars and connect your browser directly to the local address below.'}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
              <div className="flex-1 max-w-sm">
                <label htmlFor="mt5-local-bridge-url" className="block text-[11px] font-medium text-slate-700 mb-1">
                  {isId ? 'URL Bridge Lokal' : 'Local Bridge URL'}
                </label>
                <input
                  id="mt5-local-bridge-url"
                  type="text"
                  value={bridgeUrlInput}
                  onChange={(e) => setBridgeUrlInput(e.target.value)}
                  placeholder="http://127.0.0.1:8765"
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
                />
              </div>
              <div className="flex items-center gap-2">
                {onConnectLocalBridge && (
                  <button
                    type="button"
                    onClick={() => void handleConnectBridgeClick()}
                    disabled={isConnectingBridge}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F2942] hover:bg-[#173B5E] disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isConnectingBridge ? 'animate-spin' : ''}`} />
                    {isConnectingBridge
                      ? isId ? 'Menghubungkan...' : 'Connecting...'
                      : localBridgeEnabled
                        ? isId ? 'Hubungkan Ulang' : 'Reconnect'
                        : isId ? 'Hubungkan Bridge Lokal' : 'Connect Local Bridge'}
                  </button>
                )}
                {localBridgeEnabled && onDisconnectLocalBridge && (
                  <button
                    type="button"
                    onClick={onDisconnectLocalBridge}
                    className="inline-flex items-center px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    {isId ? 'Putuskan' : 'Disconnect'}
                  </button>
                )}
              </div>
            </div>

            {localBridgeError && (
              <div className="text-xs text-[#BE123C] font-medium bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2.5">
                {localBridgeError}
              </div>
            )}

            {localBridgeEnabled && !localBridgeError && mt5Status?.connected && (
              <div className="text-xs text-[#0F766E] font-medium bg-teal-50 border border-teal-200 rounded-lg px-3.5 py-2.5">
                {isId
                  ? `Terhubung ke Bridge Lokal (${localBridgeUrl})${mt5Status.broker ? ` — ${mt5Status.broker}` : ''}. Data live siap di halaman Assets.`
                  : `Connected to Local Bridge (${localBridgeUrl})${mt5Status.broker ? ` — ${mt5Status.broker}` : ''}. Live data ready on the Assets page.`}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-[11px] font-mono text-slate-600 pt-1">
              <span>1) pip install MetaTrader5</span>
              <span>2) python vaal_mt5_bridge.py</span>
              <span className="font-sans text-slate-500">
                {isId
                  ? '3) Jika Chrome meminta izin "Local network access", klik Allow.'
                  : '3) If Chrome prompts for "Local network access", click Allow.'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1">
              <div className="text-slate-500">{isId ? 'Status Koneksi Bridge' : 'Bridge Connection Status'}</div>
              <div className={`font-semibold ${mt5Status?.connected ? 'text-[#0F766E]' : 'text-slate-900'}`}>
                {mt5Status?.connected
                  ? localBridgeEnabled ? 'Connected (Local Pull Live)' : 'Connected (Server Push Live)'
                  : localBridgeEnabled
                    ? isId ? 'Menunggu bridge lokal...' : 'Waiting for local bridge...'
                    : isId ? 'Offline / Calibrated Preview' : 'Offline / Calibrated Preview'}
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                {mt5Status?.broker ? mt5Status.broker : 'No broker connected yet'}
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1">
              <div className="text-slate-500">{isId ? 'Simbol Aktif' : 'Active Symbols'}</div>
              <div className="font-mono text-slate-900 font-semibold">
                {mt5Status?.symbols?.length ? `${mt5Status.symbols.length} symbols` : '—'}
              </div>
              <div className="text-[11px] font-mono text-slate-500 truncate">
                {mt5Status?.symbols?.length ? mt5Status.symbols.join(', ') : 'XAUUSD, XAGUSD, EURUSD, GBPUSD...'}
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1">
              <div className="text-slate-500">{isId ? 'Terakhir Diterima' : 'Last Received Snapshot'}</div>
              <div className="font-mono text-slate-900 font-semibold">
                {mt5Status?.lastHeartbeat ? mt5Status.lastHeartbeat.slice(0, 19).replace('T', ' ') + ' UTC' : '—'}
              </div>
              <div className="text-[11px] text-slate-500">
                {localBridgeEnabled ? localBridgeUrl : 'http://127.0.0.1:8765'}
              </div>
            </div>
          </div>

          <details className="text-xs text-slate-600 border border-slate-200 rounded-lg px-4 py-3 bg-white">
            <summary className="cursor-pointer font-medium text-slate-700 hover:text-slate-900">
              {isId ? 'Mode Opsional: Server Self-Hosted (--push)' : 'Optional Mode: Self-Hosted Server (--push)'}
            </summary>
            <div className="mt-2.5 space-y-2 text-[11.5px]">
              <p className="text-slate-500">
                {isId
                  ? 'Hanya gunakan mode push jika Anda men-deploy aplikasi sendiri tanpa login cookie browser. Untuk preview AI Studio, gunakan Mode Lokal di atas.'
                  : 'Only use push mode if you self-host this app without browser cookie authentication. For AI Studio previews, use Local Bridge Mode above.'}
              </p>
              <div className="flex items-center gap-1.5">
                <code className="text-[11px] font-mono bg-slate-100 px-2 py-1 rounded text-slate-800 truncate">{mt5PushIngestUrl}</code>
                <button
                  type="button"
                  aria-label="Copy MT5 market push ingest URL"
                  onClick={() => void handleCopyText(mt5PushIngestUrl, setCopiedMt5Url)}
                  className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer shrink-0"
                >
                  {copiedMt5Url ? <Check className="w-3 h-3 text-[#0F766E]" /> : <Copy className="w-3 h-3" />}
                </button>
              </div>
              <div className="font-mono text-[11px] text-slate-500">
                pip install MetaTrader5 requests &amp;&amp; python vaal_mt5_bridge.py --push
              </div>
            </div>
          </details>

          <pre className="p-4 text-[11px] font-mono leading-relaxed bg-[#0F172A] text-slate-100 rounded-xl overflow-x-auto max-h-96">
            <code>{mt5BridgeScript}</code>
          </pre>
        </section>
      )}

      {/* MQL5 Calendar EA Setup Tab */}
      {tab === 'calendar' && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900">
                MQL5 Calendar EA Setup (VaalCalendarExporter.mq5)
              </h2>
              <p className="text-xs text-slate-500 max-w-2xl">
                {isId
                  ? 'Pasang Expert Advisor ini di MetaTrader 5 untuk mengirim snapshot kalender ekonomi (MqlCalendarCountry, MqlCalendarEvent, MqlCalendarValue) langsung ke bridge lokal vaal_mt5_bridge.py di komputer Anda, lalu otomatis tampil di Economic Calendar & Data.'
                  : 'Attach this Expert Advisor in MetaTrader 5 to push economic calendar snapshots (MqlCalendarCountry, MqlCalendarEvent, MqlCalendarValue) directly to your local vaal_mt5_bridge.py server, then view them live in Economic Calendar & Data.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopyText(mql5EaScript, setCopiedEa)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                {copiedEa ? <Check className="w-3.5 h-3.5 text-[#0F766E]" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedEa ? 'Copied' : isId ? 'Salin EA' : 'Copy EA'}
              </button>
              <button
                type="button"
                onClick={() => downloadTextFile('VaalCalendarExporter.mq5', mql5EaScript, 'text/plain;charset=utf-8;')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F2942] hover:bg-[#173B5E] rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                VaalCalendarExporter.mq5
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1">
              <div className="text-slate-500">{isId ? 'Status Snapshot Kalender' : 'Calendar Snapshot Status'}</div>
              <div className={`font-semibold ${mt5Status?.lastCalendarSnapshot ? 'text-[#0F766E]' : 'text-slate-900'}`}>
                {mt5Status?.lastCalendarSnapshot ? 'Live Connected' : isId ? 'Menunggu push EA' : 'Waiting for EA push'}
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                {mt5Status?.calendarEventCount ?? 0} {isId ? 'event tersimpan' : 'events buffered'}
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1">
              <div className="text-slate-500">{isId ? 'Endpoint Lokal Default (POST)' : 'Default Local Endpoint (POST)'}</div>
              <div className="flex items-center gap-1.5">
                <code className="text-[11px] font-mono text-slate-800 truncate">{calendarLocalIngestUrl}</code>
                <button
                  type="button"
                  aria-label="Copy local calendar ingest URL"
                  onClick={() => void handleCopyText(calendarLocalIngestUrl, setCopiedEaUrl)}
                  className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer shrink-0"
                >
                  {copiedEaUrl ? <Check className="w-3 h-3 text-[#0F766E]" /> : <Copy className="w-3 h-3" />}
                </button>
              </div>
              <div className="text-[11px] text-slate-500">
                {isId ? 'Izinkan http://127.0.0.1:8765 di MT5 Allow WebRequest.' : 'Allow http://127.0.0.1:8765 in MT5 Allow WebRequest.'}
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1">
              <div className="text-slate-500">{isId ? 'Snapshot Terakhir' : 'Last Snapshot'}</div>
              <div className="font-mono text-slate-900 font-semibold">
                {mt5Status?.lastCalendarSnapshot ? mt5Status.lastCalendarSnapshot.slice(0, 19).replace('T', ' ') + ' UTC' : '—'}
              </div>
              <div className="text-[11px] text-slate-500">
                Tools → Options → Expert Advisors
              </div>
            </div>
          </div>

          <details className="text-xs text-slate-600 border border-slate-200 rounded-lg px-4 py-3 bg-white">
            <summary className="cursor-pointer font-medium text-slate-700 hover:text-slate-900">
              {isId ? 'Endpoint Cloud Opsional (Server Self-Hosted)' : 'Optional Cloud Endpoint (Self-Hosted Server)'}
            </summary>
            <div className="mt-2 space-y-1 text-[11.5px]">
              <p className="text-slate-500">
                {isId
                  ? 'Hanya dipakai jika server aplikasi Anda publik tanpa redirect login cookie. Untuk preview AI Studio, gunakan endpoint lokal 127.0.0.1:8765 di atas bersama vaal_mt5_bridge.py.'
                  : 'Only use if your app server is publicly accessible without cookie auth redirects. For AI Studio previews, use the local 127.0.0.1:8765 endpoint above with vaal_mt5_bridge.py.'}
              </p>
              <code className="block text-[11px] font-mono bg-slate-100 px-2 py-1 rounded text-slate-800 truncate">{calendarPushIngestUrl}</code>
            </div>
          </details>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <a
              href={MQL5_CALENDAR_DOCS.calendarDocs}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-md text-[#0F2942]"
            >
              Calendar API Docs <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={MQL5_CALENDAR_DOCS.calendarBook}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-md text-[#0F2942]"
            >
              MQL5 Book Guide <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={MQL5_CALENDAR_DOCS.calendarStructs}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-md text-[#0F2942]"
            >
              MqlCalendar Structs <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <pre className="p-4 text-[11px] font-mono leading-relaxed bg-[#0F172A] text-slate-100 rounded-xl overflow-x-auto max-h-96">
            <code>{mql5EaScript}</code>
          </pre>
        </section>
      )}

      {/* Original Blueprint Reference Tab */}
      {tab === 'blueprint' && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Original Research Framework Reference
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              BROKER HUNT — ADP Quantitative Research Framework (attached blueprint)
            </p>
          </div>
          <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
            <img
              src="/assets/aistudio/ADP_QT_Research_Framework_3067ced2.jpeg"
              alt="Broker Hunt ADP Quantitative Research Framework original architecture diagram"
              referrerPolicy="no-referrer"
              className="w-full h-auto block"
            />
          </div>
        </section>
      )}
    </div>
  );
}
