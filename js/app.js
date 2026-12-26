import * as db from './db.js';
import { COMMON, CODES, currencyName, money, decimals, roundTo } from './currencies.js';
import { parseExpenses, CATEGORIES } from './parse.js';
import { BUILT_IN, cardLabel, paymentList, isCompany, cardProblem } from './cards.js';
import { getRate, getEstimate, refreshLatest, canImprove } from './fx.js';
import { usdOf, summarise, toCSV, toPDF } from './report.js';
import { canListen, listen } from './speech.js';
import { today, addDays, showDate, showRange } from './dates.js';

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const app = $('#app'), sheet = $('#sheet');

// Everything typed, heard or restored is escaped unless wrapped in raw().
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const escapeHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const show = (v) => (Array.isArray(v) ? v.map(show).join('') : v instanceof Raw ? v.s : v === false ? '' : escapeHtml(v));
const html = (parts, ...vals) => new Raw(parts.reduce((out, p, i) => out + p + (i < vals.length ? show(vals[i]) : ''), ''));

const MIC = new Raw('<svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="2.5" width="6" height="11.5" rx="3" fill="currentColor"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5"/></svg>');
const CHEVRON = new Raw('<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M3 6l5 5 5-5"/></svg>');

const state = { trips: [], expenses: [], settings: {}, estimates: {}, install: null };
const trip = () => state.trips.find((t) => t.id === state.settings.trip) || null;
const inTrip = (id = trip()?.id) => state.expenses.filter((e) => e.tripId === id);
const newId = () => crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
async function setSetting(k, v) { state.settings[k] = v; await db.write([['settings', k, v]]); }

// ---------- small UI helpers ----------
let toastTimer;
function toast(text, action, fn) {
  const el = $('#toast');
  el.innerHTML = html`<span>${text}</span>${action ? html`<button>${action}</button>` : ''}`;
  if (action) $('button', el).onclick = () => { el.hidden = true; fn(); };
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, action ? 7000 : 4000);
}
let onSheetClose = null;
function openSheet(content, onClose = null) {
  onSheetClose?.();
  onSheetClose = onClose;
  sheet.innerHTML = html`<div class="sheet">${content}<button class="close" data-act="close">Close</button></div>`;
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}
const closeSheet = () => sheet.open && sheet.close();
sheet.addEventListener('close', () => { onSheetClose?.(); onSheetClose = null; sheet.innerHTML = ''; });

const currencyOptions = (selected) => {
  const recent = [...new Set([trip()?.currency, 'USD', ...COMMON].filter(Boolean))];
  const rest = CODES.filter((c) => !recent.includes(c)).sort();
  const opt = (c) => html`<option value="${c}" ${new Raw(c === selected ? 'selected' : '')}>${c} ${currencyName(c)}</option>`;
  return html`${recent.map(opt)}<optgroup label="All others">${rest.map(opt)}</optgroup>`;
};
const ADD_CARD = '+ Add a card';
const cards = () => state.settings.cards || [];
const paymentOptions = (selected) => options([...paymentList(cards(), selected), ADD_CARD], selected);
const options = (list, selected) => list.map((c) => html`<option ${new Raw(c === selected ? 'selected' : '')}>${c}</option>`);

