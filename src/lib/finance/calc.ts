// Pure calculations for the tracker. Amounts are summed in hundredths to avoid float drift.
import type { Holiday, HolidayType } from "./types";

interface Dated {
  date: string;
  amount: number;
}

const pad = (n: number) => String(n).padStart(2, "0");
const DEFAULT_MAX_AMOUNT = 1_000_000_000_000;
const UNSIGNED_DECIMAL = /^(?:\d+(?:\.\d*)?|\.\d+)$/;
export const MONTHLY_HOLIDAY_QUOTA = 2;

export interface HolidayQuota {
  used: number;
  remaining: number;
  overLimit: boolean;
}

export interface HolidayMonthSummary {
  office: number;
  wfh: HolidayQuota;
  personal: HolidayQuota;
}

export function holidayMonthSummary(
  holidays: readonly Holiday[],
  month: string,
): HolidayMonthSummary {
  const counts: Record<HolidayType, number> = { office: 0, wfh: 0, personal: 0 };
  for (const holiday of holidays) {
    if (holiday.date.slice(0, 7) === month) counts[holiday.type] += 1;
  }
  const quota = (used: number): HolidayQuota => ({
    used,
    remaining: Math.max(0, MONTHLY_HOLIDAY_QUOTA - used),
    overLimit: used > MONTHLY_HOLIDAY_QUOTA,
  });
  return {
    office: counts.office,
    wfh: quota(counts.wfh),
    personal: quota(counts.personal),
  };
}

export function isHolidayDateAvailable(
  holidays: readonly Holiday[],
  date: string,
  exceptId?: string,
): boolean {
  return !holidays.some((holiday) => holiday.date === date && holiday.id !== exceptId);
}

export function toCents(amount: number): number {
  return Math.round(amount * 100);
}

export function fromCents(cents: number): number {
  return cents / 100;
}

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
  const limitCents = Math.round(limit * 100);
  const spentCents = Math.round(spent * 100);
  return {
    remaining: (limitCents - spentCents) / 100,
    percentUsed: limitCents > 0 ? Math.round((spentCents / limitCents) * 100) : 0,
    over: spentCents > limitCents,
  };
}

export type BudgetLevel = "ok" | "warning" | "limit";

/** Exact integer-cent threshold check: warning at >=75%, limit/danger at >=100%. */
export function budgetLevel(limit: number, spent: number): BudgetLevel {
  const limitCents = Math.round(limit * 100);
  if (limitCents <= 0) return "ok";
  const spentCents = Math.round(spent * 100);
  if (spentCents >= limitCents) return "limit";
  if (spentCents * 100 >= limitCents * 75) return "warning";
  return "ok";
}

export interface SafeToSpendResult {
  status: "no-budget" | "past" | "exhausted" | "ok";
  remaining: number;
  daysLeft: number;
  dailyAllowance: number;
}

/** Remaining budgeted allowance divided by days left in the month, floored to hundredths so it never overspends. */
export function safeToSpend(
  totalLimit: number,
  totalSpent: number,
  month: string,
  todayIso: string,
): SafeToSpendResult {
  const limitCents = Math.round(totalLimit * 100);
  if (limitCents <= 0) {
    return { status: "no-budget", remaining: 0, daysLeft: 0, dailyAllowance: 0 };
  }
  const spentCents = Math.round(totalSpent * 100);
  const remainingCents = limitCents - spentCents;
  const currentMonth = todayIso.slice(0, 7);
  const totalDays = Number(monthBounds(month).to.slice(8, 10));

  if (month < currentMonth) {
    return { status: "past", remaining: remainingCents / 100, daysLeft: 0, dailyAllowance: 0 };
  }

  const daysLeft =
    month === currentMonth ? Math.max(1, totalDays - Number(todayIso.slice(8, 10)) + 1) : totalDays;

  if (remainingCents <= 0) {
    return { status: "exhausted", remaining: remainingCents / 100, daysLeft, dailyAllowance: 0 };
  }

  return {
    status: "ok",
    remaining: remainingCents / 100,
    daysLeft,
    dailyAllowance: Math.floor(remainingCents / daysLeft) / 100,
  };
}

export type TagBucket = "need" | "want" | "savings" | "untagged";

export interface TagSummaryRow {
  tag: TagBucket;
  amount: number;
  percent: number;
}

const TAG_ORDER: readonly TagBucket[] = ["need", "want", "savings", "untagged"];

/** Sums monthly expenses by Need / Want / Savings / Untagged using integer cents. */
export function spendingByTag(
  expenses: readonly (Dated & { tag?: string })[],
  month: string,
): TagSummaryRow[] {
  const buckets: Record<TagBucket, number> = { need: 0, want: 0, savings: 0, untagged: 0 };
  let totalCents = 0;
  for (const e of expenses) {
    if (!inMonth(e.date, month)) continue;
    const cents = Math.round(e.amount * 100);
    totalCents += cents;
    if (e.tag === "need" || e.tag === "want" || e.tag === "savings") buckets[e.tag] += cents;
    else buckets.untagged += cents;
  }
  return TAG_ORDER.map((tag) => ({
    tag,
    amount: buckets[tag] / 100,
    percent: totalCents > 0 ? Math.round((buckets[tag] / totalCents) * 100) : 0,
  }));
}

export interface MetricComparison {
  current: number;
  previous: number;
  delta: number;
  percentChange: number | null;
  status: "ok" | "new" | "na";
}

function buildComparison(current: number, previous: number, requirePositivePrev: boolean): MetricComparison {
  const currCents = Math.round(current * 100);
  const prevCents = Math.round(previous * 100);
  const delta = (currCents - prevCents) / 100;
  if (prevCents === 0 && currCents === 0) {
    return { current, previous, delta, percentChange: null, status: "na" };
  }
  if (prevCents === 0 && currCents > 0) {
    return { current, previous, delta, percentChange: null, status: "new" };
  }
  if (requirePositivePrev && prevCents <= 0) {
    return { current, previous, delta, percentChange: null, status: "na" };
  }
  const percentChange = Math.round(((currCents - prevCents) / prevCents) * 1000) / 10;
  return { current, previous, delta, percentChange, status: "ok" };
}

/** Compares full selected month totals against the previous month. */
export function compareMonths(
  expenses: readonly Dated[],
  income: readonly Dated[],
  month: string,
): {
  previousMonth: string;
  income: MetricComparison;
  spending: MetricComparison;
  savings: MetricComparison;
} {
  const previousMonth = shiftMonth(month, -1);
  const curr = monthSummary(expenses, income, month);
  const prev = monthSummary(expenses, income, previousMonth);
  return {
    previousMonth,
    income: buildComparison(curr.income, prev.income, false),
    spending: buildComparison(curr.spending, prev.spending, false),
    savings: buildComparison(curr.savings, prev.savings, true),
  };
}
