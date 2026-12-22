import { useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, RotateCcw, Upload } from 'lucide-react';
import {
  Bar,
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
import { Language, MacroDecision, OhlcvCandle } from '../types/framework';
import {
  TechnicalConfluence,
  computeBollingerBands,
  computeEMA,
  computeMACD,
  computeRSI,
  computeSMA,
} from '../utils/technicals';
import { parseXauusdCsvText, parseXauusdParquetBuffer } from '../utils/parquetParser';
import { downloadCsv } from '../utils/exportUtils';

interface XauusdTechnicalViewProps {
  lang: Language;
  candles: OhlcvCandle[];
  datasetLabel: string;
  macroDecision: MacroDecision;
  confluence: TechnicalConfluence;
  onDatasetLoaded: (candles: OhlcvCandle[], label: string) => void;
  onResetSample: () => void;
}

type ChartMode = 'candlestick' | 'line' | 'area';
type RangeKey = '1M' | '3M' | '6M' | '1Y' | 'ALL';

export function XauusdTechnicalView({
  lang,
  candles,
  datasetLabel,
  macroDecision,
  confluence,
  onDatasetLoaded,
  onResetSample,
}: XauusdTechnicalViewProps) {
  const isId = lang === 'id';
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [chartMode, setChartMode] = useState<ChartMode>('candlestick');
  const [range, setRange] = useState<RangeKey>('6M');
  const [showSma20, setShowSma20] = useState(true);
  const [showSma50, setShowSma50] = useState(true);
  const [showEma21, setShowEma21] = useState(false);
  const [showBb, setShowBb] = useState(true);
  const [showLevels, setShowLevels] = useState(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);

  // Compute indicators on full dataset before slicing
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

  const visible = useMemo(() => {
    const counts: Record<RangeKey, number> = {
      '1M': 22,
      '3M': 66,
      '6M': 130,
      '1Y': 252,
      ALL: enriched.length,
    };
    const n = counts[range];
    return enriched.slice(-Math.min(n, enriched.length));
  }, [enriched, range]);

  const handleFile = async (file: File) => {
    setUploadError(null);
    setUploadSuccess(null);
    setIsParsing(true);
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.parquet') || lower.endsWith('.pq')) {
        const buffer = await file.arrayBuffer();
        const parsed = await parseXauusdParquetBuffer(buffer);
        if (parsed.candles.length === 0) {
          throw new Error('No valid OHLCV rows were extracted from the Parquet file.');
        }
        onDatasetLoaded(parsed.candles, `${file.name} (${parsed.candles.length.toLocaleString()} bars, Parquet)`);
        setUploadSuccess(
          isId
            ? `Berhasil memuat ${parsed.candles.length.toLocaleString()} baris dari ${file.name} (kolom: ${parsed.columns.join(', ')}).`
            : `Loaded ${parsed.candles.length.toLocaleString()} bars from ${file.name} (columns: ${parsed.columns.join(', ')}).`
        );
      } else if (lower.endsWith('.csv')) {
        const text = await file.text();
        const parsed = parseXauusdCsvText(text);
        if (parsed.candles.length === 0) {
          throw new Error('No valid OHLCV rows were extracted from the CSV file.');
        }
        onDatasetLoaded(parsed.candles, `${file.name} (${parsed.candles.length.toLocaleString()} bars, CSV)`);
        setUploadSuccess(
          isId
            ? `Berhasil memuat ${parsed.candles.length.toLocaleString()} baris dari ${file.name}.`
            : `Loaded ${parsed.candles.length.toLocaleString()} bars from ${file.name}.`
        );
      } else {
        throw new Error(
          isId
            ? 'Format file harus .parquet (direkomendasikan) atau .csv.'
            : 'Please upload a .parquet (recommended) or .csv file.'
        );
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to parse uploaded file.');
    } finally {
      setIsParsing(false);
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      'xauusd_technical_analysis.csv',
      ['date', 'open', 'high', 'low', 'close', 'volume', 'sma20', 'sma50', 'ema21', 'rsi14', 'macd', 'macd_signal'],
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

  // Interactive SVG chart geometry
  const W = 920;
  const H = 370;
  const PAD = { top: 20, right: 98, bottom: 32, left: 16 };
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
    if (showLevels && confluence.levels.support1 > 0) {
      // Keep S1/R1 softly visible if near price range
      if (Math.abs(confluence.levels.support1 - lo) / lo < 0.08) lo = Math.min(lo, confluence.levels.support1);
      if (Math.abs(confluence.levels.resistance1 - hi) / hi < 0.08) hi = Math.max(hi, confluence.levels.resistance1);
    }
    const pad = (hi - lo) * 0.06 || 10;
    return { minP: lo - pad, maxP: hi + pad, maxVol: Math.max(mv, 1) };
  }, [visible, showBb, showLevels, confluence.levels]);

  const xOf = (idx: number) => PAD.left + (idx / Math.max(visible.length - 1, 1)) * (plotW - 58);
  const yOf = (price: number) => PAD.top + (1 - (price - minP) / Math.max(maxP - minP, 1e-6)) * (plotH - 44);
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
    const ticks: number[] = [];
    const steps = 5;
    for (let i = 0; i <= steps; i++) {
      ticks.push(minP + ((maxP - minP) * i) / steps);
    }
    return ticks;
  }, [minP, maxP]);

  const lastBar = visible[visible.length - 1];
  const inspected = hoverIdx !== null && visible[hoverIdx] ? visible[hoverIdx] : lastBar;

  // Projected Macro Bias Corridor on right side of price chart
  const projLowPrice = lastBar ? lastBar.close * (1 + macroDecision.expectedRangePct[0] / 100) : 0;
  const projHighPrice = lastBar ? lastBar.close * (1 + macroDecision.expectedRangePct[1] / 100) : 0;
  const projColor =
    macroDecision.bias === 'Bullish'
      ? '#0F766E'
      : macroDecision.bias === 'Bearish'
      ? '#BE123C'
      : '#64748B';

  return (
    <div className="space-y-6">
      {/* Parquet Upload Dropzone */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-col lg:flex-row lg:items-center gap-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void handleFile(f);
            }}
            className={`flex-1 border-2 border-dashed rounded-xl p-5 transition-colors flex flex-col sm:flex-row items-center justify-between gap-4 ${
              isDragging
                ? 'border-[#B45309] bg-amber-50/50'
                : 'border-slate-300 bg-[#F8FAFC]'
            }`}
          >
            <div className="flex items-center gap-3.5 text-center sm:text-left">
              <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-5 h-5 text-[#B45309]" />
              </div>
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  {isId
                    ? 'Upload Data Harga XAU/USD (Format .parquet / .csv)'
                    : 'Upload XAU/USD Price Data (.parquet / .csv)'}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {isId
                    ? 'Mendukung kolom date/timestamp, open, high, low, close, volume. Diproses langsung di browser via hyparquet.'
                    : 'Supports date/timestamp, open, high, low, close, volume columns. Parsed locally via hyparquet.'}
                </div>
              </div>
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
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F2942] hover:bg-[#173B5E] disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                {isParsing ? 'Parsing...' : isId ? 'Pilih File Parquet' : 'Select Parquet File'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setUploadError(null);
                  setUploadSuccess(null);
                  onResetSample();
                }}
                title="Reset to calibrated sample"
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Sample
              </button>
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-slate-600">
            {isId ? 'Dataset aktif:' : 'Active dataset:'}{' '}
            <strong className="text-slate-900 font-medium">{datasetLabel}</strong>
          </div>
          {uploadSuccess && <div className="text-[#0F766E] font-medium">{uploadSuccess}</div>}
          {uploadError && <div className="text-[#BE123C] font-medium">{uploadError}</div>}
        </div>
      </section>

      {/* Main Price Chart + Confluence Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-9 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          {/* Chart Header & Controls */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg">
                {(['candlestick', 'line', 'area'] as ChartMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setChartMode(m)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize cursor-pointer ${
                      chartMode === m ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>

              <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg">
                {(['1M', '3M', '6M', '1Y', 'ALL'] as RangeKey[]).map((rk) => (
                  <button
                    key={rk}
                    type="button"
                    onClick={() => setRange(rk)}
                    className={`px-2.5 py-1 text-xs font-mono font-medium rounded-md cursor-pointer ${
                      range === rk ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {rk}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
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
                BB(20,2)
              </label>
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input type="checkbox" checked={showLevels} onChange={(e) => setShowLevels(e.target.checked)} className="accent-slate-700" />
                S/R
              </label>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
              >
                <Download className="w-3 h-3" />
                CSV
              </button>
            </div>
          </div>

          {/* Live OHLCV Crosshair Readout */}
          {inspected && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums bg-slate-50 px-3 py-2 rounded-lg border border-slate-100">
              <span className="font-semibold text-slate-900">XAU/USD · {inspected.time}</span>
              <span>O <strong className="text-slate-900">{inspected.open.toFixed(2)}</strong></span>
              <span>H <strong className="text-slate-900">{inspected.high.toFixed(2)}</strong></span>
              <span>L <strong className="text-slate-900">{inspected.low.toFixed(2)}</strong></span>
              <span>C <strong className={inspected.close >= inspected.open ? 'text-[#0F766E]' : 'text-[#BE123C]'}>{inspected.close.toFixed(2)}</strong></span>
              <span className="text-slate-500">Vol {inspected.volume.toLocaleString()}</span>
              {inspected.rsi !== null && (
                <span className="text-slate-600">RSI {inspected.rsi.toFixed(1)}</span>
              )}
            </div>
          )}

          {/* Responsive SVG Price Chart */}
          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="w-full h-auto min-w-[640px] select-none"
              role="img"
              aria-label="XAU/USD historical price chart with technical indicators and macro bias corridor"
              onMouseLeave={() => setHoverIdx(null)}
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const svgX = ((e.clientX - rect.left) / rect.width) * W;
                const rel = (svgX - PAD.left) / Math.max(plotW - 58, 1);
                const idx = Math.round(rel * (visible.length - 1));
                if (idx >= 0 && idx < visible.length) setHoverIdx(idx);
              }}
            >
              {/* Grid lines & Y-axis labels */}
              {priceTicks.map((tk) => (
                <g key={tk}>
                  <line
                    x1={PAD.left}
                    y1={yOf(tk)}
                    x2={W - PAD.right + 12}
                    y2={yOf(tk)}
                    stroke="#E2E8F0"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={W - PAD.right + 18}
                    y={yOf(tk) + 4}
                    fontSize="10.5"
                    fill="#64748B"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    ${tk.toFixed(0)}
                  </text>
                </g>
              ))}

              {/* Support / Resistance Horizontal Levels */}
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
                    R1 ${confluence.levels.resistance1.toFixed(0)}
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
                    S1 ${confluence.levels.support1.toFixed(0)}
                  </text>
                </>
              )}

              {/* Bollinger Bands */}
              {showBb && (
                <>
                  <path d={buildPath((d) => d.bbUpper)} fill="none" stroke="#94A3B8" strokeWidth={1} strokeDasharray="3 3" />
                  <path d={buildPath((d) => d.bbLower)} fill="none" stroke="#94A3B8" strokeWidth={1} strokeDasharray="3 3" />
                </>
              )}

              {/* Volume bars at bottom */}
              {visible.map((d, idx) => {
                const bh = (d.volume / maxVol) * 38;
                const up = d.close >= d.open;
                return (
                  <rect
                    key={`v-${d.time}-${idx}`}
                    x={xOf(idx) - candleW / 2}
                    y={H - PAD.bottom - bh}
                    width={candleW}
                    height={bh}
                    fill={up ? '#0F766E' : '#BE123C'}
                    opacity={0.18}
                  />
                );
              })}

              {/* Price Series */}
              {chartMode === 'candlestick' &&
                visible.map((d, idx) => {
                  const x = xOf(idx);
                  const up = d.close >= d.open;
                  const color = up ? '#0F766E' : '#BE123C';
                  const yTop = yOf(Math.max(d.open, d.close));
                  const yBot = yOf(Math.min(d.open, d.close));
                  return (
                    <g key={`c-${d.time}-${idx}`}>
                      <line x1={x} y1={yOf(d.high)} x2={x} y2={yOf(d.low)} stroke={color} strokeWidth={1} />
                      <rect
                        x={x - candleW / 2}
                        y={yTop}
                        width={candleW}
                        height={Math.max(1.5, yBot - yTop)}
                        fill={color}
                      />
                    </g>
                  );
                })}

              {chartMode === 'line' && (
                <path d={buildPath((d) => d.close)} fill="none" stroke="#0F2942" strokeWidth={2} />
              )}

              {chartMode === 'area' && visible.length > 1 && (
                <>
                  <defs>
                    <linearGradient id="xauAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#B45309" stopOpacity={0.22} />
                      <stop offset="100%" stopColor="#B45309" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <path
                    d={`${buildPath((d) => d.close)} L${xOf(visible.length - 1).toFixed(1)},${H - PAD.bottom - 42} L${xOf(0).toFixed(1)},${H - PAD.bottom - 42} Z`}
                    fill="url(#xauAreaGrad)"
                  />
                  <path d={buildPath((d) => d.close)} fill="none" stroke="#B45309" strokeWidth={2} />
                </>
              )}

              {/* Moving Averages */}
              {showSma20 && <path d={buildPath((d) => d.sma20)} fill="none" stroke="#0F2942" strokeWidth={1.4} />}
              {showSma50 && <path d={buildPath((d) => d.sma50)} fill="none" stroke="#B45309" strokeWidth={1.4} />}
              {showEma21 && <path d={buildPath((d) => d.ema21)} fill="none" stroke="#0F766E" strokeWidth={1.3} strokeDasharray="4 2" />}

              {/* Macro Bias Expected Corridor Projection on right margin */}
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

              {/* Crosshair */}
              {hoverIdx !== null && visible[hoverIdx] && (
                <g>
                  <line
                    x1={xOf(hoverIdx)}
                    y1={PAD.top}
                    x2={xOf(hoverIdx)}
                    y2={H - PAD.bottom}
                    stroke="#475569"
                    strokeDasharray="3 3"
                    strokeWidth={1}
                  />
                  <circle cx={xOf(hoverIdx)} cy={yOf(visible[hoverIdx].close)} r={3.5} fill="#0F2942" />
                </g>
              )}

              {/* X-axis sparse labels */}
              {[0, 0.25, 0.5, 0.75, 1].map((p) => {
                const idx = Math.min(visible.length - 1, Math.round(p * (visible.length - 1)));
                if (!visible[idx]) return null;
                const anchor = p === 0 ? 'start' : p === 1 ? 'end' : 'middle';
                return (
                  <text
                    key={`x-${p}`}
                    x={xOf(idx)}
                    y={H - 10}
                    fontSize="10.5"
                    textAnchor={anchor}
                    fill="#64748B"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {visible[idx].time.slice(2)}
                  </text>
                );
              })}
            </svg>
          </div>

          {/* Oscillators: RSI (14) & MACD (12,26,9) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
            <div>
              <div className="text-xs font-medium text-slate-700 mb-2">RSI (14) Momentum</div>
              <div className="h-36 w-full">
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
              <div className="h-36 w-full">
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
        </section>

        {/* Right Panel: Macro-Technical Confluence */}
        <aside className="xl:col-span-3 space-y-4">
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <div className="text-xs text-slate-500">
                {isId ? 'Konfluensi Makro & Teknikal' : 'Macro–Technical Confluence'}
              </div>
              <h3 className="text-base font-semibold text-slate-900 mt-1">
                {confluence.confluenceStatus}
              </h3>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="bg-slate-50 rounded-lg p-3">
                <div className="text-slate-500">Macro Bias</div>
                <div className={`font-semibold mt-0.5 ${
                  macroDecision.bias === 'Bullish' ? 'text-[#0F766E]' : macroDecision.bias === 'Bearish' ? 'text-[#BE123C]' : 'text-slate-700'
                }`}>
                  {macroDecision.bias}
                </div>
              </div>
              <div className="bg-slate-50 rounded-lg p-3">
                <div className="text-slate-500">Technical Bias</div>
                <div className={`font-semibold mt-0.5 ${
                  confluence.technicalBias === 'Bullish' ? 'text-[#0F766E]' : confluence.technicalBias === 'Bearish' ? 'text-[#BE123C]' : 'text-slate-700'
                }`}>
                  {confluence.technicalBias}
                </div>
              </div>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              {confluence.signals.map((sig) => (
                <div key={sig.label} className="flex items-start justify-between gap-2 text-xs">
                  <div>
                    <div className="font-medium text-slate-800">{sig.label}</div>
                    <div className="font-mono tabular-nums text-[11px] text-slate-500">{sig.value}</div>
                  </div>
                  <span
                    className={`font-semibold shrink-0 ${
                      sig.reading === 'Bullish'
                        ? 'text-[#0F766E]'
                        : sig.reading === 'Bearish'
                        ? 'text-[#BE123C]'
                        : 'text-slate-500'
                    }`}
                  >
                    {sig.reading}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Pivot Support &amp; Resistance</h3>
            <div className="space-y-2 text-xs font-mono tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-500 font-sans">Resistance 2</span>
                <span className="text-[#BE123C] font-medium">${confluence.levels.resistance2.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 font-sans">Resistance 1</span>
                <span className="text-[#BE123C] font-medium">${confluence.levels.resistance1.toFixed(2)}</span>
              </div>
              <div className="flex justify-between py-1.5 border-y border-slate-100">
                <span className="text-slate-700 font-sans font-medium">Pivot Point</span>
                <span className="text-slate-900 font-semibold">${confluence.levels.pivot.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 font-sans">Support 1</span>
                <span className="text-[#0F766E] font-medium">${confluence.levels.support1.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 font-sans">Support 2</span>
                <span className="text-[#0F766E] font-medium">${confluence.levels.support2.toFixed(2)}</span>
              </div>
              <div className="flex justify-between pt-1 border-t border-slate-100">
                <span className="text-slate-500 font-sans">ATR (14) Vol</span>
                <span className="text-slate-800">${confluence.atr14?.toFixed(2) ?? '—'}</span>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
