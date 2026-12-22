"use client";

import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { LogbookMap } from "@/components/logbook-map";
import { PageHeading } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Label, Select } from "@/components/ui/fields";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { apiErrorMessage } from "@/lib/api/http";
import {
  logbookFlightPageSchema,
  logbookSchema,
  type Logbook,
  type LogbookFlight,
} from "@/lib/api/schemas";
import { useApi } from "@/lib/api/use-api";
import { formatUtc } from "@/lib/utc";

const filterNames = ["aircraft", "airport", "month"] as const;
type FilterName = (typeof filterNames)[number];

export function PilotLogbook({ slug }: { slug: string }) {
  const api = useApi();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();

  const filters = new URLSearchParams();
  for (const name of filterNames) {
    const value = search.get(name);
    if (value) filters.set(name, value);
  }
  const query = filters.toString();

  const logbook = useQuery({
    queryKey: [slug, "pilot", "logbook", query],
    queryFn: () => api(`/logbook?${query}`, { schema: logbookSchema }),
    placeholderData: keepPreviousData,
  });
  const flights = useInfiniteQuery({
    queryKey: [slug, "pilot", "logbook", "flights", query],
    initialPageParam: "",
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams(filters);
      params.set("limit", "50");
      if (pageParam) params.set("cursor", pageParam);
      return api(`/logbook/flights?${params}`, {
        schema: logbookFlightPageSchema,
      });
    },
    getNextPageParam: (page) => page.nextCursor,
    placeholderData: keepPreviousData,
  });

  function show(next: URLSearchParams) {
    const value = next.toString();
    router.replace(value ? `${pathname}?${value}` : pathname, {
      scroll: false,
    });
  }

  function setFilter(name: FilterName, value: string) {
    const next = new URLSearchParams(filters);
    if (value) next.set(name, value);
    else next.delete(name);
    show(next);
  }

  const clear = (
    <Button variant="secondary" onClick={() => show(new URLSearchParams())}>
      Clear filters
    </Button>
  );

  if (logbook.isPending) return <LoadingState label="Loading your logbook" />;
  if (logbook.isError) {
    return (
      <>
        <ErrorState
          message={apiErrorMessage(logbook.error)}
          onRetry={() => void logbook.refetch()}
        />
        {query ? <div className="mt-4">{clear}</div> : null}
      </>
    );
  }

  const { data } = logbook;
  const heading = (
    <PageHeading
      title="Logbook"
      description="The flights you have completed with this airline."
    />
  );
  if (data.filters.airports.length === 0) {
    return (
      <>
        {heading}
        <Card>
          <EmptyState
            title="Your logbook is empty"
            detail="Finish your first flight and it is entered here, with its block time and a line on the map."
          />
        </Card>
      </>
    );
  }

  const rows = flights.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <>
      {heading}
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <Filter
          name="aircraft"
          label="Aircraft"
          all="All aircraft"
          value={filters.get("aircraft") ?? ""}
          options={data.filters.aircraftTypes.map((type) => [type, type])}
          onChange={setFilter}
        />
        <Filter
          name="airport"
          label="Airport"
          all="All airports"
          value={filters.get("airport") ?? ""}
          options={data.filters.airports.map((icao) => [icao, icao])}
          onChange={setFilter}
        />
        <Filter
          name="month"
          label="Month (UTC)"
          all="All months"
          value={filters.get("month") ?? ""}
          options={data.filters.months.map((month) => [
            month,
            monthLabel(month),
          ])}
          onChange={setFilter}
        />
        {query ? clear : null}
      </div>

      {data.totals.flights === 0 ? (
        <Card>
          <EmptyState
            title="No flight matches these filters"
            detail="Change one of them, or clear them to see the whole logbook."
          />
        </Card>
      ) : (
        <div
          aria-busy={logbook.isPlaceholderData || flights.isPlaceholderData}
          className="space-y-6"
        >
          <Card className="grid overflow-hidden lg:grid-cols-[minmax(0,1fr)_17rem]">
            <LogbookMap airports={data.airports} routes={data.routes} />
            <Totals data={data} />
          </Card>

          <div className="grid items-start gap-6 2xl:grid-cols-[minmax(0,1fr)_22rem]">
            <Card className="min-w-0">
              <CardHeader title="Flights" />
              {flights.isError && !flights.data ? (
                <div className="p-4">
                  <ErrorState
                    message={apiErrorMessage(flights.error)}
                    onRetry={() => void flights.refetch()}
                  />
                </div>
              ) : flights.isPending ? (
                <LoadingState label="Loading flights" />
              ) : (
                <>
                  <FlightTable slug={slug} rows={rows} totals={data.totals} />
                  {flights.hasNextPage ? (
                    <div className="border-t border-slate-200 p-4">
                      {flights.isFetchNextPageError ? (
                        <p role="alert" className="mb-2 text-sm text-red-700">
                          {apiErrorMessage(flights.error)}
                        </p>
                      ) : null}
                      <Button
                        variant="secondary"
                        disabled={flights.isFetchingNextPage}
                        onClick={() => void flights.fetchNextPage()}
                      >
                        {flights.isFetchingNextPage
                          ? "Loading older flights"
                          : "Show older flights"}
                      </Button>
                    </div>
                  ) : null}
                </>
              )}
            </Card>
            <Card className="min-w-0">
              <CardHeader title="Routes" />
              <RouteTable routes={data.routes} />
            </Card>
          </div>
        </div>
      )}
    </>
  );
}

