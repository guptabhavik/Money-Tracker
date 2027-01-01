import { describe, expect, it } from "vitest";
import { MAX_NOTE, parseBackup, serializeBackup } from "@/lib/finance/backup";
import {
  budgetLevel,
  budgetStatus,
  compareMonths,
  countExtraExpenseFilters,
  filterExpenses,
  monthBounds,
  monthSummary,
  parseNonNegativeAmount,
  parsePositiveAmount,
  safeToSpend,
  shiftMonth,
  spendingByCategory,
  spendingByTag,
} from "@/lib/finance/calc";
import { entriesToCsv } from "@/lib/finance/csv";
import { formatMoney } from "@/lib/finance/money";
import { MAX_PRESETS, parsePresets, serializePresets, validatePresetInput } from "@/lib/finance/presets";
import { expenseSearch } from "@/lib/finance/search";
import type { LedgerData, QuickPreset } from "@/lib/finance/types";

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

describe("amount parsing", () => {
  it("parses positive finite amounts rounded safely to hundredths", () => {
    expect(parsePositiveAmount("125.5")).toBe(125.5);
    expect(parsePositiveAmount(" 0.009 ")).toBe(0.01);
    expect(parsePositiveAmount("10.555")).toBe(10.56);
    expect(parsePositiveAmount(".5")).toBe(0.5);
  });

  it("rejects zero, negative, signed, scientific, non-finite and oversized inputs", () => {
    for (const bad of ["", "0", "0.00", "0.001", "-5", "+5", "1e5", "Infinity", "NaN", "abc", "1000000000001"]) {
      expect(parsePositiveAmount(bad)).toBeNull();
    }
  });

  it("allows zero only for non-negative amount parsing", () => {
    expect(parseNonNegativeAmount("0")).toBe(0);
    expect(parseNonNegativeAmount("0.00")).toBe(0);
    expect(parseNonNegativeAmount("-1")).toBeNull();
    expect(parseNonNegativeAmount("1e3")).toBeNull();
  });
});

describe("expense filtering", () => {
  const categoryNames = new Map([
    ["food", "Food"],
    ["rent", "Rent"],
  ]);

  it("scopes to the selected month when no date range is set", () => {
    const result = filterExpenses(expenses, categoryNames, "2026-12", {});
    expect(result.error).toBeNull();
    expect(result.usesDateRange).toBe(false);
    expect(result.items.map((e) => e.id)).toEqual(["e2", "e1", "e3"]);
  });

  it("searches across all months when from or to is set", () => {
    const result = filterExpenses(expenses, categoryNames, "2026-12", { from: "2026-11-30", to: "2026-12-03" });
    expect(result.error).toBeNull();
    expect(result.usesDateRange).toBe(true);
    expect(result.items.map((e) => e.id)).toEqual(["e1", "e3", "e4"]);
  });

  it("matches both note and category name case-insensitively", () => {
    const list = [
      { id: "a", amount: 50, date: "2026-12-01", categoryId: "food", note: "Chai" },
      { id: "b", amount: 150, date: "2026-12-02", categoryId: "rent", note: "Monthly" },
      { id: "c", amount: 75, date: "2026-12-03", categoryId: "deleted-cat", note: "Misc" },
    ];
    expect(filterExpenses(list, categoryNames, "2026-12", { q: "chai" }).items.map((e) => e.id)).toEqual(["a"]);
    expect(filterExpenses(list, categoryNames, "2026-12", { q: "FOOD" }).items.map((e) => e.id)).toEqual(["a"]);
    expect(filterExpenses(list, categoryNames, "2026-12", { q: "uncat" }).items.map((e) => e.id)).toEqual(["c"]);
  });

  it("filters by min and max amounts in integer cents", () => {
    const result = filterExpenses(expenses, categoryNames, "2026-12", { min: "800.20", max: "1200.10" });
    expect(result.error).toBeNull();
    expect(result.items.map((e) => e.id)).toEqual(["e2", "e1"]);
  });

  it("returns an inline error with zero results for inverted or invalid ranges", () => {
    const badDates = filterExpenses(expenses, categoryNames, "2026-12", { from: "2026-12-10", to: "2026-12-01" });
    expect(badDates.items).toEqual([]);
    expect(badDates.error).toBeTruthy();

    const badAmounts = filterExpenses(expenses, categoryNames, "2026-12", { min: "500", max: "100" });
    expect(badAmounts.items).toEqual([]);
    expect(badAmounts.error).toBeTruthy();

    const invalidAmount = filterExpenses(expenses, categoryNames, "2026-12", { min: "-10" });
    expect(invalidAmount.items).toEqual([]);
    expect(invalidAmount.error).toBeTruthy();
  });

  it("counts extra filters cleanly", () => {
    expect(countExtraExpenseFilters({})).toBe(0);
    expect(countExtraExpenseFilters({ cat: "food", q: "tea" })).toBe(0);
    expect(countExtraExpenseFilters({ from: "2026-12-01", min: "100" })).toBe(2);
  });
});

