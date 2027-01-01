import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import * as db from "./db";
import { DEFAULT_CURRENCY, isCurrencyCode } from "./money";
import { STARTER_CATEGORIES, type Budget, type Category, type Expense, type Income, type LedgerData } from "./types";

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

async function loadAll(): Promise<LedgerData> {
  const settings = await db.getAll<db.Setting>("settings");
  if (!settings.some((s) => s.key === "seeded")) {
    await db.putMany("categories", STARTER_CATEGORIES);
    await db.put("settings", { key: "seeded", value: "1" });
  }
  const [categories, expenses, income, budgets] = await Promise.all([
    db.getAll<Category>("categories"),
    db.getAll<Expense>("expenses"),
    db.getAll<Income>("income"),
    db.getAll<Budget>("budgets"),
  ]);
  const saved = settings.find((s) => s.key === "currency")?.value;
  return {
    currency: isCurrencyCode(saved) ? saved : DEFAULT_CURRENCY,
    categories,
    expenses,
    income,
    budgets,
  };
}

const byName = (a: Category, b: Category) => a.name.localeCompare(b.name);

function upsert<T>(list: T[], item: T, same: (a: T) => boolean): T[] {
  return list.some(same) ? list.map((x) => (same(x) ? item : x)) : [...list, item];
}

export function LedgerProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<LedgerData>(EMPTY);
  const [status, setStatus] = useState<Status>("loading");

  useEffect(() => {
    let cancelled = false;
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
  }, []);

  const commit = useCallback(async (write: Promise<void>, apply: (d: LedgerData) => LedgerData) => {
    try {
      await write;
      setData(apply);
      return true;
    } catch {
      toast.error("That could not be saved on this device. Please try again.");
      return false;
    }
  }, []);

  const value = useMemo<Ledger>(
    () => ({
      ...data,
      categories: [...data.categories].sort(byName),
      status,
      saveExpense: (e) =>
        commit(db.put("expenses", e), (d) => ({ ...d, expenses: upsert(d.expenses, e, (x) => x.id === e.id) })),
      deleteExpense: (id) =>
        commit(db.remove("expenses", id), (d) => ({ ...d, expenses: d.expenses.filter((x) => x.id !== id) })),
      saveIncome: (i) =>
        commit(db.put("income", i), (d) => ({ ...d, income: upsert(d.income, i, (x) => x.id === i.id) })),
      deleteIncome: (id) =>
        commit(db.remove("income", id), (d) => ({ ...d, income: d.income.filter((x) => x.id !== id) })),
      saveCategory: (c) =>
        commit(db.put("categories", c), (d) => ({ ...d, categories: upsert(d.categories, c, (x) => x.id === c.id) })),
      deleteCategory: (id) =>
        commit(db.removeCategory(id), (d) => ({
          ...d,
          categories: d.categories.filter((x) => x.id !== id),
          budgets: d.budgets.filter((b) => b.categoryId !== id),
        })),
      setBudget: (categoryId, limit) =>
        limit === null
          ? commit(db.remove("budgets", categoryId), (d) => ({
              ...d,
              budgets: d.budgets.filter((b) => b.categoryId !== categoryId),
            }))
          : commit(db.put("budgets", { categoryId, limit }), (d) => ({
              ...d,
              budgets: upsert(d.budgets, { categoryId, limit }, (b) => b.categoryId === categoryId),
            })),
      setCurrency: (code) =>
        commit(db.put("settings", { key: "currency", value: code }), (d) => ({ ...d, currency: code })),
      restore: (next) => commit(db.replaceAll(next), () => next),
    }),
    [data, status, commit],
  );

  return <LedgerContext.Provider value={value}>{children}</LedgerContext.Provider>;
}

export function useLedger(): Ledger {
  const ctx = useContext(LedgerContext);
  if (!ctx) throw new Error("useLedger must be used inside LedgerProvider");
  return ctx;
}
