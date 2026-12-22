import { useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, Minus, RefreshCw } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AdpForecastResult,
  FactorWeights,
  HistoricalReleaseEvent,
  LaborCompositeInputs,
  Language,
  MarketProbabilities,
  ModelFamily,
  MonteCarloConfig,
  MonteCarloResult,
  PolicyRegime,
  ScenarioCard,
  TransmissionStep,
  ValidationMetrics,
} from '../types/framework';

interface QuantEngineViewProps {
  lang: Language;
  initialTab?: 'model' | 'montecarlo' | 'scenarios';
  modelFamily: ModelFamily;
  onChangeModelFamily: (family: ModelFamily) => void;
  weights: FactorWeights;
  onChangeWeights: (weights: FactorWeights) => void;
  lciInputs: LaborCompositeInputs;
  lci: number;
  surprise: number;
  zScore: number;
  transmission: TransmissionStep[];
  probabilities: MarketProbabilities;
  mcConfig: MonteCarloConfig;
  onChangeMcConfig: (patch: Partial<MonteCarloConfig>) => void;
  onRunMonteCarlo: () => void;
  monteCarlo: MonteCarloResult;
  scenarios: ScenarioCard[];
  validation: ValidationMetrics;
  historicalEvents: HistoricalReleaseEvent[];
  adpForecast?: AdpForecastResult;
  useForecastInQuant?: boolean;
  onToggleUseForecast?: (enabled: boolean) => void;
}

const MODEL_OPTIONS: Array<{ id: ModelFamily; title: string; subtitle: string }> = [
  { id: 'econometrics', title: 'Econometrics', subtitle: 'OLS Regression / Event Study' },
  { id: 'timeseries', title: 'Time Series', subtitle: 'ARIMA / GARCH Volatility' },
  { id: 'bayesian', title: 'Bayesian Updating', subtitle: 'Posterior Probability / MC' },
  { id: 'markov', title: 'Regime Detection', subtitle: 'Markov Switching Model' },
];

