import { AdpSeriesConfig, AdpSeriesDataset, AdpForecastModelConfig } from '../types/framework';

/**
 * Exact 13-series FRED API configuration matching:
 * adp_employment_report_quantitative_framework_b837c74f.md
 */
export const ADP_SERIES_CONFIG: AdpSeriesConfig[] = [
  // Target
  {
    id: 'NPPTTL',
    label: 'ADP Total Nonfarm Private Payroll',
    shortLabel: 'ADP Payroll',
    category: 'Target',
    role: 'target',
    frequency: 'Monthly',
    agg: 'last',
    transform: 'diff',
    unit: 'K',
    description: 'Target prediksi (y_t) — selisih bulanan sektor swasta AS.',
  },
  // Claims (Coincident / Nowcast)
  {
    id: 'ICSA',
    label: 'Initial Jobless Claims',
    shortLabel: 'Initial Claims',
    category: 'Klaim (Coincident)',
    role: 'nowcast',
    frequency: 'Weekly',
    agg: 'mean',
    transform: 'diff',
    unit: 'K',
    description: 'Nowcasting rata-rata 4 minggu klaim pengangguran awal.',
  },
  {
    id: 'CCSA',
    label: 'Continued Jobless Claims',
    shortLabel: 'Cont. Claims',
    category: 'Klaim (Coincident)',
    role: 'nowcast',
    frequency: 'Weekly',
    agg: 'mean',
    transform: 'diff',
    unit: 'K',
    description: 'Nowcasting momentum PHK / klaim lanjutan.',
  },
  // Financial (Leading)
  {
    id: 'T10Y2Y',
    label: 'Yield Curve Spread (10Y-2Y)',
    shortLabel: '10Y-2Y Spread',
    category: 'Keuangan (Leading)',
    role: 'leading',
    frequency: 'Daily',
    agg: 'mean',
    transform: 'level',
    unit: '%',
    description: 'Forecasting 3–6 bulan kemiringan kurva imbal hasil.',
  },
  {
    id: 'T10Y3M',
    label: 'Yield Curve Spread (10Y-3M)',
    shortLabel: '10Y-3M Spread',
    category: 'Keuangan (Leading)',
    role: 'leading',
    frequency: 'Daily',
    agg: 'mean',
    transform: 'level',
    unit: '%',
    description: 'Forecasting risiko resesi dan siklus kredit.',
  },
  {
    id: 'NFCI',
    label: 'National Financial Conditions Index',
    shortLabel: 'NFCI',
    category: 'Keuangan (Leading)',
    role: 'leading',
    frequency: 'Weekly',
    agg: 'mean',
    transform: 'level',
    unit: 'idx',
    description: 'Forecasting likuiditas pasar keuangan (Chicago Fed).',
  },
  {
    id: 'BAMLH0A0HYM2',
    label: 'High-Yield Corporate Credit Spread',
    shortLabel: 'HY OAS Spread',
    category: 'Keuangan (Leading)',
    role: 'leading',
    frequency: 'Daily',
    agg: 'mean',
    transform: 'diff',
    unit: '%',
    description: 'Forecasting tekanan kredit korporat AS.',
  },
  // Labor (Leading)
  {
    id: 'JTSJOL',
    label: 'JOLTS Job Openings',
    shortLabel: 'JOLTS Openings',
    category: 'Tenaga Kerja (Leading)',
    role: 'leading',
    frequency: 'Monthly',
    agg: 'last',
    transform: 'pct_change',
    unit: 'K',
    description: 'Forecasting permintaan pekerja sektor swasta.',
  },
  {
    id: 'JTSQUR',
    label: 'JOLTS Quits Rate',
    shortLabel: 'JOLTS Quits',
    category: 'Tenaga Kerja (Leading)',
    role: 'leading',
    frequency: 'Monthly',
    agg: 'last',
    transform: 'diff',
    unit: '%',
    description: 'Forecasting keyakinan pekerja untuk berpindah kerja.',
  },
  {
    id: 'TEMPHELPS',
    label: 'Temporary Help Services',
    shortLabel: 'Temp Help',
    category: 'Tenaga Kerja (Leading)',
    role: 'leading',
    frequency: 'Monthly',
    agg: 'last',
    transform: 'diff',
    unit: 'K',
    description: 'Indikator awal perubahan rekrutmen dan PHK.',
  },
  // Construction (Leading)
  {
    id: 'PERMIT',
    label: 'Building Permits',
    shortLabel: 'Building Permits',
    category: 'Konstruksi (Leading)',
    role: 'leading',
    frequency: 'Monthly',
    agg: 'last',
    transform: 'pct_change',
    unit: 'K',
    description: 'Leading indicator permintaan tenaga kerja konstruksi.',
  },
  // ISM Proxy (Leading)
  {
    id: 'DGORDER',
    label: 'Durable Goods New Orders (ISM Proxy)',
    shortLabel: 'Durable Goods',
    category: 'Proksi ISM (Leading)',
    role: 'leading',
    frequency: 'Monthly',
    agg: 'last',
    transform: 'pct_change',
    unit: '$M',
    description: 'Pengganti otomatis ISM New Orders di FRED API.',
  },
  // Sentiment (Leading)
  {
    id: 'UMCSENT',
    label: 'Univ. of Michigan Consumer Sentiment',
    shortLabel: 'Consumer Sent.',
    category: 'Sentimen (Leading)',
    role: 'leading',
    frequency: 'Monthly',
    agg: 'last',
    transform: 'diff',
    unit: 'idx',
    description: 'Forecasting keyakinan konsumen dan permintaan domestik.',
  },
];

