import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useCallback, useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";
import { EntryDialog, type EntryTarget } from "@/components/finance/entry-dialog";
import {
  BudgetStatusBadge,
  Kbd,
  MonthSwitcher,
  PageHeader,
  Panel,
  UsageBar,
  WhenReady,
  dayLabel,
  monthLabel,
  resolveMonth,
  useMoney,
} from "@/components/finance/parts";
import { QuickPresets } from "@/components/finance/quick-presets";
import { useNewEntryShortcut } from "@/components/finance/shortcuts";
import { Button } from "@/components/ui/button";
import {
  budgetLevel,
  budgetStatus,
  compareMonths,
  inMonth,
  isoOfDate,
  monthSummary,
  safeToSpend,
  spendingByCategory,
  spendingByTag,
  sumAmounts,
  type MetricComparison,
  type TagBucket,
} from "@/lib/finance/calc";
import { monthSearch, pageHead } from "@/lib/finance/search";
import { useLedger } from "@/lib/finance/store";
import { cn } from "@/lib/utils";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  validateSearch: monthSearch,
  head: () =>
    pageHead(
      "Ledger — expenses, salary and savings tracker",
      "See this month's salary, spending and savings at a glance. Private, with everything kept on your device.",
    ),
  component: Overview,
});

function Overview() {
  const { m } = Route.useSearch();
  const navigate = Route.useNavigate();
  const month = resolveMonth(m);
  return (
    <>
      <PageHeader title="Overview">
        <MonthSwitcher
          month={month}
          onChange={(next) => navigate({ to: ".", search: (prev) => ({ ...prev, m: next }) })}
        />
      </PageHeader>
      <WhenReady>
        <OverviewBody month={month} />
      </WhenReady>
    </>
  );
}

const TAG_META: Record<TagBucket, { label: string; color: string }> = {
  need: { label: "Need", color: "var(--chart-3)" },
  want: { label: "Want", color: "var(--chart-2)" },
  savings: { label: "Savings", color: "var(--primary)" },
  untagged: { label: "Untagged", color: "var(--muted-foreground)" },
};

function formatSignedDelta(delta: number, money: (amount: number) => string): string {
  if (money(0) === "••••") return "••••";
  if (delta > 0) return `+${money(delta)}`;
  if (delta < 0) return `-${money(-delta)}`;
  return money(0);
}

function formatComparisonBadge(metric: MetricComparison): string {
  if (metric.status === "new") return "New";
  if (metric.status === "na" || metric.percentChange === null) return "—";
  if (metric.percentChange > 0) return `+${metric.percentChange}%`;
  return `${metric.percentChange}%`;
}

