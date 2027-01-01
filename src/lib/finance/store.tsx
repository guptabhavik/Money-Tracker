import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import * as db from "./db";
import { DEFAULT_CURRENCY, isCurrencyCode } from "./money";
import { MAX_PRESETS, PRESETS_SETTING_KEY, parsePresets, serializePresets } from "./presets";
import {
  STARTER_CATEGORIES,
  type Budget,
  type Category,
  type Expense,
  type Income,
  type LedgerData,
  type QuickPreset,
} from "./types";

type Status = "loading" | "ready" | "unavailable";

export const UNDO_DELETE_MS = 6_000;

type PendingDelete =
  | { kind: "expense"; entry: Expense; timer: ReturnType<typeof setTimeout> }
  | { kind: "income"; entry: Income; timer: ReturnType<typeof setTimeout> };

interface Ledger extends LedgerData {
  status: Status;
  presets: QuickPreset[];
  saveExpense: (e: Expense) => Promise<boolean>;
  deleteExpense: (id: string) => Promise<boolean>;
  saveIncome: (i: Income) => Promise<boolean>;
  deleteIncome: (id: string) => Promise<boolean>;
  undoDelete: (kind: "expense" | "income", id: string) => boolean;
  savePreset: (p: QuickPreset) => Promise<boolean>;
  deletePreset: (id: string) => Promise<boolean>;
  saveCategory: (c: Category) => Promise<boolean>;
  deleteCategory: (id: string) => Promise<boolean>;
  /** A limit of null removes the budget. */
  setBudget: (categoryId: string, limit: number | null) => Promise<boolean>;
  setCurrency: (code: string) => Promise<boolean>;
  restore: (data: LedgerData) => Promise<boolean>;
}

const EMPTY: LedgerData = { currency: DEFAULT_CURRENCY, categories: [], expenses: [], income: [], budgets: [] };

const LedgerContext = createContext<Ledger | null>(null);

async function loadAll(): Promise<{ ledger: LedgerData; presets: QuickPreset[] }> {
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
  const rawPresets = settings.find((s) => s.key === PRESETS_SETTING_KEY)?.value;
  return {
    ledger: {
      currency: isCurrencyCode(saved) ? saved : DEFAULT_CURRENCY,
      categories,
      expenses,
      income,
      budgets,
    },
    presets: parsePresets(rawPresets),
  };
}

const byName = (a: Category, b: Category) => a.name.localeCompare(b.name);

function upsert<T>(list: T[], item: T, same: (a: T) => boolean): T[] {
  return list.some(same) ? list.map((x) => (same(x) ? item : x)) : [...list, item];
}

function pendingKey(kind: "expense" | "income", id: string): string {
  return `${kind}:${id}`;
}

