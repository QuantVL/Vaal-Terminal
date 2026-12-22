import { Language, NavSection } from '../types/framework';

export const UI_COPY: Record<
  Language,
  {
    brand: string;
    subtitle: string;
    startAnalysis: string;
    runningAnalysis: string;
    exportCsv: string;
    exportPdf: string;
    disclaimer: string;
    nav: Record<NavSection, string>;
  }
> = {
  id: {
    brand: 'Vaal ADP Terminal',
    subtitle: 'ADP Quantitative Research Framework',
    startAnalysis: 'Start Analysis',
    runningAnalysis: 'Menganalisis…',
    exportCsv: 'Export CSV',
    exportPdf: 'Export PDF',
    disclaimer:
      'Framework riset edukatif — bukan sinyal trading. Perubahan tenaga kerja mingguan ADP tidak sama dengan NFP resmi dan tidak boleh diperlakukan sebagai prediktor sempurna.',
    nav: {
      dashboard: 'Dashboard & Ringkasan',
      macro: 'Konteks Makro & Fed',
      indicators: 'Indikator & Grafik',
      forecast: 'ADP Forecasting',
      engine: 'Quant Engine & Simulasi',
      assets: 'Assets',
      calendar: 'Economic Calendar & Data',
      compare: 'Perbandingan Negara',
      results: 'Hasil Analisa',
      apis: 'Sumber Data & API',
    },
  },
  en: {
    brand: 'Vaal ADP Terminal',
    subtitle: 'ADP Quantitative Research Framework',
    startAnalysis: 'Start Analysis',
    runningAnalysis: 'Analyzing…',
    exportCsv: 'Export CSV',
    exportPdf: 'Export PDF',
    disclaimer:
      'Educational research framework — not a trading signal. ADP weekly employment change is not the same as official NFP and should not be treated as a perfect predictor.',
    nav: {
      dashboard: 'Dashboard Overview',
      macro: 'Macro Context & Fed',
      indicators: 'Indicators & Charts',
      forecast: 'ADP Forecasting',
      engine: 'Quant Engine & Sim',
      assets: 'Assets',
      calendar: 'Economic Calendar & Data',
      compare: 'Country Comparison',
      results: 'Analysis Results',
      apis: 'API & Data Sources',
    },
  },
};
