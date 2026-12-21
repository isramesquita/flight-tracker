import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildAffiliateUrl,
  normalizeOffer,
  fetchPricesForDates,
  fetchExplorePrices,
} from '../lib/travelpayouts.mjs';

test('buildAffiliateUrl preserves path and attaches marker once', () => {
  assert.equal(
    buildAffiliateUrl('/search/VIE1401OPO17011', '123456'),
    'https://www.aviasales.com/search/VIE1401OPO17011?marker=123456'
  );
  assert.equal(
    buildAffiliateUrl('https://www.aviasales.com/search/abc?marker=999', '123456'),
    'https://www.aviasales.com/search/abc?marker=999'
  );
});

test('normalizeOffer drops expired offers and STN airport', () => {
  const now = new Date('2026-12-21T12:00:00Z');
  assert.equal(
    normalizeOffer(
      {
        origin_airport: 'VIE',
        destination_airport: 'OPO',
        departure_at: '2027-01-14T18:00:00+01:00',
        return_at: '2027-01-17T14:00:00+00:00',
        price: 80,
        expires_at: '2026-12-20T00:00:00Z',
        link: '/search/expired',
      },
      { now }
    ),
    null
  );

  assert.equal(
    normalizeOffer(
      {
        origin_airport: 'PRG',
        destination_airport: 'STN',
        departure_at: '2027-01-14T18:00:00+01:00',
        return_at: '2027-01-17T14:00:00+00:00',
        price: 45,
        link: '/search/stn',
      },
      { now }
    ),
    null
  );

  const ok = normalizeOffer(
    {
      origin_airport: 'PRG',
      destination_airport: 'OPO',
      departure_at: '2027-01-14T19:00:00+01:00',
      price: 25,
      airline: 'FR',
      transfers: 0,
      link: '/search/ok',
    },
    { tripType: 'oneway', marker: '777', now }
  );
  assert.equal(ok.origin, 'PRG');
  assert.equal(ok.destination, 'OPO');
  assert.equal(ok.price, 25);
  assert.equal(ok.url, 'https://www.aviasales.com/search/ok?marker=777');
});

test('fetchPricesForDates sends headers and query params properly', async () => {
  let seenUrl = '';
  let seenHeaders = null;
  const fakeFetch = async (url, init) => {
    seenUrl = url;
    seenHeaders = init.headers;
    return {
      ok: true,
      async json() {
        return {
          data: [
            {
              origin_airport: 'VIE',
              destination_airport: 'OPO',
              departure_at: '2027-01-14T19:00:00+01:00',
              price: 42,
              airline: 'FR',
              transfers: 0,
              link: '/search/1',
            },
          ],
        };
      },
    };
  };

  const results = await fetchPricesForDates(
    { origin: 'VIE', destination: 'OPO', departureAt: '2027-01', oneWay: true },
    { token: 'tok-test', marker: 'mk-1', fetchImpl: fakeFetch }
  );

  assert.match(seenUrl, /\/aviasales\/v3\/prices_for_dates\?/);
  assert.match(seenUrl, /one_way=true/);
  assert.match(seenUrl, /currency=eur/);
  assert.equal(seenHeaders['X-Access-Token'], 'tok-test');
  assert.match(seenHeaders['Accept-Encoding'], /gzip/);
  assert.equal(results.length, 1);
});

test('fetchExplorePrices falls back to v2/prices/latest when v3 fails', async () => {
  const calls = [];
  const fakeFetch = async (url) => {
    calls.push(url);
    if (url.includes('/v3/prices_for_dates')) {
      return { ok: false, status: 400, async json() { return {}; } };
    }
    return {
      ok: true,
      async json() {
        return {
          data: [
            {
              origin: 'VIE',
              destination: 'MXP',
              depart_date: '2027-01-14',
              return_date: '2027-01-17',
              value: 39,
              number_of_changes: 0,
              gate: 'Ryanair',
            },
          ],
        };
      },
    };
  };

  const results = await fetchExplorePrices(
    { origin: 'VIE' },
    { token: 'tok', marker: 'mk', fetchImpl: fakeFetch }
  );
  assert.equal(calls.length, 2);
  assert.match(calls[1], /\/v2\/prices\/latest/);
  assert.equal(results.length, 1);
  assert.equal(results[0].destination, 'MXP');
  assert.equal(results[0].price, 39);
});
