import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCsvContent,
  escapeCsvCell,
  normalizeOhlcvRows,
  parseXauusdCsvText,
  parseXauusdParquetBuffer,
} from './parquetParser';

test('normalizeOhlcvRows handles mixed column names and bigint timestamps', () => {
  const result = normalizeOhlcvRows([
    { timestamp: 1766188800000n, Open: '2730.5', High: 2745, Low: 2722, Close: 2740.25, Vol: 12000 },
    { timestamp: 1766275200000n, Open: 2740, High: 2750, Low: 2735, Close: 2742.5, Vol: 14500 },
  ]);
  assert.equal(result.candles.length, 2);
  assert.equal(result.detectedMap.close, 'Close');
  assert.equal(result.candles[1].close, 2742.5);
  assert.equal(result.candles[0].volume, 12000);
});

test('parseXauusdCsvText parses valid OHLCV csv text', () => {
  const csv = [
    'date,open,high,low,close,volume',
    '2026-12-18,2720,2738,2715,2735.5,112000',
    '2026-12-21,2735.5,2748,2731,2742.5,124500',
  ].join('\n');
  const parsed = parseXauusdCsvText(csv);
  assert.equal(parsed.candles.length, 2);
  assert.equal(parsed.candles[0].time, '2026-12-18');
  assert.equal(parsed.candles[1].close, 2742.5);
});

test('parseXauusdParquetBuffer rejects non-Parquet magic bytes cleanly', async () => {
  const bad = new TextEncoder().encode('not-a-parquet-file').buffer;
  await assert.rejects(() => parseXauusdParquetBuffer(bad), /Invalid Parquet signature/);
});

test('escapeCsvCell neutralizes spreadsheet formula injection', () => {
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell(-12.5), '-12.5');
  assert.equal(escapeCsvCell('Gold, Spot'), '"Gold, Spot"');
  const out = buildCsvContent(['Name', 'Value'], [['XAU', 2742.5]]);
  assert.equal(out, 'Name,Value\nXAU,2742.5');
});
