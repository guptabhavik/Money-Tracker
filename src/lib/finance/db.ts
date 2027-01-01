// Read-only access to entries saved in this browser before accounts existed.
// New entries are saved online through cloud.ts; nothing is written here any more.
import { DEFAULT_CURRENCY, isCurrencyCode } from "./money";
import type { Budget, Category, Expense, Income, LedgerData } from "./types";

const DB_NAME = "ledger-tracker";
const DB_VERSION = 1;

type StoreName = "categories" | "expenses" | "income" | "budgets" | "settings";

const KEY_PATHS: Record<StoreName, string> = {
  categories: "id",
  expenses: "id",
  income: "id",
  budgets: "categoryId",
  settings: "key",
};
const STORES = Object.keys(KEY_PATHS) as StoreName[];

interface Setting {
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

function getAll<T>(db: IDBDatabase, store: StoreName): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const request = db.transaction(store, "readonly").objectStore(store).getAll();
    request.onsuccess = () => resolve(request.result as T[]);
    request.onerror = () => reject(request.error ?? new Error("Storage read failed"));
  });
}

/** Null when this browser never held any entries. */
export async function readDeviceEntries(): Promise<LedgerData | null> {
  if (typeof indexedDB === "undefined") return null;
  const db = await openDb();
  const [settings, categories, expenses, income, budgets] = await Promise.all([
    getAll<Setting>(db, "settings"),
    getAll<Category>(db, "categories"),
    getAll<Expense>(db, "expenses"),
    getAll<Income>(db, "income"),
    getAll<Budget>(db, "budgets"),
  ]);
  if (!settings.some((s) => s.key === "seeded")) return null;
  const saved = settings.find((s) => s.key === "currency")?.value;
  return { currency: isCurrencyCode(saved) ? saved : DEFAULT_CURRENCY, categories, expenses, income, budgets };
}
