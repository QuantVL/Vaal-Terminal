import { useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  RefreshCw,
  Upload,
} from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AdpForecastModelConfig,
  AdpForecastResult,
  Language,
  NavSection,
} from '../types/framework';
import { ADP_ANATOMY_SEGMENTS, ADP_SERIES_CONFIG } from '../data/adpForecastSeed';
import { downloadTextFile, exportAdpForecastCsv } from '../utils/exportUtils';

interface AdpForecastViewProps {
  lang: Language;
  forecast: AdpForecastResult;
  modelConfig: AdpForecastModelConfig;
  marketConsensus: number;
  hasFredKey: boolean;
  onChangeModelConfig: (patch: Partial<AdpForecastModelConfig>) => void;
  onChangeConsensus: (value: number) => void;
  onSyncAllAdpSeries: () => Promise<{ synced: number; failed: string[] }>;
  onSyncSingleSeries: (seriesId: string) => Promise<{ ok: boolean; message: string }>;
  onUploadManualCsv: (seriesId: string, observations: Array<{ date: string; value: number }>) => void;
  onNavigate: (section: NavSection, subTab?: string) => void;
}

export function AdpForecastView({
  lang,
  forecast,
  modelConfig,
  marketConsensus,
  hasFredKey,
  onChangeModelConfig,
  onChangeConsensus,
  onSyncAllAdpSeries,
  onSyncSingleSeries,
  onUploadManualCsv,
  onNavigate,
}: AdpForecastViewProps) {
  const isId = lang === 'id';
  const [tab, setTab] = useState<'nowcast' | 'forecast' | 'pipeline'>('nowcast');
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const signalStyle =
    forecast.nowcast.signal === 'HAWKISH'
      ? 'text-[#BE123C] bg-[#FFF1F2] border-[#FECDD3]'
      : forecast.nowcast.signal === 'DOVISH'
      ? 'text-[#0F766E] bg-[#F0FDFA] border-[#99F6E4]'
      : 'text-slate-700 bg-slate-50 border-slate-200';

  const handleBatchSync = async () => {
    setIsSyncing(true);
    setSyncMessage(null);
    setSyncError(null);
    try {
      const res = await onSyncAllAdpSeries();
      if (res.synced > 0) {
        setSyncMessage(
          isId
            ? `${res.synced}/${forecast.totalSeriesCount} seri FRED berhasil disinkronkan.${res.failed.length ? ` Gagal: ${res.failed.join(', ')}` : ''}`
            : `Synced ${res.synced}/${forecast.totalSeriesCount} FRED series.${res.failed.length ? ` Failed: ${res.failed.join(', ')}` : ''}`
        );
      } else {
        setSyncError(
          isId
            ? 'Gagal menarik data FRED. Pastikan FRED API Key sudah diisi di menu Sumber Data & API.'
            : 'Unable to fetch FRED series. Please configure your FRED API Key under API & Data Sources.'
        );
      }
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'FRED sync failed.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSingleSync = async (id: string) => {
    setIsSyncing(true);
    setSyncMessage(null);
    setSyncError(null);
    try {
      const res = await onSyncSingleSeries(id);
      if (res.ok) setSyncMessage(res.message);
      else setSyncError(res.message);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleIsmCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const parsed: Array<{ date: string; value: number }> = [];
      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(/[;,]/).map((c) => c.trim().replace(/^"|"$/g, ''));
        if (cols.length < 2) continue;
        const d = cols[0];
        const v = Number(cols[1]);
        if (/^\d{4}-\d{2}/.test(d) && Number.isFinite(v)) {
          parsed.push({ date: d.length === 7 ? `${d}-01` : d.slice(0, 10), value: v });
        }
      }
      if (parsed.length < 6) {
        setSyncError(
          isId
            ? 'CSV minimal memiliki 6 baris valid dengan format kolom: date,value (misal 2026-01-01,51.2).'
            : 'CSV needs at least 6 valid rows formatted as date,value.'
        );
        return;
      }
      onUploadManualCsv('DGORDER', parsed);
      setSyncMessage(
        isId
          ? `Berhasil memuat ${parsed.length} observasi CSV eksternal sebagai proksi ISM/DGORDER.`
          : `Loaded ${parsed.length} external CSV observations into DGORDER proxy.`
      );
      setSyncError(null);
    } catch {
      setSyncError(isId ? 'Gagal membaca file CSV.' : 'Failed to read CSV file.');
    } finally {
      e.target.value = '';
    }
  };

  const signalJsonText = JSON.stringify(forecast.latestSignalJson, null, 2);

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(signalJsonText);
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const fanChartData = forecast.horizons.map((h) => ({
    label: `${h.label} (${h.targetMonth})`,
    median: h.median,
    directRidge: h.directRidgeMom,
    bvar: h.bvarMom,
    band: [h.p10, h.p90] as [number, number],
    p10: h.p10,
    p90: h.p90,
  }));

  return (
    <div className="space-y-6">
      {/* Hero Summary & Integration Control */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-2 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{isId ? 'Pipeline Kuantitatif ADP' : 'ADP Quantitative Pipeline'}</span>
              <span aria-hidden="true">·</span>
              <span>Target {forecast.releaseTarget}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                FRED Live {forecast.liveSeriesCount}/{forecast.totalSeriesCount}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                {isId ? 'ADP Nowcasting & Forecasting' : 'ADP Nowcasting & Forecasting'}
              </h2>
              <span className={`px-2.5 py-1 text-xs font-semibold border rounded-md ${signalStyle}`}>
                Signal: {forecast.nowcast.signal} ({forecast.nowcast.zGap >= 0 ? '+' : ''}
                {forecast.nowcast.zGap.toFixed(2)}σ)
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-[72ch]">
              {isId
                ? 'Menggabungkan 13 seri FRED API (RidgeCV + DFM Kalman ragged-edge) untuk prediksi bulan berjalan serta BVAR + Direct Multi-Step untuk proyeksi t+1 hingga t+6. Terhubung langsung ke Quant Engine & Simulasi Monte Carlo.'
                : 'Combines 13 FRED series (RidgeCV + DFM-Kalman ragged edge) for current-month nowcasting and BVAR + Direct Multi-Step models for t+1 to t+6 horizons, feeding the Quant Engine and Monte Carlo simulation.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleBatchSync}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F2942] hover:bg-[#173B5E] disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing
                ? isId
                  ? 'Sinkronisasi...'
                  : 'Syncing...'
                : isId
                ? 'Sync FRED (13 Seri)'
                : 'Sync FRED (13 Series)'}
            </button>
            <button
              type="button"
              onClick={() => exportAdpForecastCsv(forecast)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => downloadTextFile('latest_signal.json', signalJsonText, 'application/json')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              JSON
            </button>
          </div>
        </div>

        {/* Feed-to-Quant Toggle Strip */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-4 border-t border-slate-100">
          <label className="inline-flex items-center gap-2.5 text-xs font-medium text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={modelConfig.useForecastInQuant}
              onChange={(e) => onChangeModelConfig({ useForecastInQuant: e.target.checked })}
              className="w-4 h-4 accent-[#0F2942] rounded"
            />
            <span>
              {isId
                ? 'Gunakan Ensemble Nowcast & Error Std ini sebagai input Quant Engine & Monte Carlo'
                : 'Use Ensemble Nowcast & Error Std as input for Quant Engine & Monte Carlo'}
            </span>
          </label>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            {!hasFredKey && (
              <button
                type="button"
                onClick={() => onNavigate('apis', 'fred')}
                className="text-[#B45309] font-medium hover:underline cursor-pointer"
              >
                {isId ? 'Input FRED API Key →' : 'Configure FRED API Key →'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('engine', 'montecarlo')}
              className="inline-flex items-center gap-1 text-[#0F2942] font-medium hover:underline cursor-pointer"
            >
              {isId ? 'Buka Quant & Simulasi' : 'Open Quant & Sim'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {syncMessage && (
          <div className="text-xs text-[#0F766E] font-medium bg-teal-50 border border-teal-200 rounded-lg px-3.5 py-2.5">
            {syncMessage}
          </div>
        )}
        {syncError && (
          <div className="text-xs text-[#BE123C] font-medium bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2.5">
            {syncError}
          </div>
        )}
      </section>

      {/* Core KPI Row */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Ensemble Nowcast</div>
          <div className="text-xl font-mono font-semibold tabular-nums text-[#0F2942] mt-1">
            {forecast.nowcast.ensembleMom.toFixed(1)}K
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            vs Cons. {forecast.nowcast.marketConsensus.toFixed(1)}K
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">RidgeCV (L2)</div>
          <div className="text-xl font-mono font-semibold tabular-nums text-slate-900 mt-1">
            {forecast.nowcast.ridgeMom.toFixed(1)}K
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            α={forecast.selectedRidgeAlpha} · RMSE {forecast.evaluation.ridgeRmse}K
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">DFM + Kalman</div>
          <div className="text-xl font-mono font-semibold tabular-nums text-slate-900 mt-1">
            {forecast.nowcast.dfmKalmanMom.toFixed(1)}K
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            f_t={forecast.nowcast.latentFactorLatest.toFixed(2)} · RMSE {forecast.evaluation.dfmRmse}K
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Surprise Z_gap</div>
          <div
            className={`text-xl font-mono font-semibold tabular-nums mt-1 ${
              forecast.nowcast.signal === 'HAWKISH'
                ? 'text-[#BE123C]'
                : forecast.nowcast.signal === 'DOVISH'
                ? 'text-[#0F766E]'
                : 'text-slate-900'
            }`}
          >
            {forecast.nowcast.zGap >= 0 ? '+' : ''}
            {forecast.nowcast.zGap.toFixed(2)}σ
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            σ_err = {forecast.nowcast.histErrorStd.toFixed(1)}K
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4 col-span-2 lg:col-span-1">
          <div className="text-xs text-slate-500">Walk-Forward OOS</div>
          <div className="text-xl font-mono font-semibold tabular-nums text-slate-900 mt-1">
            {forecast.evaluation.ensembleRmse.toFixed(1)}K
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            R²={forecast.evaluation.ensembleR2.toFixed(2)} · n={forecast.evaluation.evalSampleSize}
          </div>
        </div>
      </section>

      {/* Sub-navigation Tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
        {([
          { id: 'nowcast', label: isId ? 'Nowcast & Walk-Forward' : 'Nowcast & Walk-Forward' },
          { id: 'forecast', label: isId ? 'Proyeksi t+1 s.d. t+6' : 'Forecast t+1 to t+6' },
          { id: 'pipeline', label: isId ? '13 Seri FRED & Signal JSON' : '13 FRED Series & JSON' },
        ] as const).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === item.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Nowcast & Walk-Forward */}
      {tab === 'nowcast' && (
        <div className="space-y-6">
          {/* Interactive Controls */}
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-slate-900 mb-4">
              {isId ? 'Parameter Model Nowcasting & Sinyal' : 'Nowcasting & Signal Parameters'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 text-xs">
              <div>
                <div className="flex justify-between mb-1.5">
                  <label htmlFor="fc-consensus" className="font-medium text-slate-700">
                    {isId ? 'Konsensus Pasar (K)' : 'Market Consensus (K)'}
                  </label>
                  <span className="font-mono tabular-nums">{marketConsensus}K</span>
                </div>
                <input
                  id="fc-consensus"
                  type="number"
                  step={5}
                  value={marketConsensus}
                  onChange={(e) => onChangeConsensus(Number(e.target.value))}
                  className="w-full px-3 py-1.5 font-mono border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1.5">
                  <label htmlFor="fc-ens-w" className="font-medium text-slate-700">
                    Ridge vs DFM Weight
                  </label>
                  <span className="font-mono tabular-nums">
                    {Math.round(modelConfig.ensembleRidgeWeight * 100)}% / {Math.round((1 - modelConfig.ensembleRidgeWeight) * 100)}%
                  </span>
                </div>
                <input
                  id="fc-ens-w"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={modelConfig.ensembleRidgeWeight}
                  onChange={(e) => onChangeModelConfig({ ensembleRidgeWeight: Number(e.target.value) })}
                  className="w-full accent-[#0F2942]"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1.5">
                  <label htmlFor="fc-dfm-phi" className="font-medium text-slate-700">
                    DFM Persistence (Φ)
                  </label>
                  <span className="font-mono tabular-nums">{modelConfig.dfmPhi.toFixed(2)}</span>
                </div>
                <input
                  id="fc-dfm-phi"
                  type="range"
                  min={0.2}
                  max={0.95}
                  step={0.02}
                  value={modelConfig.dfmPhi}
                  onChange={(e) => onChangeModelConfig({ dfmPhi: Number(e.target.value) })}
                  className="w-full accent-[#0F2942]"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1.5">
                  <label htmlFor="fc-z-th" className="font-medium text-slate-700">
                    Signal Threshold (Z_gap)
                  </label>
                  <span className="font-mono tabular-nums">±{modelConfig.signalZThreshold.toFixed(1)}σ</span>
                </div>
                <input
                  id="fc-z-th"
                  type="range"
                  min={0.5}
                  max={2.5}
                  step={0.1}
                  value={modelConfig.signalZThreshold}
                  onChange={(e) => onChangeModelConfig({ signalZThreshold: Number(e.target.value) })}
                  className="w-full accent-[#B45309]"
                />
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={modelConfig.simulateRaggedEdge}
                  onChange={(e) => onChangeModelConfig({ simulateRaggedEdge: e.target.checked })}
                  className="w-3.5 h-3.5 accent-[#0F2942]"
                />
                <span>
                  {isId
                    ? 'Simulasi Ragged Edge (H-1: target NPPTTL bulan berjalan dianggap NaN)'
                    : 'Simulate Ragged Edge (H-1: mask latest target NPPTTL as NaN)'}
                </span>
              </label>
              <span className="text-[11px] font-mono text-slate-500">
                Anti look-ahead Z-score window: {modelConfig.rollingZWindow}m (shifted +1m)
              </span>
            </div>
          </section>

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-slate-900 mb-1">
                Walk-Forward Expanding Window (Actual vs Nowcast)
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                {isId ? 'Perubahan ADP bulanan (K): Aktual vs Ensemble, RidgeCV, dan DFM-Kalman' : 'Monthly ADP change (K): Actual vs Ensemble, RidgeCV, and DFM-Kalman'}
              </p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={forecast.walkForwardSeries} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#64748B' }} minTickGap={24} />
                    <YAxis tick={{ fontSize: 10.5, fill: '#64748B' }} />
                    <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#CBD5E1', fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 11.5 }} />
                    <Line type="monotone" dataKey="actual" name="Actual ADP" stroke="#0F172A" strokeWidth={2.2} dot={{ r: 2 }} connectNulls={false} isAnimationActive={false} />
                    <Line type="monotone" dataKey="ensemblePred" name="Ensemble" stroke="#B45309" strokeWidth={2} dot={false} isAnimationActive={false} />
                    <Line type="monotone" dataKey="ridgePred" name="RidgeCV" stroke="#0F2942" strokeWidth={1.4} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
                    <Line type="monotone" dataKey="dfmPred" name="DFM-Kalman" stroke="#0F766E" strokeWidth={1.4} strokeDasharray="2 2" dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-slate-900 mb-1">
                DFM Latent Labor Factor (f_t)
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                {isId ? 'Faktor laten kondisi pasar tenaga kerja riil hasil ekstraksi Kalman Filter' : 'Unobserved real-economy labor factor extracted by Kalman Filter'}
              </p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={forecast.walkForwardSeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#64748B' }} minTickGap={24} />
                    <YAxis tick={{ fontSize: 10.5, fill: '#64748B' }} />
                    <ReferenceLine y={0} stroke="#0F172A" strokeWidth={1} />
                    <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#CBD5E1', fontSize: 12 }} />
                    <Bar dataKey="latentFactor" name="Latent Factor f_t" fill="#0F766E" radius={[2, 2, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* Tab 2: Multi-Step Forecast t+1 to t+6 */}
      {tab === 'forecast' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Direct Multi-Step Quantile &amp; BVAR Projections (t+1 to t+6)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isId ? 'Median gabungan Direct Ridge + BVAR Minnesota Prior beserta pita ketidakpastian P10–P90.' : 'Combined Direct Ridge + BVAR Minnesota Prior median with P10–P90 uncertainty band.'}
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <label htmlFor="bvar-tight" className="text-slate-600 font-medium whitespace-nowrap">
                  BVAR λ₁: <span className="font-mono">{modelConfig.bvarTightness.toFixed(2)}</span>
                </label>
                <input
                  id="bvar-tight"
                  type="range"
                  min={0.1}
                  max={0.8}
                  step={0.05}
                  value={modelConfig.bvarTightness}
                  onChange={(e) => onChangeModelConfig({ bvarTightness: Number(e.target.value) })}
                  className="w-28 accent-[#0F2942]"
                />
              </div>
            </div>

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={fanChartData} margin={{ top: 10, right: 16, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 10.5, fill: '#64748B' }} />
                  <ReferenceLine
                    y={marketConsensus}
                    stroke="#64748B"
                    strokeDasharray="4 4"
                    label={{
                      value: `Consensus ${marketConsensus}K`,
                      position: 'insideBottomRight',
                      fontSize: 10,
                      fill: '#475569',
                      offset: 4,
                    }}
                  />
                  <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#CBD5E1', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11.5 }} />
                  <Area type="monotone" dataKey="band" name="P10–P90 Band" fill="#DBEAFE" stroke="#93C5FD" strokeWidth={1} isAnimationActive={false} />
                  <Line type="monotone" dataKey="median" name="Median Forecast" stroke="#0F2942" strokeWidth={2.4} dot={{ r: 4 }} isAnimationActive={false} />
                  <Line type="monotone" dataKey="directRidge" name="Direct Ridge" stroke="#B45309" strokeWidth={1.6} strokeDasharray="4 3" dot={{ r: 2.5 }} isAnimationActive={false} />
                  <Line type="monotone" dataKey="bvar" name="BVAR" stroke="#0F766E" strokeWidth={1.6} dot={{ r: 2.5 }} isAnimationActive={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 text-sm font-semibold text-slate-900">
                Horizon Prediction Intervals (K)
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                    <tr>
                      <th className="py-2.5 px-4">Horizon</th>
                      <th className="py-2.5 px-3">Month</th>
                      <th className="py-2.5 px-3 text-right">P10</th>
                      <th className="py-2.5 px-3 text-right">Median</th>
                      <th className="py-2.5 px-3 text-right">P90</th>
                      <th className="py-2.5 px-4 text-right">RMSE</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {forecast.horizons.map((h) => (
                      <tr key={h.label} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{h.label}</td>
                        <td className="py-2.5 px-3 text-slate-600">{h.targetMonth}</td>
                        <td className="py-2.5 px-3 text-right text-[#0F766E]">{h.p10.toFixed(1)}K</td>
                        <td className="py-2.5 px-3 text-right font-semibold text-[#0F2942]">{h.median.toFixed(1)}K</td>
                        <td className="py-2.5 px-3 text-right text-[#BE123C]">{h.p90.toFixed(1)}K</td>
                        <td className="py-2.5 px-4 text-right text-slate-500">{h.oosRmse.toFixed(1)}K</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 text-sm font-semibold text-slate-900">
                BVAR Joint System Path (Lag p={modelConfig.bvarLag})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                    <tr>
                      <th className="py-2.5 px-4">Step</th>
                      <th className="py-2.5 px-3 text-right">ADP (K)</th>
                      <th className="py-2.5 px-3 text-right">ICSA_z</th>
                      <th className="py-2.5 px-3 text-right">JTSJOL_z</th>
                      <th className="py-2.5 px-4 text-right">T10Y2Y_z</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {forecast.bvarProjection.map((row) => (
                      <tr key={row.label} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-medium text-slate-800">{row.label} ({row.month})</td>
                        <td className="py-2.5 px-3 text-right font-semibold text-slate-900">{row.adpMom.toFixed(1)}K</td>
                        <td className="py-2.5 px-3 text-right text-slate-600">{row.claimsZ >= 0 ? '+' : ''}{row.claimsZ.toFixed(2)}</td>
                        <td className="py-2.5 px-3 text-right text-slate-600">{row.joltsZ >= 0 ? '+' : ''}{row.joltsZ.toFixed(2)}</td>
                        <td className="py-2.5 px-4 text-right text-slate-600">{row.spreadZ >= 0 ? '+' : ''}{row.spreadZ.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* Tab 3: 13 FRED Series Pipeline, Anatomy & JSON Output */}
      {tab === 'pipeline' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-b border-slate-200">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  13 FRED API Series — ETL, Transform &amp; Rolling Z-Score
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isId ? 'Menggunakan koneksi FRED API terpadu yang sama dengan halaman Sumber Data & API.' : 'Uses the unified FRED API key configured in API & Data Sources.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv"
                  className="hidden"
                  onChange={handleIsmCsvFile}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {isId ? 'Upload CSV ISM Proxy' : 'Upload ISM Proxy CSV'}
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                  <tr>
                    <th className="py-2.5 px-4">Series ID</th>
                    <th className="py-2.5 px-3">Indicator</th>
                    <th className="py-2.5 px-3">Role / Freq</th>
                    <th className="py-2.5 px-3">Agg / Trans</th>
                    <th className="py-2.5 px-3 text-right">Latest Raw</th>
                    <th className="py-2.5 px-3 text-right">Rolling Z</th>
                    <th className="py-2.5 px-3 text-right">Ridge β</th>
                    <th className="py-2.5 px-3">Source</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ADP_SERIES_CONFIG.map((cfg) => {
                    const feat = forecast.features.find((f) => f.id === cfg.id);
                    return (
                      <tr key={cfg.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-mono font-semibold text-[#0F2942]">{cfg.id}</td>
                        <td className="py-2.5 px-3 text-slate-900">{cfg.shortLabel}</td>
                        <td className="py-2.5 px-3 text-slate-600 capitalize">{cfg.role} · {cfg.frequency}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-600">{cfg.agg} / {cfg.transform}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                          {feat ? feat.latestRaw : 'Target'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {feat ? `${feat.rollingZ >= 0 ? '+' : ''}${feat.rollingZ.toFixed(2)}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {feat ? `${feat.ridgeCoef >= 0 ? '+' : ''}${feat.ridgeCoef.toFixed(2)}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-slate-500">
                          {feat ? feat.sourceTag : cfg.role === 'target' ? (forecast.liveSeriesCount > 0 ? 'Synced/Base' : 'Calibrated') : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            disabled={isSyncing}
                            onClick={() => handleSingleSync(cfg.id)}
                            className="text-[11px] font-medium text-[#0F2942] hover:underline disabled:opacity-50 cursor-pointer"
                          >
                            Sync
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* outputs/latest_signal.json */}
            <section className="border border-slate-200 rounded-xl overflow-hidden bg-white">
              <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 border-b border-slate-200">
                <span className="text-xs font-semibold text-slate-800">
                  outputs/latest_signal.json
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyJson}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer"
                  >
                    {copiedJson ? <Check className="w-3.5 h-3.5 text-[#0F766E]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedJson ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadTextFile('latest_signal.json', signalJsonText, 'application/json')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    .json
                  </button>
                </div>
              </div>
              <pre className="p-4 text-xs font-mono leading-relaxed bg-[#0F172A] text-slate-100 overflow-x-auto max-h-80">
                <code>{signalJsonText}</code>
              </pre>
            </section>

            {/* ADP Report Anatomy */}
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Anatomi Laporan ADP National Employment
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  ADP Research Institute &amp; Stanford Digital Economy Lab (&gt;25 juta pekerja swasta AS)
                </p>
              </div>
              <div className="space-y-3 text-xs">
                <div>
                  <div className="font-semibold text-slate-800 mb-1.5">Sektor Industri</div>
                  <div className="space-y-1.5">
                    {ADP_ANATOMY_SEGMENTS.industries.map((ind) => (
                      <div key={ind.name} className="flex justify-between gap-2 bg-slate-50 rounded-lg px-3 py-2">
                        <div>
                          <div className="font-medium text-slate-900">{ind.name}</div>
                          <div className="text-[11px] text-slate-500">{ind.detail}</div>
                        </div>
                        <span className="font-mono font-semibold text-slate-700 shrink-0">{ind.sharePct}%</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="font-semibold text-slate-800 mb-1.5">Ukuran Perusahaan &amp; Wilayah</div>
                  <div className="grid grid-cols-3 gap-2">
                    {ADP_ANATOMY_SEGMENTS.sizes.map((sz) => (
                      <div key={sz.name} className="bg-slate-50 rounded-lg p-2.5">
                        <div className="font-medium text-slate-900">{sz.name}</div>
                        <div className="font-mono text-[#0F2942] font-semibold mt-0.5">{sz.sharePct}%</div>
                      </div>
                    ))}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-2">
                    Wilayah: {ADP_ANATOMY_SEGMENTS.regions.join(' · ')}
                  </div>
                </div>
                <div>
                  <div className="font-semibold text-slate-800 mb-1.5">Pay Insights (YoY)</div>
                  <div className="grid grid-cols-2 gap-2">
                    {ADP_ANATOMY_SEGMENTS.payInsights.map((p) => (
                      <div key={p.label} className="bg-slate-50 rounded-lg p-2.5 flex items-center justify-between">
                        <div>
                          <div className="font-medium text-slate-900">{p.label}</div>
                          <div className="text-[10.5px] text-slate-500">{p.desc}</div>
                        </div>
                        <span className="font-mono font-semibold text-[#0F766E]">{p.yoyPct}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