// ---------- home ----------
function render() {
  const t = trip();
  if (!t) { app.innerHTML = html`<header><h1 class="trip">Trip expenses</h1></header><main>${installNote()}<div class="empty"><h2>Say what you spent. Get the report in dollars.</h2>
    <p>Start a trip, then tap the microphone each time you pay for something.</p><button class="go" data-act="new-trip">Start a trip</button>
    ${state.trips.length ? html`<button class="alt" data-act="trips">See past trips</button>` : html`<button class="alt" data-act="restore">Restore a backup</button>`}</div></main>`; return; }
  const list = inTrip(t.id).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const s = summarise(list, state.estimates);
  const todayUsd = summarise(list.filter((e) => e.date === today()), state.estimates).total;
  const days = [...new Set(list.map((e) => e.date))];
  app.innerHTML = html`
    <header>
      <button class="trip" data-act="trips" aria-label="${t.name}, change trip"><span>${t.name}</span>${CHEVRON}</button>
      <h1 class="total num">${s.estimated ? '≈ ' : ''}${money(s.total, 'USD')}</h1>
      <p>${todayUsd ? `${money(todayUsd, 'USD')} today` : showRange(t.start, t.end)}</p>
    </header>
    <main>
      ${installNote()}
      ${s.missing ? html`<p class="note warn">${s.missing} not converted yet, so not in the total. ${navigator.onLine ? 'If this stays, open the expense and enter the dollars charged.' : 'This will happen when you are back online.'}</p>` : ''}
      ${s.estimated ? html`<p class="note">≈ means an estimate from the last rates on this phone. It will be corrected once you are online.</p>` : ''}
      ${!list.length ? html`<div class="empty"><h2>Tap the microphone and say what you spent</h2><ul>
        <li>“Took Acme out to dinner, spent 45 pounds”</li><li>“Taxi 20 euros and lunch 15 euros”</li><li>“Yesterday, hotel 210 dollars on the company card”</li></ul></div>` : ''}
      ${days.map((d) => { const items = list.filter((e) => e.date === d); return html`
        <h2 class="day" style="font-size:inherit"><span>${d === today() ? 'Today' : d === addDays(today(), -1) ? 'Yesterday' : showDate(d)}</span><span class="num">${money(summarise(items, state.estimates).total, 'USD')}</span></h2>
        ${items.map(row)}`; })}
    </main>
    <nav class="dock"><button class="side" data-act="type">Type it</button>
      <button class="mic" data-act="speak" aria-label="Speak an expense">${MIC}</button>
      <button class="side" data-act="report">Report</button></nav>`;
}
function row(e) {
  const { value, kind } = usdOf(e, state.estimates);
  return html`<button class="row" data-act="edit" data-id="${e.id}">
    <b>${e.description || e.category}</b><b class="num">${kind === 'none' ? 'Pending' : `${kind === 'estimate' ? '≈ ' : ''}${money(value, 'USD')}`}</b>
    <small>${e.category}${e.hasReceipt ? ', receipt' : ''}</small><small class="num">${e.currency === 'USD' ? '' : money(e.amount, e.currency)}</small></button>`;
}
const isIPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
function installNote() {
  if (installed || state.settings.hideInstall) return '';
  if (isIPhone) return html`<div class="note"><b>Put this on your Home Screen first.</b> Tap Share, then Add to Home Screen, and open it from there. The Home Screen app keeps its own records, so do this before adding expenses.<br><button data-act="hide-install">Dismiss</button></div>`;
  if (state.install) return html`<div class="note"><b>Install this app</b> to open it from your home screen, even with no signal.<br><button data-act="install">Install</button><button data-act="hide-install">Not now</button></div>`;
  return '';
}
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); state.install = e; render(); });

// ---------- speaking and typing ----------
function speak() {
  if (!canListen) return typeIt('Voice is not available in this browser. Tap the box, then the microphone on your keyboard.');
  openSheet(html`<div class="listen"><h2 hidden>Listening</h2><div class="live">${MIC}</div><p class="words hint" aria-live="polite">Listening. Say what you spent it on and how much.</p><button class="go" data-act="done-speaking">Done</button></div>`,
    () => session.cancel());
  const session = listen({
    onText: (text) => { const w = $('.words', sheet); if (w) { w.textContent = text; w.classList.remove('hint'); } },
    onEnd: (text, error) => {
      onSheetClose = null;
      if (text) return review(text);
      const why = {
        'not-allowed': 'The microphone is blocked. Allow it for this site in your phone settings, or type here.',
        'service-not-allowed': 'Voice is switched off on this phone (on iPhone, turn on Dictation in Settings, Keyboard). You can type here.',
        network: 'Voice needs a signal right now. Tap the box and use the microphone on your keyboard, or type.',
      }[error] || 'I did not hear anything. Try again, or type here.';
      typeIt(why);
    },
  });
  speak.session = session;
}
function typeIt(message = '', text = '') {
  openSheet(html`<h2>What did you spend?</h2>${message ? html`<p class="said">${message}</p>` : ''}
    <label for="typed">For example: taxi 20 pounds and lunch 15 pounds</label><textarea id="typed" enterkeyhint="done">${text}</textarea>
    <button class="go" data-act="typed">Next</button>${canListen ? html`<button class="alt" data-act="speak">Use the microphone</button>` : ''}`);
  $('#typed').focus();
}