describe("quick-add presets", () => {
  it("round-trips valid presets and drops malformed or duplicate entries", () => {
    const sample: QuickPreset[] = [
      { id: "p1", label: "Coffee", amount: 120.5, categoryId: "food", note: "Morning coffee" },
      { id: "p2", label: "Metro", amount: 40, categoryId: "deleted-cat" },
    ];
    expect(parsePresets(serializePresets(sample))).toEqual(sample);
    expect(parsePresets(undefined)).toEqual([]);
    expect(parsePresets("not json")).toEqual([]);
    expect(parsePresets(JSON.stringify([{ id: "bad", label: "", amount: -5, categoryId: "food" }]))).toEqual([]);
    expect(parsePresets(JSON.stringify([sample[0], sample[0]]))).toHaveLength(1);
  });

  it("caps presets at MAX_PRESETS", () => {
    const tooMany: QuickPreset[] = Array.from({ length: MAX_PRESETS + 3 }, (_, i) => ({
      id: `p-${i}`,
      label: `Item ${i}`,
      amount: 10,
      categoryId: "food",
    }));
    const serialized = serializePresets(tooMany);
    expect(parsePresets(serialized)).toHaveLength(MAX_PRESETS);
    expect(parsePresets(JSON.stringify(tooMany))).toEqual([]);
  });

  it("validates preset form inputs", () => {
    expect(
      validatePresetInput({ id: "x", label: "  Lunch ", amountRaw: "150.25", categoryId: "food", noteRaw: " Office " }),
    ).toEqual({
      ok: true,
      preset: { id: "x", label: "Lunch", amount: 150.25, categoryId: "food", note: "Office" },
    });
    expect(validatePresetInput({ id: "x", label: " ", amountRaw: "100", categoryId: "food" }).ok).toBe(false);
    expect(validatePresetInput({ id: "x", label: "Tea", amountRaw: "0", categoryId: "food" }).ok).toBe(false);
    expect(validatePresetInput({ id: "x", label: "Tea", amountRaw: "20", categoryId: "" }).ok).toBe(false);
  });
});

describe("expense search params schema", () => {
  it("caps q and safely drops invalid dates and amounts", () => {
    const parsed = expenseSearch.parse({
      m: "2026-12",
      q: "a".repeat(MAX_NOTE + 5),
      from: "2026-13-40",
      to: "2026-12-31",
      min: "-5",
      max: "250.5",
    });
    expect(parsed.m).toBe("2026-12");
    expect(parsed.q).toBeUndefined();
    expect(parsed.from).toBeUndefined();
    expect(parsed.to).toBe("2026-12-31");
    expect(parsed.min).toBeUndefined();
    expect(parsed.max).toBe("250.5");
  });
});

describe("budget warning levels", () => {
  it("uses exact integer-cent ratios for 75% and 100% thresholds", () => {
    expect(budgetLevel(0, 100)).toBe("ok");
    expect(budgetLevel(10000, 7499.99)).toBe("ok");
    expect(budgetLevel(10000, 7499)).toBe("ok");
    expect(budgetLevel(10000, 7500)).toBe("warning");
    expect(budgetLevel(10000, 9999.99)).toBe("warning");
    expect(budgetLevel(10000, 10000)).toBe("limit");
    expect(budgetLevel(10000, 10000.01)).toBe("limit");
  });
});

describe("daily safe to spend", () => {
  it("returns no-budget when no limits are set", () => {
    expect(safeToSpend(0, 500, "2027-01", "2027-01-10")).toEqual({
      status: "no-budget",
      remaining: 0,
      daysLeft: 0,
      dailyAllowance: 0,
    });
  });

  it("includes today for the current month and floors to hundredths", () => {
    expect(safeToSpend(100, 0, "2027-01", "2027-01-29")).toEqual({
      status: "ok",
      remaining: 100,
      daysLeft: 3,
      dailyAllowance: 33.33,
    });
    expect(safeToSpend(500, 200, "2027-01", "2027-01-31")).toEqual({
      status: "ok",
      remaining: 300,
      daysLeft: 1,
      dailyAllowance: 300,
    });
  });

  it("handles past months, future months, and exhausted/over budgets", () => {
    expect(safeToSpend(1000, 400, "2026-12", "2027-01-01")).toEqual({
      status: "past",
      remaining: 600,
      daysLeft: 0,
      dailyAllowance: 0,
    });
    expect(safeToSpend(2800, 0, "2027-02", "2027-01-01")).toEqual({
      status: "ok",
      remaining: 2800,
      daysLeft: 28,
      dailyAllowance: 100,
    });
    expect(safeToSpend(1000, 1000, "2027-01", "2027-01-15")).toEqual({
      status: "exhausted",
      remaining: 0,
      daysLeft: 17,
      dailyAllowance: 0,
    });
    expect(safeToSpend(1000, 1250.5, "2027-01", "2027-01-15")).toEqual({
      status: "exhausted",
      remaining: -250.5,
      daysLeft: 17,
      dailyAllowance: 0,
    });
  });
});

