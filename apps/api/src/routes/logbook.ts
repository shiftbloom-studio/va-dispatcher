import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import type { AppVariables } from "../middleware/auth.js";
import { requireAuth } from "../middleware/auth.js";
import * as logbook from "../domain/flights/logbook.js";
import {
  flightCursorQuerySchema,
  paginationQuerySchema,
} from "../lib/pagination.js";

export const logbookRoutes = new Hono<{ Variables: AppVariables }>();

logbookRoutes.use("/logbook", requireAuth);
logbookRoutes.use("/logbook/*", requireAuth);

const filterSchema = z.object({
  aircraft: z.string().trim().toUpperCase().min(1).max(20).optional(),
  airport: z.string().trim().toUpperCase().length(4).optional(),
  month: z
    .string()
    .regex(/^20\d{2}-(0[1-9]|1[0-2])$/)
    .optional(),
});

logbookRoutes.get("/logbook", zValidator("query", filterSchema), async (c) => {
  const { tenantId, membershipId } = c.get("auth");
  return c.json(
    await logbook.getLogbook({ tenantId, membershipId }, c.req.valid("query")),
  );
});

logbookRoutes.get(
  "/logbook/flights",
  zValidator(
    "query",
    paginationQuerySchema.extend({
      ...filterSchema.shape,
      cursor: flightCursorQuerySchema.optional(),
    }),
  ),
  async (c) => {
    const { tenantId, membershipId } = c.get("auth");
    return c.json(
      await logbook.listLogbookFlights(
        { tenantId, membershipId },
        c.req.valid("query"),
      ),
    );
  },
);
