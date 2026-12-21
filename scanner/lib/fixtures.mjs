import { addDays, getViennaToday } from './date.mjs';

/**
 * Cliente simulado para --mock (sem gastar rede nem precisar de token).
 * Inclui um caso de combinação só-ida + só-volta (open-jaw) mais barata que ida+volta!
 */
export function createMockApi({ now = new Date() } = {}) {
  const today = getViennaToday(now);

  function nextThursday(offsetDays = 20) {
    let d = addDays(today, offsetDays);
    for (let i = 0; i < 7; i += 1) {
      const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
      if (wd === 4) return d;
      d = addDays(d, 1);
    }
    return d;
  }

  const thu1 = nextThursday(20);
  const sun1 = addDays(thu1, 3);
  const thu2 = addDays(thu1, 14);
  const mon2 = addDays(thu2, 4);
  const thu3 = addDays(thu1, 28);
  const sun3 = addDays(thu3, 3);

  const mockUrl = (slug) => `https://www.aviasales.com/search/${slug}?mock=1`;

  return {
    async fetchPricesForDates({ origin, destination, oneWay }) {
      if (oneWay) {
        // Ida & volta separadas para Portugal (PRG->OPO €26 + LIS->BUD €24 + desloc €25 = €75)
        if (origin === 'PRG' && destination === 'OPO') {
          return [
            {
              origin: 'PRG',
              destination: 'OPO',
              departureAt: `${thu1}T19:20:00+01:00`,
              price: 26,
              airline: 'FR',
              transfers: 0,
              url: mockUrl('PRG-OPO-oneway'),
            },
          ];
        }
        if (origin === 'LIS' && destination === 'BUD') {
          return [
            {
              origin: 'LIS',
              destination: 'BUD',
              departureAt: `${sun1}T16:10:00+00:00`,
              price: 24,
              airline: 'W6',
              transfers: 0,
              url: mockUrl('LIS-BUD-oneway'),
            },
          ];
        }
        if (origin === 'VIE' && destination === 'OPO') {
          return [
            {
              origin: 'VIE',
              destination: 'OPO',
              departureAt: `${thu2}T18:15:00+01:00`,
              price: 54,
              airline: 'FR',
              transfers: 0,
              url: mockUrl('VIE-OPO-oneway'),
            },
          ];
        }
        if (origin === 'OPO' && destination === 'VIE') {
          return [
            {
              origin: 'OPO',
              destination: 'VIE',
              departureAt: `${mon2}T13:40:00+00:00`,
              price: 52,
              airline: 'FR',
              transfers: 0,
              url: mockUrl('OPO-VIE-oneway'),
            },
          ];
        }
        if (origin === 'BUD' && destination === 'BSL') {
          return [
            {
              origin: 'BUD',
              destination: 'BSL',
              departureAt: '2027-02-11T06:45:00+01:00',
              price: 34,
              airline: 'W6',
              transfers: 0,
              url: mockUrl('BUD-BSL-oneway'),
            },
          ];
        }
        if (origin === 'BSL' && destination === 'BUD') {
          return [
            {
              origin: 'BSL',
              destination: 'BUD',
              departureAt: '2027-02-15T14:50:00+01:00',
              price: 32,
              airline: 'W6',
              transfers: 0,
              url: mockUrl('BSL-BUD-oneway'),
            },
          ];
        }
        return [];
      }

      // Roundtrip
      if (origin === 'VIE' && destination === 'OPO') {
        return [
          {
            origin: 'VIE',
            destination: 'OPO',
            departureAt: `${thu1}T20:10:00+01:00`,
            returnAt: `${sun1}T15:30:00+00:00`,
            price: 108,
            airline: 'FR',
            transfers: 0,
            returnTransfers: 0,
            url: mockUrl('VIE-OPO-rt'),
          },
        ];
      }
      if (origin === 'PRG' && destination === 'LTN') {
        return [
          {
            origin: 'PRG',
            destination: 'LTN',
            departureAt: `${thu2}T17:45:00+01:00`,
            returnAt: `${mon2}T13:20:00+00:00`,
            price: 68,
            airline: 'W9',
            transfers: 0,
            returnTransfers: 0,
            url: mockUrl('PRG-LTN-rt'),
          },
          {
            origin: 'PRG',
            destination: 'LTN',
            departureAt: `${thu3}T18:10:00+01:00`,
            returnAt: `${sun3}T19:00:00+00:00`,
            price: 76,
            airline: 'W9',
            transfers: 0,
            returnTransfers: 0,
            url: mockUrl('PRG-LTN-rt2'),
          },
        ];
      }
      if (origin === 'BUD' && destination === 'BSL') {
        return [
          {
            origin: 'BUD',
            destination: 'BSL',
            departureAt: '2027-02-11T06:45:00+01:00',
            returnAt: '2027-02-15T14:50:00+01:00',
            price: 69,
            airline: 'W6',
            transfers: 0,
            returnTransfers: 0,
            url: mockUrl('BUD-BSL-rt'),
          },
        ];
      }
      if (origin === 'LIS' && destination === 'BUD') {
        return [
          {
            origin: 'LIS',
            destination: 'BUD',
            departureAt: `${addDays(today, 2)}T19:40:00+00:00`,
            returnAt: `${addDays(today, 5)}T16:00:00+01:00`,
            price: 132,
            airline: 'W6',
            transfers: 0,
            returnTransfers: 0,
            url: mockUrl('LIS-BUD-rt'),
          },
        ];
      }
      if (origin === 'VIE' && destination === 'RIO') {
        return [
          {
            origin: 'VIE',
            destination: 'GIG',
            departureAt: `${addDays(today, 90)}T10:15:00+01:00`,
            returnAt: `${addDays(today, 108)}T21:10:00-03:00`,
            price: 845,
            airline: 'TP',
            transfers: 1,
            returnTransfers: 1,
            url: mockUrl('VIE-GIG-rt'),
          },
        ];
      }
      if (origin === 'VIE' && destination === 'AKL') {
        return [
          {
            origin: 'VIE',
            destination: 'AKL',
            departureAt: `${addDays(today, 120)}T15:30:00+02:00`,
            returnAt: `${addDays(today, 134)}T21:00:00+12:00`,
            price: 1180,
            airline: 'EK',
            transfers: 1,
            returnTransfers: 1,
            url: mockUrl('VIE-AKL-rt'),
          },
        ];
      }
      return [];
    },

    async fetchGroupedPrices({ origin, destination }) {
      if (destination === 'RIO') {
        return [
          { month: '2027-02', price: 960, airline: 'TP', transfers: 1, origin, destination: 'GIG', departureAt: '2027-02-12', returnAt: '2027-02-28', url: mockUrl('rio-feb') },
          { month: '2027-03', price: 890, airline: 'TP', transfers: 1, origin, destination: 'GIG', departureAt: '2027-03-10', returnAt: '2027-03-27', url: mockUrl('rio-mar') },
          { month: '2027-04', price: 845, airline: 'TP', transfers: 1, origin, destination: 'GIG', departureAt: '2027-04-08', returnAt: '2027-04-25', url: mockUrl('rio-apr') },
          { month: '2027-05', price: 870, airline: 'IB', transfers: 1, origin, destination: 'GIG', departureAt: '2027-05-06', returnAt: '2027-05-23', url: mockUrl('rio-may') },
          { month: '2027-06', price: 990, airline: 'LH', transfers: 1, origin, destination: 'GIG', departureAt: '2027-06-11', returnAt: '2027-06-28', url: mockUrl('rio-jun') },
        ];
      }
      if (destination === 'AKL') {
        return [
          { month: '2027-02', price: 1420, airline: 'EK', transfers: 1, origin, destination: 'AKL', departureAt: '2027-02-14', returnAt: '2027-02-28', url: mockUrl('akl-feb') },
          { month: '2027-03', price: 1290, airline: 'QR', transfers: 1, origin, destination: 'AKL', departureAt: '2027-03-15', returnAt: '2027-03-30', url: mockUrl('akl-mar') },
          { month: '2027-04', price: 1180, airline: 'EK', transfers: 1, origin, destination: 'AKL', departureAt: '2027-04-12', returnAt: '2027-04-26', url: mockUrl('akl-apr') },
          { month: '2027-05', price: 1220, airline: 'TK', transfers: 1, origin, destination: 'AKL', departureAt: '2027-05-10', returnAt: '2027-05-25', url: mockUrl('akl-may') },
        ];
      }
      return [];
    },

    async fetchExplorePrices({ origin }) {
      if (origin === 'VIE') {
        return [
          {
            origin: 'VIE',
            destination: 'MXP',
            cityDestination: 'MIL',
            departureAt: `${thu1}T18:20:00+01:00`,
            returnAt: `${sun1}T19:40:00+01:00`,
            price: 38,
            airline: 'FR',
            transfers: 0,
            returnTransfers: 0,
            url: mockUrl('VIE-MXP'),
          },
          {
            origin: 'VIE',
            destination: 'CTA',
            cityDestination: 'CTA',
            departureAt: `${thu2}T19:10:00+01:00`,
            returnAt: `${mon2}T15:00:00+01:00`,
            price: 49,
            airline: 'W6',
            transfers: 0,
            returnTransfers: 0,
            url: mockUrl('VIE-CTA'),
          },
        ];
      }
      if (origin === 'BTS') {
        return [
          {
            origin: 'BTS',
            destination: 'BLQ',
            cityDestination: 'BLQ',
            departureAt: `${thu1}T17:55:00+01:00`,
            returnAt: `${sun1}T14:15:00+01:00`,
            price: 32,
            airline: 'FR',
            transfers: 0,
            returnTransfers: 0,
            url: mockUrl('BTS-BLQ'),
          },
        ];
      }
      return [];
    },
  };
}
