// End-to-end check in Chromium with a pretend microphone and fixed rates.
// Needs Playwright on the machine: npm run test:browser [-- screenshot-folder]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const shots = process.argv[2];

const root = new URL('../', import.meta.url);
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webmanifest: 'application/manifest+json' };
const server = createServer(async (q, r) => {
  const path = q.url === '/' ? 'index.html' : q.url.slice(1).split('?')[0];
  try { const body = await readFile(new URL(path, root)); r.writeHead(200, { 'content-type': types[path.split('.').pop()] || 'text/plain' }).end(body); } catch { r.writeHead(404).end(); }
}).listen(0);
await new Promise((ok) => server.on('listening', ok));
const url = `http://localhost:${server.address().port}/`;

const RATES = { '2026-12-23': { eur: 0.93568226, gbp: 0.78, egp: 53.9 }, '2026-12-26': { eur: 0.93374082, gbp: 0.78103498, egp: 53.87912725 }, '2026-12-25': null, '2026-12-24': { eur: 0.93568226, gbp: 0.78290361, egp: 53.88937008 } };
RATES.latest = RATES['2026-12-26'];
const real = { ...RATES };
let latestDate = '2026-12-26';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: shots ? 2 : 1, isMobile: true, hasTouch: true, timezoneId: 'Europe/London', acceptDownloads: true });
let online = true;
const asked = [];
await ctx.route(/jsdelivr|pages\.dev/, (route) => {
  if (!online) return route.abort();
  const u = route.request().url(), day = u.match(/(latest|\d{4}-\d\d-\d\d)/)[1];
  asked.push(u);
  if (u.includes('jsdelivr') && day === '2026-12-24') return route.fulfill({ status: 503 }); // second host must take over
  const usd = RATES[day];
  return usd ? route.fulfill({ json: { date: day === 'latest' ? latestDate : day, usd }, headers: { 'access-control-allow-origin': '*' } }) : route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } });
});
await ctx.addInitScript(() => {
  window.SpeechRecognition = class {
    start() { setTimeout(() => {
      if (window.micError) { this.onerror({ error: window.micError }); this.onend(); return; }
      this.onresult({ results: [[{ transcript: window.say }]] });
      setTimeout(() => this.onend(), window.sayDelay || 20);
    }, 20); }
    stop() {} abort() {}
  };
  navigator.canShare = undefined;
});
const page = await ctx.newPage();
await page.clock.setFixedTime(new Date('2026-12-26T18:00:00Z'));
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
page.on('dialog', (d) => d.accept());
const shot = async (n) => { if (shots) { await page.waitForTimeout(150); await page.screenshot({ path: `${shots}/${n}.png` }); } };
const total = () => page.locator('.total').innerText();
const waitTotal = (t) => page.waitForFunction((x) => document.querySelector('.total')?.textContent === x, t, { timeout: 5000 }).catch(async () => assert.equal(await total(), t));
const say = async (s) => { await page.evaluate((x) => { window.say = x; }, s); await page.click('[data-act=speak]'); await page.waitForSelector('[data-act=save]'); };
const saveCard = async () => { await page.click('#card .go'); await page.waitForSelector('#card', { state: 'hidden' }); };
const save = () => page.click('[data-act=save]');

await page.goto(url);
await shot('1-welcome');
await page.click('[data-act=new-trip]');
await page.fill('#t-name', 'London <b>sales</b> trip');
await page.fill('#t-end', '2026-12-30');
await page.fill('#t-traveller', 'Test Traveller');
await page.fill('#t-purpose', 'Client meetings');
await shot('2-trip');
await page.click('#trip-form .go');
assert.equal(await page.locator('header b').count(), 0, 'names are shown as text, not markup');
await shot('3-empty');

// The sentence from the brief: 45 / 0.78103498 = 57.62
await page.evaluate(() => { window.say = 'took xyz company out to dinner spent 45£'; window.sayDelay = 600; });
await page.click('[data-act=speak]');
await page.waitForFunction(() => /45£/.test(document.querySelector('.words')?.textContent));
await shot('4-listening');
await page.waitForSelector('[data-act=save]');
await page.evaluate(() => { window.sayDelay = 0; });
await page.waitForFunction(() => /\$57\.62/.test(document.querySelector('.convert').textContent));
await shot('5-review');

// Rates go from badly out of date, to two days old, to today's
Object.assign(RATES, { '2026-12-26': null, '2026-12-24': null }); latestDate = '2026-12-10';
await page.click('[data-act=close]');
await page.evaluate(() => new Promise((ok) => { indexedDB.open('trip-expenses').onsuccess = (e) => { const tx = e.target.result.transaction('rates', 'readwrite'); tx.objectStore('rates').clear(); tx.oncomplete = ok; }; }));
await say('took xyz company out to dinner spent 45£');
await save();
await waitTotal('≈ $57.62');
const later = async (time) => { await page.clock.setFixedTime(new Date(`2026-12-26T${time}Z`)); await page.evaluate(() => dispatchEvent(new Event('online'))); };
RATES['2026-12-24'] = real['2026-12-24'];
await later('19:30:00');
await waitTotal('$57.48');
RATES['2026-12-26'] = real['2026-12-26']; latestDate = '2026-12-26';
await later('21:00:00');
await waitTotal('$57.62');

// Two at once, on an earlier day whose first rate host is down: 20 and 15 / 0.78290361
await say('on Thursday taxi 20 pounds and lunch with Acme 15 pounds');
assert.equal(await page.locator('fieldset').count(), 2);
await shot('6-two');
await save();
await waitTotal('$102.33'); // 57.62 + 25.55 + 19.16
assert.ok(asked.some((u) => u.includes('2026-12-24.currency-api.pages.dev')));

