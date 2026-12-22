import {
  ArrowDownRight,
  ArrowUpRight,
  Download,
  FileText,
  Globe2,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AdpEventSetup,
  AdpForecastResult,
  CountryMacroRecord,
  EconomicIndicator,
  Language,
  MacroContextState,
  MacroDecision,
  MarketProbabilities,
  MonteCarloResult,
  NavSection,
  ScenarioCard,
  TransmissionStep,
  ValidationMetrics,
} from '../types/framework';
import { TechnicalConfluence } from '../utils/technicals';
import {
  downloadCsv,
  downloadTextFile,
  exportAdpForecastCsv,
  exportResearchPdf,
  exportUnifiedAllEnginesCsv,
} from '../utils/exportUtils';

interface AnalysisResultsViewProps {
  lang: Language;
  macroContext: MacroContextState;
  adpEvent: AdpEventSetup;
  adpForecast: AdpForecastResult;
  useForecastInQuant: boolean;
  indicators: EconomicIndicator[];
  lci: number;
  surprise: number;
  zScore: number;
  taylor: {
    inflationGap: number;
    laborSlack: number;
    taylorImpliedRate: number;
    inertiaAdjustedRate: number;
    currentMidRate: number;
    policyGapBps: number;
  };
  transmission: TransmissionStep[];
  probabilities: MarketProbabilities;
  monteCarlo: MonteCarloResult;
  scenarios: ScenarioCard[];
  validation: ValidationMetrics;
  decision: MacroDecision;
  confluence: TechnicalConfluence;
  countries: CountryMacroRecord[];
  activeSymbol?: string;
  lastRunTime: string | null;
  onNavigate: (section: NavSection, subTab?: string) => void;
}

