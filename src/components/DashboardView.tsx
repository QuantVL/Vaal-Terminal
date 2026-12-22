import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Calendar,
  CandlestickChart,
  Play,
  RefreshCw,
} from 'lucide-react';
import {
  AdpEventSetup,
  EconomicIndicator,
  Language,
  MacroContextState,
  MacroDecision,
  MarketProbabilities,
  MonteCarloResult,
  NavSection,
  ScenarioCard,
  ValidationMetrics,
} from '../types/framework';
import { TechnicalConfluence } from '../utils/technicals';
import { Line, LineChart, ResponsiveContainer } from 'recharts';

interface DashboardViewProps {
  lang: Language;
  macroContext: MacroContextState;
  adpEvent: AdpEventSetup;
  indicators: EconomicIndicator[];
  lci: number;
  surprise: number;
  zScore: number;
  probabilities: MarketProbabilities;
  monteCarlo: MonteCarloResult;
  scenarios: ScenarioCard[];
  validation: ValidationMetrics;
  decision: MacroDecision;
  confluence: TechnicalConfluence;
  isAnalyzing: boolean;
  analysisProgress: number;
  analysisStepLabel: string;
  lastRunTime: string | null;
  onStartAnalysis: () => void;
  onNavigate: (section: NavSection, subTab?: string) => void;
  onExportCsv: () => void;
}

