"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import type { Logbook } from "@/lib/api/schemas";
import { buildRouteMap } from "@/lib/logbook/route-map";

export function LogbookMap({
  airports,
  routes,
}: Pick<Logbook, "airports" | "routes">) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(960);
  useEffect(() => {
    if (!frame.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry?.contentRect.width) {
        setWidth(Math.round(entry.contentRect.width));
      }
    });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);

  const height = Math.round(Math.min(620, Math.max(300, width * 0.56)));
  const map = useMemo(
    () => buildRouteMap({ airports, routes }, width, height),
    [airports, routes, width, height],
  );

  return (
    <figure className="min-w-0">
      <div ref={frame} className="overflow-hidden bg-[#d7e2ec]">
        {map ? (
          <svg
            role="img"
            aria-label={`Map of ${map.routes.length} flown ${map.routes.length === 1 ? "route" : "routes"} between ${map.airports.length} airports. The same routes are listed below.`}
            viewBox={`0 0 ${width} ${height}`}
            className="block h-auto w-full"
          >
            <path d={map.land} fill="#f8fafc" fillRule="evenodd" />
            <g fill="none" stroke="#64748b" strokeOpacity={0.35}>
              {map.rings.map((ring) => (
                <circle
                  key={ring}
                  cx={map.center[0]}
                  cy={map.center[1]}
                  r={ring}
                  strokeDasharray="2 4"
                />
              ))}
            </g>
            <g
              fill="none"
              stroke="var(--brand-action)"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {map.routes.map((route) => (
                <g key={route.key} className="group">
                  <title>{route.label}</title>
                  <path d={route.path} stroke="transparent" strokeWidth={14} />
                  <path
                    d={route.path}
                    strokeWidth={route.width}
                    className="opacity-75 group-hover:stroke-[var(--foreground)] group-hover:opacity-100"
                  />
                </g>
              ))}
            </g>
            {map.airports.map((airport) => (
              <g key={airport.icao} fill="var(--foreground)">
                <title>{airport.title}</title>
                <circle
                  cx={airport.at[0]}
                  cy={airport.at[1]}
                  r={4}
                  stroke="#ffffff"
                  strokeWidth={1.5}
                />
                {airport.label ? (
                  <text
                    x={airport.label.x}
                    y={airport.label.y}
                    textAnchor={airport.label.anchor}
                    fontSize={12}
                    fontWeight={700}
                    stroke="#f8fafc"
                    strokeWidth={3}
                    paintOrder="stroke"
                  >
                    {airport.icao}
                  </text>
                ) : null}
              </g>
            ))}
          </svg>
        ) : (
          <p className="grid min-h-60 place-items-center px-6 text-center text-sm text-slate-700">
            None of these airport codes has a known position, so there is
            nothing to draw.
          </p>
        )}
      </div>
      <figcaption className="px-5 py-3 text-xs leading-5 text-slate-600">
        {map ? (
          <>
            Centred on {map.centerAirport.icao}
            {map.centerAirport.place ? ` ${map.centerAirport.place}` : ""}, one
            ring every {map.ringStepNm.toLocaleString("en-GB")} nm. Thicker
            lines were flown more often.{" "}
          </>
        ) : null}
        {map?.unplaced.length ? (
          <>Not on the map, position unknown: {map.unplaced.join(", ")}. </>
        ) : null}
        Airports from{" "}
        <a
          href="https://ourairports.com/data/"
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-2"
        >
          OurAirports
        </a>
        , land from{" "}
        <a
          href="https://www.naturalearthdata.com/"
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-2"
        >
          Natural Earth
        </a>
        .
      </figcaption>
    </figure>
  );
}
