// Dates are plain YYYY-MM-DD strings in the phone's local time.
export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => iso(new Date());
export const toDate = (s) => new Date(`${s}T12:00:00`);
export const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d); };
export const showDate = (s, opts = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  toDate(s).toLocaleDateString('en-GB', opts);
export const showRange = (a, b) => {
  const o = { day: 'numeric', month: 'short', year: 'numeric' };
  return b && b !== a ? `${showDate(a, o)} – ${showDate(b, o)}` : showDate(a, o);
};