function Filter({
  name,
  label,
  all,
  value,
  options,
  onChange,
}: {
  name: FilterName;
  label: string;
  all: string;
  value: string;
  options: [value: string, label: string][];
  onChange: (name: FilterName, value: string) => void;
}) {
  const known = !value || options.some(([option]) => option === value);
  return (
    <div className="min-w-36 flex-1 sm:max-w-52">
      <Label htmlFor={`logbook-${name}`}>{label}</Label>
      <Select
        id={`logbook-${name}`}
        value={value}
        onChange={(event) => onChange(name, event.target.value)}
      >
        <option value="">{all}</option>
        {known ? null : <option value={value}>{value}</option>}
        {options.map(([option, text]) => (
          <option key={option} value={option}>
            {text}
          </option>
        ))}
      </Select>
    </div>
  );
}

function Totals({ data }: { data: Logbook }) {
  const { totals } = data;
  const untimed = totals.flights - totals.timedFlights;
  const favourite = data.aircraft[0];
  return (
    <div className="border-t border-slate-200 p-5 lg:border-l lg:border-t-0">
      <p className="font-display text-5xl font-black text-[var(--foreground)]">
        {hours(totals.blockMinutes)}
      </p>
      <p className="mt-1 text-sm text-slate-600">
        hours and minutes, off block to on block
      </p>
      <dl className="mt-6 divide-y divide-slate-200 border-y border-slate-200 text-sm">
        <Total label="Flights" value={count(totals.flights)} />
        <Total label="Airports" value={count(totals.airports)} />
        <Total label="Distance" value={`${count(totals.distanceNm)} nm`} />
        {favourite ? (
          <Total label="Most flown aircraft" value={favourite.type} />
        ) : null}
      </dl>
      {untimed ? (
        <p className="mt-4 text-sm leading-6 text-slate-600">
          {untimed === 1
            ? "1 flight has no recorded block time and adds no hours."
            : `${count(untimed)} flights have no recorded block time and add no hours.`}
        </p>
      ) : null}
    </div>
  );
}

function Total({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="text-slate-600">{label}</dt>
      <dd className="font-bold text-slate-950">{value}</dd>
    </div>
  );
}

