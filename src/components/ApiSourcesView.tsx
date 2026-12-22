import { useEffect, useState } from 'react';
import { Check, Copy, Download, ExternalLink, Eye, EyeOff, RefreshCw } from 'lucide-react';
import { ApiConfigState, EconomicIndicator, Language } from '../types/framework';
import { IMF_DATA_SUPPORT_URL } from '../data/seedData';
import { downloadTextFile } from '../utils/exportUtils';

import { ADP_SERIES_CONFIG } from '../data/adpForecastSeed';

interface ApiSourcesViewProps {
  lang: Language;
  initialTab?: 'fred' | 'bls' | 'imf' | 'blueprint';
  apiConfig: ApiConfigState;
  indicators: EconomicIndicator[];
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
  onChangeApiConfig,
  onSyncIndicatorSeries,
  onSyncAdpForecastSeries,
  onSyncAllAdpSeries,
  adpLiveCount = 0,
}: ApiSourcesViewProps) {
  const isId = lang === 'id';
  const [tab, setTab] = useState<'fred' | 'bls' | 'imf' | 'blueprint'>(initialTab);
  const [showFredKey, setShowFredKey] = useState(false);
  const [showBlsKey, setShowBlsKey] = useState(false);
  const [showImfKey, setShowImfKey] = useState(false);
  const [envStatus, setEnvStatus] = useState<EnvStatus>({
    fredEnvConfigured: false,
    blsEnvConfigured: false,
    imfEnvConfigured: false,
  });

  const [fredSeriesInput, setFredSeriesInput] = useState('PCEPILFE');
  const [blsSeriesInput, setBlsSeriesInput] = useState('LNS14000000, CES0000000001');
  const [statusLog, setStatusLog] = useState<string | null>(null);
  const [errorLog, setErrorLog] = useState<string | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [copiedPy, setCopiedPy] = useState(false);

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
          observationStart: apiConfig.fredStartDate,
          limit: 60,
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
      <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
        {([
          { id: 'fred', label: 'FRED API' },
          { id: 'bls', label: 'BLS Public API v2' },
          { id: 'imf', label: 'IMF Python API' },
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
              Server `.env` status:{' '}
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
                ? 'API publik BLS dapat digunakan tanpa key (kuota terbatas) atau dengan registration key opsional.'
                : 'Works publicly without a key (25 requests/day) or with an optional BLS registration key.'}
            </p>
            <div className="text-xs text-slate-600 mt-2">
              Server `.env` status:{' '}
              <strong>{envStatus.blsEnvConfigured ? 'BLS_API_KEY configured' : 'Public mode / optional key below'}</strong>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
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

            <div>
              <label htmlFor="bls-key" className="block text-xs font-medium text-slate-700 mb-1.5">
                Registration Key (Optional)
              </label>
              <div className="relative">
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
            </div>
          </div>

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

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
            <div>
              <label htmlFor="imf-sub-key" className="block text-xs font-medium text-slate-700 mb-1">Subscription Key (Optional)</label>
              <div className="relative">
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
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleTestImfSdmx}
              disabled={isTesting}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F2942] hover:bg-[#173B5E] disabled:opacity-60 rounded-lg cursor-pointer"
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
