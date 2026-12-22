import type { LivePosition } from "@/lib/api/schemas";
import type { RouteState } from "@/lib/operations-map";

export const PLANE =
  "M0-10C1.2-10 1.6-8.4 1.6-7V-3.4L10 2V4.2L1.6 1.8V6L4.2 8.2V9.8L0 8.6L-4.2 9.8V8.2L-1.6 6V1.8L-10 4.2V2L-1.6-3.4V-7C-1.6-8.4-1.2-10 0-10Z";

export const LINES: Record<RouteState, React.SVGProps<SVGPathElement>> = {
  active: { stroke: "var(--brand-action)", strokeWidth: 2.75 },
  overdue: { stroke: "#b45309", strokeWidth: 2, strokeDasharray: "7 5" },
  planned: {
    stroke: "var(--foreground)",
    strokeWidth: 1.5,
    strokeDasharray: "7 5",
  },
  finished: { stroke: "#64748b", strokeWidth: 1.25 },
};

export const AIRCRAFT: Record<
  LivePosition["presence"],
  React.SVGProps<SVGPathElement>
> = {
  online: { fill: "var(--foreground)", stroke: "#ffffff", strokeWidth: 1.25 },
  stale: { fill: "#fde68a", stroke: "#92400e", strokeWidth: 1.5 },
  disconnected: {
    fill: "#ffffff",
    stroke: "#475569",
    strokeWidth: 1.25,
    strokeDasharray: "2 1.5",
  },
};

export function RouteSample({ state }: { state: RouteState }) {
  return (
    <svg aria-hidden viewBox="0 0 26 6" className="h-1.5 w-[26px] shrink-0">
      <path d="M0 3H26" {...LINES[state]} />
    </svg>
  );
}

export function AircraftSample({
  presence,
}: {
  presence: LivePosition["presence"];
}) {
  return (
    <svg aria-hidden viewBox="-12 -12 24 24" className="size-4 shrink-0">
      <path d={PLANE} {...AIRCRAFT[presence]} />
    </svg>
  );
}
