import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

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

  if (!isProd) {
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
