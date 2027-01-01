// On-device storage. Everything the user enters lives in this browser's IndexedDB
// and is never sent over the network.
import type { LedgerData } from "./types";

const DB_NAME = "ledger-tracker";
const DB_VERSION = 1;

export type StoreName = "categories" | "expenses" | "income" | "budgets" | "settings";

const KEY_PATHS: Record<StoreName, string> = {
  categories: "id",
  expenses: "id",
  income: "id",
  budgets: "categoryId",
  settings: "key",
};
const STORES = Object.keys(KEY_PATHS) as StoreName[];

export interface Setting {
  key: string;
  value: string;
}

let dbPromise: Promise<IDBDatabase> | undefined;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: KEY_PATHS[name] });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open storage"));
  });
  dbPromise.catch(() => {
    dbPromise = undefined;
  });
  return dbPromise;
}

async function run(
  stores: StoreName[],
  mode: IDBTransactionMode,
  work: (tx: IDBTransaction) => void,
): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Storage write failed"));
    tx.onabort = () => reject(tx.error ?? new Error("Storage write was cancelled"));
    work(tx);
  });
}

export async function getAll<T>(store: StoreName): Promise<T[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(store, "readonly").objectStore(store).getAll();
    request.onsuccess = () => resolve(request.result as T[]);
    request.onerror = () => reject(request.error ?? new Error("Storage read failed"));
  });
}

export function put(store: StoreName, value: object): Promise<void> {
  return run([store], "readwrite", (tx) => {
    tx.objectStore(store).put(value);
  });
}

export function putMany(store: StoreName, values: readonly object[]): Promise<void> {
  return run([store], "readwrite", (tx) => {
    for (const value of values) tx.objectStore(store).put(value);
  });
}

export function remove(store: StoreName, key: string): Promise<void> {
  return run([store], "readwrite", (tx) => {
    tx.objectStore(store).delete(key);
  });
}

/** Removes a category together with its budget in one step. */
export function removeCategory(id: string): Promise<void> {
  return run(["categories", "budgets"], "readwrite", (tx) => {
    tx.objectStore("categories").delete(id);
    tx.objectStore("budgets").delete(id);
  });
}

/** Swaps the whole dataset in one transaction, so a failed restore leaves the old data intact. */
export function replaceAll(data: LedgerData): Promise<void> {
  return run(STORES, "readwrite", (tx) => {
    for (const name of STORES) tx.objectStore(name).clear();
    for (const c of data.categories) tx.objectStore("categories").put(c);
    for (const e of data.expenses) tx.objectStore("expenses").put(e);
    for (const i of data.income) tx.objectStore("income").put(i);
    for (const b of data.budgets) tx.objectStore("budgets").put(b);
    tx.objectStore("settings").put({ key: "currency", value: data.currency } satisfies Setting);
    tx.objectStore("settings").put({ key: "seeded", value: "1" } satisfies Setting);
  });
}
