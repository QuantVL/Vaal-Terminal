import { useMemo, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  ExternalLink,
  Layers,
  Radio,
  RefreshCw,
  RotateCcw,
  Upload,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Language,
  MacroDecision,
  Mt5AssetQuote,
  Mt5DepthLevel,
  Mt5Tick,
  Mt5Timeframe,
  OhlcvCandle,
} from '../types/framework';
import {
  MT5_TIMEFRAMES,
  MQL5_CALENDAR_DOCS,
} from '../data/mt5Seed';
import {
  TechnicalConfluence,
  computeBollingerBands,
  computeEMA,
  computeMACD,
  computeRSI,
  computeSMA,
} from '../utils/technicals';
import { computeSpreadPoints } from '../utils/mt5Bridge';
import { parseXauusdCsvText, parseXauusdParquetBuffer } from '../utils/parquetParser';
import { downloadCsv } from '../utils/exportUtils';

interface AssetsViewProps {
  lang: Language;
  assets: Mt5AssetQuote[];
  activeSymbol: string;
  activeTimeframe: Mt5Timeframe;
  candles: OhlcvCandle[];
  ticks: Mt5Tick[];
  depth: Mt5DepthLevel[];
  depthSupported: boolean;
  marketSource: 'MT5 Bridge Live' | 'Calibrated Preview';
  pollingIntervalMs: number;
  lastPollAt: string | null;
  customDatasetLabel: string | null;
  macroDecision: MacroDecision;
  confluence: TechnicalConfluence;
  onSelectSymbol: (symbol: string) => void;
  onSelectTimeframe: (tf: Mt5Timeframe) => void;
  onChangePollingMs: (ms: number) => void;
  onRefreshMarket: () => void;
  onOpenApiSetup?: () => void;
  onUploadCustomCandles: (candles: OhlcvCandle[], label: string) => void;
  onClearCustomCandles: () => void;
}

type AssetTab = 'ohlc' | 'ticks' | 'depth';
type ChartMode = 'candlestick' | 'line' | 'area';

function formatPrice(value: number, digits: number): string {
  if (!Number.isFinite(value)) return '—';
  return value.toFixed(Math.max(0, Math.min(digits, 5)));
}

