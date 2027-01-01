// Online storage. Every request runs as the signed-in person, and the database's
// row-level rules return and accept only that person's own rows.
import { supabase } from "@/integrations/supabase/client";
import { DEFAULT_CURRENCY, isCurrencyCode } from "./money";
import { STARTER_CATEGORIES, type Budget, type Category, type Expense, type Income, type LedgerData } from "./types";

const PAGE = 1000;

/** The API caps each response, so read on until a page comes back empty. */
async function readAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1);
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) return rows;
    rows.push(...data);
  }
}

function check({ error }: { error: { message: string } | null }): void {
  if (error) throw new Error(error.message);
}

export async function loadAll(): Promise<LedgerData> {
  // Gives a brand-new account its starter categories, once.
  check(await supabase.rpc("ensure_ledger", { starters: STARTER_CATEGORIES.map((c) => ({ ...c })) }));

  const [settings, categories, expenses, income, budgets] = await Promise.all([
    supabase.from("user_settings").select("currency").maybeSingle(),
    readAll((from, to) => supabase.from("categories").select("id, name, color").order("id").range(from, to)),
    readAll((from, to) =>
      supabase.from("expenses").select("id, amount, date, category_id, note").order("id").range(from, to),
    ),
    readAll((from, to) => supabase.from("income").select("id, amount, date, note").order("id").range(from, to)),
    readAll((from, to) =>
      supabase.from("budgets").select("category_id, monthly_limit").order("category_id").range(from, to),
    ),
  ]);
  check(settings);
  const saved = settings.data?.currency;
  return {
    currency: isCurrencyCode(saved) ? saved : DEFAULT_CURRENCY,
    categories,
    expenses: expenses.map((e) => ({
      id: e.id,
      amount: Number(e.amount),
      date: e.date,
      categoryId: e.category_id,
      note: e.note,
    })),
    income: income.map((i) => ({ id: i.id, amount: Number(i.amount), date: i.date, note: i.note })),
    budgets: budgets.map((b) => ({ categoryId: b.category_id, limit: Number(b.monthly_limit) })),
  };
}

export async function putExpense(e: Expense): Promise<void> {
  check(
    await supabase
      .from("expenses")
      .upsert(
        { id: e.id, amount: e.amount, date: e.date, category_id: e.categoryId, note: e.note },
        { onConflict: "user_id,id" },
      ),
  );
}

export async function putIncome(i: Income): Promise<void> {
  check(
    await supabase
      .from("income")
      .upsert({ id: i.id, amount: i.amount, date: i.date, note: i.note }, { onConflict: "user_id,id" }),
  );
}

export async function putCategory(c: Category): Promise<void> {
  check(
    await supabase
      .from("categories")
      .upsert({ id: c.id, name: c.name, color: c.color }, { onConflict: "user_id,id" }),
  );
}

export async function putBudget(b: Budget): Promise<void> {
  check(
    await supabase
      .from("budgets")
      .upsert({ category_id: b.categoryId, monthly_limit: b.limit }, { onConflict: "user_id,category_id" }),
  );
}

export async function putCurrency(userId: string, currency: string): Promise<void> {
  check(await supabase.from("user_settings").upsert({ user_id: userId, currency }, { onConflict: "user_id" }));
}

export async function removeExpense(id: string): Promise<void> {
  check(await supabase.from("expenses").delete().eq("id", id));
}

export async function removeIncome(id: string): Promise<void> {
  check(await supabase.from("income").delete().eq("id", id));
}

/** The category's monthly limit goes with it (the database cascades the delete). */
export async function removeCategory(id: string): Promise<void> {
  check(await supabase.from("categories").delete().eq("id", id));
}

export async function removeBudget(categoryId: string): Promise<void> {
  check(await supabase.from("budgets").delete().eq("category_id", categoryId));
}

/** Swaps the whole dataset in one database transaction, so a failed restore leaves the old data intact. */
export async function replaceAll(data: LedgerData): Promise<void> {
  check(await supabase.rpc("replace_ledger", { payload: JSON.parse(JSON.stringify(data)) }));
}
