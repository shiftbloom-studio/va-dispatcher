import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const tenantId = "20000000-0000-4000-8000-000000000001";
const otherTenantId = "20000000-0000-4000-8000-000000000099";
const pilot = "40000000-0000-4000-8000-000000000001";
const colleague = "40000000-0000-4000-8000-000000000002";
const outsider = "40000000-0000-4000-8000-000000000099";

vi.mock("../middleware/auth.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../middleware/auth.js")>();
  return {
    ...actual,
    requireAuth: createMiddleware(async (c, next) => {
      c.set("auth", {
        authUserId: "user",
        tenantId: c.req.header("X-Test-Tenant"),
        membershipId: c.req.header("X-Test-Member"),
        role: c.req.header("X-Test-Role") ?? "pilot",
        authOrgId: "org",
      });
      await next();
    }),
  };
});

import { flights, memberships, tenants } from "../db/schema.js";
import type {
  getLogbook,
  listLogbookFlights,
} from "../domain/flights/logbook.js";
import { errorHandler } from "../middleware/error.js";
import { createTestDatabase, type TestDatabase } from "../test/d1.js";
import { logbookRoutes } from "./logbook.js";

type Totals = Awaited<ReturnType<typeof getLogbook>>;
type Page = Awaited<ReturnType<typeof listLogbookFlights>>;

const app = new Hono();
app.onError(errorHandler);
app.route("/", logbookRoutes);

async function get(path: string, member = pilot, tenant = tenantId, role = "") {
  const response = await app.request(path, {
    headers: {
      "X-Test-Tenant": tenant,
      "X-Test-Member": member,
      ...(role ? { "X-Test-Role": role } : {}),
    },
  });
  const body = (await response.json()) as Totals & Page;
  return { status: response.status, body };
}

describe("pilot logbook", () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase();
    const { db } = database;
    await db.insert(tenants).values([
      { id: tenantId, slug: "vsas", name: "Virtual SAS", authOrgId: "a" },
      { id: otherTenantId, slug: "other", name: "Other", authOrgId: "b" },
    ]);
    const member = (id: string, tenant: string) => ({
      id,
      tenantId: tenant,
      authUserId: `user_${id}`,
      role: "pilot" as const,
      status: "active" as const,
    });
    await db
      .insert(memberships)
      .values([
        member(pilot, tenantId),
        member(colleague, tenantId),
        member(outsider, otherTenantId),
      ]);

    let count = 0;
    const flight = (
      etd: string,
      depIcao: string,
      arrIcao: string,
      minutes: number | null,
      extra: Partial<typeof flights.$inferInsert> = {},
    ) => {
      const out = new Date(etd);
      count += 1;
      return {
        id: `30000000-0000-4000-8000-${String(count).padStart(12, "0")}`,
        tenantId,
        pilotMembershipId: pilot,
        flightNumber: `SK${100 + count}`,
        depIcao,
        arrIcao,
        etd: out,
        eta: new Date(out.getTime() + 3_600_000),
        aircraftType: "A320",
        status: "completed" as const,
        outAt: out,
        inAt: minutes === null ? null : new Date(+out + minutes * 60_000),
        ...extra,
      };
    };
    for (const row of [
      flight("2026-08-31T23:59:59.999Z", "EKCH", "ENGM", 70),
      flight("2026-09-01T00:00:00.000Z", "ENGM", "EKCH", 80, {
        aircraftType: " a320 ",
      }),
      flight("2026-09-10T08:00:00.000Z", "EKCH", "ENGM", null),
      flight("2026-09-11T08:00:00.000Z", "EKCH", "ZZZZ", 30, {
        aircraftType: null,
      }),
      flight("2026-09-12T08:00:00.000Z", "EKCH", "KSFO", 600, {
        status: "active",
      }),
      flight("2026-09-13T08:00:00.000Z", "EKCH", "RJTT", 700, {
        pilotMembershipId: colleague,
      }),
      flight("2026-09-13T08:00:00.000Z", "EKCH", "BIKF", 200, {
        tenantId: otherTenantId,
        pilotMembershipId: outsider,
      }),
    ]) {
      await db.insert(flights).values(row);
    }
  });

  afterAll(() => database.dispose());

  it("adds up only the caller's completed flights", async () => {
    const { body } = await get("/logbook");

    expect(body.totals).toMatchObject({
      flights: 4,
      timedFlights: 3,
      blockMinutes: 180,
      airports: 3,
    });
    expect(body.filters).toEqual({
      aircraftTypes: ["A320"],
      airports: ["EKCH", "ENGM", "ZZZZ"],
      months: ["2026-09", "2026-08"],
    });
    expect(body.routes[0]).toMatchObject({
      depIcao: "EKCH",
      arrIcao: "ENGM",
      flights: 2,
      blockMinutes: 70,
    });
    // Copenhagen to Oslo is about 280 nm; the unknown ZZZZ adds nothing.
    expect(body.routes[0]?.distanceNm).toBeGreaterThan(270);
    expect(body.routes[0]?.distanceNm).toBeLessThan(290);
    expect(body.totals.distanceNm).toBe(body.routes[0]!.distanceNm! * 3);
    expect(body.airports).toContainEqual({
      icao: "ZZZZ",
      movements: 1,
      latitude: null,
      longitude: null,
      place: null,
    });
  });

  it.each([
    "",
    "month=2026-09",
    "month=2026-08",
    "aircraft=a320",
    "airport=engm",
  ])("lists the same flights the totals count (%s)", async (filter) => {
    const totals = (await get(`/logbook?${filter}`)).body.totals;
    const items: Page["items"] = [];
    let cursor: string | null = null;
    do {
      const page: Page = (
        await get(
          `/logbook/flights?limit=2&${filter}${cursor ? `&cursor=${cursor}` : ""}`,
        )
      ).body;
      items.push(...page.items);
      cursor = page.nextCursor;
    } while (cursor);

    expect(items).toHaveLength(totals.flights);
    expect(items.reduce((sum, item) => sum + (item.blockMinutes ?? 0), 0)).toBe(
      totals.blockMinutes,
    );
  });

  it("keeps logbooks apart between pilots, roles and tenants", async () => {
    for (const role of ["pilot", "dispatcher", "admin"]) {
      const own = await get("/logbook/flights", colleague, tenantId, role);
      expect(own.body.items.map((item) => item.arrIcao)).toEqual(["RJTT"]);
    }
    expect(
      (await get("/logbook", outsider, otherTenantId)).body.filters.airports,
    ).toEqual(["BIKF", "EKCH"]);
    // A membership id is worth nothing in another tenant.
    expect(
      (await get("/logbook", pilot, otherTenantId)).body.totals.flights,
    ).toBe(0);
    expect(
      (await get("/logbook/flights", pilot, otherTenantId)).body.items,
    ).toEqual([]);
  });

  it("rejects a malformed month", async () => {
    expect((await get("/logbook?month=2026-13")).status).toBe(400);
  });
});
