// Daily exchange rates to USD, looked up for the day the money was spent.
// Source: github.com/fawazahmed0/exchange-api (free, no key, ~170 currencies,
// history from March 2024), served from two independent hosts.
import * as db from './db.js';
import { today, addDays } from './dates.js';

const urls = (day) => [
  `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${day}/v1/currencies/usd.min.json`,
  `https://${day}.currency-api.pages.dev/v1/currencies/usd.min.json`,
];
class Offline extends Error {}
const utcToday = () => new Date().toISOString().slice(0, 10);
const SETTLED_DAYS = 5; // after this, a missing day is taken as never published
const MAX_AGE_DAYS = 3; // older "latest" rates only count as an estimate

const inflight = new Map();
function fetchDay(day) {
  if (!inflight.has(day)) inflight.set(day, load(day).finally(() => inflight.delete(day)));
  return inflight.get(day);
}
// Returns {date, usd}, or null when that day was never published.
async function load(day) {
  let missing = 0;
  for (const url of urls(day)) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout?.(12000), cache: day === 'latest' ? 'no-cache' : 'default' });
      if (res.status === 404) { missing++; continue; }
      if (!res.ok) continue;
      const data = await res.json();
      if (!data?.usd?.eur || !data.date) continue;
      return { date: data.date, usd: data.usd };
    } catch { /* try the other host */ }
  }
  if (missing) return null;
  throw new Offline('No connection to the exchange rate service');
}

async function ratesFor(day) {
  const saved = await db.get('rates', day);
  if (saved) return saved;
  for (let back = 0; back < 4; back++) {
    const got = await fetchDay(addDays(day, -back));
    if (got) {
      // A recent day's own file may still be on its way, so only keep a stand-in once it is settled.
      if (back === 0 || day < addDays(utcToday(), -SETTLED_DAYS)) await db.write([['rates', day, got]]);
      return got;
    }
  }
  return null;
}

export async function refreshLatest() {
  const saved = await db.get('rates', 'latest');
  if (saved && (saved.date >= utcToday() || Date.now() - saved.fetched < 3600e3)) return saved;
  // Ask by date first: the hosts can serve an old copy under the name "latest".
  let got = null;
  for (const day of [utcToday(), addDays(utcToday(), -1), addDays(utcToday(), -2), 'latest']) if ((got = await fetchDay(day))) break;
  if (!got || (saved && got.date < saved.date)) return saved;
  const next = { ...got, fetched: Date.now() };
  await db.write([['rates', 'latest', next]]);
  return next;
}

const pick = (rates, currency) => {
  const perUsd = rates?.usd[currency.toLowerCase()];
  return perUsd > 0 ? { rate: 1 / perUsd, rateDate: rates.date } : null;
};

/** USD for one unit of `currency` on `date`. Null if no rate exists; throws if offline. */
export async function getRate(currency, date) {
  if (currency === 'USD') return { rate: 1, rateDate: date };
  // Today's file appears part-way through the UTC day, so recent dates use the newest one.
  if (date >= utcToday()) {
    const latest = await refreshLatest();
    return latest?.date >= addDays(utcToday(), -MAX_AGE_DAYS) ? pick(latest, currency) : null;
  }
  return pick(await ratesFor(date), currency);
}

/** True while a newer rate, closer to the day of the expense, may still be published. */
export const canImprove = (e) => e.currency !== 'USD' && (!e.rate || (e.rateDate < e.date && e.date >= addDays(utcToday(), -SETTLED_DAYS)));

/** Best guess from rates already on the phone, for use while offline. */
export async function getEstimate(currency) {
  if (currency === 'USD') return { rate: 1, rateDate: today() };
  return pick(await db.get('rates', 'latest'), currency);
}
