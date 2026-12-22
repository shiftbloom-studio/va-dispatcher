import type { Logbook } from "@/lib/api/schemas";
import { LAND_LINES } from "@/lib/logbook/land";

/**
 * An azimuthal equidistant map centred on the pilot's most used airport.
 * Great circles from the centre are straight lines and distances from it are
 * true, so range rings are circles. It also has no edge at the date line.
 */

export type Position = { latitude: number; longitude: number };
export type Point = [x: number, y: number];
export type Projection = (longitude: number, latitude: number) => Point;

const EARTH_RADIUS_NM = 3440.065;
const RAD = Math.PI / 180;
const ARC_STEPS = 48;
const MIN_SPAN_NM = 700;
const RING_STEPS = [100, 250, 500, 1_000, 2_000, 5_000];

export type Label = { x: number; y: number; anchor: "start" | "end" };

export type RouteMap = {
  land: string;
  /** Radii on screen. */
  rings: number[];
  center: Point;
  routes: { key: string; path: string; label: string; width: number }[];
  airports: {
    icao: string;
    at: Point;
    title: string;
    label: Label | null;
  }[];
  centerAirport: { icao: string; place: string | null };
  ringStepNm: number;
  unplaced: string[];
};

/** Projects to nautical miles from the centre, x to the right and y down. */
export function azimuthal(center: Position): Projection {
  const sin0 = Math.sin(center.latitude * RAD);
  const cos0 = Math.cos(center.latitude * RAD);
  return (longitude, latitude) => {
    const sin = Math.sin(latitude * RAD);
    const cos = Math.cos(latitude * RAD);
    const delta = (longitude - center.longitude) * RAD;
    const x = cos * Math.sin(delta);
    const y = cos0 * sin - sin0 * cos * Math.cos(delta);
    const z = sin0 * sin + cos0 * cos * Math.cos(delta);
    const length = Math.hypot(x, y);
    if (length < 1e-12) return [0, 0];
    const distance = Math.atan2(length, z) * EARTH_RADIUS_NM;
    return [(x / length) * distance, (-y / length) * distance];
  };
}

/** Points along the great circle as [longitude, latitude]. */
export function greatCircle(from: Position, to: Position): Point[] {
  const vector = ({ latitude, longitude }: Position) => [
    Math.cos(latitude * RAD) * Math.cos(longitude * RAD),
    Math.cos(latitude * RAD) * Math.sin(longitude * RAD),
    Math.sin(latitude * RAD),
  ];
  const a = vector(from);
  const b = vector(to);
  const angle = Math.acos(
    Math.max(-1, Math.min(1, a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!)),
  );
  if (angle < 1e-9) return [];
  return Array.from({ length: ARC_STEPS + 1 }, (_, step) => {
    const t = step / ARC_STEPS;
    const p = Math.sin((1 - t) * angle);
    const q = Math.sin(t * angle);
    const [x, y, z] = a.map((value, axis) => p * value + q * b[axis]!) as [
      number,
      number,
      number,
    ];
    return [Math.atan2(y, x) / RAD, Math.atan2(z, Math.hypot(x, y)) / RAD];
  });
}

export function buildRouteMap(
  { airports, routes }: Pick<Logbook, "airports" | "routes">,
  width: number,
  height: number,
): RouteMap | null {
  const placed = airports.flatMap((airport) =>
    airport.latitude === null || airport.longitude === null
      ? []
      : [
          {
            ...airport,
            latitude: airport.latitude,
            longitude: airport.longitude,
          },
        ],
  );
  const home = placed[0];
  if (!home) return null;

  const project = azimuthal(home);
  const byIcao = new Map(placed.map((airport) => [airport.icao, airport]));
  const arcs = joinDirections(routes).flatMap((route) => {
    const from = byIcao.get(route.a);
    const to = byIcao.get(route.b);
    if (!from || !to) return [];
    const points = greatCircle(from, to).map((point) => project(...point));
    return points.length ? [{ ...route, points }] : [];
  });

  const view = fitView(
    [
      ...placed.map((airport) => project(airport.longitude, airport.latitude)),
      ...arcs.flatMap((arc) => arc.points),
    ],
    width,
    height,
  );
  const spots = placed.map((airport) => ({
    airport,
    at: view.toScreen(project(airport.longitude, airport.latitude)),
  }));
  const labels = placeLabels(
    spots.map((spot) => ({ at: spot.at, width: 36, gap: 8 })),
    width,
    height,
  );
  const ringStepNm =
    RING_STEPS.find((step) => step * view.scale >= 90) ?? RING_STEPS.at(-1)!;

  return {
    land: landPath(home, project, view.toScreen, width, height),
    center: view.toScreen([0, 0]),
    rings: Array.from(
      { length: Math.min(12, Math.floor(10_800 / ringStepNm)) },
      (_, index) => ringStepNm * (index + 1) * view.scale,
    ),
    routes: arcs
      .map((arc) => ({
        key: `${arc.a}-${arc.b}`,
        path: `M${arc.points.map((point) => pair(view.toScreen(point))).join("L")}`,
        label: `${arc.a} – ${arc.b}, ${arc.flights} ${arc.flights === 1 ? "flight" : "flights"}`,
        width: Math.min(7, 1.25 + Math.log2(arc.flights)),
      }))
      // Thin lines last, so a busy route never hides a rare one.
      .sort((left, right) => right.width - left.width),
    airports: spots.map(({ airport, at }, index) => ({
      icao: airport.icao,
      at,
      title: airport.place ? `${airport.icao} ${airport.place}` : airport.icao,
      label: labels[index] ?? null,
    })),
    centerAirport: { icao: home.icao, place: home.place },
    ringStepNm,
    unplaced: airports
      .filter((airport) => !byIcao.has(airport.icao))
      .map((airport) => airport.icao),
  };
}

