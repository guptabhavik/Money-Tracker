import { Link, useRouter } from "@tanstack/react-router";
import {
  CalendarDays,
  Eye,
  EyeOff,
  LayoutDashboard,
  PiggyBank,
  Receipt,
  Settings2,
  Wallet,
} from "lucide-react";
import { useCallback, type ReactNode } from "react";
import { useGlobalSearchShortcut } from "@/components/finance/shortcuts";
import { isMonthKey } from "@/lib/finance/calc";
import { useLedger } from "@/lib/finance/store";
import { Button } from "@/components/ui/button";

const NAV = [
  { to: "/", label: "Overview", icon: LayoutDashboard },
  { to: "/expenses", label: "Expenses", icon: Receipt },
  { to: "/income", label: "Income", icon: Wallet },
  { to: "/budgets", label: "Budgets", icon: PiggyBank },
  { to: "/holidays", label: "Holidays", icon: CalendarDays },
  { to: "/more", label: "More", icon: Settings2 },
] as const;

function Wordmark() {
  return (
    <span className="flex items-center gap-2 font-display text-xl font-semibold tracking-tight">
      <span className="size-2.5 rounded-full bg-primary" aria-hidden />
      Ledger
    </span>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { privacyHidden, setPrivacyHidden, status } = useLedger();
  const goToExpenses = useCallback(() => {
    const search = router.state.location.search as Record<string, unknown>;
    const m = typeof search["m"] === "string" && isMonthKey(search["m"]) ? search["m"] : undefined;
    void router.navigate({ to: "/expenses", search: m ? { m } : {} });
  }, [router]);

  useGlobalSearchShortcut(goToExpenses);

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[13.5rem_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-sidebar-border bg-sidebar px-4 py-6 md:flex">
        <div className="flex items-center justify-between px-2">
          <Wordmark />
          <PrivacyToggle
            hidden={privacyHidden}
            disabled={status === "loading"}
            onToggle={() => void setPrivacyHidden(!privacyHidden)}
          />
        </div>
        <nav aria-label="Main" className="mt-8 flex flex-col gap-1">
          {NAV.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              activeOptions={{ exact: true, includeSearch: false }}
              className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground data-[status=active]:bg-sidebar-accent data-[status=active]:text-primary"
            >
              <Icon className="size-4 shrink-0" aria-hidden />
              {label}
            </Link>
          ))}
        </nav>
        <p className="mt-auto px-2 text-xs leading-relaxed text-muted-foreground">
          Saved only on this device. Nothing is sent anywhere.
        </p>
      </aside>

      <div className="min-w-0">
        <header className="flex items-center justify-between border-b border-border px-4 py-3 md:hidden">
          <Wordmark />
          <PrivacyToggle
            hidden={privacyHidden}
            disabled={status === "loading"}
            onToggle={() => void setPrivacyHidden(!privacyHidden)}
          />
        </header>
        <main className="mx-auto w-full max-w-3xl px-4 pt-5 pb-28 md:px-8 md:pt-8 md:pb-12">
          {children}
        </main>
      </div>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t border-border bg-sidebar pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {NAV.map(({ to, label, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            activeOptions={{ exact: true, includeSearch: false }}
            className="flex min-w-0 flex-col items-center gap-1 px-1 py-2.5 text-[11px] text-muted-foreground data-[status=active]:text-primary"
          >
            <Icon className="size-5 shrink-0" aria-hidden />
            <span className="truncate">{label}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}

function PrivacyToggle({
  hidden,
  disabled,
  onToggle,
}: {
  hidden: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const Icon = hidden ? EyeOff : Eye;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={hidden ? "Show amounts" : "Hide amounts"}
      aria-pressed={hidden}
      disabled={disabled}
      onClick={onToggle}
    >
      <Icon aria-hidden />
    </Button>
  );
}
