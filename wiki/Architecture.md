# Architecture

VA Dispatch is a TypeScript pnpm monorepo with two deployable applications and one shared lint package.

```text
apps/
├── api/                  Hono REST API, domain services, Drizzle repositories
└── web/                  Next.js App Router user interface
packages/
└── eslint-config/        Shared Next.js ESLint configuration
docs/                     Operational, privacy, and maintainer documents
wiki/                     Reviewable source mirror of this GitHub Wiki
```

## Runtime topology

```mermaid
flowchart TB
    subgraph Browser
      UI["Next.js client components"]
      CK["encrypted session cookie"]
    end

    subgraph Cloudflare
      WEB["web Worker<br/>Next.js 16 via vinext"]
      API["api Worker<br/>Hono /api/*"]
      CRON["cron triggers<br/>ACARS + privacy"]
      KV["KV data cache"]
      R2["R2 tenant logos"]
      DB["D1 database"]
    end

    STEM["stem accounts<br/>and organizations"]
    HOPPIE["Hoppie's ACARS"]
    SIMBRIEF["SimBrief / Navigraph"]
    MSFS["MSFS client<br/>device token"]

    UI --> WEB
    CK --> WEB
    WEB -->|"service binding"| API
    WEB --> KV
    UI -->|"same-origin typed JSON"| API
    WEB --> STEM
    API --> STEM
    API --> DB
    API --> R2
    API --> HOPPIE
    API --> SIMBRIEF
    MSFS --> API
    CRON --> API
```

Both Workers share one hostname. The web Worker is the custom-domain origin; the API Worker claims `<host>/api/*` with a zone route, which takes precedence, so the browser only talks to one origin. Server components call the API through the `API` service binding, because a Worker cannot `fetch()` a route on its own zone. Unauthenticated public reads are cached in Workers KV for 60 seconds; per-user requests are never cached. See [`docs/cloudflare-deployment.md`](https://github.com/shiftbloom-studio/va-dispatcher/blob/main/docs/cloudflare-deployment.md).

## Web application layers

### Route and identity layer

The Next.js App Router uses a tenant segment at `/:slug`.

- The root layout owns public privacy controls and optional telemetry.
- `/auth/*` route handlers run the OIDC code flow with stem, keep the encrypted
  session (cookie plus a `SESSIONS` Durable Object), hand the browser its access
  token, and sign out. The proxy
  refreshes the access token before pages render.
- The tenant sign-in and sign-up pages hand off to stem inside the current slug.
- The join route verifies a signed-in user without requiring membership,
  then exposes only that user's tenant application state.
- The protected layout rejects unknown slugs, routes users who are not
  members to join/approval, checks tenant agreement, and renders the
  shared application shell.
- Portal and dispatch layouts enforce the role-specific user experience.

`getServerIdentity()` performs the important agreement check:

1. URL tenant slug, sent to the API as `X-Tenant-Slug`;
2. membership in that tenant's organization (the token's `orgs` claim, checked by the API); and
3. tenant returned by authenticated API calls.

No business data is requested until those values agree.

Membership application is intentionally outside this three-way business-data
path. It resolves the known static tenant slug on the server, stores only the
verified user/tenant membership application, and does not render the
application shell until organization and active local membership agree.

### Client data layer

Client components use TanStack Query for fetch state, caching, invalidation, and polling. `useApi()` obtains the current access token from `/auth/token`, adds `X-Tenant-Slug`, and calls same-origin `/api/v1/*`. Every consumed response is parsed through a Zod schema in `apps/web/src/lib/api/schemas.ts`.

This means a successful HTTP response with a drifted shape fails as `INVALID_RESPONSE` rather than being trusted by the UI.

### Forms and UTC handling

React Hook Form and Zod validate schedule and flight forms. `datetime-local` values are deliberately interpreted as UTC rather than the browser's local timezone. Keep conversions inside `apps/web/src/lib/utc.ts`; do not use implicit `Date` parsing in forms.

## API application layers

```mermaid
flowchart LR
    R["Hono routes<br/>HTTP and Zod"] --> S["Domain services<br/>authorization and workflows"]
    S --> P["Repositories<br/>tenant-scoped Drizzle queries"]
    P --> D["Cloudflare D1"]
    S --> A["ACARS provider interface"]
    A --> H["Hoppie or local mock"]
    S --> AU["Audit repository"]
```

### Middleware order

At the application level:

1. A request ID is accepted or generated and returned as `X-Request-Id`.
2. Security headers and configured CORS are applied.
3. Errors are normalized into the public JSON envelope.
4. Public docs and health routes are mounted.
5. Secret-authenticated internal routes are mounted before business middleware.
6. The Cloudflare bot-score check guards mutations under the versioned business API.
7. The narrow application route verifies a signed-in user; every business route
   group additionally resolves tenant, organization membership, local
   membership, and role requirements.

### Route layer

Routes define method, path, Zod input contract, role middleware, response serialization, and status code. The versioned business API is mounted at both `/api/v1` and `/v1` because a service rewrite may strip the `/api` prefix.

