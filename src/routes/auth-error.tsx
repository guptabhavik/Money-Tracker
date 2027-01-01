import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { SignInControls } from "@/components/finance/account";
import { pageHead } from "@/lib/finance/search";

export const Route = createFileRoute("/auth-error")({
  validateSearch: z.object({ error: z.string().optional(), error_description: z.string().optional() }),
  head: () => ({
    meta: [
      ...pageHead("Sign-in did not complete — Bachat", "Something stopped the sign-in. You can try again.").meta,
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthErrorPage,
});

function AuthErrorPage() {
  const search = Route.useSearch();
  const detail =
    search.error === "access_denied" && !search.error_description
      ? "This account is not allowed to sign in here."
      : search.error_description;
  return (
    <div className="flex min-h-dvh items-center justify-center px-5 py-10">
      <div className="w-full max-w-md rounded-lg border border-border bg-card p-6">
        <h1 className="font-display text-2xl font-semibold tracking-tight">Sign-in did not complete</h1>
        <p className="mt-2 text-sm text-muted-foreground">{detail ?? "Nothing was changed. Please try signing in again."}</p>
        <div className="mt-6">
          <SignInControls callbackURL="/" />
        </div>
        <Link to="/" className="mt-5 inline-block text-sm text-primary underline-offset-4 hover:underline">
          Back to Bachat
        </Link>
      </div>
    </div>
  );
}
