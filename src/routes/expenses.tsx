import { createFileRoute, useLocation } from "@tanstack/react-router";
import { CreditCard, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";
import { EntryDialog, type EntryTarget } from "@/components/finance/entry-dialog";
import {
  Kbd,
  MonthSwitcher,
  PageHeader,
  Panel,
  TagBadge,
  WhenReady,
  dayLabel,
  monthLabel,
  resolveMonth,
  useMoney,
} from "@/components/finance/parts";
import { QuickPresets } from "@/components/finance/quick-presets";
import { registerSearchFocuser, useNewEntryShortcut } from "@/components/finance/shortcuts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MAX_AMOUNT, MAX_NOTE } from "@/lib/finance/backup";
import {
  countExtraExpenseFilters,
  filterExpenses,
  inMonth,
  isoOfDate,
  sumAmounts,
} from "@/lib/finance/calc";
import { expenseSearch, pageHead } from "@/lib/finance/search";
import { useLedger } from "@/lib/finance/store";
import { isExpenseTag } from "@/lib/finance/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/expenses")({
  validateSearch: expenseSearch,
  head: () =>
    pageHead("Expenses — Ledger", "Add, edit and search your spending by day, month and category."),
  component: ExpensesPage,
});

const ALL = "all";

function ExpensesPage() {
  const { m } = Route.useSearch();
  const navigate = Route.useNavigate();
  const month = resolveMonth(m);
  return (
    <>
      <PageHeader title="Expenses" titleClassName="text-expenses">
        <MonthSwitcher
          month={month}
          onChange={(next) => navigate({ to: ".", search: (prev) => ({ ...prev, m: next }) })}
        />
      </PageHeader>
      <WhenReady>
        <ExpensesBody month={month} />
      </WhenReady>
    </>
  );
}

