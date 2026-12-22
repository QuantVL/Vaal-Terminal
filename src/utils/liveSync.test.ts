import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyImfDataMapperToCountries,
  transformObservationsForIndicator,
} from './liveSync.ts';
import { INITIAL_COUNTRIES } from '../data/seedData.ts';

test('transformObservationsForIndicator scales ICSA and JOLTS properly', () => {
  const icsa = transformObservationsForIndicator('initial_claims', 'FRED', [
    { date: '2026-12-05', value: 195000 },
    { date: '2026-12-12', value: 181000 },
  ]);
  assert.deepEqual(icsa, [
    { date: '2026-12-05', value: 195 },
    { date: '2026-12-12', value: 181 },
  ]);

  const jolts = transformObservationsForIndicator('jolts', 'BLS', [
    { date: '2026-10-01', value: 7739 },
  ]);
  assert.deepEqual(jolts, [{ date: '2026-10-01', value: 7.74 }]);
});

test('transformObservationsForIndicator computes MoM diff from ADPMNUSNERSA persons', () => {
  const adp = transformObservationsForIndicator('adp_weekly', 'FRED', [
    { date: '2026-10-01', value: 132952000 },
    { date: '2026-11-01', value: 133028000 },
  ]);
  assert.deepEqual(adp, [{ date: '2026-11-01', value: 76 }]);
});

test('transformObservationsForIndicator computes YoY% for PCEPI and QoQ annualized for GDPC1', () => {
  const monthly = Array.from({ length: 13 }, (_, idx) => ({
    date: `2025-${String((idx % 12) + 1).padStart(2, '0')}-01`,
    value: idx === 0 ? 100 : idx === 12 ? 102.6 : 101,
  }));
  monthly[12].date = '2026-01-01';
  const yoy = transformObservationsForIndicator('headline_pce', 'FRED', monthly);
  assert.equal(yoy.length, 1);
  assert.equal(yoy[0].value, 2.6);

  const gdp = transformObservationsForIndicator('gdp', 'FRED', [
    { date: '2026-04-01', value: 100 },
    { date: '2026-07-01', value: 101 },
  ]);
  assert.equal(gdp.length, 1);
  assert.equal(gdp[0].value, 4.06);
});

test('applyImfDataMapperToCountries maps EURO to EUR and recomputes realRate', () => {
  const { updated, updatedCount } = applyImfDataMapperToCountries(INITIAL_COUNTRIES, {
    PCPIPCH: {
      USA: { '2026': 3.1 },
      EURO: { '2026': 2.0 },
    },
    NGDP_RPCH: {
      EURO: { '2026': 1.4 },
    },
    LUR: {
      USA: { '2026': 4.3 },
    },
    GGXWDG_NGDP: {
      USA: { '2026': 126.8 },
    },
  });

  assert.equal(updatedCount, 2);
  const usa = updated.find((c) => c.iso3 === 'USA')!;
  const eur = updated.find((c) => c.iso3 === 'EUR')!;
  assert.equal(usa.source, 'IMF Live');
  assert.equal(usa.headlineCpi, 3.1);
  assert.equal(usa.realRate, Number((usa.policyRate - 3.1).toFixed(2)));
  assert.equal(usa.unemployment, 4.3);
  assert.equal(usa.debtToGdp, 126.8);
  assert.equal(eur.source, 'IMF Live');
  assert.equal(eur.headlineCpi, 2.0);
  assert.equal(eur.gdpGrowth, 1.4);
});
