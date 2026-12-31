import { z } from "zod";
import { isISODate } from "./calc";
import { isCurrencyCode } from "./money";
import type { LedgerData } from "./types";

export const MAX_AMOUNT = 1_000_000_000_000;
export const MAX_NOTE = 200;
export const MAX_NAME = 40;

const BACKUP_APP = "ledger-tracker";

const id = z.string().min(1).max(100);
const amount = z.number().positive().max(MAX_AMOUNT);
const date = z.string().refine(isISODate);
const note = z.string().max(MAX_NOTE);

const backupSchema = z.object({
  app: z.literal(BACKUP_APP),
  version: z.literal(1),
  currency: z.string().refine(isCurrencyCode),
  categories: z.array(z.object({ id, name: z.string().min(1).max(MAX_NAME), color: z.string().max(60) })),
  expenses: z.array(z.object({ id, amount, date, categoryId: id, note })),
  income: z.array(z.object({ id, amount, date, note })),
  budgets: z.array(z.object({ categoryId: id, limit: amount })),
});

export function serializeBackup(data: LedgerData, exportedAt: string): string {
  return JSON.stringify({ app: BACKUP_APP, version: 1, exportedAt, ...data }, null, 2);
}

export type ParsedBackup = { ok: true; data: LedgerData } | { ok: false };

/** Restore replaces everything, so a file is accepted only when every entry in it is valid. */
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false };
  }
  const parsed = backupSchema.safeParse(raw);
  if (!parsed.success) return { ok: false };
  const { currency, categories, expenses, income, budgets } = parsed.data;
  return { ok: true, data: { currency, categories, expenses, income, budgets } };
}
