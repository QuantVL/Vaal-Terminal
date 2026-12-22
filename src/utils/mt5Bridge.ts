import {
  MqlCalendarEventItem,
  MqlCalendarImportance,
  Mt5Tick,
} from '../types/framework';

/** MQL5 represents missing calendar values as LONG_MIN (-9223372036854775808). */
export const MQL5_LONG_MIN_STR = '-9223372036854775808';
export const MQL5_VALUE_SCALE = 1_000_000;

/**
 * Converts a raw MQL5 Calendar integer value (scaled by 1e6) into a JS number,
 * returning null for MQL5 sentinel missing values or non-finite inputs.
 */
export function unscaleMql5Value(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'string' && raw.trim() === MQL5_LONG_MIN_STR) return null;
  const num = Number(raw);
  if (!Number.isFinite(num)) return null;
  // Guard against IEEE-754 rounded LONG_MIN sentinel
  if (Math.abs(num) > 1e15) return null;
  return Number((num / MQL5_VALUE_SCALE).toFixed(4));
}

export function normalizeMql5Importance(raw: unknown): MqlCalendarImportance {
  if (typeof raw === 'string') {
    const up = raw.trim().toUpperCase();
    if (up.includes('HIGH') || up === '3') return 'HIGH';
    if (up.includes('MODERATE') || up.includes('MED') || up === '2') return 'MODERATE';
    if (up.includes('LOW') || up === '1') return 'LOW';
    return 'NONE';
  }
  if (raw === 3) return 'HIGH';
  if (raw === 2) return 'MODERATE';
  if (raw === 1) return 'LOW';
  return 'NONE';
}

export function computeCalendarSurprise(
  actual: number | null,
  forecast: number | null
): number | null {
  if (actual === null || forecast === null) return null;
  if (!Number.isFinite(actual) || !Number.isFinite(forecast)) return null;
  return Number((actual - forecast).toFixed(4));
}

export function formatCalendarValue(
  value: number | null,
  unit = '',
  multiplierLabel = ''
): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const formatted =
    abs >= 1000
      ? value.toLocaleString(undefined, { maximumFractionDigits: 1 })
      : abs >= 10
        ? value.toFixed(1)
        : value.toFixed(2);
  return `${formatted}${multiplierLabel}${unit}`;
}

export function computeSpreadPoints(bid: number, ask: number, digits = 2): number {
  if (!Number.isFinite(bid) || !Number.isFinite(ask)) return 0;
  const point = Math.pow(10, -digits);
  return Math.max(0, Math.round((ask - bid) / point));
}

/** Merges new incoming ticks, deduplicates by timeMs + bid + ask, and caps buffer length. */
export function mergeTickStream(
  existing: Mt5Tick[],
  incoming: Mt5Tick[],
  maxSize = 300
): Mt5Tick[] {
  const seen = new Set<string>();
  const combined = [...existing, ...incoming];
  const unique: Mt5Tick[] = [];
  for (const t of combined) {
    if (!t || !Number.isFinite(t.timeMs)) continue;
    const key = `${t.timeMs}|${t.bid}|${t.ask}|${t.volume}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(t);
  }
  unique.sort((a, b) => a.timeMs - b.timeMs);
  return unique.length > maxSize ? unique.slice(unique.length - maxSize) : unique;
}

export function filterCalendarEvents(
  events: MqlCalendarEventItem[],
  opts: {
    currency: string;
    importance: 'ALL' | MqlCalendarImportance;
    status: 'ALL' | 'RELEASED' | 'UPCOMING';
    query: string;
  }
): MqlCalendarEventItem[] {
  const q = opts.query.trim().toLowerCase();
  return events
    .filter((ev) => {
      if (opts.currency !== 'ALL' && ev.currency.toUpperCase() !== opts.currency.toUpperCase()) {
        return false;
      }
      if (opts.importance !== 'ALL' && ev.importance !== opts.importance) {
        return false;
      }
      if (opts.status === 'RELEASED' && ev.actual === null) return false;
      if (opts.status === 'UPCOMING' && ev.actual !== null) return false;
      if (q) {
        const hay = `${ev.name} ${ev.eventId} ${ev.currency} ${ev.countryCode} ${ev.sector}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => a.releaseTime.localeCompare(b.releaseTime));
}
