// Currency names as people say them, and helpers for showing amounts.

// Words shared by several currencies. The trip's own currency wins if it is in
// the list ("pounds" on a Cairo trip is EGP); otherwise the first one is used.
const FAMILIES = {
  dollar: ['USD', 'CAD', 'AUD', 'NZD', 'SGD', 'HKD', 'TWD', 'JMD', 'BBD', 'BSD', 'TTD', 'FJD', 'NAD', 'BZD', 'XCD', 'BMD', 'KYD', 'BND', 'GYD', 'LRD', 'SBD', 'SRD'],
  pound: ['GBP', 'EGP', 'LBP', 'SYP', 'SDG', 'GIP', 'FKP', 'SSP', 'SHP'],
  dirham: ['AED', 'MAD'],
  riyal: ['SAR', 'QAR', 'OMR', 'YER', 'IRR'],
  dinar: ['KWD', 'JOD', 'BHD', 'IQD', 'TND', 'DZD', 'LYD', 'RSD'],
  franc: ['CHF', 'XOF', 'XAF', 'RWF', 'DJF', 'BIF', 'CDF', 'GNF', 'KMF'],
  peso: ['MXN', 'COP', 'ARS', 'CLP', 'PHP', 'UYU', 'DOP', 'CUP'],
  rupee: ['INR', 'PKR', 'LKR', 'NPR', 'MUR', 'SCR'],
  krone: ['NOK', 'DKK', 'SEK', 'ISK'],
  shilling: ['KES', 'UGX', 'TZS', 'SOS'],
  lira: ['TRY', 'LBP', 'SYP'],
  ruble: ['RUB', 'BYN'],
  leu: ['RON', 'MDL'],
  som: ['UZS', 'KGS'],
  manat: ['AZN', 'TMT'],
  kwacha: ['ZMW', 'MWK'],
};
const FAMILY_WORDS = [
  ['dollars?|bucks?', 'dollar'], ['pounds?', 'pound'], ['dirhams?|dirams?', 'dirham'],
  ['riyals?|rials?', 'riyal'], ['dinars?', 'dinar'], ['francs?', 'franc'], ['pesos?', 'peso'],
  ['rupees?', 'rupee'], ['kron(?:e|er|a|or|ur)|crowns?', 'krone'], ['shillings?', 'shilling'],
  ['liras?', 'lira'], ['rubles?|roubles?', 'ruble'], ['lei|leu', 'leu'], ['som|soum|sum', 'som'], ['manats?', 'manat'], ['kwachas?', 'kwacha'],
];
const WORDS = [
  ['quid|sterling|pounds? sterling', 'GBP'], ['euros?', 'EUR'], ['yen', 'JPY'],
  ['yuan|renminbi|rmb', 'CNY'], ['won', 'KRW'], ['baht', 'THB'], ['ringgits?', 'MYR'],
  ['rupiahs?', 'IDR'], ['reais|reals?', 'BRL'], ['rands?', 'ZAR'],
  ['shekels?', 'ILS'], ['zlot(?:y|ys|ies)', 'PLN'], ['forints?', 'HUF'], ['leva?', 'BGN'],
  ['korunas?', 'CZK'], ['nairas?', 'NGN'], ['cedis?', 'GHS'], ['dong', 'VND'],
  ['hryvn(?:ia|ias|a|as|i)|grivnas?', 'UAH'], ['takas?', 'BDT'], ['birrs?', 'ETB'], ['sol|soles', 'PEN'], ['tenges?', 'KZT'], ['laris?', 'GEL'],
  ['drams?', 'AMD'], ['patacas?', 'MOP'], ['afghanis?', 'AFN'], ['leks?|leke', 'ALL'], ['kwanzas?', 'AOA'], ['florins?', 'AWG'],
  ['guilders?', 'XCG'], ['convertible marks?', 'BAM'], ['bolivianos?', 'BOB'], ['ngultrums?', 'BTN'], ['pulas?', 'BWP'],
  ['col(?:o|ó)n(?:es|s)?', 'CRC'], ['escudos?', 'CVE'], ['nakfas?', 'ERN'], ['dalasis?', 'GMD'], ['quetzal(?:s|es)?', 'GTQ'],
  ['lempiras?', 'HNL'], ['gourdes?', 'HTG'], ['riels?', 'KHR'], ['kips?', 'LAK'], ['maloti|loti', 'LSL'], ['ariary', 'MGA'],
  ['denars?', 'MKD'], ['kyats?', 'MMK'], ['tugriks?|togrogs?', 'MNT'], ['ouguiyas?', 'MRU'], ['rufiyaas?', 'MVR'],
  ['metical|meticais|meticals', 'MZN'], ['c(?:o|ó)rdobas?', 'NIO'], ['balboas?', 'PAB'], ['kinas?', 'PGK'], ['guaran(?:i|í)(?:e?s)?', 'PYG'],
  ['leones?', 'SLE'], ['dobras?', 'STN'], ['emalangeni|lilangeni', 'SZL'], ['somonis?', 'TJS'], ["pa'?angas?", 'TOP'],
  ['bol(?:i|í)var(?:es|s)?', 'VES'], ['vatus?', 'VUV'], ['talas?', 'WST'],
];
// "Egyptian pounds", "US dollars", "Saudi riyals"
const NATIONS = {
  'u\\.?s\\.?|american': { dollar: 'USD' }, 'canadian': { dollar: 'CAD' }, 'australian|aussie': { dollar: 'AUD' },
  'new zealand': { dollar: 'NZD' }, 'singapore|singaporean': { dollar: 'SGD' }, 'hong kong': { dollar: 'HKD' },
  'taiwan|taiwanese': { dollar: 'TWD' }, 'british|english|uk': { pound: 'GBP' }, 'egyptian': { pound: 'EGP' },
  'lebanese': { pound: 'LBP', lira: 'LBP' }, 'syrian': { pound: 'SYP', lira: 'SYP' }, 'turkish': { lira: 'TRY' }, 'south sudanese': { pound: 'SSP' }, 'sudanese': { pound: 'SDG' }, 'emirati|uae': { dirham: 'AED' }, 'moroccan': { dirham: 'MAD' },
  'saudi|saudi arabian': { riyal: 'SAR' }, 'qatari?': { riyal: 'QAR' }, 'omani?': { riyal: 'OMR' },
  'kuwaiti?': { dinar: 'KWD' }, 'jordanian': { dinar: 'JOD' }, 'bahraini?': { dinar: 'BHD' }, 'iraqi': { dinar: 'IQD' },
  'tunisian': { dinar: 'TND' }, 'algerian': { dinar: 'DZD' }, 'libyan': { dinar: 'LYD' }, 'serbian': { dinar: 'RSD' },
  'swiss': { franc: 'CHF' }, 'mexican': { peso: 'MXN' }, 'colombian': { peso: 'COP' }, 'argentine|argentinian': { peso: 'ARS' },
  'chilean': { peso: 'CLP' }, 'philippine|filipino': { peso: 'PHP' }, 'indian': { rupee: 'INR' }, 'pakistani': { rupee: 'PKR' },
  'sri lankan': { rupee: 'LKR' }, 'norwegian': { krone: 'NOK' }, 'danish': { krone: 'DKK' }, 'swedish': { krone: 'SEK' },
  'icelandic': { krone: 'ISK' }, 'czech': { krone: 'CZK' }, 'kenyan': { shilling: 'KES' },
  'ugandan': { shilling: 'UGX' }, 'tanzanian': { shilling: 'TZS' }, 'somali': { shilling: 'SOS' }, 'russian': { ruble: 'RUB' },
  'belarusian': { ruble: 'BYN' }, 'romanian': { leu: 'RON' }, 'moldovan': { leu: 'MDL' }, 'kyrgyz': { som: 'KGS' }, 'uzbek': { som: 'UZS' },
  'zambian': { kwacha: 'ZMW' }, 'malawian': { kwacha: 'MWK' }, 'brunei': { dollar: 'BND' }, 'jamaican': { dollar: 'JMD' },
  'congolese': { franc: 'CDF' }, 'rwandan': { franc: 'RWF' }, 'dominican': { peso: 'DOP' }, 'uruguayan': { peso: 'UYU' }, 'cuban': { peso: 'CUP' },
  'nepalese|nepali': { rupee: 'NPR' }, 'mauritian': { rupee: 'MUR' }, 'yemeni': { riyal: 'YER' }, 'iranian': { riyal: 'IRR' },
};
const SYMBOLS = { 'US$': 'USD', 'C$': 'CAD', 'CA$': 'CAD', 'A$': 'AUD', 'AU$': 'AUD', 'S$': 'SGD', 'HK$': 'HKD', 'NZ$': 'NZD', 'R$': 'BRL',
  '$': 'dollar', '£': 'pound', '€': 'EUR', '¥': 'JPY', '₹': 'INR', '₩': 'KRW', '₺': 'TRY', '₪': 'ILS', '₦': 'NGN', '฿': 'THB', '₫': 'VND', '₽': 'RUB', '₱': 'PHP', '₵': 'GHS' };