function OverviewBody({ month }: { month: string }) {
  const ledger = useLedger();
  const money = useMoney();
  const [target, setTarget] = useState<EntryTarget | null>(null);
  const openNewExpense = useCallback(() => setTarget({ kind: "expense" }), []);
  useNewEntryShortcut(openNewExpense);

  const summary = monthSummary(ledger.expenses, ledger.income, month);
  const comparison = compareMonths(ledger.expenses, ledger.income, month);
  const tagRows = spendingByTag(ledger.expenses, month);
  const visibleTagRows = tagRows.filter((row) => row.tag !== "untagged" || row.amount > 0);
  const byCategory = spendingByCategory(ledger.expenses, month);
  const known = new Map(ledger.categories.map((c) => [c.id, c]));

  const slices = [...byCategory.entries()]
    .map(([id, value]) => ({
      id,
      value,
      name: known.get(id)?.name ?? "Uncategorised",
      color: known.get(id)?.color ?? "var(--muted-foreground)",
    }))
    .sort((a, b) => b.value - a.value);

  const budgets = ledger.budgets
    .map((b) => {
      const category = known.get(b.categoryId);
      if (!category) return null;
      const spent = byCategory.get(b.categoryId) ?? 0;
      return {
        category,
        limit: b.limit,
        spent,
        level: budgetLevel(b.limit, spent),
        ...budgetStatus(b.limit, spent),
      };
    })
    .filter((b) => b !== null)
    .sort((a, b) => b.percentUsed - a.percentUsed);

  const totalBudgetLimit = sumAmounts(budgets.map((b) => ({ amount: b.limit })));
  const totalBudgetSpent = sumAmounts(budgets.map((b) => ({ amount: b.spent })));

  const today = isoOfDate(new Date());
  const defaultDate = inMonth(today, month) ? today : `${month}-01`;
  const daily = safeToSpend(totalBudgetLimit, totalBudgetSpent, month, today);
  const isCurrentMonth = month === today.slice(0, 7);
  const daysInMonth = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  const spendingByDay = new Map<string, number>();
  for (const expense of ledger.expenses) {
    if (inMonth(expense.date, month)) {
      spendingByDay.set(
        expense.date,
        (spendingByDay.get(expense.date) ?? 0) + expense.amount,
      );
    }
  }
  const dailySpending = Array.from({ length: daysInMonth }, (_, index) => {
    const day = String(index + 1).padStart(2, "0");
    const date = `${month}-${day}`;
    return { day, amount: spendingByDay.get(date) ?? 0 };
  });
  const peakDailySpend = Math.max(1, ...dailySpending.map((day) => day.amount));
  const recentTransactions = [
    ...ledger.expenses.map((expense) => ({
      id: expense.id,
      date: expense.date,
      amount: expense.amount,
      description: known.get(expense.categoryId)?.name ?? "Uncategorised",
      note: expense.note,
      type: "expense" as const,
    })),
    ...ledger.income.map((income) => ({
      id: income.id,
      date: income.date,
      amount: income.amount,
      description: "Income",
      note: income.note,
      type: "income" as const,
    })),
  ]
    .filter((item) => inMonth(item.date, month))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5);

  const stats = [
    { label: "Income", value: summary.income, tone: "" },
    { label: "Spending", value: summary.spending, tone: "" },
    {
      label: "Savings",
      value: summary.savings,
      tone: summary.savings < 0 ? "text-destructive" : "text-primary",
    },
  ];

  const comparisonRows = [
    { label: "Income", data: comparison.income, higherIsGood: true },
    { label: "Spending", data: comparison.spending, higherIsGood: false },
    { label: "Savings", data: comparison.savings, higherIsGood: true },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {stats.map((s) => (
          <Panel key={s.label} className="p-4 sm:p-5">
            <p className="text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">
              {s.label}
            </p>
            <p
              className={cn("mt-2 truncate font-mono text-2xl font-medium tabular-nums", s.tone)}
              data-testid={`stat-${s.label.toLowerCase()}`}
              aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
            >
              {money(s.value)}
            </p>
            <p className="mt-2 text-xs text-muted-foreground">
              {s.label === "Income"
                ? `Earned in ${monthLabel(month)}`
                : s.label === "Spending"
                  ? `Spent in ${monthLabel(month)}`
                  : "Income minus spending"}
            </p>
          </Panel>
        ))}
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Button onClick={openNewExpense}>
            <Plus /> Add expense
            <Kbd className="ml-1 border-primary-foreground/25 bg-primary-foreground/15 text-primary-foreground">
              n
            </Kbd>
          </Button>
          <Button variant="outline" onClick={() => setTarget({ kind: "income" })}>
            <Plus /> Add salary
          </Button>
        </div>
        <QuickPresets onSelect={(preset) => setTarget({ kind: "expense", preset })} />
      </div>

      {summary.income === 0 && summary.spending === 0 ? (
        <Panel title={`No entries for ${monthLabel(month)} yet`}>
          <p className="text-sm text-muted-foreground">
            Add an expense or salary to start tracking this month.
          </p>
          {ledger.expenses.length === 0 && ledger.income.length === 0 ? (
            <Button asChild variant="secondary" className="mt-3 border border-border">
              <Link to="/more" hash="backup">
                Import backup
              </Link>
            </Button>
          ) : null}
        </Panel>
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Panel
            title="Spending trend"
            action={
              <span className="text-xs text-muted-foreground">Daily · {monthLabel(month)}</span>
            }
          >
            <div
              role="img"
              aria-label={`Daily spending trend for ${monthLabel(month)}`}
              className="grid h-36 items-end gap-1"
              style={{ gridTemplateColumns: `repeat(${daysInMonth}, minmax(0, 1fr))` }}
            >
              {dailySpending.map(({ day, amount }) => (
                <div
                  key={day}
                  className="group relative flex h-full items-end justify-center"
                  title={`${monthLabel(month).split(" ")[0]} ${Number(day)}: ${money(amount)}`}
                >
                  <span
                    className={cn(
                      "w-full max-w-3 rounded-t-sm transition-colors group-hover:bg-primary",
                      amount > 0 ? "bg-primary/75" : "bg-muted",
                    )}
                    style={{ height: `${Math.max(4, (amount / peakDailySpend) * 100)}%` }}
                  />
                </div>
              ))}
            </div>
            <div
              className="mt-2 flex justify-between text-[10px] text-muted-foreground"
              aria-hidden
            >
              <span>1</span>
              <span>5</span>
              <span>10</span>
              <span>15</span>
              <span>20</span>
              <span>25</span>
              <span>{daysInMonth}</span>
            </div>
          </Panel>

          <Panel title="Recent transactions">
            {recentTransactions.length === 0 ? (
              <p className="text-sm text-muted-foreground">Your recent entries will appear here.</p>
            ) : (
              <ul className="divide-y divide-border">
                {recentTransactions.map((item) => (
                  <li
                    key={`${item.type}-${item.id}`}
                    className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{item.description}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {dayLabel(item.date)}
                        {item.note ? ` · ${item.note}` : ""}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "font-mono text-sm tabular-nums",
                        item.type === "income" ? "text-income" : "text-expenses",
                      )}
                    >
                      {item.type === "income" ? "+" : "−"}
                      {money(item.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel
            title={isCurrentMonth ? "Safe to spend today" : "Daily safe to spend"}
            action={
              <Link
                to="/budgets"
                search={{ m: month }}
                className="text-xs text-primary underline-offset-4 hover:underline"
              >
                {daily.status === "no-budget" ? "Set budgets" : "Budgets"}
              </Link>
            }
          >
            {daily.status === "no-budget" ? (
              <p className="text-sm text-muted-foreground">
                No monthly category limits set yet. Add limits on Budgets to see your daily
                safe-to-spend amount.
              </p>
            ) : daily.status === "past" ? (
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-display text-xl font-medium text-muted-foreground">
                  Month ended
                </p>
                <p
                  className={cn(
                    "font-mono text-sm tabular-nums",
                    daily.remaining < 0 ? "text-destructive" : "text-muted-foreground",
                  )}
                  aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
                >
                  {daily.remaining < 0
                    ? `Over budget by ${money(-daily.remaining)}`
                    : `${money(daily.remaining)} left unspent`}
                </p>
              </div>
            ) : daily.status === "exhausted" ? (
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p
                  className="font-mono text-2xl font-medium text-destructive tabular-nums"
                  data-testid="safe-to-spend"
                  aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
                >
                  {money(0)}{" "}
                  <span className="font-sans text-sm font-normal text-muted-foreground">/ day</span>
                </p>
                <p className="text-xs text-destructive">
                  {daily.remaining < 0
                    ? `Over budget by ${money(-daily.remaining)}`
                    : "Budget reached"}{" "}
                  · {daily.daysLeft} {daily.daysLeft === 1 ? "day" : "days"} left
                </p>
              </div>
            ) : (
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p
                  className="font-mono text-2xl font-medium text-primary tabular-nums"
                  data-testid="safe-to-spend"
                  aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
                >
                  {money(daily.dailyAllowance)}{" "}
                  <span className="font-sans text-sm font-normal text-muted-foreground">/ day</span>
                </p>
                <p
                  className="text-xs text-muted-foreground"
                  aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
                >
                  {money(daily.remaining)} left across {daily.daysLeft}{" "}
                  {daily.daysLeft === 1 ? "day" : "days"}
                </p>
              </div>
            )}
          </Panel>

          <Panel
            title="This month vs. last month"
            action={
              <span className="text-xs text-muted-foreground">
                {monthLabel(month)} vs. {monthLabel(comparison.previousMonth)}
              </span>
            }
          >
            <ul className="divide-y divide-dashed divide-border">
              {comparisonRows.map(({ label, data, higherIsGood }) => {
                const favorable = higherIsGood ? data.delta > 0 : data.delta < 0;
                const unfavorable = higherIsGood ? data.delta < 0 : data.delta > 0;
                const toneClass = favorable
                  ? "text-primary"
                  : unfavorable
                    ? "text-destructive"
                    : "text-muted-foreground";
                const badgeClass = favorable
                  ? "border-primary/30 bg-primary/10 text-primary"
                  : unfavorable
                    ? "border-destructive/30 bg-destructive/10 text-destructive"
                    : "border-border bg-muted/60 text-muted-foreground";

                return (
                  <li
                    key={label}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium">{label}</p>
                      <p
                        className="truncate font-mono text-xs text-muted-foreground tabular-nums"
                        aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
                      >
                        {money(data.current)} <span className="font-sans">vs.</span>{" "}
                        {money(data.previous)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={cn("font-mono text-xs tabular-nums", toneClass)}
                        aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
                      >
                        {formatSignedDelta(data.delta, money)}
                      </span>
                      <span
                        className={cn(
                          "rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums",
                          badgeClass,
                        )}
                      >
                        {formatComparisonBadge(data)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Panel title="Need / Want / Savings">
            {summary.spending === 0 ? (
              <p className="text-sm text-muted-foreground">
                No spending recorded for {monthLabel(month)} yet.
              </p>
            ) : (
              <div className="space-y-4">
                <div
                  className="flex h-2 w-full overflow-hidden rounded-full bg-muted"
                  role="presentation"
                >
                  {visibleTagRows
                    .filter((row) => row.amount > 0)
                    .map((row) => (
                      <div
                        key={row.tag}
                        className="h-full transition-[width] duration-300"
                        style={{
                          width: `${Math.max(0, (row.amount / summary.spending) * 100)}%`,
                          backgroundColor: TAG_META[row.tag].color,
                        }}
                      />
                    ))}
                </div>
                <ul className="divide-y divide-dashed divide-border">
                  {visibleTagRows.map((row) => (
                    <li
                      key={row.tag}
                      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2 text-sm"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: TAG_META[row.tag].color }}
                          aria-hidden
                        />
                        <span className="truncate">{TAG_META[row.tag].label}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {row.percent}%
                        </span>
                      </span>
                      <span
                        className="font-mono tabular-nums"
                        aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
                      >
                        {money(row.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Panel>

          <Panel title="Where the money went">
            {slices.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No spending recorded for {monthLabel(month)} yet.
              </p>
            ) : (
              <div className="grid items-center gap-5 sm:grid-cols-[13rem_minmax(0,1fr)]">
                <div
                  className="relative mx-auto h-52 w-52"
                  role="img"
                  aria-label={`Spending by category for ${monthLabel(month)}`}
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={slices}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={66}
                        outerRadius={98}
                        paddingAngle={slices.length > 1 ? 2 : 0}
                        stroke="none"
                        isAnimationActive={false}
                      >
                        {slices.map((s) => (
                          <Cell key={s.id} fill={s.color} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-12 text-center">
                    <span className="text-[11px] tracking-widest text-muted-foreground uppercase">
                      Spent
                    </span>
                    <span
                      className="max-w-full truncate font-mono text-sm font-medium tabular-nums"
                      aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
                    >
                      {money(summary.spending)}
                    </span>
                  </div>
                </div>
                <ul className="divide-y divide-dashed divide-border">
                  {slices.map((s) => (
                    <li
                      key={s.id}
                      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2 text-sm"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: s.color }}
                          aria-hidden
                        />
                        <span className="truncate">{s.name}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {Math.round((s.value / summary.spending) * 100)}%
                        </span>
                      </span>
                      <span
                        className="font-mono tabular-nums"
                        aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
                      >
                        {money(s.value)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel
            title="Budgets"
            action={
              <Link
                to="/budgets"
                search={{ m: month }}
                className="text-xs text-primary underline-offset-4 hover:underline"
              >
                Manage
              </Link>
            }
          >
            {budgets.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No monthly limits set yet. Set one per category on the Budgets screen to see how
                much is left.
              </p>
            ) : (
              <ul className="space-y-4">
                {budgets.map((b) => (
                  <li key={b.category.id}>
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="truncate">{b.category.name}</span>
                        <BudgetStatusBadge
                          level={b.level}
                          over={b.over}
                          remaining={b.remaining}
                          money={money}
                        />
                      </span>
                      <span
                        className="font-mono text-xs text-muted-foreground tabular-nums"
                        aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
                      >
                        {money(b.spent)} / {money(b.limit)}
                      </span>
                    </div>
                    <UsageBar percent={b.percentUsed} over={b.over} level={b.level} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      {target ? (
        <EntryDialog target={target} defaultDate={defaultDate} onClose={() => setTarget(null)} />
      ) : null}
    </div>
  );
}
