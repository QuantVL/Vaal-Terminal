import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AdpEventSetup,
  AdpForecastResult,
  CountryMacroRecord,
  EconomicIndicator,
  MacroContextState,
  MacroDecision,
  MarketProbabilities,
  MonteCarloResult,
  ScenarioCard,
  ValidationMetrics,
} from '../types/framework';
import { TechnicalConfluence } from './technicals';
import { buildCsvContent } from './parquetParser';

export function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<unknown>>) {
  const csv = buildCsvContent(headers, rows);
  downloadTextFile(filename, csv, 'text/csv;charset=utf-8;');
}

export interface PdfReportPayload {
  macroContext: MacroContextState;
  adpEvent: AdpEventSetup;
  lci: number;
  indicators: EconomicIndicator[];
  probabilities: MarketProbabilities;
  monteCarlo: MonteCarloResult;
  scenarios: ScenarioCard[];
  validation: ValidationMetrics;
  decision: MacroDecision;
  confluence: TechnicalConfluence;
  countries: CountryMacroRecord[];
  adpForecast?: AdpForecastResult;
  useForecastInQuant?: boolean;
  activeSymbol?: string;
}

/**
 * Normalizes Unicode math/typographic glyphs into clean ASCII characters so
 * jsPDF's built-in Helvetica (WinAnsi) never corrupts encoding or letter spacing.
 */
export function sanitizePdfText(value: unknown): string {
  const raw = String(value ?? '');
  return raw
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/[\u201C\u201D\u2033]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '|')
    .replace(/\u00B7/g, '|')
    .replace(/\u00A0/g, ' ')
    .replace(/\u00B1/g, '+/-')
    .replace(/\u2248/g, '~')
    .replace(/\u2260/g, '!=')
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u2197/g, 'up')
    .replace(/\u2198/g, 'down')
    .replace(/(\d)\u03C3/g, '$1 sigma')
    .replace(/\u03C3/g, 'sigma')
    .replace(/\u03BC/g, 'mu')
    .replace(/\u0394/g, 'Delta')
    .replace(/\u03B1/g, 'alpha')
    .replace(/\u03B2/g, 'beta')
    .replace(/\u00B2/g, '^2')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeRows(rows: Array<Array<unknown>>): string[][] {
  return rows.map((row) => row.map((cell) => sanitizePdfText(cell)));
}

