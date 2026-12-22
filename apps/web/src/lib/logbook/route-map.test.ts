import { describe, expect, it } from "vitest";

import { azimuthal, buildRouteMap, greatCircle } from "@/lib/logbook/route-map";

const copenhagen = { latitude: 55.618, longitude: 12.656 };
const tokyo = { latitude: 35.55, longitude: 139.787 };
const sanFrancisco = { latitude: 37.62, longitude: -122.375 };

describe("logbook route map", () => {
  it("keeps a great circle from the centre straight and true to length", () => {
    const project = azimuthal(copenhagen);
    const points = greatCircle(copenhagen, tokyo).map((p) => project(...p));
    const [x, y] = points.at(-1)!;
    expect(Math.hypot(x, y)).toBeCloseTo(4_703, -2);
    for (const [px, py] of points) {
      expect(Math.abs(px * y - py * x) / Math.hypot(x, y)).toBeLessThan(0.01);
    }
  });

  it("crosses the date line without a jump", () => {
    const project = azimuthal(copenhagen);
    const points = greatCircle(tokyo, sanFrancisco).map((p) => project(...p));
    for (let i = 1; i < points.length; i += 1) {
      const [ax, ay] = points[i - 1]!;
      const [bx, by] = points[i]!;
      expect(Math.hypot(bx - ax, by - ay)).toBeLessThan(300);
    }
  });

  it("draws nothing when no airport has a position", () => {
    const airport = {
      icao: "ZZZZ",
      movements: 1,
      latitude: null,
      longitude: null,
      place: null,
    };
    expect(
      buildRouteMap({ airports: [airport], routes: [] }, 800, 400),
    ).toBeNull();
  });
});