export function QuantEngineView({
  lang,
  initialTab = 'model',
  modelFamily,
  onChangeModelFamily,
  weights,
  onChangeWeights,
  lciInputs,
  lci,
  surprise,
  zScore,
  transmission,
  probabilities,
  mcConfig,
  onChangeMcConfig,
  onRunMonteCarlo,
  monteCarlo,
  scenarios,
  validation,
  historicalEvents,
  adpForecast,
  useForecastInQuant = false,
  onToggleUseForecast,
}: QuantEngineViewProps) {
  const isId = lang === 'id';
  const [tab, setTab] = useState<'model' | 'montecarlo' | 'scenarios'>(initialTab);

  return (
    <div className="space-y-6">
      {/* ADP Forecast Feed Status Banner */}
      {adpForecast && (
        <section className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="text-xs text-slate-700 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-semibold text-slate-900">
              {isId ? 'Feed Model ADP Forecast:' : 'ADP Forecast Feed:'}
            </span>
            <span className="font-mono tabular-nums text-[#0F2942] font-semibold">
              Ensemble {adpForecast.nowcast.ensembleMom.toFixed(1)}K
            </span>
            <span className="font-mono tabular-nums text-slate-500">
              (Ridge {adpForecast.nowcast.ridgeMom.toFixed(1)}K · DFM {adpForecast.nowcast.dfmKalmanMom.toFixed(1)}K · σ={adpForecast.nowcast.histErrorStd.toFixed(1)}K)
            </span>
            <span className={`px-1.5 py-0.5 text-[11px] font-semibold rounded border ${
              adpForecast.nowcast.signal === 'HAWKISH'
                ? 'text-[#BE123C] bg-[#FFF1F2] border-[#FECDD3]'
                : adpForecast.nowcast.signal === 'DOVISH'
                ? 'text-[#0F766E] bg-[#F0FDFA] border-[#99F6E4]'
                : 'text-slate-600 bg-slate-50 border-slate-200'
            }`}>
              {adpForecast.nowcast.signal} Z={adpForecast.nowcast.zGap >= 0 ? '+' : ''}{adpForecast.nowcast.zGap.toFixed(2)}σ
            </span>
          </div>
          {onToggleUseForecast && (
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer shrink-0 whitespace-nowrap">
              <input
                type="checkbox"
                checked={useForecastInQuant}
                onChange={(e) => onToggleUseForecast(e.target.checked)}
                className="w-3.5 h-3.5 accent-[#0F2942]"
              />
              {isId ? 'Aktifkan sebagai input Simulasi' : 'Feed into Simulation'}
            </label>
          )}
        </section>
      )}

      {/* Sub-navigation tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
        <button
          type="button"
          onClick={() => setTab('model')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            tab === 'model' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {isId ? '5–6. Model & Engine' : '5–6. Model & Engine'}
        </button>
        <button
          type="button"
          onClick={() => setTab('montecarlo')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            tab === 'montecarlo' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {isId ? '7. Monte Carlo' : '7. Monte Carlo'}
        </button>
        <button
          type="button"
          onClick={() => setTab('scenarios')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            tab === 'scenarios' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {isId ? '8–10. Skenario & Backtest' : '8–10. Scenarios & Backtest'}
        </button>
      </div>

      {/* Tab 1: Model Design & Quantitative Engine */}
      {tab === 'model' && (
        <div className="space-y-6">
          {/* Section 5: Model Design */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-semibold text-slate-900 mb-1">5. Model Design</h2>
            <p className="text-xs text-slate-500 mb-4">
              {isId
                ? 'Pilih kerangka ekonometrika yang digunakan untuk membentuk probabilitas arah pasar.'
                : 'Select the econometric family conditioning the final directional probability distribution.'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {MODEL_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeModelFamily(opt.id)}
                  className={`text-left p-4 rounded-lg border transition-colors cursor-pointer ${
                    modelFamily === opt.id
                      ? 'border-[#0F2942] bg-[#F1F5F9]'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="text-sm font-semibold text-slate-900">{opt.title}</div>
                  <div className="text-xs text-slate-500 mt-1">{opt.subtitle}</div>
                </button>
              ))}
            </div>
          </section>

          {/* Section 6A–C: Equations & Labor Composite Weights */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h3 className="text-base font-semibold text-slate-900">
                6A–6C. Surprise, Standardization &amp; Labor Composite
              </h3>
              <div className="grid grid-cols-3 gap-3 text-xs font-mono tabular-nums">
                <div className="border border-slate-200 rounded-lg p-3 bg-slate-50">
                  <div className="text-slate-500">S_t = A_t − F_t</div>
                  <div className="text-lg font-semibold text-slate-900 mt-1">
                    {surprise >= 0 ? '+' : ''}{surprise}K
                  </div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3 bg-slate-50">
                  <div className="text-slate-500">Z_t = S_t / σ</div>
                  <div className="text-lg font-semibold text-slate-900 mt-1">
                    {zScore >= 0 ? '+' : ''}{zScore.toFixed(2)}σ
                  </div>
                </div>
                <div className="border border-slate-200 rounded-lg p-3 bg-slate-50">
                  <div className="text-slate-500">LCI_t = Σ w_i Z_i</div>
                  <div className="text-lg font-semibold text-[#0F2942] mt-1">
                    {lci >= 0 ? '+' : ''}{lci.toFixed(2)}σ
                  </div>
                </div>
              </div>

              <div className="space-y-3 pt-2">
                {([
                  { key: 'adp', label: 'ADP Weekly Surprise', z: lciInputs.adpZ },
                  { key: 'claims', label: 'Initial Jobless Claims (inv)', z: lciInputs.claimsZ },
                  { key: 'wages', label: 'ECI Wage Growth', z: lciInputs.wagesZ },
                  { key: 'jolts', label: 'JOLTS Job Openings', z: lciInputs.joltsZ },
                ] as const).map((item) => (
                  <div key={item.key}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-700 font-medium">{item.label}</span>
                      <span className="font-mono tabular-nums text-slate-600">
                        w={weights[item.key]}% · Z={item.z >= 0 ? '+' : ''}{item.z.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={weights[item.key]}
                      onChange={(e) => onChangeWeights({ ...weights, [item.key]: Number(e.target.value) })}
                      className="w-full accent-[#0F2942]"
                    />
                  </div>
                ))}
              </div>
            </section>

            {/* Section 6E: Probabilities */}
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h3 className="text-base font-semibold text-slate-900">
                6E. Market Direction Model — P(Y = k | X)
              </h3>
              <p className="text-xs text-slate-500">
                {isId
                  ? 'Distribusi kondisional arah XAU/USD berdasarkan impuls tenaga kerja dan rezim kebijakan.'
                  : 'Conditional XAU/USD directional probabilities derived from macro transmission and simulation.'}
              </p>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[
                      { label: 'P(Gold Bullish)', value: probabilities.goldBullish },
                      { label: 'P(Gold Neutral)', value: probabilities.goldNeutral },
                      { label: 'P(Gold Bearish)', value: probabilities.goldBearish },
                    ]}
                    margin={{ top: 10, right: 16, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip formatter={(val: unknown) => [`${val}%`, 'Probability']} />
                    <Bar dataKey="value" fill="#0F2942" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Section 6D: Macro Transmission Chain */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-base font-semibold text-slate-900 mb-1">
              6D. Macro Transmission Channel
            </h3>
            <p className="text-xs text-slate-500 mb-5">
              Labor → Fed Expectations → Yields → DXY → Gold (XAU/USD)
            </p>
            <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
              {transmission.map((step, idx) => (
                <div key={step.stage} className="relative border border-slate-200 rounded-lg p-4 bg-slate-50">
                  <div className="text-[11px] font-medium text-slate-500">{step.stage}</div>
                  <div className="text-xs font-semibold text-slate-900 mt-1">{step.metric}</div>
                  <div
                    className={`mt-2 inline-flex items-center gap-1 font-mono tabular-nums text-sm font-semibold ${
                      step.direction === 'up'
                        ? 'text-[#BE123C]'
                        : step.direction === 'down'
                        ? 'text-[#0F766E]'
                        : 'text-slate-700'
                    }`}
                  >
                    {step.direction === 'up' && <ArrowUp className="w-3.5 h-3.5" />}
                    {step.direction === 'down' && <ArrowDown className="w-3.5 h-3.5" />}
                    {step.direction === 'flat' && <Minus className="w-3.5 h-3.5" />}
                    {step.deltaLabel}
                  </div>
                  {idx < transmission.length - 1 && (
                    <ArrowRight className="hidden md:block w-4 h-4 text-slate-400 absolute -right-3.5 top-1/2 -translate-y-1/2 z-10 bg-white rounded-full" />
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Tab 2: Monte Carlo Simulation */}
      {tab === 'montecarlo' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  7. Probability Simulation (Monte Carlo)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {monteCarlo.paths.toLocaleString()} {isId ? 'jalur acak dieksekusi dalam' : 'correlated Gaussian paths executed in'}{' '}
                  <span className="font-mono tabular-nums">{monteCarlo.runtimeMs} ms</span>
                </p>
              </div>
              <button
                type="button"
                onClick={onRunMonteCarlo}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F2942] hover:bg-[#173B5E] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {isId ? 'Jalankan Ulang Simulasi' : 'Re-run Simulation'}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5 pb-5 border-b border-slate-100">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <label htmlFor="mc-paths" className="font-medium text-slate-700">Simulation Paths</label>
                  <span className="font-mono tabular-nums">{mcConfig.paths.toLocaleString()}</span>
                </div>
                <input
                  id="mc-paths"
                  type="range"
                  min={10000}
                  max={50000}
                  step={5000}
                  value={mcConfig.paths}
                  onChange={(e) => onChangeMcConfig({ paths: Number(e.target.value) })}
                  className="w-full accent-[#0F2942]"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <label htmlFor="mc-vol" className="font-medium text-slate-700">Volatility Multiplier</label>
                  <span className="font-mono tabular-nums">{mcConfig.volatilityMultiplier.toFixed(2)}×</span>
                </div>
                <input
                  id="mc-vol"
                  type="range"
                  min={0.5}
                  max={2.0}
                  step={0.05}
                  value={mcConfig.volatilityMultiplier}
                  onChange={(e) => onChangeMcConfig({ volatilityMultiplier: Number(e.target.value) })}
                  className="w-full accent-[#0F2942]"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <label htmlFor="mc-corr" className="font-medium text-slate-700">Corr(Labor, Gold) ρ</label>
                  <span className="font-mono tabular-nums">{mcConfig.laborGoldCorrelation.toFixed(2)}</span>
                </div>
                <input
                  id="mc-corr"
                  type="range"
                  min={-0.9}
                  max={0.2}
                  step={0.02}
                  value={mcConfig.laborGoldCorrelation}
                  onChange={(e) => onChangeMcConfig({ laborGoldCorrelation: Number(e.target.value) })}
                  className="w-full accent-[#B45309]"
                />
              </div>

              <div>
                <label htmlFor="mc-regime" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Policy Regime Shift
                </label>
                <select
                  id="mc-regime"
                  value={mcConfig.regime}
                  onChange={(e) => onChangeMcConfig({ regime: e.target.value as PolicyRegime })}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
                >
                  <option value="Hawkish">Hawkish (Gold headwind)</option>
                  <option value="Neutral">Neutral (Balanced)</option>
                  <option value="Dovish">Dovish (Gold tailwind)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-5 text-xs font-mono tabular-nums">
              <div className="bg-slate-50 rounded-lg p-3">
                <div className="font-sans text-slate-500">ADP Mean ± SD</div>
                <div className="text-sm font-semibold text-slate-900 mt-0.5">
                  {monteCarlo.adpMean}K ± {monteCarlo.adpStd}K
                </div>
              </div>
              <div className="bg-slate-50 rounded-lg p-3">
                <div className="font-sans text-slate-500">ADP 90% CI</div>
                <div className="text-sm font-semibold text-slate-900 mt-0.5">
                  [{monteCarlo.adpP05}K, {monteCarlo.adpP95}K]
                </div>
              </div>
              <div className="bg-slate-50 rounded-lg p-3">
                <div className="font-sans text-slate-500">XAU/USD Mean ± SD</div>
                <div className="text-sm font-semibold text-slate-900 mt-0.5">
                  {monteCarlo.goldMeanPct >= 0 ? '+' : ''}{monteCarlo.goldMeanPct}% ± {monteCarlo.goldStdPct}%
                </div>
              </div>
              <div className="bg-slate-50 rounded-lg p-3">
                <div className="font-sans text-slate-500">XAU/USD 90% CI</div>
                <div className="text-sm font-semibold text-slate-900 mt-0.5">
                  [{monteCarlo.goldP05Pct}%, {monteCarlo.goldP95Pct}%]
                </div>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-sm font-semibold text-slate-900 mb-4">
                Simulated ADP Employment Distribution (K)
              </h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monteCarlo.adpBins} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="range" tick={{ fontSize: 10, fill: '#64748B' }} interval={3} />
                    <YAxis tick={{ fontSize: 10.5, fill: '#64748B' }} />
                    <Tooltip formatter={(val: unknown) => [Number(val).toLocaleString(), 'Paths']} />
                    <Bar dataKey="count" fill="#0F2942" radius={[2, 2, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-sm font-semibold text-slate-900 mb-4">
                Simulated XAU/USD 24h Return Distribution (%)
              </h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monteCarlo.goldBins} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="range" tick={{ fontSize: 10, fill: '#64748B' }} interval={3} />
                    <YAxis tick={{ fontSize: 10.5, fill: '#64748B' }} />
                    <Tooltip formatter={(val: unknown) => [Number(val).toLocaleString(), 'Paths']} />
                    <Bar dataKey="count" fill="#B45309" radius={[2, 2, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* Tab 3: Scenarios & Backtest Validation */}
      {tab === 'scenarios' && (
        <div className="space-y-6">
          {/* Section 8: Scenarios A, B, C */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {scenarios.map((s) => {
              const badgeStyle =
                s.bias === 'Bullish'
                  ? 'text-[#0F766E] bg-[#F0FDFA] border-[#99F6E4]'
                  : s.bias === 'Bearish'
                  ? 'text-[#BE123C] bg-[#FFF1F2] border-[#FECDD3]'
                  : 'text-slate-700 bg-slate-50 border-slate-200';
              return (
                <div key={s.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-sm font-semibold text-slate-900">{s.title}</span>
                      <span className="font-mono tabular-nums text-xs font-semibold text-slate-800">{s.probability}%</span>
                    </div>
                    <div className="text-xs text-slate-500 mb-3">{s.condition}</div>
                    <p className="text-xs text-slate-600 leading-relaxed">{s.fedImpact}</p>
                  </div>

                  <div className="space-y-2.5 pt-3 border-t border-slate-100">
                    <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums">
                      <div>
                        <div className="font-sans text-[11px] text-slate-500">US 2Y</div>
                        <div className="font-semibold text-slate-900">
                          {s.yield2yBps >= 0 ? '+' : ''}{s.yield2yBps} bps
                        </div>
                      </div>
                      <div>
                        <div className="font-sans text-[11px] text-slate-500">DXY</div>
                        <div className="font-semibold text-slate-900">
                          {s.dxyPct >= 0 ? '+' : ''}{s.dxyPct}%
                        </div>
                      </div>
                      <div>
                        <div className="font-sans text-[11px] text-slate-500">XAU/USD</div>
                        <div className={`font-semibold ${s.goldPct >= 0 ? 'text-[#0F766E]' : 'text-[#BE123C]'}`}>
                          {s.goldPct >= 0 ? '+' : ''}{s.goldPct}%
                        </div>
                      </div>
                    </div>
                    <div className={`text-center py-1 text-xs font-semibold border rounded-md ${badgeStyle}`}>
                      XAU/USD {s.bias} Bias
                    </div>
                  </div>
                </div>
              );
            })}
          </section>

          {/* Section 10: Validation & Backtest Metrics */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Brier Score (lower better)</div>
              <div className="text-2xl font-mono font-semibold tabular-nums text-slate-900 mt-1">
                {validation.brierScore.toFixed(3)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Benchmark naive: 0.250</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">ROC-AUC</div>
              <div className="text-2xl font-mono font-semibold tabular-nums text-slate-900 mt-1">
                {validation.rocAuc.toFixed(3)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Random baseline: 0.500</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Directional Hit Rate</div>
              <div className="text-2xl font-mono font-semibold tabular-nums text-slate-900 mt-1">
                {validation.hitRate}%
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Log Loss: {validation.logLoss.toFixed(3)}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Validation Split</div>
              <div className="text-2xl font-mono font-semibold tabular-nums text-slate-900 mt-1">
                {validation.inSampleSize} / {validation.outOfSampleSize}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">In-sample / Out-of-sample (n={validation.sampleSize})</div>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-sm font-semibold text-slate-900 mb-1">
                Event Study Window Around ADP Release (XAU/USD Avg %)
              </h3>
              <p className="text-xs text-slate-500 mb-4">T−5 to T+5 cumulative gold return by scenario</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={validation.eventStudyWindow} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="day" tick={{ fontSize: 10.5, fill: '#64748B' }} />
                    <YAxis unit="%" tick={{ fontSize: 10.5, fill: '#64748B' }} />
                    <ReferenceLine y={0} stroke="#0F172A" strokeWidth={1} />
                    <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#CBD5E1', fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="weakAvg" name="Weak ADP" stroke="#0F766E" strokeWidth={2} dot={{ r: 2.5 }} isAnimationActive={false} />
                    <Line type="monotone" dataKey="inlineAvg" name="In-line" stroke="#64748B" strokeWidth={1.8} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
                    <Line type="monotone" dataKey="strongAvg" name="Strong ADP" stroke="#BE123C" strokeWidth={2} dot={{ r: 2.5 }} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-sm font-semibold text-slate-900 mb-1">
                Reliability &amp; Calibration Curve
              </h3>
              <p className="text-xs text-slate-500 mb-4">Predicted P(Gold Bullish) vs observed frequency</p>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={validation.calibrationBins} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="binLabel" tick={{ fontSize: 10.5, fill: '#64748B' }} />
                    <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 10.5, fill: '#64748B' }} />
                    <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#CBD5E1', fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="avgPredicted" name="Ideal / Avg Predicted" stroke="#94A3B8" strokeDasharray="4 4" strokeWidth={1.8} dot={false} isAnimationActive={false} />
                    <Line type="monotone" dataKey="observedFreq" name="Observed Frequency" stroke="#0F2942" strokeWidth={2.2} dot={{ r: 4 }} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Historical Release Audit Table */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 text-sm font-semibold text-slate-900">
              Backtest Event Log (Recent ADP Releases)
            </div>
            <div className="overflow-x-auto max-h-64 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                  <tr>
                    <th className="py-2 px-4">Date</th>
                    <th className="py-2 px-3 text-right">Actual</th>
                    <th className="py-2 px-3 text-right">Forecast</th>
                    <th className="py-2 px-3 text-right">Z-Score</th>
                    <th className="py-2 px-3 text-right">P(Bullish)</th>
                    <th className="py-2 px-4 text-right">Gold 24h</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {historicalEvents.slice().reverse().map((ev) => (
                    <tr key={ev.date} className="hover:bg-slate-50">
                      <td className="py-2 px-4 text-slate-700">{ev.date}</td>
                      <td className="py-2 px-3 text-right text-slate-900">{ev.actual}K</td>
                      <td className="py-2 px-3 text-right text-slate-500">{ev.forecast}K</td>
                      <td className="py-2 px-3 text-right">{ev.surpriseZ >= 0 ? '+' : ''}{ev.surpriseZ.toFixed(2)}</td>
                      <td className="py-2 px-3 text-right">{Math.round(ev.predictedProbBullish * 100)}%</td>
                      <td className={`py-2 px-4 text-right font-medium ${ev.goldReturn24hPct >= 0 ? 'text-[#0F766E]' : 'text-[#BE123C]'}`}>
                        {ev.goldReturn24hPct >= 0 ? '+' : ''}{ev.goldReturn24hPct.toFixed(2)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