### Domain layer

Domain services own workflow checks that do not belong in transport or SQL code:

- role checks;
- record ownership;
- schedule and flight state transitions;
- audit events;
- provider error translation; and
- cross-entity validation such as assignment eligibility, availability,
  planning revision, and linked-flight tenant coherence.

### Repository layer

Repositories create tenant-scoped Drizzle queries and atomic mutation/audit
statements. Tenant scoping is part of the repository or service call, not a UI
filter. General lists seek by `{sortAt, id}`; flight lists use a strict versioned
`{etd, id}` contract. All cursors are opaque to clients.

### Provider layer

The ACARS provider interface has Hoppie and DB-backed mock implementations. Production selection is fail-closed: it always resolves to Hoppie regardless of a stale `ACARS_PROVIDER=mock` value.

## Data and consistency model

The schema lives in `apps/api/src/db/schema.ts`. All operational tables carry `tenant_id`, and repository calls receive a tenant identifier from authenticated context.

The API uses Drizzle's D1 driver through the Worker's `DB` binding, so there
is no connection pool to manage. `schema.ts` is canonical; `pnpm db:generate`
writes SQL migrations to `apps/api/migrations`, and every deploy applies
pending migrations before the new code goes live. See [Data Model](https://github.com/shiftbloom-studio/va-dispatcher/wiki/Data-Model).

## Security boundaries

- **Identity boundary:** stem access token (EdDSA or ML-DSA-65 JWT) and its `orgs` claim.
- **Tenant boundary:** a stem organization maps to exactly one database tenant; all reads and mutations scope by it.
- **Authorization boundary:** role hierarchy plus resource ownership checks.
- **Automation boundary:** Cloudflare bot score for mutations, cron triggers for scheduled jobs, and `CRON_SECRET` for manual internal runs.
- **Secret boundary:** tenant Hoppie logons encrypted with AES-256-GCM using `TENANT_SECRETS_KEY`.
- **Contract boundary:** Zod at API input and web response consumption.
- **Privacy boundary:** no analytics or tracking; legal pages are public and never read the session.

## Design decisions

### Path-based tenancy

The URL exposes the active Virtual Airline and lets branding, organization membership, and backend tenant identity be checked together. The backend is tenant-capable, but the current static web tenant registry contains only vSAS.

### Scale to zero

Workers, D1, R2, and stem (itself on Workers) avoid an always-on application server. No Redis or external queue is required for the current workload. The one-minute Hoppie cron trigger is the only regular production wake-up.

### Explicit state machines

Flights and schedule requests cannot jump arbitrarily between statuses. UI action matrices mirror backend transition tables. When adding a state, update schema enums, backend transitions and routes, serializers, frontend schemas, action matrices, views, OpenAPI, tests, and Wiki diagrams together.

### Record uncertain provider outcomes

Outbound Hoppie rows are reserved before provider I/O and end as accepted,
rejected, ambiguous, or visibly pending. Uncertain sends are never retried
automatically. Inbound replay protection is bounded so a legitimate repeated
message can be stored later.

## Canonical code map

| Concern                  | Primary location                                                                                 |
| ------------------------ | ------------------------------------------------------------------------------------------------ |
| Database schema          | `apps/api/src/db/schema.ts`                                                                      |
| Authentication and roles | `apps/api/src/middleware/auth.ts`, `apps/api/src/domain/members/roles.ts`                        |
| Bot-check policy         | `apps/api/src/middleware/human.ts`                                                               |
| Schedule workflows       | `apps/api/src/domain/schedule-requests/`                                                         |
| Flight workflows         | `apps/api/src/domain/flights/`                                                                   |
| Dispatch releases        | `apps/api/src/db/repositories/dispatch-releases.ts`                                              |
| SimBrief/Navigraph       | `apps/api/src/domain/simbrief/`, `apps/api/src/db/repositories/simbrief.ts`                      |
| Simulator telemetry      | `apps/api/src/domain/telemetry/`, `apps/api/src/db/repositories/telemetry.ts`                    |
| Hoppie/provider behavior | `apps/api/src/acars/`, `apps/api/src/domain/acars/`                                              |
| Admin and audit          | `apps/api/src/domain/members/`, `apps/api/src/domain/audit/`                                     |
| Privacy lifecycle        | `apps/api/src/domain/privacy/`, `apps/api/src/db/repositories/privacy.ts`                        |
| HTTP contracts           | `apps/api/src/routes/`, `apps/api/src/docs/openapi.ts`                                           |
| Web response contracts   | `apps/web/src/lib/api/schemas.ts`                                                                |
| Tenant identity          | `apps/web/src/lib/server-identity.ts`                                                            |
| Legal/privacy controls   | `apps/web/src/lib/legal.ts`, `apps/web/src/lib/privacy-storage.ts`, `docs/privacy-compliance.md` |
| Deployment topology      | `apps/api/wrangler.jsonc`, `apps/web/cloudflare.config.ts`                                       |
