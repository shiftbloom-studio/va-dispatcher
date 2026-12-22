"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { Component, useMemo, useState, type ReactNode } from "react";

import {
  AircraftSample,
  RouteSample,
} from "@/components/operations-map-samples";
import type {
  BoardAirport,
  BoardFlight,
  LivePosition,
} from "@/lib/api/schemas";
import {
  flightsOnMap,
  routeKey,
  utcDay,
  type MapFlight,
} from "@/lib/operations-map";
import { formatUtc } from "@/lib/utc";

const Canvas = dynamic(() => import("@/components/operations-map-canvas"), {
  ssr: false,
  loading: () => (
    <div
      role="status"
      aria-label="Loading map"
      className="aspect-[1/0.52] max-h-[460px] min-h-[260px] w-full animate-pulse bg-[#d7e2ec]"
    />
  ),
});

/** Keeps a map that fails to load or draw from taking the board with it. */
class MapFailure extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? (
      <p
        role="alert"
        className="grid min-h-64 place-items-center px-6 text-center text-sm text-slate-700"
      >
        The map could not be drawn. The flight list still works; reload the page
        to try the map again.
      </p>
    ) : (
      this.props.children
    );
  }
}

const NO_POSITIONS: LivePosition[] = [];

export function OperationsMap({
  slug,
  flights,
  airports,
  positions,
  positionsUnavailable,
  generatedAt,
}: {
  slug: string;
  flights: BoardFlight[];
  airports: BoardAirport[];
  /** Null while loading and when the last request failed. */
  positions: LivePosition[] | null;
  positionsUnavailable: boolean;
  generatedAt: string;
}) {
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const shown = useMemo(
    () => flightsOnMap(flights, positions ?? NO_POSITIONS, generatedAt),
    [flights, positions, generatedAt],
  );
  const known = new Set(airports.map((airport) => airport.icao));
  const unplaced = [
    ...new Set(
      shown.flatMap(({ flight }) =>
        flight
          ? [flight.depIcao, flight.arrIcao].filter((icao) => !known.has(icao))
          : [],
      ),
    ),
  ];
  const presences = (["online", "stale", "disconnected"] as const).filter(
    (presence) => shown.some((item) => item.position?.presence === presence),
  );

  return (
    <section className="mt-7" aria-labelledby="operations-map-heading">
      <h2
        id="operations-map-heading"
        className="font-display text-xl font-black text-[#17213d]"
      >
        Today&apos;s flights
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        {formatUtc(generatedAt, {
          year: undefined,
          month: "long",
          hour: undefined,
          minute: undefined,
        }).replace(/Z$/, " UTC")}
        , and every flight that is still active or overdue.
      </p>
      {shown.length ? (
        <figure className="mt-4 border border-slate-200 bg-white">
          <div className="grid lg:grid-cols-[minmax(0,1fr)_20rem]">
            <MapFailure>
              <Canvas
                shown={shown}
                airports={airports}
                highlightedRoute={highlighted}
              />
            </MapFailure>
            <div className="relative border-t border-slate-200 lg:border-l lg:border-t-0">
              <ul
                aria-label="Flights on the map"
                className="max-h-72 divide-y divide-slate-200 overflow-y-auto lg:absolute lg:inset-0 lg:max-h-none"
              >
                {shown.map((item) => (
                  <li key={item.id}>
                    <FlightRow
                      item={item}
                      slug={slug}
                      today={utcDay(generatedAt)}
                      positionsKnown={positions !== null}
                      onHighlight={setHighlighted}
                    />
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <figcaption className="border-t border-slate-200 px-4 py-3 text-xs leading-5 text-slate-600">
            {presences.length ? (
              <span className="mb-1 flex flex-wrap gap-x-5 gap-y-1">
                {presences.map((presence) => (
                  <span key={presence} className="flex items-center gap-1.5">
                    <AircraftSample presence={presence} />
                    {PRESENCE_LEGEND[presence]}
                  </span>
                ))}
              </span>
            ) : null}
            {positionsUnavailable
              ? "Live positions could not be loaded, so no aircraft is drawn. "
              : positions && !presences.length
                ? "No simulator is reporting a position for these flights. "
                : null}
            Lines join the two airports the short way and are not the filed
            route. An aircraft is drawn only where its simulator last reported
            it.
            {unplaced.length
              ? ` Not on the map, position unknown: ${unplaced.join(", ")}.`
              : null}
          </figcaption>
        </figure>
      ) : (
        <p className="mt-4 border border-slate-200 bg-white px-4 py-5 text-sm text-slate-700">
          No flight is planned for today. {nextDeparture(flights)}
        </p>
      )}
    </section>
  );
}

const PRESENCE_LEGEND: Record<LivePosition["presence"], string> = {
  online: "Reported in the last 30 seconds",
  stale: "Last report up to 2 minutes old",
  disconnected: "Signal lost, last reported position",
};

const LANE_LABEL: Record<BoardFlight["boardLane"], string> = {
  overdue: "Overdue",
  accepted: "To schedule",
  briefed: "Scheduled",
  active: "Active",
  completed: "Finished",
};

function FlightRow({
  item: { flight, id, state, position },
  slug,
  today,
  positionsKnown,
  onHighlight,
}: {
  item: MapFlight;
  slug: string;
  today: string;
  positionsKnown: boolean;
  onHighlight: (route: string | null) => void;
}) {
  const highlight = () => onHighlight(flight ? routeKey(flight) : null);
  const clear = () => onHighlight(null);
  return (
    <Link
      href={`/${slug}/dispatch/flights/${id}`}
      onMouseEnter={highlight}
      onMouseLeave={clear}
      onFocus={highlight}
      onBlur={clear}
      className="block px-4 py-2.5 hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--brand-action)]"
    >
      <span className="flex items-center gap-2.5">
        {flight ? <RouteSample state={state} /> : null}
        <span className="font-bold text-[#17213d]">
          {flight?.flightNumber ?? "Assigned flight"}
        </span>
        {flight ? (
          <span className="ml-auto text-sm font-semibold text-slate-700">
            {flight.depIcao} to {flight.arrIcao}
          </span>
        ) : null}
      </span>
      <span className="mt-0.5 flex justify-between gap-3 text-xs text-slate-600">
        <span>
          {flight ? LANE_LABEL[flight.boardLane] : "Not on the board"}
        </span>
        {flight ? (
          <span className="font-mono">
            {timeOn(flight.etd, today)} / {timeOn(flight.eta, today)}
          </span>
        ) : null}
      </span>
      {position ? (
        <span className="mt-1 flex items-center gap-1.5 text-xs text-slate-800">
          <AircraftSample presence={position.presence} />
          {positionText(position, today)}
        </span>
      ) : positionsKnown && state === "active" ? (
        <span className="mt-1 block text-xs text-slate-600">
          No position reported
        </span>
      ) : null}
    </Link>
  );
}

function positionText(position: LivePosition, today: string): string {
  const lastReport = `last report ${timeOn(position.sampleAt, today)}`;
  if (position.presence === "stale") return `Signal late, ${lastReport}`;
  if (position.presence === "disconnected") return `Signal lost, ${lastReport}`;
  return position.phase === "airborne"
    ? `${position.altitudeFeet.toLocaleString("en-GB")} ft, ${position.groundSpeedKnots} kt`
    : `On the ground, ${position.phase.replace("_", " ")}`;
}

/** The time alone for today, with the date for any other day. */
function timeOn(value: string, today: string): string {
  return formatUtc(value, {
    year: undefined,
    ...(utcDay(value) === today ? { month: undefined, day: undefined } : {}),
  });
}

function nextDeparture(flights: BoardFlight[]): string {
  const next = flights
    .filter((flight) => flight.boardLane !== "completed")
    .sort((left, right) => left.etd.localeCompare(right.etd))[0];
  return next
    ? `Next departure: ${next.flightNumber}, ${next.depIcao} to ${next.arrIcao}, ${formatUtc(next.etd, { year: undefined })}.`
    : "Nothing is planned for the next seven days either.";
}