describe("spending by Need / Want / Savings tag", () => {
  it("groups monthly spending in cents and puts legacy entries under untagged", () => {
    const tagged = [
      { date: "2026-12-01", amount: 500, tag: "need" },
      { date: "2026-12-02", amount: 250, tag: "want" },
      { date: "2026-12-03", amount: 150, tag: "savings" },
      { date: "2026-12-04", amount: 100 },
      { date: "2026-11-30", amount: 999, tag: "need" },
    ];
    expect(spendingByTag(tagged, "2026-12")).toEqual([
      { tag: "need", amount: 500, percent: 50 },
      { tag: "want", amount: 250, percent: 25 },
      { tag: "savings", amount: 150, percent: 15 },
      { tag: "untagged", amount: 100, percent: 10 },
    ]);
    expect(spendingByTag([], "2026-12")).toEqual([
      { tag: "need", amount: 0, percent: 0 },
      { tag: "want", amount: 0, percent: 0 },
      { tag: "savings", amount: 0, percent: 0 },
      { tag: "untagged", amount: 0, percent: 0 },
    ]);
  });
});

describe("month-over-month comparison", () => {
  it("compares income, spending, and savings with safe percentage edge cases", () => {
    const cmp = compareMonths(expenses, income, "2026-12");
    expect(cmp.previousMonth).toBe("2026-11");
    expect(cmp.income).toEqual({
      current: 60000,
      previous: 55000,
      delta: 5000,
      percentChange: 9.1,
      status: "ok",
    });
    expect(cmp.spending.delta).toBe(16001.3);
    expect(cmp.spending.status).toBe("ok");
    expect(cmp.savings.delta).toBe(-11001.3);
    expect(cmp.savings.status).toBe("ok");

    const zeroToPositive = compareMonths(
      [{ date: "2027-01-01", amount: 100 }],
      [],
      "2027-01",
    );
    expect(zeroToPositive.income).toEqual({
      current: 0,
      previous: 0,
      delta: 0,
      percentChange: null,
      status: "na",
    });
    expect(zeroToPositive.spending).toEqual({
      current: 100,
      previous: 0,
      delta: 100,
      percentChange: null,
      status: "new",
    });
    expect(zeroToPositive.savings).toEqual({
      current: -100,
      previous: 0,
      delta: -100,
      percentChange: null,
      status: "na",
    });

    const negativePrevSavings = compareMonths(
      [
        { date: "2026-12-01", amount: 1000 },
        { date: "2027-01-01", amount: 200 },
      ],
      [{ date: "2027-01-01", amount: 500 }],
      "2027-01",
    );
    expect(negativePrevSavings.savings).toEqual({
      current: 300,
      previous: -1000,
      delta: 1300,
      percentChange: null,
      status: "na",
    });
  });
});

describe("backup tag preservation", () => {
  it("preserves optional expense tags and rejects invalid tags", () => {
    const taggedData: LedgerData = {
      currency: "INR",
      categories: [{ id: "food", name: "Food", color: "oklch(0.7 0.1 150)" }],
      expenses: [
        { id: "e1", amount: 100, date: "2026-12-01", categoryId: "food", note: "Lunch", tag: "need" },
        { id: "e2", amount: 200, date: "2026-12-02", categoryId: "food", note: "Dinner" },
      ],
      income: [],
      budgets: [],
    };
    expect(parseBackup(serializeBackup(taggedData, "2026-12-31T00:00:00Z"))).toEqual({ ok: true, data: taggedData });

    const invalid = JSON.parse(serializeBackup(taggedData, "x")) as { expenses: { tag?: string }[] };
    invalid.expenses[0]!.tag = "invalid";
    expect(parseBackup(JSON.stringify(invalid)).ok).toBe(false);
  });
});
