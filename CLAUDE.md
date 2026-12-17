# CLAUDE.md

The full agent guide is [AGENTS.md](AGENTS.md) (single source of truth, read it first). The
Next.js app has its own [apps/web/AGENTS.md](apps/web/AGENTS.md); read it before touching
`apps/web`. Product, architecture and runbooks live in `wiki/` and `docs/`.

## Quick reference

VA Dispatch is a multi-tenant Virtual Airline live dispatch and ACARS tool (first tenant vSAS at
`/vsas`). pnpm monorepo: `apps/api` (Hono + Drizzle on Cloudflare Workers, D1, R2) and `apps/web`
(Next.js 16 built for Workers with vinext), shared `packages/eslint-config`. Node 26+, pnpm 12
(`packageManager`), `.nvmrc` pins the CI Node version.

```bash
pnpm install
pnpm dev                 # web :3000 + API Worker :3001
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test
pnpm test:coverage       # what CI runs
pnpm build
pnpm db:generate         # new D1 migration from apps/api/src/db/schema.ts
pnpm db:migrate:local
pnpm --filter @va-dispatch/web test:e2e
pnpm test:e2e:integrated
```

## Rules that matter most

- Conventional Commits, English. The repo accepts no squash merges: do not merge PRs.
- `schema.ts` is canonical; never edit an applied migration; remote migrations run only from the
  API deploy.
- Do not push, deploy, merge, touch production config or use real credentials without explicit
  authorization (see AGENTS.md).
- Hostname, database ID and operator/legal values come from build variables, never the repo.
- Never route per-user (access-token) requests through the shared data cache.
- Do not describe planned or unmerged features as implemented; verify against code.
