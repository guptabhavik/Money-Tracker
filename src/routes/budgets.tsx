import { createFileRoute } from "@tanstack/react-router";
import { AlertTriangle, Search } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  BudgetStatusBadge,
  MonthSwitcher,
  PageHeader,
  Panel,
  UsageBar,
  WhenReady,
  monthLabel,
  resolveMonth,
  useMoney,
} from "@/components/finance/parts";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MAX_AMOUNT } from "@/lib/finance/backup";
import {
  budgetLevel,
  budgetStatus,
  isoOfDate,
  parseNonNegativeAmount,
  parsePositiveAmount,
  safeToSpend,
  spendingByCategory,
  sumAmounts,
} from "@/lib/finance/calc";
import { monthSearch, pageHead } from "@/lib/finance/search";
import { useLedger } from "@/lib/finance/store";

export const Route = createFileRoute("/budgets")({
  validateSearch: monthSearch,
  head: () =>
    pageHead("Budgets — Ledger", "Set a monthly limit for each category and see how much is left."),
  component: BudgetsPage,
});

function BudgetsPage() {
  const { m } = Route.useSearch();
  const navigate = Route.useNavigate();
  const month = resolveMonth(m);
  return (
    <>
      <PageHeader title="Budgets" titleClassName="text-budget">
        <MonthSwitcher
          month={month}
          onChange={(next) => navigate({ to: ".", search: (prev) => ({ ...prev, m: next }) })}
        />
      </PageHeader>
      <WhenReady>
        <BudgetsBody month={month} />
      </WhenReady>
    </>
  );
}