export function AnalysisResultsView({
  lang,
  macroContext,
  adpEvent,
  adpForecast,
  useForecastInQuant,
  indicators,
  lci,
  surprise,
  zScore,
  taylor,
  transmission,
  probabilities,
  monteCarlo,
  scenarios,
  validation,
  decision,
  confluence,
  countries,
  activeSymbol = 'XAUUSD',
  lastRunTime,
  onNavigate,
}: AnalysisResultsViewProps) {
  const isId = lang === 'id';

  const biasClass =
    decision.bias === 'Bullish'
      ? 'text-[#0F766E] bg-[#F0FDFA] border-[#99F6E4]'
      : decision.bias === 'Bearish'
      ? 'text-[#BE123C] bg-[#FFF1F2] border-[#FECDD3]'
      : 'text-slate-700 bg-slate-50 border-slate-200';

  const signalClass =
    adpForecast.nowcast.signal === 'HAWKISH'
      ? 'text-[#BE123C] bg-[#FFF1F2] border-[#FECDD3]'
      : adpForecast.nowcast.signal === 'DOVISH'
      ? 'text-[#0F766E] bg-[#F0FDFA] border-[#99F6E4]'
      : 'text-slate-700 bg-slate-50 border-slate-200';

  const payload = {
    macroContext,
    adpEvent,
    lci,
    indicators,
    probabilities,
    monteCarlo,
    scenarios,
    validation,
    decision,
    confluence,
    countries,
    activeSymbol,
    adpForecast,
    useForecastInQuant,
  };

  const liveIndicators = indicators.filter((i) => i.sourceTag !== 'Calibrated Baseline' && i.sourceTag !== 'Manual').length;

  return (
    <div className="space-y-6">
      {/* Unified Export Header */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-2 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{isId ? 'Laporan Konsolidasi Semua Engine' : 'Consolidated All-Engines Report'}</span>
              <span aria-hidden="true">·</span>
              <span>Target {adpForecast.releaseTarget}</span>
              {lastRunTime && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{lastRunTime}</span>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                {decision.headline}
              </h2>
              <span className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold border rounded-md ${biasClass}`}>
                {decision.bias === 'Bullish' && <ArrowUpRight className="w-3.5 h-3.5" />}
                {decision.bias === 'Bearish' && <ArrowDownRight className="w-3.5 h-3.5" />}
                {decision.bias} ({decision.conviction})
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-[74ch]">
              {decision.rationale}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => exportResearchPdf(payload)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F2942] hover:bg-[#173B5E] rounded-lg cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              {isId ? 'Export Full PDF' : 'Export Full PDF'}
            </button>
            <button
              type="button"
              onClick={() => exportUnifiedAllEnginesCsv(payload)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F2942] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {isId ? 'Export All CSV' : 'Export All CSV'}
            </button>
          </div>
        </div>

        {/* Modular Export Strip */}
        <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 mr-1">{isId ? 'Unduh per modul:' : 'Module exports:'}</span>
          <button
            type="button"
            onClick={() => exportAdpForecastCsv(adpForecast)}
            className="px-2.5 py-1 text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
          >
            ADP Forecast CSV
          </button>
          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                'latest_signal.json',
                JSON.stringify(adpForecast.latestSignalJson, null, 2),
                'application/json'
              )
            }
            className="px-2.5 py-1 text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
          >
            latest_signal.json
          </button>
          <button
            type="button"
            onClick={() =>
              downloadCsv(
                `VaalADPTerminal_Indicators_${new Date().toISOString().slice(0, 10)}.csv`,
                ['Category', 'Indicator', 'Latest', 'Consensus', 'Previous', 'Unit', 'Source', 'Updated'],
                indicators.map((i) => [i.category, i.name, i.latestValue, i.forecastValue, i.previousValue, i.unit, i.sourceTag, i.lastUpdated])
              )
            }
            className="px-2.5 py-1 text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
          >
            Indicators CSV
          </button>
          <button
            type="button"
            onClick={() =>
              downloadCsv(
                `VaalADPTerminal_Countries_${new Date().toISOString().slice(0, 10)}.csv`,
                ['Country', 'PolicyRate', 'HeadlineCPI', 'RealRate', 'GDP', 'Unemployment', 'GoldTonnes', 'Stance'],
                countries.map((c) => [c.name, c.policyRate, c.headlineCpi, c.realRate, c.gdpGrowth, c.unemployment, c.goldReservesTonnes, c.centralBankStance])
              )
            }
            className="px-2.5 py-1 text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
          >
            Countries CSV
          </button>
        </div>
      </section>

      {/* Engine 1 & 2: Macro/Fed + ADP Nowcast & Forecast */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">1. Macro Context &amp; Fed Policy (Taylor Rule)</h3>
            <button type="button" onClick={() => onNavigate('macro')} className="text-xs text-[#0F2942] hover:underline cursor-pointer">
              {isId ? 'Buka' : 'Open'}
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs font-mono tabular-nums">
            <div className="bg-slate-50 rounded-lg p-3">
              <div className="font-sans text-slate-500">Fed Funds</div>
              <div className="font-semibold text-slate-900 mt-0.5">{macroContext.fedFundsLower.toFixed(2)}–{macroContext.fedFundsUpper.toFixed(2)}%</div>
            </div>
            <div className="bg-slate-50 rounded-lg p-3">
              <div className="font-sans text-slate-500">Taylor Implied</div>
              <div className="font-semibold text-slate-900 mt-0.5">{taylor.inertiaAdjustedRate.toFixed(2)}%</div>
            </div>
            <div className="bg-slate-50 rounded-lg p-3">
              <div className="font-sans text-slate-500">Policy Gap</div>
              <div className="font-semibold text-slate-900 mt-0.5">{taylor.policyGapBps >= 0 ? '+' : ''}{taylor.policyGapBps} bps</div>
            </div>
            <div className="bg-slate-50 rounded-lg p-3">
              <div className="font-sans text-slate-500">Core PCE</div>
              <div className="font-semibold text-slate-900 mt-0.5">{macroContext.corePceCurrent.toFixed(2)}%</div>
            </div>
            <div className="bg-slate-50 rounded-lg p-3">
              <div className="font-sans text-slate-500">Unemployment</div>
              <div className="font-semibold text-slate-900 mt-0.5">{macroContext.unemploymentCurrent.toFixed(1)}%</div>
            </div>
            <div className="bg-slate-50 rounded-lg p-3">
              <div className="font-sans text-slate-500">Jan 2027 Hike</div>
              <div className="font-semibold text-[#B45309] mt-0.5">{macroContext.jan2027HikeProb}%</div>
            </div>
          </div>
          <p className="text-xs text-slate-500">
            Rezim: Inflation <strong>{macroContext.inflationStatus}</strong> · Growth <strong>{macroContext.growthStatus}</strong> · Labor <strong>{macroContext.laborStatus}</strong>
          </p>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">2. ADP Nowcasting &amp; Forecasting</h3>
            <span className={`px-2 py-0.5 text-[11px] font-semibold border rounded ${signalClass}`}>
              {adpForecast.nowcast.signal} · Z={adpForecast.nowcast.zGap >= 0 ? '+' : ''}{adpForecast.nowcast.zGap.toFixed(2)}σ
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
            <div className="bg-slate-50 rounded-lg p-3">
              <div className="font-sans text-slate-500">Ensemble</div>
              <div className="font-semibold text-[#0F2942] mt-0.5">{adpForecast.nowcast.ensembleMom.toFixed(1)}K</div>
            </div>
            <div className="bg-slate-50 rounded-lg p-3">
              <div className="font-sans text-slate-500">RidgeCV</div>
              <div className="font-semibold text-slate-900 mt-0.5">{adpForecast.nowcast.ridgeMom.toFixed(1)}K</div>
            </div>
            <div className="bg-slate-50 rounded-lg p-3">
              <div className="font-sans text-slate-500">DFM-Kalman</div>
              <div className="font-semibold text-slate-900 mt-0.5">{adpForecast.nowcast.dfmKalmanMom.toFixed(1)}K</div>
            </div>
            <div className="bg-slate-50 rounded-lg p-3">
              <div className="font-sans text-slate-500">OOS RMSE</div>
              <div className="font-semibold text-slate-900 mt-0.5">{adpForecast.evaluation.ensembleRmse.toFixed(1)}K</div>
            </div>
          </div>
          <div className="h-36 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={adpForecast.horizons} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis
                  domain={[
                    (dataMin: number) => Math.max(0, Math.floor(dataMin * 0.8 / 10) * 10),
                    (dataMax: number) => Math.ceil((dataMax * 1.1) / 10) * 10,
                  ]}
                  tick={{ fontSize: 10, fill: '#64748B' }}
                />
                <Tooltip formatter={(val: unknown) => [`${val}K`, 'Forecast']} />
                <Bar dataKey="median" name="Median (K)" fill="#0F2942" radius={[3, 3, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Engine 3 & 4: Quant Transmission + Monte Carlo Simulation */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">3. Quant Engine &amp; Macro Transmission</h3>
            <span className="text-[11px] font-mono text-slate-500">
              {useForecastInQuant ? 'Forecast-Driven' : 'Manual Input'}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-3 text-xs font-mono tabular-nums">
            <div className="bg-slate-50 rounded-lg p-3">
              <div className="font-sans text-slate-500">S_t</div>
              <div className="font-semibold text-slate-900 mt-0.5">{surprise >= 0 ? '+' : ''}{surprise}K</div>
            </div>
            <div className="bg-slate-50 rounded-lg p-3">
              <div className="font-sans text-slate-500">Z_t</div>
              <div className="font-semibold text-slate-900 mt-0.5">{zScore >= 0 ? '+' : ''}{zScore.toFixed(2)}σ</div>
            </div>
            <div className="bg-slate-50 rounded-lg p-3">
              <div className="font-sans text-slate-500">LCI_t</div>
              <div className="font-semibold text-[#0F2942] mt-0.5">{lci >= 0 ? '+' : ''}{lci.toFixed(2)}σ</div>
            </div>
          </div>
          <div className="space-y-1.5 text-xs">
            {transmission.map((step) => (
              <div key={step.stage} className="flex items-center justify-between px-3 py-2 bg-slate-50 rounded-lg">
                <span className="text-slate-700 font-medium">{step.stage} — {step.metric}</span>
                <span className={`font-mono font-semibold ${step.direction === 'up' ? 'text-[#BE123C]' : step.direction === 'down' ? 'text-[#0F766E]' : 'text-slate-600'}`}>
                  {step.deltaLabel}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">4. Monte Carlo Simulation ({monteCarlo.paths.toLocaleString()} Paths)</h3>
            <span className="text-[11px] font-mono text-slate-500">{monteCarlo.runtimeMs} ms</span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
            <div className="bg-slate-50 rounded-lg p-3">
              <div className="font-sans text-slate-500">ADP Distribution</div>
              <div className="font-semibold text-slate-900 mt-0.5">{monteCarlo.adpMean}K ± {monteCarlo.adpStd}K</div>
              <div className="text-[10.5px] text-slate-500 mt-0.5">90% CI [{monteCarlo.adpP05}, {monteCarlo.adpP95}]</div>
            </div>
            <div className="bg-slate-50 rounded-lg p-3">
              <div className="font-sans text-slate-500">XAU/USD 24h Return</div>
              <div className="font-semibold text-slate-900 mt-0.5">{monteCarlo.goldMeanPct >= 0 ? '+' : ''}{monteCarlo.goldMeanPct}% ± {monteCarlo.goldStdPct}%</div>
              <div className="text-[10.5px] text-slate-500 mt-0.5">90% CI [{monteCarlo.goldP05Pct}%, {monteCarlo.goldP95Pct}%]</div>
            </div>
          </div>

          <div className="space-y-3 pt-1">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-medium text-slate-700">ADP Probability</span>
                <span className="font-mono text-slate-500">S {probabilities.adpStrong}% · I {probabilities.adpInline}% · W {probabilities.adpWeak}%</span>
              </div>
              <div className="flex h-2.5 rounded overflow-hidden bg-slate-100">
                <div style={{ width: `${probabilities.adpStrong}%` }} className="bg-[#BE123C]" />
                <div style={{ width: `${probabilities.adpInline}%` }} className="bg-slate-400" />
                <div style={{ width: `${probabilities.adpWeak}%` }} className="bg-[#0F766E]" />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-medium text-slate-700">XAU/USD Probability</span>
                <span className="font-mono text-slate-500">Bull {probabilities.goldBullish}% · Neut {probabilities.goldNeutral}% · Bear {probabilities.goldBearish}%</span>
              </div>
              <div className="flex h-2.5 rounded overflow-hidden bg-slate-100">
                <div style={{ width: `${probabilities.goldBullish}%` }} className="bg-[#0F766E]" />
                <div style={{ width: `${probabilities.goldNeutral}%` }} className="bg-slate-400" />
                <div style={{ width: `${probabilities.goldBearish}%` }} className="bg-[#BE123C]" />
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Engine 5: Scenarios & Backtest */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">5. Scenario Analysis (A / B / C) &amp; Validation Backtest</h3>
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-slate-600">
            <span>Brier: <strong>{validation.brierScore}</strong></span>
            <span>ROC-AUC: <strong>{validation.rocAuc}</strong></span>
            <span>LogLoss: <strong>{validation.logLoss}</strong></span>
            <span>Hit: <strong>{validation.hitRate}%</strong></span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
              <tr>
                <th className="py-2.5 px-4">Scenario</th>
                <th className="py-2.5 px-3">Condition</th>
                <th className="py-2.5 px-3 text-right">Prob.</th>
                <th className="py-2.5 px-3 text-right">US 2Y</th>
                <th className="py-2.5 px-3 text-right">DXY</th>
                <th className="py-2.5 px-3 text-right">XAU/USD</th>
                <th className="py-2.5 px-4 text-right">Bias</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {scenarios.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-medium text-slate-900">{s.title}</td>
                  <td className="py-2.5 px-3 text-slate-600">{s.condition}</td>
                  <td className="py-2.5 px-3 text-right font-mono">{s.probability}%</td>
                  <td className="py-2.5 px-3 text-right font-mono">{s.yield2yBps >= 0 ? '+' : ''}{s.yield2yBps} bps</td>
                  <td className="py-2.5 px-3 text-right font-mono">{s.dxyPct >= 0 ? '+' : ''}{s.dxyPct}%</td>
                  <td className={`py-2.5 px-3 text-right font-mono font-semibold ${s.goldPct >= 0 ? 'text-[#0F766E]' : 'text-[#BE123C]'}`}>
                    {s.goldPct >= 0 ? '+' : ''}{s.goldPct}%
                  </td>
                  <td className="py-2.5 px-4 text-right font-semibold text-slate-700">{s.bias}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Engine 6 & 7: XAU/USD Technical Confluence + Cross-Country Macro */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 inline-flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-[#B45309]" />
              6. {activeSymbol} Technical Confluence
            </h3>
            <span className="text-xs font-mono text-slate-600">{confluence.confluenceStatus}</span>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 text-xs font-mono tabular-nums text-center">
            <div className="bg-slate-50 rounded p-2">
              <div className="font-sans text-[10px] text-slate-500">S2</div>
              <div className="font-semibold text-[#0F766E]">${confluence.levels.support2.toFixed(0)}</div>
            </div>
            <div className="bg-slate-50 rounded p-2">
              <div className="font-sans text-[10px] text-slate-500">S1</div>
              <div className="font-semibold text-[#0F766E]">${confluence.levels.support1.toFixed(0)}</div>
            </div>
            <div className="bg-amber-50/70 rounded p-2">
              <div className="font-sans text-[10px] text-slate-600">Last</div>
              <div className="font-semibold text-slate-900">${confluence.lastPrice.toFixed(0)}</div>
            </div>
            <div className="bg-slate-50 rounded p-2">
              <div className="font-sans text-[10px] text-slate-500">R1</div>
              <div className="font-semibold text-[#BE123C]">${confluence.levels.resistance1.toFixed(0)}</div>
            </div>
            <div className="bg-slate-50 rounded p-2">
              <div className="font-sans text-[10px] text-slate-500">R2</div>
              <div className="font-semibold text-[#BE123C]">${confluence.levels.resistance2.toFixed(0)}</div>
            </div>
          </div>
          <div className="space-y-1.5 text-xs">
            {confluence.signals.map((sig) => (
              <div key={sig.label} className="flex items-center justify-between px-3 py-2 bg-slate-50 rounded-lg">
                <span className="text-slate-700">{sig.label}</span>
                <span className={`font-mono font-semibold ${sig.reading === 'Bullish' ? 'text-[#0F766E]' : sig.reading === 'Bearish' ? 'text-[#BE123C]' : 'text-slate-600'}`}>
                  {sig.value} ({sig.reading})
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900 inline-flex items-center gap-1.5">
              <Globe2 className="w-4 h-4 text-[#0F2942]" />
              7. Cross-Country Macro Snapshot
            </h3>
            <span className="text-[11px] font-mono text-slate-500">
              Live Indicators: {liveIndicators}/{indicators.length} · ADP Live: {adpForecast.liveSeriesCount}/13
            </span>
          </div>
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                <tr>
                  <th className="py-2 px-4">Country</th>
                  <th className="py-2 px-2.5 text-right">Rate</th>
                  <th className="py-2 px-2.5 text-right">CPI</th>
                  <th className="py-2 px-2.5 text-right">Real</th>
                  <th className="py-2 px-4 text-right">Stance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {countries.map((c) => (
                  <tr key={c.iso3} className="hover:bg-slate-50">
                    <td className="py-2 px-4 font-sans font-medium text-slate-900">{c.name}</td>
                    <td className="py-2 px-2.5 text-right">{c.policyRate.toFixed(2)}%</td>
                    <td className="py-2 px-2.5 text-right">{c.headlineCpi.toFixed(1)}%</td>
                    <td className="py-2 px-2.5 text-right">{c.realRate >= 0 ? '+' : ''}{c.realRate.toFixed(2)}%</td>
                    <td className="py-2 px-4 text-right font-sans text-slate-600">{c.centralBankStance}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
