import { AlertTriangle, ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { isMonthKey, monthOfDate, shiftMonth, type BudgetLevel } from "@/lib/finance/calc";
import { formatMoney } from "@/lib/finance/money";
import { useLedger } from "@/lib/finance/store";
import { EXPENSE_TAG_LABELS, type ExpenseTag } from "@/lib/finance/types";
import { cn } from "@/lib/utils";

export function resolveMonth(m: string | undefined): string {
  return isMonthKey(m) ? m : monthOfDate(new Date());
}

export function monthLabel(month: string): string {
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" }).format(
    new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1),
  );
}

export function dayLabel(date: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(`${date}T00:00:00`));
}

export function useMoney(): (amount: number) => string {
  const { currency, privacyHidden } = useLedger();
  return (amount) => (privacyHidden ? "••••" : formatMoney(amount, currency));
}

export function MonthSwitcher({
  month,
  onChange,
}: {
  month: string;
  onChange: (month: string) => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <Button
        variant="outline"
        size="icon-sm"
        aria-label="Previous month"
        onClick={() => onChange(shiftMonth(month, -1))}
      >
        <ChevronLeft />
      </Button>
      <span className="min-w-32 text-center text-sm font-medium" aria-live="polite">
        {monthLabel(month)}
      </span>
      <Button
        variant="outline"
        size="icon-sm"
        aria-label="Next month"
        onClick={() => onChange(shiftMonth(month, 1))}
      >
        <ChevronRight />
      </Button>
    </div>
  );
}

export function PageHeader({
  title,
  children,
  titleClassName,
}: {
  title: string;
  children?: ReactNode;
  titleClassName?: string;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className={cn("font-display text-3xl font-semibold tracking-tight", titleClassName)}>
        {title}
      </h1>
      {children}
    </div>
  );
}

export function Panel({
  title,
  action,
  children,
  className,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-lg border border-border bg-card p-4 sm:p-5", className)}>
      {title ? (
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">
            {title}
          </h2>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function UsageBar({
  percent,
  over,
  level,
}: {
  percent: number;
  over: boolean;
  level: BudgetLevel;
}) {
  const tone =
    level === "limit" || over
      ? "bg-destructive"
      : level === "warning"
        ? "bg-warning"
        : "bg-budget";
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" role="presentation">
      <div
        className={cn("h-full rounded-full transition-[width] duration-300", tone)}
        style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
      />
    </div>
  );
}

export function BudgetStatusBadge({
  level,
  over,
  remaining,
  money,
}: {
  level: BudgetLevel;
  over: boolean;
  remaining: number;
  money: (amount: number) => string;
}) {
  const amountHidden = money(0) === "••••";
  if (over) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">
        <AlertTriangle className="size-3" aria-hidden /> Over by{" "}
        <span aria-label={amountHidden ? "Amount hidden" : undefined}>{money(-remaining)}</span>
      </span>
    );
  }
  if (level === "limit") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">
        <AlertTriangle className="size-3" aria-hidden /> Limit reached
      </span>
    );
  }
  if (level === "warning") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-warning/35 bg-warning/10 px-2 py-0.5 text-[11px] font-medium text-warning">
        <AlertTriangle className="size-3" aria-hidden /> Near limit
      </span>
    );
  }
  return null;
}

const TAG_BADGE_STYLES: Record<ExpenseTag, string> = {
  need: "border-chart-3/35 bg-chart-3/10 text-chart-3",
  want: "border-chart-2/35 bg-chart-2/10 text-chart-2",
  savings: "border-primary/35 bg-primary/10 text-primary",
};

export function TagBadge({ tag }: { tag: ExpenseTag }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 text-[10px] leading-none font-medium",
        TAG_BADGE_STYLES[tag],
      )}
    >
      {EXPENSE_TAG_LABELS[tag]}
    </span>
  );
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "hidden items-center justify-center rounded border border-border/80 bg-muted/70 px-1.5 py-0.5 font-mono text-[10px] leading-none font-medium text-muted-foreground sm:inline-flex",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

/** Entries live in the browser, so nothing can be shown until the device's storage has been read. */
export function WhenReady({ children }: { children: ReactNode }) {
  const { status } = useLedger();
  if (status === "unavailable") {
    return (
      <Panel>
        <p className="font-medium">This browser is not letting the tracker save on this device.</p>
        <p className="mt-2 text-sm text-muted-foreground">
          Private or incognito windows often block it. Open the tracker in a normal window and try
          again.
        </p>
      </Panel>
    );
  }
  if (status === "loading") {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading your entries">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-56 w-full" />
      </div>
    );
  }
  return <>{children}</>;
}