// ---------- review and edit ----------
let forms = []; // one {expense, receipt} per form on screen; receipt undefined = unchanged, null = removed
function form(e, i) {
  const id = (n) => `${n}-${i}`;
  return html`<fieldset data-form="${i}">
    <div class="two amount"><label for="${id('amount')}">Amount<input id="${id('amount')}" name="amount" inputmode="decimal" autocomplete="off" value="${e.amount == null ? '' : e.amount.toFixed(Number.isInteger(e.amount) ? 0 : decimals(e.currency))}"></label>
      <label for="${id('currency')}">Currency<select id="${id('currency')}" name="currency">${currencyOptions(e.currency)}</select></label></div>
    <p class="convert" aria-live="polite"></p>
    <label for="${id('description')}">What for<input id="${id('description')}" name="description" value="${e.description}" autocomplete="off"></label>
    <div class="two"><label for="${id('category')}">Category<select id="${id('category')}" name="category">${options(CATEGORIES, e.category)}</select></label>
      <label for="${id('date')}">Date<input id="${id('date')}" name="date" type="date" value="${e.date}" max="${today()}"></label></div>
    <div class="two"><label for="${id('client')}">Client or guests<input id="${id('client')}" name="client" value="${e.client}" autocomplete="off"></label>
      <label for="${id('payment')}">Paid with<select id="${id('payment')}" name="payment">${paymentOptions(e.payment)}</select></label></div>
    <div class="receipt"></div>
    <details ${new Raw(e.usdActual != null ? 'open' : '')}><summary>More</summary>
      <label for="${id('place')}">Place<input id="${id('place')}" name="place" value="${e.place}" autocomplete="off"></label>
      <label for="${id('usdActual')}">Dollars actually charged, if you know it from the card statement<input id="${id('usdActual')}" name="usdActual" inputmode="decimal" autocomplete="off" value="${e.usdActual ?? ''}"></label></details>
  </fieldset>`;
}
const num = (s) => {
  const t = s.trim().replace(/[^\d.,]/g, '');
  const n = Number(/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.'));
  return t && Number.isFinite(n) ? n : null;
};
function readForm(i) {
  const el = $(`[data-form="${i}"]`, sheet), v = (n) => $(`[name=${n}]`, el).value.trim();
  const currency = v('currency'), amount = num(v('amount')), actual = num(v('usdActual'));
  return { amount: amount == null ? null : roundTo(amount, currency), currency, description: v('description'), category: v('category'), date: v('date') || today(), client: v('client'), payment: v('payment'), place: v('place'), usdActual: actual == null ? null : roundTo(actual, 'USD') };
}
function drawReceipt(i) {
  const el = $(`[data-form="${i}"] .receipt`, sheet);
  if (!el) return;
  const img = forms[i].receipt;
  el.innerHTML = html`${img ? html`<img src="${img}" alt="Receipt photo">` : ''}<button class="alt" data-act="photo" data-i="${i}">${img ? 'Change photo' : 'Add receipt photo'}</button>${img ? html`<button class="alt danger" data-act="no-photo" data-i="${i}">Remove</button>` : ''}`;
}
const convertTurn = {};
async function drawConversion(i) {
  const turn = (convertTurn[i] = (convertTurn[i] || 0) + 1);
  const f = readForm(i);
  const out = $(`[data-form="${i}"] .convert`, sheet);
  let text = '', warn = false;
  const same = state.expenses.find((e) => e.id !== forms[i].expense.id && e.tripId === trip()?.id && e.date === f.date && e.amount === f.amount && e.currency === f.currency);
  if (!(f.amount > 0)) { text = 'I did not catch the amount. Please enter it.'; warn = true; }
  else if (f.usdActual != null) text = `${money(f.usdActual, 'USD')} as charged`;
  else if (f.currency !== 'USD') {
    const r = await getRate(f.currency, f.date).catch(() => null);
    const est = r || await getEstimate(f.currency);
    text = r ? `${money(f.amount * r.rate, 'USD')} at the ${showDate(r.rateDate, { day: 'numeric', month: 'short' })} rate`
      : est ? `≈ ${money(f.amount * est.rate, 'USD')}, estimate until you are online` : 'Will convert to dollars when a rate is available';
  }
  const { unknown, expense } = forms[i];
  if (unknown && f.currency === expense.currency && f.amount > 0) { text = `I do not know the currency “${unknown}”, so I used ${currencyName(f.currency)}. Please choose the right one. ${text}`; warn = true; }
  if (same && !warn) { text += `${text ? '. ' : ''}You already have this amount on this day: ${same.description || same.category}.`; warn = true; }
  if (convertTurn[i] === turn && out.isConnected) { out.textContent = text; out.classList.toggle('warn', warn); }
}
function openForms(title, heard, extra) {
  openSheet(html`<h2>${title}</h2>${heard ? html`<p class="said">“${heard}”</p>` : ''}
    ${forms.map((f, i) => form(f.expense, i))}<div class="review-save"><button class="go" data-act="save">${forms.length > 1 ? `Save all ${forms.length}` : 'Save'}</button></div>${extra}`);
  forms.forEach((_, i) => { drawReceipt(i); drawConversion(i); });
  const missing = forms.findIndex((f) => f.expense.amount == null);
  if (missing >= 0) $(`#amount-${missing}`).focus(); else if (heard) $('[data-act=save]', sheet).focus();
}
function review(text) {
  const t = trip();
  const drafts = parseExpenses(text, { tripCurrency: t.currency, now: today(), payment: t.payment, cards: cards() });
  if (!drafts.length) return typeIt();
  forms = drafts.map(({ unknownCurrency, ...d }) => ({ unknown: unknownCurrency, expense: { ...d, id: newId(), tripId: t.id, usdActual: null, heard: text }, isNew: true }));
  openForms(drafts.length > 1 ? `${drafts.length} expenses` : 'Is this right?', text,
    html`${canListen ? html`<button class="alt" data-act="speak">Say it again</button>` : ''}`);
}
async function edit(id) {
  const e = state.expenses.find((x) => x.id === id);
  if (!e) return;
  const receipt = e.hasReceipt ? await db.get('receipts', id) : undefined;
  forms = [{ expense: e, receipt }];
  openForms('Edit expense', '', html`<button class="alt danger" data-act="delete" data-id="${id}">Delete</button>`);
}
async function save() {
  const values = forms.map((_, i) => readForm(i));
  const bad = values.findIndex((v) => !(v.amount > 0));
  if (bad >= 0) { const el = $(`#amount-${bad}`); el.setAttribute('aria-invalid', 'true'); el.focus(); return; }
  const button = $('[data-act=save]', sheet);
  button.disabled = true;
  const rows = [], saved = [];
  forms.forEach((f, i) => {
    const e = { ...f.expense, ...values[i], hasReceipt: Boolean(f.receipt), createdAt: f.expense.createdAt || Date.now() + i };
    // A deleted card keeps the kind it had
    if (e.payment !== f.expense.payment || e.company == null) e.company = isCompany(e.payment, cards());
    if (e.currency !== f.expense.currency || e.date !== f.expense.date) { delete e.rate; delete e.rateDate; }
    rows.push(['expenses', e.id, e], ['receipts', e.id, f.receipt || undefined]);
    saved.push(e);
  });
  try { await db.write(rows); } catch (err) {
    button.disabled = false;
    alert(`Not saved: ${err?.name === 'QuotaExceededError' ? 'this phone is out of storage space.' : 'please try again.'}`);
    return;
  }
  const ids = new Set(saved.map((e) => e.id)), isNew = forms[0].isNew;
  state.expenses = [...state.expenses.filter((e) => !ids.has(e.id)), ...saved];
  closeSheet(); render();
  if (isNew) toast(saved.length > 1 ? `Saved ${saved.length} expenses` : `Saved ${money(saved[0].amount, saved[0].currency)}`, 'Undo', () => remove([...ids], false));
  else toast('Saved');
  convertPending();
}
async function remove(ids, undoable = true) {
  const gone = state.expenses.filter((e) => ids.includes(e.id));
  const receipts = await Promise.all(gone.map((e) => (e.hasReceipt ? db.get('receipts', e.id) : undefined)));
  await db.write(gone.flatMap((e) => [['expenses', e.id, undefined], ['receipts', e.id, undefined]]));
  state.expenses = state.expenses.filter((e) => !ids.includes(e.id));
  closeSheet(); render();
  toast(undoable ? 'Deleted' : 'Removed', undoable && 'Undo', async () => {
    await db.write(gone.flatMap((e, i) => [['expenses', e.id, e], ['receipts', e.id, receipts[i]]]));
    state.expenses.push(...gone); render();
  });
}

// Shrinks a camera photo to something readable but small.
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) });
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.72);
  } finally { URL.revokeObjectURL(url); }
}
let photoFor = 0;
$('#photo').onchange = async (ev) => {
  const file = ev.target.files[0];
  ev.target.value = '';
  if (!file || !forms[photoFor]) return;
  try { forms[photoFor].receipt = await shrink(file); drawReceipt(photoFor); } catch { alert('That photo could not be opened. Please try another.'); }
};

