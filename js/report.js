// Totals, CSV and PDF for one trip.
import { money, roundTo, decimals } from './currencies.js';
import { showDate, showRange, today } from './dates.js';

/** USD value of an expense: {value, kind}, where kind is actual | rate | estimate | none. */
export function usdOf(e, estimates = {}) {
  if (e.usdActual != null) return { value: e.usdActual, kind: 'actual' };
  if (e.currency === 'USD') return { value: roundTo(e.amount, 'USD'), kind: 'rate' };
  if (e.rate) return { value: roundTo(e.amount * e.rate, 'USD'), kind: 'rate' };
  if (estimates[e.currency]) return { value: roundTo(e.amount * estimates[e.currency].rate, 'USD'), kind: 'estimate' };
  return { value: 0, kind: 'none' };
}

export function summarise(expenses, estimates = {}) {
  const s = { total: 0, owed: 0, company: 0, estimated: 0, missing: 0, noReceipt: 0, count: expenses.length, categories: [], currencies: [], clients: [], payments: [] };
  const maps = { categories: new Map(), currencies: new Map(), clients: new Map(), payments: new Map() };
  const add = (map, key, usd, amount) => {
    const row = map.get(key) || { name: key, usd: 0, amount: 0, count: 0 };
    row.usd = roundTo(row.usd + usd, 'USD'); row.amount += amount; row.count++;
    map.set(key, row);
  };
  for (const e of expenses) {
    const { value, kind } = usdOf(e, estimates);
    s.total += value;
    if (e.company ?? e.payment === 'Company card') s.company += value; else s.owed += value;
    if (kind === 'estimate') s.estimated++;
    if (kind === 'none') s.missing++;
    if (!e.hasReceipt) s.noReceipt++;
    add(maps.categories, e.category, value, 0);
    add(maps.currencies, e.currency, value, e.amount);
    add(maps.payments, e.payment, value, 0);
    if (e.client) add(maps.clients, e.client, value, 0);
  }
  for (const k of ['total', 'owed', 'company']) s[k] = roundTo(s[k], 'USD');
  for (const k in maps) s[k] = [...maps[k].values()].sort((a, b) => b.usd - a.usd);
  return s;
}