export function AssetsView({
  lang,
  assets,
  activeSymbol,
  activeTimeframe,
  candles,
  ticks,
  depth,
  depthSupported,
  marketSource,
  pollingIntervalMs,
  lastPollAt,
  customDatasetLabel,
  macroDecision,
  confluence,
  onSelectSymbol,
  onSelectTimeframe,
  onChangePollingMs,
  onRefreshMarket,
  onOpenApiSetup,
  onUploadCustomCandles,
  onClearCustomCandles,
}: AssetsViewProps) {
  const isId = lang === 'id';
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [tab, setTab] = useState<AssetTab>('ohlc');
  const [chartMode, setChartMode] = useState<ChartMode>('candlestick');
  const [showSma20, setShowSma20] = useState(true);
  const [showSma50, setShowSma50] = useState(true);
  const [showEma21, setShowEma21] = useState(false);
  const [showBb, setShowBb] = useState(true);
  const [showLevels, setShowLevels] = useState(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);

  const activeAsset = useMemo(
    () => assets.find((a) => a.symbol === activeSymbol) ?? assets[0],
    [assets, activeSymbol]
  );

  const digits = activeAsset?.digits ?? 2;
  const spreadPts = activeAsset
    ? activeAsset.spreadPts || computeSpreadPoints(activeAsset.bid, activeAsset.ask, digits)
    : 0;

  // Compute technical overlays over active asset candles
  const enriched = useMemo(() => {
    const closes = candles.map((c) => c.close);
    const sma20 = computeSMA(closes, 20);
    const sma50 = computeSMA(closes, 50);
    const ema21 = computeEMA(closes, 21);
    const bb = computeBollingerBands(closes, 20, 2);
    const rsi = computeRSI(closes, 14);
    const macd = computeMACD(closes, 12, 26, 9);

    return candles.map((c, i) => ({
      ...c,
      sma20: sma20[i],
      sma50: sma50[i],
      ema21: ema21[i],
      bbUpper: bb.upper[i],
      bbLower: bb.lower[i],
      rsi: rsi[i],
      macd: macd.macd[i],
      signal: macd.signal[i],
      hist: macd.histogram[i],
    }));
  }, [candles]);

  const visible = useMemo(() => enriched.slice(-Math.min(140, enriched.length)), [enriched]);

  // SVG candlestick geometry
  const W = 920;
  const H = 370;
  const PAD = { top: 20, right: 102, bottom: 32, left: 16 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;

  const { minP, maxP, maxVol } = useMemo(() => {
    if (visible.length === 0) return { minP: 0, maxP: 1, maxVol: 1 };
    let lo = Infinity;
    let hi = -Infinity;
    let mv = 0;
    for (const d of visible) {
      lo = Math.min(lo, d.low);
      hi = Math.max(hi, d.high);
      if (showBb && d.bbLower !== null) lo = Math.min(lo, d.bbLower);
      if (showBb && d.bbUpper !== null) hi = Math.max(hi, d.bbUpper);
      if (d.volume > mv) mv = d.volume;
    }
    if (showLevels && confluence.levels.support1 > 0 && lo > 0) {
      if (Math.abs(confluence.levels.support1 - lo) / lo < 0.08) lo = Math.min(lo, confluence.levels.support1);
      if (Math.abs(confluence.levels.resistance1 - hi) / hi < 0.08) hi = Math.max(hi, confluence.levels.resistance1);
    }
    const pad = (hi - lo) * 0.07 || Math.max(Math.pow(10, -digits) * 20, 0.01);
    return { minP: lo - pad, maxP: hi + pad, maxVol: Math.max(mv, 1) };
  }, [visible, showBb, showLevels, confluence.levels, digits]);

  const xOf = (idx: number) => PAD.left + (idx / Math.max(visible.length - 1, 1)) * (plotW - 58);
  const yOf = (price: number) => PAD.top + (1 - (price - minP) / Math.max(maxP - minP, 1e-9)) * (plotH - 44);
  const candleW = Math.max(2, Math.min(9, ((plotW - 58) / Math.max(visible.length, 1)) * 0.65));

  const buildPath = (getter: (d: (typeof visible)[number]) => number | null) => {
    let path = '';
    visible.forEach((d, idx) => {
      const val = getter(d);
      if (val === null) return;
      path += `${path === '' ? 'M' : 'L'}${xOf(idx).toFixed(1)},${yOf(val).toFixed(1)} `;
    });
    return path;
  };

  const priceTicks = useMemo(() => {
    const out: number[] = [];
    for (let i = 0; i <= 5; i++) {
      out.push(minP + ((maxP - minP) * i) / 5);
    }
    return out;
  }, [minP, maxP]);

  const lastBar = visible[visible.length - 1];
  const inspected = hoverIdx !== null && visible[hoverIdx] ? visible[hoverIdx] : lastBar;
  const projLowPrice = lastBar ? lastBar.close * (1 + macroDecision.expectedRangePct[0] / 100) : 0;
  const projHighPrice = lastBar ? lastBar.close * (1 + macroDecision.expectedRangePct[1] / 100) : 0;
  const projColor =
    macroDecision.bias === 'Bullish' ? '#0F766E' : macroDecision.bias === 'Bearish' ? '#BE123C' : '#64748B';

  // Tick chart & DOM groupings
  const tickChartData = useMemo(
    () =>
      ticks.slice(-80).map((t) => ({
        label: t.timeIso.slice(11, 19),
        bid: t.bid,
        ask: t.ask,
        volume: t.volume,
      })),
    [ticks]
  );

  const tickDomain = useMemo<[number, number] | ['auto', 'auto']>(() => {
    if (tickChartData.length === 0) return ['auto', 'auto'];
    let lo = Infinity;
    let hi = -Infinity;
    for (const d of tickChartData) {
      lo = Math.min(lo, d.bid);
      hi = Math.max(hi, d.ask);
    }
    const pad = Math.max((hi - lo) * 0.15, Math.pow(10, -digits) * 2);
    return [Number((lo - pad).toFixed(digits + 1)), Number((hi + pad).toFixed(digits + 1))];
  }, [tickChartData, digits]);

  const sellLevels = useMemo(
    () => depth.filter((l) => l.type === 'SELL').sort((a, b) => b.price - a.price),
    [depth]
  );
  const buyLevels = useMemo(
    () => depth.filter((l) => l.type === 'BUY').sort((a, b) => b.price - a.price),
    [depth]
  );
  const maxDepthVol = useMemo(
    () => Math.max(1, ...depth.map((l) => l.volume)),
    [depth]
  );

  const handleFile = async (file: File) => {
    setUploadError(null);
    setUploadSuccess(null);
    setIsParsing(true);
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.parquet') || lower.endsWith('.pq')) {
        const buf = await file.arrayBuffer();
        const parsed = await parseXauusdParquetBuffer(buf);
        if (parsed.candles.length === 0) throw new Error('No valid OHLCV rows extracted from Parquet.');
        onUploadCustomCandles(parsed.candles, `${file.name} (${parsed.candles.length.toLocaleString()} bars, Parquet)`);
        setUploadSuccess(
          isId
            ? `Berhasil memuat ${parsed.candles.length.toLocaleString()} bar dari ${file.name}.`
            : `Loaded ${parsed.candles.length.toLocaleString()} bars from ${file.name}.`
        );
      } else if (lower.endsWith('.csv')) {
        const text = await file.text();
        const parsed = parseXauusdCsvText(text);
        if (parsed.candles.length === 0) throw new Error('No valid OHLCV rows extracted from CSV.');
        onUploadCustomCandles(parsed.candles, `${file.name} (${parsed.candles.length.toLocaleString()} bars, CSV)`);
        setUploadSuccess(
          isId
            ? `Berhasil memuat ${parsed.candles.length.toLocaleString()} bar dari ${file.name}.`
            : `Loaded ${parsed.candles.length.toLocaleString()} bars from ${file.name}.`
        );
      } else {
        throw new Error(isId ? 'Format file harus .parquet atau .csv.' : 'File format must be .parquet or .csv.');
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to parse file.');
    } finally {
      setIsParsing(false);
    }
  };

  const handleExportOhlcCsv = () => {
    downloadCsv(
      `${activeSymbol}_${activeTimeframe}_ohlc.csv`,
      ['time', 'open', 'high', 'low', 'close', 'volume', 'sma20', 'sma50', 'ema21', 'rsi14', 'macd', 'signal'],
      visible.map((r) => [
        r.time,
        r.open,
        r.high,
        r.low,
        r.close,
        r.volume,
        r.sma20 ?? '',
        r.sma50 ?? '',
        r.ema21 ?? '',
        r.rsi ?? '',
        r.macd ?? '',
        r.signal ?? '',
      ])
    );
  };

  const handleExportTicksCsv = () => {
    downloadCsv(
      `${activeSymbol}_ticks.csv`,
      ['timeIso', 'timeMs', 'bid', 'ask', 'last', 'volume', 'flags'],
      ticks.map((t) => [t.timeIso, t.timeMs, t.bid, t.ask, t.last, t.volume, t.flags])
    );
  };

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              {isId ? 'Market Data & Pemilihan Asset (MT5 Python)' : 'Market Data & Asset Selection (MT5 Python)'}
            </h2>
            <span
              className={`px-2 py-0.5 text-[11px] font-medium rounded border ${
                marketSource === 'MT5 Bridge Live'
                  ? 'bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4]'
                  : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
            >
              {marketSource}
            </span>
          </div>
          <p className="text-xs text-slate-500 max-w-2xl">
            {isId
              ? 'Pilih instrumen untuk dianalisa oleh Quant Engine & Technical Confluence tanpa perlu upload file harga manual. Streaming real-time berjalan melalui polling ke bridge MetaTrader 5 Python.'
              : 'Select an instrument to analyze across the Quant Engine & Technical Confluence without manual price uploads. Real-time streaming polls the MetaTrader 5 Python bridge.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
            <Radio className={`w-3.5 h-3.5 ${pollingIntervalMs > 0 ? 'text-[#0F766E]' : 'text-slate-400'}`} />
            <span>{isId ? 'Polling:' : 'Poll:'}</span>
            <select
              aria-label={isId ? 'Interval polling tick' : 'Tick polling interval'}
              value={pollingIntervalMs}
              onChange={(e) => onChangePollingMs(Number(e.target.value))}
              className="bg-transparent font-mono text-slate-900 focus:outline-none cursor-pointer"
            >
              <option value={0}>{isId ? 'Off' : 'Off'}</option>
              <option value={1000}>1s</option>
              <option value={2000}>2s</option>
              <option value={5000}>5s</option>
            </select>
          </label>

          <button
            type="button"
            onClick={onRefreshMarket}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {isId ? 'Refresh' : 'Refresh'}
          </button>

          {onOpenApiSetup && (
            <button
              type="button"
              onClick={onOpenApiSetup}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F2942] bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" />
              {isId ? 'Setup Koneksi' : 'API Setup'}
            </button>
          )}

          <a
            href={MQL5_CALENDAR_DOCS.pythonMt5}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F2942] bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg"
          >
            MT5 Docs
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </section>

      {/* Asset Selector Grid */}
      <section aria-label={isId ? 'Pilih asset' : 'Select asset'} className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5">
        {assets.map((asset) => {
          const isActive = asset.symbol === activeSymbol;
          const up = asset.dailyChangePct >= 0;
          return (
            <button
              key={asset.symbol}
              type="button"
              onClick={() => onSelectSymbol(asset.symbol)}
              aria-pressed={isActive}
              className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#0F2942] text-white border-[#0F2942]'
                  : 'bg-white text-slate-900 border-slate-200 hover:border-slate-400'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-xs font-semibold">{asset.symbol}</span>
                <span
                  className={`font-mono text-[10.5px] ${
                    isActive
                      ? up
                        ? 'text-teal-300'
                        : 'text-rose-300'
                      : up
                        ? 'text-[#0F766E]'
                        : 'text-[#BE123C]'
                  }`}
                >
                  {up ? '+' : ''}
                  {asset.dailyChangePct.toFixed(2)}%
                </span>
              </div>
              <div className={`font-mono tabular-nums text-sm font-semibold mt-1 ${isActive ? 'text-white' : 'text-slate-900'}`}>
                {formatPrice(asset.last, asset.digits)}
              </div>
              <div className={`flex items-center justify-between text-[10px] mt-1 ${isActive ? 'text-slate-300' : 'text-slate-500'}`}>
                <span>{asset.category}</span>
                <span className="font-mono">{asset.spreadPts} pts</span>
              </div>
            </button>
          );
        })}
      </section>

      {/* Live Quote Strip for Selected Asset */}
      {activeAsset && (
        <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="text-[11px] text-slate-500">{isId ? 'Asset Aktif' : 'Active Asset'}</div>
            <div className="font-mono text-base font-bold text-slate-900 mt-0.5">{activeAsset.symbol}</div>
            <div className="text-[10.5px] text-slate-500 truncate">{activeAsset.description}</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="text-[11px] text-slate-500">Bid</div>
            <div className="font-mono tabular-nums text-base font-semibold text-[#0F766E] mt-0.5">
              {formatPrice(activeAsset.bid, digits)}
            </div>
            <div className="text-[10.5px] text-slate-500">{isId ? 'Harga jual terbaik' : 'Best bid'}</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="text-[11px] text-slate-500">Ask</div>
            <div className="font-mono tabular-nums text-base font-semibold text-[#BE123C] mt-0.5">
              {formatPrice(activeAsset.ask, digits)}
            </div>
            <div className="text-[10.5px] text-slate-500">{isId ? 'Harga beli terbaik' : 'Best ask'}</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="text-[11px] text-slate-500">Spread</div>
            <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-0.5">
              {spreadPts} pts
            </div>
            <div className="text-[10.5px] text-slate-500 font-mono">
              Δ {formatPrice(activeAsset.ask - activeAsset.bid, digits)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="text-[11px] text-slate-500">Tick Volume</div>
            <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-0.5">
              {activeAsset.tickVolume.toLocaleString()}
            </div>
            <div className="text-[10.5px] text-slate-500">
              {ticks.length} {isId ? 'ticks dimuat' : 'ticks buffered'}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <div className="text-[11px] text-slate-500">DOM / Update</div>
            <div className="text-sm font-semibold text-slate-900 mt-1">
              {depthSupported ? (isId ? 'Tersedia' : 'Supported') : isId ? 'Tidak didukung' : 'Not supported'}
            </div>
            <div className="text-[10.5px] font-mono text-slate-500">
              {lastPollAt ? lastPollAt.slice(11, 19) + ' UTC' : activeAsset.updatedAt.slice(11, 19) + ' UTC'}
            </div>
          </div>
        </section>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl w-fit" role="tablist">
        {(
          [
            { id: 'ohlc', label: isId ? 'OHLC & Teknikal' : 'OHLC & Technicals', icon: Activity },
            { id: 'ticks', label: isId ? 'Ticks & Stream' : 'Ticks & Stream', icon: Radio },
            { id: 'depth', label: 'Market Depth (DOM)', icon: Layers },
          ] as Array<{ id: AssetTab; label: string; icon: typeof Activity }>
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
              tab === id ? 'bg-[#0F2942] text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: OHLC & Technicals */}
      {tab === 'ohlc' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <section className="xl:col-span-9 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg">
                  {MT5_TIMEFRAMES.map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => onSelectTimeframe(tf)}
                      className={`px-2 py-1 text-[11px] font-mono font-medium rounded-md cursor-pointer ${
                        activeTimeframe === tf
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tf}
                    </button>
                  ))}
                </div>

                <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg">
                  {(['candlestick', 'line', 'area'] as ChartMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setChartMode(m)}
                      className={`px-2 py-1 text-[11px] font-medium rounded-md capitalize cursor-pointer ${
                        chartMode === m ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-slate-600">
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input type="checkbox" checked={showSma20} onChange={(e) => setShowSma20(e.target.checked)} className="accent-[#0F2942]" />
                  SMA20
                </label>
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input type="checkbox" checked={showSma50} onChange={(e) => setShowSma50(e.target.checked)} className="accent-[#B45309]" />
                  SMA50
                </label>
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input type="checkbox" checked={showEma21} onChange={(e) => setShowEma21(e.target.checked)} className="accent-[#0F766E]" />
                  EMA21
                </label>
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input type="checkbox" checked={showBb} onChange={(e) => setShowBb(e.target.checked)} className="accent-slate-500" />
                  BB
                </label>
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input type="checkbox" checked={showLevels} onChange={(e) => setShowLevels(e.target.checked)} className="accent-slate-700" />
                  S/R
                </label>
                <button
                  type="button"
                  onClick={handleExportOhlcCsv}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  CSV
                </button>
              </div>
            </div>

            {customDatasetLabel && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                <span>
                  {isId ? 'Override file aktif:' : 'Custom file override:'} <strong>{customDatasetLabel}</strong>
                </span>
                <button
                  type="button"
                  onClick={onClearCustomCandles}
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-white border border-amber-300 rounded hover:bg-amber-100 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  {isId ? 'Kembali ke MT5' : 'Back to MT5'}
                </button>
              </div>
            )}

            {inspected && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums bg-slate-50 px-3 py-2 rounded-lg border border-slate-100">
                <span className="font-semibold text-slate-900">
                  {activeSymbol} · {activeTimeframe} · {inspected.time}
                </span>
                <span>O <strong className="text-slate-900">{formatPrice(inspected.open, digits)}</strong></span>
                <span>H <strong className="text-slate-900">{formatPrice(inspected.high, digits)}</strong></span>
                <span>L <strong className="text-slate-900">{formatPrice(inspected.low, digits)}</strong></span>
                <span>
                  C{' '}
                  <strong className={inspected.close >= inspected.open ? 'text-[#0F766E]' : 'text-[#BE123C]'}>
                    {formatPrice(inspected.close, digits)}
                  </strong>
                </span>
                <span className="text-slate-500">Vol {inspected.volume.toLocaleString()}</span>
                {inspected.rsi !== null && <span className="text-slate-600">RSI {inspected.rsi.toFixed(1)}</span>}
              </div>
            )}

            {/* OHLC Candlestick SVG */}
            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="w-full h-auto min-w-[640px] select-none"
                role="img"
                aria-label={`${activeSymbol} ${activeTimeframe} OHLC chart`}
                onMouseLeave={() => setHoverIdx(null)}
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const svgX = ((e.clientX - rect.left) / rect.width) * W;
                  const rel = (svgX - PAD.left) / Math.max(plotW - 58, 1);
                  const idx = Math.round(rel * (visible.length - 1));
                  if (idx >= 0 && idx < visible.length) setHoverIdx(idx);
                }}
              >
                {priceTicks.map((tk) => (
                  <g key={tk}>
                    <line x1={PAD.left} y1={yOf(tk)} x2={W - PAD.right + 12} y2={yOf(tk)} stroke="#E2E8F0" strokeDasharray="3 3" />
                    <text x={W - PAD.right + 18} y={yOf(tk) + 4} fontSize="10.5" fill="#64748B" fontFamily="IBM Plex Mono, monospace">
                      {formatPrice(tk, digits)}
                    </text>
                  </g>
                ))}

                {showLevels && confluence.levels.resistance1 > 0 && (
                  <>
                    <line
                      x1={PAD.left}
                      y1={yOf(confluence.levels.resistance1)}
                      x2={W - PAD.right + 8}
                      y2={yOf(confluence.levels.resistance1)}
                      stroke="#BE123C"
                      strokeWidth={1}
                      strokeDasharray="5 4"
                      opacity={0.7}
                    />
                    <text
                      x={PAD.left + 4}
                      y={Math.max(14, yOf(confluence.levels.resistance1) - 4)}
                      fontSize="10"
                      fill="#BE123C"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      R1 {formatPrice(confluence.levels.resistance1, digits)}
                    </text>

                    <line
                      x1={PAD.left}
                      y1={yOf(confluence.levels.support1)}
                      x2={W - PAD.right + 8}
                      y2={yOf(confluence.levels.support1)}
                      stroke="#0F766E"
                      strokeWidth={1}
                      strokeDasharray="5 4"
                      opacity={0.7}
                    />
                    <text
                      x={PAD.left + 4}
                      y={Math.min(H - 64, yOf(confluence.levels.support1) - 4)}
                      fontSize="10"
                      fill="#0F766E"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      S1 {formatPrice(confluence.levels.support1, digits)}
                    </text>
                  </>
                )}

                {showBb && (
                  <>
                    <path d={buildPath((d) => d.bbUpper)} fill="none" stroke="#94A3B8" strokeWidth={1} strokeDasharray="3 3" />
                    <path d={buildPath((d) => d.bbLower)} fill="none" stroke="#94A3B8" strokeWidth={1} strokeDasharray="3 3" />
                  </>
                )}

                {visible.map((d, idx) => {
                  const bh = (d.volume / maxVol) * 36;
                  const up = d.close >= d.open;
                  return (
                    <rect
                      key={`v-${idx}`}
                      x={xOf(idx) - candleW / 2}
                      y={H - PAD.bottom - bh}
                      width={candleW}
                      height={bh}
                      fill={up ? '#0F766E' : '#BE123C'}
                      opacity={0.18}
                    />
                  );
                })}

                {chartMode === 'candlestick' &&
                  visible.map((d, idx) => {
                    const x = xOf(idx);
                    const up = d.close >= d.open;
                    const color = up ? '#0F766E' : '#BE123C';
                    const yTop = yOf(Math.max(d.open, d.close));
                    const yBot = yOf(Math.min(d.open, d.close));
                    return (
                      <g key={`c-${idx}`}>
                        <line x1={x} y1={yOf(d.high)} x2={x} y2={yOf(d.low)} stroke={color} strokeWidth={1} />
                        <rect x={x - candleW / 2} y={yTop} width={candleW} height={Math.max(1.5, yBot - yTop)} fill={color} />
                      </g>
                    );
                  })}

                {chartMode === 'line' && (
                  <path d={buildPath((d) => d.close)} fill="none" stroke="#0F2942" strokeWidth={2} />
                )}

                {chartMode === 'area' && visible.length > 1 && (
                  <>
                    <defs>
                      <linearGradient id="assetAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#0F2942" stopOpacity={0.2} />
                        <stop offset="100%" stopColor="#0F2942" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <path
                      d={`${buildPath((d) => d.close)} L${xOf(visible.length - 1).toFixed(1)},${H - PAD.bottom - 42} L${xOf(0).toFixed(1)},${H - PAD.bottom - 42} Z`}
                      fill="url(#assetAreaGrad)"
                    />
                    <path d={buildPath((d) => d.close)} fill="none" stroke="#0F2942" strokeWidth={2} />
                  </>
                )}

                {showSma20 && <path d={buildPath((d) => d.sma20)} fill="none" stroke="#0F2942" strokeWidth={1.4} />}
                {showSma50 && <path d={buildPath((d) => d.sma50)} fill="none" stroke="#B45309" strokeWidth={1.4} />}
                {showEma21 && <path d={buildPath((d) => d.ema21)} fill="none" stroke="#0F766E" strokeWidth={1.3} strokeDasharray="4 2" />}

                {lastBar && (
                  <g>
                    <rect
                      x={xOf(visible.length - 1) + 4}
                      y={Math.min(yOf(projHighPrice), yOf(projLowPrice))}
                      width={46}
                      height={Math.max(8, Math.abs(yOf(projLowPrice) - yOf(projHighPrice)))}
                      fill={projColor}
                      opacity={0.18}
                      rx={3}
                    />
                    <text
                      x={xOf(visible.length - 1) + 27}
                      y={Math.min(yOf(projHighPrice), yOf(projLowPrice)) - 5}
                      fontSize="9.5"
                      fontWeight="600"
                      textAnchor="middle"
                      fill={projColor}
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {macroDecision.bias}
                    </text>
                  </g>
                )}

                {hoverIdx !== null && visible[hoverIdx] && (
                  <g>
                    <line x1={xOf(hoverIdx)} y1={PAD.top} x2={xOf(hoverIdx)} y2={H - PAD.bottom} stroke="#475569" strokeDasharray="3 3" strokeWidth={1} />
                    <circle cx={xOf(hoverIdx)} cy={yOf(visible[hoverIdx].close)} r={3.5} fill="#0F2942" />
                  </g>
                )}

                {[0, 0.25, 0.5, 0.75, 1].map((p) => {
                  const idx = Math.min(visible.length - 1, Math.round(p * (visible.length - 1)));
                  if (!visible[idx]) return null;
                  const anchor = p === 0 ? 'start' : p === 1 ? 'end' : 'middle';
                  return (
                    <text key={`x-${p}`} x={xOf(idx)} y={H - 10} fontSize="10.5" textAnchor={anchor} fill="#64748B" fontFamily="IBM Plex Mono, monospace">
                      {visible[idx].time}
                    </text>
                  );
                })}
              </svg>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
              <div>
                <div className="text-xs font-medium text-slate-700 mb-2">RSI (14)</div>
                <div className="h-32 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={visible} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="time" hide />
                      <YAxis domain={[15, 85]} tick={{ fontSize: 10, fill: '#64748B' }} />
                      <ReferenceLine y={70} stroke="#BE123C" strokeDasharray="3 3" />
                      <ReferenceLine y={30} stroke="#0F766E" strokeDasharray="3 3" />
                      <Tooltip contentStyle={{ borderRadius: 8, fontSize: 11 }} />
                      <Line type="monotone" dataKey="rsi" stroke="#0F2942" strokeWidth={1.6} dot={false} isAnimationActive={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div>
                <div className="text-xs font-medium text-slate-700 mb-2">MACD (12, 26, 9)</div>
                <div className="h-32 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={visible} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="time" hide />
                      <YAxis tick={{ fontSize: 10, fill: '#64748B' }} />
                      <ReferenceLine y={0} stroke="#94A3B8" />
                      <Tooltip contentStyle={{ borderRadius: 8, fontSize: 11 }} />
                      <Bar dataKey="hist" fill="#CBD5E1" isAnimationActive={false} />
                      <Line type="monotone" dataKey="macd" stroke="#0F2942" strokeWidth={1.5} dot={false} isAnimationActive={false} />
                      <Line type="monotone" dataKey="signal" stroke="#B45309" strokeWidth={1.3} dot={false} isAnimationActive={false} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Collapsible Optional File Upload */}
            <div className="border-t border-slate-100 pt-3">
              <button
                type="button"
                aria-expanded={uploadOpen}
                onClick={() => setUploadOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                {uploadOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                {isId ? 'Opsional: Override dengan file .parquet / .csv lokal' : 'Optional: Override with local .parquet / .csv file'}
              </button>
              {uploadOpen && (
                <div className="mt-3 p-4 bg-slate-50 border border-dashed border-slate-300 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-slate-600">
                    {isId
                      ? 'Tidak wajib — MT5 Market Data menyediakan harga otomatis. Gunakan ini hanya bila ingin memuat file historis lokal.'
                      : 'Not required — MT5 Market Data supplies prices automatically. Use this only for local historical overrides.'}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".parquet,.pq,.csv"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleFile(f);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      disabled={isParsing}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0F2942] hover:bg-[#173B5E] rounded-lg cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {isParsing ? 'Parsing...' : isId ? 'Pilih File' : 'Choose File'}
                    </button>
                  </div>
                </div>
              )}
              {uploadSuccess && <div className="mt-2 text-xs text-[#0F766E] font-medium">{uploadSuccess}</div>}
              {uploadError && <div className="mt-2 text-xs text-[#BE123C] font-medium">{uploadError}</div>}
            </div>
          </section>

          <aside className="xl:col-span-3 space-y-4">
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5">
              <div>
                <div className="text-xs text-slate-500">
                  {isId ? `Konfluensi (${activeSymbol})` : `Confluence (${activeSymbol})`}
                </div>
                <h3 className="text-base font-semibold text-slate-900 mt-0.5">{confluence.confluenceStatus}</h3>
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="bg-slate-50 rounded-lg p-3">
                  <div className="text-slate-500">Macro Bias</div>
                  <div className={`font-semibold mt-0.5 ${macroDecision.bias === 'Bullish' ? 'text-[#0F766E]' : macroDecision.bias === 'Bearish' ? 'text-[#BE123C]' : 'text-slate-700'}`}>
                    {macroDecision.bias}
                  </div>
                </div>
                <div className="bg-slate-50 rounded-lg p-3">
                  <div className="text-slate-500">Technical</div>
                  <div className={`font-semibold mt-0.5 ${confluence.technicalBias === 'Bullish' ? 'text-[#0F766E]' : confluence.technicalBias === 'Bearish' ? 'text-[#BE123C]' : 'text-slate-700'}`}>
                    {confluence.technicalBias}
                  </div>
                </div>
              </div>
              <div className="space-y-2 pt-2 border-t border-slate-100">
                {confluence.signals.map((sig) => (
                  <div key={sig.label} className="flex items-start justify-between gap-2 text-xs">
                    <div>
                      <div className="font-medium text-slate-800">{sig.label}</div>
                      <div className="font-mono tabular-nums text-[11px] text-slate-500">{sig.value}</div>
                    </div>
                    <span className={`font-semibold shrink-0 ${sig.reading === 'Bullish' ? 'text-[#0F766E]' : sig.reading === 'Bearish' ? 'text-[#BE123C]' : 'text-slate-500'}`}>
                      {sig.reading}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-900">Pivot Support &amp; Resistance</h3>
              <div className="space-y-2 text-xs font-mono tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-500 font-sans">Resistance 2</span>
                  <span className="text-[#BE123C] font-medium">{formatPrice(confluence.levels.resistance2, digits)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-sans">Resistance 1</span>
                  <span className="text-[#BE123C] font-medium">{formatPrice(confluence.levels.resistance1, digits)}</span>
                </div>
                <div className="flex justify-between py-1.5 border-y border-slate-100">
                  <span className="text-slate-700 font-sans font-medium">Pivot Point</span>
                  <span className="text-slate-900 font-semibold">{formatPrice(confluence.levels.pivot, digits)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-sans">Support 1</span>
                  <span className="text-[#0F766E] font-medium">{formatPrice(confluence.levels.support1, digits)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-sans">Support 2</span>
                  <span className="text-[#0F766E] font-medium">{formatPrice(confluence.levels.support2, digits)}</span>
                </div>
                <div className="flex justify-between pt-1 border-t border-slate-100">
                  <span className="text-slate-500 font-sans">ATR (14)</span>
                  <span className="text-slate-800">{confluence.atr14 !== null ? formatPrice(confluence.atr14, digits) : '—'}</span>
                </div>
              </div>
            </section>
          </aside>
        </div>
      )}

      {/* TAB 2: Ticks & Real-Time Polling Stream */}
      {tab === 'ticks' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {activeSymbol} — {isId ? 'Bid / Ask Tick Stream' : 'Bid / Ask Tick Stream'}
                </h3>
                <p className="text-xs text-slate-500">
                  {pollingIntervalMs > 0
                    ? `${isId ? 'Polling aktif tiap' : 'Active polling every'} ${pollingIntervalMs / 1000}s`
                    : isId
                      ? 'Polling dijeda — aktifkan di header untuk streaming real-time.'
                      : 'Polling paused — enable in header for real-time updates.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportTicksCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export Ticks CSV
              </button>
            </div>

            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={tickChartData} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748B' }} minTickGap={24} />
                  <YAxis
                    domain={tickDomain}
                    tick={{ fontSize: 10, fill: '#64748B' }}
                    width={72}
                    tickFormatter={(v) => formatPrice(Number(v), digits)}
                  />
                  <Tooltip
                    contentStyle={{ borderRadius: 8, fontSize: 11 }}
                    formatter={(val: unknown, name: unknown) => [formatPrice(Number(val), digits), String(name)]}
                  />
                  <Line type="stepAfter" dataKey="bid" name="Bid" stroke="#0F766E" strokeWidth={1.6} dot={false} isAnimationActive={false} />
                  <Line type="stepAfter" dataKey="ask" name="Ask" stroke="#BE123C" strokeWidth={1.6} dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>

            <div>
              <div className="text-xs font-medium text-slate-700 mb-2">Tick Volume Histogram</div>
              <div className="h-32 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={tickChartData} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="label" hide />
                    <YAxis tick={{ fontSize: 10, fill: '#64748B' }} width={40} />
                    <Tooltip contentStyle={{ borderRadius: 8, fontSize: 11 }} />
                    <Bar dataKey="volume" name="Volume" fill="#0F2942" isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {isId ? 'Historical Tick Tape' : 'Historical Tick Tape'}
              </h3>
              <span className="font-mono text-[11px] text-slate-500">{ticks.length} ticks</span>
            </div>
            <div className="max-h-[420px] overflow-y-auto overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 font-sans">
                  <tr>
                    <th className="py-2 px-3">Time (UTC)</th>
                    <th className="py-2 px-2 text-right">Bid</th>
                    <th className="py-2 px-2 text-right">Ask</th>
                    <th className="py-2 px-2 text-right">Spread</th>
                    <th className="py-2 px-3 text-right">Vol</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[...ticks].reverse().slice(0, 60).map((t, i) => (
                    <tr key={`${t.timeMs}-${i}`} className="hover:bg-slate-50">
                      <td className="py-1.5 px-3 text-slate-600">{t.timeIso.slice(11, 19)}</td>
                      <td className="py-1.5 px-2 text-right text-[#0F766E]">{formatPrice(t.bid, digits)}</td>
                      <td className="py-1.5 px-2 text-right text-[#BE123C]">{formatPrice(t.ask, digits)}</td>
                      <td className="py-1.5 px-2 text-right text-slate-600">{computeSpreadPoints(t.bid, t.ask, digits)}</td>
                      <td className="py-1.5 px-3 text-right text-slate-900">{t.volume}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: Market Depth (DOM) */}
      {tab === 'depth' && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {activeSymbol} — Market Depth / Depth of Market (DOM)
              </h3>
              <p className="text-xs text-slate-500">
                {isId
                  ? 'Mengikuti mt5.market_book_get(symbol). Tersedia hanya jika broker menyediakan data Level II.'
                  : 'Mirrors mt5.market_book_get(symbol). Available only when the broker supplies Level II data.'}
              </p>
            </div>
            <span className="font-mono text-xs text-slate-600">
              Spread: {spreadPts} pts
            </span>
          </div>

          {!depthSupported || depth.length === 0 ? (
            <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-1.5">
              <div className="text-sm font-semibold text-slate-900">
                {isId ? `Market Depth tidak tersedia untuk ${activeSymbol}` : `Market Depth unavailable for ${activeSymbol}`}
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {isId
                  ? 'Broker Anda tidak mengaktifkan order book Level II untuk simbol ini. Pilih simbol lain seperti XAUUSD, EURUSD, atau US500 untuk melihat ladder DOM.'
                  : 'Your broker does not expose a Level II order book for this symbol. Select a supported symbol such as XAUUSD, EURUSD, or US500 to view the DOM ladder.'}
              </p>
            </div>
          ) : (
            <div className="max-w-xl border border-slate-200 rounded-xl overflow-hidden">
              <div className="grid grid-cols-3 bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500 px-4 py-2">
                <span>{isId ? 'Sisi' : 'Side'}</span>
                <span className="text-right">{isId ? 'Harga' : 'Price'}</span>
                <span className="text-right">{isId ? 'Volume' : 'Volume'}</span>
              </div>
              <div className="divide-y divide-slate-100 font-mono tabular-nums text-xs">
                {sellLevels.map((lvl, idx) => (
                  <div key={`s-${idx}`} className="relative grid grid-cols-3 px-4 py-2 items-center">
                    <div
                      className="absolute inset-y-0 right-0 bg-rose-100/70"
                      style={{ width: `${Math.round((lvl.volume / maxDepthVol) * 100)}%` }}
                    />
                    <span className="relative text-[#BE123C] font-semibold">ASK / SELL</span>
                    <span className="relative text-right text-slate-900">{formatPrice(lvl.price, digits)}</span>
                    <span className="relative text-right text-slate-700">{lvl.volume.toLocaleString()}</span>
                  </div>
                ))}
                <div className="bg-slate-900 text-white px-4 py-2 flex items-center justify-between text-[11px]">
                  <span>MID {activeAsset ? formatPrice((activeAsset.bid + activeAsset.ask) / 2, digits) : '—'}</span>
                  <span>SPREAD {spreadPts} pts</span>
                </div>
                {buyLevels.map((lvl, idx) => (
                  <div key={`b-${idx}`} className="relative grid grid-cols-3 px-4 py-2 items-center">
                    <div
                      className="absolute inset-y-0 right-0 bg-teal-100/70"
                      style={{ width: `${Math.round((lvl.volume / maxDepthVol) * 100)}%` }}
                    />
                    <span className="relative text-[#0F766E] font-semibold">BID / BUY</span>
                    <span className="relative text-right text-slate-900">{formatPrice(lvl.price, digits)}</span>
                    <span className="relative text-right text-slate-700">{lvl.volume.toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
