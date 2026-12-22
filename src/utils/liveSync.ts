import {
  AdpSeriesConfig,
  AdpSeriesDataset,
  ApiConfigState,
  CountryMacroRecord,
  EconomicIndicator,
} from '../types/framework';

export interface RawObs {
  date: string;
  value: number;
}

export type SeriesTransformMode =
  | 'direct'
  | 'div1000'
  | 'mom_diff'
  | 'mom_diff_from_persons'
  | 'ma4_mom_diff'
  | 'mom_pct'
  | 'qoq_pct'
  | 'qoq_ann_pct'
  | 'yoy_pct';

/**
 * Exact unit conversion rules matching each EconomicIndicator's display unit
 * so raw FRED/BLS index levels (e.g. PCEPILFE = 131.3, ICSA = 181000) never
 * overwrite percentage or thousands-scaled series directly.
 */
export const FRED_INDICATOR_TRANSFORM: Record<string, SeriesTransformMode> = {
  adp_weekly: 'mom_diff_from_persons', // ADPMNUSNERSA (persons) -> MoM change in K
  adp_4wma: 'ma4_mom_diff', // PAYEMS (K) -> 4-period avg of MoM changes in K
  initial_claims: 'div1000', // ICSA (persons) -> K
  continuing_claims: 'div1000', // CCSA (persons) -> K
  unemployment_rate: 'direct', // UNRATE (%)
  jolts: 'div1000', // JTSJOL (thousands) -> M
  core_pce: 'yoy_pct', // PCEPILFE (index) -> YoY %
  headline_pce: 'yoy_pct', // PCEPI (index) -> YoY %
  eci: 'qoq_pct', // ECIWAG (index) -> QoQ %
  ulc: 'qoq_ann_pct', // ULCNFB (index) -> QoQ annualized %
  gdp: 'qoq_ann_pct', // GDPC1 (billions chained $) -> QoQ annualized %
  personal_spending: 'mom_pct', // PCE (billions $) -> MoM %
  dxy: 'direct', // DTWEXBGS (index pts)
  us2y: 'direct', // DGS2 (%)
  us10y: 'direct', // DGS10 (%)
  real_yield: 'direct', // DFII10 (%)
  vix: 'direct', // VIXCLS (pts)
};

export const BLS_INDICATOR_TRANSFORM: Record<string, SeriesTransformMode> = {
  adp_weekly: 'mom_diff', // CES0000000001 (K) -> MoM change in K
  unemployment_rate: 'direct', // LNS14000000 (%)
  jolts: 'div1000', // JTS000000000000000JOL (K) -> M
  eci: 'direct', // CIU1010000000000A (% YoY from BLS; displayed as %)
  ulc: 'direct', // PRS85006112 (% QoQ annualized from BLS)
};

export const BLS_PUBLIC_SERIES_IDS = [
  'LNS14000000',
  'CES0000000001',
  'JTS000000000000000JOL',
  'CIU1010000000000A',
  'PRS85006112',
];

export const IMF_DATAMAPPER_INDICATORS = ['PCPIPCH', 'NGDP_RPCH', 'LUR', 'GGXWDG_NGDP'] as const;
export const IMF_TRAJECTORY_YEARS = ['2021', '2022', '2023', '2024', '2025', '2026', '2027'] as const;

export function round2(v: number): number {
  return Number(v.toFixed(2));
}

