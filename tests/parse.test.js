import test from 'node:test';
import assert from 'node:assert/strict';
import { cardProblem } from '../js/cards.js';
import { CODES } from '../js/currencies.js';
import { parseExpenses, wordsToDigits } from '../js/parse.js';

const now = '2026-12-26'; // a Saturday
const run = (s, tripCurrency = 'GBP') => parseExpenses(s, { tripCurrency, now });
// [sentence, expected fields of each expense, trip currency]
const cases = [
  ['took xyz company out to dinner spent 45£', [{ amount: 45, currency: 'GBP', description: 'Took xyz company out to dinner', client: 'xyz company', category: 'Client meals', date: now }]],
  ['took XYZ company out to dinner spent £45', [{ amount: 45, client: 'XYZ company', description: 'Took XYZ company out to dinner' }]],
  ['spent forty five pounds on a taxi to Heathrow', [{ amount: 45, currency: 'GBP', description: 'Taxi to Heathrow', category: 'Taxi & transport', client: '' }]],
  ['taxi 20 pounds and lunch 15 pounds', [{ amount: 20, description: 'Taxi' }, { amount: 15, description: 'Lunch', category: 'Meals' }]],
  ['taxi 20 pounds lunch 15 pounds', [{ amount: 20, description: 'Taxi' }, { amount: 15, description: 'Lunch' }]],
  ['20 for taxi and 15 for lunch', [{ amount: 20, description: 'Taxi' }, { amount: 15, description: 'Lunch' }]],
  ['spent 20 pounds on taxi 15 pounds on lunch', [{ amount: 20, description: 'Taxi' }, { amount: 15, description: 'Lunch' }]],
  ['dinner with John and Sarah from Acme at Nobu 230 pounds', [{ amount: 230, client: 'John and Sarah from Acme', place: 'Nobu', category: 'Client meals' }]],
  ['dinner with 3 colleagues and 2 clients spent 90', [{ amount: 90, currency: 'GBP' }]],
  ['dinner for 4 people 120 euros', [{ amount: 120, currency: 'EUR' }]],
  ['hotel for 3 nights 1,250.50 euros on company card', [{ amount: 1250.5, currency: 'EUR', payment: 'Company card', category: 'Hotel', client: '' }]],
  ['paid 12 pounds 50 for parking', [{ amount: 12.5, description: 'Parking', category: 'Taxi & transport' }]],
  ['coffee 3 pounds and 20 pence', [{ amount: 3.2, category: 'Meals' }]],
  ['coffee four fifty', [{ amount: 4.5 }]],
  ['lunch forty five fifty', [{ amount: 45.5 }]],
  ['dinner 80 pounds plus 10 pounds tip', [{ amount: 90, description: 'Dinner (incl. tip)' }]],
  ['dinner 45 pounds no sorry 54 pounds', [{ amount: 54, description: 'Dinner' }]],
  ['yesterday taxi 20 pounds and lunch 15 pounds', [{ date: '2026-12-25' }, { date: '2026-12-25' }]],
  ['lunch on Thursday 18 pounds', [{ date: '2026-12-24', amount: 18, description: 'Lunch' }]],
  ['hotel on the 5th 200 euros', [{ date: '2026-12-05', amount: 200 }]],
  ['taxi on March 3rd 30 dollars', [{ date: '2026-03-03', amount: 30, currency: 'USD' }]],
  ['taxi on December 30 40 dollars', [{ date: '2025-12-30', amount: 40 }]],
  ['taxi 200 pounds', [{ amount: 200, currency: 'EGP' }], 'EGP'],
  ['taxi 20 british pounds', [{ amount: 20, currency: 'GBP' }], 'EGP'],
  ['lunch 40 dollars', [{ currency: 'CAD' }], 'CAD'],
  ['lunch 40 US dollars', [{ amount: 40, currency: 'USD' }], 'CAD'],
  ['lunch 150 dirhams', [{ currency: 'AED' }], 'GBP'],
  ['lunch 150 saudi riyals', [{ currency: 'SAR', amount: 150 }], 'QAR'],
  ['AED 75 cab to the office', [{ currency: 'AED', amount: 75, description: 'Cab to the office' }]],
  ['US$1,200 flight to London', [{ currency: 'USD', amount: 1200, category: 'Flights' }]],
  ['flight BA 245 cost 310 pounds', [{ amount: 310, category: 'Flights' }]],
  ['flight BA245 cost 310', [{ amount: 310 }]],
  ['dinner at 7pm 60 pounds', [{ amount: 60, place: '' }]],
  ['dinner at 7:30 cost 60', [{ amount: 60 }]],
  ['two thousand five hundred yen for ramen dinner', [{ amount: 2500, currency: 'JPY', description: 'Ramen dinner' }]],
  ['a hundred and twenty pounds for the hotel', [{ amount: 120, category: 'Hotel', description: 'Hotel' }]],
  ['taxi 15 pounds cash', [{ amount: 15, payment: 'Cash', description: 'Taxi' }]],
  ['took a taxi to dinner 12 pounds', [{ amount: 12, client: '', category: 'Taxi & transport' }]],
  ['taxi 45,50 euros', [{ amount: 45.5, currency: 'EUR' }]],
  ['taxi 20 pounds, lunch 15 euros, and coffee 4 pounds', [{ amount: 20 }, { amount: 15, currency: 'EUR' }, { amount: 4, currency: 'GBP' }]],
  ['Bought flowers for the client', [{ amount: null, category: 'Gifts' }]],
  ['one way train ticket 60 pounds', [{ amount: 60, description: 'One way train ticket' }]],
  ['hotel breakfast 18 pounds', [{ amount: 18, category: 'Meals' }]],
  ['taxi 20 pounds and dinner with Acme and Globex 90 pounds', [{ amount: 20, client: '' }, { amount: 90, client: 'Acme and Globex' }]],
  ['I took ABC Partners to lunch and it cost me 86 pounds 40', [{ amount: 86.4, client: 'ABC Partners', description: 'Took ABC Partners to lunch' }]],
  ['Taxi £20. Lunch £15.', [{ amount: 20, description: 'Taxi' }, { amount: 15, description: 'Lunch' }]],
  ['parking 80 pence', [{ amount: 0.8, currency: 'GBP' }]],
  ['lunch 5.250 Kuwaiti dinars', [{ amount: 5.25, currency: 'KWD' }]],
  ['hotel two nights at 150 pounds a night', [{ amount: 300, category: 'Hotel', description: 'Hotel 2 nights' }]],
  ['three train tickets 20 pounds each', [{ amount: 60, category: 'Taxi & transport' }]],
  ['bought a sim card for 15 pounds', [{ amount: 15, description: 'Bought a sim card', category: 'Phone & internet' }]],
  ['dinner for two sixty pounds', [{ amount: 60 }]],
  ['client dinner 200 pounds including tip', [{ amount: 200, client: '', category: 'Client meals' }]],
  ['entertained Mr. Smith at the golf club 150 pounds', [{ amount: 150, client: 'Mr Smith' }]],
  ['met David for coffee £9', [{ amount: 9, client: 'David' }]],
  ['dinner cost 45 pounds and I left a 5 pound tip', [{ amount: 50 }]],
  ['lunch 20 pounds on my card', [{ amount: 20, payment: 'Personal card', description: 'Lunch' }]],
  ['taxi 500 taka', [{ amount: 500, currency: 'BDT', description: 'Taxi' }]],
  ['taxi 500 hryvnia', [{ amount: 500, currency: 'UAH' }]],
  ['lunch 80 soles', [{ amount: 80, currency: 'PEN' }]],
  ['lunch 3000 birr', [{ amount: 3000, currency: 'ETB' }]],
  ['lunch 9000 colones', [{ amount: 9000, currency: 'CRC' }]],
  ['lunch 900000 lira', [{ currency: 'LBP' }], 'LBP'],
  ['lunch 900 lira', [{ currency: 'TRY' }]],
  ['taxi 50 Zambian kwacha', [{ amount: 50, currency: 'ZMW' }]],
  ['lunch with Bob 45 pounds', [{ amount: 45, currency: 'GBP', client: 'Bob' }]],
  ['lunch with bob 45', [{ amount: 45, currency: 'GBP' }]],
  ['taxi 500 zorkmids', [{ amount: 500, currency: 'GBP', unknownCurrency: 'zorkmids' }]],
  ['spent 15 minibar', [{ amount: 15 }]],
  ['spent 45 taxi', [{ amount: 45, unknownCurrency: '' }]],
  ['paid 45 yesterday for lunch', [{ amount: 45, unknownCurrency: '' }]],
  ['dinner 45 company card', [{ amount: 45, unknownCurrency: '' }]],
  ['tried a restaurant, 40 pounds', [{ amount: 40, currency: 'GBP' }]],
];
for (const [said, want, trip] of cases) test(said, () => {
  const got = run(said, trip);
  assert.equal(got.length, want.length, JSON.stringify(got));
  want.forEach((w, i) => { for (const k in w) assert.equal(got[i][k], w[k], `${k}: ${JSON.stringify(got[i])}`); });
});
test('number words', () => {
  for (const [a, b] of [['one hundred and five', '105'], ['twelve', '12'], ['three point five', '3.5'], ['2 thousand', '2000'], ['ninety-nine', '99'], ['one million two hundred thousand', '1200000'], ['someone paid', 'someone paid']]) assert.equal(wordsToDigits(a), b);
});
test('empty speech gives nothing', () => assert.deepEqual(run('  '), []));
test('every listed currency is understood by its code', () => {
  assert.equal(new Set(CODES).size, CODES.length);
  for (const c of CODES) assert.equal(run(`taxi 7 ${c}`)[0].currency, c);
});

