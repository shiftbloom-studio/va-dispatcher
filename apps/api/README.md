# `@va-dispatch/api`

Hono REST API for Virtual Airline Live Dispatch & ACARS.

## Base paths

| Path          | Purpose                                          |
| ------------- | ------------------------------------------------ |
| `GET /health` | Liveness                                         |
| `/api/v1/*`   | Versioned API (zone route on the shared host)    |
| `/v1/*`       | Same routes (if `/api` is stripped by a rewrite) |
| `/api/docs/*` | Public API documentation                         |
| `/docs/*`     | Same docs when addressed as a standalone service |

## API documentation

Run `pnpm dev:api`, then open one of the interactive references:

- Swagger UI: <http://localhost:3001/docs/swagger>
- ReDoc: <http://localhost:3001/docs/redoc>
- OpenAPI JSON: <http://localhost:3001/docs/openapi.json>

On the same-origin deployment, use `/api/docs/swagger`,
`/api/docs/redoc`, and `/api/docs/openapi.json`. The specification uses
`/api/v1` as its primary server and also exposes the service-scoped `/v1`
alias. Swagger UI and ReDoc load version-pinned renderer assets from their
public CDNs; the OpenAPI JSON endpoint has no external runtime dependency.

## Auth

**Production:** `Authorization: Bearer <stem access token>` plus
`X-Tenant-Slug: <slug>`. The token's `orgs` claim must contain the tenant's
stem organization. The narrow membership-application route verifies the
user subject without requiring organization membership and exposes no
operational data.

**Local / dev:** set `AUTH_DEV_BYPASS=true` (never in production) and send:

```http
X-Dev-User-Id: user_123
X-Dev-Org-Id: org_vsas_dev
X-Dev-Role: admin   # pilot | dispatcher | admin
```

## Bootstrap vSAS

1. Register the app with stem (client, resource, `dispatcher` and `pilot` in
   `ORG_ROLES`), create the vSAS organization, and copy its id to
   `VSAS_AUTH_ORG_ID`.
2. Deploy the API Worker; its deploy applies the D1 migrations in
   `migrations/`. Locally, run `pnpm db:migrate:local`.
3. In production, sign in as a verified owner or admin of the configured stem
   organization. The audited first-login and no-active-admin recovery path
   creates the initial local tenant, membership, and administrator without a
   secret seed request.

For a disposable local database only, the non-production convenience route is:

```bash
curl -X POST http://localhost:3001/api/v1/internal/seed/vsas \
  -H "Authorization: Bearer $CRON_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"authOrgId":"org_...","adminAuthUserId":"user_..."}'
```

`/internal/seed/vsas` returns `404` in production regardless of
`CRON_SECRET`. It is not a production provisioning or recovery mechanism.

## Core endpoints

- Schedule: `POST/GET /schedule-requests`, `…/cancel|review|reject`
- Flights: `POST /flights`, `POST /flights/bulk`, `…/accept|decline|cancel|offer|status`
- Dispatch: `GET /dispatch/board`, `GET /dispatch/inbox`
- Telemetry: `POST /telemetry/ingest`, `GET /dispatch/telemetry`, `GET /flights/:id/telemetry`
- Profile: `PATCH /me` (display name and own ACARS callsign)
- Membership applications: `GET/POST/DELETE /membership-application`
- Tenant administration: invitation CRUD, application approve/reject,
  role/status updates, safe removal, and `POST /members/sync`
- ACARS: `GET/POST /acars/messages`
- Development fixture: `POST /acars/simulate` (non-production mock adapter only)
- ACARS config: `PUT/DELETE /tenant/acars-config`, `POST /tenant/acars-config/test` (admin)
- SimBrief connection: `GET/PUT/DELETE /simbrief/connection`, `POST /simbrief/oauth/start`
- SimBrief flight plans: `POST /flights/:id/simbrief/dispatches`, `GET /flights/:id/simbrief`
- Cron: `GET|POST /internal/cron/acars-poll` (Bearer `CRON_SECRET`)
- Privacy lifecycle: `GET|POST /internal/cron/privacy-lifecycle` (Bearer
  `CRON_SECRET`; bounded dry-run/execution checkpoints)

## Live operations board

`GET /dispatch/board` is a deliberately bounded working view, not an archive.
At one trusted server generation time it includes:

