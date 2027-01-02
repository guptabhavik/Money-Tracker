export interface Category {
  id: string;
  name: string;
  color: string;
}

export const EXPENSE_TAGS = ["need", "want", "savings"] as const;
export type ExpenseTag = (typeof EXPENSE_TAGS)[number];

export const EXPENSE_TAG_LABELS: Record<ExpenseTag, string> = {
  need: "Need",
  want: "Want",
  savings: "Savings",
};

export function isExpenseTag(value: unknown): value is ExpenseTag {
  return typeof value === "string" && (EXPENSE_TAGS as readonly string[]).includes(value);
}

export interface Expense {
  id: string;
  amount: number;
  /** YYYY-MM-DD */
  date: string;
  categoryId: string;
  note: string;
  tag?: ExpenseTag;
}

export interface Income {
  id: string;
  amount: number;
  /** YYYY-MM-DD */
  date: string;
  note: string;
}

export interface Budget {
  categoryId: string;
  limit: number;
}

export interface QuickPreset {
  id: string;
  label: string;
  amount: number;
  categoryId: string;
  note?: string;
}

export type HolidayType = "office" | "wfh" | "personal";

export interface Holiday {
  id: string;
  date: string;
  type: HolidayType;
  note?: string;
}

export interface LedgerData {
  currency: string;
  categories: Category[];
  expenses: Expense[];
  income: Income[];
  budgets: Budget[];
  holidays?: Holiday[];
}

export const CATEGORY_COLORS = [
  "oklch(0.78 0.16 155)",
  "oklch(0.8 0.14 85)",
  "oklch(0.72 0.14 235)",
  "oklch(0.74 0.15 320)",
  "oklch(0.72 0.17 40)",
  "oklch(0.8 0.12 190)",
  "oklch(0.7 0.16 285)",
  "oklch(0.75 0.03 120)",
] as const;

const STARTER_NAMES = [
  "Food",
  "Rent",
  "Transport",
  "Shopping",
  "Bills",
  "Health",
  "Entertainment",
  "Other",
] as const;

export const STARTER_CATEGORIES: Category[] = STARTER_NAMES.map((name, i) => ({
  id: `cat-${name.toLowerCase()}`,
  name,
  color: CATEGORY_COLORS[i % CATEGORY_COLORS.length] ?? "oklch(0.75 0.03 120)",
}));
