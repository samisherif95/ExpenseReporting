import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stamped } from './stamp.js';
import { summarise, toCSV, usdOf } from '../js/report.js';

test('sw.js is up to date (run npm run stamp)', () =>
  assert.equal(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), stamped()));

const base = { category: 'Meals', client: '', place: '', payment: 'Cash', usdActual: null, createdAt: 1, date: '2026-12-24', hasReceipt: false };
const list = [
  { ...base, id: 1, description: 'Dinner, with "wine"', amount: 45, currency: 'GBP', rate: 1 / 0.78290361, rateDate: '2026-12-24' },
  { ...base, id: 2, description: '=1+1', amount: 1000, currency: 'JPY', usdActual: 6.5, payment: 'Company card' },
  { ...base, id: 3, description: 'Taxi', amount: 10, currency: 'EUR' },
];
test('totals add up, line by line', () => {
  assert.equal(usdOf(list[0]).value, 57.48);
  const s = summarise(list);
  assert.deepEqual([s.total, s.owed, s.company, s.missing, s.estimated], [63.98, 57.48, 6.5, 1, 0]);
  const e = summarise(list, { EUR: { rate: 1.07 } });
  assert.deepEqual([e.total, e.missing, e.estimated], [74.68, 0, 1]);
});
test('CSV quotes text and never contains formulas', () => {
  const csv = toCSV({ name: 'London' }, list);
  assert.match(csv, /"Dinner, with ""wine"""/);
  assert.match(csv, /,'=1\+1,/);
  assert.match(csv, /10\.00,EUR,,,,no rate yet,no/);
});