- accepted and briefed flights from 24 hours before generation through seven
  days after generation;
- a separate `overdue` lane for accepted or briefed flights whose ETD has
  passed;
- every active flight, regardless of ETD; and
- completed flights from the current UTC month in the `completed` lane.

Offered flights stay in Flight Management until the pilot accepts them.

Accepted and briefed flights more than 24 hours overdue or beyond the seven-day
horizon leave the live board, but remain available through flight management
and the tenant-scoped direct detail endpoint. The response exposes the exact
`boardWindow` and a server-classified `boardLane` for every returned flight so
lane counts and empty states describe the same query. `airports` carries the
bundled OurAirports positions for these flights, which the board map needs.

The dispatcher `GET /dispatch/telemetry` response reports distinct pilot
presence from each pilot's newest authenticated server receipt. `onlinePilots`
means a receipt within 30 seconds; `flyingPilots` is the online subset whose
newest phase is `airborne`; `stalePilots` means the newest receipt is older than
30 seconds but no older than two minutes. These are live-presence counts, not a
count of active membership records. Disconnected or revoked devices and stale
assignment ownership are excluded by the telemetry repository joins.
If two newest samples share an exact receipt timestamp, an airborne sample
wins the flying tie-breaker so the summary is deterministic.

## SimBrief flight plans

The API implements SimBrief's **Dispatch Redirect** flow. It does not collect
or store a SimBrief/Navigraph password or session. SimBrief currently requires
generation to run in its own browser window, where the person opening the
returned URL authenticates directly with SimBrief. The application API key is
used only on the backend to sign that URL.

### Navigraph OAuth account authentication

Navigraph account linking uses its **Authorization Code flow with S256 PKCE**.
The registered production redirect URI is exactly:

```text
https://<host>/api/v1/simbrief/oauth/callback
```

Use the canonical `www` host above in the access request. The apex domain
redirects to `www`, while Navigraph requires the registered URI and the token
exchange URI to match exactly.

Once Navigraph issues the credentials, configure these backend-only values:

```dotenv
NAVIGRAPH_CLIENT_ID=...
NAVIGRAPH_CLIENT_SECRET=...
NAVIGRAPH_REDIRECT_URI=https://<host>/api/v1/simbrief/oauth/callback
APP_ORIGIN=https://<host>
```

`TENANT_SECRETS_KEY` must also be configured. It encrypts each short-lived PKCE
verifier and seals the purpose-bound OAuth `state` with authenticated
encryption; the database stores only its random lookup ID. Start a connection
with an authenticated request:

```http
POST /api/v1/simbrief/oauth/start
Authorization: Bearer <stem access token>
```

The response contains `authorizationUrl`, `redirectUri`, and `expiresAt`. Open
the authorization URL in the browser. Its production shape is:

```text
https://identity.api.navigraph.com/connect/authorize?client_id=<client-id>&response_type=code&state=<one-time-state>&scope=openid%20userinfo&redirect_uri=https%3A%2F%2F<host>%2Fapi%2Fv1%2Fsimbrief%2Foauth%2Fcallback&code_challenge=<S256-challenge>&code_challenge_method=S256
```

The public callback atomically consumes the state, exchanges the short-lived
code on the backend, and calls Navigraph UserInfo. The membership stores only
the stable Navigraph subject, preferred username, and connection time. Access,
refresh, and ID tokens are not persisted, and `offline_access`, navigation-data,
and charts scopes are not requested.

Navigraph's public identity contract does not document a claim containing the
numeric SimBrief Pilot ID. The OAuth subject is therefore not guessed or copied
into `simbriefUserId`; the numeric Pilot ID remains a separate input below.
SimBrief verifies the actual generation session in its own browser window.
`GET /simbrief/connection` reports both connection states without exposing the
Navigraph subject.

Before enabling the integration:

