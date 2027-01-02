import { z } from "zod";
import { fromCents, isISODate, toCents } from "./calc";
import { isCurrencyCode } from "./money";
import {
  EXPENSE_TAGS,
  type Budget,
  type Category,
  type Expense,
  type Holiday,
  type HolidayType,
  type Income,
  type LedgerData,
  type QuickPreset,
} from "./types";

export const MAX_AMOUNT = 1_000_000_000_000;
export const MAX_NOTE = 200;
export const MAX_NAME = 40;
export const MAX_PRESETS = 12;
export const MAX_PRESET_LABEL = 32;
export const MAX_CATEGORIES = 500;
export const MAX_ENTRIES = 50_000;
export const MAX_BACKUP_BYTES = 25_000_000;

const BACKUP_APP = "ledger-tracker";

const SAFE_HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const SAFE_OKLCH_COLOR =
  /^oklch\(\s*(\d+(?:\.\d+)?)(%)?\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?)(%)?)?\s*\)$/;

export function isSafeCategoryColor(value: string): boolean {
  if (value.length > 60 || SAFE_HEX_COLOR.test(value))
    return value.length <= 60 && SAFE_HEX_COLOR.test(value);
  const match = SAFE_OKLCH_COLOR.exec(value);
  if (!match) return false;
  const lightness = Number(match[1]);
  const chroma = Number(match[3]);
  const alpha = match[5] === undefined ? 1 : Number(match[5]);
  return (
    (match[2] ? lightness <= 100 : lightness <= 1) &&
    chroma >= 0 &&
    (match[6] ? alpha <= 100 : alpha <= 1)
  );
}

const id = z.string().trim().min(1).max(100);
const amount = z.number().positive().max(MAX_AMOUNT);
const date = z.string().refine(isISODate);
const note = z.string().max(MAX_NOTE);
const color = z.string().max(60).refine(isSafeCategoryColor);

const presetSchema = z.object({
  id,
  label: z.string().trim().min(1).max(MAX_PRESET_LABEL),
  amount,
  categoryId: id,
  note: z.string().trim().max(MAX_NOTE).optional(),
});

const backupSchema = z.object({
  app: z.literal(BACKUP_APP),
  version: z.literal(1),
  currency: z.string().refine(isCurrencyCode),
  categories: z
    .array(z.object({ id, name: z.string().trim().min(1).max(MAX_NAME), color }))
    .max(MAX_CATEGORIES),
  expenses: z
    .array(
      z.object({ id, amount, date, categoryId: id, note, tag: z.enum(EXPENSE_TAGS).optional() }),
    )
    .max(MAX_ENTRIES),
  income: z.array(z.object({ id, amount, date, note })).max(MAX_ENTRIES),
  budgets: z.array(z.object({ categoryId: id, limit: amount })).max(MAX_CATEGORIES),
  holidays: z
    .array(
      z.object({
        id,
        date,
        type: z.enum(["office", "wfh", "personal"] satisfies readonly HolidayType[]),
        note: z.string().max(MAX_NOTE).optional(),
      }),
    )
    .max(MAX_ENTRIES)
    .optional(),
  presets: z.array(presetSchema).max(MAX_PRESETS).optional(),
});

function hasUniqueIds(items: readonly string[]): boolean {
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item)) return false;
    seen.add(item);
  }
  return true;
}

export function serializeBackup(
  data: LedgerData,
  exportedAt: string,
  presets?: readonly QuickPreset[],
): string {
  const payload: Record<string, unknown> = {
    app: BACKUP_APP,
    version: 1,
    exportedAt,
    ...data,
  };
  if (presets !== undefined && presets.length > 0) {
    payload["presets"] = presets.slice(0, MAX_PRESETS).map((p) => {
      const out: QuickPreset = {
        id: p.id,
        label: p.label.trim().slice(0, MAX_PRESET_LABEL),
        amount: fromCents(toCents(p.amount)),
        categoryId: p.categoryId,
      };
      const trimmedNote = p.note?.trim().slice(0, MAX_NOTE);
      if (trimmedNote) out.note = trimmedNote;
      return out;
    });
  }
  return JSON.stringify(payload, null, 2);
}

export type ParsedBackup = { ok: true; data: LedgerData; presets?: QuickPreset[] } | { ok: false };

