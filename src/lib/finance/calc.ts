// Pure calculations for the tracker. Amounts are summed in hundredths to avoid float drift.

interface Dated {
  date: string;
  amount: number;
}

const pad = (n: number) => String(n).padStart(2, "0");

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