export function DashboardView({
  lang,
  macroContext,
  adpEvent,
  indicators,
  lci,
  surprise,
  zScore,
  probabilities,
  monteCarlo,
  scenarios,
  validation,
  decision,
  confluence,
  isAnalyzing,
  analysisProgress,
  analysisStepLabel,
  lastRunTime,
  onStartAnalysis,
  onNavigate,
  onExportCsv,
}: DashboardViewProps) {
  const isId = lang === 'id';

  const biasColor =
    decision.bias === 'Bullish'
      ? 'text-[#0F766E] bg-[#F0FDFA] border-[#99F6E4]'
      : decision.bias === 'Bearish'
      ? 'text-[#BE123C] bg-[#FFF1F2] border-[#FECDD3]'
      : 'text-slate-700 bg-slate-50 border-slate-200';

  const featuredIds = ['adp_weekly', 'initial_claims', 'core_pce', 'gdp', 'us2y', 'real_yield', 'dxy', 'xauusd_ind'];
  const featuredIndicators = featuredIds
    .map((id) => indicators.find((i) => i.id === id))
    .filter((i): i is EconomicIndicator => Boolean(i));

  return (
    <div className="space-y-6">
      {/* Executive Decision Focal Anchor */}
      <section
        aria-label="Macro Assessment and Trading Bias"
        className="bg-white border border-slate-200 rounded-xl p-6"
      >
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6">
          <div className="space-y-3 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{isId ? 'Keputusan Akhir Framework' : 'Final Framework Decision'}</span>
              <span aria-hidden="true">·</span>
              <span>XAU/USD Spot</span>
              <span aria-hidden="true">·</span>
              <span>
                {isId ? 'Conviction' : 'Conviction'}: {decision.conviction}
              </span>
              {lastRunTime && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {isId ? 'Analisis terakhir' : 'Last run'}: {lastRunTime}
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                {decision.headline}
              </h2>
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold border rounded-md ${biasColor}`}>
                {decision.bias === 'Bullish' && <ArrowUpRight className="w-3.5 h-3.5" />}
                {decision.bias === 'Bearish' && <ArrowDownRight className="w-3.5 h-3.5" />}
                {decision.bias} Bias
              </span>
            </div>

            <p className="text-sm text-slate-600 leading-relaxed max-w-[70ch]">
              {decision.rationale}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0">
            <button
              type="button"
              onClick={onStartAnalysis}
              disabled={isAnalyzing}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0F2942] hover:bg-[#173B5E] disabled:opacity-70 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isAnalyzing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              {isAnalyzing
                ? isId
                  ? 'Menganalisis...'
                  : 'Analyzing...'
                : isId
                ? 'Start Analysis'
                : 'Start Analysis'}
            </button>
            <span className="text-xs text-slate-500 text-right">
              {isId ? 'Rentang IQR XAU/USD (24h)' : 'Expected IQR (24h)'}:{' '}
              <strong className="font-mono tabular-nums text-slate-800">
                {decision.expectedRangePct[0] >= 0 ? '+' : ''}
                {decision.expectedRangePct[0].toFixed(2)}% to{' '}
                {decision.expectedRangePct[1] >= 0 ? '+' : ''}
                {decision.expectedRangePct[1].toFixed(2)}%
              </strong>
            </span>
          </div>
        </div>

        {/* Live Pipeline Progress Bar */}
        {isAnalyzing && (
          <div className="mt-5 pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between text-xs text-slate-600 mb-2">
              <span className="font-medium">{analysisStepLabel}</span>
              <span className="font-mono tabular-nums">{analysisProgress}%</span>
            </div>
            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#B45309] transition-all duration-200"
                style={{ width: `${analysisProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* Section 9: Final Probabilities Split */}
        <div className="mt-6 pt-5 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* ADP Probability */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800">
                {isId ? 'Probabilitas ADP Release' : 'ADP Release Probability'}
              </span>
              <span className="font-mono tabular-nums text-slate-500">
                {monteCarlo.paths.toLocaleString()} {isId ? 'path simulasi' : 'paths'}
              </span>
            </div>
            <div className="flex h-2.5 w-full rounded overflow-hidden bg-slate-100">
              <div style={{ width: `${probabilities.adpStrong}%` }} className="bg-[#BE123C]" title="Strong" />
              <div style={{ width: `${probabilities.adpInline}%` }} className="bg-slate-400" title="In-line" />
              <div style={{ width: `${probabilities.adpWeak}%` }} className="bg-[#0F766E]" title="Weak" />
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums">
              <div>
                <div className="text-slate-500">P(Strong)</div>
                <div className="font-semibold text-[#BE123C]">{probabilities.adpStrong}%</div>
              </div>
              <div className="text-center">
                <div className="text-slate-500">P(In-line)</div>
                <div className="font-semibold text-slate-700">{probabilities.adpInline}%</div>
              </div>
              <div className="text-right">
                <div className="text-slate-500">P(Weak)</div>
                <div className="font-semibold text-[#0F766E]">{probabilities.adpWeak}%</div>
              </div>
            </div>
          </div>

          {/* Gold Direction Probability */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800">
                {isId ? 'Probabilitas Arah XAU/USD' : 'Gold Direction Probability (XAU/USD)'}
              </span>
              <span className="font-mono tabular-nums text-slate-500">
                LCI: {lci >= 0 ? '+' : ''}{lci.toFixed(2)}σ
              </span>
            </div>
            <div className="flex h-2.5 w-full rounded overflow-hidden bg-slate-100">
              <div style={{ width: `${probabilities.goldBullish}%` }} className="bg-[#0F766E]" title="Bullish" />
              <div style={{ width: `${probabilities.goldNeutral}%` }} className="bg-slate-400" title="Neutral" />
              <div style={{ width: `${probabilities.goldBearish}%` }} className="bg-[#BE123C]" title="Bearish" />
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums">
              <div>
                <div className="text-slate-500">P(Bullish)</div>
                <div className="font-semibold text-[#0F766E]">{probabilities.goldBullish}%</div>
              </div>
              <div className="text-center">
                <div className="text-slate-500">P(Neutral)</div>
                <div className="font-semibold text-slate-700">{probabilities.goldNeutral}%</div>
              </div>
              <div className="text-right">
                <div className="text-slate-500">P(Bearish)</div>
                <div className="font-semibold text-[#BE123C]">{probabilities.goldBearish}%</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4-Column Key Quant KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Core Metrics Summary">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500 mb-1">Fed Funds Target</div>
          <div className="text-xl font-semibold font-mono tabular-nums text-slate-900">
            {macroContext.fedFundsLower.toFixed(2)}%–{macroContext.fedFundsUpper.toFixed(2)}%
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Jan 2027 +25bps: <span className="font-mono tabular-nums text-slate-700">{macroContext.jan2027HikeProb}%</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500 mb-1">ADP Surprise (S_t / Z_t)</div>
          <div className="text-xl font-semibold font-mono tabular-nums text-slate-900">
            {surprise >= 0 ? '+' : ''}{surprise}K
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Z-Score: <span className="font-mono tabular-nums text-slate-700">{zScore >= 0 ? '+' : ''}{zScore.toFixed(2)}σ</span> · σ={adpEvent.surpriseSigma}K
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500 mb-1">Model Calibration</div>
          <div className="text-xl font-semibold font-mono tabular-nums text-slate-900">
            AUC {validation.rocAuc.toFixed(2)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Brier: <span className="font-mono tabular-nums text-slate-700">{validation.brierScore.toFixed(3)}</span> · Hit {validation.hitRate}%
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500 mb-1">XAU/USD Technicals</div>
          <div className="text-xl font-semibold font-mono tabular-nums text-slate-900">
            ${confluence.lastPrice.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {confluence.confluenceStatus} · RSI{' '}
            <span className="font-mono tabular-nums text-slate-700">
              {confluence.rsi14 !== null ? confluence.rsi14.toFixed(1) : '—'}
            </span>
          </div>
        </div>
      </section>

      {/* Interactive 10-Stage Framework Architecture Map */}
      <section className="bg-white border border-slate-200 rounded-xl p-6" aria-label="Interactive Framework Pipeline">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-5">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              {isId
                ? 'Arsitektur Interaktif 10 Tahap Framework'
                : 'Interactive 10-Stage Framework Blueprint'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {isId
                ? 'Klik setiap modul di bawah untuk membuka fungsi dan parameter interaktifnya.'
                : 'Click any stage below to open its dedicated interactive controls and charts.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('apis', 'blueprint')}
            className="text-xs font-medium text-[#0F2942] hover:underline whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
          >
            {isId ? 'Lihat Diagram Referensi Asli' : 'View Original Blueprint'}
          </button>
        </div>

        <div className="space-y-3">
          {/* Row 1: Stage 1 */}
          <button
            type="button"
            onClick={() => onNavigate('macro')}
            className="w-full text-left border border-slate-200 hover:border-[#0F2942] rounded-lg p-3.5 transition-colors bg-[#F8FAFC] hover:bg-white cursor-pointer"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-semibold text-slate-900">
                1. Macro Context: Fed &amp; Market Pricing
              </div>
              <div className="text-xs text-slate-600 flex flex-wrap items-center gap-2">
                <span>Inflation: <strong>{macroContext.inflationStatus}</strong></span>
                <span aria-hidden="true">·</span>
                <span>Growth: <strong>{macroContext.growthStatus}</strong></span>
                <span aria-hidden="true">·</span>
                <span>Labor: <strong>{macroContext.laborStatus}</strong></span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
              </div>
            </div>
          </button>

          {/* Row 2: Stages 2, 3, 4, 5 */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => onNavigate('indicators')}
              className="text-left border border-slate-200 hover:border-[#0F2942] rounded-lg p-3.5 transition-colors cursor-pointer bg-white"
            >
              <div className="text-xs font-semibold text-slate-900 mb-1">2. Data Inputs</div>
              <div className="text-xs text-slate-600 leading-relaxed">
                Labor · Inflation · Growth · Market ({indicators.length} {isId ? 'indikator' : 'series'})
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('macro')}
              className="text-left border border-slate-200 hover:border-[#0F2942] rounded-lg p-3.5 transition-colors cursor-pointer bg-white"
            >
              <div className="text-xs font-semibold text-slate-900 mb-1">3. ADP Event Setup</div>
              <div className="text-xs text-slate-600 font-mono tabular-nums leading-relaxed">
                A={adpEvent.actualChange}K · F={adpEvent.forecastChange}K · 4WMA={adpEvent.fourWeekMA}K
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('macro')}
              className="text-left border border-slate-200 hover:border-[#0F2942] rounded-lg p-3.5 transition-colors cursor-pointer bg-white"
            >
              <div className="text-xs font-semibold text-slate-900 mb-1">4. Fed Policy Outlook</div>
              <div className="text-xs text-slate-600 leading-relaxed">
                Taylor reaction · Inertia {Math.round(macroContext.policyInertia * 100)}% · {macroContext.jan2027HikeProb}% hike odds
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('engine', 'model')}
              className="text-left border border-slate-200 hover:border-[#0F2942] rounded-lg p-3.5 transition-colors cursor-pointer bg-white"
            >
              <div className="text-xs font-semibold text-slate-900 mb-1">5. Model Design</div>
              <div className="text-xs text-slate-600 leading-relaxed">
                Econometrics · ARIMA/GARCH · Bayesian · Markov
              </div>
            </button>
          </div>

          {/* Row 3: Stage 6 */}
          <button
            type="button"
            onClick={() => onNavigate('engine', 'model')}
            className="w-full text-left border border-slate-200 hover:border-[#0F2942] rounded-lg p-3.5 transition-colors cursor-pointer bg-[#F8FAFC] hover:bg-white"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <span className="text-sm font-semibold text-slate-900">6. Quantitative Modeling Engine</span>
              <span className="text-xs font-mono tabular-nums text-slate-600">
                S_t={surprise >= 0 ? '+' : ''}{surprise}K · Z_t={zScore >= 0 ? '+' : ''}{zScore.toFixed(2)} · LCI={lci >= 0 ? '+' : ''}{lci.toFixed(2)}σ
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px] text-slate-600">
              <div className="bg-white border border-slate-200 rounded px-2.5 py-1.5">A. Surprise Model</div>
              <div className="bg-white border border-slate-200 rounded px-2.5 py-1.5">B. Standardization</div>
              <div className="bg-white border border-slate-200 rounded px-2.5 py-1.5">C. Labor Composite</div>
              <div className="bg-white border border-slate-200 rounded px-2.5 py-1.5">D. Transmission</div>
              <div className="bg-white border border-slate-200 rounded px-2.5 py-1.5">E. Direction P(Y|X)</div>
            </div>
          </button>

          {/* Row 4: Stages 7, 8, 9, 10 */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => onNavigate('engine', 'montecarlo')}
              className="text-left border border-slate-200 hover:border-[#0F2942] rounded-lg p-3.5 transition-colors cursor-pointer bg-white"
            >
              <div className="text-xs font-semibold text-slate-900 mb-1">7. Probability Simulation</div>
              <div className="text-xs text-slate-600 font-mono tabular-nums">
                Monte Carlo ({monteCarlo.paths.toLocaleString()} paths) · μ={monteCarlo.goldMeanPct >= 0 ? '+' : ''}{monteCarlo.goldMeanPct}%
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('engine', 'scenarios')}
              className="text-left border border-slate-200 hover:border-[#0F2942] rounded-lg p-3.5 transition-colors cursor-pointer bg-white"
            >
              <div className="text-xs font-semibold text-slate-900 mb-1">8. Scenario Analysis</div>
              <div className="text-xs text-slate-600">
                A ({scenarios[0].probability}%) · B ({scenarios[1].probability}%) · C ({scenarios[2].probability}%)
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('engine', 'scenarios')}
              className="text-left border border-slate-200 hover:border-[#0F2942] rounded-lg p-3.5 transition-colors cursor-pointer bg-white"
            >
              <div className="text-xs font-semibold text-slate-900 mb-1">9. Final Probability</div>
              <div className="text-xs text-slate-600 font-mono tabular-nums">
                Bull {probabilities.goldBullish}% · Bear {probabilities.goldBearish}%
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('engine', 'scenarios')}
              className="text-left border border-slate-200 hover:border-[#0F2942] rounded-lg p-3.5 transition-colors cursor-pointer bg-white"
            >
              <div className="text-xs font-semibold text-slate-900 mb-1">10. Validation &amp; Backtest</div>
              <div className="text-xs text-slate-600 font-mono tabular-nums">
                Brier {validation.brierScore} · AUC {validation.rocAuc}
              </div>
            </button>
          </div>
        </div>
      </section>

      {/* Bottom Split: Latest Data Summary Table & Quick Actions */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Latest Data Summary Table */}
        <section className="xl:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {isId ? 'Ringkasan Data Makro Terbaru' : 'Latest Macro Data Summary'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {(() => {
                  const liveCount = indicators.filter((i) => i.sourceTag === 'FRED Live' || i.sourceTag === 'BLS Live' || i.sourceTag === 'IMF Live').length;
                  if (liveCount > 0) {
                    return isId
                      ? `${liveCount}/${indicators.length} indikator tersinkronisasi live (FRED/BLS) · sisanya baseline / unggahan Parquet`
                      : `${liveCount}/${indicators.length} indicators live-synced (FRED/BLS) · remaining baseline / Parquet upload`;
                  }
                  return isId
                    ? 'Data terkalibrasi / sinkronisasi API FRED, BLS, dan IMF'
                    : 'Calibrated baseline and synced FRED, BLS, or IMF series';
                })()}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onExportCsv}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap"
              >
                CSV
              </button>
              <button
                type="button"
                onClick={() => onNavigate('indicators')}
                className="text-xs font-medium text-[#0F2942] hover:underline cursor-pointer whitespace-nowrap"
              >
                {isId ? 'Semua Indikator' : 'View All'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-4">Indicator</th>
                  <th className="py-2.5 px-3 text-right">Latest</th>
                  <th className="py-2.5 px-3 text-right">Consensus</th>
                  <th className="py-2.5 px-3 text-right">Delta</th>
                  <th className="py-2.5 px-3 hidden sm:table-cell">Trend</th>
                  <th className="py-2.5 px-4 text-right hidden md:table-cell">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {featuredIndicators.map((ind) => {
                  const delta = ind.latestValue - ind.forecastValue;
                  const sparkColor = ind.higherIsHawkish
                    ? delta >= 0
                      ? '#BE123C'
                      : '#0F766E'
                    : delta >= 0
                    ? '#0F766E'
                    : '#BE123C';
                  return (
                    <tr key={ind.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">{ind.shortName}</div>
                        <div className="text-[11px] text-slate-500 capitalize">
                          {ind.category} · {ind.frequency}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                        {ind.latestValue}
                        {ind.unit === '%' || ind.unit === 'K' || ind.unit === 'M' ? ind.unit : ` ${ind.unit}`}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                        {ind.forecastValue}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                        <span className={delta > 0 ? 'text-slate-900' : delta < 0 ? 'text-slate-600' : 'text-slate-400'}>
                          {delta >= 0 ? '+' : ''}
                          {delta.toFixed(ind.stdDev < 1 ? 2 : 1)}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 w-24 hidden sm:table-cell">
                        <div className="h-7 w-20 min-w-0">
                          <ResponsiveContainer width="100%" height={28}>
                            <LineChart data={ind.history.slice(-10)}>
                              <Line
                                type="monotone"
                                dataKey="value"
                                stroke={sparkColor}
                                strokeWidth={1.6}
                                dot={false}
                                isAnimationActive={false}
                              />
                            </LineChart>
                          </ResponsiveContainer>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500 hidden md:table-cell">
                        {ind.lastUpdated}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Quick Technical & Cross-Country Hub */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">
              {isId ? 'Konfluensi Teknikal & Modul Lanjutan' : 'Technical Confluence & Workbenches'}
            </h3>

            <div className="border border-slate-200 rounded-lg p-4 space-y-2.5 bg-[#F8FAFC]">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800">XAU/USD Key Levels</span>
                <span className="font-mono tabular-nums text-slate-500">{confluence.technicalBias} Tech</span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums">
                <div>
                  <div className="text-slate-500">R1</div>
                  <div className="font-medium text-[#BE123C]">${confluence.levels.resistance1.toFixed(0)}</div>
                </div>
                <div className="text-center">
                  <div className="text-slate-500">Pivot</div>
                  <div className="font-medium text-slate-900">${confluence.levels.pivot.toFixed(0)}</div>
                </div>
                <div className="text-right">
                  <div className="text-slate-500">S1</div>
                  <div className="font-medium text-[#0F766E]">${confluence.levels.support1.toFixed(0)}</div>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => onNavigate('forecast')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-800 border border-slate-200 hover:border-[#0F2942] hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[#0F2942]" />
                  {isId ? 'Model ADP Nowcast & Forecast' : 'ADP Nowcast & Forecast Model'}
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('results')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-800 border border-slate-200 hover:border-[#0F766E] hover:bg-teal-50/40 rounded-lg transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-[#0F766E]" />
                  {isId ? 'Hasil Analisa Semua Engine (PDF/CSV)' : 'All-Engines Report (PDF/CSV)'}
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('assets')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-800 border border-slate-200 hover:border-[#B45309] hover:bg-amber-50/40 rounded-lg transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <CandlestickChart className="w-4 h-4 text-[#B45309]" />
                  {isId ? 'Pilih Asset & Market Data (MT5)' : 'Select Asset & Market Data (MT5)'}
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('calendar')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-800 border border-slate-200 hover:border-[#0F2942] hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#0F2942]" />
                  {isId ? 'Economic Calendar & Data (MQL5)' : 'Economic Calendar & Data (MQL5)'}
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('apis')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-800 border border-slate-200 hover:border-[#0F2942] hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-slate-600" />
                  {isId ? 'Input API FRED, BLS & IMF Python' : 'Configure FRED, BLS & IMF APIs'}
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
              </button>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed pt-3 border-t border-slate-100">
            {isId ? 'Faktor Dominan:' : 'Dominant Driver:'} {decision.dominantDriver}.
          </p>
        </section>
      </div>
    </div>
  );
}
