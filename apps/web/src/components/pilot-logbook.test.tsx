import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PilotLogbook } from "@/components/pilot-logbook";
import { TestQueryProvider } from "@/test/test-query-provider";

const apiMock = vi.fn();
vi.mock("@/lib/api/use-api", () => ({ useApi: () => apiMock }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/vsas/portal/logbook",
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams("airport=EKCH&other=1"),
}));

const logbook = {
  filters: {
    aircraftTypes: ["A320"],
    airports: ["EKCH", "ENGM", "ZZZZ"],
    months: ["2026-09"],
  },
  totals: {
    flights: 2,
    timedFlights: 1,
    blockMinutes: 75,
    distanceNm: 279,
    airports: 3,
  },
  aircraft: [{ type: "A320", flights: 2, blockMinutes: 75 }],
  routes: [
    {
      depIcao: "EKCH",
      arrIcao: "ENGM",
      flights: 1,
      blockMinutes: 75,
      distanceNm: 279,
    },
    {
      depIcao: "EKCH",
      arrIcao: "ZZZZ",
      flights: 1,
      blockMinutes: 0,
      distanceNm: null,
    },
  ],
  airports: [
    {
      icao: "EKCH",
      movements: 2,
      latitude: 55.618,
      longitude: 12.656,
      place: "Copenhagen",
    },
    {
      icao: "ENGM",
      movements: 1,
      latitude: 60.194,
      longitude: 11.1,
      place: "Oslo",
    },
    {
      icao: "ZZZZ",
      movements: 1,
      latitude: null,
      longitude: null,
      place: null,
    },
  ],
};

function renderLogbook() {
  render(
    <TestQueryProvider>
      <PilotLogbook slug="vsas" />
    </TestQueryProvider>,
  );
}

describe("pilot logbook", () => {
  beforeEach(() => {
    apiMock.mockReset();
  });

  it("shows totals and routes, and names what is missing", async () => {
    apiMock.mockImplementation((path: string) =>
      Promise.resolve(
        path.startsWith("/logbook/flights")
          ? { items: [], nextCursor: null }
          : logbook,
      ),
    );
    renderLogbook();

    expect(
      await screen.findByRole("img", { name: /Map of 1 flown route/ }),
    ).toBeInTheDocument();
    expect(screen.getByText(/adds no hours/)).toHaveTextContent("1 flight");
    expect(screen.getByText(/position unknown: ZZZZ/)).toBeInTheDocument();
    const routes = screen.getByRole("region", { name: "Routes" });
    expect(within(routes).getByText("EKCH – ENGM")).toBeInTheDocument();
    expect(apiMock).toHaveBeenCalledWith(
      "/logbook?airport=EKCH",
      expect.anything(),
    );
  });

  it("does not present a failed load as an empty logbook", async () => {
    apiMock.mockRejectedValue(new Error("Service unavailable"));
    renderLogbook();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Service unavailable",
    );
    expect(screen.queryByText("Your logbook is empty")).toBeNull();
  });
});
