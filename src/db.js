// Capa mínima sobre IndexedDB
// Stores: sites, products, prices (historial: cada registro es un precio en una fecha)
const DB_NAME = 'comparador-precios';
const STORES = ['sites', 'products', 'prices'];
let dbPromise;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        STORES.forEach((s) => db.createObjectStore(s, { keyPath: 'id' }));
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function run(stores, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
    result = fn(tx);
  });
}

const wrap = (req) =>
  new Promise((res, rej) => {
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });

export const uid = () =>
  crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);

export async function getAll(store) {
  const db = await open();
  return wrap(db.transaction(store).objectStore(store).getAll());
}
export const put = (store, obj) => run([store], 'readwrite', (tx) => tx.objectStore(store).put(obj));
export const remove = (store, id) => run([store], 'readwrite', (tx) => tx.objectStore(store).delete(id));

export async function removeMany(store, ids) {
  return run([store], 'readwrite', (tx) => ids.forEach((id) => tx.objectStore(store).delete(id)));
}

export async function exportAll() {
  const [sites, products, prices] = await Promise.all(STORES.map(getAll));
  return { app: 'comparador-precios', version: 1, exportedAt: new Date().toISOString(), sites, products, prices };
}

export async function importAll(data, mode = 'replace') {
  if (!data || data.app !== 'comparador-precios' || !Array.isArray(data.sites) || !Array.isArray(data.products) || !Array.isArray(data.prices))
    throw new Error('Archivo de respaldo no válido');
  await run(STORES, 'readwrite', (tx) => {
    if (mode === 'replace') STORES.forEach((s) => tx.objectStore(s).clear());
    STORES.forEach((s) => data[s].forEach((o) => tx.objectStore(s).put(o)));
  });
}