1. [Request a SimBrief API key](https://developers.navigraph.com/docs/simbrief/introduction)
   and Navigraph OAuth client credentials.
2. Set `SIMBRIEF_API_KEY` and the three `NAVIGRAPH_*` variables on the API
   deployment.
3. Set `SIMBRIEF_CALLBACK_URL` to the separate flight-plan completion callback,
   `https://<host>/api/v1/simbrief/callback` in production (the production
   Worker config derives it from `VA_HOSTNAME`).

Members connect a numeric Pilot ID separately from optional Navigraph OAuth:

```http
PUT /api/v1/simbrief/connection
Content-Type: application/json

{"userId":"123456"}
```

`userId` is the numeric SimBrief Pilot ID, not the username. The connection is
marked verified only after SimBrief returns a matching OFP for a dispatch the
member authenticated in the SimBrief window.

The dispatcher then stores a canonical preparation without contacting
SimBrief:

```http
POST /api/v1/flights/{flightId}/simbrief/dispatches
Content-Type: application/json

{
  "route": "NIKDA DCT",
  "aircraftType": "A359",
  "units": "KGS",
  "notams": true
}
```

The server derives the preparing dispatcher name from the active authenticated
membership, keeps remarks separate, snapshots the flight assignment and
material route/schedule/aircraft fields, and atomically advances a per-flight
revision head with the preparation audit. This operation has no provider side
effect and returns a `prepared` revision, not a generation URL.

Only the assigned active pilot can launch the canonical newest revision:

```http
POST /api/v1/flights/{flightId}/simbrief/dispatches/{dispatchId}/generate
```

That atomic transition rechecks pilot ownership, account linkage, the material
flight snapshot, and the revision head. Obsolete or stale revisions return
`409 CONFLICT`. A successful response contains `dispatchUrl`; the pilot opens
it in the existing flight workspace and authenticates directly with SimBrief.
The callback lifetime is fixed at two hours from this transition. Sync errors
may update diagnostic timestamps but cannot extend that expiry.

After generation, SimBrief redirects to the one-time callback. That callback
fetches the OFP by the generated `static_id`, verifies its SimBrief user ID and
origin/destination, and atomically stores the ready OFP, consumes the callback
MAC, verifies the pilot link, and records the ready audit. Preparation,
generation, and ready-state audits roll back with their associated mutations
if audit insertion fails. Consumers can read newest-first immutable revision
history or the latest state and full JSON OFP with:

```http
GET /api/v1/flights/{flightId}/simbrief/dispatches
GET /api/v1/flights/{flightId}/simbrief
```

If the redirect was interrupted after SimBrief finished, an authorized client
can retry the fetch idempotently:

```http
POST /api/v1/flights/{flightId}/simbrief/dispatches/{dispatchId}/sync
```

The web flight workspace shows callback recovery, revision attribution and
remarks, synchronization errors, and the imported OFP as escaped JSON. SimBrief
can include `plan_html`; it remains untrusted third-party HTML and must be
sanitized before any future rich rendering.

Audit-integrity boundary: the dispatch lifecycle mutations above are atomic
with their audit evidence. Manual SimBrief account connect/disconnect and
Navigraph account-link mutations still update membership state before writing
their audit row; do not describe account-link auditing as transactionally
atomic until that separate repository boundary is implemented.

## ACARS

Production uses Hoppie exclusively. An admin configures and tests the tenant's
ground station from the web organization settings page; the API encrypts its
logon using `TENANT_SECRETS_KEY` before storage. Without that configuration,
live sends return `422 UNPROCESSABLE` and nothing is stored. Generate the
required 32-byte base64 key with `openssl rand -base64 32`.

`ACARS_PROVIDER=mock` selects the DB-backed adapter only for local development
and automated tests. Production always resolves to Hoppie, including when a
stale environment variable still says `mock`; set `ACARS_PROVIDER=hoppie` in
the Worker variables to keep the declared configuration aligned with runtime behavior.

Hoppie's `ping` is used for connection tests because it does not mark or lock
the station online. A real send is recorded only after Hoppie returns `ok`.
Provider rejections return `502 UPSTREAM`, retain the frontend draft, and are
never automatically retried.

Registration is self-service and does not need separate API approval:
<https://www.hoppie.nl/acars/system/register.html>.

## Scripts

```bash
pnpm dev               # wrangler dev on :3001 with local D1 and R2
pnpm db:migrate:local  # apply migrations to the local D1 database
pnpm db:generate       # write a migration after changing src/db/schema.ts
pnpm test              # unit tests and D1 repository contracts
pnpm typecheck
pnpm deploy            # render wrangler.deploy.jsonc, migrate D1, deploy
```