const cards = [{ id: 1, name: 'Amex', last4: '', company: false }, { id: 2, name: 'Chase Sapphire', last4: '1234', company: false },
  { id: 3, name: 'Chase Freedom', last4: '5678', company: false }, { id: 4, name: 'Delta', last4: '', company: false }, { id: 5, name: 'Barclays Business', last4: '', company: true }];
for (const [said, ...want] of [
  ['taxi 20 pounds on my amex', 'Amex:20:Taxi'],
  ['taxi 20 pounds on American Express', 'Amex:20:Taxi'],
  ['taxi 20 on my amex card', 'Amex:20:Taxi'],
  ['on my amex taxi 20 pounds', 'Amex:20:Taxi'],
  ['flew on Delta to Paris 300 dollars', 'Personal card:300:Flew on Delta to Paris'],
  ['upgrade on my Delta flight 90 dollars', 'Personal card:90:Upgrade on my Delta flight'],
  ['lunch 15 pounds with the Chase Sapphire', 'Chase Sapphire 1234:15:Lunch'],
  ['lunch 15 pounds on the sapphire', 'Chase Sapphire 1234:15:Lunch'],
  ['lunch 15 pounds on Chase', 'Personal card:15:Lunch on Chase'],
  ['lunch 15 pounds card ending 5678', 'Chase Freedom 5678:15:Lunch'],
  ['lunch 15 pounds on card ending in 5678', 'Chase Freedom 5678:15:Lunch'],
  ['dinner with Chase 80 pounds', 'Personal card:80:Dinner with Chase'],
  ['Delta flight 300 dollars', 'Personal card:300:Delta flight'],
  ['Delta flight 300 dollars on my Delta card', 'Delta:300:Delta flight'],
  ['taxi 20 pounds on my amex and lunch 15 pounds on the freedom card', 'Amex:20:Taxi', 'Chase Freedom 5678:15:Lunch'],
  ['taxi 20 pounds on my amex lunch 15 pounds on sapphire', 'Amex:20:Taxi', 'Chase Sapphire 1234:15:Lunch'],
  ['hotel 200 pounds on the company card', 'Barclays Business:200:Hotel'],
  ['taxi 20 pounds cash', 'Cash:20:Taxi'],
  ['yesterday 20 pounds taxi 15 pounds lunch', 'Personal card:20:Taxi', 'Personal card:15:Lunch'],
]) test(`card: ${said}`, () => assert.deepEqual(parseExpenses(said, { tripCurrency: 'GBP', now, cards }).map((e) => `${e.payment}:${e.amount}:${e.description}`), want));
test('"my card" means the usual personal card', () => assert.equal(parseExpenses('taxi 20 on my card', { tripCurrency: 'GBP', now, cards, payment: 'Amex' })[0].payment, 'Amex'));
test('card names are checked', () => {
  assert.match(cardProblem({ name: '4111 1111 1111 1111', last4: '' }, []), /full card number/);
  assert.match(cardProblem({ name: 'amex', last4: '' }, cards), /already/);
  assert.equal(cardProblem({ name: 'Amex', last4: '9999' }, cards), '');
});