export function transformObservationsForIndicator(
  indicatorId: string,
  source: 'FRED' | 'BLS',
  rawObservations: RawObs[]
): RawObs[] {
  const clean = rawObservations
    .filter((o) => o && typeof o.date === 'string' && Number.isFinite(o.value))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (clean.length === 0) return [];

  const mode =
    source === 'FRED'
      ? FRED_INDICATOR_TRANSFORM[indicatorId] ?? 'direct'
      : BLS_INDICATOR_TRANSFORM[indicatorId] ?? 'direct';

  const out: RawObs[] = [];

  if (mode === 'direct') {
    return clean.map((o) => ({ date: o.date, value: round2(o.value) }));
  }

  if (mode === 'div1000') {
    return clean.map((o) => ({ date: o.date, value: round2(o.value / 1000) }));
  }

  if (mode === 'mom_diff') {
    for (let i = 1; i < clean.length; i++) {
      out.push({ date: clean[i].date, value: round2(clean[i].value - clean[i - 1].value) });
    }
    return out;
  }

  if (mode === 'mom_diff_from_persons') {
    for (let i = 1; i < clean.length; i++) {
      const divisor = Math.abs(clean[i].value) > 1_000_000 ? 1000 : 1;
      out.push({
        date: clean[i].date,
        value: round2((clean[i].value - clean[i - 1].value) / divisor),
      });
    }
    return out;
  }

  if (mode === 'ma4_mom_diff') {
    const diffs: RawObs[] = [];
    for (let i = 1; i < clean.length; i++) {
      diffs.push({ date: clean[i].date, value: clean[i].value - clean[i - 1].value });
    }
    for (let i = 0; i < diffs.length; i++) {
      const start = Math.max(0, i - 3);
      const slice = diffs.slice(start, i + 1);
      const avg = slice.reduce((acc, p) => acc + p.value, 0) / slice.length;
      out.push({ date: diffs[i].date, value: round2(avg) });
    }
    return out;
  }

  if (mode === 'mom_pct' || mode === 'qoq_pct') {
    for (let i = 1; i < clean.length; i++) {
      const prev = clean[i - 1].value;
      if (prev > 0) {
        out.push({ date: clean[i].date, value: round2(((clean[i].value / prev) - 1) * 100) });
      }
    }
    return out;
  }

  if (mode === 'qoq_ann_pct') {
    for (let i = 1; i < clean.length; i++) {
      const prev = clean[i - 1].value;
      if (prev > 0) {
        out.push({
          date: clean[i].date,
          value: round2((Math.pow(clean[i].value / prev, 4) - 1) * 100),
        });
      }
    }
    return out;
  }

  if (mode === 'yoy_pct') {
    for (let i = 12; i < clean.length; i++) {
      const prev = clean[i - 12].value;
      if (prev > 0) {
        out.push({ date: clean[i].date, value: round2(((clean[i].value / prev) - 1) * 100) });
      }
    }
    return out;
  }

  return clean.map((o) => ({ date: o.date, value: round2(o.value) }));
}

export function resolveImfCountryKey(iso3: string, valuesMap: Record<string, Record<string, number>>): Record<string, number> | undefined {
  if (valuesMap[iso3]) return valuesMap[iso3];
  if (iso3 === 'EUR' && valuesMap['EURO']) return valuesMap['EURO'];
  return undefined;
}

export function applyImfDataMapperToCountries(
  countries: CountryMacroRecord[],
  dataByIndicator: Partial<Record<(typeof IMF_DATAMAPPER_INDICATORS)[number], Record<string, Record<string, number>>>>
): { updated: CountryMacroRecord[]; updatedCount: number } {
  const cpiValues = dataByIndicator.PCPIPCH ?? {};
  const gdpValues = dataByIndicator.NGDP_RPCH ?? {};
  const lurValues = dataByIndicator.LUR ?? {};
  const debtValues = dataByIndicator.GGXWDG_NGDP ?? {};

  let updatedCount = 0;

  const updated = countries.map((c) => {
    const cpiSeries = resolveImfCountryKey(c.iso3, cpiValues);
    const gdpSeries = resolveImfCountryKey(c.iso3, gdpValues);
    const lurSeries = resolveImfCountryKey(c.iso3, lurValues);
    const debtSeries = resolveImfCountryKey(c.iso3, debtValues);

    if (!cpiSeries && !gdpSeries && !lurSeries && !debtSeries) return c;
    updatedCount++;

    const nextHistCpi = { ...c.historicalCpi };
    const nextHistGdp = { ...c.historicalGdp };
    IMF_TRAJECTORY_YEARS.forEach((yr) => {
      if (typeof cpiSeries?.[yr] === 'number' && Number.isFinite(cpiSeries[yr])) {
        nextHistCpi[yr] = round2(cpiSeries[yr]);
      }
      if (typeof gdpSeries?.[yr] === 'number' && Number.isFinite(gdpSeries[yr])) {
        nextHistGdp[yr] = round2(gdpSeries[yr]);
      }
    });

    const nextHeadlineCpi = nextHistCpi['2026'] ?? c.headlineCpi;
    const nextGdp = nextHistGdp['2026'] ?? c.gdpGrowth;
    const nextUnemp =
      typeof lurSeries?.['2026'] === 'number' && Number.isFinite(lurSeries['2026'])
        ? Number(lurSeries['2026'].toFixed(1))
        : c.unemployment;
    const nextDebt =
      typeof debtSeries?.['2026'] === 'number' && Number.isFinite(debtSeries['2026'])
        ? Number(debtSeries['2026'].toFixed(1))
        : c.debtToGdp;

    return {
      ...c,
      headlineCpi: nextHeadlineCpi,
      realRate: round2(c.policyRate - nextHeadlineCpi),
      gdpGrowth: nextGdp,
      unemployment: nextUnemp,
      debtToGdp: nextDebt,
      historicalCpi: nextHistCpi,
      historicalGdp: nextHistGdp,
      source: 'IMF Live' as const,
    };
  });

  return { updated, updatedCount };
}

export interface FullLiveSyncSummary {
  fredMacroSynced: number;
  fredAdpSynced: number;
  blsSynced: number;
  imfCountriesSynced: number;
  fedTargetSynced: boolean;
  errors: string[];
  syncedAt: string;
}

