import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_HOSTS = new Set([
  'api.stlouisfed.org',
  'api.bls.gov',
  'www.imf.org',
  'api.imf.org',
]);

const SERIES_ID_RE = /^[A-Za-z0-9_.-]{1,40}$/;
const BLS_SERIES_RE = /^[A-Za-z0-9]{1,30}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const IMF_CODE_RE = /^[A-Za-z0-9_.-]{1,40}$/;
const IMF_KEY_RE = /^[A-Za-z0-9_.+-]{0,120}$/;
const ISO3_RE = /^[A-Z]{2,4}$/;
const YEAR_RE = /^(19|20)\d{2}$/;

function assertAllowedHttpsUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS upstream hosts are allowed.');
  }
  if (!ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(`Disallowed upstream host: ${parsed.hostname}`);
  }
  return parsed;
}

async function fetchUpstreamJson(url: string, init?: RequestInit): Promise<{ status: number; data: unknown }> {
  const safeUrl = assertAllowedHttpsUrl(url);
  const response = await fetch(safeUrl.toString(), {
    ...init,
    signal: AbortSignal.timeout(15000),
    headers: {
      Accept: 'application/json',
      'User-Agent': 'VaalADPTerminal/1.0',
      ...(init?.headers ?? {}),
    },
  });

  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = { raw: text.slice(0, 1000) };
  }
  return { status: response.status, data: parsed };
}

function getHeaderKey(req: Request, name: string): string {
  const raw = req.headers[name.toLowerCase()];
  return typeof raw === 'string' ? raw.trim() : '';
}

const MT5_SYMBOL_RE = /^[A-Za-z0-9_.-]{1,20}$/;
const MT5_ALLOWED_TF = new Set(['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1', 'W1']);

function verifyMt5BridgeToken(req: Request): boolean {
  const expected = process.env.MT5_BRIDGE_TOKEN?.trim() || '';
  if (!expected) return true; // Optional in local preview unless explicitly configured
  const authHeader = getHeaderKey(req, 'authorization');
  const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const provided = bearer || getHeaderKey(req, 'x-bridge-token');
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function unscaleServerMql5(raw: unknown, scaled: boolean): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'string' && raw.trim() === '-9223372036854775808') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || Math.abs(n) > 1e15) return null;
  return scaled ? Number((n / 1_000_000).toFixed(4)) : Number(n.toFixed(4));
}