export const DEFAULT_ADP_FORECAST_CONFIG: AdpForecastModelConfig = {
  rollingZWindow: 36,
  minTrainMonths: 36,
  ridgeAlphaGrid: [0.1, 0.5, 1, 2.5, 5, 10, 25, 50],
  dfmPhi: 0.68,
  ensembleRidgeWeight: 0.5, // 50% Ridge, 50% DFM-Kalman
  bvarLag: 2,
  bvarTightness: 0.25, // Minnesota prior tightness lambda_1
  forecastHorizons: [1, 2, 3, 6],
  signalZThreshold: 1.5,
  simulateRaggedEdge: true, // Drop latest target NPPTTL to demonstrate real H-1 nowcasting
  useForecastInQuant: true,
};

/**
 * Generates deterministic, economically coherent 60-month baseline data (2022-01 to 2026-12)
 * for all 13 FRED series so the pipeline executes immediately before a live FRED key is entered.
 */
export function buildInitialAdpDatasets(): Record<string, AdpSeriesDataset> {
  const months = 60;
  const startYear = 2022;
  const startMonth = 1;

  const dates: string[] = [];
  let y = startYear;
  let m = startMonth;
  for (let i = 0; i < months; i++) {
    dates.push(`${y}-${String(m).padStart(2, '0')}-01`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }

  // Deterministic pseudo-noise helper
  const wave = (i: number, a: number, b: number, c: number) =>
    Math.sin(i * a + 0.4) * b + Math.cos(i * (a * 1.9) - 0.7) * c;

  // Latent real-economy labor factor over 60 months (post-2022 normalization -> 2026 stabilization)
  const latentFactor = dates.map((_, i) => {
    const t = i / (months - 1);
    const cycle = Math.sin(t * Math.PI * 3.1) * 0.65;
    const trend = 1.4 - t * 1.65; // strong 2022 cooling into stable 2025-2026
    const recentBump = i >= 54 ? (i - 53) * 0.14 : 0; // modest late-2026 resilience
    return trend + cycle + recentBump + wave(i, 0.85, 0.25, 0.15);
  });

  // Construct cumulative private payroll level NPPTTL (in K) so monthly diffs resemble ADP reports (~80K-300K)
  let adpLevel = 128000;
  const adpSeries: Array<{ date: string; value: number }> = [];
  const icsaSeries: Array<{ date: string; value: number }> = [];
  const ccsaSeries: Array<{ date: string; value: number }> = [];
  const t10y2ySeries: Array<{ date: string; value: number }> = [];
  const t10y3mSeries: Array<{ date: string; value: number }> = [];
  const nfciSeries: Array<{ date: string; value: number }> = [];
  const hySpreadSeries: Array<{ date: string; value: number }> = [];
  const joltsSeries: Array<{ date: string; value: number }> = [];
  const quitsSeries: Array<{ date: string; value: number }> = [];
  const tempHelpsSeries: Array<{ date: string; value: number }> = [];
  const permitSeries: Array<{ date: string; value: number }> = [];
  const dgOrderSeries: Array<{ date: string; value: number }> = [];
  const umcsentSeries: Array<{ date: string; value: number }> = [];

  for (let i = 0; i < months; i++) {
    const date = dates[i];
    const f = latentFactor[i];
    const fLead = latentFactor[Math.min(months - 1, i + 2)];
    const t = i / (months - 1);

    // Monthly ADP delta calibrated near 158K at the latest bar to harmonize with dashboard seed
    let mom = 148 + f * 48 + wave(i, 1.3, 18, 9);
    if (i === months - 1) mom = 158;
    else if (i === months - 2) mom = 145;
    else if (i === months - 3) mom = 137;
    adpLevel += Math.max(45, Math.min(340, mom));
    adpSeries.push({ date, value: Number(adpLevel.toFixed(1)) });

    // Coincident claims move inversely with latent labor factor
    const icsa = 228 - f * 18 + wave(i, 0.9, 6, 4);
    const ccsa = 1790 - f * 95 + wave(i, 0.7, 22, 12);
    icsaSeries.push({ date, value: Number(Math.max(185, icsa).toFixed(1)) });
    ccsaSeries.push({ date, value: Number(Math.max(1350, ccsa).toFixed(1)) });

    // Yield curve spreads: inverted in 2023-2024, steepening positive in 2025-2026
    const t10y2y = -0.65 + t * 1.15 + Math.sin(t * Math.PI * 2.1 - 0.9) * 0.42 + wave(i, 0.5, 0.06, 0.03);
    const t10y3m = -0.95 + t * 1.35 + Math.sin(t * Math.PI * 2.0 - 1.1) * 0.55 + wave(i, 0.45, 0.08, 0.04);
    t10y2ySeries.push({ date, value: Number(t10y2y.toFixed(2)) });
    t10y3mSeries.push({ date, value: Number(t10y3m.toFixed(2)) });

    // Financial conditions & HY spreads
    const nfci = -0.35 - fLead * 0.16 + wave(i, 0.65, 0.07, 0.04);
    const hy = 3.85 - fLead * 0.55 + wave(i, 0.75, 0.22, 0.12);
    nfciSeries.push({ date, value: Number(nfci.toFixed(3)) });
    hySpreadSeries.push({ date, value: Number(Math.max(2.6, hy).toFixed(2)) });

    // JOLTS openings (K) and quits rate (%)
    const jolts = 10400 - t * 2550 + fLead * 420 + wave(i, 0.55, 110, 60);
    const quits = 2.75 - t * 0.62 + fLead * 0.12 + wave(i, 0.6, 0.05, 0.03);
    joltsSeries.push({ date, value: Number(jolts.toFixed(0)) });
    quitsSeries.push({ date, value: Number(Math.max(1.8, quits).toFixed(2)) });

    // Temporary Help Services (K)
    const tempHelps = 2980 - t * 340 + fLead * 75 + wave(i, 0.6, 18, 9);
    tempHelpsSeries.push({ date, value: Number(tempHelps.toFixed(1)) });

    // Building permits (K SAAR)
    const permit = 1480 + fLead * 95 + wave(i, 0.52, 34, 18);
    permitSeries.push({ date, value: Number(permit.toFixed(0)) });

    // Durable goods new orders ($M)
    const dgOrder = 268000 + t * 24000 + fLead * 4200 + wave(i, 0.95, 2900, 1400);
    dgOrderSeries.push({ date, value: Number(dgOrder.toFixed(0)) });

    // Michigan consumer sentiment
    const umcsent = 66 + t * 9 + fLead * 3.8 + wave(i, 0.7, 2.1, 1.0);
    umcsentSeries.push({ date, value: Number(umcsent.toFixed(1)) });
  }

  const rawMap: Record<string, Array<{ date: string; value: number }>> = {
    NPPTTL: adpSeries,
    ICSA: icsaSeries,
    CCSA: ccsaSeries,
    T10Y2Y: t10y2ySeries,
    T10Y3M: t10y3mSeries,
    NFCI: nfciSeries,
    BAMLH0A0HYM2: hySpreadSeries,
    JTSJOL: joltsSeries,
    JTSQUR: quitsSeries,
    TEMPHELPS: tempHelpsSeries,
    PERMIT: permitSeries,
    DGORDER: dgOrderSeries,
    UMCSENT: umcsentSeries,
  };

  const datasets: Record<string, AdpSeriesDataset> = {};
  for (const cfg of ADP_SERIES_CONFIG) {
    const obs = rawMap[cfg.id] ?? [];
    datasets[cfg.id] = {
      seriesId: cfg.id,
      observations: obs,
      sourceTag: 'Calibrated Baseline',
      lastSyncedAt: obs[obs.length - 1]?.date ?? '2026-12-01',
    };
  }
  return datasets;
}

export const ADP_ANATOMY_SEGMENTS = {
  industries: [
    { name: 'Goods-Producing', detail: 'Manufaktur, konstruksi, sumber daya alam/pertambangan', sharePct: 19 },
    { name: 'Service-Providing', detail: 'Perdagangan, transportasi, informasi, keuangan, kesehatan, perhotelan', sharePct: 81 },
  ],
  sizes: [
    { name: 'Small (1–49)', detail: '1–19 dan 20–49 karyawan', sharePct: 33 },
    { name: 'Medium (50–499)', detail: '50–249 dan 250–499 karyawan', sharePct: 41 },
    { name: 'Large (500+)', detail: '500+ karyawan', sharePct: 26 },
  ],
  regions: ['Northeast', 'Midwest', 'South', 'West'],
  payInsights: [
    { label: 'Job-Stayers', desc: 'Pekerja bertahan ≥ 12 bulan di perusahaan sama', yoyPct: 4.5 },
    { label: 'Job-Changers', desc: 'Pekerja berpindah perusahaan dalam 12 bulan terakhir', yoyPct: 6.8 },
  ],
};
