import { MAX_AMOUNT, MAX_NAME, MAX_NOTE } from "./backup";
import { inRange, isISODate, parsePositiveAmount, toCents } from "./calc";
import {
  CATEGORY_COLORS,
  EXPENSE_TAG_LABELS,
  isExpenseTag,
  type Category,
  type Expense,
  type ExpenseTag,
  type Income,
} from "./types";

export const MAX_CSV_BYTES = 10_000_000;
export const MAX_CSV_ROWS = 50_000;

const FORMULA_PREFIX = /^(?:[=+\-@\\\t\r]|\s+[=+\-@\\\t\r])/;
const ESCAPED_FORMULA_PREFIX = /^'(?:[=+\-@\\\t\r]|\s+[=+\-@\\\t\r])/;
const LITERAL_APOSTROPHE_FORMULA_PREFIX = /^'+(?=(?:[=+\-@\\\t\r]|\s+[=+\-@\\\t\r]))/;
const ESCAPED_LITERAL_APOSTROPHE_PREFIX = /^''+(?:[=+\-@\\\t\r]|\s+[=+\-@\\\t\r])/;

function cell(value: string | number): string {
  let text = String(value);
  // Spreadsheet apps run cells that start with these (or whitespace followed by them) as formulas.
  if (
    typeof value === "string" &&
    (FORMULA_PREFIX.test(text) || LITERAL_APOSTROPHE_FORMULA_PREFIX.test(text))
  ) {
    text = `'${text}`;
  }
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function unescapeFormulaCell(value: string): string {
  if (ESCAPED_LITERAL_APOSTROPHE_PREFIX.test(value)) return value.slice(1);
  return ESCAPED_FORMULA_PREFIX.test(value) ? value.slice(1) : value;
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
        tag: e.tag && isExpenseTag(e.tag) ? EXPENSE_TAG_LABELS[e.tag] : "",
      })),
    ...income
      .filter((i) => inRange(i.date, from, to))
      .map((i) => ({
        type: "Income",
        date: i.date,
        category: "Salary",
        amount: i.amount,
        note: i.note,
        tag: "",
      })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const lines = [
    "Type,Date,Category,Amount,Note,Tag",
    ...rows.map((r) => [r.type, r.date, r.category, r.amount, r.note, r.tag].map(cell).join(",")),
  ];
  return { csv: `\uFEFF${lines.join("\r\n")}\r\n`, rows: rows.length };
}

/** Parses RFC-4180 CSV text safely without external libraries. */
export function parseCsvRows(
  rawText: string,
): { ok: true; rows: string[][] } | { ok: false; error: string } {
  if (new TextEncoder().encode(rawText).byteLength > MAX_CSV_BYTES) {
    return {
      ok: false,
      error: `That CSV file is too large (max ${MAX_CSV_BYTES / 1_000_000} MB).`,
    };
  }
  const text = rawText.startsWith("\uFEFF") ? rawText.slice(1) : rawText;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      if (field.length !== 0) return { ok: false, error: "That CSV file has malformed quotes." };
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field);
      field = "";
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      if (rows.length > MAX_CSV_ROWS + 1) {
        return { ok: false, error: `That CSV file has too many rows (max ${MAX_CSV_ROWS}).` };
      }
    } else {
      field += ch;
    }
  }

  if (inQuotes) return { ok: false, error: "That CSV file has an unclosed quote." };
  row.push(field);
  if (row.some((c) => c !== "")) rows.push(row);
  if (rows.length > MAX_CSV_ROWS + 1) {
    return { ok: false, error: `That CSV file has too many rows (max ${MAX_CSV_ROWS}).` };
  }
  return { ok: true, rows };
}

export interface CsvImportPreview {
  newCategories: Category[];
  newExpenses: Expense[];
  newIncome: Income[];
  duplicatesSkipped: number;
  invalidRows: number;
}

export type ParsedCsvImport =
  { ok: true; preview: CsvImportPreview } | { ok: false; error: string };

function expenseKey(
  dateVal: string,
  amountVal: number,
  categoryLower: string,
  noteVal: string,
): string {
  return `${dateVal}|${toCents(amountVal)}|${categoryLower}|${noteVal.trim()}`;
}

function incomeKey(dateVal: string, amountVal: number, noteVal: string): string {
  return `${dateVal}|${toCents(amountVal)}|${noteVal.trim()}`;
}