export function exportResearchPdf(payload: PdfReportPayload) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 36;
  const contentWidth = pageWidth - margin * 2;
  const tableBottomMargin = 50;
  const generatedStamp = `${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`;

  // Header Banner (two crisp lines + right-aligned timestamp, guaranteed fit)
  doc.setFillColor(15, 41, 66);
  doc.rect(0, 0, pageWidth, 74, 'F');
  doc.setFillColor(180, 83, 9);
  doc.rect(0, 72, pageWidth, 2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('VAAL ADP TERMINAL', margin, 31);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(sanitizePdfText(`Generated ${generatedStamp}`), pageWidth - margin, 31, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(226, 232, 240);
  const assetLabel = payload.activeSymbol || 'XAU/USD';
  doc.text(
    sanitizePdfText(`ADP Quantitative Research Framework | Macro Assessment, ${assetLabel} Probability & Technical Report`),
    margin,
    52,
    { maxWidth: contentWidth }
  );

  let y = 96;

  // Executive Decision Summary (dynamically sized card with bias accent bar)
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text('Executive Decision: Macro Assessment & XAU/USD Bias', margin, y);
  y += 10;

  const biasRaw = payload.decision.bias.toLowerCase();
  const accentColor: [number, number, number] = biasRaw.includes('bull')
    ? [15, 118, 110]
    : biasRaw.includes('bear')
      ? [185, 28, 28]
      : [180, 83, 9];

  const cardTextWidth = contentWidth - 28;
  const headlineText = sanitizePdfText(
    `Bias: ${payload.decision.bias} (${payload.decision.conviction} Conviction) - ${payload.decision.headline}`
  );
  const rationaleText = sanitizePdfText(payload.decision.rationale);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  const headlineLines: string[] = doc.splitTextToSize(headlineText, cardTextWidth);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const rationaleLines: string[] = doc.splitTextToSize(rationaleText, cardTextWidth);

  const lineGapHeadline = 13;
  const lineGapRationale = 11.5;
  const cardHeight = 14 + headlineLines.length * lineGapHeadline + 5 + rationaleLines.length * lineGapRationale + 11;

  doc.setFillColor(246, 247, 249);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentWidth, cardHeight, 4, 4, 'FD');

  doc.setFillColor(accentColor[0], accentColor[1], accentColor[2]);
  doc.rect(margin, y + 1, 3.5, cardHeight - 2, 'F');

  let textY = y + 18;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(headlineLines, margin + 14, textY);
  textY += headlineLines.length * lineGapHeadline + 4;

  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(rationaleLines, margin + 14, textY);

  y += cardHeight + 16;

  // Summary Probabilities & Quantitative Metrics
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: tableBottomMargin },
    head: [['Metric', 'Value', 'Metric', 'Value']],
    body: sanitizeRows([
      ['ADP P(Strong)', `${payload.probabilities.adpStrong}%`, 'Gold P(Bullish)', `${payload.probabilities.goldBullish}%`],
      ['ADP P(In-line)', `${payload.probabilities.adpInline}%`, 'Gold P(Neutral)', `${payload.probabilities.goldNeutral}%`],
      ['ADP P(Weak)', `${payload.probabilities.adpWeak}%`, 'Gold P(Bearish)', `${payload.probabilities.goldBearish}%`],
      ['Labor Composite (LCI)', `${payload.lci >= 0 ? '+' : ''}${payload.lci.toFixed(2)} sigma`, 'Monte Carlo Paths', payload.monteCarlo.paths.toLocaleString()],
      ['Fed Funds Target', `${payload.macroContext.fedFundsLower.toFixed(2)}% - ${payload.macroContext.fedFundsUpper.toFixed(2)}%`, 'Jan 2027 Hike Pricing', `${payload.macroContext.jan2027HikeProb}%`],
      ['Brier Score / ROC-AUC', `${payload.validation.brierScore} / ${payload.validation.rocAuc}`, 'Technical Confluence', `${payload.confluence.confluenceStatus} ($${payload.confluence.lastPrice.toFixed(2)})`],
    ]),
    theme: 'grid',
    headStyles: { fillColor: [15, 41, 66], fontSize: 8.5, cellPadding: 4.5, halign: 'left' },
    styles: { fontSize: 8.2, cellPadding: 4, textColor: [30, 41, 59], lineColor: [226, 232, 240] },
    columnStyles: {
      0: { cellWidth: contentWidth * 0.27, fontStyle: 'bold' },
      1: { cellWidth: contentWidth * 0.23 },
      2: { cellWidth: contentWidth * 0.27, fontStyle: 'bold' },
      3: { cellWidth: contentWidth * 0.23 },
    },
  });

  // Scenario Matrix
  // @ts-expect-error jspdf-autotable attaches lastAutoTable
  y = (doc.lastAutoTable?.finalY ?? y + 120) + 18;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('Scenario Analysis (ADP Release Transmission)', margin, y);
  y += 7;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: tableBottomMargin },
    head: [['Scenario', 'Condition', 'Prob.', '2Y Yield', 'DXY', 'XAU/USD', 'Bias']],
    body: sanitizeRows(
      payload.scenarios.map((s) => [
        s.title,
        s.condition,
        `${s.probability}%`,
        `${s.yield2yBps >= 0 ? '+' : ''}${s.yield2yBps} bps`,
        `${s.dxyPct >= 0 ? '+' : ''}${s.dxyPct}%`,
        `${s.goldPct >= 0 ? '+' : ''}${s.goldPct}%`,
        s.bias,
      ])
    ),
    theme: 'striped',
    headStyles: { fillColor: [15, 41, 66], fontSize: 8, cellPadding: 4 },
    styles: { fontSize: 7.8, cellPadding: 3.8, textColor: [30, 41, 59] },
    columnStyles: {
      0: { cellWidth: 118, fontStyle: 'bold' },
      1: { cellWidth: 145 },
      2: { cellWidth: 44, halign: 'right' },
      3: { cellWidth: 56, halign: 'right' },
      4: { cellWidth: 48, halign: 'right' },
      5: { cellWidth: 54, halign: 'right' },
      6: { cellWidth: contentWidth - 465, halign: 'center' },
    },
  });

  // Indicator Snapshot
  // @ts-expect-error jspdf-autotable attaches lastAutoTable
  y = (doc.lastAutoTable?.finalY ?? y + 90) + 18;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('Macro & Market Data Inputs Snapshot', margin, y);
  y += 7;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, top: 38, bottom: tableBottomMargin },
    head: [['Category', 'Indicator', 'Latest', 'Forecast', 'Previous', 'Source']],
    body: sanitizeRows(
      payload.indicators.map((ind) => [
        ind.category.toUpperCase(),
        ind.name,
        `${ind.latestValue} ${ind.unit}`,
        `${ind.forecastValue} ${ind.unit}`,
        `${ind.previousValue} ${ind.unit}`,
        ind.sourceTag,
      ])
    ),
    theme: 'striped',
    headStyles: { fillColor: [71, 85, 105], fontSize: 7.8, cellPadding: 3.5 },
    styles: { fontSize: 7.2, cellPadding: 2.8, textColor: [30, 41, 59] },
    columnStyles: {
      0: { cellWidth: 66 },
      1: { cellWidth: 158 },
      2: { cellWidth: 74, halign: 'right' },
      3: { cellWidth: 74, halign: 'right' },
      4: { cellWidth: 74, halign: 'right' },
      5: { cellWidth: contentWidth - 446, halign: 'center' },
    },
  });

  // Page 2: Cross-Country Comparison & Technical Levels
  doc.addPage();
  y = 44;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Cross-Country Macroeconomic Comparison', margin, y);
  y += 10;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, top: 38, bottom: tableBottomMargin },
    head: [['Country', 'Policy Rate', 'Headline CPI', 'Real Rate', 'GDP Growth', 'Unemployment', 'Gold (t)', 'Stance']],
    body: sanitizeRows(
      payload.countries.map((c) => [
        c.name,
        `${c.policyRate.toFixed(2)}%`,
        `${c.headlineCpi.toFixed(2)}%`,
        `${c.realRate >= 0 ? '+' : ''}${c.realRate.toFixed(2)}%`,
        `${c.gdpGrowth.toFixed(2)}%`,
        `${c.unemployment.toFixed(1)}%`,
        `${c.goldReservesTonnes.toLocaleString()}`,
        c.centralBankStance,
      ])
    ),
    theme: 'grid',
    headStyles: { fillColor: [15, 41, 66], fontSize: 8, cellPadding: 4 },
    styles: { fontSize: 7.8, cellPadding: 4, textColor: [30, 41, 59], lineColor: [226, 232, 240] },
    columnStyles: {
      0: { cellWidth: 86, fontStyle: 'bold' },
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'center' },
    },
  });

  // @ts-expect-error jspdf-autotable attaches lastAutoTable
  y = (doc.lastAutoTable?.finalY ?? y + 180) + 24;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('XAU/USD Key Technical Levels & Confluence', margin, y);
  y += 8;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: tableBottomMargin },
    head: [['Resistance 2', 'Resistance 1', 'Pivot', 'Last Close', 'Support 1', 'Support 2', 'RSI (14)', 'ATR (14)']],
    body: sanitizeRows([[
      `$${payload.confluence.levels.resistance2.toFixed(2)}`,
      `$${payload.confluence.levels.resistance1.toFixed(2)}`,
      `$${payload.confluence.levels.pivot.toFixed(2)}`,
      `$${payload.confluence.lastPrice.toFixed(2)}`,
      `$${payload.confluence.levels.support1.toFixed(2)}`,
      `$${payload.confluence.levels.support2.toFixed(2)}`,
      payload.confluence.rsi14 !== null ? payload.confluence.rsi14.toFixed(1) : 'N/A',
      payload.confluence.atr14 !== null ? `$${payload.confluence.atr14.toFixed(2)}` : 'N/A',
    ]]),
    theme: 'grid',
    headStyles: { fillColor: [180, 83, 9], fontSize: 7.8, cellPadding: 4, halign: 'center' },
    styles: { fontSize: 8, cellPadding: 4.5, halign: 'center', textColor: [30, 41, 59], lineColor: [226, 232, 240] },
  });

  // Optional ADP Nowcasting & Forecasting Page
  if (payload.adpForecast) {
    const fc = payload.adpForecast;
    doc.addPage();
    let fy = 44;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('ADP Nowcasting & Multi-Step Forecasting Engine', margin, fy);
    fy += 14;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      sanitizePdfText(
        `Target Release: ${fc.releaseTarget} | Quant Feed: ${payload.useForecastInQuant ? 'Connected (Forecast-Driven)' : 'Manual ADP Input'} | FRED Live Series: ${fc.liveSeriesCount}/${fc.totalSeriesCount}`
      ),
      margin,
      fy
    );
    fy += 12;

    autoTable(doc, {
      startY: fy,
      margin: { left: margin, right: margin, bottom: tableBottomMargin },
      head: [['Nowcast Metric', 'Value', 'Walk-Forward Metric', 'Value']],
      body: sanitizeRows([
        ['RidgeCV Nowcast (MoM)', `${fc.nowcast.ridgeMom.toFixed(1)}K`, 'Ensemble RMSE (OOS)', `${fc.evaluation.ensembleRmse.toFixed(2)}K`],
        ['DFM + Kalman Nowcast (MoM)', `${fc.nowcast.dfmKalmanMom.toFixed(1)}K`, 'Ridge RMSE / DFM RMSE', `${fc.evaluation.ridgeRmse.toFixed(2)}K / ${fc.evaluation.dfmRmse.toFixed(2)}K`],
        ['Ensemble Nowcast (MoM)', `${fc.nowcast.ensembleMom.toFixed(1)}K`, 'Ensemble MAE / R2', `${fc.evaluation.ensembleMae.toFixed(2)}K / ${fc.evaluation.ensembleR2.toFixed(3)}`],
        ['Market Consensus', `${fc.nowcast.marketConsensus.toFixed(1)}K`, 'BVAR 1-Step RMSE', `${fc.evaluation.bvarRmse.toFixed(2)}K`],
        ['Surprise Z_gap', `${fc.nowcast.zGap >= 0 ? '+' : ''}${fc.nowcast.zGap.toFixed(2)} sigma`, 'Ridge Optimal Alpha', `${fc.selectedRidgeAlpha}`],
        ['Signal Classification', fc.nowcast.signal, 'Historical Error Std', `${fc.nowcast.histErrorStd.toFixed(1)}K`],
      ]),
      theme: 'grid',
      headStyles: { fillColor: [15, 41, 66], fontSize: 8.2, cellPadding: 4 },
      styles: { fontSize: 8, cellPadding: 4, textColor: [30, 41, 59], lineColor: [226, 232, 240] },
      columnStyles: {
        0: { cellWidth: contentWidth * 0.29, fontStyle: 'bold' },
        1: { cellWidth: contentWidth * 0.21 },
        2: { cellWidth: contentWidth * 0.29, fontStyle: 'bold' },
        3: { cellWidth: contentWidth * 0.21 },
      },
    });

    // @ts-expect-error jspdf-autotable attaches lastAutoTable
    fy = (doc.lastAutoTable?.finalY ?? fy + 120) + 18;
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('Multi-Step Forecast Horizons (Direct Ridge + BVAR Minnesota Prior)', margin, fy);
    fy += 8;

    autoTable(doc, {
      startY: fy,
      margin: { left: margin, right: margin, bottom: tableBottomMargin },
      head: [['Horizon', 'Target Month', 'Direct Ridge', 'BVAR', 'Median', 'P10', 'P90', 'OOS RMSE']],
      body: sanitizeRows(
        fc.horizons.map((h) => [
          h.label,
          h.targetMonth,
          `${h.directRidgeMom.toFixed(1)}K`,
          `${h.bvarMom.toFixed(1)}K`,
          `${h.median.toFixed(1)}K`,
          `${h.p10.toFixed(1)}K`,
          `${h.p90.toFixed(1)}K`,
          `${h.oosRmse.toFixed(1)}K`,
        ])
      ),
      theme: 'striped',
      headStyles: { fillColor: [180, 83, 9], fontSize: 8, cellPadding: 4 },
      styles: { fontSize: 7.8, cellPadding: 3.8, textColor: [30, 41, 59] },
      columnStyles: {
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right', fontStyle: 'bold' },
        5: { halign: 'right' },
        6: { halign: 'right' },
        7: { halign: 'right' },
      },
    });

    // @ts-expect-error jspdf-autotable attaches lastAutoTable
    fy = (doc.lastAutoTable?.finalY ?? fy + 90) + 18;
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('Feature Engineering Snapshot (Anti Look-Ahead 36m Rolling Z-Score)', margin, fy);
    fy += 8;

    autoTable(doc, {
      startY: fy,
      margin: { left: margin, right: margin, top: 38, bottom: tableBottomMargin },
      head: [['Series ID', 'Indicator', 'Role', 'Transform', 'Latest Raw', 'Rolling Z', 'Ridge Coef', 'Source']],
      body: sanitizeRows(
        fc.features.map((f) => [
          f.id,
          f.shortLabel,
          f.role,
          f.transform,
          `${f.latestRaw}`,
          `${f.rollingZ >= 0 ? '+' : ''}${f.rollingZ.toFixed(2)}`,
          `${f.ridgeCoef >= 0 ? '+' : ''}${f.ridgeCoef.toFixed(2)}`,
          f.sourceTag,
        ])
      ),
      theme: 'striped',
      headStyles: { fillColor: [71, 85, 105], fontSize: 7.5, cellPadding: 3.5 },
      styles: { fontSize: 7.1, cellPadding: 3, textColor: [30, 41, 59] },
      columnStyles: {
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
      },
    });
  }

  // Stamp clean footer & page numbering on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.5);
    doc.line(margin, pageHeight - 36, pageWidth - margin, pageHeight - 36);

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      sanitizePdfText(
        'Disclaimer: Educational research framework - not a trading signal. ADP weekly employment change is not official NFP and should not be treated as a perfect predictor.'
      ),
      margin,
      pageHeight - 23,
      { maxWidth: contentWidth - 75 }
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 23, { align: 'right' });
  }

  doc.save(`VaalADPTerminal_ADP_Macro_XAUUSD_Report_${new Date().toISOString().slice(0, 10)}.pdf`);
}

