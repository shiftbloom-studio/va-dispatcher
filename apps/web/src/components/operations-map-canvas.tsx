"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { AIRCRAFT, LINES, PLANE } from "@/components/operations-map-samples";
import type { BoardAirport } from "@/lib/api/schemas";
import { buildOperationsMap, type MapFlight } from "@/lib/operations-map";

export default function OperationsMapCanvas({
  shown,
  airports,
  highlightedRoute,
}: {
  shown: MapFlight[];
  airports: BoardAirport[];
  highlightedRoute: string | null;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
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

  const height = Math.round(Math.min(460, Math.max(260, width * 0.52)));
  const map = useMemo(
    () => buildOperationsMap(shown, airports, width, height),
    [shown, airports, width, height],
  );

  return (
    <div ref={frame} className="overflow-hidden bg-[#d7e2ec]">
      {map ? (
        <svg
          role="img"
          aria-label={`Map with ${map.routes.length} ${map.routes.length === 1 ? "route" : "routes"} and ${map.aircraft.length} reported aircraft. The same flights are in the list next to it.`}
          viewBox={`0 0 ${width} ${height}`}
          className="block h-auto w-full"
        >
          <path d={map.land} fill="#f8fafc" fillRule="evenodd" />
          <g fill="none" strokeLinejoin="round">
            {map.routes.map((route) => (
              <g key={route.key} data-route={route.state}>
                <title>{route.label}</title>
                <path d={route.path} stroke="transparent" strokeWidth={14} />
                {route.key === highlightedRoute ? (
                  <path
                    d={route.path}
                    stroke="var(--brand)"
                    strokeOpacity={0.3}
                    strokeWidth={10}
                    strokeLinecap="round"
                  />
                ) : null}
                <path d={route.path} {...LINES[route.state]} />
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
              <MapLabel label={airport.label} text={airport.icao} />
            </g>
          ))}
          {map.aircraft.map((item) => (
            <g key={item.id} data-aircraft={item.presence}>
              <title>{item.name || "Assigned flight"}</title>
              <path
                d={PLANE}
                transform={`translate(${item.at[0].toFixed(1)} ${item.at[1].toFixed(1)}) rotate(${item.rotation.toFixed(0)})`}
                {...AIRCRAFT[item.presence]}
              />
              <MapLabel label={item.label} text={item.name} />
            </g>
          ))}
        </svg>
      ) : (
        <p className="grid min-h-64 place-items-center px-6 text-center text-sm text-slate-700">
          None of these airport codes has a known position, so there is nothing
          to draw.
        </p>
      )}
    </div>
  );
}

function MapLabel({
  label,
  text,
}: {
  label: { x: number; y: number; anchor: "start" | "end" } | null;
  text: string;
}) {
  return label ? (
    <text
      x={label.x}
      y={label.y}
      textAnchor={label.anchor}
      fill="var(--foreground)"
      fontSize={12}
      fontWeight={700}
      stroke="#f8fafc"
      strokeWidth={3}
      paintOrder="stroke"
    >
      {text}
    </text>
  ) : null;
}