/** Parses and validates a 5-column or 6-column Ledger CSV, auto-creating missing categories and skipping duplicates. */
export function parseCsvImport(
  rawText: string,
  existingCategories: readonly Category[],
  existingExpenses: readonly Expense[],
  existingIncome: readonly Income[],
  createId: () => string = () => crypto.randomUUID(),
): ParsedCsvImport {
  const parsed = parseCsvRows(rawText);
  if (!parsed.ok) return parsed;
  if (parsed.rows.length === 0) return { ok: false, error: "That CSV file is empty." };

  const header = parsed.rows[0]!.map((h) => h.trim().toLowerCase());
  const is5Col =
    header.length === 5 &&
    header[0] === "type" &&
    header[1] === "date" &&
    header[2] === "category" &&
    header[3] === "amount" &&
    header[4] === "note";
  const is6Col =
    header.length === 6 &&
    header[0] === "type" &&
    header[1] === "date" &&
    header[2] === "category" &&
    header[3] === "amount" &&
    header[4] === "note" &&
    header[5] === "tag";

  if (!is5Col && !is6Col) {
    return {
      ok: false,
      error: "Expected header: Type,Date,Category,Amount,Note (with optional Tag column).",
    };
  }

  const catNamesById = new Map(existingCategories.map((c) => [c.id, c.name.trim().toLowerCase()]));
  const catByLowerName = new Map(existingCategories.map((c) => [c.name.trim().toLowerCase(), c]));
  const expenseKeys = new Set(
    existingExpenses.map((e) =>
      expenseKey(e.date, e.amount, catNamesById.get(e.categoryId) ?? "uncategorised", e.note),
    ),
  );
  const incomeKeys = new Set(existingIncome.map((i) => incomeKey(i.date, i.amount, i.note)));

  const pendingCategories = new Map<string, Category>();
  const newExpenses: Expense[] = [];
  const newIncome: Income[] = [];
  let duplicatesSkipped = 0;
  let invalidRows = 0;
  let nextColorIndex = existingCategories.length;

  for (const cols of parsed.rows.slice(1)) {
    if (cols.length !== header.length) {
      invalidRows += 1;
      continue;
    }

    const typeRaw = (cols[0] ?? "").trim().toLowerCase();
    const dateRaw = (cols[1] ?? "").trim();
    const categoryRaw = unescapeFormulaCell((cols[2] ?? "").trim())
      .trim()
      .slice(0, MAX_NAME);
    const amountRaw = (cols[3] ?? "").trim();
    const noteClean = unescapeFormulaCell(cols[4] ?? "").slice(0, MAX_NOTE);
    const tagRaw = is6Col || cols.length === 6 ? (cols[5] ?? "").trim().toLowerCase() : "";

    if (!isISODate(dateRaw)) {
      invalidRows += 1;
      continue;
    }

    const amount = parsePositiveAmount(amountRaw, MAX_AMOUNT);
    if (amount === null) {
      invalidRows += 1;
      continue;
    }

    if (typeRaw === "expense") {
      if (!categoryRaw) {
        invalidRows += 1;
        continue;
      }
      let tag: ExpenseTag | undefined;
      if (tagRaw) {
        if (!isExpenseTag(tagRaw)) {
          invalidRows += 1;
          continue;
        }
        tag = tagRaw;
      }
      const lowerCat = categoryRaw.toLowerCase();
      const key = expenseKey(dateRaw, amount, lowerCat, noteClean);
      if (expenseKeys.has(key)) {
        duplicatesSkipped += 1;
        continue;
      }

      let category = catByLowerName.get(lowerCat) ?? pendingCategories.get(lowerCat);
      if (!category) {
        const color =
          CATEGORY_COLORS[nextColorIndex % CATEGORY_COLORS.length] ?? CATEGORY_COLORS[0];
        nextColorIndex += 1;
        category = { id: createId(), name: categoryRaw, color };
        pendingCategories.set(lowerCat, category);
      }

      const exp: Expense = {
        id: createId(),
        amount,
        date: dateRaw,
        categoryId: category.id,
        note: noteClean,
      };
      if (tag) exp.tag = tag;
      newExpenses.push(exp);
      expenseKeys.add(key);
    } else if (typeRaw === "income") {
      if (tagRaw) {
        invalidRows += 1;
        continue;
      }
      const key = incomeKey(dateRaw, amount, noteClean);
      if (incomeKeys.has(key)) {
        duplicatesSkipped += 1;
        continue;
      }
      newIncome.push({ id: createId(), amount, date: dateRaw, note: noteClean });
      incomeKeys.add(key);
    } else {
      invalidRows += 1;
    }
  }

  return {
    ok: true,
    preview: {
      newCategories: [...pendingCategories.values()],
      newExpenses,
      newIncome,
      duplicatesSkipped,
      invalidRows,
    },
  };
}