/** Validates an uploaded JSON backup strictly; rejects malformed entries, unsafe colors, or duplicate IDs. */
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false };
  }
  const parsed = backupSchema.safeParse(raw);
  if (!parsed.success) return { ok: false };
  const { currency, categories, expenses, income, budgets, presets, holidays } = parsed.data;

  if (
    !hasUniqueIds([
      ...categories.map((c) => c.id),
      ...expenses.map((e) => e.id),
      ...income.map((i) => i.id),
      ...(holidays ?? []).map((h) => h.id),
      ...(presets ?? []).map((p) => p.id),
    ]) ||
    !hasUniqueIds(budgets.map((b) => b.categoryId)) ||
    !hasUniqueIds((holidays ?? []).map((h) => h.date))
  ) {
    return { ok: false };
  }

  const cleanExpenses: Expense[] = expenses.map((e) => {
    const out: Expense = {
      id: e.id,
      amount: fromCents(toCents(e.amount)),
      date: e.date,
      categoryId: e.categoryId,
      note: e.note,
    };
    if (e.tag) out.tag = e.tag;
    return out;
  });

  const cleanIncome: Income[] = income.map((i) => ({
    id: i.id,
    amount: fromCents(toCents(i.amount)),
    date: i.date,
    note: i.note,
  }));

  const cleanBudgets: Budget[] = budgets.map((b) => ({
    categoryId: b.categoryId,
    limit: fromCents(toCents(b.limit)),
  }));
  const cleanHolidays: Holiday[] | undefined = holidays?.map((holiday) => ({
    id: holiday.id,
    date: holiday.date,
    type: holiday.type,
    ...(holiday.note === undefined ? {} : { note: holiday.note }),
  }));

  const result: { ok: true; data: LedgerData; presets?: QuickPreset[] } = {
    ok: true,
    data: {
      currency,
      categories: categories.map((c) => ({ id: c.id, name: c.name, color: c.color })),
      expenses: cleanExpenses,
      income: cleanIncome,
      budgets: cleanBudgets,
      ...(cleanHolidays === undefined ? {} : { holidays: cleanHolidays }),
    },
  };

  if (presets) {
    result.presets = presets.map((p) => {
      const out: QuickPreset = {
        id: p.id,
        label: p.label,
        amount: fromCents(toCents(p.amount)),
        categoryId: p.categoryId,
      };
      if (p.note) out.note = p.note;
      return out;
    });
  }

  return result;
}

export interface MergePlan {
  newCategories: Category[];
  newExpenses: Expense[];
  newIncome: Income[];
  newBudgets: Budget[];
  newHolidays: Holiday[];
  mergedPresets?: QuickPreset[];
  counts: {
    addedCategories: number;
    addedExpenses: number;
    addedIncome: number;
    addedBudgets: number;
    addedPresets: number;
    duplicatesSkipped: number;
  };
}

function expenseSignature(
  dateVal: string,
  amountVal: number,
  categoryId: string,
  noteVal: string,
): string {
  return `${dateVal}|${toCents(amountVal)}|${categoryId}|${noteVal.trim()}`;
}

function incomeSignature(dateVal: string, amountVal: number, noteVal: string): string {
  return `${dateVal}|${toCents(amountVal)}|${noteVal.trim()}`;
}

function presetSignature(
  label: string,
  amountVal: number,
  categoryId: string,
  noteVal: string | undefined,
): string {
  return `${label.trim().toLowerCase()}|${toCents(amountVal)}|${categoryId}|${(noteVal ?? "").trim().toLowerCase()}`;
}