// ---------- exchange rates ----------
let converting = false, again = false;
async function convertPending() {
  if (converting) { again = true; return; }
  converting = true;
  try {
    await refreshLatest().catch(() => {});
    for (const c of new Set(state.expenses.filter((e) => !e.rate).map((e) => e.currency))) {
      const est = await getEstimate(c);
      if (est) state.estimates[c] = est;
    }
    for (const e of state.expenses.filter(canImprove)) {
      const r = await getRate(e.currency, e.date).catch(() => null);
      const now = state.expenses.find((x) => x.id === e.id);
      // It may have been edited or deleted while the rate was loading
      if (!r || !now || now.currency !== e.currency || now.date !== e.date || (now.rate && r.rateDate <= now.rateDate)) continue;
      Object.assign(now, r);
      await db.write([['expenses', now.id, now]]);
    }
  } finally {
    converting = false;
    render();
    if (again) { again = false; convertPending(); }
  }
}
addEventListener('online', convertPending);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { convertPending(); } });

// ---------- trips ----------
function trips() {
  const sorted = [...state.trips].sort((a, b) => b.start.localeCompare(a.start));
  const last = state.settings.backup;
  openSheet(html`<h2>Your trips</h2><button class="go" data-act="new-trip">Start a trip</button>
    ${sorted.map((t) => html`<button class="row" data-act="pick-trip" data-id="${t.id}"><b>${t.name}${t.id === trip()?.id ? ' (open now)' : ''}</b><b class="num">${money(summarise(inTrip(t.id), state.estimates).total, 'USD')}</b><small>${showRange(t.start, t.end)}</small></button>`)}
    ${trip() ? html`<button class="alt" data-act="edit-trip">Edit ${trip().name}</button>` : ''}
    <button class="alt" data-act="cards">Your cards</button>
    <div class="note"><b>Your records are only on this phone.</b> Save a backup now and then, and keep it in your email or cloud drive. Last backup: ${last ? showDate(last, { day: 'numeric', month: 'short', year: 'numeric' }) : 'never'}.<br><button data-act="backup">Save a backup</button><button data-act="restore">Restore</button></div>`);
}
function tripForm(t) {
  const prev = [...state.trips].sort((a, b) => b.createdAt - a.createdAt)[0];
  const v = t || { name: '', start: today(), end: '', currency: prev?.currency || 'GBP', payment: prev?.payment || BUILT_IN[0], traveller: prev?.traveller || '', purpose: '' };
  openSheet(html`<h2>${t ? 'Edit trip' : 'Start a trip'}</h2><form id="trip-form" data-id="${t?.id || ''}">
    <label for="t-name">Where to<input id="t-name" name="name" required placeholder="London, January" autocomplete="off" value="${v.name}"></label>
    <div class="two"><label for="t-start">From<input id="t-start" name="start" type="date" required value="${v.start}"></label><label for="t-end">To (optional)<input id="t-end" name="end" type="date" value="${v.end}"></label></div>
    <label for="t-currency">Money used there<select id="t-currency" name="currency">${currencyOptions(v.currency)}</select></label>
    <label for="t-payment">Usually pay with<select id="t-payment" name="payment">${paymentOptions(v.payment)}</select></label>
    <label for="t-purpose">Reason for the trip (optional)<input id="t-purpose" name="purpose" value="${v.purpose}" autocomplete="off"></label>
    <label for="t-traveller">Your name, for the report (optional)<input id="t-traveller" name="traveller" value="${v.traveller}" autocomplete="name"></label>
    <button class="go">${t ? 'Save' : 'Start trip'}</button></form>${t ? html`<button class="alt danger" data-act="delete-trip" data-id="${t.id}">Delete trip</button>` : ''}`);
}
sheet.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = ev.target, data = Object.fromEntries(new FormData(f));
  for (const k in data) data[k] = data[k].trim();
  if (!data.name) return f.elements.name.focus();
  if (data.end && data.end < data.start) { alert('The end date is before the start date.'); return; }
  const old = state.trips.find((t) => t.id === f.dataset.id);
  const t = { id: newId(), createdAt: Date.now(), ...old, ...data };
  await db.write([['trips', t.id, t]]);
  state.trips = [...state.trips.filter((x) => x.id !== t.id), t];
  await setSetting('trip', t.id);
  navigator.storage?.persist?.();
  closeSheet(); render();
});
async function deleteTrip(id) {
  const t = state.trips.find((x) => x.id === id), list = inTrip(id);
  if (!confirm(`Delete ${t.name} and its ${list.length} expenses? This cannot be undone.`)) return;
  await db.write([['trips', id, undefined], ...list.flatMap((e) => [['expenses', e.id, undefined], ['receipts', e.id, undefined]])]);
  state.trips = state.trips.filter((x) => x.id !== id);
  state.expenses = state.expenses.filter((e) => e.tripId !== id);
  await setSetting('trip', [...state.trips].sort((a, b) => b.start.localeCompare(a.start))[0]?.id || null);
  closeSheet(); render();
}

