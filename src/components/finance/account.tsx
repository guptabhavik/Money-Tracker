import { ManageAccountButton, SignInButton, SignOutButton, SignUpButton } from "@lovable.dev/lovable-auth-js";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { LogOut, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { lovable } from "@/integrations/lovable-client";
import { Panel } from "./parts";

const ERROR_ROUTE = "/auth-error";

function useWho() {
  const { data } = lovable.auth.useSession();
  const user = data?.user;
  return {
    image: user?.image ?? null,
    primary: user?.name ?? user?.email ?? "Signed in",
    secondary: user?.name && user.email ? user.email : null,
  };
}

function Avatar({ image }: { image: string | null }) {
  return image ? (
    <img src={image} alt="" width={36} height={36} className="size-9 shrink-0 rounded-full object-cover" />
  ) : (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
      <UserRound className="size-4" aria-hidden />
    </span>
  );
}

function AccountActions() {
  const router = useRouter();
  return (
    <>
      <ManageAccountButton
        client={lovable.auth}
        locale="en"
        render={(props, { error }) => (
          <>
            <Button {...props} variant="outline" size="sm">
              Manage account
            </Button>
            {error ? (
              <p role="alert" className="basis-full text-xs text-destructive">
                {error.message}
              </p>
            ) : null}
          </>
        )}
      />
      <SignOutButton
        client={lovable.auth}
        callbackURL="/"
        onSignedOut={() => {
          void router.invalidate();
        }}
        render={(props, { error }) => (
          <>
            <Button {...props} variant="outline" size="sm">
              <LogOut /> Sign out
            </Button>
            {error ? (
              <p role="alert" className="basis-full text-xs text-destructive">
                {error.message}
              </p>
            ) : null}
          </>
        )}
      />
    </>
  );
}

/** Compact version for the side menu on larger screens. */
export function AccountSummary() {
  const who = useWho();
  return (
    <div className="space-y-3 border-t border-sidebar-border px-2 pt-4">
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2.5">
        <Avatar image={who.image} />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{who.primary}</p>
          {who.secondary ? <p className="truncate text-xs text-muted-foreground">{who.secondary}</p> : null}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <AccountActions />
      </div>
    </div>
  );
}

export function AccountPanel() {
  const who = useWho();
  return (
    <Panel title="Account">
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
          <Avatar image={who.image} />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium" data-testid="account-name">
              {who.primary}
            </p>
            {who.secondary ? <p className="truncate text-xs text-muted-foreground">{who.secondary}</p> : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <AccountActions />
        </div>
      </div>
    </Panel>
  );
}

/** Sign in and Create account. The password, Google and forgot-password steps happen on the sign-in page they open. */
export function SignInControls({ callbackURL }: { callbackURL?: string }) {
  const router = useRouter();
  const here = useRouterState({ select: (s) => s.location.href });
  const target = callbackURL ?? here;
  const onSignedIn = () => {
    void router.invalidate();
  };
  return (
    <div className="flex flex-wrap gap-3">
      <SignInButton
        client={lovable.auth}
        callbackURL={target}
        errorCallbackURL={ERROR_ROUTE}
        locale="en"
        onSignedIn={onSignedIn}
        render={(props, { pending, error }) => (
          <>
            <Button {...props} size="lg">
              {pending ? "Opening…" : "Sign in"}
            </Button>
            {error ? (
              <p role="alert" className="order-last basis-full text-sm text-destructive">
                {error.message}
              </p>
            ) : null}
          </>
        )}
      />
      <SignUpButton
        client={lovable.auth}
        callbackURL={target}
        errorCallbackURL={ERROR_ROUTE}
        locale="en"
        onSignedIn={onSignedIn}
        render={(props, { pending, error }) => (
          <>
            <Button {...props} size="lg" variant="outline">
              {pending ? "Opening…" : "Create account"}
            </Button>
            {error ? (
              <p role="alert" className="order-last basis-full text-sm text-destructive">
                {error.message}
              </p>
            ) : null}
          </>
        )}
      />
    </div>
  );
}