const byDate = (a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt;
const rateNote = (e, est) => {
  const { kind } = usdOf(e, est);
  if (kind === 'actual') return 'As charged';
  if (kind === 'estimate') return 'Estimate';
  if (kind === 'none') return 'No rate yet';
  return e.currency === 'USD' ? '' : e.rate.toPrecision(5);
};

export function toCSV(trip, expenses, est) {
  const cell = (v) => {
    let s = String(v ?? '');
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; // never run as a formula
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [['Trip', 'Date', 'Description', 'Category', 'Client / guests', 'Place', 'Paid with', 'Amount', 'Currency', 'Rate to USD', 'Rate date', 'USD', 'USD basis', 'Receipt']];
  for (const e of [...expenses].sort(byDate)) {
    const { value, kind } = usdOf(e, est);
    rows.push([trip.name, e.date, e.description, e.category, e.client, e.place, e.payment, e.amount.toFixed(decimals(e.currency)), e.currency,
      kind === 'rate' && e.rate ? +e.rate.toPrecision(8) : '', kind === 'rate' && e.rate ? e.rateDate : '',
      kind === 'none' ? '' : value.toFixed(2), { actual: 'as charged', rate: 'daily rate', estimate: 'estimate', none: 'no rate yet' }[kind], e.hasReceipt ? 'yes' : 'no']);
  }
  return `\uFEFF${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}

// The PDF's built-in font covers Western European letters only.
const pdfText = (s) => String(s ?? '').replace(/[łŁıđĐ]/g, (c) => ({ ł: 'l', Ł: 'L', ı: 'i', đ: 'd', Đ: 'D' }[c]))
  .replace(/[^\u0000-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u20ac]/g, (c) => c.normalize('NFKD').replace(/[^\u0000-\u00ff]/g, '') || '?');

const script = (src) => new Promise((ok, fail) => {
  if (document.querySelector(`script[src="${src}"]`)?.dataset.ready) return ok();
  const el = Object.assign(document.createElement('script'), { src });
  el.onload = () => { el.dataset.ready = 1; ok(); };
  el.onerror = () => { el.remove(); fail(new Error('Could not load the PDF tools')); };
  document.head.append(el);
});

export async function toPDF(trip, expenses, est, getReceipt) {
  await script('vendor/jspdf.umd.min.js');
  await script('vendor/jspdf.plugin.autotable.min.js');
  const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 40;
  const list = [...expenses].sort(byDate);
  const s = summarise(list, est);
  const text = (str, x, y, size, style = 'normal', opts) => doc.setFont('helvetica', style).setFontSize(size).text(pdfText(str), x, y, opts);

  doc.setFillColor(255, 208, 0).rect(0, 0, W, 112, 'F');
  text('Expense report', M, 38, 11);
  text(doc.splitTextToSize(pdfText(trip.name), W - 2 * M - 170)[0], M, 64, 22, 'bold');
  text([trip.traveller, showRange(trip.start, trip.end)].filter(Boolean).join('  |  '), M, 86, 11);
  text('Total', W - M, 38, 11, 'normal', { align: 'right' });
  text(money(s.total, 'USD'), W - M, 64, 22, 'bold', { align: 'right' });
  if (s.company) text(`To reimburse: ${money(s.owed, 'USD')}`, W - M, 86, 11, 'normal', { align: 'right' });

  let y = 134;
  if (trip.purpose) { const lines = doc.splitTextToSize(pdfText(`Purpose: ${trip.purpose}`), W - 2 * M); text(lines.join('\n'), M, y, 10); y += lines.length * 13 + 4; }
  const warn = [];
  if (s.missing) warn.push(`${s.missing} expense(s) have no exchange rate yet and are NOT in the total.`);
  if (s.estimated) warn.push(`${s.estimated} expense(s) use an estimated exchange rate.`);
  if (warn.length) { doc.setTextColor(180, 20, 20); text(warn.join(' '), M, y, 10, 'bold'); doc.setTextColor(0); y += 16; }

  const base = { margin: { left: M, right: M, bottom: 44 }, theme: 'plain', styles: { font: 'helvetica', fontSize: 9, cellPadding: { top: 5, bottom: 5, left: 4, right: 4 }, lineColor: 210, lineWidth: { bottom: 0.5 }, textColor: 20 }, headStyles: { fontStyle: 'bold', lineColor: 20, lineWidth: { bottom: 1 } } };
  let n = 0;
  const receiptNo = new Map(list.filter((e) => e.hasReceipt).map((e) => [e.id, ++n]));
  doc.autoTable({
    ...base, startY: y,
    head: [['Date', 'Expense', 'Category', 'Paid with', 'Amount', 'Rate', 'USD', 'Rcpt']],
    body: list.map((e) => [showDate(e.date, { day: 'numeric', month: 'short' }),
      pdfText([e.description || e.category, [e.client && `Client: ${e.client}`, e.place && `At: ${e.place}`].filter(Boolean).join('  ')].filter(Boolean).join('\n')),
      e.category, pdfText(e.payment), `${e.amount.toFixed(decimals(e.currency))} ${e.currency}`, rateNote(e, est),
      usdOf(e, est).kind === 'none' ? '-' : usdOf(e, est).value.toFixed(2), receiptNo.has(e.id) ? `#${receiptNo.get(e.id)}` : '']),
    foot: [[{ content: 'Total USD', colSpan: 6, styles: { halign: 'right' } }, { content: s.total.toFixed(2), styles: { halign: 'right' } }, '']],
    showFoot: 'lastPage', footStyles: { fontStyle: 'bold', fontSize: 10 },
    rowPageBreak: 'avoid',
    columnStyles: { 0: { cellWidth: 42 }, 2: { cellWidth: 72 }, 3: { cellWidth: 62 }, 4: { cellWidth: 74, halign: 'right' }, 5: { cellWidth: 54, halign: 'right' }, 6: { cellWidth: 54, halign: 'right' }, 7: { cellWidth: 30 } },
    didParseCell: (d) => { if (d.section === 'head' && d.column.index >= 4 && d.column.index <= 6) d.cell.styles.halign = 'right'; },
  });
  const totals = (title, rows, col) => doc.autoTable({
    ...base, startY: doc.lastAutoTable.finalY + 22, tableWidth: 300, head: [[title, ...(col ? [col] : []), 'USD']],
    body: rows, columnStyles: { [col ? 2 : 1]: { halign: 'right' }, ...(col && { 1: { halign: 'right' } }) },
    didParseCell: (d) => { if (d.section === 'head' && d.column.index) d.cell.styles.halign = 'right'; }, pageBreak: 'avoid',
  });
  totals('By category', s.categories.map((c) => [c.name, c.usd.toFixed(2)]));
  totals('By currency', s.currencies.map((c) => [c.name, c.amount.toFixed(decimals(c.name)), c.usd.toFixed(2)]), 'Spent');
  if (s.payments.length > 1) totals('By card or cash', s.payments.map((c) => [pdfText(c.name), c.usd.toFixed(2)]));
  if (s.clients.length) totals('By client', s.clients.map((c) => [pdfText(c.name), c.usd.toFixed(2)]));

  for (const e of list.filter((x) => x.hasReceipt)) {
    const img = await getReceipt(e.id);
    if (!img) continue;
    doc.addPage();
    text(`Receipt #${receiptNo.get(e.id)}`, M, 44, 14, 'bold');
    text(doc.splitTextToSize(pdfText(`${showDate(e.date)}  |  ${e.description || e.category}  |  ${e.amount.toFixed(decimals(e.currency))} ${e.currency}`), W - 2 * M)[0], M, 62, 10);
    const p = doc.getImageProperties(img);
    const k = Math.min((W - 2 * M) / p.width, (H - 80 - 50) / p.height);
    doc.addImage(img, 'JPEG', M, 80, p.width * k, p.height * k);
  }
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setTextColor(110);
    text(`Created ${showDate(today(), { day: 'numeric', month: 'short', year: 'numeric' })}. USD at the daily market rate for each expense date unless marked "As charged".`, M, H - 22, 8);
    text(`${i} / ${pages}`, W - M, H - 22, 8, 'normal', { align: 'right' });
  }
  return doc.output('blob');
}