// A day with no published rates falls back to the day before
await say('yesterday coffee 10 euros company card');
await save();
await waitTotal('$113.02'); // + 10.69

// Undo
await say('taxi 100 pounds'); await save();
await waitTotal('$241.06');
await page.click('#toast button');
await waitTotal('$113.02');

// Offline: estimate now, corrected later
online = false;
await say('hotel on the 23rd 100 euros'); await save();
await waitTotal('≈ $220.12'); // + 107.10 at the latest saved rate
await shot('7-offline');
online = true;
await page.evaluate(() => dispatchEvent(new Event('online')));
await waitTotal('$219.89'); // + 106.87 at the rate of the 23rd

// Edit: dollars charged, receipt, bad amount refused
await page.locator('.row', { hasText: 'Hotel' }).click();
await page.click('summary');
await page.fill('[name=usdActual]', '110');
await page.setInputFiles('#photo', new URL('icons/icon-512.png', root).pathname);
await page.waitForSelector('.receipt img');
await page.fill('[name=amount]', '');
await save();
assert.equal(await page.locator('[aria-invalid=true]').count(), 1);
await page.fill('[name=amount]', '100');
await save();
await waitTotal('$223.02');
await shot('8-home');

// Duplicate warning and missing amount
await say('dinner 45 pounds');
await page.waitForFunction(() => /already have/.test(document.querySelector('.convert').textContent));
await page.click('[data-act=close]');
await say('taxi 500 zorkmids');
assert.match(await page.locator('.convert').innerText(), /do not know the currency/);
await page.selectOption('[name=currency]', 'EGP');
await page.waitForFunction(() => /^\$9\.28/.test(document.querySelector('.convert').textContent));
await page.click('[data-act=close]');
await say('bought flowers for the client');
assert.match(await page.locator('.convert').innerText(), /did not catch/);
await page.click('[data-act=close]');

// Microphone refused: he can still type
await page.evaluate(() => { window.micError = 'not-allowed'; });
await page.click('[data-act=speak]');
await page.waitForSelector('#typed');
assert.match(await page.locator('.said').innerText(), /blocked/);
await page.click('[data-act=close]');

// Cards: added from the review screen, heard by voice, renamed everywhere
await page.evaluate(() => { window.micError = null; });
await say('lunch 10 pounds');
await page.selectOption('[name=payment]', '+ Add a card');
await page.fill('#c-name', '4111 1111 1111 1111');
await page.click('#card .go');
assert.match(await page.locator('#card .convert').innerText(), /full card number/);
await page.fill('#c-name', 'Amex');
await shot('12-card');
await saveCard();
assert.equal(await page.inputValue('[name=payment]'), 'Amex');
assert.equal(await page.inputValue('[name=amount]'), '10', 'the expense being entered is kept');
await page.selectOption('[name=payment]', '+ Add a card');
await page.click('#card [data-act=close-card]');
assert.equal(await page.inputValue('[name=payment]'), 'Amex', 'backing out keeps the earlier choice');
await save();
await waitTotal('$235.82');
await say('taxi 10 pounds on my amex');
assert.equal(await page.inputValue('[name=payment]'), 'Amex');
await save();
await waitTotal('$248.62');
await page.click('[data-act=trips]');
await page.click('[data-act=cards]');
await page.click('[data-act=edit-card]');
await page.fill('#c-name', 'Amex Gold');
await page.selectOption('#c-kind', 'Company card');
await saveCard();
await shot('13-cards');
await page.click('[data-act=close]');
await page.click('[data-act=report]');
assert.match(await page.locator('#sheet').innerText(), /\$212\.33 to be paid back/);
assert.match(await page.locator('#sheet').innerText(), /Amex Gold\s+\$25\.60/);
await page.click('[data-act=close]');

// Report files
await page.click('[data-act=report]');
await shot('9-report');
const grab = async (act) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(`[data-act=${act}]`)]); const p = shots ? `${shots}/${d.suggestedFilename()}` : await d.path(); if (shots) await d.saveAs(p); return readFile(p); };
const pdf = await grab('pdf');
assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
assert.equal((pdf.toString('latin1').match(/\/Type \/Page\b/g) || []).length, 2, 'report page plus one receipt');
assert.equal((await grab('csv')).toString().trim().split('\r\n').length, 8);
await page.click('[data-act=close]');

// Backup, wipe, restore
await page.click('[data-act=trips]');
await shot('10-trips');
const saved = await grab('backup');
await page.click('[data-act=edit-trip]');
await page.click('[data-act=delete-trip]');
await page.waitForSelector('.empty');
await page.evaluate(() => new Promise((ok) => { indexedDB.open('trip-expenses').onsuccess = (e) => { const tx = e.target.result.transaction('settings', 'readwrite'); tx.objectStore('settings').delete('cards'); tx.oncomplete = ok; }; }));
await page.reload();
await page.setInputFiles('#restore', { name: 'b.json', mimeType: 'application/json', buffer: saved });
await waitTotal('$248.62');
await page.click('[data-act=trips]');
await page.click('[data-act=cards]');
assert.match(await page.locator('#sheet').innerText(), /Amex Gold/);
await page.click('[data-act=close]');

// Opens with no connection at all, with the data still there
await page.evaluate(() => navigator.serviceWorker.ready);
server.close(); server.closeAllConnections();
await page.reload();
await waitTotal('$248.62');

// Nothing scrolls sideways on a small phone, in dark mode too
await page.setViewportSize({ width: 320, height: 640 });
await page.emulateMedia({ colorScheme: 'dark' });
assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
await shot('11-small-dark');
assert.deepEqual(errors, []);
await browser.close();
console.log('browser test passed');