function BudgetsBody({ month }: { month: string }) {
  const ledger = useLedger();
  const money = useMoney();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const spentBy = spendingByCategory(ledger.expenses, month);
  const limits = new Map(ledger.budgets.map((b) => [b.categoryId, b.limit]));

  const budgeted = ledger.categories.filter((c) => limits.has(c.id));
  const totalLimit = sumAmounts(budgeted.map((c) => ({ amount: limits.get(c.id) ?? 0 })));
  const totalSpent = sumAmounts(budgeted.map((c) => ({ amount: spentBy.get(c.id) ?? 0 })));
  const total = budgetStatus(totalLimit, totalSpent);
  const totalLevel = budgetLevel(totalLimit, totalSpent);
  const daily = safeToSpend(totalLimit, totalSpent, month, isoOfDate(new Date()));
  const atRisk = budgeted.filter((category) => {
    const status = budgetStatus(limits.get(category.id) ?? 0, spentBy.get(category.id) ?? 0);
    const level = budgetLevel(limits.get(category.id) ?? 0, spentBy.get(category.id) ?? 0);
    return status.over || level === "warning" || level === "limit";
  });
  const visibleCategories = ledger.categories.filter((category) => {
    const limit = limits.get(category.id);
    const spent = spentBy.get(category.id) ?? 0;
    const level = limit === undefined ? null : budgetLevel(limit, spent);
    if (!category.name.toLowerCase().includes(query.trim().toLowerCase())) return false;
    if (statusFilter === "no-limit") return limit === undefined;
    if (statusFilter === "at-risk")
      return limit !== undefined && (level === "warning" || level === "limit");
    if (statusFilter === "on-track") return limit !== undefined && level === "ok";
    return true;
  });

  async function commit(categoryId: string, name: string, raw: string, input: HTMLInputElement) {
    const current = limits.get(categoryId);
    const text = raw.trim();
    if (text === "" || parseNonNegativeAmount(text, MAX_AMOUNT) === 0) {
      if (current !== undefined && (await ledger.setBudget(categoryId, null)))
        toast(`Limit removed for ${name}`);
      return;
    }
    const value = parsePositiveAmount(text, MAX_AMOUNT);
    if (value === null) {
      toast.error("Enter a limit above 0, or leave it empty for no limit.");
      input.value = current === undefined ? "" : String(current);
      return;
    }
    if (value !== current && (await ledger.setBudget(categoryId, value)))
      toast.success(`Limit saved for ${name}`);
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Monthly budget",
            value: money(totalLimit),
            detail: `${budgeted.length} categories`,
            tone: "text-budget",
          },
          {
            label: "Total spent",
            value: money(totalSpent),
            detail: monthLabel(month),
            tone: "text-expenses",
          },
          {
            label: "Remaining",
            value: money(total.remaining),
            detail: total.over ? "Over budget" : "Across tracked limits",
            tone: total.over
              ? "text-destructive"
              : totalLevel === "warning"
                ? "text-warning"
                : "text-income",
          },
          {
            label: "Categories",
            value: `${budgeted.length} / ${ledger.categories.length}`,
            detail: "With a monthly limit",
            tone: "text-foreground",
          },
        ].map((stat) => (
          <Panel key={stat.label} className="p-4">
            <p className="text-xs font-medium tracking-wide text-muted-foreground">{stat.label}</p>
            <p
              className={`mt-2 truncate font-mono text-2xl font-semibold tabular-nums ${stat.tone}`}
              aria-label={
                ledger.privacyHidden && stat.label !== "Categories" ? "Amount hidden" : undefined
              }
            >
              {stat.value}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{stat.detail}</p>
          </Panel>
        ))}
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(17rem,1fr)]">
        <Panel
          title={`Monthly budgets · ${monthLabel(month)}`}
          action={
            <BudgetStatusBadge
              level={totalLevel}
              over={total.over}
              remaining={total.remaining}
              money={money}
            />
          }
        >
          <div className="mb-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_11rem]">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                aria-label="Search budget categories"
                placeholder="Search categories"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="pl-9"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger aria-label="Filter budget categories by status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All categories</SelectItem>
                <SelectItem value="at-risk">Near or over limit</SelectItem>
                <SelectItem value="on-track">On track</SelectItem>
                <SelectItem value="no-limit">No limit set</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {visibleCategories.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {ledger.categories.length === 0
                ? "Add a category on the More screen to set a limit for it."
                : "No categories match these filters."}
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {visibleCategories.map((category) => {
                const limit = limits.get(category.id);
                const spent = spentBy.get(category.id) ?? 0;
                const status = limit === undefined ? null : budgetStatus(limit, spent);
                const level = limit === undefined ? "ok" : budgetLevel(limit, spent);
                return (
                  <li
                    key={category.id}
                    className="py-4 first:pt-0 last:pb-0"
                    data-testid={`budget-${category.name}`}
                  >
                    <div className="grid grid-cols-[minmax(0,1fr)_8rem] items-center gap-3">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2 text-sm">
                          <span
                            className="size-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: category.color }}
                            aria-hidden
                          />
                          <span className="truncate font-medium">{category.name}</span>
                          {status ? (
                            <BudgetStatusBadge
                              level={level}
                              over={status.over}
                              remaining={status.remaining}
                              money={money}
                            />
                          ) : (
                            <span className="text-xs text-muted-foreground">No limit</span>
                          )}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Spent{" "}
                          <span className={status?.over ? "font-medium text-destructive" : undefined}>
                            {money(spent)}
                          </span>
                          {status
                            ? ` · ${status.percentUsed}% used`
                            : " · set a limit to track progress"}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                          Monthly limit
                        </p>
                        <Input
                          key={`${category.id}-${limit ?? "none"}`}
                          type={ledger.privacyHidden ? "password" : "number"}
                          inputMode="decimal"
                          min="0"
                          step="0.01"
                          placeholder="No limit"
                          aria-label={
                            ledger.privacyHidden
                              ? "Amount hidden"
                              : `Monthly limit for ${category.name}`
                          }
                          defaultValue={limit ?? ""}
                          className="mt-1 text-right font-mono"
                          onBlur={(event) =>
                            void commit(
                              category.id,
                              category.name,
                              event.currentTarget.value,
                              event.currentTarget,
                            )
                          }
                          onKeyDown={(event) => {
                            if (event.key === "Enter") event.currentTarget.blur();
                          }}
                        />
                      </div>
                    </div>
                    {status ? (
                      <div className="mt-3">
                        <UsageBar
                          percent={status.percentUsed}
                          over={status.over}
                          level={level}
                        />
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <aside className="space-y-4">
          <Panel title="Daily safe to spend">
            {daily.status === "no-budget" ? (
              <p className="text-sm leading-relaxed text-muted-foreground">
                Set monthly category limits to get a daily spending target.
              </p>
            ) : daily.status === "past" ? (
              <div>
                <p className="font-mono text-2xl font-semibold text-muted-foreground">Month ended</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  {daily.remaining < 0
                    ? `${money(-daily.remaining)} over budget`
                    : `${money(daily.remaining)} left unspent`}
                </p>
              </div>
            ) : (
              <div>
                <p
                  className={`font-mono text-3xl font-semibold tabular-nums ${daily.status === "exhausted" ? "text-destructive" : "text-income"}`}
                  aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
                >
                  {money(daily.dailyAllowance)}
                  <span className="ml-2 font-sans text-sm font-normal text-muted-foreground">/ day</span>
                </p>
                <p className="mt-2 text-sm text-muted-foreground">
                  {daily.status === "exhausted"
                    ? "Monthly budget reached"
                    : `${money(daily.remaining)} remaining · ${daily.daysLeft} days`}
                </p>
              </div>
            )}
          </Panel>

          <Panel title="Budget insights">
            {atRisk.length === 0 ? (
              <p className="text-sm leading-relaxed text-muted-foreground">
                {budgeted.length === 0
                  ? "Add a monthly limit to start tracking category progress."
                  : "All tracked categories are on track."}
              </p>
            ) : (
              <ul className="space-y-3">
                {atRisk.slice(0, 4).map((category) => {
                  const limit = limits.get(category.id) ?? 0;
                  const spent = spentBy.get(category.id) ?? 0;
                  const status = budgetStatus(limit, spent);
                  const over = status.over;
                  return (
                    <li key={category.id} className="flex items-start gap-2.5 text-sm">
                      <AlertTriangle
                        className={`mt-0.5 size-4 shrink-0 ${over ? "text-destructive" : "text-warning"}`}
                        aria-hidden
                      />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{category.name}</span>
                        <span className="text-xs text-muted-foreground">
                          {over
                            ? `${money(-status.remaining)} over limit`
                            : `${status.percentUsed}% of limit used`}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </aside>
      </div>
    </div>
  );
}
