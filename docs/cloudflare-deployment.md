# Deploying on Cloudflare

VA Dispatch runs as two Cloudflare Workers on one hostname:

| Worker            | Source     | Serves                     | Bindings                                                                               |
| ----------------- | ---------- | -------------------------- | -------------------------------------------------------------------------------------- |
| `va-dispatch-web` | `apps/web` | everything except `/api/*` | `API` service binding, KV data cache, `SESSIONS` Durable Object, Images, static assets |
| `va-dispatch-api` | `apps/api` | `<host>/api/*` zone route  | D1 `DB`, R2 `TENANT_LOGOS`, cron triggers                                              |

The web Worker is the origin for the hostname (custom domain). The API Worker
claims `<host>/api/*` with a zone route, which takes precedence over the custom
domain, so the browser only ever talks to one origin. Server components call the
API through the `API` service binding, because a Worker cannot `fetch()` a zone
route on its own zone.

Sign-in uses stem, the shiftbloom account service, which also runs on
Cloudflare Workers. Hosting, database, logo storage, logs, and bot scoring are
all on Cloudflare.

## What runs where

- **Database:** Cloudflare D1. The schema lives in `apps/api/src/db/schema.ts`;
  `pnpm db:generate` writes SQL to `apps/api/migrations`, and deploys apply
  pending migrations with `wrangler d1 migrations apply`.
- **Tenant logos:** R2 bucket `va-dispatch-tenant-logos`, served by
  `GET /api/v1/public/tenant-logos/:slug/:file` with immutable cache headers.
- **Scheduled jobs:** Worker cron triggers. `* * * * *` polls Hoppie for tenants
  with a configured ground station; `0 * * * *` runs the privacy lifecycle. The
  `/api/v1/internal/cron/*` endpoints remain for manual runs and require
  `CRON_SECRET`.
- **Bot protection:** the API reads `request.cf.botManagement.score` and rejects
  likely automated mutations. Verified bots and requests without a score (local
  development) pass.
- **Caching (web):** vinext stores the data cache in Workers KV. Only
  unauthenticated, identical-for-everyone reads (`serverPublicApi`, for example
  public tenant branding) use it, with a 60-second revalidation. Per-user
  requests made with an access token never enter a shared cache. Static assets
  under `/_next/static` are served from Workers static assets with immutable
  caching, and `next/image` uses Cloudflare Images.
- **Sign-in sessions (web):** the session tokens live in a Durable Object per
  session (class `SessionObject`, binding `SESSIONS`, SQLite storage), under a
  random id and encrypted with `AUTH_SESSION_SECRET`; the session cookie only
  carries that id. stem's ML-DSA-65 tokens are about 5 KB each, more than one
  cookie can hold. A Durable Object is strongly consistent, so a rotated
  refresh token is visible at once from every location. An alarm deletes the
  entry after 30 days, like the cookie. The class is exported from
  `apps/web/worker/index.ts`, the Worker entry that wraps vinext's handler.
- **Token signatures:** stem signs with EdDSA (Ed25519) or ML-DSA-65. Both
  Workers accept exactly these two. ML-DSA-65 verification uses WebCrypto and
  needs the `webcrypto_modern_algorithms` compatibility flag, which
  `apps/api/wrangler.jsonc` and `apps/web/cloudflare.config.ts` set next to
  `nodejs_compat`.

## One-time setup

1. **Create the resources** (dashboard, Cloudflare API, or `wrangler`):
   - D1 database `va-dispatch`
   - R2 bucket `va-dispatch-tenant-logos`

   The web Worker's KV namespace, `SessionObject` Durable Object namespace and
   Images binding are provisioned on its first deploy.

2. **Connect both Workers to the repository with Workers Builds**
   (Workers & Pages → Create → Import a repository), one per Worker:

   | Setting        | API Worker                       | Web Worker                       |
   | -------------- | -------------------------------- | -------------------------------- |
   | Worker name    | `va-dispatch-api`                | `va-dispatch-web`                |
   | Root directory | `apps/api`                       | `apps/web`                       |
   | Build command  | `pnpm install --frozen-lockfile` | `pnpm install --frozen-lockfile` |
   | Deploy command | `pnpm run deploy`                | `pnpm run deploy`                |

   Deploy the API Worker first, because the web Worker's service binding
   refers to it.

