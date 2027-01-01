<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- User entries live in Lovable Cloud tables keyed by `user_id` with owner-only RLS, reached solely through `src/lib/finance/cloud.ts` (browser client, runs as the signed-in user) and the `useLedger()` store; multi-row swaps go through a security-invoker SQL function. `src/lib/finance/db.ts` only reads the pre-account IndexedDB copy for the one-time move. No third-party analytics. Why: the owner wants accounts with entries private to each person.
- Sign-in is Lovable Auth (hosted pages); `__root.tsx` gates the whole tracker on the session and shows the welcome screen otherwise, with `/auth-error` always reachable. Why: every page is private, so one gate replaces per-route guards.
- Money rules (savings, budget status, month maths, currency formatting, CSV, backup validation) are pure functions in `src/lib/finance/` with tests in `src/test/finance.test.ts`; components do not re-implement them. Why: keeps the figures testable.
- Pages render entries only inside `<WhenReady>`. Why: entries load in the browser after sign-in, so rendering them during SSR would mismatch on hydration.
- The selected month and list filters are URL search params (`m`, `cat`, `q`), not component state.