/** Export ADP Forecast & Signal results to CSV */
export function exportAdpForecastCsv(forecast: AdpForecastResult) {
  const rows: Array<Array<unknown>> = [
    ['Nowcast', 'Target Release', forecast.releaseTarget, '', ''],
    ['Nowcast', 'RidgeCV MoM', forecast.nowcast.ridgeMom, 'K', 'Nowcast'],
    ['Nowcast', 'DFM + Kalman MoM', forecast.nowcast.dfmKalmanMom, 'K', 'Nowcast'],
    ['Nowcast', 'Ensemble MoM', forecast.nowcast.ensembleMom, 'K', 'Nowcast'],
    ['Nowcast', 'Market Consensus', forecast.nowcast.marketConsensus, 'K', 'Input'],
    ['Nowcast', 'Historical Error Std', forecast.nowcast.histErrorStd, 'K', 'Walk-Forward'],
    ['Nowcast', 'Surprise Z_gap', forecast.nowcast.zGap, 'sigma', forecast.nowcast.signal],
    ['Evaluation', 'Ensemble RMSE', forecast.evaluation.ensembleRmse, 'K', `n=${forecast.evaluation.evalSampleSize}`],
    ['Evaluation', 'Ensemble MAE', forecast.evaluation.ensembleMae, 'K', `n=${forecast.evaluation.evalSampleSize}`],
    ['Evaluation', 'Ensemble R2', forecast.evaluation.ensembleR2, 'ratio', `n=${forecast.evaluation.evalSampleSize}`],
    ['Evaluation', 'BVAR RMSE', forecast.evaluation.bvarRmse, 'K', 'Tail'],
    ...forecast.horizons.map((h) => [
      `Forecast ${h.label}`,
      h.targetMonth,
      h.median,
      'K',
      `Ridge=${h.directRidgeMom}K | BVAR=${h.bvarMom}K | P10=${h.p10}K | P90=${h.p90}K | RMSE=${h.oosRmse}K`,
    ]),
    ...forecast.features.map((f) => [
      'Feature',
      `${f.id} (${f.shortLabel})`,
      f.latestRaw,
      f.transform,
      `Z=${f.rollingZ} | Coef=${f.ridgeCoef} | ${f.sourceTag}`,
    ]),
  ];
  downloadCsv(
    `VaalADPTerminal_ADP_Forecast_${forecast.releaseTarget}.csv`,
    ['Section', 'Metric', 'Value', 'Unit_Or_Transform', 'Notes'],
    rows
  );
}

