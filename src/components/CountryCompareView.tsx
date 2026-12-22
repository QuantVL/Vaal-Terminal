import { useMemo, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { CountryMacroRecord, Language } from '../types/framework';
import { downloadCsv } from '../utils/exportUtils';

interface CountryCompareViewProps {
  lang: Language;
  countries: CountryMacroRecord[];
  imfSubscriptionKey: string;
  onUpdateCountries: (updated: CountryMacroRecord[]) => void;
}

type CompareMetricKey =
  | 'policyRate'
  | 'headlineCpi'
  | 'coreCpi'
  | 'realRate'
  | 'gdpGrowth'
  | 'unemployment'
  | 'debtToGdp'
  | 'goldReservesTonnes';

const METRIC_META: Record<CompareMetricKey, { label: string; unit: string }> = {
  policyRate: { label: 'Policy Rate', unit: '%' },
  headlineCpi: { label: 'Headline CPI', unit: '%' },
  coreCpi: { label: 'Core CPI', unit: '%' },
  realRate: { label: 'Real Policy Rate', unit: '%' },
  gdpGrowth: { label: 'Real GDP Growth', unit: '%' },
  unemployment: { label: 'Unemployment Rate', unit: '%' },
  debtToGdp: { label: 'Debt / GDP', unit: '%' },
  goldReservesTonnes: { label: 'Gold Reserves', unit: 't' },
};

const LINE_COLORS = ['#0F2942', '#B45309', '#0F766E', '#BE123C', '#4F46E5', '#64748B', '#0284C7', '#9333EA', '#CA8A04'];

export function CountryCompareView({
  lang,
  countries,
  imfSubscriptionKey,
  onUpdateCountries,
}: CountryCompareViewProps) {
  const isId = lang === 'id';
  const [selectedIso, setSelectedIso] = useState<string[]>(['USA', 'EUR', 'GBR', 'JPN', 'CHN', 'IDN']);
  const [metric, setMetric] = useState<CompareMetricKey>('realRate');
  const [trajectoryType, setTrajectoryType] = useState<'cpi' | 'gdp'>('cpi');
  const [sortBy, setSortBy] = useState<CompareMetricKey>('realRate');
  const [sortDesc, setSortDesc] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const toggleCountry = (iso3: string) => {
    setSelectedIso((prev) =>
      prev.includes(iso3)
        ? prev.length > 2
          ? prev.filter((c) => c !== iso3)
          : prev
        : [...prev, iso3]
    );
  };

  const activeCountries = useMemo(
    () => countries.filter((c) => selectedIso.includes(c.iso3)),
    [countries, selectedIso]
  );

  const barData = useMemo(
    () =>
      activeCountries.map((c) => ({
        iso3: c.iso3,
        name: c.name,
        value: c[metric],
      })),
    [activeCountries, metric]
  );

  const trajectoryYears = ['2021', '2022', '2023', '2024', '2025', '2026', '2027'];
  const trajectoryData = useMemo(
    () =>
      trajectoryYears.map((yr) => {
        const row: Record<string, string | number> = { year: yr };
        activeCountries.forEach((c) => {
          row[c.iso3] =
            trajectoryType === 'cpi'
              ? c.historicalCpi[yr] ?? c.headlineCpi
              : c.historicalGdp[yr] ?? c.gdpGrowth;
        });
        return row;
      }),
    [activeCountries, trajectoryType]
  );

  const scatterData = useMemo(
    () =>
      activeCountries.map((c) => ({
        name: c.name,
        iso3: c.iso3,
        cpi: c.headlineCpi,
        rate: c.policyRate,
        gdp: Math.max(c.gdpGrowth, 1) * 80,
      })),
    [activeCountries]
  );

  const sortedRows = useMemo(() => {
    return [...activeCountries].sort((a, b) => (sortDesc ? b[sortBy] - a[sortBy] : a[sortBy] - b[sortBy]));
  }, [activeCountries, sortBy, sortDesc]);

  const handleSort = (key: CompareMetricKey) => {
    if (sortBy === key) setSortDesc((d) => !d);
    else {
      setSortBy(key);
      setSortDesc(true);
    }
  };

  const handleFetchImfLive = async () => {
    setIsSyncing(true);
    setSyncError(null);
    setSyncMessage(null);
    try {
      const [cpiRes, gdpRes] = await Promise.all([
        fetch('/api/proxy/imf/datamapper', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            indicator: 'PCPIPCH',
            countries: selectedIso,
            subscriptionKey: imfSubscriptionKey,
          }),
        }),
        fetch('/api/proxy/imf/datamapper', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            indicator: 'NGDP_RPCH',
            countries: selectedIso,
            subscriptionKey: imfSubscriptionKey,
          }),
        }),
      ]);

      if (!cpiRes.ok || !gdpRes.ok) {
        const errPayload = !cpiRes.ok ? await cpiRes.json() : await gdpRes.json();
        throw new Error(errPayload?.error || 'IMF DataMapper API request failed.');
      }

      const cpiJson = (await cpiRes.json()) as { data?: { values?: { PCPIPCH?: Record<string, Record<string, number>> } } };
      const gdpJson = (await gdpRes.json()) as { data?: { values?: { NGDP_RPCH?: Record<string, Record<string, number>> } } };

      const cpiValues = cpiJson.data?.values?.PCPIPCH ?? {};
      const gdpValues = gdpJson.data?.values?.NGDP_RPCH ?? {};
      let updatedCount = 0;

      const updated = countries.map((c) => {
        const cpiSeries = cpiValues[c.iso3];
        const gdpSeries = gdpValues[c.iso3];
        if (!cpiSeries && !gdpSeries) return c;
        updatedCount++;

        const nextHistCpi = { ...c.historicalCpi };
        const nextHistGdp = { ...c.historicalGdp };
        trajectoryYears.forEach((yr) => {
          if (cpiSeries?.[yr] !== undefined) nextHistCpi[yr] = Number(cpiSeries[yr].toFixed(2));
          if (gdpSeries?.[yr] !== undefined) nextHistGdp[yr] = Number(gdpSeries[yr].toFixed(2));
        });

        const nextHeadlineCpi = nextHistCpi['2026'] ?? c.headlineCpi;
        return {
          ...c,
          headlineCpi: nextHeadlineCpi,
          realRate: Number((c.policyRate - nextHeadlineCpi).toFixed(2)),
          gdpGrowth: nextHistGdp['2026'] ?? c.gdpGrowth,
          historicalCpi: nextHistCpi,
          historicalGdp: nextHistGdp,
          source: 'IMF Live' as const,
        };
      });

      if (updatedCount > 0) {
        onUpdateCountries(updated);
        setSyncMessage(
          isId
            ? `Berhasil menyinkronkan data IMF DataMapper untuk ${updatedCount} negara.`
            : `Synced live IMF DataMapper series for ${updatedCount} economies.`
        );
      } else {
        setSyncMessage(
          isId
            ? 'Respons IMF diterima namun tidak ada seri yang cocok untuk kode terpilih.'
            : 'IMF responded, but no matching series were found for the selected ISO codes.'
        );
      }
    } catch (err) {
      setSyncError(
        err instanceof Error
          ? `${err.message} (Baseline dataset remains active.)`
          : 'Unable to reach IMF API.'
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      'cross_country_macro_comparison.csv',
      ['ISO3', 'Country', 'PolicyRate_%', 'HeadlineCPI_%', 'CoreCPI_%', 'RealRate_%', 'GDPGrowth_%', 'Unemployment_%', 'DebtToGDP_%', 'GoldReserves_t', 'Stance', 'Source'],
      sortedRows.map((c) => [
        c.iso3,
        c.name,
        c.policyRate,
        c.headlineCpi,
        c.coreCpi,
        c.realRate,
        c.gdpGrowth,
        c.unemployment,
        c.debtToGdp,
        c.goldReservesTonnes,
        c.centralBankStance,
        c.source,
      ])
    );
  };

  return (
    <div className="space-y-6">
      {/* Filter & IMF Live Sync Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {isId ? 'Perbandingan Makroekonomi Antar Negara' : 'Cross-Country Macroeconomic Comparison'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isId
                ? 'Bandingkan suku bunga riil, inflasi, pertumbuhan PDB, dan cadangan emas bank sentral.'
                : 'Compare real policy rates, inflation trajectories, GDP growth, and sovereign gold reserves.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleFetchImfLive}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F2942] hover:bg-[#173B5E] disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Syncing IMF...' : isId ? 'Sync IMF Live' : 'Sync IMF Live'}
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {countries.map((c) => {
            const active = selectedIso.includes(c.iso3);
            return (
              <button
                key={c.iso3}
                type="button"
                onClick={() => toggleCountry(c.iso3)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#0F2942] text-white border-[#0F2942]'
                    : 'bg-white text-slate-700 border-slate-300 hover:border-slate-400'
                }`}
              >
                {c.iso3} · {c.name}
              </button>
            );
          })}
        </div>

        {syncMessage && <div className="text-xs text-[#0F766E] font-medium">{syncMessage}</div>}
        {syncError && <div className="text-xs text-[#BE123C] font-medium">{syncError}</div>}
      </section>

      {/* Top Charts: Grouped Bar & Real Rate Scatter */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900">
              {METRIC_META[metric].label} ({METRIC_META[metric].unit})
            </h3>
            <select
              aria-label="Select comparison metric"
              value={metric}
              onChange={(e) => setMetric(e.target.value as CompareMetricKey)}
              className="px-2.5 py-1 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
            >
              {(Object.keys(METRIC_META) as CompareMetricKey[]).map((k) => (
                <option key={k} value={k}>
                  {METRIC_META[k].label}
                </option>
              ))}
            </select>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barData} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="iso3" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <ReferenceLine y={0} stroke="#0F172A" />
                <Tooltip
                  formatter={(v: unknown) => [`${v} ${METRIC_META[metric].unit}`, METRIC_META[metric].label]}
                />
                <Bar dataKey="value" fill="#0F2942" radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Inflation vs Policy Rate Frontier
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {isId
                ? 'Titik di atas garis diagonal memiliki suku bunga riil positif (penekan harga emas).'
                : 'Economies above the diagonal carry positive real policy rates (gold headwind).'}
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 16, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" dataKey="cpi" name="CPI" unit="%" domain={[0, 3.5]} tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis type="number" dataKey="rate" name="Policy Rate" unit="%" domain={[0, 6.5]} tick={{ fontSize: 11, fill: '#64748B' }} />
                <ZAxis type="number" dataKey="gdp" range={[80, 340]} />
                <ReferenceLine segment={[{ x: 0, y: 0 }, { x: 3.5, y: 3.5 }]} stroke="#B45309" strokeDasharray="4 4" />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  formatter={(v: unknown, name: unknown) => [`${v}%`, String(name)]}
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.name ?? ''}
                />
                <Scatter data={scatterData} fill="#0F2942" isAnimationActive={false} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Multi-line Historical Trajectory */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {trajectoryType === 'cpi'
                ? 'Inflation Trajectory (2021–2027, % YoY)'
                : 'Real GDP Growth Trajectory (2021–2027, %)'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">IMF WEO baseline &amp; synced DataMapper projections</p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setTrajectoryType('cpi')}
              className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                trajectoryType === 'cpi' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Inflation (CPI)
            </button>
            <button
              type="button"
              onClick={() => setTrajectoryType('gdp')}
              className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                trajectoryType === 'gdp' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Real GDP
            </button>
          </div>
        </div>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={trajectoryData} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="year" tick={{ fontSize: 11, fill: '#64748B' }} />
              <YAxis unit="%" tick={{ fontSize: 11, fill: '#64748B' }} />
              <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#CBD5E1', fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 11.5 }} />
              {activeCountries.map((c, idx) => (
                <Line
                  key={c.iso3}
                  type="monotone"
                  dataKey={c.iso3}
                  name={c.name}
                  stroke={LINE_COLORS[idx % LINE_COLORS.length]}
                  strokeWidth={2}
                  dot={{ r: 2.5 }}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Sortable Comparison Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500">
                <th className="py-3 px-4">Country</th>
                {([
                  ['policyRate', 'Policy Rate'],
                  ['headlineCpi', 'CPI'],
                  ['realRate', 'Real Rate'],
                  ['gdpGrowth', 'GDP'],
                  ['unemployment', 'Unemp.'],
                  ['debtToGdp', 'Debt/GDP'],
                  ['goldReservesTonnes', 'Gold (t)'],
                ] as Array<[CompareMetricKey, string]>).map(([k, lbl]) => (
                  <th key={k} className="py-3 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort(k)}
                      className="hover:text-slate-900 cursor-pointer whitespace-nowrap"
                    >
                      {lbl} {sortBy === k ? (sortDesc ? '↓' : '↑') : ''}
                    </button>
                  </th>
                ))}
                <th className="py-3 px-4 text-right">Stance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sortedRows.map((c) => (
                <tr key={c.iso3} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4">
                    <div className="font-medium text-slate-900">{c.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {c.iso3} · {c.source === 'IMF Live' ? 'IMF Live' : 'Baseline'}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{c.policyRate.toFixed(2)}%</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{c.headlineCpi.toFixed(2)}%</td>
                  <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium ${c.realRate >= 0 ? 'text-slate-900' : 'text-[#0F766E]'}`}>
                    {c.realRate >= 0 ? '+' : ''}{c.realRate.toFixed(2)}%
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{c.gdpGrowth.toFixed(2)}%</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{c.unemployment.toFixed(1)}%</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{c.debtToGdp.toFixed(1)}%</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{c.goldReservesTonnes.toLocaleString()}</td>
                  <td className="py-2.5 px-4 text-right text-slate-700 font-medium">{c.centralBankStance}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
