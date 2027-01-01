# Project Status

This page records what is implemented, reviewed against the integrated
application on 18 August 2026. Re-verify it whenever behavior changes.

## Implemented

| Area                | Current implementation                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Tenant shell        | Path-based tenant routing, vSAS branding, unknown-slug rejection                                                   |
| Authentication      | stem OIDC sign-in (one-time email codes), tenant membership application, organization agreement, hard-off fixtures |
| Roles               | Pilot, dispatcher, and admin authorization at API and UI boundaries                                                |
| Schedule demand     | Normalized UTC availability, server validation, pending-request edit with version checks                           |
| Request fulfillment | Review, rejection, partial/final fulfillment, idempotent batches, explicit linked-flight cancellation policy       |
| Flights             | Tenant-safe assignment, time/availability checks, optimistic concurrency, immutable declined re-offers             |
| Dispatch planning   | Revisioned releases with route, weather, fuel, payload, remarks, and dispatcher attribution                        |
| SimBrief/Navigraph  | Dispatcher preparation, pilot-owned generation, callback recovery, OFP visibility, account linking                 |
| Operations          | Trusted board window, overdue/active handling, live pilot presence, active pilot dashboard group                   |
| MSFS telemetry      | Revocable pilot devices, current/track data, live phase, automatic and manual OOOI provenance                      |
| Pilot logbook       | Own completed flights, block time, distance, airports, and route map from bundled public-domain data               |
| ACARS               | Dispatcher-only Hoppie send/poll, stored conversations, bounded inbound deduplication, explicit uncertain outcomes |
| Administration      | Native invitations, application decisions, role/stem sync, removal, member-access policy, safe reassignment, audit |
| Privacy lifecycle   | Approved retention policies, dry runs, resumable execution, subject workflows, holds, provider tasks               |
| Schema workflow     | Canonical Drizzle schema, generated D1 migrations, and local D1 contract checks                                    |
| Verification        | Unit/component contracts, local D1 contracts, fast browser workflows, two integrated app journeys                  |

## Operating notes

### External providers

- Production Hoppie requires a tenant-owned ground-station callsign and logon,
  stable encryption key, and a working one-minute scheduler. Hoppie acceptance
  confirms that the network took the message.
- SimBrief requires the application's API key and the pilot's own verified
  SimBrief account. Navigraph requires registered OAuth credentials and exact
  callback URLs.
- Automated tests use deterministic local adapters. Check live provider
  availability, delivery and OAuth registration on the deployment.

### Simulator and monitoring

- Pilots use a separately deployed MSFS client with a revocable device token.
- Dispatcher telemetry cards and presence are operational awareness tools, not
  certified navigation or a real-world flight-following system.
- ACARS progress text and simulator telemetry remain distinct provenance
  sources. Receiving a message does not silently rewrite telemetry.

### ACARS scope

- Web ACARS is dispatcher/admin only; pilots communicate from their simulator
  client.
- After an uncertain provider outcome, the UI tells the dispatcher to check the
  conversation before composing a new send.
- The application suppresses repeat inbound payloads within a bounded window,
  and intentionally allows the same legitimate text again later.

### Privacy and governance

- The software supports retention and data-subject operations. The operator
  chooses the retention schedule and answers for GDPR compliance.
- Legal review, policy approval, backups, and external-provider completion
  tasks remain operator responsibilities.
- Audit events are access-controlled operational evidence.

### Deployment and product shape

- The backend is multi-tenant. The checked-in web presentation registry starts
  with vSAS.
- Schema changes ship as generated D1 migrations, applied on every deploy.
- The integrated E2E authority is deliberately non-production-only and runs
  against an in-memory local D1 database.
- After a deployment, run a stem, bot-score, zone-route, static-asset, and
  live-provider acceptance check.

## Release-readiness checklist

Before calling a deployment fully ready:

1. Confirm the API build applied every pending D1 migration.
2. Confirm `/api/ready` passed for the exact deployment commit.
3. Verify stem organization roles, legal configuration, bot protection, and tenant
   encryption keys.
4. Complete deployed waitlist/invited-signup/application approval, direct
   invitation, removal, pilot, and dispatcher journeys.
5. Verify Hoppie, SimBrief, Navigraph, and the MSFS client only with operator-
   supplied credentials appropriate to that environment.
6. Record any provider or legal prerequisite as external; do not replace it
   with test-only configuration or a hidden fallback.

## Documentation rule

When a boundary changes, update the implementation, OpenAPI contract, focused
tests, relevant Wiki page, and this status page together. Publish the reviewed
`wiki/` mirror intentionally to the separate GitHub Wiki repository.
