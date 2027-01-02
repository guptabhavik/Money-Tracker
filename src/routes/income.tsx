import { createFileRoute } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useCallback, useState } from "react";
import { EntryDialog, type EntryTarget } from "@/components/finance/entry-dialog";
import {
  Kbd,
  MonthSwitcher,
  PageHeader,
  Panel,
  WhenReady,
  dayLabel,
  monthLabel,
  resolveMonth,
  useMoney,
} from "@/components/finance/parts";
import { useNewEntryShortcut } from "@/components/finance/shortcuts";
import { Button } from "@/components/ui/button";
import { inMonth, isoOfDate, sumAmounts } from "@/lib/finance/calc";
import { monthSearch, pageHead } from "@/lib/finance/search";
import { useLedger } from "@/lib/finance/store";

export const Route = createFileRoute("/income")({
  validateSearch: monthSearch,
  head: () =>
    pageHead("Income — Ledger", "Record your salary each month to see how much you save."),
  component: IncomePage,
});

function IncomePage() {
  const { m } = Route.useSearch();
  const navigate = Route.useNavigate();
  const month = resolveMonth(m);
  return (
    <>
      <PageHeader title="Income" titleClassName="text-income">
        <MonthSwitcher
          month={month}
          onChange={(next) => navigate({ to: ".", search: (prev) => ({ ...prev, m: next }) })}
        />
      </PageHeader>
      <WhenReady>
        <IncomeBody month={month} />
      </WhenReady>
    </>
  );
}

function IncomeBody({ month }: { month: string }) {
  const ledger = useLedger();
  const money = useMoney();
  const [target, setTarget] = useState<EntryTarget | null>(null);
  const openNewIncome = useCallback(() => setTarget({ kind: "income" }), []);
  useNewEntryShortcut(openNewIncome);

  const items = ledger.income
    .filter((i) => inMonth(i.date, month))
    .sort((a, b) => b.date.localeCompare(a.date));
  const today = isoOfDate(new Date());
  const defaultDate = inMonth(today, month) ? today : `${month}-01`;

  return (
    <div className="space-y-4">
      <Panel className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">
            Salary in {monthLabel(month)}
          </p>
          <p
            className="mt-1 truncate font-mono text-2xl font-medium text-income tabular-nums"
            data-testid="income-total"
            aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
          >
            {money(sumAmounts(items))}
          </p>
        </div>
        {items.length > 0 ? (
          <Button onClick={openNewIncome}>
            <Plus /> Add salary
            <Kbd className="ml-1 border-primary-foreground/25 bg-primary-foreground/15 text-primary-foreground">
              n
            </Kbd>
          </Button>
        ) : null}
      </Panel>

      <Panel title="Salary entries">
        {items.length === 0 ? (
          <div>
            <p className="text-sm text-muted-foreground">
              No salary recorded for {monthLabel(month)} yet.
            </p>
            <Button className="mt-3" onClick={openNewIncome}>
              <Plus /> Add salary
            </Button>
          </div>
        ) : (
          <ul className="divide-y divide-dashed divide-border">
            {items.map((i) => (
              <li key={i.id}>
                <button
                  type="button"
                  onClick={() => setTarget({ kind: "income", entry: i })}
                  aria-label={
                    ledger.privacyHidden ? "Amount hidden" : `Edit salary of ${money(i.amount)}`
                  }
                  className="-mx-2 grid w-[calc(100%+1rem)] cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md px-2 py-2.5 text-left text-sm transition-colors hover:bg-accent/50 focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-hidden"
                >
                  <span className="min-w-0">
                    <span className="block truncate">Salary · {dayLabel(i.date)}</span>
                    {i.note ? (
                      <span className="block truncate text-xs text-muted-foreground">{i.note}</span>
                    ) : null}
                  </span>
                  <span
                    className="font-mono text-income tabular-nums"
                    aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
                  >
                    {money(i.amount)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {target ? (
        <EntryDialog target={target} defaultDate={defaultDate} onClose={() => setTarget(null)} />
      ) : null}
    </div>
  );
}
