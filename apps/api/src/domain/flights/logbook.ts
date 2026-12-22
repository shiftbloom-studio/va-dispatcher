import * as flightRepo from "../../db/repositories/flights.js";
import type { FlightCursorPayload } from "../../lib/pagination.js";
import { distanceNm, findAirport, type Airport } from "./airports.js";

/** The logbook is always the caller's own, whatever their role. */
type LogbookOwner = { tenantId: string; membershipId: string };

export type LogbookFilters = {
  aircraft?: string;
  airport?: string;
  /** UTC month, YYYY-MM. */
  month?: string;
};

type Count = { flights: number; blockMinutes: number };

export async function getLogbook(owner: LogbookOwner, filters: LogbookFilters) {
  const all = await flightRepo.groupCompletedFlights({
    tenantId: owner.tenantId,
    pilotMembershipId: owner.membershipId,
  });
  const groups = all.filter(
    (group) =>
      (!filters.aircraft || group.aircraftType === filters.aircraft) &&
      (!filters.airport ||
        group.depIcao === filters.airport ||
        group.arrIcao === filters.airport) &&
      (!filters.month || group.month === filters.month),
  );

  const lookup = airportLookup();
  const totals = { flights: 0, timedFlights: 0, blockMinutes: 0 };
  const aircraft = new Map<string, Count>();
  const routes = new Map<
    string,
    Count & { depIcao: string; arrIcao: string }
  >();
  const movements = new Map<string, number>();

  for (const group of groups) {
    const { depIcao, arrIcao, aircraftType } = group;
    totals.flights += group.flights;
    totals.timedFlights += group.timedFlights;
    totals.blockMinutes += group.blockMinutes;
    if (aircraftType) {
      aircraft.set(aircraftType, add(aircraft.get(aircraftType), group));
    }
    const key = `${depIcao}-${arrIcao}`;
    routes.set(key, { depIcao, arrIcao, ...add(routes.get(key), group) });
    for (const icao of [depIcao, arrIcao]) {
      movements.set(icao, (movements.get(icao) ?? 0) + group.flights);
    }
  }

  const routeList = [...routes.values()]
    .map((route) => ({
      ...route,
      distanceNm: routeDistance(lookup, route.depIcao, route.arrIcao),
    }))
    .sort(
      (a, b) =>
        b.flights - a.flights ||
        a.depIcao.localeCompare(b.depIcao) ||
        a.arrIcao.localeCompare(b.arrIcao),
    );

  return {
    filters: {
      aircraftTypes: distinct(all.map((group) => group.aircraftType)),
      airports: distinct(
        all.flatMap((group) => [group.depIcao, group.arrIcao]),
      ),
      months: distinct(all.map((group) => group.month)).reverse(),
    },
    totals: {
      ...totals,
      distanceNm: routeList.reduce(
        (sum, route) => sum + (route.distanceNm ?? 0) * route.flights,
        0,
      ),
      airports: movements.size,
    },
    aircraft: [...aircraft]
      .map(([type, count]) => ({ type, ...count }))
      .sort((a, b) => b.flights - a.flights || a.type.localeCompare(b.type)),
    routes: routeList,
    airports: [...movements]
      .map(([icao, count]) => {
        const airport = lookup(icao);
        return {
          icao,
          movements: count,
          latitude: airport?.latitude ?? null,
          longitude: airport?.longitude ?? null,
          place: airport?.place ?? null,
        };
      })
      .sort(
        (a, b) => b.movements - a.movements || a.icao.localeCompare(b.icao),
      ),
  };
}

export async function listLogbookFlights(
  owner: LogbookOwner,
  query: LogbookFilters & { cursor?: FlightCursorPayload; limit: number },
) {
  const page = await flightRepo.listFlights({
    tenantId: owner.tenantId,
    pilotMembershipId: owner.membershipId,
    status: "completed",
    aircraftType: query.aircraft,
    airport: query.airport,
    ...(query.month ? monthRange(query.month) : {}),
    cursor: query.cursor,
    limit: query.limit,
  });
  const lookup = airportLookup();
  return {
    items: page.items.map((flight) => ({
      id: flight.id,
      flightNumber: flight.flightNumber,
      depIcao: flight.depIcao,
      arrIcao: flight.arrIcao,
      etd: flight.etd.toISOString(),
      aircraftType: flight.aircraftType?.trim().toUpperCase() || null,
      outAt: flight.outAt?.toISOString() ?? null,
      inAt: flight.inAt?.toISOString() ?? null,
      blockMinutes: blockMinutes(flight.outAt, flight.inAt),
      distanceNm: routeDistance(lookup, flight.depIcao, flight.arrIcao),
    })),
    nextCursor: page.nextCursor,
  };
}

function add(current: Count | undefined, next: Count): Count {
  return {
    flights: (current?.flights ?? 0) + next.flights,
    blockMinutes: (current?.blockMinutes ?? 0) + next.blockMinutes,
  };
}

function distinct(values: Array<string | null>): string[] {
  return [...new Set(values)]
    .filter((value): value is string => value !== null)
    .sort();
}

function airportLookup(): (icao: string) => Airport | null {
  const found = new Map<string, Airport | null>();
  return (icao) => {
    if (!found.has(icao)) found.set(icao, findAirport(icao));
    return found.get(icao) ?? null;
  };
}

function routeDistance(
  lookup: (icao: string) => Airport | null,
  depIcao: string,
  arrIcao: string,
): number | null {
  const from = lookup(depIcao);
  const to = lookup(arrIcao);
  return from && to ? distanceNm(from, to) : null;
}

/** Same rule and rounding as the SQL totals in groupCompletedFlights. */
function blockMinutes(outAt: Date | null, inAt: Date | null): number | null {
  if (!outAt || !inAt || inAt <= outAt) return null;
  return Math.round((inAt.getTime() - outAt.getTime()) / 60_000);
}

function monthRange(month: string): { fromEtd: Date; toEtd: Date } {
  const [year, number] = month.split("-").map(Number) as [number, number];
  return {
    fromEtd: new Date(Date.UTC(year, number - 1, 1)),
    toEtd: new Date(Date.UTC(year, number, 1) - 1),
  };
}
