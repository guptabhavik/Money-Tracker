// Pure calculations for the tracker. Amounts are summed in hundredths to avoid float drift.

interface Dated {
  date: string;
  amount: number;
}

const pad = (n: number) => String(n).padStart(2, "0");
const DEFAULT_MAX_AMOUNT = 1_000_000_000_000;
const UNSIGNED_DECIMAL = /^(?:\d+(?:\.\d*)?|\.\d+)$/;

/** Parses a positive finite decimal amount rounded safely to hundredths, rejecting signs and exponents. */
export function parsePositiveAmount(raw: string, max: number = DEFAULT_MAX_AMOUNT): number | null {
  const text = raw.trim();
  if (!UNSIGNED_DECIMAL.test(text)) return null;
  const parsed = Number(text);
  if (!Number.isFinite(parsed)) return null;
  const cents = Math.round(parsed * 100);
  if (!Number.isSafeInteger(cents) || cents <= 0) return null;
  const rounded = cents / 100;
  return rounded <= max ? rounded : null;
}

/** Parses a non-negative finite decimal amount rounded safely to hundredths (0 allowed). */
export function parseNonNegativeAmount(raw: string, max: number = DEFAULT_MAX_AMOUNT): number | null {
  const text = raw.trim();
  if (!UNSIGNED_DECIMAL.test(text)) return null;
  const parsed = Number(text);
  if (!Number.isFinite(parsed)) return null;
  const cents = Math.round(parsed * 100);
  if (!Number.isSafeInteger(cents) || cents < 0) return null;
  const rounded = cents / 100;
  return rounded <= max ? rounded : null;
}

export interface ExpenseFilterInput {
  cat?: string | undefined;
  q?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  min?: string | undefined;
  max?: string | undefined;
}

export interface FilterableExpense {
  id: string;
  amount: number;
  date: string;
  categoryId: string;
  note: string;
}

export function countExtraExpenseFilters(filters: ExpenseFilterInput): number {
  let count = 0;
  if (filters.from) count += 1;
  if (filters.to) count += 1;
  if (filters.min !== undefined && filters.min !== "") count += 1;
  if (filters.max !== undefined && filters.max !== "") count += 1;
  return count;
}

/** Filters expenses by month (or across all months when from/to is set), category, text, date range, and cent-exact min/max. */
export function filterExpenses<T extends FilterableExpense>(
  expenses: readonly T[],
  categoryNames: ReadonlyMap<string, string>,
  month: string,
  filters: ExpenseFilterInput,
  maxAmount: number = DEFAULT_MAX_AMOUNT,
): { items: T[]; error: string | null; usesDateRange: boolean } {
  const from = filters.from?.trim() || undefined;
  const to = filters.to?.trim() || undefined;
  const minText = filters.min?.trim() ?? "";
  const maxText = filters.max?.trim() ?? "";

  if ((from && !isISODate(from)) || (to && !isISODate(to))) {
    return { items: [], error: "Enter valid dates for the range filter.", usesDateRange: true };
  }
  if (from && to && from > to) {
    return { items: [], error: "Start date must be on or before end date.", usesDateRange: true };
  }

  const minVal = minText ? parseNonNegativeAmount(minText, maxAmount) : null;
  const maxVal = maxText ? parseNonNegativeAmount(maxText, maxAmount) : null;
  if ((minText && minVal === null) || (maxText && maxVal === null)) {
    return { items: [], error: "Enter valid amounts for the min/max filter.", usesDateRange: Boolean(from || to) };
  }
  const minCents = minVal !== null ? Math.round(minVal * 100) : null;
  const maxCents = maxVal !== null ? Math.round(maxVal * 100) : null;
  if (minCents !== null && maxCents !== null && minCents > maxCents) {
    return {
      items: [],
      error: "Minimum amount must be less than or equal to maximum amount.",
      usesDateRange: Boolean(from || to),
    };
  }

  const usesDateRange = Boolean(from || to);
  const query = (filters.q ?? "").trim().toLowerCase();
  const catFilter = filters.cat && filters.cat !== "all" ? filters.cat : undefined;

  const items = expenses
    .filter((e) => {
      if (usesDateRange) {
        if (from && e.date < from) return false;
        if (to && e.date > to) return false;
      } else if (!inMonth(e.date, month)) {
        return false;
      }
      if (catFilter && e.categoryId !== catFilter) return false;
      if (minCents !== null || maxCents !== null) {
        const cents = Math.round(e.amount * 100);
        if (minCents !== null && cents < minCents) return false;
        if (maxCents !== null && cents > maxCents) return false;
      }
      if (query) {
        const categoryName = (categoryNames.get(e.categoryId) ?? "Uncategorised").toLowerCase();
        if (!e.note.toLowerCase().includes(query) && !categoryName.includes(query)) return false;
      }
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  return { items, error: null, usesDateRange };
}

export function isMonthKey(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function isISODate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function monthOfDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function isoOfDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function shiftMonth(month: string, delta: number): string {
  const index = Number(month.slice(0, 4)) * 12 + (Number(month.slice(5, 7)) - 1) + delta;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
}

export function monthBounds(month: string): { from: string; to: string } {
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  const last = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${pad(last)}` };
}

export function inMonth(date: string, month: string): boolean {
  return date.slice(0, 7) === month;
}

export function inRange(date: string, from: string, to: string): boolean {
  return date >= from && date <= to;
}

export function sumAmounts(items: readonly { amount: number }[]): number {
  let cents = 0;
  for (const item of items) cents += Math.round(item.amount * 100);
  return cents / 100;
}

/** Savings for a month are income minus spending. */
export function monthSummary(
  expenses: readonly Dated[],
  income: readonly Dated[],
  month: string,
): { income: number; spending: number; savings: number } {
  const earned = sumAmounts(income.filter((i) => inMonth(i.date, month)));
  const spent = sumAmounts(expenses.filter((e) => inMonth(e.date, month)));
  return {
    income: earned,
    spending: spent,
    savings: Math.round((earned - spent) * 100) / 100,
  };
}

export function spendingByCategory(
  expenses: readonly (Dated & { categoryId: string })[],
  month: string,
): Map<string, number> {
  const cents = new Map<string, number>();
  for (const e of expenses) {
    if (!inMonth(e.date, month)) continue;
    cents.set(e.categoryId, (cents.get(e.categoryId) ?? 0) + Math.round(e.amount * 100));
  }
  const out = new Map<string, number>();
  for (const [id, c] of cents) out.set(id, c / 100);
  return out;
}

/** A budget is crossed only when spending goes above the limit, not when it equals it. */
export function budgetStatus(
  limit: number,
  spent: number,
): { remaining: number; percentUsed: number; over: boolean } {
  return {
    remaining: Math.round((limit - spent) * 100) / 100,
    percentUsed: limit > 0 ? Math.round((spent / limit) * 100) : 0,
    over: spent > limit,
  };
}
