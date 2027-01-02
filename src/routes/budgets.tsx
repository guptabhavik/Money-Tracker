import { createFileRoute } from "@tanstack/react-router";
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
import { MAX_AMOUNT } from "@/lib/finance/backup";
import {
  budgetLevel,
  budgetStatus,
  parseNonNegativeAmount,
  parsePositiveAmount,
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
  const spentBy = spendingByCategory(ledger.expenses, month);
  const limits = new Map(ledger.budgets.map((b) => [b.categoryId, b.limit]));

  const budgeted = ledger.categories.filter((c) => limits.has(c.id));
  const totalLimit = sumAmounts(budgeted.map((c) => ({ amount: limits.get(c.id) ?? 0 })));
  const totalSpent = sumAmounts(budgeted.map((c) => ({ amount: spentBy.get(c.id) ?? 0 })));
  const total = budgetStatus(totalLimit, totalSpent);
  const totalLevel = budgetLevel(totalLimit, totalSpent);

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
    <div className="space-y-4">
      {budgeted.length > 0 ? (
        <Panel
          title={`All budgets · ${monthLabel(month)}`}
          action={
            <BudgetStatusBadge
              level={totalLevel}
              over={total.over}
              remaining={total.remaining}
              money={money}
            />
          }
        >
          <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
            <p
              className={`truncate font-mono text-2xl font-medium tabular-nums ${
                totalLevel === "limit"
                  ? "text-destructive"
                  : totalLevel === "warning"
                    ? "text-warning"
                    : "text-budget"
              }`}
              aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
            >
              {total.over ? `${money(-total.remaining)} over` : `${money(total.remaining)} left`}
            </p>
            <p
              className="font-mono text-xs text-muted-foreground tabular-nums"
              aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
            >
              {money(totalSpent)} / {money(totalLimit)}
            </p>
          </div>
          <UsageBar percent={total.percentUsed} over={total.over} level={totalLevel} />
        </Panel>
      ) : null}

      <Panel title="Monthly limit per category">
        {ledger.categories.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Add a category on the More screen to set a limit for it.
          </p>
        ) : (
          <ul className="divide-y divide-dashed divide-border">
            {ledger.categories.map((c) => {
              const limit = limits.get(c.id);
              const spent = spentBy.get(c.id) ?? 0;
              const status = limit === undefined ? null : budgetStatus(limit, spent);
              const level = limit === undefined ? "ok" : budgetLevel(limit, spent);
              return (
                <li key={c.id} className="py-3.5" data-testid={`budget-${c.name}`}>
                  <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] items-center gap-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-sm">
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: c.color }}
                          aria-hidden
                        />
                        <span className="truncate font-medium">{c.name}</span>
                        {status ? (
                          <BudgetStatusBadge
                            level={level}
                            over={status.over}
                            remaining={status.remaining}
                            money={money}
                          />
                        ) : null}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {status === null ? (
                          <>
                            Spent{" "}
                            <span aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}>
                              {money(spent)}
                            </span>{" "}
                            · no limit
                          </>
                        ) : status.over ? (
                          <span className="font-medium text-destructive">
                            Spent{" "}
                            <span aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}>
                              {money(spent)}
                            </span>{" "}
                            · {status.percentUsed}% used
                          </span>
                        ) : level === "limit" ? (
                          <span className="font-medium text-destructive">
                            Spent{" "}
                            <span aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}>
                              {money(spent)}
                            </span>{" "}
                            ·{" "}
                            <span aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}>
                              {money(0)}
                            </span>{" "}
                            left · {status.percentUsed}% used
                          </span>
                        ) : level === "warning" ? (
                          <span className="font-medium text-warning">
                            Spent{" "}
                            <span aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}>
                              {money(spent)}
                            </span>{" "}
                            ·{" "}
                            <span aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}>
                              {money(status.remaining)}
                            </span>{" "}
                            left · {status.percentUsed}% used
                          </span>
                        ) : (
                          <>
                            Spent{" "}
                            <span aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}>
                              {money(spent)}
                            </span>{" "}
                            ·{" "}
                            <span aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}>
                              {money(status.remaining)}
                            </span>{" "}
                            left · {status.percentUsed}% used
                          </>
                        )}
                      </p>
                    </div>
                    <Input
                      key={`${c.id}-${limit ?? "none"}`}
                      type={ledger.privacyHidden ? "password" : "number"}
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      placeholder="No limit"
                      aria-label={
                        ledger.privacyHidden ? "Amount hidden" : `Monthly limit for ${c.name}`
                      }
                      defaultValue={limit ?? ""}
                      className="text-right font-mono"
                      onBlur={(e) =>
                        void commit(c.id, c.name, e.currentTarget.value, e.currentTarget)
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.currentTarget.blur();
                      }}
                    />
                  </div>
                  {status ? (
                    <div className="mt-2.5">
                      <UsageBar percent={status.percentUsed} over={status.over} level={level} />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