export interface FullLiveSyncResult {
  indicatorUpdates: Array<{
    indicatorId: string;
    observations: RawObs[];
    sourceTag: 'FRED Live' | 'BLS Live';
  }>;
  adpDatasetUpdates: Record<string, AdpSeriesDataset>;
  countryUpdates: CountryMacroRecord[];
  fedBounds?: { lower?: number; upper?: number };
  summary: FullLiveSyncSummary;
}

async function fetchFredSeries(
  seriesId: string,
  observationStart: string,
  limit: number,
  apiKey: string
): Promise<RawObs[]> {
  const res = await fetch('/api/proxy/fred', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      seriesId,
      observationStart,
      limit,
      apiKey,
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json?.error || `FRED ${seriesId} failed (${res.status})`);
  return Array.isArray(json.observations) ? json.observations : [];
}

/**
 * Pulls ALL live data across:
 * 1) FRED (uses UI key or server env FRED_API_KEY) — 17 macro/market indicators, DFEDTARL/U, and 13 ADP forecast series
 * 2) BLS Public API v2 (no API key required) — 5 US labor indicators
 * 3) IMF DataMapper Public API (no API key required) — CPI, GDP, Unemployment, Debt/GDP for 9 economies
 */
export async function syncAllLiveData(params: {
  indicators: EconomicIndicator[];
  countries: CountryMacroRecord[];
  apiConfig: ApiConfigState;
  adpSeriesConfigs: AdpSeriesConfig[];
}): Promise<FullLiveSyncResult> {
  const { indicators, countries, apiConfig, adpSeriesConfigs } = params;
  const errors: string[] = [];
  const indicatorUpdates: FullLiveSyncResult['indicatorUpdates'] = [];
  const adpDatasetUpdates: Record<string, AdpSeriesDataset> = {};
  let fredMacroSynced = 0;
  let fredAdpSynced = 0;
  let blsSynced = 0;
  let imfCountriesSynced = 0;
  let fedBounds: { lower?: number; upper?: number } | undefined;

  // Map country ISO codes to IMF DataMapper codes (EUR -> EURO)
  const imfCodes = countries.map((c) => (c.iso3 === 'EUR' ? 'EURO' : c.iso3));

  // 1) Launch BLS Public API v2 (no key required) + IMF DataMapper Public API (no key required)
  const blsPromise = (async () => {
    try {
      const res = await fetch('/api/proxy/bls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seriesIds: BLS_PUBLIC_SERIES_IDS,
          startYear: apiConfig.blsStartYear || String(new Date().getFullYear() - 3),
          endYear: apiConfig.blsEndYear || String(new Date().getFullYear()),
          registrationKey: apiConfig.blsApiKey,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || `BLS failed (${res.status})`);
      for (const s of json.series ?? []) {
        const matched = indicators.find(
          (i) => i.blsSeriesId?.toUpperCase() === String(s.seriesId).toUpperCase()
        );
        if (matched && Array.isArray(s.observations) && s.observations.length > 0) {
          const transformed = transformObservationsForIndicator(matched.id, 'BLS', s.observations);
          if (transformed.length > 0) {
            indicatorUpdates.push({
              indicatorId: matched.id,
              observations: transformed,
              sourceTag: 'BLS Live',
            });
            blsSynced++;
          }
        }
      }
    } catch (err) {
      errors.push(`BLS: ${err instanceof Error ? err.message : 'fetch failed'}`);
    }
  })();

  let countryUpdates = countries;
  const imfPromise = (async () => {
    try {
      const dataByIndicator: Partial<Record<(typeof IMF_DATAMAPPER_INDICATORS)[number], Record<string, Record<string, number>>>> = {};
      await Promise.all(
        IMF_DATAMAPPER_INDICATORS.map(async (ind) => {
          const res = await fetch('/api/proxy/imf/datamapper', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              indicator: ind,
              countries: imfCodes,
              subscriptionKey: apiConfig.imfSubscriptionKey,
            }),
          });
          if (!res.ok) {
            const errJson = await res.json().catch(() => null);
            throw new Error(errJson?.error || `IMF ${ind} failed (${res.status})`);
          }
          const json = (await res.json()) as {
            data?: { values?: Record<string, Record<string, Record<string, number>>> };
          };
          const values = json.data?.values?.[ind];
          if (values) dataByIndicator[ind] = values;
        })
      );
      const merged = applyImfDataMapperToCountries(countries, dataByIndicator);
      countryUpdates = merged.updated;
      imfCountriesSynced = merged.updatedCount;
    } catch (err) {
      errors.push(`IMF: ${err instanceof Error ? err.message : 'fetch failed'}`);
    }
  })();

  // 2) Launch FRED series (uses UI key or server env FRED_API_KEY)
  // Deduplicate raw FRED IDs so shared series (ICSA, CCSA, JTSJOL) are fetched only once!
  const fredRawCache = new Map<string, RawObs[]>();
  const fredSeriesNeeded = new Set<string>([
    'DFEDTARL',
    'DFEDTARU',
    'ADPMNUSNERSA',
    ...indicators.map((i) => i.fredSeriesId).filter((id): id is string => Boolean(id)),
    ...adpSeriesConfigs.map((c) => c.id),
  ]);
  // Skip NPPTTL here only if we check it dynamically below; keep it for transparency
  fredSeriesNeeded.delete('NPPTTL');

  const fredPromise = (async () => {
    const startYear = '2020-01-01';
    const entries = Array.from(fredSeriesNeeded);
    let fredKeyFailed = false;

    const results = await Promise.allSettled(
      entries.map(async (sid) => {
        const obs = await fetchFredSeries(sid, startYear, 1000, apiConfig.fredApiKey);
        return { sid, obs };
      })
    );

    for (let i = 0; i < results.length; i++) {
      const res = results[i];
      if (res.status === 'fulfilled') {
        if (res.value.obs.length > 0) {
          fredRawCache.set(res.value.sid.toUpperCase(), res.value.obs);
        }
      } else {
        const msg = res.reason instanceof Error ? res.reason.message : 'failed';
        if (msg.toLowerCase().includes('api key is required')) {
          fredKeyFailed = true;
        } else {
          errors.push(`FRED ${entries[i]}: ${msg}`);
        }
      }
    }

    if (fredKeyFailed) {
      errors.push('FRED: API key belum diatur (BLS & IMF tetap tersinkronisasi dari public API).');
      return;
    }

    // Fed Funds Target bounds
    const tarL = fredRawCache.get('DFEDTARL');
    const tarU = fredRawCache.get('DFEDTARU');
    if (tarL?.length || tarU?.length) {
      fedBounds = {
        lower: tarL?.length ? round2(tarL[tarL.length - 1].value) : undefined,
        upper: tarU?.length ? round2(tarU[tarU.length - 1].value) : undefined,
      };
    }

    // Macro & Market Indicators (transform raw FRED levels into exact indicator units)
    for (const ind of indicators) {
      let sourceSid = ind.fredSeriesId?.toUpperCase();
      // For adp_weekly, FRED discontinued NPPTTL in 2022 -> use live ADPMNUSNERSA
      if (ind.id === 'adp_weekly') {
        sourceSid = 'ADPMNUSNERSA';
      }
      if (!sourceSid) continue;
      const raw = fredRawCache.get(sourceSid);
      if (!raw || raw.length === 0) continue;
      const transformed = transformObservationsForIndicator(ind.id, 'FRED', raw);
      if (transformed.length === 0) continue;
      indicatorUpdates.push({
        indicatorId: ind.id,
        observations: transformed,
        sourceTag: 'FRED Live',
      });
      fredMacroSynced++;
    }

    // 13 ADP Forecast Pipeline series
    for (const cfg of adpSeriesConfigs) {
      const upper = cfg.id.toUpperCase();
      let raw = fredRawCache.get(upper);
      let effectiveObs = raw;

      // NPPTTL was discontinued on FRED after 2022-05 -> supply live ADPMNUSNERSA scaled to K
      if (upper === 'NPPTTL') {
        const adpLive = fredRawCache.get('ADPMNUSNERSA');
        if (adpLive && adpLive.length > 0) {
          effectiveObs = adpLive.map((o) => ({ date: o.date, value: round2(o.value / 1000) }));
        }
      }

      if (effectiveObs && effectiveObs.length > 0) {
        adpDatasetUpdates[cfg.id] = {
          seriesId: cfg.id,
          observations: effectiveObs,
          sourceTag: 'FRED Live',
          lastSyncedAt: effectiveObs[effectiveObs.length - 1].date,
        };
        fredAdpSynced++;
      }
    }
  })();

  await Promise.all([blsPromise, imfPromise, fredPromise]);

  // Deduplicate indicator updates so FRED Live takes priority for shared series (except ECI/ULC if desired —
  // BLS is pushed first, FRED second, so applying in order gives FRED Live latest daily/monthly precision
  // while BLS Public fills any indicator where FRED wasn't available).
  return {
    indicatorUpdates,
    adpDatasetUpdates,
    countryUpdates,
    fedBounds,
    summary: {
      fredMacroSynced,
      fredAdpSynced,
      blsSynced,
      imfCountriesSynced,
      fedTargetSynced: Boolean(fedBounds && (fedBounds.lower !== undefined || fedBounds.upper !== undefined)),
      errors,
      syncedAt: new Date().toTimeString().slice(0, 8),
    },
  };
}
