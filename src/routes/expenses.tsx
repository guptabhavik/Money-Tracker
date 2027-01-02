import { createFileRoute, useLocation } from "@tanstack/react-router";
import { Plus, Search, SlidersHorizontal, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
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
import { isExpenseTag, type Expense } from "@/lib/finance/types";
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

  const days = new Map<string, Expense[]>();
  for (const e of shown) days.set(e.date, [...(days.get(e.date) ?? []), e]);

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
    <div className="space-y-4">
      <Panel className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">
            {usesDateRange
              ? "Matching expenses · custom range"
              : filtered
                ? "Matching expenses"
                : `Spent in ${monthLabel(month)}`}
          </p>
          <p
            className="mt-1 truncate font-mono text-2xl font-medium text-expenses tabular-nums"
            data-testid="expenses-total"
            aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
          >
            {money(sumAmounts(shown))}
          </p>
        </div>
        {shown.length > 0 ? (
          <Button onClick={openNewExpense}>
            <Plus /> Add expense
            <Kbd className="ml-1 border-primary-foreground/25 bg-primary-foreground/15 text-primary-foreground">
              n
            </Kbd>
          </Button>
        ) : null}
      </Panel>

      <QuickPresets onSelect={(preset) => setTarget({ kind: "expense", preset })} />

      <div className="space-y-2.5">
        <div className="grid gap-2 sm:grid-cols-[11rem_minmax(0,1fr)_auto]">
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

      {days.size === 0 ? (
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
        [...days.entries()].map(([date, items]) => (
          <Panel
            key={date}
            title={dayLabel(date)}
            action={
              <span
                className="font-mono text-xs text-muted-foreground tabular-nums"
                aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
              >
                {money(sumAmounts(items))}
              </span>
            }
          >
            <ul className="divide-y divide-dashed divide-border">
              {items.map((e) => {
                const c = known.get(e.categoryId);
                return (
                  <li key={e.id}>
                    <button
                      type="button"
                      onClick={() => setTarget({ kind: "expense", entry: e })}
                      aria-label={
                        ledger.privacyHidden
                          ? "Amount hidden"
                          : `Edit ${c?.name ?? "Uncategorised"} expense of ${money(e.amount)}`
                      }
                      className="-mx-2 grid w-[calc(100%+1rem)] cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md px-2 py-2.5 text-left text-sm transition-colors hover:bg-accent/50 focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-hidden"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: c?.color ?? "var(--muted-foreground)" }}
                          aria-hidden
                        />
                        <span className="min-w-0">
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="truncate">{c?.name ?? "Uncategorised"}</span>
                            {isExpenseTag(e.tag) ? <TagBadge tag={e.tag} /> : null}
                          </span>
                          {e.note ? (
                            <span className="block truncate text-xs text-muted-foreground">
                              {e.note}
                            </span>
                          ) : null}
                        </span>
                      </span>
                      <span
                        className="font-mono tabular-nums"
                        aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
                      >
                        {money(e.amount)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Panel>
        ))
      )}

      {target ? (
        <EntryDialog target={target} defaultDate={defaultDate} onClose={() => setTarget(null)} />
      ) : null}
    </div>
  );
}
