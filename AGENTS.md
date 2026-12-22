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

- Screens read records only through `src/lib/data/queries.ts` → `repository.ts`; only `repository.ts` imports `demo-data.ts`. Why: swapping demo data for database queries must touch one module.
- `__root.tsx` wraps every page in `AppShell` except paths under `/auth`, which use `AuthLayout`. Why: one persistent sidebar/header without a second route claiming `/`.
- Dark-only theme: palette tokens live on `:root` in `src/styles.css`; no light theme or `.dark` block. Why: the product spec fixes a single dark palette.
- Shared UI goes in `src/components/{common,layout,dashboard}`; route files only compose them. Why: the spec asks for reusable components and a modular structure.
- SECURITY DEFINER authorization helpers live in the `private` schema and take no user id (they answer for `auth.uid()` only); `public` holds only SECURITY INVOKER entry points such as `register_business`. Why: the Data API exposes `public`, and RLS policies must consult memberships without recursion.
- Access rules are covered by live tests in `src/test/database/` that sign in real test users against the connected Supabase project and clean up after themselves; extend them whenever a policy, grant or trigger changes. Why: tenant isolation may only be claimed from passing cross-business tests.
