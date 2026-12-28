# AGENTS.md

perdiem tracks work trips, expenses and receipts: a Hono API and a React app in one Cloudflare Worker. [docs/architecture.md](docs/architecture.md) describes the design; read it before starting work.

## Commands

- `mise install`, then `pnpm install`: install the pinned tools and the dependencies.
- `pnpm dev`: run the app on `http://localhost:5173`.
- `pnpm check`: generate types, check formatting, lint, check types and run the tests.
- `pnpm build`: build to `.cloudflare/output`.

## Conventions

- Commits and PR titles follow Conventional Commits. PRs are squash-merged and release-please reads the result.
- `oxlint` also checks the types. There is no separate type check.
- Configuration is in `cloudflare.config.ts`. Use `cf` (`pnpm exec cf`) for Cloudflare, not Wrangler. `cf cli search` finds commands.
- The browser runs TanStack Redact in place of React, with only the features turned on in `vite.config.ts`. Suspense, `lazy`, portals, `memo` and error boundaries do nothing or misbehave until you turn them on there.
- The UI is built from shadcn components on UI SDK (`@ui-sdk/react`), whose docs are in `node_modules/@ui-sdk/react/docs`. Never edit `src/components/ui`: updates replace those files. Use props and `className`, or the rules at the end of `src/styles.css`.
- Add a component with `pnpm exec shadcn add <name>`. Update them all with `pnpm ui:update`, then read the diff.
- Keep the app within 10 ms of CPU time a request. Do heavy work, such as zip files, in the browser.
- Never edit a released migration in `worker/user-store.ts`. Add a new one.
- Amounts and receipts must not end up in the calendar feed. Feed links must not end up in logs.
- Don't write tax rules, rates or limits from memory. Cite the official source and the year.
- Use made-up data in tests and screenshots.
