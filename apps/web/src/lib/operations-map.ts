import type {
  BoardAirport,
  BoardFlight,
  LivePosition,
} from "@/lib/api/schemas";
import {
  azimuthal,
  fitView,
  greatCircle,
  landPath,
  pair,
  placeLabels,
  type Label,
  type Point,
  type Position,
} from "@/lib/logbook/route-map";

const RAD = Math.PI / 180;
const EDGE = 14;

export type RouteState = "active" | "overdue" | "planned" | "finished";

export type MapFlight = {
  /** Null when a simulator reports for a flight outside the board window. */
  flight: BoardFlight | null;
  id: string;
  state: RouteState;
  position: LivePosition | null;
};

export type OperationsMap = {
  land: string;
  routes: { key: string; path: string; label: string; state: RouteState }[];
  airports: { icao: string; at: Point; title: string; label: Label | null }[];
  aircraft: {
    id: string;
    name: string;
    at: Point;
    rotation: number;
    presence: LivePosition["presence"];
    label: Label | null;
  }[];
};

const STATE_ORDER: RouteState[] = ["active", "overdue", "planned", "finished"];

/**
 * The flights of one UTC day: due to depart or finished on it, plus everything
 * still active or overdue, plus any flight whose simulator is reporting.
 */
export function flightsOnMap(
  flights: BoardFlight[],
  positions: LivePosition[],
  generatedAt: string,
): MapFlight[] {
  const today = utcDay(generatedAt);
  const byFlight = new Map(positions.map((item) => [item.flightId, item]));
  const shown = flights.flatMap((flight): MapFlight[] => {
    const position = byFlight.get(flight.id) ?? null;
    byFlight.delete(flight.id);
    const state = routeState(flight.boardLane);
    const due =
      state === "active" ||
      state === "overdue" ||
      utcDay(
        state === "finished" ? (flight.inAt ?? flight.eta) : flight.etd,
      ) === today;
    return due || isReporting(position)
      ? [{ flight, id: flight.id, state, position }]
      : [];
  });
  const outsideBoard = [...byFlight.values()]
    .filter(isReporting)
    .map((position): MapFlight => ({
      flight: null,
      id: position.flightId,
      state: "active",
      position,
    }));
  return [...shown, ...outsideBoard].sort(
    (left, right) =>
      STATE_ORDER.indexOf(left.state) - STATE_ORDER.indexOf(right.state) ||
      (left.flight?.etd ?? "").localeCompare(right.flight?.etd ?? ""),
  );
}

export function buildOperationsMap(
  shown: MapFlight[],
  airports: BoardAirport[],
  width: number,
  height: number,
): OperationsMap | null {
  const movements = new Map<string, number>();
  for (const { flight } of shown) {
    if (!flight) continue;
    for (const icao of [flight.depIcao, flight.arrIcao]) {
      movements.set(icao, (movements.get(icao) ?? 0) + 1);
    }
  }
  const placed = airports
    .filter((airport) => movements.has(airport.icao))
    .sort(
      (left, right) => movements.get(right.icao)! - movements.get(left.icao)!,
    );
  const reported = shown.flatMap(({ id, flight, position }) =>
    position ? [{ id, name: flight?.flightNumber ?? "", position }] : [],
  );
  const center = middleOf(
    placed.length ? placed : reported.map((item) => item.position),
  );
  if (!center) return null;

  const project = azimuthal(center);
  const place = ({ longitude, latitude }: Position) =>
    project(longitude, latitude);
  const byIcao = new Map(placed.map((airport) => [airport.icao, airport]));
  const arcs = joinFlights(shown).flatMap((route) => {
    const from = byIcao.get(route.from);
    const to = byIcao.get(route.to);
    if (!from || !to) return [];
    const points = greatCircle(from, to).map((point) => project(...point));
    return points.length ? [{ ...route, points }] : [];
  });

  // The frame follows the plan, so it stands still while aircraft move. It only
  // widens for an aircraft that would otherwise be off the map.
  const plan = [...placed.map(place), ...arcs.flatMap((arc) => arc.points)];
  const craft = reported.map((item) => place(item.position));
  let view = plan.length ? fitView(plan, width, height) : null;
  const outside = craft.filter((point) => {
    if (!view) return true;
    const [x, y] = view.toScreen(point);
    return x < EDGE || y < EDGE || x > width - EDGE || y > height - EDGE;
  });
  if (!view || outside.length) {
    view = fitView([...plan, ...outside], width, height);
  }
  const { toScreen } = view;

  const aircraft = reported.map((item, index) => ({
    id: item.id,
    name: item.name,
    at: toScreen(craft[index]!),
    rotation: headingOnMap(item.position, place),
    presence: item.position.presence,
  }));
  const spots = placed.map((airport) => ({
    icao: airport.icao,
    title: `${airport.icao} ${airport.place}`,
    at: toScreen(place(airport)),
  }));
  const labels = placeLabels(
    [
      ...aircraft.map(({ at, name }) => ({
        at,
        width: name.length * 8,
        gap: 13,
      })),
      ...spots.map(({ at }) => ({ at, width: 36, gap: 8 })),
    ],
    width,
    height,
  );

  return {
    land: landPath(center, project, toScreen, width, height),
    routes: arcs
      .map(({ key, state, names, points }) => ({
        key,
        state,
        label: `${key}: ${names.join(", ")}`,
        path: `M${points.map((point) => pair(toScreen(point))).join("L")}`,
      }))
      // The most urgent state is drawn last, on top.
      .sort(
        (left, right) =>
          STATE_ORDER.indexOf(right.state) - STATE_ORDER.indexOf(left.state),
      ),
    aircraft: aircraft.map((item, index) => ({
      ...item,
      label: labels[index] ?? null,
    })),
    airports: spots.map((spot, index) => ({
      ...spot,
      label: labels[aircraft.length + index] ?? null,
    })),
  };
}

