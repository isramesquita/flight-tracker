import test from 'node:test';
import assert from 'node:assert/strict';

import {
  addDays,
  diffNights,
  getWeekday,
  getHourFromIso,
  listDatesInRange,
  listMonthsInRange,
  getViennaToday,
} from '../lib/date.mjs';
import { getQueryPeriods, scanAlert } from '../index.mjs';
import {
  buildAirportsMap,
  computeGroundCost,
  computeMedian,
  isDeal,
} from '../lib/pricing.mjs';
import {
  filterLeg,
  filterRoundtrip,
  buildSeparateOffers,
  rankAlertOffers,
} from '../lib/matcher.mjs';

const airportsMap = buildAirportsMap([
  { code: 'VIE', name: 'Viena', cost: 0 },
  { code: 'BTS', name: 'Bratislava', cost: 20 },
  { code: 'PRG', name: 'Praga', cost: 20 },
  { code: 'BUD', name: 'Budapeste', cost: 30 },
  { code: 'MUC', name: 'Munique', cost: 50 },
  { code: 'LIS', name: 'Lisboa', cost: 120 },
  { code: 'OPO', name: 'Porto', cost: 120 },
]);

test('date helpers handle Vienna DST transition safely', () => {
  // 2027-03-28 é troca de horário de verão na Europa
  assert.equal(diffNights('2027-03-27', '2027-03-29'), 2);
  assert.equal(addDays('2027-03-27', 3), '2027-03-30');
  assert.equal(getWeekday('2027-02-11'), 4); // quinta-feira
  assert.equal(getWeekday('2027-02-14'), 0); // domingo
  assert.equal(getHourFromIso('2027-02-11T17:30:00+01:00'), 17);
  assert.equal(getHourFromIso('2027-02-11'), null);
  assert.deepEqual(listMonthsInRange('2026-12-21', '2027-02-15'), [
    '2026-12',
    '2027-01',
    '2027-02',
  ]);
  assert.deepEqual(listDatesInRange('2027-02-10', '2027-02-11'), [
    '2027-02-10',
    '2027-02-11',
  ]);
  assert.deepEqual(getQueryPeriods('2027-02-14', '2027-02-16'), [
    '2027-02-14',
    '2027-02-15',
    '2027-02-16',
  ]);
  assert.deepEqual(getQueryPeriods('2027-02-01', '2027-03-15'), [
    '2027-02',
    '2027-03',
  ]);
  assert.match(getViennaToday(new Date('2026-12-21T23:30:00Z')), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(getViennaToday(new Date('2026-12-21T23:30:00Z')), '2026-12-22');
});

test('computeGroundCost handles roundtrip, separate and open-jaw', () => {
  const alertOrigem = { costMode: 'origem' };
  const alertDestino = { costMode: 'destino' };
  const alertNenhum = { costMode: 'nenhum' };

  assert.deepEqual(
    computeGroundCost({
      alert: alertOrigem,
      airportsMap,
      bookingType: 'roundtrip',
      outOrigin: 'PRG',
      outDest: 'OPO',
    }),
    { total: 20, outCost: 20, retCost: 0 }
  );

  // Mesmo aeroporto em pernas separadas = mesmo total do ida+volta
  assert.deepEqual(
    computeGroundCost({
      alert: alertOrigem,
      airportsMap,
      bookingType: 'separate',
      outOrigin: 'PRG',
      outDest: 'OPO',
      retOrigin: 'OPO',
      retDest: 'PRG',
    }),
    { total: 20, outCost: 10, retCost: 10 }
  );

  // Open-jaw PRG -> OPO / LIS -> BUD = PRG/2 (10) + BUD/2 (15) = 25
  assert.deepEqual(
    computeGroundCost({
      alert: alertOrigem,
      airportsMap,
      bookingType: 'separate',
      outOrigin: 'PRG',
      outDest: 'OPO',
      retOrigin: 'LIS',
      retDest: 'BUD',
    }),
    { total: 25, outCost: 10, retCost: 15 }
  );

  // Modo destino (Portugal a Viena)
  assert.deepEqual(
    computeGroundCost({
      alert: alertDestino,
      airportsMap,
      bookingType: 'roundtrip',
      outOrigin: 'LIS',
      outDest: 'BUD',
    }),
    { total: 30, outCost: 30, retCost: 0 }
  );

  // Aeroporto desconhecido = custo 0
  assert.deepEqual(
    computeGroundCost({
      alert: alertDestino,
      airportsMap,
      bookingType: 'roundtrip',
      outOrigin: 'LIS',
      outDest: 'BRQ',
    }),
    { total: 0, outCost: 0, retCost: 0 }
  );

  // Modo nenhum = 0
  assert.deepEqual(
    computeGroundCost({
      alert: alertNenhum,
      airportsMap,
      bookingType: 'separate',
      outOrigin: 'MUC',
      outDest: 'LIS',
      retOrigin: 'OPO',
      retDest: 'BUD',
    }),
    { total: 0, outCost: 0, retCost: 0 }
  );
});

test('isDeal evaluates ceiling and 80% median with at least 7 distinct days', () => {
  assert.deepEqual(
    isDeal({
      candidateTotal: 95,
      ceiling: 100,
      dailyPricesLast30: [120, 125],
    }),
    { isDeal: true, reason: 'ceiling', median: 122.5 }
  );

  // Acima do teto, mas 7+ dias e <= 80% da mediana (150 * 0.8 = 120)
  assert.deepEqual(
    isDeal({
      candidateTotal: 118,
      ceiling: 100,
      dailyPricesLast30: [150, 150, 145, 160, 150, 148, 152],
    }),
    { isDeal: true, reason: 'median', median: 150 }
  );

  // Menos de 7 dias não dispara por mediana
  assert.deepEqual(
    isDeal({
      candidateTotal: 118,
      ceiling: 100,
      dailyPricesLast30: [150, 150, 150, 150, 150, 150],
    }),
    { isDeal: false, reason: null, median: 150 }
  );

  assert.equal(computeMedian([]), null);
  assert.equal(computeMedian([10, 30, 20]), 20);
});

test('filters reject STN, honor curta weekday/hour/nights, and allow evento dates', () => {
  const today = '2026-12-21';
  const londonAlert = {
    id: 'londres',
    type: 'curta',
    origins: ['VIE', 'PRG'],
    destinations: ['LHR', 'LGW', 'LTN', 'LCY'],
    nightsFrom: 2,
    nightsTo: 5,
    windowMode: 'dias',
    winFrom: 4,
    winTo: 120,
    costMode: 'origem',
    tripMode: 'both',
    allowOpenJaw: true,
    ceiling: 150,
  };

  // Rejeita STN mesmo se chegou de consulta agregada
  assert.equal(
    filterRoundtrip(
      {
        origin: 'VIE',
        destination: 'STN',
        departureAt: '2027-01-14T18:30:00+01:00',
        returnAt: '2027-01-17T14:00:00+00:00',
        transfers: 0,
        returnTransfers: 0,
      },
      londonAlert,
      today
    ),
    false
  );

  // Aceita quinta 18:30 → domingo (3 noites) em LTN
  assert.equal(
    filterRoundtrip(
      {
        origin: 'PRG',
        destination: 'LTN',
        departureAt: '2027-01-14T18:30:00+01:00',
        returnAt: '2027-01-17T14:00:00+00:00',
        transfers: 0,
        returnTransfers: 0,
      },
      londonAlert,
      today
    ),
    true
  );

  // Rejeita quinta às 10:00 (< 17h)
  assert.equal(
    filterLeg(
      {
        origin: 'PRG',
        destination: 'LTN',
        departureAt: '2027-01-14T10:00:00+01:00',
        transfers: 0,
      },
      londonAlert,
      today,
      'out'
    ),
    false
  );

  const eventAlert = {
    id: 'hyroxbasel',
    type: 'evento',
    origins: ['BUD', 'VIE'],
    destinations: ['BSL'],
    windowMode: 'datas',
    dateFrom: '2027-02-10',
    dateTo: '2027-02-11',
    retFrom: '2027-02-14',
    retTo: '2027-02-16',
    costMode: 'origem',
    tripMode: 'both',
    allowOpenJaw: true,
    ceiling: 120,
  };

  // Evento aceita qualquer dia e horário (quarta 06:45)
  assert.equal(
    filterRoundtrip(
      {
        origin: 'BUD',
        destination: 'BSL',
        departureAt: '2027-02-11T06:45:00+01:00',
        returnAt: '2027-02-15T14:50:00+01:00',
        transfers: 0,
        returnTransfers: 0,
      },
      eventAlert,
      today
    ),
    true
  );
});

test('buildSeparateOffers crosses one-way legs and respects allowOpenJaw', () => {
  const alert = {
    id: 'portugal',
    type: 'curta',
    origins: ['VIE', 'PRG', 'BUD'],
    destinations: ['OPO', 'LIS'],
    nightsFrom: 2,
    nightsTo: 5,
    windowMode: 'dias',
    winFrom: 4,
    winTo: 120,
    costMode: 'origem',
    tripMode: 'both',
    allowOpenJaw: true,
    ceiling: 100,
  };

  const outLegs = [
    {
      origin: 'PRG',
      destination: 'OPO',
      departureAt: '2027-01-14T19:00:00+01:00',
      price: 25,
      airline: 'FR',
      transfers: 0,
      url: 'https://aviasales.com/out1',
    },
    {
      origin: 'VIE',
      destination: 'OPO',
      departureAt: '2027-01-14T20:00:00+01:00',
      price: 40,
      airline: 'W6',
      transfers: 0,
      url: 'https://aviasales.com/out2',
    },
  ];

  const retLegs = [
    {
      origin: 'LIS',
      destination: 'BUD',
      departureAt: '2027-01-17T15:00:00+00:00',
      price: 20,
      airline: 'FR',
      transfers: 0,
      url: 'https://aviasales.com/ret1',
    },
    {
      origin: 'OPO',
      destination: 'VIE',
      departureAt: '2027-01-17T16:00:00+00:00',
      price: 38,
      airline: 'FR',
      transfers: 0,
      url: 'https://aviasales.com/ret2',
    },
  ];

  const openJawOffers = buildSeparateOffers({ outLegs, retLegs, alert, airportsMap });
  assert.ok(openJawOffers.length >= 2);
  // Mais barato open-jaw: PRG→OPO (25) + LIS→BUD (20) + desloc (10+15=25) = 70
  assert.equal(openJawOffers[0].bookingType, 'separate');
  assert.equal(openJawOffers[0].total, 70);
  assert.equal(openJawOffers[0].groundCost, 25);
  assert.equal(openJawOffers[0].isOpenJaw, true);
  assert.equal(openJawOffers[0].outbound.url, 'https://aviasales.com/out1');
  assert.equal(openJawOffers[0].return.url, 'https://aviasales.com/ret1');

  // Sem open-jaw: só VIE→OPO + OPO→VIE = 40 + 38 + 0 = 78
  const noOpenJaw = buildSeparateOffers({
    outLegs,
    retLegs,
    alert: { ...alert, allowOpenJaw: false },
    airportsMap,
  });
  assert.equal(noOpenJaw.length, 1);
  assert.equal(noOpenJaw[0].total, 78);
  assert.equal(noOpenJaw[0].isOpenJaw, false);

  const ranked = rankAlertOffers({
    roundtripOffers: [{ bookingType: 'roundtrip', total: 85, origin: 'VIE', destination: 'OPO', departureDate: '2027-01-14', returnDate: '2027-01-17' }],
    separateOffers: openJawOffers,
    alert,
  });
  assert.equal(ranked[0].total, 70);
  assert.equal(ranked[0].bookingType, 'separate');
});

test('scanAlert queries exact event dates and falls back from BSL to EAP when empty', async () => {
  const calls = [];
  const fakeApi = {
    async fetchPricesForDates(params) {
      calls.push(params);
      if (params.oneWay && params.origin === 'BUD' && params.destination === 'EAP' && params.departureAt === '2027-02-11') {
        return [
          {
            origin: 'BUD',
            destination: 'BSL',
            departureAt: '2027-02-11T06:45:00+01:00',
            price: 28,
            airline: 'W6',
            transfers: 0,
            url: 'https://aviasales.com/out-basel',
          },
        ];
      }
      if (params.oneWay && params.origin === 'EAP' && params.destination === 'BUD' && params.departureAt === '2027-02-15') {
        return [
          {
            origin: 'BSL',
            destination: 'BUD',
            departureAt: '2027-02-15T18:40:00+01:00',
            price: 28,
            airline: 'U2',
            transfers: 0,
            url: 'https://aviasales.com/ret-basel',
          },
        ];
      }
      return [];
    },
    async fetchGroupedPrices() {
      return [];
    },
    async fetchExplorePrices() {
      return [];
    },
  };

  const eventAlert = {
    id: 'hyroxbasel',
    name: 'HYROX Basel',
    type: 'evento',
    origins: ['BUD'],
    destinations: ['BSL'],
    windowMode: 'datas',
    dateFrom: '2027-02-10',
    dateTo: '2027-02-11',
    retFrom: '2027-02-14',
    retTo: '2027-02-16',
    costMode: 'origem',
    tripMode: 'both',
    allowOpenJaw: true,
    ceiling: 120,
  };

  const res = await scanAlert({
    alert: eventAlert,
    api: fakeApi,
    airportsMap,
    today: '2026-12-26',
    history: { daily: {}, findings: [] },
  });

  assert.ok(calls.some((c) => c.departureAt === '2027-02-10' && c.destination === 'BSL'));
  assert.ok(calls.some((c) => c.departureAt === '2027-02-11' && c.destination === 'EAP'));
  assert.equal(res.status, 'ok');
  assert.equal(res.best?.total, 86); // 28 + 28 + 30 (BUD)
  assert.equal(res.best?.bookingType, 'separate');
});