export function LedgerProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<LedgerData>(EMPTY);
  const [presets, setPresets] = useState<QuickPreset[]>([]);
  const [status, setStatus] = useState<Status>("loading");

  const dataRef = useRef<LedgerData>(EMPTY);
  const presetsRef = useRef<QuickPreset[]>([]);
  const pendingDeletesRef = useRef<Map<string, PendingDelete>>(new Map());
  dataRef.current = data;
  presetsRef.current = presets;

  useEffect(() => {
    let cancelled = false;
    loadAll().then(
      (loaded) => {
        if (cancelled) return;
        dataRef.current = loaded.ledger;
        presetsRef.current = loaded.presets;
        setData(loaded.ledger);
        setPresets(loaded.presets);
        setStatus("ready");
      },
      () => {
        if (!cancelled) setStatus("unavailable");
      },
    );
    const pendingMap = pendingDeletesRef.current;
    return () => {
      cancelled = true;
      // Cancel pending deletes on reload/unmount so entries stay safely in IndexedDB.
      for (const pending of pendingMap.values()) clearTimeout(pending.timer);
      pendingMap.clear();
    };
  }, []);

  const cancelPendingDelete = useCallback((kind: "expense" | "income", id: string): PendingDelete | undefined => {
    const key = pendingKey(kind, id);
    const pending = pendingDeletesRef.current.get(key);
    if (!pending) return undefined;
    clearTimeout(pending.timer);
    pendingDeletesRef.current.delete(key);
    return pending;
  }, []);

  const clearAllPendingDeletes = useCallback(() => {
    for (const pending of pendingDeletesRef.current.values()) clearTimeout(pending.timer);
    pendingDeletesRef.current.clear();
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

  const finalizeDelete = useCallback(async (kind: "expense" | "income", id: string) => {
    const key = pendingKey(kind, id);
    const pending = pendingDeletesRef.current.get(key);
    if (!pending) return;
    pendingDeletesRef.current.delete(key);
    try {
      await db.remove(kind === "expense" ? "expenses" : "income", id);
    } catch {
      if (pending.kind === "expense") {
        setData((d) => ({ ...d, expenses: upsert(d.expenses, pending.entry, (x) => x.id === pending.entry.id) }));
      } else {
        setData((d) => ({ ...d, income: upsert(d.income, pending.entry, (x) => x.id === pending.entry.id) }));
      }
      toast.error("That could not be deleted on this device. Please try again.");
    }
  }, []);

  const scheduleDelete = useCallback(
    (kind: "expense" | "income", id: string): boolean => {
      const key = pendingKey(kind, id);
      if (pendingDeletesRef.current.has(key)) return false;

      if (kind === "expense") {
        const entry = dataRef.current.expenses.find((x) => x.id === id);
        if (!entry) return false;
        setData((d) => ({ ...d, expenses: d.expenses.filter((x) => x.id !== id) }));
        const timer = setTimeout(() => {
          void finalizeDelete("expense", id);
        }, UNDO_DELETE_MS);
        pendingDeletesRef.current.set(key, { kind: "expense", entry, timer });
        return true;
      }

      const entry = dataRef.current.income.find((x) => x.id === id);
      if (!entry) return false;
      setData((d) => ({ ...d, income: d.income.filter((x) => x.id !== id) }));
      const timer = setTimeout(() => {
        void finalizeDelete("income", id);
      }, UNDO_DELETE_MS);
      pendingDeletesRef.current.set(key, { kind: "income", entry, timer });
      return true;
    },
    [finalizeDelete],
  );

  const undoDelete = useCallback(
    (kind: "expense" | "income", id: string): boolean => {
      const pending = cancelPendingDelete(kind, id);
      if (!pending) return false;
      if (pending.kind === "expense") {
        setData((d) => ({ ...d, expenses: upsert(d.expenses, pending.entry, (x) => x.id === pending.entry.id) }));
      } else {
        setData((d) => ({ ...d, income: upsert(d.income, pending.entry, (x) => x.id === pending.entry.id) }));
      }
      return true;
    },
    [cancelPendingDelete],
  );

  const persistPresets = useCallback(async (next: QuickPreset[]): Promise<boolean> => {
    const serialized = serializePresets(next);
    const cleaned = parsePresets(serialized);
    try {
      await db.put("settings", { key: PRESETS_SETTING_KEY, value: serialized });
      presetsRef.current = cleaned;
      setPresets(cleaned);
      return true;
    } catch {
      toast.error("That could not be saved on this device. Please try again.");
      return false;
    }
  }, []);

  const savePreset = useCallback(
    async (p: QuickPreset): Promise<boolean> => {
      const current = presetsRef.current;
      const exists = current.some((x) => x.id === p.id);
      if (!exists && current.length >= MAX_PRESETS) {
        toast.error(`You can save up to ${MAX_PRESETS} quick-add presets.`);
        return false;
      }
      const next = upsert(current, p, (x) => x.id === p.id);
      return persistPresets(next);
    },
    [persistPresets],
  );

  const deletePreset = useCallback(
    async (id: string): Promise<boolean> => {
      const next = presetsRef.current.filter((x) => x.id !== id);
      return persistPresets(next);
    },
    [persistPresets],
  );

  const value = useMemo<Ledger>(
    () => ({
      ...data,
      categories: [...data.categories].sort(byName),
      presets,
      status,
      saveExpense: (e) => {
        cancelPendingDelete("expense", e.id);
        return commit(db.put("expenses", e), (d) => ({ ...d, expenses: upsert(d.expenses, e, (x) => x.id === e.id) }));
      },
      deleteExpense: (id) => Promise.resolve(scheduleDelete("expense", id)),
      saveIncome: (i) => {
        cancelPendingDelete("income", i.id);
        return commit(db.put("income", i), (d) => ({ ...d, income: upsert(d.income, i, (x) => x.id === i.id) }));
      },
      deleteIncome: (id) => Promise.resolve(scheduleDelete("income", id)),
      undoDelete,
      savePreset,
      deletePreset,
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
      setCurrency: (code) => {
        if (!isCurrencyCode(code)) return Promise.resolve(false);
        return commit(db.put("settings", { key: "currency", value: code }), (d) => ({ ...d, currency: code }));
      },
      restore: async (next) => {
        const paused = [...pendingDeletesRef.current.values()];
        clearAllPendingDeletes();
        const ok = await commit(db.replaceAll(next), () => next);
        if (ok) {
          presetsRef.current = [];
          setPresets([]);
        } else if (paused.length > 0) {
          setData((d) => {
            let expenses = d.expenses;
            let income = d.income;
            for (const p of paused) {
              if (p.kind === "expense") expenses = upsert(expenses, p.entry, (x) => x.id === p.entry.id);
              else income = upsert(income, p.entry, (x) => x.id === p.entry.id);
            }
            return { ...d, expenses, income };
          });
        }
        return ok;
      },
    }),
    [
      data,
      presets,
      status,
      commit,
      cancelPendingDelete,
      clearAllPendingDeletes,
      scheduleDelete,
      undoDelete,
      savePreset,
      deletePreset,
    ],
  );

  return <LedgerContext.Provider value={value}>{children}</LedgerContext.Provider>;
}

export function useLedger(): Ledger {
  const ctx = useContext(LedgerContext);
  if (!ctx) throw new Error("useLedger must be used inside LedgerProvider");
  return ctx;
}