export const COMMON = ['USD', 'GBP', 'EUR', 'EGP', 'AED', 'SAR', 'CHF', 'JPY', 'CNY', 'CAD', 'AUD', 'INR', 'TRY', 'SGD', 'QAR', 'KWD'];
const EXTRA = ['HKD', 'NZD', 'THB', 'MYR', 'IDR', 'KRW', 'BRL', 'ZAR', 'ILS', 'PLN', 'HUF', 'BGN', 'RON', 'CZK', 'NGN', 'GHS', 'VND', 'RUB', 'UAH', 'MOP',
  'PEN', 'ETB', 'PKR', 'BDT', 'KZT', 'UZS', 'GEL', 'AMD', 'AZN', 'XPF',
  'AFN', 'ALL', 'AOA', 'AWG', 'BAM', 'BOB', 'BTN', 'BWP', 'CRC', 'CVE', 'ERN', 'GMD', 'GTQ', 'HNL', 'HTG', 'KHR', 'LAK', 'LSL', 'MGA', 'MKD', 'MMK', 'MNT', 'MRU', 'MVR',
  'MZN', 'NIO', 'PAB', 'PGK', 'PYG', 'SLE', 'STN', 'SZL', 'TJS', 'TOP', 'VES', 'VUV', 'WST', 'XCG', ...Object.values(FAMILIES).flat()];
