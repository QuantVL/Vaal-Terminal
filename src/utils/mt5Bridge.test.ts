import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MQL5_LONG_MIN_STR,
  computeCalendarSurprise,
  computeSpreadPoints,
  filterCalendarEvents,
  mergeTickStream,
  normalizeMql5Importance,
  unscaleMql5Value,
} from './mt5Bridge.ts';
import type { MqlCalendarEventItem } from '../types/framework.ts';

test('unscaleMql5Value scales integer values by 1e6 and maps LONG_MIN sentinel to null', () => {
  assert.equal(unscaleMql5Value(158000000), 158);
  assert.equal(unscaleMql5Value(2742500), 2.7425);
  assert.equal(unscaleMql5Value(MQL5_LONG_MIN_STR), null);
  assert.equal(unscaleMql5Value(-9223372036854775808), null);
  assert.equal(unscaleMql5Value(null), null);
  assert.equal(unscaleMql5Value(''), null);
});

test('normalizeMql5Importance handles numeric and string enums cleanly', () => {
  assert.equal(normalizeMql5Importance(3), 'HIGH');
  assert.equal(normalizeMql5Importance('CALENDAR_IMPORTANCE_MODERATE'), 'MODERATE');
  assert.equal(normalizeMql5Importance('low'), 'LOW');
  assert.equal(normalizeMql5Importance(0), 'NONE');
});

test('computeSpreadPoints computes broker spread in points accurately', () => {
  assert.equal(computeSpreadPoints(2742.5, 2742.72, 2), 22);
  assert.equal(computeSpreadPoints(1.0845, 1.08462, 5), 12);
});

test('mergeTickStream deduplicates, sorts chronologically, and caps buffer length', () => {
  const merged = mergeTickStream(
    [
      { timeMs: 1000, timeIso: '2026-12-22T00:00:01Z', bid: 10, ask: 11, last: 10.5, volume: 2, flags: 6 },
      { timeMs: 3000, timeIso: '2026-12-22T00:00:03Z', bid: 10.2, ask: 11.2, last: 10.7, volume: 4, flags: 6 },
    ],
    [
      { timeMs: 1000, timeIso: '2026-12-22T00:00:01Z', bid: 10, ask: 11, last: 10.5, volume: 2, flags: 6 },
      { timeMs: 2000, timeIso: '2026-12-22T00:00:02Z', bid: 10.1, ask: 11.1, last: 10.6, volume: 1, flags: 6 },
    ],
    2
  );
  assert.equal(merged.length, 2);
  assert.equal(merged[0].timeMs, 2000);
  assert.equal(merged[1].timeMs, 3000);
});

test('computeCalendarSurprise and filterCalendarEvents filter accurately', () => {
  assert.equal(computeCalendarSurprise(184, 142), 42);
  assert.equal(computeCalendarSurprise(null, 142), null);

  const sample: MqlCalendarEventItem[] = [
    {
      eventId: '840030016',
      name: 'Nonfarm Payrolls',
      countryCode: 'US',
      currency: 'USD',
      importance: 'HIGH',
      sector: 'Jobs',
      eventCode: 'nonfarm-payrolls',
      valueId: '101',
      releaseTime: '2026-12-04T13:30:00Z',
      actual: 192,
      forecast: 170,
      previous: 164,
      revisedPrevious: 168,
      unit: 'K',
      multiplier: '',
      history: [],
      snapshotAt: '2026-12-22T06:00:00Z',
      source: 'Calibrated Preview',
    },
    {
      eventId: '999010007',
      name: 'ECB Interest Rate Decision',
      countryCode: 'EU',
      currency: 'EUR',
      importance: 'HIGH',
      sector: 'Money',
      eventCode: 'ecb-rate',
      valueId: '102',
      releaseTime: '2026-12-28T13:15:00Z',
      actual: null,
      forecast: 2.75,
      previous: 2.75,
      revisedPrevious: null,
      unit: '%',
      multiplier: '',
      history: [],
      snapshotAt: '2026-12-22T06:00:00Z',
      source: 'Calibrated Preview',
    },
  ];

  assert.equal(
    filterCalendarEvents(sample, { currency: 'USD', importance: 'HIGH', status: 'RELEASED', query: 'payroll' }).length,
    1
  );
  assert.equal(
    filterCalendarEvents(sample, { currency: 'ALL', importance: 'ALL', status: 'UPCOMING', query: '' })[0].eventId,
    '999010007'
  );
});
