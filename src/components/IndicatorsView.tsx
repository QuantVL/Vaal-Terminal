import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EconomicIndicator, IndicatorCategory, Language } from '../types/framework';
import { downloadCsv } from '../utils/exportUtils';

interface IndicatorsViewProps {
  lang: Language;
  indicators: EconomicIndicator[];
  onUpdateIndicatorValue: (id: string, newValue: number) => void;
}

const CATEGORIES: Array<{ id: 'all' | IndicatorCategory; label: string }> = [
  { id: 'all', label: 'All (20)' },
  { id: 'labor', label: 'Labor' },
  { id: 'inflation', label: 'Inflation' },
  { id: 'growth', label: 'Growth' },
  { id: 'market', label: 'Market' },
];

export function IndicatorsView({ lang, indicators, onUpdateIndicatorValue }: IndicatorsViewProps) {
  const isId = lang === 'id';
  const [category, setCategory] = useState<'all' | IndicatorCategory>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>(indicators[0]?.id ?? 'adp_weekly');
  const [showConsensus, setShowConsensus] = useState(true);
  const [draftVal, setDraftVal] = useState<string>('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return indicators.filter((ind) => {
      const catOk = category === 'all' || ind.category === category;
      const qOk =
        !q ||
        ind.name.toLowerCase().includes(q) ||
        ind.shortName.toLowerCase().includes(q) ||
        (ind.fredSeriesId?.toLowerCase().includes(q) ?? false) ||
        (ind.blsSeriesId?.toLowerCase().includes(q) ?? false);
      return catOk && qOk;
    });
  }, [indicators, category, search]);

  const active = indicators.find((i) => i.id === selectedId) ?? filtered[0] ?? indicators[0];

  const handleSelect = (ind: EconomicIndicator) => {
    setSelectedId(ind.id);
    setDraftVal(String(ind.latestValue));
  };

  const handleApplyManual = () => {
    const num = Number(draftVal);
    if (Number.isFinite(num) && active) {
      onUpdateIndicatorValue(active.id, num);
    }
  };

  const handleExportActiveCsv = () => {
    if (!active) return;
    downloadCsv(
      `${active.id}_timeseries.csv`,
      ['date', 'value', 'consensus', 'unit', 'source'],
      active.history.map((p) => [p.date, p.value, p.consensus ?? '', active.unit, active.sourceTag])
    );
  };

  const handleExportAllCsv = () => {
    downloadCsv(
      'vaal_adp_terminal_all_indicators.csv',
      ['category', 'id', 'name', 'latest', 'forecast', 'previous', 'unit', 'fred_id', 'bls_id', 'source', 'updated'],
      indicators.map((i) => [
        i.category,
        i.id,
        i.name,
        i.latestValue,
        i.forecastValue,
        i.previousValue,
        i.unit,
        i.fredSeriesId ?? '',
        i.blsSeriesId ?? '',
        i.sourceTag,
        i.lastUpdated,
      ])
    );
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                category === c.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Search indicators"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isId ? 'Cari indikator / FRED ID...' : 'Search indicator or ID...'}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
            />
          </div>
          <button
            type="button"
            onClick={handleExportAllCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV All
          </button>
        </div>
      </div>

      {/* Master-Detail Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left List */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 text-xs font-semibold text-slate-800">
            2. Data Inputs ({filtered.length})
          </div>
          <div className="max-h-[560px] overflow-y-auto divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                {isId ? 'Tidak ada indikator sesuai pencarian.' : 'No matching indicators found.'}
              </div>
            ) : (
              filtered.map((ind) => {
                const isSelected = active?.id === ind.id;
                const diff = ind.latestValue - ind.forecastValue;
                return (
                  <button
                    key={ind.id}
                    type="button"
                    onClick={() => handleSelect(ind)}
                    className={`w-full text-left px-4 py-3 transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                      isSelected ? 'bg-[#F1F5F9]' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">{ind.name}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                        <span className="capitalize">{ind.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{ind.fredSeriesId ?? ind.blsSeriesId ?? ind.frequency}</span>
                        <span aria-hidden="true">·</span>
                        <span>{ind.sourceTag === 'Calibrated Baseline' ? 'Baseline' : ind.sourceTag}</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono tabular-nums">
                      <div className="text-xs font-semibold text-slate-900">
                        {ind.latestValue}
                        {ind.unit === '%' || ind.unit === 'K' || ind.unit === 'M' ? ind.unit : ''}
                      </div>
                      <div className={`text-[11px] ${diff >= 0 ? 'text-slate-600' : 'text-slate-500'}`}>
                        vs F: {diff >= 0 ? '+' : ''}{diff.toFixed(ind.stdDev < 1 ? 2 : 1)}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Right Interactive Chart & Detail */}
        {active && (
          <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                  <span className="capitalize">{active.category} Data</span>
                  <span aria-hidden="true">·</span>
                  <span>{active.frequency}</span>
                  <span aria-hidden="true">·</span>
                  <span>{active.sourceTag}</span>
                </div>
                <h2 className="text-lg font-semibold text-slate-900">{active.name}</h2>
                <p className="text-xs text-slate-600 mt-1 max-w-[60ch]">{active.description}</p>
              </div>
              <button
                type="button"
                onClick={handleExportActiveCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer self-start"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </div>

            {/* Key Values */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
              <div className="bg-slate-50 rounded-lg p-3">
                <div className="text-slate-500 font-sans">Latest</div>
                <div className="text-base font-semibold text-slate-900 mt-0.5">
                  {active.latestValue} {active.unit}
                </div>
              </div>
              <div className="bg-slate-50 rounded-lg p-3">
                <div className="text-slate-500 font-sans">Forecast</div>
                <div className="text-base font-semibold text-slate-700 mt-0.5">
                  {active.forecastValue} {active.unit}
                </div>
              </div>
              <div className="bg-slate-50 rounded-lg p-3">
                <div className="text-slate-500 font-sans">Previous</div>
                <div className="text-base font-semibold text-slate-700 mt-0.5">
                  {active.previousValue} {active.unit}
                </div>
              </div>
              <div className="bg-slate-50 rounded-lg p-3">
                <div className="text-slate-500 font-sans">Std Dev (σ)</div>
                <div className="text-base font-semibold text-slate-700 mt-0.5">
                  {active.stdDev} {active.unit}
                </div>
              </div>
            </div>

            {/* Chart */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">
                  {isId ? 'Visualisasi Tren Historis Interaktif' : 'Interactive Historical Series'}
                </span>
                <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showConsensus}
                    onChange={(e) => setShowConsensus(e.target.checked)}
                    className="accent-[#0F2942]"
                  />
                  {isId ? 'Tampilkan Konsensus' : 'Show Consensus'}
                </label>
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={active.history} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
                    <defs>
                      <linearGradient id="indFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#0F2942" stopOpacity={0.18} />
                        <stop offset="95%" stopColor="#0F2942" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="date" tick={{ fontSize: 10.5, fill: '#64748B' }} tickFormatter={(d) => String(d).slice(2, 7)} />
                    <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip
                      contentStyle={{ borderRadius: 8, borderColor: '#CBD5E1', fontSize: 12 }}
                    />
                    {active.targetValue !== undefined && (
                      <ReferenceLine
                        y={active.targetValue}
                        stroke="#BE123C"
                        strokeDasharray="4 4"
                        label={{ value: `Target ${active.targetValue}`, position: 'insideTopRight', fontSize: 10, fill: '#BE123C' }}
                      />
                    )}
                    <Area
                      type="monotone"
                      dataKey="value"
                      name={active.shortName}
                      stroke="#0F2942"
                      strokeWidth={2}
                      fill="url(#indFill)"
                      isAnimationActive={false}
                    />
                    {showConsensus && (
                      <Line
                        type="monotone"
                        dataKey="consensus"
                        name="Consensus"
                        stroke="#B45309"
                        strokeWidth={1.6}
                        strokeDasharray="4 4"
                        dot={false}
                        isAnimationActive={false}
                      />
                    )}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Scenario Override Input */}
            <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="text-xs text-slate-500">
                <div className="font-medium text-slate-700 mb-0.5">
                  {isId ? 'Uji Simulasi Nilai Terbaru (What-If Override)' : 'Test Latest Print Override (What-If)'}
                </div>
                <div>
                  FRED: <span className="font-mono">{active.fredSeriesId ?? '—'}</span> · BLS:{' '}
                  <span className="font-mono">{active.blsSeriesId ?? '—'}</span> · IMF:{' '}
                  <span className="font-mono">{active.imfCode ?? '—'}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="number"
                  step="any"
                  aria-label="Override latest value"
                  value={draftVal}
                  onChange={(e) => setDraftVal(e.target.value)}
                  placeholder={String(active.latestValue)}
                  className="w-28 px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
                />
                <button
                  type="button"
                  onClick={handleApplyManual}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#0F2942] hover:bg-[#173B5E] rounded-lg whitespace-nowrap cursor-pointer"
                >
                  {isId ? 'Terapkan' : 'Apply'}
                </button>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