export const CODES = [...new Set([...COMMON, ...EXTRA])];

const names = new Intl.DisplayNames(['en'], { type: 'currency' });
export const currencyName = (code) => names.of(code) || code;

export function decimals(code) {
  return new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits;
}
export function money(amount, code) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).format(amount);
}
export const roundTo = (n, code) => {
  const f = 10 ** decimals(code);
  return Math.round((n + Number.EPSILON) * f) / f;
};

const inFamily = (family, tripCurrency) =>
  FAMILIES[family].includes(tripCurrency) ? tripCurrency : FAMILIES[family][0];

const esc = (s) => s.replace(/[$.]/g, '\\$&');
export const SYMBOL_RE = Object.keys(SYMBOLS).sort((a, b) => b.length - a.length).map(esc).join('|');
// Codes that are also ordinary English words only count in capitals.
const WORDLIKE = new Set(['TRY', 'ALL', 'TOP', 'CUP', 'PEN', 'MOP', 'GEL', 'RON', 'COP', 'MAD', 'SOS', 'CAD', 'BOB', 'BAM', 'LAK']);
const LOWER = CODES.filter((c) => !WORDLIKE.has(c)).map((c) => c.toLowerCase());
export const CODE_RE = [...CODES, ...LOWER].join('|');
const ci = (s) => s.replace(/[a-z]/g, (c, i) => (s[i - 1] === '\\' ? c : `[${c}${c.toUpperCase()}]`));
export const NAME_RE = ci(`(?:(?:${Object.keys(NATIONS).join('|')}) )?(?:${[...WORDS, ...FAMILY_WORDS].map((w) => w[0]).join('|')})`);

// Turns a matched symbol, code or spoken name into a currency code.
export function resolveCurrency(token, tripCurrency) {
  const t = token.trim();
  if (SYMBOLS[t]) return FAMILIES[SYMBOLS[t]] ? inFamily(SYMBOLS[t], tripCurrency) : SYMBOLS[t];
  if (CODES.includes(t.toUpperCase())) return t.toUpperCase();
  const s = t.toLowerCase();
  for (const [re, code] of WORDS) if (new RegExp(`^(?:.* )?(?:${re})$`).test(s)) return code;
  for (const [re, family] of FAMILY_WORDS) {
    const m = s.match(new RegExp(`^(?:(.*) )?(?:${re})$`));
    if (!m) continue;
    if (m[1]) for (const [nation, map] of Object.entries(NATIONS)) {
      if (map[family] && new RegExp(`^(?:${nation})$`).test(m[1])) return map[family];
    }
    return inFamily(family, tripCurrency);
  }
  return null;
}
