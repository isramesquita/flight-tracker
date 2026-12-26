import test from 'node:test';
import assert from 'node:assert/strict';

import {
  filterNewAlerts,
  pruneHistory,
  formatTelegramMessage,
} from '../lib/notify.mjs';

test('filterNewAlerts deduplicates ±2 days unless price drops >= 10%', () => {
  const today = '2026-12-21';
  const notified = [
    {
      alertId: 'londres',
      origin: 'PRG',
      destination: 'LTN',
      returnOrigin: 'LTN',
      returnDestination: 'PRG',
      departureDate: '2027-01-15',
      total: 100,
      sentAt: '2026-12-20',
    },
  ];

  // Ida 1 dia antes e preço €95 (só -5%) -> suprimido
  const r1 = filterNewAlerts({
    candidates: [
      {
        alertId: 'londres',
        origin: 'PRG',
        destination: 'LTN',
        returnOrigin: 'LTN',
        returnDestination: 'PRG',
        departureDate: '2027-01-14',
        total: 95,
      },
    ],
    notified,
    today,
  });
  assert.equal(r1.fresh.length, 0);
  assert.equal(r1.skipped.length, 1);

  // Ida 1 dia antes e preço €89 (-11%) -> liberado
  const r2 = filterNewAlerts({
    candidates: [
      {
        alertId: 'londres',
        origin: 'PRG',
        destination: 'LTN',
        returnOrigin: 'LTN',
        returnDestination: 'PRG',
        departureDate: '2027-01-14',
        total: 89,
      },
    ],
    notified,
    today,
  });
  assert.equal(r2.fresh.length, 1);

  // Ida 5 dias depois -> janela diferente, liberado mesmo com preço igual
  const r3 = filterNewAlerts({
    candidates: [
      {
        alertId: 'londres',
        origin: 'PRG',
        destination: 'LTN',
        returnOrigin: 'LTN',
        returnDestination: 'PRG',
        departureDate: '2027-01-21',
        total: 100,
      },
    ],
    notified,
    today,
  });
  assert.equal(r3.fresh.length, 1);

  // Outro aeroporto de Londres (LGW em vez de LTN) na mesma janela ±2d e preço similar -> suprimido como LON
  const r4 = filterNewAlerts({
    candidates: [
      {
        alertId: 'londres',
        origin: 'PRG',
        destination: 'LGW',
        returnOrigin: 'LGW',
        returnDestination: 'PRG',
        departureDate: '2027-01-16',
        total: 96,
      },
    ],
    notified,
    today,
  });
  assert.equal(r4.fresh.length, 0);
  assert.equal(r4.skipped.length, 1);
});

test('filterNewAlerts handles explore 30-day rule and 10% drop', () => {
  const today = '2026-12-21';
  const notified = [
    {
      alertId: 'explorar',
      cityDestination: 'MXP',
      total: 50,
      sentAt: '2026-12-10',
    },
  ];

  const same = filterNewAlerts({
    candidates: [{ alertId: 'explorar', cityDestination: 'MXP', total: 48 }],
    notified,
    today,
    isExplore: true,
  });
  assert.equal(same.fresh.length, 0);

  const drop = filterNewAlerts({
    candidates: [{ alertId: 'explorar', cityDestination: 'MXP', total: 44 }],
    notified,
    today,
    isExplore: true,
  });
  assert.equal(drop.fresh.length, 1);
});

test('formatTelegramMessage renders separate legs with 2 booking links and warnings', () => {
  const msg = formatTelegramMessage({
    findings: [
      {
        alert: { name: 'Portugal', type: 'curta', ceiling: 100 },
        reason: 'ceiling',
        offer: {
          bookingType: 'separate',
          isOpenJaw: true,
          origin: 'PRG',
          destination: 'OPO',
          returnOrigin: 'LIS',
          returnDestination: 'BUD',
          departureDate: '2027-01-14',
          returnDate: '2027-01-17',
          departureAt: '2027-01-14T19:20:00+01:00',
          returnAt: '2027-01-17T16:10:00+00:00',
          airline: 'FR + W6',
          transfers: 0,
          flightPrice: 50,
          groundCost: 25,
          total: 75,
          outbound: { price: 26, transfers: 0, url: 'https://example.com/out' },
          return: { price: 24, transfers: 0, url: 'https://example.com/ret' },
        },
        extras: [],
      },
    ],
  });

  assert.match(msg, /ida\+volta separadas/);
  assert.match(msg, /PRG→OPO \/ LIS→BUD/);
  assert.match(msg, /2 reservas independentes/);
  assert.match(msg, /Reservar ida \(€26\)/);
  assert.match(msg, /Reservar volta \(€24\)/);
  assert.match(msg, /bagagem/);
});

test('pruneHistory keeps only last 180 days', () => {
  const out = pruneHistory(
    {
      daily: {
        portugal: [
          { date: '2026-01-01', price: 90 },
          { date: '2026-12-20', price: 85 },
        ],
      },
      findings: [{ date: '2026-01-01' }, { date: '2026-12-20' }],
    },
    '2026-12-21',
    180
  );
  assert.equal(out.daily.portugal.length, 1);
  assert.equal(out.daily.portugal[0].date, '2026-12-20');
  assert.equal(out.findings.length, 1);
});
