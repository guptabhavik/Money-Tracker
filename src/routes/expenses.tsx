import { createFileRoute } from "@tanstack/react-router";
import { Plus, Search } from "lucide-react";
import { useState } from "react";
import { EntryDialog, type EntryTarget } from "@/components/finance/entry-dialog";
import { MonthSwitcher, PageHeader, Panel, WhenReady, dayLabel, monthLabel, resolveMonth, useMoney } from "@/components/finance/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { inMonth, isoOfDate, sumAmounts } from "@/lib/finance/calc";
import { expenseSearch, pageHead } from "@/lib/finance/search";
import { useLedger } from "@/lib/finance/store";
import type { Expense } from "@/lib/finance/types";

export const Route = createFileRoute("/expenses")({
  validateSearch: expenseSearch,
  head: () => pageHead("Expenses — Ledger", "Add, edit and search your spending by day, month and category."),
  component: ExpensesPage,
});

const ALL = "all";

function ExpensesPage() {
  const { m } = Route.useSearch();
  const navigate = Route.useNavigate();
  const month = resolveMonth(m);
  return (
    <>
      <PageHeader title="Expenses">
        <MonthSwitcher month={month} onChange={(next) => navigate({ to: ".", search: (prev) => ({ ...prev, m: next }) })} />
      </PageHeader>
      <WhenReady>
        <ExpensesBody month={month} />
      </WhenReady>
    </>
  );
}

function ExpensesBody({ month }: { month: string }) {
  const { cat, q } = Route.useSearch();
  const navigate = Route.useNavigate();
  const ledger = useLedger();
  const money = useMoney();
  const [target, setTarget] = useState<EntryTarget | null>(null);

  const known = new Map(ledger.categories.map((c) => [c.id, c]));
  const category = cat && known.has(cat) ? cat : ALL;
  const query = (q ?? "").trim().toLowerCase();

  const inThisMonth = ledger.expenses.filter((e) => inMonth(e.date, month));
  const shown = inThisMonth
    .filter((e) => category === ALL || e.categoryId === category)
    .filter((e) => !query || e.note.toLowerCase().includes(query))
    .sort((a, b) => b.date.localeCompare(a.date));

  const days = new Map<string, Expense[]>();
  for (const e of shown) days.set(e.date, [...(days.get(e.date) ?? []), e]);

  const today = isoOfDate(new Date());
  const defaultDate = inMonth(today, month) ? today : `${month}-01`;
  const filtered = category !== ALL || query !== "";

  return (
    <div className="space-y-4">
      <Panel className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">
            {filtered ? "Matching expenses" : `Spent in ${monthLabel(month)}`}
          </p>
          <p className="mt-1 truncate font-mono text-2xl font-medium tabular-nums" data-testid="expenses-total">
            {money(sumAmounts(shown))}
          </p>
        </div>
        <Button onClick={() => setTarget({ kind: "expense" })}>
          <Plus /> Add expense
        </Button>
      </Panel>

      <div className="grid gap-2 sm:grid-cols-[12rem_minmax(0,1fr)]">
        <Select
          value={category}
          onValueChange={(value) =>
            navigate({ to: ".", search: (prev) => ({ ...prev, cat: value === ALL ? undefined : value }) })
          }
        >
          <SelectTrigger aria-label="Filter by category">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All categories</SelectItem>
            {ledger.categories.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label="Search notes"
            placeholder="Search notes"
            className="pl-9"
            value={q ?? ""}
            onChange={(e) =>
              navigate({ to: ".", replace: true, search: (prev) => ({ ...prev, q: e.target.value || undefined }) })
            }
          />
        </div>
      </div>

      {days.size === 0 ? (
        <Panel>
          <p className="text-sm text-muted-foreground">
            {filtered ? "No expenses match these filters." : `No expenses recorded for ${monthLabel(month)} yet.`}
          </p>
        </Panel>
      ) : (
        [...days.entries()].map(([date, items]) => (
          <Panel key={date} title={dayLabel(date)} action={<span className="font-mono text-xs text-muted-foreground tabular-nums">{money(sumAmounts(items))}</span>}>
            <ul className="divide-y divide-dashed divide-border">
              {items.map((e) => {
                const c = known.get(e.categoryId);
                return (
                  <li key={e.id}>
                    <button
                      type="button"
                      onClick={() => setTarget({ kind: "expense", entry: e })}
                      aria-label={`Edit ${c?.name ?? "Uncategorised"} expense of ${money(e.amount)}`}
                      className="grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-sm py-2.5 text-left text-sm hover:bg-accent/50 focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-hidden"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: c?.color ?? "var(--muted-foreground)" }} aria-hidden />
                        <span className="min-w-0">
                          <span className="block truncate">{c?.name ?? "Uncategorised"}</span>
                          {e.note ? <span className="block truncate text-xs text-muted-foreground">{e.note}</span> : null}
                        </span>
                      </span>
                      <span className="font-mono tabular-nums">{money(e.amount)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Panel>
        ))
      )}

      {target ? <EntryDialog target={target} defaultDate={defaultDate} onClose={() => setTarget(null)} /> : null}
    </div>
  );
}
