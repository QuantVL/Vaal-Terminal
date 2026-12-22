import { parquetMetadata, parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import { ColumnMap, OhlcvCandle } from '../types/framework';

const TIME_CANDIDATES = ['date', 'datetime', 'timestamp', 'time', 'ts', 'open_time'];
const OPEN_CANDIDATES = ['open', 'o', 'open_price'];
const HIGH_CANDIDATES = ['high', 'h', 'high_price'];
const LOW_CANDIDATES = ['low', 'l', 'low_price'];
const CLOSE_CANDIDATES = ['close', 'c', 'close_price', 'adj_close', 'price'];
const VOLUME_CANDIDATES = ['volume', 'vol', 'v', 'tick_volume'];

export function detectColumnMap(headers: string[]): ColumnMap {
  const findCol = (candidates: string[]) => {
    const lowerMap = new Map(headers.map((h) => [h.toLowerCase().trim(), h]));
    for (const c of candidates) {
      const hit = lowerMap.get(c);
      if (hit) return hit;
    }
    for (const h of headers) {
      const hl = h.toLowerCase();
      if (candidates.some((c) => hl.includes(c))) return h;
    }
    return '';
  };

  return {
    time: findCol(TIME_CANDIDATES),
    open: findCol(OPEN_CANDIDATES),
    high: findCol(HIGH_CANDIDATES),
    low: findCol(LOW_CANDIDATES),
    close: findCol(CLOSE_CANDIDATES),
    volume: findCol(VOLUME_CANDIDATES),
  };
}

function toTimestampMs(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (raw instanceof Date) return Number.isFinite(raw.getTime()) ? raw.getTime() : null;
  if (typeof raw === 'bigint') {
    const num = Number(raw);
    if (num > 1e15) return Math.floor(num / 1e6); // nanoseconds
    if (num > 1e12) return num; // milliseconds
    if (num > 1e9) return num * 1000; // seconds
    return num;
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    if (raw > 1e15) return Math.floor(raw / 1e6);
    if (raw > 1e12) return raw;
    if (raw > 1e9) return raw * 1000;
    return raw;
  }
  const str = String(raw).trim();
  if (!str) return null;
  const parsed = Date.parse(str);
  return Number.isFinite(parsed) ? parsed : null;
}

function toNumber(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw === 'bigint') return Number(raw);
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw).replace(/[$,\s]/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function normalizeOhlcvRows(
  rows: Array<Record<string, unknown>>,
  explicitMap?: Partial<ColumnMap>
): { candles: OhlcvCandle[]; columns: string[]; detectedMap: ColumnMap } {
  if (!rows || rows.length === 0) {
    return {
      candles: [],
      columns: [],
      detectedMap: { time: '', open: '', high: '', low: '', close: '', volume: '' },
    };
  }

  const columns = Object.keys(rows[0]);
  const autoMap = detectColumnMap(columns);
  const map: ColumnMap = {
    time: explicitMap?.time || autoMap.time,
    open: explicitMap?.open || autoMap.open,
    high: explicitMap?.high || autoMap.high,
    low: explicitMap?.low || autoMap.low,
    close: explicitMap?.close || autoMap.close,
    volume: explicitMap?.volume || autoMap.volume,
  };

  if (!map.close) {
    throw new Error('Could not find a Close price column. Please map columns manually.');
  }

  const candles: OhlcvCandle[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const close = toNumber(row[map.close]);
    if (close === null || close <= 0) continue;

    const open = (map.open ? toNumber(row[map.open]) : null) ?? close;
    const high = Math.max(open, close, (map.high ? toNumber(row[map.high]) : null) ?? Math.max(open, close));
    const low = Math.min(open, close, (map.low ? toNumber(row[map.low]) : null) ?? Math.min(open, close));
    const volume = Math.max(0, (map.volume ? toNumber(row[map.volume]) : null) ?? 0);

    const tsMs = (map.time ? toTimestampMs(row[map.time]) : null) ?? Date.UTC(2025, 0, 1) + i * 86400000;
    const isoDate = new Date(tsMs).toISOString().slice(0, 10);

    candles.push({
      time: isoDate,
      timestampMs: tsMs,
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(close.toFixed(2)),
      volume: Math.round(volume),
    });
  }

  candles.sort((a, b) => a.timestampMs - b.timestampMs);

  // Preserve HH:mm for intraday Parquet files that have multiple bars on the same calendar day
  if (candles.length > 1) {
    const uniqueDays = new Set(candles.map((c) => c.time));
    if (uniqueDays.size < candles.length * 0.85) {
      for (const c of candles) {
        c.time = new Date(c.timestampMs).toISOString().slice(0, 16).replace('T', ' ');
      }
    }
  }

  return { candles, columns, detectedMap: map };
}

/** Parse a real binary Apache Parquet file (.parquet) into OHLCV candles in-browser */
export async function parseXauusdParquetBuffer(
  buffer: ArrayBuffer,
  explicitMap?: Partial<ColumnMap>
): Promise<{
  candles: OhlcvCandle[];
  columns: string[];
  detectedMap: ColumnMap;
  totalRows: number;
}> {
  if (!buffer || buffer.byteLength < 8) {
    throw new Error('File is empty or too small to be a valid Parquet file.');
  }

  // Validate PAR1 magic bytes at start and end
  const view = new Uint8Array(buffer);
  const decoder = new TextDecoder();
  const headerMagic = decoder.decode(view.slice(0, 4));
  const footerMagic = decoder.decode(view.slice(view.byteLength - 4));
  if (headerMagic !== 'PAR1' || footerMagic !== 'PAR1') {
    throw new Error('Invalid Parquet signature (missing PAR1 header/footer). Upload a valid .parquet file or use CSV.');
  }

  const metadata = parquetMetadata(buffer);
  const schemaCols = (metadata.schema ?? []).filter((s) => s.name && s.name !== 'schema').map((s) => s.name);
  const rawRows = (await parquetReadObjects({
    file: buffer,
    compressors,
    rowStart: 0,
    rowEnd: Math.min(Number(metadata.num_rows ?? 20000), 20000),
  })) as Array<Record<string, unknown>>;

  const result = normalizeOhlcvRows(rawRows, explicitMap);
  return {
    ...result,
    columns: result.columns.length > 0 ? result.columns : schemaCols,
    totalRows: Number(metadata.num_rows ?? rawRows.length),
  };
}

/** Convenience CSV parser for XAU/USD OHLCV data */
export function parseXauusdCsvText(
  csvText: string,
  explicitMap?: Partial<ColumnMap>
): { candles: OhlcvCandle[]; columns: string[]; detectedMap: ColumnMap; totalRows: number } {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    throw new Error('CSV file must include a header row and at least one data row.');
  }

  const headers = lines[0].split(',').map((h) => h.replace(/^"|"$/g, '').trim());
  const rows: Array<Record<string, unknown>> = [];

  for (let i = 1; i < lines.length; i++) {
    const vals = lines[i].split(',').map((v) => v.replace(/^"|"$/g, '').trim());
    if (vals.length < headers.length) continue;
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx];
    });
    rows.push(obj);
  }

  const normalized = normalizeOhlcvRows(rows, explicitMap);
  return { ...normalized, totalRows: rows.length };
}

/** Formula-injection-safe CSV cell serializer */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const trimmed = raw.replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(trimmed) && Number.isNaN(Number(trimmed))
    ? `'${trimmed}`
    : trimmed;
  if (/[",]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function buildCsvContent(headers: string[], rows: Array<Array<unknown>>): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return [headerLine, ...dataLines].join('\n');
}
