// All data lives in this phone's IndexedDB.
const STORES = ['trips', 'expenses', 'receipts', 'rates', 'settings'];
let opening;
const open = () => (opening ??= new Promise((ok, fail) => {
  const r = indexedDB.open('trip-expenses', 1);
  r.onupgradeneeded = () => STORES.forEach((s) => r.result.createObjectStore(s));
  r.onsuccess = () => ok(r.result);
  r.onerror = () => fail(r.error);
}));

async function run(stores, mode, fn) {
  const db = await open();
  return new Promise((ok, fail) => {
    const tx = db.transaction(stores, mode);
    const req = fn(tx);
    tx.oncomplete = () => ok(req?.result);
    tx.onabort = tx.onerror = () => fail(tx.error);
  });
}
export const get = (s, k) => run([s], 'readonly', (tx) => tx.objectStore(s).get(k));
export const all = (s) => run([s], 'readonly', (tx) => tx.objectStore(s).getAll());
export const keys = (s) => run([s], 'readonly', (tx) => tx.objectStore(s).getAllKeys());
/** Writes [store, key, value] rows together; an undefined value deletes the row. */
export const write = (rows) => run([...new Set(rows.map((r) => r[0]))], 'readwrite', (tx) => {
  for (const [s, k, v] of rows) v === undefined ? tx.objectStore(s).delete(k) : tx.objectStore(s).put(v, k);
});