/** Out and back share one line, so both directions have one key. */
export function routeKey(flight: { depIcao: string; arrIcao: string }): string {
  return [flight.depIcao, flight.arrIcao].sort().join(" – ");
}

export function utcDay(value: string): string {
  return new Date(value).toISOString().slice(0, 10);
}

function isReporting(position: LivePosition | null): boolean {
  return position !== null && position.presence !== "disconnected";
}

function routeState(lane: BoardFlight["boardLane"]): RouteState {
  if (lane === "active" || lane === "overdue") return lane;
  return lane === "completed" ? "finished" : "planned";
}

function joinFlights(shown: MapFlight[]) {
  const joined = new Map<
    string,
    {
      key: string;
      from: string;
      to: string;
      state: RouteState;
      names: string[];
    }
  >();
  // `shown` is sorted by urgency, so the first flight decides the line's state.
  for (const { flight, state } of shown) {
    if (!flight) continue;
    const key = routeKey(flight);
    const route = joined.get(key);
    if (route) route.names.push(flight.flightNumber);
    else {
      joined.set(key, {
        key,
        from: flight.depIcao,
        to: flight.arrIcao,
        state,
        names: [flight.flightNumber],
      });
    }
  }
  return [...joined.values()];
}

/** The middle on the globe, so a network across the date line stays together. */
function middleOf(positions: Position[]): Position | null {
  let [x, y, z] = [0, 0, 0];
  for (const { latitude, longitude } of positions) {
    x += Math.cos(latitude * RAD) * Math.cos(longitude * RAD);
    y += Math.cos(latitude * RAD) * Math.sin(longitude * RAD);
    z += Math.sin(latitude * RAD);
  }
  if (Math.hypot(x, y, z) < 1e-6) return positions[0] ?? null;
  return {
    latitude: Math.atan2(z, Math.hypot(x, y)) / RAD,
    longitude: Math.atan2(y, x) / RAD,
  };
}

/** North is not straight up away from the centre, so the heading is projected. */
function headingOnMap(
  position: LivePosition,
  place: (position: Position) => Point,
): number {
  const step = 0.01;
  const heading = position.headingDegrees * RAD;
  const [x, y] = place(position);
  const [aheadX, aheadY] = place({
    latitude: position.latitude + step * Math.cos(heading),
    longitude:
      position.longitude +
      (step * Math.sin(heading)) /
        Math.max(Math.cos(position.latitude * RAD), 1e-3),
  });
  return Math.atan2(aheadX - x, y - aheadY) / RAD;
}