// ---------- cards ----------
const cardBox = $('#card');
function cardList() {
  openSheet(html`<h2>Your cards</h2><p class="said">Add each card you use. Then say its name with an expense, such as “taxi 20 pounds on my Amex”.</p>
    ${cards().map((c) => html`<button class="row" data-act="edit-card" data-id="${c.id}"><b>${cardLabel(c)}</b><b>Edit</b><small>${c.company ? 'Company pays' : 'Personal, to be paid back'}</small></button>`)}
    <button class="go" data-act="new-card">Add a card</button>`);
}
let afterCard = null; // called with the new card's label, or null if closed without saving
function cardForm(c, done) {
  afterCard = done;
  cardBox.innerHTML = html`<form class="sheet" data-id="${c?.id || ''}" novalidate><h2>${c ? 'Edit card' : 'Add a card'}</h2>
    <label for="c-name">Name you will say<input id="c-name" name="name" maxlength="30" placeholder="Chase Sapphire" autocomplete="off" value="${c?.name || ''}"></label>
    <label for="c-last4">Last 4 digits (optional)<input id="c-last4" name="last4" inputmode="numeric" maxlength="4" autocomplete="off" value="${c?.last4 || ''}"></label>
    <label for="c-kind">Whose card is it<select id="c-kind" name="kind">${options(['Mine, to be paid back', 'Company card'], c?.company ? 'Company card' : '')}</select></label>
    <p class="convert warn" role="alert"></p>
    <button class="go">Save card</button>${c ? html`<button type="button" class="alt danger" data-act="delete-card" data-id="${c.id}">Delete card</button>` : ''}<button type="button" class="close" data-act="close-card">Close</button></form>`;
  cardBox.showModal();
  $('#c-name').focus();
}
cardBox.addEventListener('close', () => { const done = afterCard; afterCard = null; done?.(null); });
cardBox.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = ev.target, v = (n) => f.elements[n].value.trim().replace(/\s+/g, ' ');
  const old = cards().find((c) => c.id === f.dataset.id);
  const card = { id: old?.id || newId(), name: v('name'), last4: v('last4'), company: v('kind') === 'Company card' };
  const others = cards().filter((c) => c.id !== card.id);
  const problem = cardProblem(card, others);
  if (problem) { $('.convert', f).textContent = problem; return; }
  $('.go', f).disabled = true; // a double tap must not add it twice
  await saveCards(old ? cards().map((c) => (c.id === old.id ? card : c)) : [...cards(), card], old && cardLabel(old), card);
  const done = afterCard;
  afterCard = null;
  cardBox.close();
  done?.(cardLabel(card));
});
// Stores the list, and carries a rename or a change of kind through to past expenses.
async function saveCards(list, from, card) {
  const to = card && cardLabel(card), rows = [['settings', 'cards', list]];
  const expenses = state.expenses.map((e) => (from && card && e.payment === from ? { ...e, payment: to, company: card.company } : e));
  const allTrips = state.trips.map((t) => (from && t.payment === from ? { ...t, payment: to || BUILT_IN[0] } : t));
  expenses.forEach((e, i) => { if (e !== state.expenses[i]) rows.push(['expenses', e.id, e]); });
  allTrips.forEach((t, i) => { if (t !== state.trips[i]) rows.push(['trips', t.id, t]); });
  await db.write(rows);
  state.settings.cards = list; state.expenses = expenses; state.trips = allTrips;
  render();
}
async function deleteCard(id) {
  const c = cards().find((x) => x.id === id);
  if (!confirm(`Delete ${cardLabel(c)}? Expenses already paid with it keep its name.`)) return;
  await saveCards(cards().filter((x) => x.id !== id), cardLabel(c), null);
  cardBox.close();
}
// "+ Add a card" chosen in any "paid with" list
const lastPayment = new WeakMap();
sheet.addEventListener('focusin', (ev) => { if (ev.target.name === 'payment') lastPayment.set(ev.target, ev.target.value); });
sheet.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.name !== 'payment') return;
  if (el.value !== ADD_CARD) { lastPayment.set(el, el.value); return; }
  const before = lastPayment.get(el) || $('option[selected]', el)?.value || BUILT_IN[0];
  el.value = before;
  cardForm(null, (label) => {
    if (label) for (const s of $$('[name=payment]', sheet)) s.innerHTML = show(paymentOptions(s === el ? label : s.value));
    lastPayment.set(el, el.value);
  });
});

