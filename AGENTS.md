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

- Screens read records only through `src/lib/data/queries.ts` → `repository.ts` → server functions in `business.functions.ts`, whose logic lives in `business.server.ts` or a sibling `<module>.server.ts` (such as `team.server.ts`); only `business.server.ts` imports `demo-data.ts`. Why: one data seam, and demo records never ship to the browser.
- Every server function uses `requireSupabaseAuth` and the caller's own database client (never the service role, except the one receipt-storage step below), and confirms an active membership for any business ID it is given; `attachSupabaseAuth` in `src/start.ts` sends the bearer token. Why: the server must act as the signed-in person and never trust a business ID from the browser.
- Demo records are served only for the business named by the server setting `DEMO_BUSINESS_ID`, and only to its active members. Why: fictional data must never reach a real customer's account.
- Business pages live under `src/routes/_authenticated/_business/` (the dashboard is its `index.tsx`; there is no top-level `index.tsx`): `_authenticated` requires a session, `_business` requires an active membership and renders `AppShell`. Sign-in screens under `/auth`, `/reset-password`, onboarding and the business picker use `AuthLayout`. Why: one gate per requirement, and exactly one route claims `/`.
- `__root.tsx` holds the only `onAuthStateChange` listener; sign-out goes through `useSignOut`. Why: competing listeners thrash the router and leak cached business data.
- Dark-only theme: palette tokens live on `:root` in `src/styles.css`; no light theme or `.dark` block. Why: the product spec fixes a single dark palette.
- Shared UI goes in `src/components/{common,layout,dashboard}` and one folder per module (such as `customers`); route files only compose them. Why: the spec asks for reusable components and a modular structure.
- SECURITY DEFINER authorization helpers live in the `private` schema and take no user id (they answer for `auth.uid()` only); `public` holds only SECURITY INVOKER entry points such as `register_business`. Why: the Data API exposes `public`, and RLS policies must consult memberships without recursion.
- People join a business only through `accept_invitation` (or `register_business`); `memberships` has no direct INSERT, invitation writes go only through the `*_invitation` functions, and only a SHA-256 hash of an invitation token is stored. Why: a membership must never be granted without the invited person's consent, and a leaked table must not leak usable links.
- Invitation email leaves only from `src/lib/data/invitation-email.server.ts`, which reads the email key from the server environment and builds the link from `APP_URL` or the address the request was served from (a caller-sent header only in development); the link and token are never logged or returned. Why: one place to wire delivery, no screen may claim an email was sent unless that module reports it, and a one-time link must only ever point at this app.
- `src/test/setup.ts` removes the email key and blocks the email service for every test; tests that cover email stub `fetch`. Why: automated tests must never send real email.
- Job-cost tables (`job_expenses`, `job_expense_events`, `labor_rates`, `job_labor_entries`, `job_labor_entry_events`) are never deleted from (void, remove or add a numbered correction, each with a reason, instead) and take status, reviewer, submitter, copied rate and cost only from their `private` trigger guards, which also refuse writes that carry no signed-in user; receipts live in the private `receipts` bucket at `business/job/expense/file` with upload and read policies only. Why: money records must be tamper-proof even for server code, and a stored receipt must never be overwritten or deleted.
- Receipt photos are stored only by `storeReceipt` in `src/lib/data/expenses.server.ts`: it decodes and re-encodes the bytes (`receipt-image.server.ts`), asks `can_upload_receipt` as the caller, then uploads with the service role and marks the file with `uploaded_by`; the bucket has no upload policy, and database guards accept only marked files. Why: file contents must be verified before storage, and this is the single permitted use of the service role in app code.
- Access rules are covered by live tests in `src/test/database/` that sign in real test users against the connected Supabase project and clean up after themselves; extend them whenever a policy, grant or trigger changes. Why: tenant isolation may only be claimed from passing cross-business tests.
