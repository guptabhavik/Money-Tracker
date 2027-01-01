import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import * as cloud from "./cloud";
import { readDeviceEntries } from "./db";
import { DEFAULT_CURRENCY } from "./money";
import type { Category, Expense, Income, LedgerData } from "./types";

type Status = "loading" | "ready" | "unavailable";

interface Ledger extends LedgerData {
  status: Status;
  saveExpense: (e: Expense) => Promise<boolean>;
  deleteExpense: (id: string) => Promise<boolean>;
  saveIncome: (i: Income) => Promise<boolean>;
  deleteIncome: (id: string) => Promise<boolean>;
  saveCategory: (c: Category) => Promise<boolean>;
  deleteCategory: (id: string) => Promise<boolean>;
  /** A limit of null removes the budget. */
  setBudget: (categoryId: string, limit: number | null) => Promise<boolean>;
  setCurrency: (code: string) => Promise<boolean>;
  restore: (data: LedgerData) => Promise<boolean>;
}

const EMPTY: LedgerData = { currency: DEFAULT_CURRENCY, categories: [], expenses: [], income: [], budgets: [] };

const LedgerContext = createContext<Ledger | null>(null);

const MOVED_KEY = "bachat-device-entries-moved";

/**
 * Entries made before accounts existed were kept in this browser. The first account that opens
 * here with nothing saved online receives them, once; the copy on the device is left untouched.
 */
async function loadAll(): Promise<LedgerData> {
  const online = await cloud.loadAll();
  if (online.expenses.length > 0 || online.income.length > 0 || online.budgets.length > 0) return online;
  try {
    if (localStorage.getItem(MOVED_KEY)) return online;
    const device = await readDeviceEntries();
    if (!device || (device.expenses.length === 0 && device.income.length === 0)) return online;
    await cloud.replaceAll(device);
    localStorage.setItem(MOVED_KEY, "1");
    return device;
  } catch {
    return online;
  }
}

const byName = (a: Category, b: Category) => a.name.localeCompare(b.name);

function upsert<T>(list: T[], item: T, same: (a: T) => boolean): T[] {
  return list.some(same) ? list.map((x) => (same(x) ? item : x)) : [...list, item];
}

export function LedgerProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [data, setData] = useState<LedgerData>(EMPTY);
  const [status, setStatus] = useState<Status>("loading");

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    setData(EMPTY);
    loadAll().then(
      (loaded) => {
        if (cancelled) return;
        setData(loaded);
        setStatus("ready");
      },
      () => {
        if (!cancelled) setStatus("unavailable");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const commit = useCallback(async (write: Promise<void>, apply: (d: LedgerData) => LedgerData) => {
    try {
      await write;
      setData(apply);
      return true;
    } catch {
      toast.error("That could not be saved. Check your connection and try again.");
      return false;
    }
  }, []);

  const value = useMemo<Ledger>(
    () => ({
      ...data,
      categories: [...data.categories].sort(byName),
      status,
      saveExpense: (e) =>
        commit(cloud.putExpense(e), (d) => ({ ...d, expenses: upsert(d.expenses, e, (x) => x.id === e.id) })),
      deleteExpense: (id) =>
        commit(cloud.removeExpense(id), (d) => ({ ...d, expenses: d.expenses.filter((x) => x.id !== id) })),
      saveIncome: (i) =>
        commit(cloud.putIncome(i), (d) => ({ ...d, income: upsert(d.income, i, (x) => x.id === i.id) })),
      deleteIncome: (id) =>
        commit(cloud.removeIncome(id), (d) => ({ ...d, income: d.income.filter((x) => x.id !== id) })),
      saveCategory: (c) =>
        commit(cloud.putCategory(c), (d) => ({ ...d, categories: upsert(d.categories, c, (x) => x.id === c.id) })),
      deleteCategory: (id) =>
        commit(cloud.removeCategory(id), (d) => ({
          ...d,
          categories: d.categories.filter((x) => x.id !== id),
          budgets: d.budgets.filter((b) => b.categoryId !== id),
        })),
      setBudget: (categoryId, limit) =>
        limit === null
          ? commit(cloud.removeBudget(categoryId), (d) => ({
              ...d,
              budgets: d.budgets.filter((b) => b.categoryId !== categoryId),
            }))
          : commit(cloud.putBudget({ categoryId, limit }), (d) => ({
              ...d,
              budgets: upsert(d.budgets, { categoryId, limit }, (b) => b.categoryId === categoryId),
            })),
      setCurrency: (code) =>
        commit(cloud.putCurrency(userId, code), (d) => ({ ...d, currency: code })),
      restore: (next) => commit(cloud.replaceAll(next), () => next),
    }),
    [data, status, commit, userId],
  );

  return <LedgerContext.Provider value={value}>{children}</LedgerContext.Provider>;
}

export function useLedger(): Ledger {
  const ctx = useContext(LedgerContext);
  if (!ctx) throw new Error("useLedger must be used inside LedgerProvider");
  return ctx;
}