// ---------- report ----------
let pdfReady = null;
function report() {
  const t = trip(), list = inTrip(), s = summarise(list, state.estimates);
  if (!list.length) return toast('Add an expense first');
  const table = (title, rows, spent) => html`<table><thead><tr><th>${title}</th>${spent ? html`<th>Spent</th>` : ''}<th>USD</th></tr></thead><tbody>
    ${rows.map((r) => html`<tr><td>${r.name}</td>${spent ? html`<td class="num">${money(r.amount, r.name)}</td>` : ''}<td class="num">${money(r.usd, 'USD')}</td></tr>`)}</tbody></table>`;
  openSheet(html`<h2>${t.name}</h2><p class="said">${showRange(t.start, t.end)}, ${s.count} ${s.count === 1 ? 'expense' : 'expenses'}</p>
    <p class="big num">${s.estimated ? '≈ ' : ''}${money(s.total, 'USD')}</p>
    ${s.company ? html`<p>${money(s.owed, 'USD')} to be paid back to you. ${money(s.company, 'USD')} was on the company card.</p>` : ''}
    ${s.missing ? html`<p class="note warn">${s.missing} not converted yet, so not in the total.</p>` : ''}
    ${s.estimated ? html`<p class="note">${s.estimated} converted with an estimated rate. Go online before sending.</p>` : ''}
    ${s.noReceipt ? html`<p class="said">${s.noReceipt} without a receipt photo.</p>` : ''}
    <button class="go" data-act="pdf">Send report (PDF)</button><button class="alt" data-act="csv">Send spreadsheet (CSV)</button>
    ${table('Category', s.categories)}${table('Currency', s.currencies, true)}${s.payments.length > 1 ? table('Card or cash', s.payments) : ''}${s.clients.length ? table('Client', s.clients) : ''}`);
  // Made ahead of the tap: iPhones only allow sharing straight after one.
  pdfReady = toPDF(t, list, { ...state.estimates }, (id) => db.get('receipts', id));
  pdfReady.catch(() => {});
}
const fileName = (ext) => `${trip().name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'trip'}-expenses.${ext}`;
async function send(blob, name, type) {
  const file = new File([blob], name, { type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return true;
}

// ---------- backup ----------
async function backup() {
  const receipts = {};
  for (const e of state.expenses) if (e.hasReceipt) receipts[e.id] = await db.get('receipts', e.id);
  const blob = new Blob([JSON.stringify({ app: 'trip-expenses', version: 1, cards: cards(), trips: state.trips, expenses: state.expenses, receipts })], { type: 'application/json' });
  if (await send(blob, `trip-expenses-backup-${today()}.json`, 'application/json')) { await setSetting('backup', today()); trips(); }
}
const isDate = (d) => /^\d{4}-\d\d-\d\d$/.test(d);
$('#restore').onchange = async (ev) => {
  const file = ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  try {
    const d = JSON.parse(await file.text());
    const good = d.app === 'trip-expenses' && d.trips.every((t) => t.id && t.name && isDate(t.start) && CODES.includes(t.currency))
      && d.expenses.every((e) => e.id && e.tripId && isDate(e.date) && CODES.includes(e.currency) && e.amount > 0);
    if (!good) throw new Error('bad file');
    const receipts = Object.entries(d.receipts || {}).filter(([, v]) => String(v).startsWith('data:image/jpeg;base64,'));
    if (!confirm(`Add ${d.trips.length} trips and ${d.expenses.length} expenses from this backup? Anything already here with the same record is replaced by the backup's copy.`)) return;
    const have = new Set(cards().flatMap((c) => [c.id, cardLabel(c)]));
    const extra = (Array.isArray(d.cards) ? d.cards : []).filter((c) => c.id && typeof c.name === 'string' && c.name && !have.has(c.id) && !have.has(cardLabel(c)))
      .map((c) => ({ id: c.id, name: c.name, last4: /^\d{4}$/.test(c.last4) ? c.last4 : '', company: Boolean(c.company) }));
    await db.write([['settings', 'cards', [...cards(), ...extra]], ...d.trips.map((t) => ['trips', t.id, t]), ...d.expenses.map((e) => ['expenses', e.id, e]), ...receipts.map(([k, v]) => ['receipts', k, v])]);
    await load();
    if (!trip() && d.trips.length) await setSetting('trip', [...d.trips].sort((a, b) => b.start.localeCompare(a.start))[0].id);
    closeSheet(); render(); convertPending(); toast('Backup restored');
  } catch { alert('That file is not a backup from this app, or it is damaged. Nothing was changed.'); }
};

// ---------- events ----------
const actions = {
  close: closeSheet, speak, type: () => typeIt(), report, trips, save, backup,
  'done-speaking': () => { $('.words', sheet).classList.add('hint'); speak.session.stop(); },
  typed: () => { const v = $('#typed').value.trim(); if (v) review(v); else $('#typed').focus(); },
  edit: (el) => edit(el.dataset.id),
  delete: (el) => remove([el.dataset.id]),
  photo: (el) => { photoFor = +el.dataset.i; $('#photo').click(); },
  'no-photo': (el) => { forms[+el.dataset.i].receipt = null; drawReceipt(+el.dataset.i); },
  'new-trip': () => tripForm(), 'edit-trip': () => tripForm(trip()), 'delete-trip': (el) => deleteTrip(el.dataset.id),
  'pick-trip': async (el) => { await setSetting('trip', el.dataset.id); closeSheet(); render(); },
  cards: cardList, 'new-card': () => cardForm(null, cardList), 'edit-card': (el) => cardForm(cards().find((c) => c.id === el.dataset.id), cardList),
  'delete-card': (el) => deleteCard(el.dataset.id), 'close-card': () => cardBox.close(),
  restore: () => $('#restore').click(),
  pdf: async (el) => {
    el.disabled = true;
    try { await send(await pdfReady, fileName('pdf'), 'application/pdf'); } catch { alert('The PDF could not be made. Please try again.'); }
    el.disabled = false;
  },
  csv: () => send(new Blob([toCSV(trip(), inTrip(), state.estimates)]), fileName('csv'), 'text/csv'),
  'hide-install': async () => { await setSetting('hideInstall', true); render(); },
  install: async () => { state.install.prompt(); await state.install.userChoice; state.install = null; render(); },
};
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (el) actions[el.dataset.act](el);
});
sheet.addEventListener('change', (ev) => { const f = ev.target.closest('[data-form]'); if (f) drawConversion(+f.dataset.form); });
sheet.addEventListener('input', (ev) => { if (/^(amount|usdActual)$/.test(ev.target.name)) { ev.target.removeAttribute('aria-invalid'); drawConversion(+ev.target.closest('[data-form]').dataset.form); } });

// ---------- start ----------
async function load() {
  [state.trips, state.expenses] = await Promise.all([db.all('trips'), db.all('expenses')]);
  for (const k of ['trip', 'hideInstall', 'backup', 'cards']) state.settings[k] = await db.get('settings', k);
}
try {
  await load();
  render();
  convertPending();
} catch (e) {
  console.error(e);
  app.innerHTML = html`<main><div class="empty"><h2>This browser is not letting the app save records</h2><p>Private browsing can cause this. Open the app in a normal Safari or Chrome window.</p></div></main>`;
}
navigator.serviceWorker?.register('sw.js').catch(() => {});
