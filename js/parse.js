// Turns a spoken sentence into one or more expenses. Runs entirely on the
// phone: no account, no API key, works offline.
import { SYMBOL_RE, CODE_RE, NAME_RE, resolveCurrency, roundTo } from './currencies.js';
import { BUILT_IN, cardRules, isCompany, cardLabel } from './cards.js';
import { iso, toDate, addDays } from './dates.js';

export const CATEGORIES = ['Meals', 'Client meals', 'Taxi & transport', 'Flights', 'Hotel', 'Phone & internet', 'Entertainment', 'Gifts', 'Supplies', 'Tips & fees', 'Other'];

// ---------- numbers ----------
const UNITS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALE = { hundred: 100, thousand: 1000, million: 1e6 };
const curAfter = new RegExp(`^\\s*(?:${NAME_RE})\\b`);

export function wordsToDigits(text) {
  const src = text.replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)-(?=[a-z])/gi, '$1 ');
  const toks = src.match(/\s+|[^\s]+/g) || [];
  const out = [];
  let i = 0;
  const word = (k) => (toks[k] || '').toLowerCase().replace(/[.,;!?]+$/, '');
  const punct = (k) => (toks[k] || '').match(/[.,;!?]+$/)?.[0] || '';
  while (i < toks.length) {
    const w = word(i);
    const digitScale = /^\d+(\.\d+)?$/.test(w) && SCALE[word(i + 2)];
    const article = w === 'a' && SCALE[word(i + 2)];
    const starts = w in UNITS || w in TENS || digitScale || article;
    if (!starts) { out.push(toks[i++]); continue; }
    let total = 0, group = 0, last = 99, k = i, end = i, n = 0;
    for (;;) {
      const t = word(k);
      if (n === 0 && digitScale) { group = Number(t); last = 0; }
      else if (n === 0 && article) { group = 1; last = 0; }
      else if (t in TENS && last > 10) { group += TENS[t]; last = 10; }
      else if (t in UNITS && last > 1 && !(last === 10 && UNITS[t] > 9)) { group += UNITS[t]; last = 1; }
      else if (t in SCALE) {
        if (t === 'hundred') group = Math.max(group, 1) * 100;
        else { total += Math.max(group, 1) * SCALE[t]; group = 0; }
        last = 99;
      } else if (t === 'and' && word(k - 2) in SCALE && (word(k + 2) in UNITS || word(k + 2) in TENS)
        // "taxi one hundred and two coffees ..." is rare; "a hundred and two" is not
      ) { k += 2; continue; }
      else break;
      n++; end = k;
      if (punct(k)) break;
      k += 2;
    }
    let value = String(total + group);
    if (word(end + 2) === 'point' && !punct(end)) {
      let d = '', j = end + 4;
      while (word(j) in UNITS && UNITS[word(j)] < 10 || word(j) === 'zero' || word(j) === 'oh') { d += UNITS[word(j)] ?? 0; end = j; j += 2; if (punct(end)) break; }
      if (!d && word(j) in TENS) { d = String(TENS[word(j)]); end = j; if (word(j + 2) in UNITS) { d = String(+d + UNITS[word(j + 2)]); end = j + 2; } }
      if (d) value += `.${d}`;
    }
    // "one way ticket" stays as words; "one pound" does not
    if (n === 1 && w === 'one' && !curAfter.test(toks.slice(i + 1).join(''))) { out.push(toks[i++]); continue; }
    out.push(value + punct(end));
    i = end + 1;
  }
  return out.join('');
}

