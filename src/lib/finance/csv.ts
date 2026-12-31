import { inRange } from "./calc";
import type { Category, Expense, Income } from "./types";

function cell(value: string | number): string {
  let text = String(value);
  // Spreadsheet apps run cells that start with these as formulas.
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function entriesToCsv(
  expenses: readonly Expense[],
  income: readonly Income[],
  categories: readonly Category[],
  from: string,
  to: string,
): { csv: string; rows: number } {
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const rows = [
    ...expenses
      .filter((e) => inRange(e.date, from, to))
      .map((e) => ({
        type: "Expense",
        date: e.date,
        category: names.get(e.categoryId) ?? "Uncategorised",
        amount: e.amount,
        note: e.note,
      })),
    ...income
      .filter((i) => inRange(i.date, from, to))
      .map((i) => ({ type: "Income", date: i.date, category: "Salary", amount: i.amount, note: i.note })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const lines = [
    "Type,Date,Category,Amount,Note",
    ...rows.map((r) => [r.type, r.date, r.category, r.amount, r.note].map(cell).join(",")),
  ];
  return { csv: `\uFEFF${lines.join("\r\n")}\r\n`, rows: rows.length };
}