function normImportance(raw: unknown): 'NONE' | 'LOW' | 'MODERATE' | 'HIGH' {
  if (typeof raw === 'string') {
    const up = raw.toUpperCase();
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

function inferAssetCategory(symbol: string): 'Metals' | 'FX' | 'Indices' | 'Commodities' {
  const s = symbol.toUpperCase();
  if (s.includes('XAU') || s.includes('XAG') || s.includes('GOLD') || s.includes('SILVER')) return 'Metals';
  if (s.includes('OIL') || s.includes('WTI') || s.includes('BRENT') || s.includes('NGAS')) return 'Commodities';
  if (s.includes('US500') || s.includes('SPX') || s.includes('NAS') || s.includes('DXY') || s.includes('DOW')) return 'Indices';
  return 'FX';
}

interface StoredQuote {
  symbol: string;
  description: string;
  category: 'Metals' | 'FX' | 'Indices' | 'Commodities';
  digits: number;
  bid: number;
  ask: number;
  spreadPts: number;
  last: number;
  tickVolume: number;
  dailyChangePct: number;
  depthSupported: boolean;
  updatedAt: string;
  source: 'MT5 Bridge Live';
}

interface StoredTick {
  timeMs: number;
  timeIso: string;
  bid: number;
  ask: number;
  last: number;
  volume: number;
  flags: number;
}

interface StoredCandle {
  time: string;
  timestampMs: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface StoredDepth {
  type: 'BUY' | 'SELL';
  price: number;
  volume: number;
}

const mt5Store: {
  lastHeartbeat: string | null;
  broker: string | null;
  accountServer: string | null;
  quotes: Map<string, StoredQuote>;
  ticks: Map<string, StoredTick[]>;
  candles: Map<string, StoredCandle[]>; // key: SYMBOL|TF
  depth: Map<string, StoredDepth[]>;
  calendarEvents: Array<Record<string, unknown>>;
  lastCalendarSnapshot: string | null;
} = {
  lastHeartbeat: null,
  broker: null,
  accountServer: null,
  quotes: new Map(),
  ticks: new Map(),
  candles: new Map(),
  depth: new Map(),
  calendarEvents: [],
  lastCalendarSnapshot: null,
};

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Basic security headers appropriate for iframe preview
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  // Expose only boolean availability of server environment keys (never key values)
  app.get('/api/config/status', (_req: Request, res: Response) => {
    res.json({
      fredEnvConfigured: Boolean(process.env.FRED_API_KEY?.trim()),
      blsEnvConfigured: Boolean(process.env.BLS_API_KEY?.trim()),
      imfEnvConfigured: Boolean(process.env.IMF_SUBSCRIPTION_KEY?.trim()),
    });
  });

  // FRED API proxy
  app.post('/api/proxy/fred', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        seriesId?: string;
        observationStart?: string;
        observationEnd?: string;
        limit?: number;
        sortOrder?: 'asc' | 'desc';
        apiKey?: string;
      };

      const seriesId = String(body.seriesId ?? '').trim().toUpperCase();
      if (!SERIES_ID_RE.test(seriesId)) {
        res.status(400).json({ error: 'Invalid FRED series ID format.' });
        return;
      }

      const apiKey =
        (typeof body.apiKey === 'string' && body.apiKey.trim()) ||
        getHeaderKey(req, 'x-fred-api-key') ||
        process.env.FRED_API_KEY?.trim() ||
        '';

      if (!apiKey) {
        res.status(400).json({
          error: 'FRED API key is required. Enter your key in the API Configuration page or set FRED_API_KEY in server environment.',
        });
        return;
      }

      const params = new URLSearchParams({
        series_id: seriesId,
        api_key: apiKey,
        file_type: 'json',
        sort_order: body.sortOrder === 'asc' ? 'asc' : 'desc',
        limit: String(Math.min(Math.max(Number(body.limit || 120), 1), 1000)),
      });

      if (body.observationStart && ISO_DATE_RE.test(body.observationStart)) {
        params.set('observation_start', body.observationStart);
      }
      if (body.observationEnd && ISO_DATE_RE.test(body.observationEnd)) {
        params.set('observation_end', body.observationEnd);
      }

      const url = `https://api.stlouisfed.org/fred/series/observations?${params.toString()}`;
      const upstream = await fetchUpstreamJson(url);

      if (upstream.status >= 400) {
        res.status(upstream.status).json({
          error: 'FRED upstream returned an error.',
          details: upstream.data,
        });
        return;
      }

      const payload = upstream.data as { observations?: Array<{ date: string; value: string }> };
      const observations = Array.isArray(payload?.observations)
        ? payload.observations
            .filter((o) => o && o.value !== '.' && Number.isFinite(Number(o.value)))
            .map((o) => ({ date: o.date, value: Number(o.value) }))
            .reverse()
        : [];

      res.json({
        source: 'FRED',
        seriesId,
        count: observations.length,
        observations,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach FRED API.';
      res.status(502).json({ error: msg });
    }
  });

  // BLS Public API v2 proxy
  app.post('/api/proxy/bls', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        seriesIds?: string[];
        startYear?: string | number;
        endYear?: string | number;
        registrationKey?: string;
      };

      const rawIds = Array.isArray(body.seriesIds) ? body.seriesIds : [];
      const seriesIds = rawIds
        .map((id) => String(id).trim().toUpperCase())
        .filter((id) => BLS_SERIES_RE.test(id))
        .slice(0, 10);

      if (seriesIds.length === 0) {
        res.status(400).json({ error: 'Provide at least one valid BLS series ID.' });
        return;
      }

      const currentYear = new Date().getFullYear();
      const startStr = String(body.startYear ?? currentYear - 4).trim();
      const endStr = String(body.endYear ?? currentYear).trim();

      if (!YEAR_RE.test(startStr) || !YEAR_RE.test(endStr) || Number(startStr) > Number(endStr)) {
        res.status(400).json({ error: 'Invalid year range for BLS request.' });
        return;
      }

      const registrationKey =
        (typeof body.registrationKey === 'string' && body.registrationKey.trim()) ||
        getHeaderKey(req, 'x-bls-api-key') ||
        process.env.BLS_API_KEY?.trim() ||
        '';

      const requestPayload: Record<string, unknown> = {
        seriesid: seriesIds,
        startyear: startStr,
        endyear: endStr,
      };
      if (registrationKey) {
        requestPayload.registrationkey = registrationKey;
        requestPayload.calculations = true;
      }

      const upstream = await fetchUpstreamJson('https://api.bls.gov/publicAPI/v2/timeseries/data/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestPayload),
      });

      if (upstream.status >= 400) {
        res.status(upstream.status).json({ error: 'BLS upstream returned an error.', details: upstream.data });
        return;
      }

      const bls = upstream.data as {
        status?: string;
        message?: string[];
        Results?: {
          series?: Array<{
            seriesID: string;
            data: Array<{ year: string; period: string; periodName: string; value: string }>;
          }>;
        };
      };

      const series = (bls.Results?.series ?? []).map((s) => ({
        seriesId: s.seriesID,
        observations: (s.data ?? [])
          .filter((d) => /^M(0[1-9]|1[0-2])$/.test(d.period) || /^Q0[1-4]$/.test(d.period))
          .map((d) => {
            const month = d.period.startsWith('M')
              ? d.period.slice(1)
              : String(Number(d.period.slice(1)) * 3).padStart(2, '0');
            return {
              date: `${d.year}-${month}-01`,
              period: d.period,
              periodName: d.periodName,
              value: Number(d.value),
            };
          })
          .filter((d) => Number.isFinite(d.value))
          .sort((a, b) => a.date.localeCompare(b.date)),
      }));

      res.json({
        source: 'BLS',
        status: bls.status ?? 'UNKNOWN',
        messages: bls.message ?? [],
        series,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach BLS Public API.';
      res.status(502).json({ error: msg });
    }
  });

  // IMF DataMapper Public API proxy (used for cross-country macro comparison)
  app.post('/api/proxy/imf/datamapper', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        indicator?: string;
        countries?: string[];
        subscriptionKey?: string;
      };

      const indicator = String(body.indicator ?? 'PCPIPCH').trim().toUpperCase();
      if (!IMF_CODE_RE.test(indicator)) {
        res.status(400).json({ error: 'Invalid IMF DataMapper indicator code.' });
        return;
      }

      const countries = (Array.isArray(body.countries) ? body.countries : ['USA', 'EUR', 'JPN', 'GBR', 'CHN', 'IDN'])
        .map((c) => String(c).trim().toUpperCase())
        .filter((c) => ISO3_RE.test(c))
        .slice(0, 15);

      if (countries.length === 0) {
        res.status(400).json({ error: 'Provide at least one valid IMF country code.' });
        return;
      }

      const subscriptionKey =
        (typeof body.subscriptionKey === 'string' && body.subscriptionKey.trim()) ||
        getHeaderKey(req, 'x-imf-subscription-key') ||
        process.env.IMF_SUBSCRIPTION_KEY?.trim() ||
        '';

      const url = `https://www.imf.org/external/datamapper/api/v1/${encodeURIComponent(indicator)}/${countries.map(encodeURIComponent).join('/')}`;
      const headers: Record<string, string> = {};
      if (subscriptionKey) {
        headers['Ocp-Apim-Subscription-Key'] = subscriptionKey;
      }

      const upstream = await fetchUpstreamJson(url, { headers });
      if (upstream.status >= 400) {
        res.status(upstream.status).json({ error: 'IMF DataMapper upstream returned an error.', details: upstream.data });
        return;
      }

      res.json({
        source: 'IMF DataMapper',
        indicator,
        countries,
        data: upstream.data,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach IMF DataMapper API.';
      res.status(502).json({ error: msg });
    }
  });

  // IMF SDMX 3.0 JSON proxy (migrated from retired dataservices.imf.org to live api.imf.org)
  app.post('/api/proxy/imf/sdmx', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        dataset?: string;
        frequency?: string;
        area?: string;
        indicator?: string;
        key?: string;
        startPeriod?: string;
        endPeriod?: string;
        subscriptionKey?: string;
      };

      const dataset = String(body.dataset ?? 'CPI').trim().toUpperCase();
      const rawKey = typeof body.key === 'string' && body.key.trim()
        ? body.key.trim().toUpperCase()
        : (() => {
            const area = String(body.area ?? 'USA').trim().toUpperCase();
            const ind = String(body.indicator ?? '').trim().toUpperCase();
            const freq = String(body.frequency ?? 'M').trim().toUpperCase();
            return ind ? `${area}.${ind}.${freq}` : area;
          })();

      if (!IMF_CODE_RE.test(dataset) || !IMF_KEY_RE.test(rawKey) || rawKey.length === 0) {
        res.status(400).json({ error: 'Invalid IMF SDMX 3.0 dataset or key parameters.' });
        return;
      }

      const queryParts: string[] = [];
      if (body.startPeriod && /^(19|20)\d{2}(-[MQ]?\d{2})?$/.test(body.startPeriod)) {
        queryParts.push(`c%5BTIME_PERIOD%5D=ge:${encodeURIComponent(body.startPeriod)}`);
      }
      if (body.endPeriod && /^(19|20)\d{2}(-[MQ]?\d{2})?$/.test(body.endPeriod)) {
        queryParts.push(`c%5BTIME_PERIOD%5D=le:${encodeURIComponent(body.endPeriod)}`);
      }

      const subscriptionKey =
        (typeof body.subscriptionKey === 'string' && body.subscriptionKey.trim()) ||
        getHeaderKey(req, 'x-imf-subscription-key') ||
        process.env.IMF_SUBSCRIPTION_KEY?.trim() ||
        '';

      const headers: Record<string, string> = {
        Accept: 'application/vnd.sdmx.data+json;version=2.0.0',
      };
      if (subscriptionKey) {
        headers['Ocp-Apim-Subscription-Key'] = subscriptionKey;
      }

      const qs = queryParts.join('&');
      const url = `https://api.imf.org/external/sdmx/3.0/data/dataflow/IMF.STA/${encodeURIComponent(dataset)}/+/${encodeURIComponent(rawKey).replace(/%2B/gi, '+')}${qs ? `?${qs}` : ''}`;

      const upstream = await fetchUpstreamJson(url, { headers });
      if (upstream.status >= 400) {
        res.status(upstream.status).json({ error: 'IMF SDMX 3.0 upstream returned an error.', details: upstream.data });
        return;
      }

      // Extract lightweight summary stats from SDMX-JSON 2.0.0 payload
      const payload = upstream.data as {
        data?: {
          dataSets?: Array<{
            series?: Record<string, { observations?: Record<string, Array<string | number | null>> }>;
          }>;
          structures?: Array<{
            dimensions?: {
              observation?: Array<{ values?: Array<{ value?: string; id?: string }> }>;
            };
          }>;
        };
      };

      const seriesMap = payload?.data?.dataSets?.[0]?.series ?? {};
      const seriesKeys = Object.keys(seriesMap);
      const timeValues = payload?.data?.structures?.[0]?.dimensions?.observation?.[0]?.values ?? [];

      let observationCount = 0;
      let latestPeriod: string | null = null;
      let latestValue: number | null = null;

      for (const sk of seriesKeys) {
        const obs = seriesMap[sk]?.observations ?? {};
        const obsKeys = Object.keys(obs);
        observationCount += obsKeys.length;
        if (latestValue === null && obsKeys.length > 0) {
          const lastObsIdx = obsKeys.map(Number).sort((a, b) => a - b).pop() ?? 0;
          const rawVal = obs[String(lastObsIdx)]?.[0];
          const numVal = rawVal !== null && rawVal !== undefined ? Number(rawVal) : NaN;
          if (Number.isFinite(numVal)) {
            latestValue = numVal;
            const tEntry = timeValues[lastObsIdx];
            latestPeriod = tEntry?.value ?? tEntry?.id ?? null;
          }
        }
      }

      res.json({
        source: 'IMF SDMX 3.0',
        dataset,
        key: rawKey,
        seriesCount: seriesKeys.length,
        observationCount,
        latestPeriod,
        latestValue,
        data: upstream.data,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach IMF SDMX 3.0 API.';
      res.status(502).json({ error: msg });
    }
  });

  // ---- MetaTrader 5 Market Data & MQL5 Economic Calendar Bridge ----
  app.get('/api/mt5/status', (_req: Request, res: Response) => {
    const hbMs = mt5Store.lastHeartbeat ? Date.parse(mt5Store.lastHeartbeat) : 0;
    const connected = Boolean(hbMs && Date.now() - hbMs < 60_000);
    res.json({
      connected,
      mode: connected ? 'push_live' : mt5Store.quotes.size > 0 ? 'push_live' : 'offline_preview',
      tokenRequired: Boolean(process.env.MT5_BRIDGE_TOKEN?.trim()),
      lastHeartbeat: mt5Store.lastHeartbeat,
      lastCalendarSnapshot: mt5Store.lastCalendarSnapshot,
      symbols: Array.from(mt5Store.quotes.keys()),
      calendarEventCount: mt5Store.calendarEvents.length,
      broker: mt5Store.broker,
      accountServer: mt5Store.accountServer,
    });
  });

  app.get('/api/mt5/assets', (_req: Request, res: Response) => {
    res.json({
      source: mt5Store.quotes.size > 0 ? 'MT5 Bridge Live' : 'offline_preview',
      lastHeartbeat: mt5Store.lastHeartbeat,
      quotes: Array.from(mt5Store.quotes.values()),
    });
  });

  app.get('/api/mt5/market', (req: Request, res: Response) => {
    const rawSym = String(req.query.symbol ?? 'XAUUSD').trim().toUpperCase();
    const rawTf = String(req.query.timeframe ?? 'D1').trim().toUpperCase();
    if (!MT5_SYMBOL_RE.test(rawSym) || !MT5_ALLOWED_TF.has(rawTf)) {
      res.status(400).json({ error: 'Invalid symbol or timeframe parameter.' });
      return;
    }
    const quote = mt5Store.quotes.get(rawSym) ?? null;
    const ticks = mt5Store.ticks.get(rawSym) ?? [];
    const candles = mt5Store.candles.get(`${rawSym}|${rawTf}`) ?? [];
    const depth = mt5Store.depth.get(rawSym) ?? [];
    res.json({
      symbol: rawSym,
      timeframe: rawTf,
      source: quote ? 'MT5 Bridge Live' : 'offline_preview',
      snapshotAt: quote?.updatedAt ?? mt5Store.lastHeartbeat,
      quote,
      ticks,
      candles,
      depth,
    });
  });

  app.get('/api/mt5/calendar', (_req: Request, res: Response) => {
    res.json({
      source: mt5Store.calendarEvents.length > 0 ? 'MQL5 Calendar Live' : 'offline_preview',
      snapshotAt: mt5Store.lastCalendarSnapshot,
      eventCount: mt5Store.calendarEvents.length,
      events: mt5Store.calendarEvents,
    });
  });

  app.post('/api/mt5/ingest/market', (req: Request, res: Response) => {
    if (!verifyMt5BridgeToken(req)) {
      res.status(401).json({ error: 'Invalid or missing MT5 bridge token.' });
      return;
    }
    const body = (req.body ?? {}) as {
      broker?: string;
      server?: string;
      quotes?: Array<Record<string, unknown>>;
      symbol?: string;
      ticks?: Array<Record<string, unknown>>;
      depth?: Array<Record<string, unknown>>;
      depthSupported?: boolean;
      ratesByTimeframe?: Record<string, Array<Record<string, unknown>>>;
    };

    const nowIso = new Date().toISOString();
    mt5Store.lastHeartbeat = nowIso;
    if (typeof body.broker === 'string') mt5Store.broker = body.broker.slice(0, 80);
    if (typeof body.server === 'string') mt5Store.accountServer = body.server.slice(0, 80);

    let quotesUpdated = 0;
    if (Array.isArray(body.quotes)) {
      for (const q of body.quotes.slice(0, 50)) {
        const sym = String(q.symbol ?? '').trim().toUpperCase();
        const bid = Number(q.bid);
        const ask = Number(q.ask);
        if (!MT5_SYMBOL_RE.test(sym) || !Number.isFinite(bid) || !Number.isFinite(ask)) continue;
        const digits = Math.min(Math.max(Number(q.digits ?? 2), 0), 6);
        const last = Number.isFinite(Number(q.last)) ? Number(q.last) : (bid + ask) / 2;
        const spreadPts = Number.isFinite(Number(q.spreadPts))
          ? Math.max(0, Math.round(Number(q.spreadPts)))
          : Math.max(0, Math.round((ask - bid) / Math.pow(10, -digits)));
        mt5Store.quotes.set(sym, {
          symbol: sym,
          description: String(q.description ?? sym).slice(0, 100),
          category: inferAssetCategory(sym),
          digits,
          bid,
          ask,
          spreadPts,
          last,
          tickVolume: Number.isFinite(Number(q.tickVolume)) ? Math.max(0, Math.round(Number(q.tickVolume))) : 0,
          dailyChangePct: Number.isFinite(Number(q.dailyChangePct)) ? Number(q.dailyChangePct) : 0,
          depthSupported: Boolean(q.depthSupported),
          updatedAt: typeof q.updatedAt === 'string' ? q.updatedAt.slice(0, 40) : nowIso,
          source: 'MT5 Bridge Live',
        });
        quotesUpdated++;
      }
    }

    const sym = String(body.symbol ?? '').trim().toUpperCase();
    if (MT5_SYMBOL_RE.test(sym)) {
      if (Array.isArray(body.ticks) && body.ticks.length > 0) {
        const validTicks: StoredTick[] = [];
        for (const t of body.ticks.slice(-250)) {
          const timeMs = Number(t.timeMs);
          const bid = Number(t.bid);
          const ask = Number(t.ask);
          if (!Number.isFinite(timeMs) || !Number.isFinite(bid) || !Number.isFinite(ask)) continue;
          validTicks.push({
            timeMs,
            timeIso: typeof t.timeIso === 'string' ? t.timeIso.slice(0, 40) : new Date(timeMs).toISOString(),
            bid,
            ask,
            last: Number.isFinite(Number(t.last)) ? Number(t.last) : (bid + ask) / 2,
            volume: Number.isFinite(Number(t.volume)) ? Math.max(0, Math.round(Number(t.volume))) : 0,
            flags: Number.isFinite(Number(t.flags)) ? Math.round(Number(t.flags)) : 0,
          });
        }
        const existing = mt5Store.ticks.get(sym) ?? [];
        const seen = new Set<string>();
        const merged: StoredTick[] = [];
        for (const t of [...existing, ...validTicks]) {
          const k = `${t.timeMs}|${t.bid}|${t.ask}|${t.volume}`;
          if (seen.has(k)) continue;
          seen.add(k);
          merged.push(t);
        }
        merged.sort((a, b) => a.timeMs - b.timeMs);
        mt5Store.ticks.set(sym, merged.slice(-500));
      }

      if (Array.isArray(body.depth)) {
        const validDepth: StoredDepth[] = [];
        for (const d of body.depth.slice(0, 40)) {
          const price = Number(d.price);
          const volume = Number(d.volume);
          if (!Number.isFinite(price) || !Number.isFinite(volume)) continue;
          validDepth.push({
            type: String(d.type).toUpperCase() === 'SELL' ? 'SELL' : 'BUY',
            price,
            volume,
          });
        }
        mt5Store.depth.set(sym, validDepth);
      }

      if (body.ratesByTimeframe && typeof body.ratesByTimeframe === 'object') {
        for (const [tf, rows] of Object.entries(body.ratesByTimeframe)) {
          const upTf = tf.toUpperCase();
          if (!MT5_ALLOWED_TF.has(upTf) || !Array.isArray(rows)) continue;
          const validBars: StoredCandle[] = [];
          for (const r of rows.slice(-500)) {
            const open = Number(r.open);
            const high = Number(r.high);
            const low = Number(r.low);
            const close = Number(r.close);
            const timestampMs = Number(r.timestampMs);
            if (![open, high, low, close, timestampMs].every(Number.isFinite)) continue;
            validBars.push({
              time: String(r.time ?? new Date(timestampMs).toISOString().slice(0, 10)).slice(0, 24),
              timestampMs,
              open,
              high,
              low,
              close,
              volume: Number.isFinite(Number(r.volume)) ? Math.max(0, Math.round(Number(r.volume))) : 0,
            });
          }
          if (validBars.length > 0) {
            mt5Store.candles.set(`${sym}|${upTf}`, validBars);
          }
        }
      }
    }

    res.json({ ok: true, quotesUpdated, receivedAt: nowIso });
  });

  app.post('/api/mt5/ingest/calendar', (req: Request, res: Response) => {
    if (!verifyMt5BridgeToken(req)) {
      res.status(401).json({ error: 'Invalid or missing MT5 bridge token.' });
      return;
    }
    const body = (req.body ?? {}) as {
      scaled?: boolean;
      events?: Array<Record<string, unknown>>;
    };
    const scaled = Boolean(body.scaled);
    const snapshotAt = new Date().toISOString();
    const rawEvents = Array.isArray(body.events) ? body.events.slice(0, 300) : [];

    const normalized = rawEvents
      .map((ev) => {
        const eventId = String(ev.eventId ?? '').trim().slice(0, 40);
        const name = String(ev.name ?? '').trim().slice(0, 160);
        if (!eventId || !name) return null;
        const rawHist = Array.isArray(ev.history) ? ev.history.slice(-30) : [];
        const history = rawHist.map((h) => {
          const item = (h ?? {}) as Record<string, unknown>;
          return {
            valueId: String(item.valueId ?? '').slice(0, 40),
            time: String(item.time ?? '').slice(0, 32),
            actual: unscaleServerMql5(item.actual, scaled),
            forecast: unscaleServerMql5(item.forecast, scaled),
            previous: unscaleServerMql5(item.previous, scaled),
            revisedPrevious: unscaleServerMql5(item.revisedPrevious, scaled),
          };
        });
        return {
          eventId,
          name,
          countryCode: String(ev.countryCode ?? '').trim().slice(0, 8).toUpperCase(),
          currency: String(ev.currency ?? '').trim().slice(0, 8).toUpperCase(),
          importance: normImportance(ev.importance),
          sector: String(ev.sector ?? 'Macro').trim().slice(0, 40),
          eventCode: String(ev.eventCode ?? '').trim().slice(0, 80),
          valueId: String(ev.valueId ?? '').trim().slice(0, 40),
          releaseTime: String(ev.releaseTime ?? snapshotAt).trim().slice(0, 40),
          actual: unscaleServerMql5(ev.actual, scaled),
          forecast: unscaleServerMql5(ev.forecast, scaled),
          previous: unscaleServerMql5(ev.previous, scaled),
          revisedPrevious: unscaleServerMql5(ev.revisedPrevious, scaled),
          unit: String(ev.unit ?? '').slice(0, 12),
          multiplier: String(ev.multiplier ?? '').slice(0, 12),
          history,
          snapshotAt,
          source: 'MQL5 Calendar Live',
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    mt5Store.calendarEvents = normalized;
    mt5Store.lastCalendarSnapshot = snapshotAt;
    mt5Store.lastHeartbeat = snapshotAt;

    res.json({ ok: true, eventCount: normalized.length, snapshotAt });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });

    // When HMR/WebSocket is disabled in proxied preview environments, prevent
    // Vite's client runtime from opening a failing WebSocket that triggers
    // unhandled "WebSocket closed without opened" rejections.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code.replace(
          'async connect(handlers) {',
          'async connect(handlers) { return;'
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
