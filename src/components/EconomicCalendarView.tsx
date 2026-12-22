import { useMemo, useState } from 'react';
import {
  Calendar,
  Database,
  Download,
  RefreshCw,
  Search,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Language,
  MqlCalendarEventItem,
  MqlCalendarImportance,
} from '../types/framework';
import {
  computeCalendarSurprise,
  filterCalendarEvents,
  formatCalendarValue,
} from '../utils/mt5Bridge';
import { downloadCsv } from '../utils/exportUtils';

interface EconomicCalendarViewProps {
  lang: Language;
  events: MqlCalendarEventItem[];
  calendarSource: 'MQL5 Calendar Live' | 'Calibrated Preview';
  snapshotAt: string | null;
  onRefreshCalendar: () => void;
  onOpenApiSetup?: () => void;
}

const CURRENCIES = ['ALL', 'USD', 'EUR', 'GBP', 'JPY', 'CNY', 'AUD', 'CAD', 'CHF'];

export function EconomicCalendarView({
  lang,
  events,
  calendarSource,
  snapshotAt,
  onRefreshCalendar,
  onOpenApiSetup,
}: EconomicCalendarViewProps) {
  const isId = lang === 'id';

  const [currency, setCurrency] = useState('ALL');
  const [importance, setImportance] = useState<'ALL' | MqlCalendarImportance>('ALL');
  const [status, setStatus] = useState<'ALL' | 'RELEASED' | 'UPCOMING'>('ALL');
  const [query, setQuery] = useState('');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(events[0]?.eventId ?? null);

  const filtered = useMemo(
    () => filterCalendarEvents(events, { currency, importance, status, query }),
    [events, currency, importance, status, query]
  );

  const selectedEvent = useMemo(() => {
    if (!selectedEventId) return filtered[0] ?? events[0] ?? null;
    return filtered.find((e) => e.eventId === selectedEventId)
      ?? events.find((e) => e.eventId === selectedEventId)
      ?? filtered[0]
      ?? null;
  }, [events, filtered, selectedEventId]);

  const highCount = useMemo(() => events.filter((e) => e.importance === 'HIGH').length, [events]);
  const releasedCount = useMemo(() => events.filter((e) => e.actual !== null).length, [events]);
  const upcomingCount = useMemo(() => events.filter((e) => e.actual === null).length, [events]);

  const historyChartData = useMemo(() => {
    if (!selectedEvent) return [];
    return selectedEvent.history.map((h) => ({
      time: h.time.slice(0, 10),
      actual: h.actual,
      forecast: h.forecast,
      previous: h.previous,
      revisedPrevious: h.revisedPrevious,
    }));
  }, [selectedEvent]);

  const handleExportCsv = () => {
    downloadCsv(
      `mql5_economic_calendar_${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'event_id',
        'event_name',
        'currency',
        'country_code',
        'importance',
        'release_time',
        'actual',
        'forecast',
        'previous',
        'revised_previous',
        'surprise',
        'unit',
        'snapshot_at',
        'source',
      ],
      filtered.map((ev) => [
        ev.eventId,
        ev.name,
        ev.currency,
        ev.countryCode,
        ev.importance,
        ev.releaseTime,
        ev.actual ?? '',
        ev.forecast ?? '',
        ev.previous ?? '',
        ev.revisedPrevious ?? '',
        computeCalendarSurprise(ev.actual, ev.forecast) ?? '',
        ev.unit,
        ev.snapshotAt,
        ev.source,
      ])
    );
  };

  const importanceBadge = (imp: MqlCalendarImportance) => {
    if (imp === 'HIGH') return 'bg-[#FFF1F2] text-[#BE123C] border-[#FECDD3]';
    if (imp === 'MODERATE') return 'bg-amber-50 text-[#B45309] border-amber-200';
    return 'bg-slate-50 text-slate-600 border-slate-200';
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              Economic Calendar &amp; Data (MQL5 Calendar Structures)
            </h2>
            <span
              className={`px-2 py-0.5 text-[11px] font-medium rounded border ${
                calendarSource === 'MQL5 Calendar Live'
                  ? 'bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4]'
                  : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
            >
              {calendarSource}
            </span>
          </div>
          <p className="text-xs text-slate-500 max-w-2xl">
            {isId
              ? 'Struktur data mengikuti MqlCalendarCountry, MqlCalendarEvent, dan MqlCalendarValue resmi (skala 1e6 otomatis dikonversi, LONG_MIN dipetakan ke kosong). Klik baris untuk melihat nilai historis event.'
              : 'Follows official MqlCalendarCountry, MqlCalendarEvent, and MqlCalendarValue structures (1e6 integer scaling automatically normalized, LONG_MIN mapped to empty). Click any row to inspect historical event values.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenApiSetup && (
            <button
              type="button"
              onClick={onOpenApiSetup}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F2942] bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" />
              {isId ? 'Setup EA' : 'EA Setup'}
            </button>
          )}
          <button
            type="button"
            onClick={onRefreshCalendar}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {isId ? 'Refresh Snapshot' : 'Refresh Snapshot'}
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F2942] hover:bg-[#173B5E] rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </section>

      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] text-slate-500">High-Impact Events</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-[#BE123C] mt-0.5">{highCount}</div>
          <div className="text-[11px] text-slate-500">{events.length} {isId ? 'total event' : 'total events'}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] text-slate-500">{isId ? 'Sudah Rilis (Actual)' : 'Released (Actual)'}</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-[#0F766E] mt-0.5">{releasedCount}</div>
          <div className="text-[11px] text-slate-500">{isId ? 'Lengkap dgn revisi' : 'With revision tracking'}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] text-slate-500">{isId ? 'Akan Datang' : 'Upcoming'}</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-[#0F2942] mt-0.5">{upcomingCount}</div>
          <div className="text-[11px] text-slate-500">{isId ? 'Menunggu rilis aktual' : 'Awaiting actual print'}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] text-slate-500">{isId ? 'Snapshot Diterima' : 'Snapshot Received'}</div>
          <div className="font-mono text-sm font-semibold text-slate-900 mt-1.5">
            {snapshotAt ? snapshotAt.slice(0, 19).replace('T', ' ') : '—'}
          </div>
          <div className="text-[11px] text-slate-500 font-mono">UTC · {calendarSource}</div>
        </div>
      </section>

      {/* Filters */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isId ? 'Cari nama event atau event ID...' : 'Search event name or event ID...'}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F2942]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label={isId ? 'Filter importance' : 'Filter importance'}
              value={importance}
              onChange={(e) => setImportance(e.target.value as 'ALL' | MqlCalendarImportance)}
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 cursor-pointer"
            >
              <option value="ALL">Importance: All</option>
              <option value="HIGH">HIGH</option>
              <option value="MODERATE">MODERATE</option>
              <option value="LOW">LOW</option>
            </select>

            <select
              aria-label={isId ? 'Filter status rilis' : 'Filter release status'}
              value={status}
              onChange={(e) => setStatus(e.target.value as 'ALL' | 'RELEASED' | 'UPCOMING')}
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 cursor-pointer"
            >
              <option value="ALL">Status: All</option>
              <option value="RELEASED">{isId ? 'Released' : 'Released'}</option>
              <option value="UPCOMING">{isId ? 'Upcoming' : 'Upcoming'}</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {CURRENCIES.map((cur) => (
            <button
              key={cur}
              type="button"
              onClick={() => setCurrency(cur)}
              className={`px-2.5 py-1 text-[11px] font-mono font-medium rounded-md border transition-colors cursor-pointer ${
                currency === cur
                  ? 'bg-[#0F2942] text-white border-[#0F2942]'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {cur}
            </button>
          ))}
        </div>
      </section>

      {/* Main Split: Event Table + Historical Values Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <section className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 inline-flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-[#0F2942]" />
              {isId ? 'Daftar Rilis Ekonomi' : 'Economic Release Schedule'}
            </h3>
            <span className="text-xs font-mono text-slate-500">
              {filtered.length} / {events.length} events
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                <tr>
                  <th className="py-2.5 px-3">Event / ID</th>
                  <th className="py-2.5 px-2 whitespace-nowrap">CCY / Imp</th>
                  <th className="py-2.5 px-2 whitespace-nowrap">Release</th>
                  <th className="py-2.5 px-2 text-right whitespace-nowrap">Actual</th>
                  <th className="py-2.5 px-2 text-right whitespace-nowrap">Forecast</th>
                  <th className="py-2.5 px-2 text-right whitespace-nowrap">Prev</th>
                  <th className="py-2.5 px-2 text-right whitespace-nowrap">Rev</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Surprise</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      {isId ? 'Tidak ada event yang cocok dengan filter.' : 'No calendar events match the current filter.'}
                    </td>
                  </tr>
                ) : (
                  filtered.map((ev) => {
                    const isSelected = selectedEvent?.eventId === ev.eventId;
                    const surprise = computeCalendarSurprise(ev.actual, ev.forecast);
                    return (
                      <tr
                        key={`${ev.eventId}-${ev.valueId}`}
                        onClick={() => setSelectedEventId(ev.eventId)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900 leading-snug">{ev.name}</div>
                          <div className="text-[10.5px] font-mono text-slate-500 whitespace-nowrap mt-0.5">
                            ID {ev.eventId} · {ev.sector || ev.eventCode}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 whitespace-nowrap">
                          <div className="flex flex-col items-start gap-0.5">
                            <span className="font-mono font-semibold text-slate-800">{ev.currency}</span>
                            <span className={`px-1.5 py-0.5 text-[9.5px] font-medium rounded border ${importanceBadge(ev.importance)}`}>
                              {ev.importance}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-2 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                          <div>{ev.releaseTime.slice(0, 10)}</div>
                          <div className="text-[10px] text-slate-400">{ev.releaseTime.slice(11, 16)} UTC</div>
                        </td>
                        <td className={`py-2.5 px-2 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${ev.actual === null ? 'text-slate-400' : 'text-slate-900'}`}>
                          {formatCalendarValue(ev.actual, ev.unit, ev.multiplier)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatCalendarValue(ev.forecast, ev.unit, ev.multiplier)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {formatCalendarValue(ev.previous, ev.unit, ev.multiplier)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatCalendarValue(ev.revisedPrevious, ev.unit, ev.multiplier)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                            surprise === null
                              ? 'text-slate-400'
                              : surprise > 0
                                ? 'text-[#0F766E]'
                                : surprise < 0
                                  ? 'text-[#BE123C]'
                                  : 'text-slate-600'
                          }`}
                        >
                          {surprise === null ? '—' : `${surprise > 0 ? '+' : ''}${surprise.toFixed(2)}${ev.unit}`}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right: Historical Event Values Panel */}
        <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          {selectedEvent ? (
            <>
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500">
                  <span>ID {selectedEvent.eventId}</span>
                  <span>·</span>
                  <span>{selectedEvent.currency}</span>
                  <span>·</span>
                  <span className={`px-1.5 py-0.5 rounded border ${importanceBadge(selectedEvent.importance)}`}>
                    {selectedEvent.importance}
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-slate-900">{selectedEvent.name}</h3>
                <div className="text-[11px] text-slate-500 font-mono">
                  Snapshot: {selectedEvent.snapshotAt.slice(0, 19).replace('T', ' ')} UTC
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums">
                <div className="bg-slate-50 rounded-lg p-2.5">
                  <div className="font-sans text-[10.5px] text-slate-500">Actual</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {formatCalendarValue(selectedEvent.actual, selectedEvent.unit, selectedEvent.multiplier)}
                  </div>
                </div>
                <div className="bg-slate-50 rounded-lg p-2.5">
                  <div className="font-sans text-[10.5px] text-slate-500">Forecast</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {formatCalendarValue(selectedEvent.forecast, selectedEvent.unit, selectedEvent.multiplier)}
                  </div>
                </div>
                <div className="bg-slate-50 rounded-lg p-2.5">
                  <div className="font-sans text-[10.5px] text-slate-500">Previous</div>
                  <div className="font-semibold text-slate-700 mt-0.5">
                    {formatCalendarValue(selectedEvent.previous, selectedEvent.unit, selectedEvent.multiplier)}
                  </div>
                </div>
                <div className="bg-slate-50 rounded-lg p-2.5">
                  <div className="font-sans text-[10.5px] text-slate-500">Revised Previous</div>
                  <div className="font-semibold text-slate-700 mt-0.5">
                    {formatCalendarValue(selectedEvent.revisedPrevious, selectedEvent.unit, selectedEvent.multiplier)}
                  </div>
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-700 mb-2">
                  {isId ? 'Historical Event Values (Actual vs Forecast)' : 'Historical Event Values (Actual vs Forecast)'}
                </div>
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={historyChartData} margin={{ top: 4, right: 6, left: -18, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="time" tick={{ fontSize: 9.5, fill: '#64748B' }} minTickGap={16} />
                      <YAxis tick={{ fontSize: 10, fill: '#64748B' }} />
                      <Tooltip contentStyle={{ borderRadius: 8, fontSize: 11 }} />
                      <Legend wrapperStyle={{ fontSize: 10 }} />
                      <Bar dataKey="actual" name="Actual" fill="#0F2942" isAnimationActive={false} />
                      <Bar dataKey="forecast" name="Forecast" fill="#94A3B8" isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="overflow-x-auto max-h-48 overflow-y-auto border border-slate-100 rounded-lg">
                <table className="w-full text-left border-collapse text-[11px] font-mono tabular-nums">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 font-sans text-slate-500">
                    <tr>
                      <th className="py-1.5 px-2.5">Date</th>
                      <th className="py-1.5 px-2 text-right">Act</th>
                      <th className="py-1.5 px-2 text-right">Fcst</th>
                      <th className="py-1.5 px-2 text-right">Prev</th>
                      <th className="py-1.5 px-2.5 text-right">Rev</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {[...selectedEvent.history].reverse().map((h) => (
                      <tr key={h.valueId}>
                        <td className="py-1.5 px-2.5 text-slate-600">{h.time.slice(0, 10)}</td>
                        <td className="py-1.5 px-2 text-right text-slate-900 font-semibold">{h.actual ?? '—'}</td>
                        <td className="py-1.5 px-2 text-right text-slate-600">{h.forecast ?? '—'}</td>
                        <td className="py-1.5 px-2 text-right text-slate-500">{h.previous ?? '—'}</td>
                        <td className="py-1.5 px-2.5 text-right text-slate-600">{h.revisedPrevious ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="text-xs text-slate-500 text-center py-8">
              {isId ? 'Pilih satu event untuk melihat riwayat nilai.' : 'Select an event to inspect historical values.'}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
