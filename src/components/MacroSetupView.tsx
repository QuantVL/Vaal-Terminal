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
  AdpEventSetup,
  GrowthRegimeLabel,
  HistoricalReleaseEvent,
  LaborRegimeLabel,
  Language,
  MacroContextState,
  MacroRegimeLabel,
} from '../types/framework';
import { computeSurprise, computeTaylorFedRate, computeZScore } from '../utils/quantEngine';

interface MacroSetupViewProps {
  lang: Language;
  macroContext: MacroContextState;
  adpEvent: AdpEventSetup;
  historicalEvents: HistoricalReleaseEvent[];
  onChangeMacro: (patch: Partial<MacroContextState>) => void;
  onChangeAdp: (patch: Partial<AdpEventSetup>) => void;
}

export function MacroSetupView({
  lang,
  macroContext,
  adpEvent,
  historicalEvents,
  onChangeMacro,
  onChangeAdp,
}: MacroSetupViewProps) {
  const isId = lang === 'id';
  const surprise = computeSurprise(adpEvent.actualChange, adpEvent.forecastChange);
  const zScore = computeZScore(adpEvent.actualChange, adpEvent.forecastChange, adpEvent.surpriseSigma);
  const taylor = computeTaylorFedRate(macroContext);

  const surpriseChartData = historicalEvents.slice(-12).map((e) => ({
    date: e.date.slice(5),
    surprise: e.actual - e.forecast,
    z: e.surpriseZ,
  }));

  return (
    <div className="space-y-6">
      {/* Section 1: Macro Context */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="mb-5">
          <h2 className="text-lg font-semibold text-slate-900">
            1. Macro Context: Fed &amp; Market Pricing
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isId
              ? 'Sesuaikan rezim inflasi, pertumbuhan, tenaga kerja, dan ekspektasi suku bunga The Fed.'
              : 'Configure the baseline inflation, growth, labor regime, and Federal Reserve market pricing.'}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div>
            <label htmlFor="inflation-regime" className="block text-xs font-medium text-slate-700 mb-1.5">
              Inflation Regime
            </label>
            <select
              id="inflation-regime"
              value={macroContext.inflationStatus}
              onChange={(e) => onChangeMacro({ inflationStatus: e.target.value as MacroRegimeLabel })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
            >
              <option value="Elevated">Elevated (Core above target)</option>
              <option value="Moderating">Moderating (Gradual disinflation)</option>
              <option value="Anchored">Anchored (At ~2% target)</option>
            </select>
          </div>

          <div>
            <label htmlFor="growth-regime" className="block text-xs font-medium text-slate-700 mb-1.5">
              Growth Regime
            </label>
            <select
              id="growth-regime"
              value={macroContext.growthStatus}
              onChange={(e) => onChangeMacro({ growthStatus: e.target.value as GrowthRegimeLabel })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
            >
              <option value="Resilient">Resilient</option>
              <option value="Soft Landing">Soft Landing</option>
              <option value="Slowing">Slowing</option>
            </select>
          </div>

          <div>
            <label htmlFor="labor-regime" className="block text-xs font-medium text-slate-700 mb-1.5">
              Labor Regime
            </label>
            <select
              id="labor-regime"
              value={macroContext.laborStatus}
              onChange={(e) => onChangeMacro({ laborStatus: e.target.value as LaborRegimeLabel })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
            >
              <option value="Hot">Hot / Tight</option>
              <option value="Relatively Stable">Relatively Stable</option>
              <option value="Cooling">Cooling</option>
            </select>
          </div>
        </div>

        <div className="mt-5 pt-5 border-t border-slate-100 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <label htmlFor="fed-lower" className="font-medium text-slate-700">Fed Funds Lower Bound</label>
              <span className="font-mono tabular-nums text-slate-900">{macroContext.fedFundsLower.toFixed(2)}%</span>
            </div>
            <input
              id="fed-lower"
              type="range"
              min={2.0}
              max={6.0}
              step={0.25}
              value={macroContext.fedFundsLower}
              onChange={(e) => {
                const v = Number(e.target.value);
                onChangeMacro({ fedFundsLower: v, fedFundsUpper: Number((v + 0.25).toFixed(2)) });
              }}
              className="w-full accent-[#0F2942]"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <label htmlFor="hike-prob" className="font-medium text-slate-700">Market Pricing: +25 bps Jan 2027</label>
              <span className="font-mono tabular-nums text-slate-900">{macroContext.jan2027HikeProb}%</span>
            </div>
            <input
              id="hike-prob"
              type="range"
              min={0}
              max={100}
              step={1}
              value={macroContext.jan2027HikeProb}
              onChange={(e) => onChangeMacro({ jan2027HikeProb: Number(e.target.value) })}
              className="w-full accent-[#B45309]"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <label htmlFor="core-pce-slider" className="font-medium text-slate-700">Current Core PCE (YoY)</label>
              <span className="font-mono tabular-nums text-slate-900">{macroContext.corePceCurrent.toFixed(2)}%</span>
            </div>
            <input
              id="core-pce-slider"
              type="range"
              min={1.4}
              max={5.0}
              step={0.05}
              value={macroContext.corePceCurrent}
              onChange={(e) => onChangeMacro({ corePceCurrent: Number(e.target.value) })}
              className="w-full accent-[#0F2942]"
            />
          </div>
        </div>
      </section>

      {/* Section 3: ADP Event Setup */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">3. ADP Event Setup</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {isId
                ? 'Ukur kejutan (surprise) tenaga kerja terhadap ekspektasi konsensus.'
                : 'Measure private-sector labor surprise versus policy expectations.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="adp-actual" className="block text-xs font-medium text-slate-700 mb-1">Actual ADP (K)</label>
              <input
                id="adp-actual"
                type="number"
                value={adpEvent.actualChange}
                onChange={(e) => onChangeAdp({ actualChange: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
              />
            </div>
            <div>
              <label htmlFor="adp-forecast" className="block text-xs font-medium text-slate-700 mb-1">Consensus Forecast (K)</label>
              <input
                id="adp-forecast"
                type="number"
                value={adpEvent.forecastChange}
                onChange={(e) => onChangeAdp({ forecastChange: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
              />
            </div>
            <div>
              <label htmlFor="adp-revision" className="block text-xs font-medium text-slate-700 mb-1">Prior Revision (K)</label>
              <input
                id="adp-revision"
                type="number"
                value={adpEvent.priorRevision}
                onChange={(e) => onChangeAdp({ priorRevision: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
              />
            </div>
            <div>
              <label htmlFor="adp-sigma" className="block text-xs font-medium text-slate-700 mb-1">Surprise Volatility σ (K)</label>
              <input
                id="adp-sigma"
                type="number"
                min={5}
                max={120}
                value={adpEvent.surpriseSigma}
                onChange={(e) => onChangeAdp({ surpriseSigma: Math.max(5, Number(e.target.value) || 28) })}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2942]/20"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-100 text-xs">
            <div className="bg-slate-50 rounded-lg p-3">
              <div className="text-slate-500">Surprise (S_t)</div>
              <div className="text-lg font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                {surprise >= 0 ? '+' : ''}{surprise}K
              </div>
            </div>
            <div className="bg-slate-50 rounded-lg p-3">
              <div className="text-slate-500">Z-Score (Z_t)</div>
              <div className="text-lg font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                {zScore >= 0 ? '+' : ''}{zScore.toFixed(2)}σ
              </div>
            </div>
            <div className="bg-slate-50 rounded-lg p-3">
              <div className="text-slate-500">4-Week MA</div>
              <div className="text-lg font-mono font-semibold tabular-nums text-slate-900 mt-0.5">
                {adpEvent.fourWeekMA}K
              </div>
            </div>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <h3 className="text-sm font-semibold text-slate-900 mb-1">
            Historical ADP Surprise (Actual − Forecast, K)
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            {isId ? '12 rilis historis terakhir' : 'Last 12 historical weekly releases'}
          </p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={surpriseChartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <ReferenceLine y={0} stroke="#0F172A" strokeWidth={1} />
                <Tooltip
                  contentStyle={{ borderRadius: 8, borderColor: '#CBD5E1', fontSize: 12 }}
                  formatter={(value: unknown) => [`${Number(value) >= 0 ? '+' : ''}${Number(value)}K`, 'Surprise']}
                />
                <Bar dataKey="surprise" fill="#0F2942" radius={[3, 3, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Section 4: Fed Policy Outlook (Taylor Rule Reaction Function) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2 mb-5">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              4. Fed Policy Outlook &amp; Reaction Function
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              R_t = ρ·R_(t-1) + (1−ρ)·[r* + π + 0.5(π − π*) + 0.5(u* − u)]
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-600">
            Taylor Implied: <strong className="text-slate-900">{taylor.inertiaAdjustedRate.toFixed(2)}%</strong> · Gap:{' '}
            <strong className={taylor.policyGapBps > 0 ? 'text-[#BE123C]' : 'text-[#0F766E]'}>
              {taylor.policyGapBps >= 0 ? '+' : ''}{taylor.policyGapBps} bps
            </strong>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="neutral-rate" className="text-slate-700">Neutral Rate (r*)</label>
                <span className="font-mono tabular-nums">{macroContext.neutralRate.toFixed(2)}%</span>
              </div>
              <input
                id="neutral-rate"
                type="range"
                min={2.0}
                max={4.2}
                step={0.1}
                value={macroContext.neutralRate}
                onChange={(e) => onChangeMacro({ neutralRate: Number(e.target.value) })}
                className="w-full accent-[#0F2942]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="unemp-rate" className="text-slate-700">Unemployment Rate (u)</label>
                <span className="font-mono tabular-nums">{macroContext.unemploymentCurrent.toFixed(1)}%</span>
              </div>
              <input
                id="unemp-rate"
                type="range"
                min={3.2}
                max={6.5}
                step={0.1}
                value={macroContext.unemploymentCurrent}
                onChange={(e) => onChangeMacro({ unemploymentCurrent: Number(e.target.value) })}
                className="w-full accent-[#0F2942]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="policy-inertia" className="text-slate-700">Policy Inertia (ρ)</label>
                <span className="font-mono tabular-nums">{macroContext.policyInertia.toFixed(2)}</span>
              </div>
              <input
                id="policy-inertia"
                type="range"
                min={0.1}
                max={0.9}
                step={0.05}
                value={macroContext.policyInertia}
                onChange={(e) => onChangeMacro({ policyInertia: Number(e.target.value) })}
                className="w-full accent-[#B45309]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 text-xs font-mono tabular-nums">
              <div className="border border-slate-200 rounded-lg p-3">
                <div className="text-slate-500">Inflation Gap</div>
                <div className="text-sm font-semibold text-slate-900 mt-0.5">
                  {taylor.inflationGap >= 0 ? '+' : ''}{taylor.inflationGap.toFixed(2)}%
                </div>
              </div>
              <div className="border border-slate-200 rounded-lg p-3">
                <div className="text-slate-500">Labor Slack</div>
                <div className="text-sm font-semibold text-slate-900 mt-0.5">
                  {taylor.laborSlack >= 0 ? '+' : ''}{taylor.laborSlack.toFixed(2)}%
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-2 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={taylor.projectedPath} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="meeting" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11, fill: '#64748B' }} unit="%" />
                <Tooltip contentStyle={{ borderRadius: 8, borderColor: '#CBD5E1', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="implied" name="Taylor Reaction Path" stroke="#0F2942" strokeWidth={2.2} dot={{ r: 3 }} isAnimationActive={false} />
                <Line type="monotone" dataKey="marketPriced" name="Market Priced (FedWatch)" stroke="#B45309" strokeWidth={2.2} strokeDasharray="5 4" dot={{ r: 3 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>
    </div>
  );
}