function ExpensesBody({ month }: { month: string }) {
  const { cat, from, to } = Route.useSearch();
  const navigate = Route.useNavigate();
  const searchStr = useLocation({ select: (location) => location.searchStr });
  const ledger = useLedger();
  const money = useMoney();
  const [target, setTarget] = useState<EntryTarget | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [q, setQ] = useState("");
  const [minDraft, setMinDraft] = useState("");
  const [maxDraft, setMaxDraft] = useState("");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest" | "highest">("newest");

  const [filtersOpen, setFiltersOpen] = useState(Boolean(from || to));

  useEffect(() => {
    const params = new URLSearchParams(searchStr);
    if (!["q", "min", "max"].some((key) => params.has(key))) return;
    void navigate({
      to: ".",
      replace: true,
      search: (prev) => ({ m: prev.m, cat: prev.cat, from: prev.from, to: prev.to }),
    });
  }, [navigate, searchStr]);

  useEffect(() => {
    return registerSearchFocuser(() => searchInputRef.current?.focus());
  }, []);

  const openNewExpense = useCallback(() => setTarget({ kind: "expense" }), []);
  useNewEntryShortcut(openNewExpense);

  const known = new Map(ledger.categories.map((c) => [c.id, c]));
  const categoryNames = new Map(ledger.categories.map((c) => [c.id, c.name]));
  const category = cat && known.has(cat) ? cat : ALL;

  const extraCount = countExtraExpenseFilters({ from, to, min: minDraft, max: maxDraft });
  const {
    items: shown,
    error: filterError,
    usesDateRange,
  } = filterExpenses(
    ledger.expenses,
    categoryNames,
    month,
    { cat: category, q, from, to, min: minDraft, max: maxDraft },
    MAX_AMOUNT,
  );

  const sortedShown = [...shown].sort((a, b) =>
    sortOrder === "highest"
      ? b.amount - a.amount || b.date.localeCompare(a.date)
      : sortOrder === "oldest"
        ? a.date.localeCompare(b.date)
        : b.date.localeCompare(a.date),
  );
  const categorySpend = new Map<string, number>();
  for (const expense of shown) {
    categorySpend.set(
      expense.categoryId,
      (categorySpend.get(expense.categoryId) ?? 0) + expense.amount,
    );
  }
  const categorySlices = [...categorySpend.entries()]
    .map(([id, amount]) => ({
      id,
      amount,
      name: categoryNames.get(id) ?? "Uncategorised",
      color: ledger.categories.find((item) => item.id === id)?.color ?? "var(--muted-foreground)",
    }))
    .sort((a, b) => b.amount - a.amount);
  const tagTotals = shown.reduce(
    (totals, expense) => {
      const tag = isExpenseTag(expense.tag) ? expense.tag : "untagged";
      totals[tag] += expense.amount;
      return totals;
    },
    { need: 0, want: 0, savings: 0, untagged: 0 },
  );
  const totalShown = sumAmounts(shown);
  const averageSpend = shown.length > 0 ? totalShown / shown.length : 0;
  const categoriesUsed = categorySpend.size;

  const today = isoOfDate(new Date());
  const defaultDate = inMonth(today, month) ? today : `${month}-01`;
  const hasQuery = Boolean((q ?? "").trim());
  const filtered = category !== ALL || hasQuery || extraCount > 0;

  function updateAmountFilter(key: "min" | "max", raw: string) {
    if (key === "min") setMinDraft(raw);
    else setMaxDraft(raw);
  }

  function clearFilters() {
    setQ("");
    setMinDraft("");
    setMaxDraft("");
    void navigate({
      to: ".",
      replace: true,
      search: (prev) => ({
        m: prev.m,
        cat: undefined,
        from: undefined,
        to: undefined,
      }),
    });
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Total spent",
            value: money(totalShown),
            detail: usesDateRange ? "Filtered date range" : monthLabel(month),
            tone: "text-expenses",
          },
          {
            label: "Transactions",
            value: String(shown.length),
            detail: "Matching entries",
            tone: "text-foreground",
          },
          {
            label: "Average expense",
            value: money(averageSpend),
            detail: "Per transaction",
            tone: "text-foreground",
          },
          {
            label: "Categories",
            value: String(categoriesUsed),
            detail: "With expenses",
            tone: "text-foreground",
          },
        ].map((stat) => (
          <Panel key={stat.label} className="p-4">
            <p className="text-xs font-medium tracking-wide text-muted-foreground">{stat.label}</p>
            <p
              className={cn("mt-2 truncate font-mono text-2xl font-semibold tabular-nums", stat.tone)}
              data-testid={stat.label === "Total spent" ? "expenses-total" : undefined}
              aria-label={
                ledger.privacyHidden &&
                stat.label !== "Transactions" &&
                stat.label !== "Categories"
                  ? "Amount hidden"
                  : undefined
              }
            >
              {stat.value}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{stat.detail}</p>
          </Panel>
        ))}
      </div>

      <QuickPresets onSelect={(preset) => setTarget({ kind: "expense", preset })} />

      <div className="space-y-2.5">
        <div className="grid gap-2 sm:grid-cols-[minmax(9rem,0.8fr)_minmax(12rem,1.4fr)_minmax(9rem,0.8fr)_auto_auto]">
          <Select
            value={category}
            onValueChange={(value) =>
              navigate({
                to: ".",
                search: (prev) => ({ ...prev, cat: value === ALL ? undefined : value }),
              })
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

          <Select
            value={sortOrder}
            onValueChange={(value) => setSortOrder(value as typeof sortOrder)}
          >
            <SelectTrigger aria-label="Sort expenses">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Newest first</SelectItem>
              <SelectItem value="oldest">Oldest first</SelectItem>
              <SelectItem value="highest">Highest amount</SelectItem>
            </SelectContent>
          </Select>

          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              ref={searchInputRef}
              id="expense-search"
              type="search"
              maxLength={MAX_NOTE}
              aria-label="Search notes or categories"
              placeholder="Search notes or categories"
              className={cn("pl-9", !q && "sm:pr-10")}
              value={q ?? ""}
              onChange={(e) => setQ(e.target.value.slice(0, MAX_NOTE))}
            />
            {!q ? (
              <Kbd className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2">
                /
              </Kbd>
            ) : null}
          </div>

          <Button
            type="button"
            variant={filtersOpen || extraCount > 0 ? "secondary" : "outline"}
            aria-expanded={filtersOpen}
            aria-controls="expense-extra-filters"
            onClick={() => setFiltersOpen((open) => !open)}
            className="justify-center gap-1.5"
          >
            <SlidersHorizontal className="size-4" aria-hidden />
            Filters
            {extraCount > 0 ? (
              <span className="inline-flex size-5 items-center justify-center rounded-full bg-primary/20 font-mono text-[11px] font-medium text-primary tabular-nums">
                {extraCount}
              </span>
            ) : null}
          </Button>
          <Button onClick={openNewExpense}>
            <Plus /> Add expense
          </Button>
        </div>

        {filtersOpen ? (
          <Panel className="space-y-3 p-3.5 sm:p-4">
            <div
              id="expense-extra-filters"
              aria-label="Additional filters"
              className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
            >
              <div className="space-y-1.5">
                <Label htmlFor="filter-from" className="text-xs text-muted-foreground">
                  From date
                </Label>
                <Input
                  id="filter-from"
                  type="date"
                  value={from ?? ""}
                  onChange={(e) =>
                    navigate({
                      to: ".",
                      replace: true,
                      search: (prev) => ({ ...prev, from: e.target.value || undefined }),
                    })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="filter-to" className="text-xs text-muted-foreground">
                  To date
                </Label>
                <Input
                  id="filter-to"
                  type="date"
                  value={to ?? ""}
                  onChange={(e) =>
                    navigate({
                      to: ".",
                      replace: true,
                      search: (prev) => ({ ...prev, to: e.target.value || undefined }),
                    })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="filter-min" className="text-xs text-muted-foreground">
                  Min amount
                </Label>
                <Input
                  id="filter-min"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  placeholder="0"
                  className="font-mono"
                  value={minDraft}
                  onChange={(e) => updateAmountFilter("min", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="filter-max" className="text-xs text-muted-foreground">
                  Max amount
                </Label>
                <Input
                  id="filter-max"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  placeholder="Any"
                  className="font-mono"
                  value={maxDraft}
                  onChange={(e) => updateAmountFilter("max", e.target.value)}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                {usesDateRange
                  ? "Custom date range searches across all months."
                  : "Set From or To to search across all months."}
              </span>
              {filtered ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={clearFilters}
                >
                  <X className="size-3.5" /> Clear filters
                </Button>
              ) : null}
            </div>
          </Panel>
        ) : filtered ? (
          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs text-muted-foreground">
            <span>
              {usesDateRange ? "Custom date range searches across all months." : "Filters active."}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={clearFilters}
            >
              <X className="size-3.5" /> Clear filters
            </Button>
          </div>
        ) : null}

        {filterError ? (
          <p
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {filterError}
          </p>
        ) : null}
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(17rem,1fr)]">
        <div className="min-w-0">
          {sortedShown.length === 0 ? (
            <Panel>
              <p className="text-sm text-muted-foreground">
                {filterError
                  ? "Adjust your filters to see matching expenses."
                  : filtered
                    ? "No expenses match these filters."
                    : `No expenses recorded for ${monthLabel(month)} yet.`}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button onClick={openNewExpense}>
                  <Plus /> Add expense
                </Button>
                {filtered ? (
                  <Button type="button" variant="outline" onClick={clearFilters}>
                    <X /> Clear filters
                  </Button>
                ) : null}
              </div>
            </Panel>
          ) : (
            <Panel
              title="Expense log"
              action={
                <span className="text-xs text-muted-foreground">{shown.length} entries</span>
              }
              className="p-0"
            >
              <div className="overflow-x-auto">
                <table className="w-full min-w-[36rem] text-left text-sm">
                  <thead className="border-b border-border text-xs text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-5 py-3 font-medium">
                        Date
                      </th>
                      <th scope="col" className="px-3 py-3 font-medium">
                        Category
                      </th>
                      <th scope="col" className="px-3 py-3 font-medium">
                        Tag
                      </th>
                      <th scope="col" className="px-5 py-3 text-right font-medium">
                        Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {sortedShown.map((expense) => {
                      const category = known.get(expense.categoryId);
                      return (
                        <tr key={expense.id} className="transition-colors hover:bg-accent/40">
                          <td className="whitespace-nowrap px-5 py-3 text-xs text-muted-foreground">
                            {dayLabel(expense.date)}
                          </td>
                          <td className="max-w-52 px-3 py-2">
                            <button
                              type="button"
                              onClick={() => setTarget({ kind: "expense", entry: expense })}
                              aria-label={
                                ledger.privacyHidden
                                  ? "Amount hidden"
                                  : `Edit ${category?.name ?? "Uncategorised"} expense of ${money(expense.amount)}`
                              }
                              className="flex w-full min-w-0 items-center gap-2 rounded-sm text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
                            >
                              <span
                                className="size-2.5 shrink-0 rounded-full"
                                style={{
                                  backgroundColor: category?.color ?? "var(--muted-foreground)",
                                }}
                                aria-hidden
                              />
                              <span className="min-w-0">
                                <span className="block truncate font-medium">
                                  {category?.name ?? "Uncategorised"}
                                </span>
                                {expense.note ? (
                                  <span className="block truncate text-xs text-muted-foreground">
                                    {expense.note}
                                  </span>
                                ) : null}
                              </span>
                            </button>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3">
                            {isExpenseTag(expense.tag) ? (
                              <TagBadge tag={expense.tag} />
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </td>
                          <td
                            className="whitespace-nowrap px-5 py-3 text-right font-mono font-medium tabular-nums"
                            aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
                          >
                            {money(expense.amount)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </div>

        <div className="space-y-4">
          <Panel title="Spending by category">
            {categorySlices.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Category totals will appear when you add expenses.
              </p>
            ) : (
              <div className="grid items-center gap-3 sm:grid-cols-[9rem_minmax(0,1fr)] xl:grid-cols-1 2xl:grid-cols-[9rem_minmax(0,1fr)]">
                <div
                  className="mx-auto h-36 w-36"
                  role="img"
                  aria-label={`Expenses by category for ${monthLabel(month)}`}
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categorySlices}
                        dataKey="amount"
                        nameKey="name"
                        innerRadius={43}
                        outerRadius={66}
                        paddingAngle={2}
                        stroke="none"
                        isAnimationActive={false}
                      >
                        {categorySlices.map((slice) => (
                          <Cell key={slice.id} fill={slice.color} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <ul className="space-y-2">
                  {categorySlices.slice(0, 5).map((slice) => (
                    <li
                      key={slice.id}
                      className="flex min-w-0 items-center justify-between gap-2 text-xs"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="size-2 shrink-0 rounded-full"
                          style={{ backgroundColor: slice.color }}
                          aria-hidden
                        />
                        <span className="truncate">{slice.name}</span>
                      </span>
                      <span className="shrink-0 font-mono tabular-nums">{money(slice.amount)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Panel>

          <Panel title="Spending tags">
            <ul className="space-y-3">
              {(["need", "want", "savings", "untagged"] as const).map((tag) => (
                <li key={tag}>
                  <div className="mb-1 flex justify-between gap-2 text-xs">
                    <span className="capitalize text-muted-foreground">
                      {tag === "untagged" ? "Untagged" : tag}
                    </span>
                    <span className="font-mono tabular-nums">{money(tagTotals[tag])}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{
                        width: `${totalShown > 0 ? (tagTotals[tag] / totalShown) * 100 : 0}%`,
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title="Payment methods">
            <div className="flex items-start gap-3">
              <CreditCard className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <p className="text-sm leading-relaxed text-muted-foreground">
                Payment methods aren&apos;t collected, so your expense details stay focused on the
                information you track.
              </p>
            </div>
          </Panel>
        </div>
      </div>

      {target ? (
        <EntryDialog target={target} defaultDate={defaultDate} onClose={() => setTarget(null)} />
      ) : null}
    </div>
  );
}
