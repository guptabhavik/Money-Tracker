import { createFileRoute, Link } from "@tanstack/react-router";
import { AlertTriangle, Plus } from "lucide-react";
import { useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";
import { EntryDialog, type EntryTarget } from "@/components/finance/entry-dialog";
import {
  MonthSwitcher,
  PageHeader,
  Panel,
  UsageBar,
  WhenReady,
  monthLabel,
  resolveMonth,
  useMoney,
} from "@/components/finance/parts";
import { Button } from "@/components/ui/button";
import {
  budgetStatus,
  inMonth,
  isoOfDate,
  monthSummary,
  spendingByCategory,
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
      "Bachat — expenses, salary and savings tracker",
      "See this month's salary, spending and savings at a glance. Private to your account and available on every device you sign in on.",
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

function OverviewBody({ month }: { month: string }) {
  const ledger = useLedger();
  const money = useMoney();
  const [target, setTarget] = useState<EntryTarget | null>(null);

  const summary = monthSummary(ledger.expenses, ledger.income, month);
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
      return { category, limit: b.limit, spent, ...budgetStatus(b.limit, spent) };
    })
    .filter((b) => b !== null)
    .sort((a, b) => b.percentUsed - a.percentUsed);

  const today = isoOfDate(new Date());
  const defaultDate = inMonth(today, month) ? today : `${month}-01`;

  const stats = [
    { label: "Income", value: summary.income, tone: "" },
    { label: "Spending", value: summary.spending, tone: "" },
    {
      label: "Savings",
      value: summary.savings,
      tone: summary.savings < 0 ? "text-destructive" : "text-primary",
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {stats.map((s) => (
          <Panel key={s.label} className="p-4">
            <p className="text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">
              {s.label}
            </p>
            <p
              className={cn("mt-2 truncate font-mono text-2xl font-medium tabular-nums", s.tone)}
              data-testid={`stat-${s.label.toLowerCase()}`}
            >
              {money(s.value)}
            </p>
          </Panel>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setTarget({ kind: "expense" })}>
          <Plus /> Add expense
        </Button>
        <Button variant="outline" onClick={() => setTarget({ kind: "income" })}>
          <Plus /> Add salary
        </Button>
      </div>

      <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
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
                  <span className="max-w-full truncate font-mono text-sm font-medium tabular-nums">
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
                    <span className="font-mono tabular-nums">{money(s.value)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Panel>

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
              No monthly limits set yet. Set one per category on the Budgets screen to see how much
              is left.
            </p>
          ) : (
            <ul className="space-y-4">
              {budgets.map((b) => (
                <li key={b.category.id}>
                  <div className="mb-1.5 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate">{b.category.name}</span>
                      {b.over ? (
                        <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-destructive">
                          <AlertTriangle className="size-3.5" aria-hidden /> Over by{" "}
                          {money(-b.remaining)}
                        </span>
                      ) : null}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground tabular-nums">
                      {money(b.spent)} / {money(b.limit)}
                    </span>
                  </div>
                  <UsageBar percent={b.percentUsed} over={b.over} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {target ? (
        <EntryDialog target={target} defaultDate={defaultDate} onClose={() => setTarget(null)} />
      ) : null}
    </div>
  );
}