const NUM = '\\d{1,3}(?:,\\d{3})+(?:\\.\\d{1,3})?|\\d+(?:[.,]\\d{1,3})?';
const toNumber = (s) => Number(/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.'));
const CUR_ANY = `(?:${NAME_RE}|(?:${CODE_RE})\\b|${SYMBOL_RE})`;

function normalise(raw) {
  let t = ` ${raw} `.replace(/\s+/g, ' ').trim();
  t = t.replace(/\b(Mr|Mrs|Ms|Dr|St|Prof)\.(?=\s)/gi, '$1');
  t = wordsToDigits(t);
  t = t.replace(/\b(\d+(?:\.\d+)?) ?k\b/gi, (_, n) => String(Number(n) * 1000));
  // "45 pounds and 50 pence", "45 euros 50", "£45 and 50p"
  t = t.replace(new RegExp(`(\\d+) ?(${NAME_RE})\\b(?: and)? (\\d{1,2}) ?(?:pence|cents?|p|c|piasters?|piastres?|fils)\\b`, 'g'), (_, a, c, b) => `${a}.${b.padStart(2, '0')} ${c}`);
  t = t.replace(new RegExp(`(${SYMBOL_RE}) ?(\\d+)(?: and)? (\\d{1,2}) ?(?:pence|cents?|p|c)\\b`, 'g'), (_, c, a, b) => `${c}${a}.${b.padStart(2, '0')}`);
  t = t.replace(new RegExp(`(\\d+) ?(${NAME_RE}) (\\d{2})(?=$|[,.;]?\\s+(?:for|on|and|at|with)\\b|[,.;](?:\\s|$))`, 'g'), '$1.$3 $2');
  // "forty five fifty" -> 45.50
  t = t.replace(/(^|\s)(\d{1,3}) (\d{2})(?=$|[\s,.;])/g, (all, sp, a, b, at) =>
    (new RegExp(`\\b(?:${MONTH_RE}|room|flight|gate|bus|(?:dinner|lunch|breakfast|brunch|meal|drinks|table|room|tickets?) for)$`, 'i').test(t.slice(0, at)) ? all : `${sp}${a}.${b}`));
  // "45, no sorry, 54 pounds": keep only the correction
  t = t.replace(new RegExp(`(?:${SYMBOL_RE})?\\d[\\d.,]*(?: ?${CUR_ANY})?[\\s,.]+(?:(?:no|oh|sorry|actually|i mean|make that|wait|correction|scratch that)[\\s,.]+)+(?:it was |it's )?(?=(?:${SYMBOL_RE})?\\d)`, 'gi'), '');
  return t;
}

// ---------- dates ----------
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH_RE = MONTHS.join('|');

function findDate(text, now) {
  const past = (y, m, d) => {
    let x = new Date(y, m, d, 12);
    if (x.getDate() !== d) return null;
    if (iso(x) > now) x = new Date(y - 1, m, d, 12);
    return iso(x);
  };
  const n = toDate(now);
  const notMoney = `(?!\\d|[.,]\\d| ?${CUR_ANY})`;
  const rules = [
    [/\b(?:the )?day before yesterday\b/i, () => addDays(now, -2)],
    [/\b(?:yesterday(?: (?:morning|afternoon|evening|night))?|last night)\b/i, () => addDays(now, -1)],
    [/\b(\d{1,2}) days? ago\b/i, (m) => addDays(now, -m[1])],
    [new RegExp(`\\b(?:on )?(?:the )?(\\d{1,2})(?:st|nd|rd|th)? (?:of )?(${MONTH_RE})\\b`, 'i'), (m) => past(n.getFullYear(), MONTHS.indexOf(m[2].toLowerCase()), +m[1])],
    [new RegExp(`\\b(?:on )?(${MONTH_RE}) (?:the )?(\\d{1,2})(?:st|nd|rd|th)?${notMoney}`, 'i'), (m) => past(n.getFullYear(), MONTHS.indexOf(m[1].toLowerCase()), +m[2])],
    [/\b(?:on )?the (\d{1,2})(?:st|nd|rd|th)\b/i, (m) => {
      const d = +m[1];
      if (d < 1 || d > 31) return null;
      for (let back = 0; back < 3; back++) {
        const x = new Date(n.getFullYear(), n.getMonth() - back, d, 12);
        if (x.getDate() === d && iso(x) <= now) return iso(x);
      }
      return null;
    }],
    [new RegExp(`\\b(?:on |last |this )*(${DAYS.join('|')})(?: (?:morning|afternoon|evening|night))?\\b`, 'i'), (m) => {
      const back = (n.getDay() - DAYS.indexOf(m[1].toLowerCase()) + 7) % 7;
      return addDays(now, -(back === 0 && /last/i.test(m[0]) ? 7 : back));
    }],
    [/\b(?:today|tonight|this (?:morning|afternoon|evening)|just now)\b/i, () => now],
  ];
  for (const [re, fn] of rules) {
    const m = text.match(re);
    const date = m && fn(m);
    if (date) return { date, start: m.index, end: m.index + m[0].length };
  }
  return null;
}

// ---------- amounts ----------
const VERB = /(?:\b(?:spent|paid|pay|cost(?:s|ing)?|charged(?: me)?|was|were|total(?:led|ed|ling)?(?: of)?|came to|come to|for about|bill(?: of)?|it's|is)(?: (?:me|us|about|around|roughly|a total of|to))*|:)\s*$/i;
const NOT_MONEY_AFTER = /^\s*(?:%|percent|people|persons?|guests?|colleagues?|clients?|of us|others?|nights?|days?|weeks?|hours?|hrs?|minutes?|mins?|km|kilomet(?:er|re)s?|miles?|am|pm|a\.m|p\.m|o'?clock|star|x)(?![a-z])/i;
const NOT_MONEY_BEFORE = /\b(?:room|flight|gate|terminal|platform|number|table|seat|party of|group of|line|route|bus|pier)\s*$/i;

function findAmounts(text, tripCurrency) {
  const found = [];
  const re = new RegExp(NUM, 'g');
  const symBefore = new RegExp(`(?:^|[\\s(])((?:${SYMBOL_RE}|(?:${CODE_RE})))\\s*$`);
  const after = new RegExp(`^\\s*((?:${NAME_RE})\\b|(?:${CODE_RE})\\b|${SYMBOL_RE}(?!\\s?\\d))`);
  for (let m; (m = re.exec(text));) {
    const pre = text.slice(0, m.index), post = text.slice(m.index + m[0].length);
    const value = toNumber(m[0]);
    const a = post.match(after);
    const b = pre.match(symBefore);
    let start = m.index, end = m.index + m[0].length, strength, currency = null;
    const taken = found.length ? found[found.length - 1].end : 0;
    const bStart = b ? pre.length - b[0].length + b[0].indexOf(b[1]) : -1;
    if (a) { currency = resolveCurrency(a[1], tripCurrency); end += a[0].length; }
    if (!currency && b && bStart >= taken) { currency = resolveCurrency(b[1], tripCurrency); start = bStart; }
    if (currency) strength = 3;
    else if (/^\s*(?:pence|cents?)\b/i.test(post)) {
      found.push({ start, end: end + post.match(/^\s*\w+/)[0].length, value: value / 100, currency: null, strength: 3 });
      continue;
    } else if (/[\w.:/-]$/.test(pre) || /^(?:[a-z\d]|[:/-]\d)/i.test(post)) continue;
    else if (NOT_MONEY_AFTER.test(post) || NOT_MONEY_BEFORE.test(pre)) continue;
    else if (VERB.test(pre)) strength = 2;
    else if (/^\s*(?:$|[,.;\u0001\u0003]|(?:for|on|and|with|at|to|in|from|then|plus)\b)/i.test(post) && !(/\bfor\s*$/i.test(pre) && value <= 12)) strength = 2;
    else strength = 1;
    if (value > 0) found.push({ start, end, value, currency, strength });
  }
  return found;
}

// ---------- splitting ----------
const SEP = /(?:[;.,]\s+(?:(?:and|then|also|plus)\s+)*|\s+(?:(?:and|then|also|plus)\s+)+)/gi;
const FILLER = /^(?:[\s,.;:-]+|(?:um+|uh+|er+|okay|ok|so|then|and|also|plus|hey|i|i've|we|have|just|had to|spent|spend|paid|pay|add|record|log|expense|another|for|on|of|it|was|that|cost|about|around|a total of)(?=[\s,.;]|$))+/i;

function split(text, amounts) {
  if (amounts.length < 2) return [[0, text.length]];
  const cuts = [];
  for (let i = 1; i < amounts.length; i++) {
    const a = amounts[i - 1].end, b = amounts[i].start;
    const between = text.slice(a, b);
    // Skip a separator that sits right after a preposition phrase start ("for Bob and Ann")
    const seps = [...between.matchAll(SEP)];
    const leading = text.slice(i > 1 ? cuts[i - 2][1] : 0, amounts[i - 1].start).replace(/[\u0001\u0003]+/g, ' ').replace(FILLER, '').trim();
    if (seps.length) {
      // Amount said first ("20 for tea and cake, 15 for a taxi"): cut at the last
      // separator. Amount said last: cut at the first one.
      const s = leading ? seps[0] : seps[seps.length - 1];
      cuts.push([a + s.index, a + s.index + s[0].length]);
    } else {
      // "taxi 20 pounds on my Visa lunch 15 pounds": the card belongs to the taxi
      const card = between.match(/^\s*\u0003+/)?.[0].length || 0;
      cuts.push(leading ? [a + card, a + card] : [b, b]);
    }
  }
  const out = [];
  let from = 0;
  for (const [s, e] of cuts) { out.push([from, s]); from = e; }
  out.push([from, text.length]);
  return out;
}

// ---------- details ----------
const TRANSPORT = 'taxis?|cabs?|ubers?|lyft|careem|bolt|trains?|tube|metro|subway|underground|bus|buses|tram|ferry|parking|car park|tolls?|petrol|gas|fuel|diesel|car hire|hire car|car rental|rental car|rented a car|eurostar|heathrow express|shuttle|chauffeur|limo|transport';
const CATEGORY_RULES = [
  ['Meals', 'uber eats|deliveroo|room service|hotel (?:breakfast|lunch|dinner|restaurant|bar)|(?:airport|train|flight|station) (?:breakfast|lunch|dinner|food|coffee|snacks?)'],
  ['Flights', 'airport lounge'],
  ['Phone & internet', '(?:hotel|airport|flight|plane) (?:wi-?fi|internet)'],
];
const CATEGORY_WORDS = [
  ['Meals', 'breakfast|brunch|lunch(?:es)?|dinners?|supper|meals?|food|restaurant|coffees?|cafe|café|tea|snacks?|drinks?|beers?|wine|gin|whisky|whiskey|cocktails?|juice|soda|crisps|burgers?|sushi|curry|steak|pub|bar|starbucks|costa|pret|mcdonald\'?s|pizza|sandwich(?:es)?|water|groceries|ate|eat'],
  ['Taxi & transport', TRANSPORT],
  ['Flights', 'flights?|airlines?|plane|airfare|baggage|luggage|boarding|airways|lounge'],
  ['Hotel', 'hotels?|airbnb|accommodation|lodging|hostel|marriott|hilton|hyatt|sheraton|city tax'],
  ['Phone & internet', 'sim|esim|roaming|phone|wi-?fi|internet|data plan|mobile data'],
  ['Entertainment', 'theatre|theater|concert|golf|museum|show|match|game|cinema|movie'],
  ['Gifts', 'gifts?|flowers|present|souvenirs?|chocolates'],
  ['Supplies', 'printing|printer|stationery|office supplies|charger|adapter|adaptor|cable|pens?|notebook|paper|courier|postage|shipping'],
  ['Tips & fees', 'tips?|tipped|gratuity|visa|fees?|atm|bank charge|porter|registration'],
].map(([c, w]) => [c, new RegExp(`\\b(?:${w})\\b`, 'i')]);

function categorise(text, client) {
  let cat = CATEGORY_RULES.find(([, w]) => new RegExp(`\\b(?:${w})\\b`, 'i').test(text))?.[0];
  if (!cat) {
    let best = Infinity;
    for (const [c, re] of CATEGORY_WORDS) {
      const m = text.match(re);
      if (m && m.index < best) { best = m.index; cat = c; }
    }
  }
  if (cat === 'Meals' && (client || /\bclients?\b/i.test(text))) return 'Client meals';
  return cat || 'Other';
}

const STOP = '(?=$|[,.;]|\\s+(?:at|in|on|for|to|out|spent|spending|paid|cost|costs|costing|was|were|came|total|using|by|near|which|that|this|yesterday|today|with|around|about|it)\\b)';
const NOT_CLIENT = new RegExp(`^(?:(?:a|an|the|my|our|some)\\s+)?(?:${TRANSPORT}|flight|plane|lift|walk|cash|card|(?:personal|company|corporate|credit|debit|business|own|visa) (?:\\w+ )?card|visa|amex|tip|breakfast|lunch|dinner|drinks|meals?|coffee|event|meeting|gifts?|wi-?fi|\\d.*|it|me|myself)\\b`, 'i');

function findClient(text) {
  for (const re of [
    new RegExp(`\\b(?:took|take|taking|treated|invited|hosted|entertained)\\s+(.+?)(?:\\s+out)?${STOP}`, 'i'),
    new RegExp(`\\b(?:with|client|meeting|met)\\s+(.+?)${STOP}`, 'i'),
  ]) {
    const name = text.match(re)?.[1].trim();
    if (name && !NOT_CLIENT.test(name)) return name.replace(/^the\s+(?=client\b)/i, '');
  }
  return '';
}

function findPlace(text) {
  const m = text.match(new RegExp(`\\bat\\s+(?!(?:about|around|lunch|dinner|breakfast|noon|night|midnight|work|least|\\d))(.+?)${STOP}`, 'i'));
  return m ? m[1].trim() : '';
}

const PAY_RULES = [
  ['Company card', /\s*\b(?:(?:on|with|using|by|via)\s+)?(?:the |my |a )?(?:company|corporate|business|work)(?: credit| debit)? card\b/i],
  ['Personal card', /\s*\b(?:(?:on|with|using|by|via)\s+(?:the |my |a )?(?:own |personal )?(?:credit |debit )?|(?:my )?(?:own |personal |credit |debit )+|my )card\b/i],
  ['Cash', /\s*\b(?:(?:in|with|using|by)\s+)?cash\b/i],
];

// Which card (or cash) each part of the sentence names, with its position.
function findPayments(text, cards, usual) {
  const company = cards.filter((c) => c.company);
  const generic = {
    // "my card" means the usual one if that is a personal card, and so on
    'Personal card': !isCompany(usual, cards) && usual !== 'Cash' ? usual : 'Personal card',
    'Company card': isCompany(usual, cards) ? usual : company.length === 1 ? cardLabel(company[0]) : 'Company card',
    Cash: 'Cash',
  };
  const rules = [...cardRules(cards), ...PAY_RULES.map(([name, re]) => [re, generic[name]])];
  const found = [];
  for (const [re, payment] of rules) {
    for (let m; (m = text.match(re));) {
      found.push({ payment, start: m.index, end: m.index + m[0].length });
      text = text.slice(0, m.index) + '\u0003'.repeat(m[0].length) + text.slice(m.index + m[0].length);
    }
  }
  return { text, found };
}

function describe(text) {
  let s = text.replace(/\s+/g, ' ');
  // drop what is left hanging where the amount was
  s = s.replace(/(?:[\s,]*\b(?:and|i|we|it|that|which|spent|spending|paid|paying|cost(?:s|ing)?|charged|was|were|is|total(?:led)?|the total|the bill|bill|came to|came|me|us|for|about|around|roughly|of|to|a total of))+[\s,.;]*$/i, '');
  s = s.replace(FILLER, '').replace(/^(?:a|an|the|my|some)\s+/i, '');
  s = s.replace(/\s+([,.;])/g, '$1').replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, '');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// "500 zorkmids": a word right after a bare amount that is not part of the
// expense may be a currency the app does not know. Returned so it can be queried.
const ORDINARY = /^(?:for|on|and|with|at|to|in|from|then|plus|by|using|via|including|includes?|total|each|per|a|an|the|my|cash|card|company|personal|corporate|client|business|credit|debit|as|after|before|because|when|while|during|near|around|about|of|or|but|i|we|it|was|spent|paid|cost|altogether|all|only|exactly|please|bucks|today|yesterday)$/i;
function unknownCurrency(after) {
  const word = after.match(/^ ?([\p{L}'’]{3,})/u)?.[1];
  return word && !ORDINARY.test(word) && !CATEGORY_WORDS.some(([, re]) => re.test(word)) ? word : '';
}

/**
 * @param {string} raw what was said
 * @param {{tripCurrency: string, now: string, payment?: string, cards?: object[]}} ctx
 * @returns {Array<object>} at least one draft; amount is null if none was heard
 */
export function parseExpenses(raw, { tripCurrency, now, payment = BUILT_IN[0], cards = [] }) {
  const text = normalise(raw);
  if (!text) return [];
  // Blank dates out first so "the 5th" is never taken for money. Same length keeps offsets.
  let masked = text;
  const dates = [];
  for (let d; dates.length < 10 && (d = findDate(masked, now));) {
    dates.push(d);
    masked = masked.slice(0, d.start) + '\u0001'.repeat(d.end - d.start) + masked.slice(d.end);
  }
  const paid = findPayments(masked, cards, payment);
  masked = paid.text;
  let amounts = findAmounts(masked, tripCurrency);
  const strong = amounts.filter((a) => a.strength >= 2);
  amounts = strong.length ? strong : amounts.slice(-1);

  const drafts = [];
  let carried = null;
  split(masked, amounts).forEach(([from, to], i) => {
    const amt = amounts[i];
    let body = masked.slice(from, to);
    if (amt) body = `${body.slice(0, amt.start - from)} \u0002 ${body.slice(amt.end - from)}`;
    // "2 nights at 150 a night", "3 tickets 20 pounds each"
    if (amt) {
      const unit = body.match(/(?:\bat\s*)?\u0002\s*(?:(?:a|per|each)\s+(night|day|person|head)|each|apiece)\b/i);
      const what = unit?.[1]?.toLowerCase();
      const noun = { night: 'nights?', day: 'days?', person: '(?:people|persons?|of us|guests?)', head: '(?:people|persons?|of us|guests?)' }[what] || '[a-z]+';
      const count = unit && body.replace(/\u0001+/g, ' ').match(new RegExp(`(?:^|\\s)(\\d{1,2}) ${noun}\\b`, 'i'));
      if (unit) body = body.replace(unit[0], count ? '\u0002' : unit[0].replace(/\bat\s*/i, ''));
      if (count) amt.value *= +count[1];
    }
    const own = dates.find((d) => d.start >= from && d.start < to);
    if (own) carried = own.date;
    body = body.replace(/[\u0001\u0003]+/g, ' ');

    const prev = drafts[drafts.length - 1];
    const rest = body.replace(/\u0002/g, ' ').replace(/\s+/g, ' ').trim();
    if (prev && amt && prev.amount != null && (!amt.currency || amt.currency === prev.currency)
      && /^(?:(?:plus|with|and|i|left|gave|a|an|for|the)\s+)*(?:tip|service|service charge|gratuity|tax|vat)$/i.test(rest)) {
      prev.amount = roundTo(prev.amount + amt.value, prev.currency);
      prev.description += ` (incl. ${rest.match(/\w+(?: charge)?$/)[0].toLowerCase()})`;
      return;
    }

    // Read names from each side of the amount, so it never bridges two phrases
    const flat = body.replace(/\s*\u0002\s*/g, ' , ').replace(/\s+/g, ' ').trim();
    const client = findClient(flat);
    // Rejoin the two sides, removing words left hanging by the amount
    const [left, right = ''] = body.split('\u0002');
    const l = left.replace(/(?:[\s,]*\b(?:and|i|we|it|that|which|spent|spending|paid|paying|cost(?:s|ing)?|charged|was|were|is|total(?:led)?|the total|the bill|came to|me|us|about|around|for|of))+\s*$/i, '');
    const joined = l.trim() ? `${l} ${right}` : right;
    drafts.push({
      amount: amt ? roundTo(amt.value, amt.currency || tripCurrency) : null,
      currency: amt?.currency || tripCurrency,
      description: describe(joined),
      category: categorise(flat, client),
      client,
      place: findPlace(flat),
      payment: paid.found.find((p) => p.start >= from && p.start < to)?.payment || payment,
      date: carried || now,
      unknownCurrency: amt && !amt.currency && amt.strength < 3 ? unknownCurrency(masked.slice(amt.end)) : '',
    });
  });
  return drafts;
}
