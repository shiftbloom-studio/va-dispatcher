import { AIRPORT_LINES } from "../../data/airports.js";

export type Airport = {
  icao: string;
  latitude: number;
  longitude: number;
  place: string;
};

const EARTH_RADIUS_NM = 3440.065;

/** Searches the bundled text, so the full list is never parsed. */
export function findAirport(icao: string): Airport | null {
  if (!/^[A-Z]{4}$/.test(icao)) return null;
  const start = AIRPORT_LINES.indexOf(`\n${icao}|`) + 1;
  if (start === 0) return null;
  const [, latitude, longitude, place] = AIRPORT_LINES.slice(
    start,
    AIRPORT_LINES.indexOf("\n", start),
  ).split("|");
  return {
    icao,
    latitude: Number(latitude),
    longitude: Number(longitude),
    place: place!,
  };
}

/** Known airports of these flights, each once. Unknown codes are left out. */
export function airportsOfFlights(
  flights: { depIcao: string; arrIcao: string }[],
): Airport[] {
  const codes = new Set(
    flights.flatMap((flight) => [flight.depIcao, flight.arrIcao]),
  );
  return [...codes].flatMap((icao) => findAirport(icao) ?? []);
}

/** Great-circle distance in nautical miles. */
export function distanceNm(from: Airport, to: Airport): number {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((to.latitude - from.latitude) * rad) / 2) ** 2 +
    Math.cos(from.latitude * rad) *
      Math.cos(to.latitude * rad) *
      Math.sin(((to.longitude - from.longitude) * rad) / 2) ** 2;
  return Math.round(2 * EARTH_RADIUS_NM * Math.asin(Math.min(1, Math.sqrt(a))));
}
