import { describe, expect, it } from "vitest";
import { parseBackup, serializeBackup } from "@/lib/finance/backup";
import {
  budgetStatus,
  monthBounds,
  monthSummary,
  shiftMonth,
  spendingByCategory,
} from "@/lib/finance/calc";
import { entriesToCsv } from "@/lib/finance/csv";
import { formatMoney } from "@/lib/finance/money";
import type { LedgerData } from "@/lib/finance/types";

const expenses = [
  { id: "e1", amount: 1200.1, date: "2026-12-03", categoryId: "food", note: "" },
  { id: "e2", amount: 800.2, date: "2026-12-20", categoryId: "food", note: "" },
  { id: "e3", amount: 15000, date: "2026-12-01", categoryId: "rent", note: "" },
  { id: "e4", amount: 999, date: "2026-11-30", categoryId: "food", note: "" },
];
const income = [
  { id: "i1", amount: 60000, date: "2026-12-01", note: "" },
  { id: "i2", amount: 55000, date: "2026-11-01", note: "" },
];

describe("monthly savings", () => {
  it("is that month's income minus that month's spending", () => {
    expect(monthSummary(expenses, income, "2026-12")).toEqual({
      income: 60000,
      spending: 17000.3,
      savings: 42999.7,
    });
  });

  it("goes negative when spending is higher than income", () => {
    expect(monthSummary(expenses, [], "2026-11").savings).toBe(-999);
  });
});

describe("spending by category", () => {
  it("totals each category for the selected month only", () => {
    const totals = spendingByCategory(expenses, "2026-12");
    expect(totals.get("food")).toBe(2000.3);
    expect(totals.get("rent")).toBe(15000);
  });
});

describe("budget limits", () => {
  it("shows what is left and the share used", () => {
    expect(budgetStatus(5000, 2000)).toEqual({ remaining: 3000, percentUsed: 40, over: false });
  });

  it("is not crossed when spending equals the limit", () => {
    expect(budgetStatus(5000, 5000).over).toBe(false);
  });

  it("is crossed when spending goes above the limit", () => {
    expect(budgetStatus(5000, 5000.01)).toMatchObject({ remaining: -0.01, over: true });
  });
});

describe("months", () => {
  it("moves across year boundaries", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });

  it("knows the last day of a month", () => {
    expect(monthBounds("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });
});

describe("currency display", () => {
  it("uses Indian grouping for rupees", () => {
    expect(formatMoney(125000, "INR")).toBe("₹1,25,000");
  });

  it("shows paise with two digits", () => {
    expect(formatMoney(1300.5, "INR")).toBe("₹1,300.50");
  });

  it("changes the symbol and format without converting the figure", () => {
    expect(formatMoney(125000, "USD")).toBe("$125,000");
  });
});

describe("backup and restore", () => {
  const data: LedgerData = {
    currency: "INR",
    categories: [{ id: "food", name: "Food", color: "oklch(0.7 0.1 150)" }],
    expenses: [expenses[0]!],
    income: [income[0]!],
    budgets: [{ categoryId: "food", limit: 5000 }],
  };

  it("restores exactly what was backed up", () => {
    expect(parseBackup(serializeBackup(data, "2026-12-31T00:00:00Z"))).toEqual({ ok: true, data });
  });

  it("rejects a file that is not a backup or holds a bad entry", () => {
    expect(parseBackup("not json").ok).toBe(false);
    expect(parseBackup(JSON.stringify({ hello: "world" })).ok).toBe(false);
    const bad = JSON.parse(serializeBackup(data, "x")) as { expenses: { amount: number }[] };
    bad.expenses[0]!.amount = -5;
    expect(parseBackup(JSON.stringify(bad)).ok).toBe(false);
  });
});

describe("spreadsheet export", () => {
  it("includes only entries inside the chosen dates and keeps notes safe", () => {
    const cats = [{ id: "food", name: "Food", color: "" }];
    const { csv, rows } = entriesToCsv(
      [{ id: "x", amount: 50, date: "2026-12-05", categoryId: "food", note: '=SUM(A1), "tea"' }, expenses[3]!],
      income,
      cats,
      "2026-12-01",
      "2026-12-31",
    );
    expect(rows).toBe(2);
    expect(csv).toContain('Expense,2026-12-05,Food,50,"\'=SUM(A1), ""tea"""');
    expect(csv).toContain("Income,2026-12-01,Salary,60000,");
    expect(csv).not.toContain("2026-11");
  });
});
