import { PiggyBank, Receipt, ShieldCheck } from "lucide-react";
import { SignInControls } from "./account";
import { Wordmark } from "./app-shell";

const POINTS = [
  { icon: Receipt, title: "Every rupee in one place", text: "Add expenses and salary in seconds, by day and category." },
  { icon: PiggyBank, title: "Limits that warn you", text: "Set a monthly limit per category and see what is left." },
  { icon: ShieldCheck, title: "Only yours", text: "Your entries are tied to your account. Nobody else can see them." },
];

/** What a signed-out visitor sees instead of the tracker. */
export function Welcome() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-5 py-6 sm:px-8 sm:py-8">
      <Wordmark />
      <div className="grid flex-1 content-center gap-10 py-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center lg:gap-16">
        <div>
          <h1 className="font-display text-4xl leading-tight font-semibold tracking-tight text-balance sm:text-5xl">
            Know where your salary goes, and how much you keep.
          </h1>
          <p className="mt-4 max-w-md text-muted-foreground">
            Bachat tracks your spending, salary, monthly limits and savings. Sign in to pick up where you left off on
            any device.
          </p>
          <div className="mt-8">
            <SignInControls />
          </div>
          <p className="mt-4 text-xs text-muted-foreground">Continue with Google, or use your email and a password.</p>
        </div>
        <ul className="space-y-3">
          {POINTS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-lg border border-border bg-card p-4">
              <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
              <div className="min-w-0">
                <p className="text-sm font-medium">{title}</p>
                <p className="mt-1 text-sm text-muted-foreground">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