3. **Build variables** (Settings → Build → Variables). They fill the
   placeholders in `apps/api/wrangler.jsonc` and the web Worker config, so
   installation-specific values never live in the repository:

   | Variable                 | Worker | Meaning                                                                          |
   | ------------------------ | ------ | -------------------------------------------------------------------------------- |
   | `VA_HOSTNAME`            | both   | Public hostname, for example `dispatch.example.com`                              |
   | `VA_ZONE_NAME`           | API    | Cloudflare zone of that hostname                                                 |
   | `VA_D1_DATABASE_ID`      | API    | ID of the `va-dispatch` D1 database                                              |
   | `AUTH_ISSUER`            | both   | OIDC issuer of the identity provider (stem)                                      |
   | `AUTH_AUDIENCE`          | both   | API resource `https://<host>/api`; the `aud` of access tokens                    |
   | `AUTH_CLIENT_ID`         | both   | OIDC client ID: sign-in on the web, directory API (invitations, sync) on the API |
   | `VSAS_AUTH_ORG_ID`       | API    | Immutable ID of the first tenant's identity-provider organization (optional)     |
   | `AUTH_IDENTITY_WORKER`   | both   | Name of the stem Worker when it runs in the same account (optional, see below)   |
   | `NEXT_PUBLIC_SOURCE_URL` | web    | Corresponding-source URL for hosted forks                                        |
   | `LEGAL_*`                | web    | Operator details for the imprint and privacy notice, see `apps/web/.env.example` |

   For a manual deploy from a workstation, put the same values in an untracked
   `.env.deploy` at the repository root or in the app directory.

   When stem runs as a Worker in the same Cloudflare account, set
   `AUTH_IDENTITY_WORKER` to its Worker name. Both Workers then reach the
   issuer through a service binding (`IDENTITY`). Without it, the token,
   JWKS and directory calls go over the public hostname, where Bot Fight Mode
   on the issuer's zone can challenge them, and sign-in fails with
   `/auth/error?reason=provider`.

   The binding targets stem's `AppGateway` entrypoint with
   `props: { app: "va-dispatcher" }`, so that stem build needs the gateway and
   an app named `va-dispatcher`. The web Worker sends the person's
   `cf-connecting-ip` as `x-stem-client-ip` on code exchange and refresh calls,
   so stem's token rate limits stay per person.

4. **Secrets** (Settings → Variables and Secrets, or `wrangler secret put`):
   - API: `AUTH_CLIENT_SECRET`, `TENANT_SECRETS_KEY`, `CRON_SECRET`,
     `SIMBRIEF_API_KEY`, `NAVIGRAPH_CLIENT_ID`, `NAVIGRAPH_CLIENT_SECRET`
   - Web: `AUTH_CLIENT_SECRET` (same value as the API) and `AUTH_SESSION_SECRET`
     (32+ random characters; encrypts the session cookie and the stored
     session tokens)

5. **Third-party callbacks:** register
   `https://<host>/api/v1/simbrief/oauth/callback` with Navigraph and use
   `https://<host>/api/v1/simbrief/callback` for SimBrief.

## Releases

A merge to `main` triggers both Workers Builds. The API build applies pending
D1 migrations before it deploys, so the schema is always at least as new as
the code. GitHub Actions only validates: lint, types, unit and contract tests
against local D1, a dry-run bundle of the API Worker, the vinext build, and the
browser suites.

To roll back, use **Deployments → Rollback** on the affected Worker. D1 Time
Travel restores the database to any point in the last 30 days:
`wrangler d1 time-travel restore va-dispatch --timestamp <ISO time>`.

## Local development

```bash
pnpm install
cp apps/api/.dev.vars.example apps/api/.dev.vars
pnpm db:migrate:local   # create the local D1 schema
pnpm dev                # web on :3000 (next dev), API Worker on :3001 (wrangler dev)
```

`pnpm --filter @va-dispatch/web build` followed by
`pnpm --filter @va-dispatch/web start` runs the production Workers build of the
web app in local workerd.