function FlightTable({
  slug,
  rows,
  totals,
}: {
  slug: string;
  rows: LogbookFlight[];
  totals: Logbook["totals"];
}) {
  return (
    <div
      className="overflow-x-auto"
      tabIndex={0}
      role="region"
      aria-label="Flights"
    >
      <table className="w-full whitespace-nowrap text-left text-sm">
        <thead className="border-b border-slate-300 text-slate-600">
          <tr>
            <th className="pl-3 pr-1.5 sm:px-5 py-2.5 font-semibold">Date</th>
            <th className="px-1.5 sm:px-3 py-2.5 font-semibold">Flight</th>
            <th className="px-1.5 sm:px-3 py-2.5 font-semibold">From</th>
            <th className="px-1.5 sm:px-3 py-2.5 font-semibold">To</th>
            <th className="hidden sm:table-cell px-1.5 sm:px-3 py-2.5 font-semibold">
              Aircraft
            </th>
            <th className="hidden sm:table-cell px-1.5 sm:px-3 py-2.5 font-semibold">
              Off block
            </th>
            <th className="hidden sm:table-cell px-1.5 sm:px-3 py-2.5 font-semibold">
              On block
            </th>
            <th className="hidden sm:table-cell px-1.5 sm:px-3 py-2.5 text-right font-semibold">
              Distance
            </th>
            <th className="pl-1.5 pr-3 sm:px-5 py-2.5 text-right font-semibold">
              Block
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {rows.map((flight) => (
            <tr key={flight.id} className="hover:bg-slate-50">
              <td className="pl-3 pr-1.5 sm:px-5 py-2.5">{day(flight.etd)}</td>
              <td className="px-1.5 sm:px-3 py-2.5">
                <Link
                  href={`/${slug}/portal/flights/${flight.id}`}
                  prefetch={false}
                  className="font-bold text-[var(--brand-action)] underline-offset-2 hover:underline"
                >
                  {flight.flightNumber}
                </Link>
              </td>
              <td className="px-1.5 sm:px-3 py-2.5">{flight.depIcao}</td>
              <td className="px-1.5 sm:px-3 py-2.5">{flight.arrIcao}</td>
              <td className="hidden sm:table-cell px-1.5 sm:px-3 py-2.5">
                {flight.aircraftType ?? "–"}
              </td>
              <td className="hidden sm:table-cell px-1.5 sm:px-3 py-2.5">
                {time(flight.outAt)}
              </td>
              <td className="hidden sm:table-cell px-1.5 sm:px-3 py-2.5">
                {time(flight.inAt)}
              </td>
              <td className="hidden sm:table-cell px-1.5 sm:px-3 py-2.5 text-right">
                {flight.distanceNm === null
                  ? "–"
                  : `${count(flight.distanceNm)} nm`}
              </td>
              <td className="pl-1.5 pr-3 sm:px-5 py-2.5 text-right font-bold">
                {flight.blockMinutes === null
                  ? "–"
                  : hours(flight.blockMinutes)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t-2 border-slate-900 font-bold text-slate-950">
          <tr>
            <th scope="row" colSpan={4} className="pl-3 pr-1.5 sm:px-5 py-3">
              Total of {count(totals.flights)}{" "}
              {totals.flights === 1 ? "flight" : "flights"}
            </th>
            <td colSpan={3} className="hidden sm:table-cell" />
            <td className="hidden sm:table-cell px-1.5 sm:px-3 py-3 text-right">
              {count(totals.distanceNm)} nm
            </td>
            <td className="pl-1.5 pr-3 sm:px-5 py-3 text-right">
              {hours(totals.blockMinutes)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function RouteTable({ routes }: { routes: Logbook["routes"] }) {
  return (
    <div
      className="max-h-[36rem] overflow-auto"
      tabIndex={0}
      role="region"
      aria-label="Routes"
    >
      <table className="w-full whitespace-nowrap text-left text-sm">
        <thead className="border-b border-slate-300 text-slate-600">
          <tr>
            <th className="px-5 py-2.5 font-semibold">Route</th>
            <th className="px-3 py-2.5 text-right font-semibold">Flown</th>
            <th className="px-5 py-2.5 text-right font-semibold">Block</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {routes.map((route) => (
            <tr key={`${route.depIcao}-${route.arrIcao}`}>
              <td className="px-5 py-2.5">
                {route.depIcao} – {route.arrIcao}
              </td>
              <td className="px-3 py-2.5 text-right">{count(route.flights)}</td>
              <td className="px-5 py-2.5 text-right">
                {route.blockMinutes ? hours(route.blockMinutes) : "–"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function count(value: number): string {
  return value.toLocaleString("en-GB");
}

/** Logbook notation: 71:05 is 71 hours and 5 minutes. */
function hours(minutes: number): string {
  return `${count(Math.floor(minutes / 60))}:${String(minutes % 60).padStart(2, "0")}`;
}

function day(value: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    year: "2-digit",
  }).format(new Date(value));
}

function time(value: string | null): string {
  if (!value) return "–";
  return formatUtc(value, {
    year: undefined,
    month: undefined,
    day: undefined,
  });
}

function monthLabel(month: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(new Date(`${month}-01T00:00:00Z`));
}