/** Export unified snapshot of ALL engines into a single structured CSV */
export function exportUnifiedAllEnginesCsv(payload: PdfReportPayload) {
  const rows: Array<Array<unknown>> = [
    ['Executive Decision', 'XAU/USD Macro Bias', payload.decision.bias, '', `${payload.decision.conviction} Conviction`],
    ['Executive Decision', 'Headline', payload.decision.headline, '', payload.decision.dominantDriver],
    ['Executive Decision', 'Expected IQR 24h', `${payload.decision.expectedRangePct[0]} to ${payload.decision.expectedRangePct[1]}`, '%', payload.decision.timestamp],
    ['Macro & Fed', 'Fed Funds Range', `${payload.macroContext.fedFundsLower.toFixed(2)} - ${payload.macroContext.fedFundsUpper.toFixed(2)}`, '%', `Hike Jan2027: ${payload.macroContext.jan2027HikeProb}%`],
    ['Macro & Fed', 'Core PCE / Unemployment', `${payload.macroContext.corePceCurrent}% / ${payload.macroContext.unemploymentCurrent}%`, '%', `Target ${payload.macroContext.inflationTarget}% / NAIRU ${payload.macroContext.nairu}%`],
  ];

  if (payload.adpForecast) {
    const fc = payload.adpForecast;
    rows.push(
      ['ADP Forecast', 'Ensemble Nowcast', fc.nowcast.ensembleMom, 'K', `Ridge=${fc.nowcast.ridgeMom}K | DFM=${fc.nowcast.dfmKalmanMom}K | UsedInQuant=${payload.useForecastInQuant ? 'Yes' : 'No'}`],
      ['ADP Forecast', 'Market Consensus', fc.nowcast.marketConsensus, 'K', `Z_gap=${fc.nowcast.zGap} sigma | Signal=${fc.nowcast.signal}`],
      ['ADP Forecast', 'Walk-Forward RMSE / R2', `${fc.evaluation.ensembleRmse}K / ${fc.evaluation.ensembleR2}`, 'K/ratio', `BVAR RMSE=${fc.evaluation.bvarRmse}K | Alpha=${fc.selectedRidgeAlpha}`],
      ...fc.horizons.map((h) => ['ADP Forecast', `Horizon ${h.label} (${h.targetMonth})`, h.median, 'K', `P10=${h.p10}K | P90=${h.p90}K | Direct=${h.directRidgeMom}K | BVAR=${h.bvarMom}K`])
    );
  }

  rows.push(
    ['Quant Engine', 'Labor Composite Index (LCI)', payload.lci, 'sigma', `ADP Actual=${payload.adpEvent.actualChange}K | Consensus=${payload.adpEvent.forecastChange}K`],
    ['Quant Engine', 'ADP Probabilities (S/I/W)', `${payload.probabilities.adpStrong} / ${payload.probabilities.adpInline} / ${payload.probabilities.adpWeak}`, '%', `Paths=${payload.monteCarlo.paths}`],
    ['Quant Engine', 'Gold Probabilities (Bull/Neut/Bear)', `${payload.probabilities.goldBullish} / ${payload.probabilities.goldNeutral} / ${payload.probabilities.goldBearish}`, '%', ''],
    ['Monte Carlo', 'ADP Mean +/- SD', `${payload.monteCarlo.adpMean} +/- ${payload.monteCarlo.adpStd}`, 'K', `90% CI [${payload.monteCarlo.adpP05}, ${payload.monteCarlo.adpP95}]`],
    ['Monte Carlo', 'XAU/USD Mean +/- SD', `${payload.monteCarlo.goldMeanPct} +/- ${payload.monteCarlo.goldStdPct}`, '%', `90% CI [${payload.monteCarlo.goldP05Pct}%, ${payload.monteCarlo.goldP95Pct}%]`],
    ...payload.scenarios.map((s) => ['Scenario', s.title, `${s.probability}%`, s.bias, `2Y=${s.yield2yBps}bps | DXY=${s.dxyPct}% | Gold=${s.goldPct}%`]),
    ['Validation', 'Brier / ROC-AUC / LogLoss / HitRate', `${payload.validation.brierScore} / ${payload.validation.rocAuc} / ${payload.validation.logLoss} / ${payload.validation.hitRate}%`, '', `In=${payload.validation.inSampleSize} Out=${payload.validation.outOfSampleSize}`],
    ['XAU/USD Technical', 'Last Close / Tech Bias', payload.confluence.lastPrice, 'USD', `${payload.confluence.technicalBias} | Confluence=${payload.confluence.confluenceStatus}`],
    ['XAU/USD Technical', 'Pivot / S1 / S2 / R1 / R2', `${payload.confluence.levels.pivot} / ${payload.confluence.levels.support1} / ${payload.confluence.levels.support2} / ${payload.confluence.levels.resistance1} / ${payload.confluence.levels.resistance2}`, 'USD', `RSI=${payload.confluence.rsi14 ?? 'N/A'} | ATR=${payload.confluence.atr14 ?? 'N/A'}`],
    ...payload.indicators.map((i) => ['Indicator', i.name, i.latestValue, i.unit, `Consensus=${i.forecastValue} | Prev=${i.previousValue} | ${i.sourceTag}`]),
    ...payload.countries.map((c) => ['Country Macro', c.name, c.policyRate, '% policy rate', `CPI=${c.headlineCpi}% | Real=${c.realRate}% | GDP=${c.gdpGrowth}% | Gold=${c.goldReservesTonnes}t | ${c.centralBankStance}`])
  );

  downloadCsv(
    `VaalADPTerminal_All_Engines_Analysis_${new Date().toISOString().slice(0, 10)}.csv`,
    ['Engine', 'Metric', 'Value', 'Unit', 'Context'],
    rows
  );
}
