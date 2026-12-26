// The user's own cards: {id, name, last4, company}. Expenses store the label.
export const BUILT_IN = ['Personal card', 'Cash', 'Company card'];
export const cardLabel = (c) => (c.last4 ? `${c.name} ${c.last4}` : c.name);
export const paymentList = (cards, current) => [...new Set([...cards.map(cardLabel), ...BUILT_IN, current].filter(Boolean))];
export const isCompany = (payment, cards) => payment === 'Company card' || Boolean(cards.find((c) => cardLabel(c) === payment)?.company);

/** Returns what is wrong with a card, or '' if it can be saved. */
export function cardProblem(card, others) {
  if (!card.name) return 'Give the card a name.';
  if (/(?:\d[ -]?){7,}/.test(card.name)) return 'Do not enter the full card number. A nickname is enough.';
  if (card.last4 && !/^\d{4}$/.test(card.last4)) return 'Enter just the last 4 digits, or leave it empty.';
  const label = cardLabel(card).toLowerCase();
  if ([...BUILT_IN, ...others.map(cardLabel)].some((l) => l.toLowerCase() === label)) return 'You already have a card with this name.';
  return '';
}

// ---------- hearing a card in a sentence ----------
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ALIASES = [[/^(?:amex|american express)$/i, 'amex|am ex|american express'], [/^master ?card$/i, 'master ?card']];
const phrase = (s) => ALIASES.find(([re]) => re.test(s))?.[1] || esc(s).replace(/\s+/g, '\\s+');
const DULL = /^(?:card|credit|debit|personal|company|corporate|business|work|bank|my|the|own|of|and|for|cash|\d+)$/i;
const BEFORE = '(?:(?:on|using|by|via)\\s+(?:(?:my|the)\\s+)?|with\\s+(?:my|the)\\s+)(?:(?:personal|company|corporate|business|own)\\s+)?';
const AFTER = '(?=\\s*(?:$|[,.;]|\\d|(?:for|and|at|in|on|with|then|plus|yesterday|today)\\b))';
// "on my Amex lunch 15": any word may follow, unless it makes the name something other than a card
const MINE = '(?:on|using|by|via|with)\\s+my\\s+(?:(?:personal|company|corporate|business|own)\\s+)?';
const NOT_A_THING = '(?!\\s*(?:flight|plane|train|bus|trip|team|client|colleague|contact|friend|guest|partner|meeting|account|people|guys|hotel|booking|ticket))\\b';

/** Patterns for each card, most specific first: [[RegExp, label]]. */
export function cardRules(cards) {
  const digits = [], full = [], part = [];
  const names = cards.map((c) => c.name.replace(/\s+(?:credit |debit )?card$/i, '').trim());
  cards.forEach((c, i) => {
    const label = cardLabel(c), p = phrase(names[i]);
    const add = (list, src) => list.push([new RegExp(src, 'i'), label]);
    if (c.last4) {
      add(digits, `(?:${BEFORE})?(?:\\b(?:${p})\\s+)?(?:\\bcard\\s+)?\\bending\\s+(?:(?:in|with)\\s+)?${c.last4}\\b`);
      add(digits, `(?:${BEFORE})?\\b(?:${p})\\s+(?:card\\s+)?${c.last4}\\b`);
    }
    // A shorter name also inside another card's name must not win ("Visa" / "Visa Gold")
    const list = (src, n) => { add(full, `(?:${BEFORE}|\\b(?:my|the)\\s+)?\\b(?:${src})\\s+(?:(?:credit|debit)\\s+)?card\\b`); add(full, `${BEFORE}(?:${src})${AFTER}`); add(full, `${MINE}(?:${src})${NOT_A_THING}`); full.slice(-3).forEach((r) => { r.len = n; }); };
    list(p, names[i].length);
    const words = (s) => s.toLowerCase().split(/\s+/);
    for (const w of names[i].split(/\s+/)) {
      if (w.length < 3 || DULL.test(w) || names.some((n, j) => j !== i && words(n).includes(w.toLowerCase()))) continue;
      add(part, `(?:${BEFORE}|\\b(?:my|the)\\s+)?\\b(?:${phrase(w)})\\s+(?:(?:credit|debit)\\s+)?card\\b`);
      add(part, `${BEFORE}(?:${phrase(w)})${AFTER}`);
      add(part, `${MINE}(?:${phrase(w)})${NOT_A_THING}`);
    }
  });
  // Two cards with the same name and different digits: the name alone cannot decide
  const clear = full.filter(([re, label]) => !full.some(([re2, l2]) => l2 !== label && re2.source === re.source));
  return [...digits, ...clear.sort((a, b) => b.len - a.len), ...part];
}
