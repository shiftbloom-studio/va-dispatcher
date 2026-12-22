import { describe, expect, it } from "vitest";

import type { BoardFlight, LivePosition } from "@/lib/api/schemas";
import { buildOperationsMap, flightsOnMap } from "@/lib/operations-map";

const now = "2026-08-12T12:00:00.000Z";
const airports = [
  { icao: "EKCH", latitude: 55.618, longitude: 12.656, place: "Copenhagen" },
  { icao: "ENGM", latitude: 60.194, longitude: 11.1, place: "Oslo" },
  { icao: "RJTT", latitude: 35.55, longitude: 139.787, place: "Tokyo" },
  {
    icao: "KSFO",
    latitude: 37.62,
    longitude: -122.375,
    place: "San Francisco",
  },
];

function flight(id: string, change: Partial<BoardFlight> = {}): BoardFlight {
  return {
    id,
    flightNumber: id,
    depIcao: "EKCH",
    arrIcao: "ENGM",
    etd: "2026-08-12T14:00:00.000Z",
    eta: "2026-08-12T15:10:00.000Z",
    aircraftType: "A320",
    status: "briefed",
    boardLane: "briefed",
    pilotMembershipId: "pilot",
    dispatcherNotes: null,
    assignmentRevision: 1,
    assignmentConfirmedRevision: 1,
    assignmentConfirmedAt: null,
    assignmentConfirmationRequired: false,
    latestReleaseRevision: null,
    outAt: null,
    inAt: null,
    ...change,
  };
}

function position(
  flightId: string,
  change: Partial<LivePosition> = {},
): LivePosition {
  return {
    flightId,
    membershipId: "pilot",
    phase: "airborne",
    latitude: 57,
    longitude: 12,
    altitudeFeet: 30_000,
    groundSpeedKnots: 440,
    headingDegrees: 0,
    simulatorTime: now,
    sampleAt: now,
    sequence: 1,
    presence: "online",
    ...change,
  };
}

const ids = (flights: BoardFlight[], positions: LivePosition[] = []) =>
  flightsOnMap(flights, positions, now).map((item) => item.id);

describe("operations map", () => {
  it("takes the flights of the UTC day and everything still open", () => {
    const tomorrow = "2026-08-13T00:00:00.000Z";
    const lastWeek = "2026-08-05T10:00:00.000Z";
    const flights = [
      flight("today"),
      flight("tomorrow", { etd: tomorrow }),
      flight("old-active", { etd: lastWeek, boardLane: "active" }),
      flight("overdue", {
        etd: "2026-08-11T22:00:00.000Z",
        boardLane: "overdue",
      }),
      flight("landed-today", { boardLane: "completed", inAt: now }),
      flight("landed-before", { boardLane: "completed", inAt: lastWeek }),
    ];
    expect(ids(flights)).toEqual([
      "old-active",
      "overdue",
      "today",
      "landed-today",
    ]);
    expect(ids(flights, [position("tomorrow")])).toContain("tomorrow");
    expect(
      ids(flights, [position("tomorrow", { presence: "disconnected" })]),
    ).not.toContain("tomorrow");
  });

  it("draws an aircraft only for a report and moves it with the next one", () => {
    const flights = [
      flight("SK1", { boardLane: "active" }),
      flight("SK2", { boardLane: "active" }),
    ];
    const draw = (positions: LivePosition[]) =>
      buildOperationsMap(
        flightsOnMap(flights, positions, now),
        airports,
        800,
        400,
      )!;

    expect(draw([]).aircraft).toEqual([]);
    expect(draw([]).routes).toHaveLength(1);

    const first = draw([position("SK1")]);
    const second = draw([position("SK1", { latitude: 58 })]);
    expect(first.aircraft.map((item) => item.id)).toEqual(["SK1"]);
    expect(second.aircraft[0]!.at[1]).toBeLessThan(first.aircraft[0]!.at[1]);
    // The map itself stands still.
    expect(second.airports).toEqual(first.airports);
  });

  it("widens the map for an aircraft far off its route", () => {
    const map = buildOperationsMap(
      flightsOnMap(
        [flight("SK1", { boardLane: "active" })],
        [position("SK1", { latitude: 28, longitude: -16 })],
        now,
      ),
      airports,
      800,
      400,
    )!;
    const [x, y] = map.aircraft[0]!.at;
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(800);
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(400);
  });

  it("points an aircraft along its route across the date line", () => {
    const map = buildOperationsMap(
      flightsOnMap(
        [
          flight("SK1", {
            depIcao: "RJTT",
            arrIcao: "KSFO",
            boardLane: "active",
          }),
        ],
        [
          position("SK1", {
            latitude: 47,
            longitude: 179.99,
            headingDegrees: 90,
          }),
        ],
        now,
      ),
      airports,
      800,
      400,
    )!;
    const [tokyo, sanFrancisco] = ["RJTT", "KSFO"].map(
      (icao) => map.airports.find((airport) => airport.icao === icao)!.at[0],
    ) as [number, number];
    expect(map.aircraft[0]!.at[0]).toBeGreaterThan(tokyo);
    expect(map.aircraft[0]!.at[0]).toBeLessThan(sanFrancisco);
    expect(map.aircraft[0]!.rotation).toBeGreaterThan(60);
    expect(map.aircraft[0]!.rotation).toBeLessThan(120);
  });
});