/** Out and back share one line on the map. */
function joinDirections(routes: Logbook["routes"]) {
  const joined = new Map<string, { a: string; b: string; flights: number }>();
  for (const { depIcao, arrIcao, flights } of routes) {
    const [a, b] = [depIcao, arrIcao].sort() as [string, string];
    const key = `${a}-${b}`;
    joined.set(key, {
      a,
      b,
      flights: (joined.get(key)?.flights ?? 0) + flights,
    });
  }
  return [...joined.values()];
}

export function fitView(points: Point[], width: number, height: number) {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const padding = Math.min(48, width * 0.1);
  const scale = Math.min(
    (width - 2 * padding) / Math.max(right - left, 1),
    (height - 2 * padding) / Math.max(bottom - top, 1),
    width / MIN_SPAN_NM,
  );
  const middle = [(left + right) / 2, (top + bottom) / 2] as const;
  return {
    scale,
    toScreen: ([x, y]: Point): Point => [
      width / 2 + (x - middle[0]) * scale,
      height / 2 + (y - middle[1]) * scale,
    ],
  };
}

let landRings: Point[][] | null = null;

function readLand(): Point[][] {
  landRings ??= LAND_LINES.trim()
    .split("\n")
    .map((line) => {
      const steps = line.split(" ").map(Number);
      const ring: Point[] = [];
      let [x, y] = [0, 0];
      for (let index = 0; index < steps.length; index += 2) {
        x += steps[index]!;
        y += steps[index + 1]!;
        ring.push([x / 100, y / 100]);
      }
      return ring;
    });
  return landRings;
}

/** One path for an even-odd fill. */
export function landPath(
  center: Position,
  project: Projection,
  toScreen: (point: Point) => Point,
  width: number,
  height: number,
): string {
  const antipode: Point = [
    center.longitude > 0 ? center.longitude - 180 : center.longitude + 180,
    -center.latitude,
  ];
  let path = "";
  for (const ring of readLand()) {
    const points = ring.map((point) => toScreen(project(...point)));
    if (contains(ring, antipode)) {
      // The far side of the globe is the rim of this map, so land around the
      // antipode lies outside its own outline. A frame turns the fill round.
      const far = 1e6;
      path += `M${-far} ${-far}H${far}V${far}H${-far}Z`;
    } else if (
      points.every(([x]) => x < 0) ||
      points.every(([x]) => x > width) ||
      points.every(([, y]) => y < 0) ||
      points.every(([, y]) => y > height)
    ) {
      continue;
    }
    path += `M${points.map(pair).join("L")}Z`;
  }
  return path;
}

function contains(ring: Point[], [x, y]: Point): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [ax, ay] = ring[i]!;
    const [bx, by] = ring[j]!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) {
      inside = !inside;
    }
  }
  return inside;
}

/** Most important spots first; a label that would cover another one is left out. */
export function placeLabels(
  spots: { at: Point; width: number; gap: number }[],
  width: number,
  height: number,
): (Label | null)[] {
  const h = 14;
  const boxes: [left: number, top: number, width: number][] = [];
  return spots.map(({ at: [x, y], width: w, gap }) => {
    for (const [left, baseline, anchor] of [
      [x + gap, y + 4, "start"],
      [x - gap - w, y + 4, "end"],
      [x + 4, y - gap, "start"],
      [x + 4, y + gap + 9, "start"],
    ] as const) {
      const top = baseline - 11;
      const free =
        left >= 0 &&
        left + w <= width &&
        top >= 0 &&
        top + h <= height &&
        boxes.every(
          ([otherLeft, otherTop, otherWidth]) =>
            left >= otherLeft + otherWidth ||
            otherLeft >= left + w ||
            Math.abs(otherTop - top) >= h,
        ) &&
        spots.every(
          ({ at: [sx, sy] }) =>
            (sx === x && sy === y) ||
            sx < left - 3 ||
            sx > left + w + 3 ||
            sy < top - 3 ||
            sy > top + h + 3,
        );
      if (free) {
        boxes.push([left, top, w]);
        return {
          x: anchor === "end" ? left + w : left,
          y: baseline,
          anchor,
        };
      }
    }
    return null;
  });
}

export function pair([x, y]: Point): string {
  return `${x.toFixed(1)} ${y.toFixed(1)}`;
}