/** Computes a duplicate-skipping merge plan without mutating the current dataset. */
export function planLedgerMerge(
  current: LedgerData,
  currentPresets: readonly QuickPreset[],
  incoming: LedgerData,
  incomingPresets?: readonly QuickPreset[],
): MergePlan {
  const categoryIdMap = new Map<string, string>();
  const existingCatIds = new Set(current.categories.map((c) => c.id));
  const existingCatNames = new Map(
    current.categories.map((c) => [c.name.trim().toLowerCase(), c.id]),
  );
  const newCategories: Category[] = [];

  for (const cat of incoming.categories) {
    if (existingCatIds.has(cat.id)) {
      categoryIdMap.set(cat.id, cat.id);
      continue;
    }
    const lowerName = cat.name.trim().toLowerCase();
    const matchedId = existingCatNames.get(lowerName);
    if (matchedId) {
      categoryIdMap.set(cat.id, matchedId);
      continue;
    }
    newCategories.push(cat);
    existingCatIds.add(cat.id);
    existingCatNames.set(lowerName, cat.id);
    categoryIdMap.set(cat.id, cat.id);
  }

  let duplicatesSkipped = 0;

  const expenseIds = new Set(current.expenses.map((e) => e.id));
  const expenseKeys = new Set(
    current.expenses.map((e) => expenseSignature(e.date, e.amount, e.categoryId, e.note)),
  );
  const newExpenses: Expense[] = [];

  for (const exp of incoming.expenses) {
    const mappedCategoryId = categoryIdMap.get(exp.categoryId) ?? exp.categoryId;
    const key = expenseSignature(exp.date, exp.amount, mappedCategoryId, exp.note);
    if (expenseIds.has(exp.id) || expenseKeys.has(key)) {
      duplicatesSkipped += 1;
      continue;
    }
    const next: Expense = {
      id: exp.id,
      amount: exp.amount,
      date: exp.date,
      categoryId: mappedCategoryId,
      note: exp.note,
    };
    if (exp.tag) next.tag = exp.tag;
    newExpenses.push(next);
    expenseIds.add(exp.id);
    expenseKeys.add(key);
  }

  const incomeIds = new Set(current.income.map((i) => i.id));
  const incomeKeys = new Set(current.income.map((i) => incomeSignature(i.date, i.amount, i.note)));
  const newIncome: Income[] = [];

  for (const inc of incoming.income) {
    const key = incomeSignature(inc.date, inc.amount, inc.note);
    if (incomeIds.has(inc.id) || incomeKeys.has(key)) {
      duplicatesSkipped += 1;
      continue;
    }
    newIncome.push(inc);
    incomeIds.add(inc.id);
    incomeKeys.add(key);
  }

  const existingBudgetIds = new Set(current.budgets.map((b) => b.categoryId));
  const newBudgets: Budget[] = [];
  for (const budget of incoming.budgets) {
    const mappedCategoryId = categoryIdMap.get(budget.categoryId) ?? budget.categoryId;
    if (!existingCatIds.has(mappedCategoryId) || existingBudgetIds.has(mappedCategoryId)) continue;
    newBudgets.push({ categoryId: mappedCategoryId, limit: budget.limit });
    existingBudgetIds.add(mappedCategoryId);
  }

  const existingHolidayIds = new Set((current.holidays ?? []).map((holiday) => holiday.id));
  const existingHolidayDates = new Set((current.holidays ?? []).map((holiday) => holiday.date));
  const newHolidays: Holiday[] = [];
  for (const holiday of incoming.holidays ?? []) {
    if (existingHolidayIds.has(holiday.id) || existingHolidayDates.has(holiday.date)) {
      duplicatesSkipped += 1;
      continue;
    }
    newHolidays.push(holiday);
    existingHolidayIds.add(holiday.id);
    existingHolidayDates.add(holiday.date);
  }

  let addedPresets = 0;
  let mergedPresets: QuickPreset[] | undefined;
  if (incomingPresets && incomingPresets.length > 0) {
    const nextPresets = [...currentPresets];
    const presetIds = new Set(currentPresets.map((p) => p.id));
    const presetKeys = new Set(
      currentPresets.map((p) => presetSignature(p.label, p.amount, p.categoryId, p.note)),
    );
    for (const preset of incomingPresets) {
      if (nextPresets.length >= MAX_PRESETS) break;
      const mappedCategoryId = categoryIdMap.get(preset.categoryId) ?? preset.categoryId;
      const key = presetSignature(preset.label, preset.amount, mappedCategoryId, preset.note);
      if (presetIds.has(preset.id) || presetKeys.has(key)) continue;
      const next: QuickPreset = {
        id: preset.id,
        label: preset.label,
        amount: preset.amount,
        categoryId: mappedCategoryId,
      };
      if (preset.note) next.note = preset.note;
      nextPresets.push(next);
      presetIds.add(preset.id);
      presetKeys.add(key);
      addedPresets += 1;
    }
    if (addedPresets > 0) mergedPresets = nextPresets;
  }

  const plan: MergePlan = {
    newCategories,
    newExpenses,
    newIncome,
    newBudgets,
    newHolidays,
    counts: {
      addedCategories: newCategories.length,
      addedExpenses: newExpenses.length,
      addedIncome: newIncome.length,
      addedBudgets: newBudgets.length,
      addedPresets,
      duplicatesSkipped,
    },
  };
  if (mergedPresets) plan.mergedPresets = mergedPresets;
  return plan;
}
