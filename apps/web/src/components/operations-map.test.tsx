import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { OperationsMap } from "@/components/operations-map";

vi.mock("@/components/operations-map-canvas", () => ({
  default: () => {
    throw new Error("The map file did not load");
  },
}));

afterEach(() => vi.restoreAllMocks());

it("keeps the flight list and the page around it when the map fails", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  render(
    <>
      <p>Flight flow</p>
      <OperationsMap
        slug="vsas"
        flights={[
          {
            id: "flight-1",
            flightNumber: "SK900",
            depIcao: "EKCH",
            arrIcao: "ENGM",
            etd: "2026-08-12T14:00:00.000Z",
            eta: "2026-08-12T15:10:00.000Z",
            aircraftType: "A320",
            status: "active",
            boardLane: "active",
            pilotMembershipId: null,
            dispatcherNotes: null,
            assignmentRevision: 1,
            assignmentConfirmedRevision: 1,
            assignmentConfirmedAt: null,
            assignmentConfirmationRequired: false,
            latestReleaseRevision: null,
            outAt: null,
            inAt: null,
          },
        ]}
        airports={[]}
        positions={[]}
        positionsUnavailable={false}
        generatedAt="2026-08-12T12:00:00.000Z"
      />
    </>,
  );

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "The map could not be drawn",
  );
  expect(screen.getByText("Flight flow")).toBeVisible();
  expect(screen.getByRole("link", { name: /SK900/ })).toBeVisible();
});
