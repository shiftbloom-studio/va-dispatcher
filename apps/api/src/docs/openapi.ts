type OpenApiObject = Record<string, unknown>;

const schemaRef = (name: string): OpenApiObject => ({
  $ref: `#/components/schemas/${name}`,
});

const responseRef = (name: string): OpenApiObject => ({
  $ref: `#/components/responses/${name}`,
});

const jsonResponse = (
  description: string,
  schema: OpenApiObject,
): OpenApiObject => ({
  description,
  content: {
    "application/json": { schema },
  },
});

const jsonRequest = (
  schema: OpenApiObject,
  description?: string,
): OpenApiObject => ({
  required: true,
  ...(description ? { description } : {}),
  content: {
    "application/json": { schema },
  },
});

const optionalJsonRequest = (
  schema: OpenApiObject,
  description: string,
): OpenApiObject => ({
  required: false,
  description,
  content: {
    "application/json": { schema },
  },
});

const pathParameter = (name: string, description: string): OpenApiObject => ({
  name,
  in: "path",
  required: true,
  description,
  schema: schemaRef("Uuid"),
});

const queryParameter = (
  name: string,
  description: string,
  schema: OpenApiObject,
): OpenApiObject => ({
  name,
  in: "query",
  required: false,
  description,
  schema,
});

const requiredQueryParameter = (
  name: string,
  description: string,
  schema: OpenApiObject,
): OpenApiObject => ({
  name,
  in: "query",
  required: true,
  description,
  schema,
});

const requiredHeaderParameter = (
  name: string,
  description: string,
  schema: OpenApiObject,
): OpenApiObject => ({
  name,
  in: "header",
  required: true,
  description,
  schema,
});

const paginationParameters = [
  queryParameter(
    "cursor",
    "Opaque cursor returned as nextCursor by the previous page.",
    { type: "string" },
  ),
  queryParameter("limit", "Maximum number of items to return.", {
    type: "integer",
    minimum: 1,
    maximum: 100,
    default: 25,
  }),
];

const flightPaginationParameters = [
  queryParameter(
    "cursor",
    "Opaque, versioned continuation token returned as nextCursor by this operation. Pass it unchanged with the same filters; cursors from older versions or other resource lists are rejected.",
    { type: "string" },
  ),
  paginationParameters[1],
];

const logbookFilterParameters = [
  queryParameter("aircraft", "Aircraft type.", {
    type: "string",
    maxLength: 20,
  }),
  queryParameter("airport", "Departure or arrival ICAO code.", {
    type: "string",
    minLength: 4,
    maxLength: 4,
  }),
  queryParameter("month", "UTC month of the scheduled departure.", {
    type: "string",
    example: "2026-09",
  }),
];

const authenticatedErrors = {
  "400": responseRef("BadRequest"),
  "401": responseRef("Unauthorized"),
  "403": responseRef("Forbidden"),
  "500": responseRef("InternalError"),
  "503": responseRef("ServiceUnavailable"),
};

const resourceErrors = {
  ...authenticatedErrors,
  "404": responseRef("NotFound"),
};

const mutationErrors = {
  ...resourceErrors,
  "409": responseRef("Conflict"),
};

const acarsMutationErrors = {
  ...mutationErrors,
  "422": responseRef("UnprocessableEntity"),
};

const bearerOrDevSecurity = [
  { bearerAuth: [] },
  { devUserId: [], devOrgId: [], devRole: [] },
];

const cronSecurity = [{ cronBearerAuth: [] }];
const simulatorDeviceSecurity = [{ simulatorDeviceBearerAuth: [] }];

function adminPrivacyOperation(
  summary: string,
  operationId: string,
  options?: {
    parameters?: OpenApiObject[];
    requestBody?: OpenApiObject;
  },
): OpenApiObject {
  return {
    tags: ["Privacy"],
    operationId,
    summary,
    description:
      "Requires an active application administrator. Tenant and actor identity come from the authenticated context. Responses are private and no-store.",
    "x-required-role": "admin",
    ...(options?.parameters ? { parameters: options.parameters } : {}),
    ...(options?.requestBody ? { requestBody: options.requestBody } : {}),
    responses: {
      "200": jsonResponse("Privacy workflow result.", {
        type: "object",
        additionalProperties: true,
      }),
      "201": jsonResponse("Privacy workflow created.", {
        type: "object",
        additionalProperties: true,
      }),
      "202": jsonResponse("Privacy work queued.", {
        type: "object",
        additionalProperties: true,
      }),
      ...mutationErrors,
    },
  };
}

function adminPrivacyGet(
  summary: string,
  operationId: string,
  options?: Parameters<typeof adminPrivacyOperation>[2],
): OpenApiObject {
  return { get: adminPrivacyOperation(summary, operationId, options) };
}

function adminPrivacyPost(
  summary: string,
  operationId: string,
  options?: Parameters<typeof adminPrivacyOperation>[2],
): OpenApiObject {
  return { post: adminPrivacyOperation(summary, operationId, options) };
}

function cronPath(
  summary: string,
  description: string,
  operationPrefix: string,
): OpenApiObject {
  const operation = (method: "Get" | "Post") => ({
    tags: ["Internal"],
    operationId: `${operationPrefix}${method}`,
    summary,
    description,
    security: cronSecurity,
    responses: {
      "200": jsonResponse("Bounded lifecycle result.", {
        type: "object",
        additionalProperties: true,
      }),
      "401": responseRef("Unauthorized"),
      "500": responseRef("InternalError"),
      "503": responseRef("ServiceUnavailable"),
    },
  });
  return { get: operation("Get"), post: operation("Post") };
}

const schemas = {
  Uuid: {
    type: "string",
    format: "uuid",
  },
  NullableUuid: {
    type: "string",
    format: "uuid",
    nullable: true,
  },
  DateTime: {
    type: "string",
    format: "date-time",
  },
  NullableDateTime: {
    type: "string",
    format: "date-time",
    nullable: true,
  },
  NullableString: {
    type: "string",
    nullable: true,
  },
  ArbitraryObject: {
    type: "object",
    additionalProperties: true,
  },
  PrivacyDeleteRetentionClass: {
    type: "object",
    additionalProperties: false,
    required: ["retentionDays", "action"],
    properties: {
      retentionDays: { type: "integer", minimum: 1, maximum: 36_500 },
      action: { type: "string", enum: ["delete"] },
    },
  },
  PrivacyAnonymizeRetentionClass: {
    type: "object",
    additionalProperties: false,
    required: ["retentionDays", "action"],
    properties: {
      retentionDays: { type: "integer", minimum: 1, maximum: 36_500 },
      action: { type: "string", enum: ["anonymize"] },
    },
  },
  PrivacyExternalRetentionClass: {
    type: "object",
    additionalProperties: false,
    required: ["retentionDays", "action"],
    properties: {
      retentionDays: { type: "integer", minimum: 1, maximum: 36_500 },
      action: { type: "string", enum: ["external"] },
    },
  },
  PrivacyRetentionPolicyConfig: {
    type: "object",
    additionalProperties: false,
    required: ["classes"],
    properties: {
      classes: {
        type: "object",
        additionalProperties: false,
        required: [
          "memberships",
          "scheduleRequests",
          "flights",
          "telemetry",
          "simbrief",
          "acars",
          "oauth",
          "audit",
          "logs",
          "backups",
        ],
        properties: {
          memberships: schemaRef("PrivacyAnonymizeRetentionClass"),
          scheduleRequests: schemaRef("PrivacyDeleteRetentionClass"),
          flights: schemaRef("PrivacyDeleteRetentionClass"),
          telemetry: schemaRef("PrivacyDeleteRetentionClass"),
          simbrief: schemaRef("PrivacyDeleteRetentionClass"),
          acars: schemaRef("PrivacyDeleteRetentionClass"),
          oauth: schemaRef("PrivacyDeleteRetentionClass"),
          audit: schemaRef("PrivacyDeleteRetentionClass"),
          logs: schemaRef("PrivacyExternalRetentionClass"),
          backups: schemaRef("PrivacyExternalRetentionClass"),
        },
      },
      batchSize: { type: "integer", minimum: 1, maximum: 500 },
      intervalHours: { type: "integer", minimum: 1, maximum: 8_760 },
      automaticExecution: { type: "boolean" },
      minimumDryRunAgeHours: {
        type: "integer",
        minimum: 1,
        maximum: 720,
      },
    },
  },
  PrivacyRetentionRunInput: {
    type: "object",
    additionalProperties: false,
    required: ["mode", "idempotencyKey"],
    properties: {
      mode: { type: "string", enum: ["dry_run", "execute"] },
      idempotencyKey: { type: "string", minLength: 8, maxLength: 120 },
      dryRunId: schemaRef("Uuid"),
      confirmation: { type: "string" },
    },
  },
  PrivacySubjectRequestInput: {
    type: "object",
    additionalProperties: false,
    required: ["kind", "scope"],
    properties: {
      kind: {
        type: "string",
        enum: [
          "export",
          "correction",
          "restriction",
          "objection",
          "anonymization",
          "erasure",
        ],
      },
      scope: { type: "string", enum: ["member", "tenant"] },
      subjectMembershipId: schemaRef("NullableUuid"),
      payload: {
        type: "object",
        additionalProperties: true,
        description:
          "Kind-specific correction, restriction, objection, or verified-destruction fields. Unknown top-level fields are rejected.",
      },
    },
  },
  PrivacyLegalHoldInput: {
    type: "object",
    additionalProperties: false,
    required: ["scope", "reason"],
    properties: {
      subjectMembershipId: schemaRef("NullableUuid"),
      scope: { type: "string", minLength: 1, maxLength: 120 },
      reason: { type: "string", minLength: 1, maxLength: 2_000 },
      expiresAt: schemaRef("NullableDateTime"),
    },
  },
  PrivacyExternalTaskUpdateInput: {
    type: "object",
    additionalProperties: false,
    required: ["status", "operatorNote"],
    properties: {
      status: {
        type: "string",
        enum: ["completed", "not_applicable", "failed"],
      },
      operatorNote: { type: "string", minLength: 1, maxLength: 2_000 },
    },
  },
  AcarsStation: {
    type: "string",
    minLength: 1,
    maxLength: 20,
    pattern: "^[A-Za-z0-9-]+$",
    description:
      "Aircraft or ground-station callsign. The API trims and uppercases the value.",
    example: "SAS123",
  },
  Role: {
    type: "string",
    enum: ["pilot", "dispatcher", "admin"],
  },
  MembershipStatus: {
    type: "string",
    enum: ["active", "invited", "disabled"],
  },
  MemberAccessSettings: {
    type: "object",
    required: [
      "applicationsEnabled",
      "pilotApplicationsEnabled",
      "dispatcherApplicationsEnabled",
      "invitationExpiryDays",
    ],
    properties: {
      applicationsEnabled: { type: "boolean" },
      pilotApplicationsEnabled: { type: "boolean" },
      dispatcherApplicationsEnabled: { type: "boolean" },
      invitationExpiryDays: {
        type: "integer",
        minimum: 1,
        maximum: 30,
      },
    },
  },
  ScheduleRequestStatus: {
    type: "string",
    enum: [
      "pending",
      "in_review",
      "fulfilled",
      "partially_fulfilled",
      "rejected",
      "cancelled",
    ],
  },
  FlightStatus: {
    type: "string",
    enum: [
      "draft",
      "offered",
      "accepted",
      "declined",
      "briefed",
      "active",
      "completed",
      "cancelled",
    ],
  },
  AcarsDirection: {
    type: "string",
    enum: ["inbound", "outbound"],
  },
  AcarsMessageType: {
    type: "string",
    enum: ["telex", "progress", "cpdlc", "position", "other"],
  },
  AcarsProvider: {
    type: "string",
    enum: ["mock", "hoppie"],
  },
  AcarsDeliveryStatus: {
    type: "string",
    enum: ["pending", "accepted", "rejected", "ambiguous"],
    nullable: true,
    description:
      "Outbound provider outcome. Ambiguous means the request may have reached Hoppie and must not be retried blindly; inbound messages use null.",
  },
  SimbriefDispatchStatus: {
    type: "string",
    enum: ["prepared", "pending", "ready"],
  },
  BrandPresence: {
    type: "string",
    enum: ["restrained", "balanced", "high"],
  },
  DispatchUnit: {
    type: "string",
    enum: ["kg", "lb"],
  },
  TenantBrand: {
    type: "object",
    required: ["seedColor", "presence", "logoUrl"],
    properties: {
      seedColor: {
        type: "string",
        pattern: "^#[0-9a-f]{6}$",
        example: "#e64646",
      },
      presence: schemaRef("BrandPresence"),
      logoUrl: { type: "string", format: "uri", nullable: true },
    },
  },
  PresenceState: {
    type: "string",
    enum: ["online", "stale", "disconnected"],
  },
  TelemetryPhase: {
    type: "string",
    enum: ["preflight", "taxi_out", "airborne", "taxi_in", "parked"],
  },
  OooiEventType: {
    type: "string",
    enum: ["out", "off", "on", "in"],
  },
  ErrorCode: {
    type: "string",
    enum: [
      "BAD_REQUEST",
      "UNAUTHORIZED",
      "FORBIDDEN",
      "NOT_FOUND",
      "CONFLICT",
      "INVALID_TRANSITION",
      "UNPROCESSABLE",
      "UPSTREAM",
      "STEP_UP_REQUIRED",
      "INTERNAL",
    ],
  },
  ErrorResponse: {
    type: "object",
    required: ["error"],
    properties: {
      error: {
        type: "object",
        required: ["code", "message"],
        properties: {
          code: schemaRef("ErrorCode"),
          message: { type: "string" },
          details: {
            description: "Optional structured error details.",
            nullable: true,
          },
        },
      },
    },
  },
  ValidatorErrorResponse: {
    type: "object",
    required: ["success", "error"],
    properties: {
      success: { type: "boolean", enum: [false] },
      error: {
        type: "object",
        required: ["name", "message"],
        properties: {
          name: { type: "string", example: "ZodError" },
          message: { type: "string" },
        },
      },
    },
  },
  UnavailableResponse: {
    type: "object",
    required: ["ok", "error"],
    properties: {
      ok: { type: "boolean", enum: [false] },
      error: { type: "string", example: "no database" },
    },
  },
  HealthResponse: {
    type: "object",
    required: ["ok", "service", "env", "database", "acarsProvider"],
    properties: {
      ok: { type: "boolean", example: true },
      service: { type: "string", example: "va-dispatch-api" },
      env: { type: "string", example: "development" },
      database: { type: "boolean" },
      acarsProvider: schemaRef("AcarsProvider"),
    },
  },
  ReadinessResponse: {
    type: "object",
    required: ["ok", "service", "database", "schema"],
    properties: {
      ok: { type: "boolean" },
      service: { type: "string", example: "va-dispatch-api" },
      database: { type: "boolean" },
      schema: { type: "boolean" },
    },
  },
  MembershipProfile: {
    type: "object",
    required: ["id", "role", "displayName", "pilotCallsign", "status"],
    properties: {
      id: schemaRef("Uuid"),
      role: schemaRef("Role"),
      displayName: schemaRef("NullableString"),
      pilotCallsign: {
        type: "string",
        nullable: true,
        maxLength: 20,
        pattern: "^[A-Za-z0-9-]+$",
      },
      status: schemaRef("MembershipStatus"),
    },
  },
  Member: {
    type: "object",
    required: [
      "id",
      "authUserId",
      "role",
      "requestedRole",
      "displayName",
      "pilotCallsign",
      "status",
      "createdAt",
      "updatedAt",
    ],
    properties: {
      id: schemaRef("Uuid"),
      authUserId: { type: "string" },
      role: schemaRef("Role"),
      requestedRole: { ...schemaRef("Role"), nullable: true },
      displayName: schemaRef("NullableString"),
      pilotCallsign: {
        type: "string",
        nullable: true,
        maxLength: 20,
        pattern: "^[A-Za-z0-9-]+$",
      },
      status: schemaRef("MembershipStatus"),
      createdAt: schemaRef("DateTime"),
      updatedAt: schemaRef("DateTime"),
      openFlightCount: { type: "integer", minimum: 0 },
      activeFlightCount: { type: "integer", minimum: 0 },
      openScheduleRequestCount: { type: "integer", minimum: 0 },
      terminalRequestLinkedFlightCount: { type: "integer", minimum: 0 },
    },
  },
  TenantSummary: {
    type: "object",
    required: ["id", "slug", "name", "hoppieStation"],
    properties: {
      id: schemaRef("Uuid"),
      slug: { type: "string" },
      name: { type: "string" },
      hoppieStation: {
        type: "string",
        nullable: true,
        maxLength: 20,
      },
    },
  },
  AcarsConfig: {
    type: "object",
    required: [
      "hoppieStation",
      "hasHoppieLogon",
      "acarsProvider",
      "hoppiePollingEnabled",
      "hoppieLastTestedAt",
    ],
    properties: {
      hoppieStation: {
        type: "string",
        nullable: true,
        maxLength: 20,
      },
      hasHoppieLogon: { type: "boolean" },
      acarsProvider: schemaRef("AcarsProvider"),
      hoppiePollingEnabled: { type: "boolean" },
      hoppieLastTestedAt: schemaRef("NullableDateTime"),
    },
  },
  Tenant: {
    type: "object",
    required: [
      "id",
      "slug",
      "name",
      "hoppieStation",
      "hasHoppieLogon",
      "acarsProvider",
      "hoppiePollingEnabled",
      "hoppieLastTestedAt",
      "brand",
      "settings",
      "memberAccess",
    ],
    properties: {
      id: schemaRef("Uuid"),
      slug: { type: "string" },
      name: { type: "string" },
      hoppieStation: {
        type: "string",
        nullable: true,
        maxLength: 20,
      },
      hasHoppieLogon: { type: "boolean" },
      acarsProvider: schemaRef("AcarsProvider"),
      hoppiePollingEnabled: { type: "boolean" },
      hoppieLastTestedAt: schemaRef("NullableDateTime"),
      brand: schemaRef("TenantBrand"),
      settings: schemaRef("ArbitraryObject"),
      memberAccess: schemaRef("MemberAccessSettings"),
    },
  },
  TenantPatchResponse: {
    type: "object",
    required: [
      "id",
      "slug",
      "name",
      "settings",
      "memberAccess",
      "directorySynchronized",
    ],
    properties: {
      id: schemaRef("Uuid"),
      slug: { type: "string" },
      name: { type: "string" },
      settings: schemaRef("ArbitraryObject"),
      memberAccess: schemaRef("MemberAccessSettings"),
      directorySynchronized: { type: "boolean" },
    },
  },
  TenantBrandResponse: {
    type: "object",
    required: ["brand"],
    properties: { brand: schemaRef("TenantBrand") },
  },
  PublicTenantResponse: {
    type: "object",
    required: ["slug", "name", "brand", "memberAccess"],
    properties: {
      slug: { type: "string" },
      name: { type: "string" },
      brand: schemaRef("TenantBrand"),
      memberAccess: schemaRef("MemberAccessSettings"),
    },
  },
  ScheduleRequest: {
    type: "object",
    required: [
      "id",
      "pilotMembershipId",
      "title",
      "notes",
      "windowStart",
      "windowEnd",
      "desiredFlightCount",
      "preferences",
      "version",
      "status",
      "rejectReason",
      "cancelReason",
      "createdAt",
      "updatedAt",
    ],
    properties: {
      id: schemaRef("Uuid"),
      pilotMembershipId: schemaRef("Uuid"),
      title: schemaRef("NullableString"),
      notes: schemaRef("NullableString"),
      windowStart: schemaRef("DateTime"),
      windowEnd: schemaRef("DateTime"),
      desiredFlightCount: { type: "integer", minimum: 1, maximum: 50 },
      preferences: schemaRef("ArbitraryObject"),
      version: { type: "integer", minimum: 1 },
      status: schemaRef("ScheduleRequestStatus"),
      rejectReason: schemaRef("NullableString"),
      cancelReason: schemaRef("NullableString"),
      createdAt: schemaRef("DateTime"),
      updatedAt: schemaRef("DateTime"),
    },
  },
  AvailabilityInterval: {
    type: "object",
    required: ["startAt", "endAt"],
    properties: {
      startAt: schemaRef("DateTime"),
      endAt: {
        ...schemaRef("DateTime"),
        description: "Must be later than startAt.",
      },
    },
  },
  SchedulePreferences: {
    type: "object",
    required: ["availability"],
    properties: {
      availability: {
        type: "array",
        minItems: 1,
        maxItems: 100,
        description:
          "Non-overlapping UTC intervals sorted and normalized by the server. The first start and final end must match the request window.",
        items: schemaRef("AvailabilityInterval"),
      },
    },
    additionalProperties: true,
  },
  Flight: {
    type: "object",
    required: [
      "id",
      "scheduleRequestId",
      "replacesFlightId",
      "pilotMembershipId",
      "flightNumber",
      "depIcao",
      "arrIcao",
      "etd",
      "eta",
      "aircraftType",
      "version",
      "status",
      "cancelReason",
      "declinedReason",
      "dispatcherNotes",
      "assignmentRevision",
      "assignmentConfirmedRevision",
      "assignmentConfirmedAt",
      "assignmentConfirmationRequired",
      "outAt",
      "offAt",
      "onAt",
      "inAt",
      "createdAt",
      "updatedAt",
    ],
    properties: {
      id: schemaRef("Uuid"),
      scheduleRequestId: schemaRef("NullableUuid"),
      replacesFlightId: schemaRef("NullableUuid"),
      pilotMembershipId: schemaRef("NullableUuid"),
      flightNumber: { type: "string", minLength: 2, maxLength: 12 },
      depIcao: {
        type: "string",
        minLength: 4,
        maxLength: 4,
        example: "ESSA",
      },
      arrIcao: {
        type: "string",
        minLength: 4,
        maxLength: 4,
        example: "EKCH",
      },
      etd: schemaRef("DateTime"),
      eta: schemaRef("DateTime"),
      aircraftType: schemaRef("NullableString"),
      version: {
        type: "integer",
        minimum: 1,
        description:
          "Optimistic-concurrency version. Supply this as expectedVersion for every flight mutation.",
      },
      status: schemaRef("FlightStatus"),
      cancelReason: schemaRef("NullableString"),
      declinedReason: schemaRef("NullableString"),
      dispatcherNotes: schemaRef("NullableString"),
      assignmentRevision: { type: "integer", minimum: 1 },
      assignmentConfirmedRevision: {
        type: "integer",
        minimum: 1,
        nullable: true,
      },
      assignmentConfirmedAt: schemaRef("NullableDateTime"),
      assignmentConfirmationRequired: { type: "boolean" },
      outAt: schemaRef("NullableDateTime"),
      offAt: schemaRef("NullableDateTime"),
      onAt: schemaRef("NullableDateTime"),
      inAt: schemaRef("NullableDateTime"),
      createdAt: schemaRef("DateTime"),
      updatedAt: schemaRef("DateTime"),
    },
  },
  DispatchFlight: {
    type: "object",
    required: [
      "id",
      "flightNumber",
      "depIcao",
      "arrIcao",
      "etd",
      "eta",
      "status",
      "boardLane",
      "pilotMembershipId",
      "aircraftType",
      "assignmentConfirmationRequired",
      "latestReleaseRevision",
    ],
    properties: {
      id: schemaRef("Uuid"),
      flightNumber: { type: "string" },
      depIcao: { type: "string" },
      arrIcao: { type: "string" },
      etd: schemaRef("DateTime"),
      eta: schemaRef("DateTime"),
      status: schemaRef("FlightStatus"),
      boardLane: {
        type: "string",
        enum: ["overdue", "accepted", "briefed", "active", "completed"],
        description:
          "Server-classified live-board lane. Overdue means an accepted or briefed flight has passed ETD but remains inside the 24-hour live window.",
      },
      pilotMembershipId: schemaRef("NullableUuid"),
      aircraftType: schemaRef("NullableString"),
      dispatcherNotes: schemaRef("NullableString"),
      assignmentRevision: { type: "integer", minimum: 1 },
      assignmentConfirmedRevision: {
        type: "integer",
        nullable: true,
      },
      assignmentConfirmedAt: schemaRef("NullableDateTime"),
      assignmentConfirmationRequired: { type: "boolean" },
      latestReleaseRevision: { type: "integer", minimum: 1, nullable: true },
      outAt: schemaRef("NullableDateTime"),
      inAt: schemaRef("NullableDateTime"),
    },
  },
  DispatchRelease: {
    type: "object",
    required: [
      "id",
      "flightId",
      "revision",
      "operationalRoute",
      "sid",
      "star",
      "cruiseLevel",
      "alternateIcao",
      "fuelUnit",
      "payloadUnit",
      "taxiFuel",
      "tripFuel",
      "contingencyFuel",
      "alternateFuel",
      "finalReserveFuel",
      "additionalFuel",
      "blockFuel",
      "plannedPayload",
      "weatherSnapshot",
      "releaseNotes",
      "dispatcherRemarks",
      "releasedByMembershipId",
      "releasedAt",
    ],
    properties: {
      id: schemaRef("Uuid"),
      flightId: schemaRef("Uuid"),
      revision: { type: "integer", minimum: 1 },
      operationalRoute: { type: "string" },
      sid: schemaRef("NullableString"),
      star: schemaRef("NullableString"),
      cruiseLevel: { type: "integer", minimum: 10, maximum: 600 },
      alternateIcao: { type: "string", minLength: 4, maxLength: 4 },
      fuelUnit: schemaRef("DispatchUnit"),
      payloadUnit: schemaRef("DispatchUnit"),
      taxiFuel: { type: "integer", minimum: 0 },
      tripFuel: { type: "integer", minimum: 1 },
      contingencyFuel: { type: "integer", minimum: 0 },
      alternateFuel: { type: "integer", minimum: 0 },
      finalReserveFuel: { type: "integer", minimum: 0 },
      additionalFuel: { type: "integer", minimum: 0 },
      blockFuel: {
        type: "integer",
        minimum: 1,
        description: "Exact sum of every fuel breakdown field.",
      },
      plannedPayload: { type: "integer", minimum: 0 },
      weatherSnapshot: schemaRef("ArbitraryObject"),
      releaseNotes: schemaRef("NullableString"),
      dispatcherRemarks: schemaRef("NullableString"),
      releasedByMembershipId: schemaRef("NullableUuid"),
      releasedAt: schemaRef("DateTime"),
    },
  },
  FlightOperationalEvent: {
    type: "object",
    required: [
      "id",
      "kind",
      "source",
      "occurredAt",
      "actorMembershipId",
      "acarsMessageId",
      "meta",
    ],
    properties: {
      id: schemaRef("Uuid"),
      kind: {
        type: "string",
        enum: [
          "flt_init",
          "out",
          "off",
          "on",
          "in",
          "manual_start",
          "manual_finish",
          "assignment_confirmed",
        ],
      },
      source: {
        type: "string",
        enum: ["hoppie", "pilot_web", "dispatcher"],
      },
      occurredAt: schemaRef("DateTime"),
      actorMembershipId: schemaRef("NullableUuid"),
      acarsMessageId: schemaRef("NullableUuid"),
      meta: schemaRef("ArbitraryObject"),
    },
  },
  AcarsMessage: {
    type: "object",
    required: [
      "id",
      "direction",
      "msgType",
      "fromStation",
      "toStation",
      "body",
      "flightId",
      "provider",
      "deliveryStatus",
      "createdAt",
    ],
    properties: {
      id: schemaRef("Uuid"),
      direction: schemaRef("AcarsDirection"),
      msgType: schemaRef("AcarsMessageType"),
      fromStation: { type: "string" },
      toStation: { type: "string" },
      body: { type: "string" },
      hoppieRaw: {
        description: "Provider payload, present only on the detail endpoint.",
        nullable: true,
      },
      flightId: schemaRef("NullableUuid"),
      provider: schemaRef("AcarsProvider"),
      deliveryStatus: schemaRef("AcarsDeliveryStatus"),
      createdAt: schemaRef("DateTime"),
      receivedAt: schemaRef("NullableDateTime"),
      sentAt: schemaRef("NullableDateTime"),
    },
  },
  SentAcarsMessage: {
    type: "object",
    required: [
      "id",
      "direction",
      "fromStation",
      "toStation",
      "body",
      "provider",
      "deliveryStatus",
      "sentAt",
    ],
    properties: {
      id: schemaRef("Uuid"),
      direction: schemaRef("AcarsDirection"),
      fromStation: { type: "string" },
      toStation: { type: "string" },
      body: { type: "string" },
      provider: schemaRef("AcarsProvider"),
      deliveryStatus: schemaRef("AcarsDeliveryStatus"),
      sentAt: schemaRef("NullableDateTime"),
    },
  },
  SimbriefConnection: {
    type: "object",
    required: ["connected", "userId", "verified", "verifiedAt", "oauth"],
    properties: {
      connected: { type: "boolean" },
      userId: {
        type: "string",
        nullable: true,
        pattern: "^[1-9]\\d{1,11}$",
        description: "Numeric SimBrief Pilot ID.",
      },
      verified: { type: "boolean" },
      verifiedAt: schemaRef("NullableDateTime"),
      oauth: {
        type: "object",
        required: ["configured", "connected", "username", "connectedAt"],
        properties: {
          configured: { type: "boolean" },
          connected: { type: "boolean" },
          username: schemaRef("NullableString"),
          connectedAt: schemaRef("NullableDateTime"),
        },
      },
    },
  },
  SimbriefDispatch: {
    type: "object",
    required: [
      "id",
      "flightId",
      "preparedByMembershipId",
      "generatedByMembershipId",
      "dispatcherName",
      "dispatcherRemarks",
      "staticId",
      "status",
      "revision",
      "flightVersion",
      "assignmentRevision",
      "releaseId",
      "releaseRevision",
      "request",
      "ofp",
      "simbriefRequestId",
      "generatedAt",
      "syncedAt",
      "lastError",
      "createdAt",
      "updatedAt",
    ],
    properties: {
      id: schemaRef("Uuid"),
      flightId: schemaRef("Uuid"),
      preparedByMembershipId: schemaRef("NullableUuid"),
      generatedByMembershipId: schemaRef("NullableUuid"),
      dispatcherName: {
        type: "string",
        description:
          "Trusted snapshot derived from the authenticated member who prepared this revision.",
      },
      dispatcherRemarks: schemaRef("NullableString"),
      staticId: { type: "string", example: "VAD_0123456789abcdef" },
      status: schemaRef("SimbriefDispatchStatus"),
      revision: {
        type: "integer",
        minimum: 1,
        description:
          "Immutable per-flight planning revision. Only the canonical highest revision can be launched.",
      },
      flightVersion: {
        type: "integer",
        minimum: 1,
        nullable: true,
        description:
          "Flight compare-and-set revision captured when this preparation was created. It is audit metadata, not a planning-freshness signal because non-material edits can advance it. Null only for legacy rows.",
      },
      assignmentRevision: {
        type: "integer",
        minimum: 1,
        nullable: true,
        description:
          "Pilot assignment revision captured when this preparation was created. Null only for legacy rows.",
      },
      releaseId: schemaRef("NullableUuid"),
      releaseRevision: {
        type: "integer",
        minimum: 1,
        nullable: true,
        description:
          "Immutable dispatch release revision used as the sole SimBrief planning source.",
      },
      request: {
        type: "object",
        additionalProperties: { type: "string" },
        description:
          "Normalized dispatch parameters. SimBrief user identifiers are omitted from API responses.",
      },
      ofp: {
        type: "object",
        nullable: true,
        additionalProperties: true,
        description:
          "Untrusted SimBrief operational flight-plan JSON. Sanitize plan_html before rendering it in a UI.",
      },
      simbriefRequestId: schemaRef("NullableString"),
      generatedAt: schemaRef("NullableDateTime"),
      syncedAt: schemaRef("NullableDateTime"),
      lastError: schemaRef("NullableString"),
      createdAt: schemaRef("DateTime"),
      updatedAt: schemaRef("DateTime"),
    },
  },
  SimbriefCallbackDispatch: {
    type: "object",
    required: ["id", "flightId", "status", "generatedAt"],
    properties: {
      id: schemaRef("Uuid"),
      flightId: schemaRef("Uuid"),
      status: schemaRef("SimbriefDispatchStatus"),
      generatedAt: schemaRef("NullableDateTime"),
    },
  },
  SimulatorDevice: {
    type: "object",
    required: ["id", "name", "status", "lastSeenAt", "revokedAt", "createdAt"],
    properties: {
      id: schemaRef("Uuid"),
      name: { type: "string", minLength: 1, maxLength: 80 },
      status: { type: "string", enum: ["active", "revoked"] },
      lastSeenAt: schemaRef("NullableDateTime"),
      revokedAt: schemaRef("NullableDateTime"),
      createdAt: schemaRef("DateTime"),
    },
  },
  FlightTelemetry: {
    type: "object",
    required: [
      "flightId",
      "membershipId",
      "phase",
      "latitude",
      "longitude",
      "altitudeFeet",
      "groundSpeedKnots",
      "headingDegrees",
      "simulatorTime",
      "sampleAt",
      "sequence",
    ],
    properties: {
      flightId: schemaRef("Uuid"),
      membershipId: schemaRef("Uuid"),
      phase: schemaRef("TelemetryPhase"),
      latitude: { type: "number", minimum: -90, maximum: 90 },
      longitude: { type: "number", minimum: -180, maximum: 180 },
      altitudeFeet: { type: "integer", minimum: -1500, maximum: 100000 },
      groundSpeedKnots: { type: "integer", minimum: 0, maximum: 1500 },
      headingDegrees: { type: "number", minimum: 0, exclusiveMaximum: 360 },
      simulatorTime: schemaRef("DateTime"),
      sampleAt: schemaRef("DateTime"),
      sequence: { type: "integer", minimum: 1 },
    },
  },
  OooiEvent: {
    type: "object",
    required: [
      "id",
      "eventType",
      "occurredAt",
      "source",
      "actorMembershipId",
      "deviceId",
      "reason",
      "createdAt",
    ],
    properties: {
      id: schemaRef("Uuid"),
      eventType: schemaRef("OooiEventType"),
      occurredAt: schemaRef("NullableDateTime"),
      source: { type: "string", enum: ["telemetry", "manual"] },
      actorMembershipId: schemaRef("NullableUuid"),
      deviceId: schemaRef("NullableUuid"),
      reason: schemaRef("NullableString"),
      createdAt: schemaRef("DateTime"),
    },
  },
  FlightOooi: {
    type: "object",
    required: ["id", "version", "outAt", "offAt", "onAt", "inAt"],
    properties: {
      id: schemaRef("Uuid"),
      version: {
        type: "integer",
        minimum: 1,
        description: "Flight version used for optimistic concurrency.",
      },
      outAt: schemaRef("NullableDateTime"),
      offAt: schemaRef("NullableDateTime"),
      onAt: schemaRef("NullableDateTime"),
      inAt: schemaRef("NullableDateTime"),
    },
  },
  UpdateProfileInput: {
    type: "object",
    minProperties: 1,
    properties: {
      displayName: {
        type: "string",
        minLength: 1,
        maxLength: 120,
        nullable: true,
      },
      pilotCallsign: {
        type: "string",
        minLength: 1,
        maxLength: 20,
        pattern: "^[A-Za-z0-9-]+$",
        nullable: true,
      },
    },
  },
  UpdateTenantInput: {
    type: "object",
    minProperties: 1,
    additionalProperties: false,
    properties: {
      name: { type: "string", minLength: 1, maxLength: 120 },
      settings: schemaRef("ArbitraryObject"),
      memberAccess: schemaRef("MemberAccessSettings"),
    },
  },
  UpdateTenantBrandInput: {
    type: "object",
    required: ["seedColor", "presence"],
    properties: {
      seedColor: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
      presence: schemaRef("BrandPresence"),
    },
  },
  AcarsConfigInput: {
    type: "object",
    required: ["hoppieStation"],
    properties: {
      hoppieStation: schemaRef("AcarsStation"),
      hoppieLogon: {
        type: "string",
        format: "password",
        minLength: 1,
        maxLength: 128,
        writeOnly: true,
      },
    },
  },
  UpdateMemberInput: {
    type: "object",
    minProperties: 1,
    properties: {
      role: schemaRef("Role"),
      displayName: {
        type: "string",
        minLength: 1,
        maxLength: 120,
        nullable: true,
      },
      pilotCallsign: {
        type: "string",
        minLength: 1,
        maxLength: 20,
        pattern: "^[A-Za-z0-9-]+$",
        nullable: true,
      },
      status: schemaRef("MembershipStatus"),
      reassignToMembershipId: {
        ...schemaRef("Uuid"),
        description:
          "Required when assigned draft/offered/accepted/briefed work or open requests exist and this change makes the member inactive or changes the pilot to a non-pilot role. The replacement must be a different active pilot.",
      },
    },
  },
  CreateOrganizationInvitationInput: {
    type: "object",
    additionalProperties: false,
    required: ["emailAddress", "role"],
    properties: {
      emailAddress: { type: "string", format: "email", maxLength: 320 },
      role: { type: "string", enum: ["pilot", "dispatcher"] },
    },
  },
  MembershipApplicationInput: {
    type: "object",
    additionalProperties: false,
    required: ["tenantSlug", "requestedRole"],
    properties: {
      tenantSlug: { type: "string", minLength: 1, maxLength: 80 },
      requestedRole: {
        type: "string",
        enum: ["pilot", "dispatcher"],
      },
    },
  },
  MembershipApplicationDecisionInput: {
    type: "object",
    additionalProperties: false,
    properties: {
      role: { type: "string", enum: ["pilot", "dispatcher"] },
      reassignToMembershipId: schemaRef("Uuid"),
    },
  },
  KickMemberInput: {
    type: "object",
    additionalProperties: false,
    properties: {
      reassignToMembershipId: schemaRef("Uuid"),
    },
  },
  CreateScheduleRequestInput: {
    type: "object",
    required: ["windowStart", "windowEnd", "desiredFlightCount", "preferences"],
    properties: {
      title: { type: "string", maxLength: 120, nullable: true },
      notes: { type: "string", maxLength: 2000, nullable: true },
      windowStart: schemaRef("DateTime"),
      windowEnd: schemaRef("DateTime"),
      desiredFlightCount: { type: "integer", minimum: 1, maximum: 50 },
      preferences: schemaRef("SchedulePreferences"),
    },
  },
  UpdateScheduleRequestInput: {
    type: "object",
    required: [
      "expectedVersion",
      "windowStart",
      "windowEnd",
      "desiredFlightCount",
      "preferences",
    ],
    properties: {
      expectedVersion: { type: "integer", minimum: 1 },
      title: { type: "string", maxLength: 120, nullable: true },
      notes: { type: "string", maxLength: 2000, nullable: true },
      windowStart: schemaRef("DateTime"),
      windowEnd: schemaRef("DateTime"),
      desiredFlightCount: { type: "integer", minimum: 1, maximum: 50 },
      preferences: schemaRef("SchedulePreferences"),
    },
  },
  ExpectedScheduleRequestVersionInput: {
    type: "object",
    required: ["expectedVersion"],
    properties: {
      expectedVersion: { type: "integer", minimum: 1 },
    },
  },
  RejectScheduleRequestInput: {
    type: "object",
    required: ["expectedVersion"],
    properties: {
      expectedVersion: { type: "integer", minimum: 1 },
      reason: { type: "string", maxLength: 500 },
    },
  },
  CancelScheduleRequestInput: {
    type: "object",
    required: ["expectedVersion", "linkedFlightAction"],
    properties: {
      expectedVersion: { type: "integer", minimum: 1 },
      linkedFlightAction: {
        type: "string",
        enum: ["keep", "cancel_predeparture"],
        description:
          "keep preserves every linked flight. cancel_predeparture cancels linked draft, offered, accepted, and briefed flights while preserving active and terminal history.",
      },
      reason: { type: "string", maxLength: 500 },
    },
  },
  ExpectedFlightVersionInput: {
    type: "object",
    required: ["expectedVersion"],
    properties: {
      expectedVersion: { type: "integer", minimum: 1 },
    },
  },
  VersionedFlightReasonInput: {
    type: "object",
    required: ["expectedVersion"],
    properties: {
      expectedVersion: { type: "integer", minimum: 1 },
      reason: { type: "string", maxLength: 500 },
    },
  },
  ReofferFlightInput: {
    type: "object",
    required: ["expectedVersion", "reason"],
    properties: {
      expectedVersion: { type: "integer", minimum: 1 },
      pilotMembershipId: schemaRef("NullableUuid"),
      reason: { type: "string", minLength: 1, maxLength: 500 },
    },
  },
  CreateFlightInput: {
    type: "object",
    required: ["flightNumber", "depIcao", "arrIcao", "etd", "eta"],
    additionalProperties: false,
    properties: {
      pilotMembershipId: schemaRef("NullableUuid"),
      flightNumber: { type: "string", minLength: 2, maxLength: 12 },
      depIcao: { type: "string", minLength: 4, maxLength: 4 },
      arrIcao: { type: "string", minLength: 4, maxLength: 4 },
      etd: schemaRef("DateTime"),
      eta: {
        ...schemaRef("DateTime"),
        description: "Must be later than etd.",
      },
      aircraftType: { type: "string", maxLength: 20, nullable: true },
      status: { type: "string", enum: ["draft", "offered"] },
      dispatcherNotes: {
        type: "string",
        maxLength: 2000,
        nullable: true,
      },
    },
  },
  BulkFlightInput: {
    type: "object",
    required: ["flightNumber", "depIcao", "arrIcao", "etd", "eta"],
    properties: {
      flightNumber: { type: "string", minLength: 2, maxLength: 12 },
      depIcao: { type: "string", minLength: 4, maxLength: 4 },
      arrIcao: { type: "string", minLength: 4, maxLength: 4 },
      etd: schemaRef("DateTime"),
      eta: {
        ...schemaRef("DateTime"),
        description:
          "Must be later than etd and contained with etd inside one detailed request availability interval.",
      },
      aircraftType: { type: "string", maxLength: 20, nullable: true },
      pilotMembershipId: schemaRef("NullableUuid"),
    },
  },
  BulkCreateFlightsInput: {
    type: "object",
    required: ["scheduleRequestId", "expectedRequestVersion", "flights"],
    properties: {
      scheduleRequestId: schemaRef("Uuid"),
      expectedRequestVersion: { type: "integer", minimum: 1 },
      flights: {
        type: "array",
        minItems: 1,
        maxItems: 50,
        items: schemaRef("BulkFlightInput"),
      },
    },
  },
  UpdateFlightInput: {
    type: "object",
    required: ["expectedVersion"],
    properties: {
      expectedVersion: { type: "integer", minimum: 1 },
      changeReason: {
        type: "string",
        maxLength: 500,
        description:
          "Required when changing flight number, route, schedule, equipment, or pilot assignment.",
      },
      flightNumber: { type: "string", minLength: 2, maxLength: 12 },
      depIcao: { type: "string", minLength: 4, maxLength: 4 },
      arrIcao: { type: "string", minLength: 4, maxLength: 4 },
      etd: schemaRef("DateTime"),
      eta: schemaRef("DateTime"),
      pilotMembershipId: schemaRef("NullableUuid"),
      expectedUpdatedAt: {
        ...schemaRef("DateTime"),
        description:
          "Last observed flight update time used to prevent lost dispatcher edits.",
      },
      dispatcherNotes: {
        type: "string",
        maxLength: 2000,
        nullable: true,
      },
    },
  },
  UpdateFlightStatusInput: {
    type: "object",
    required: ["expectedVersion", "status"],
    properties: {
      expectedVersion: { type: "integer", minimum: 1 },
      status: {
        type: "string",
        enum: ["active", "completed", "cancelled"],
      },
      reason: { type: "string", maxLength: 500 },
    },
  },
  DispatchReleaseInput: {
    type: "object",
    required: [
      "operationalRoute",
      "cruiseLevel",
      "alternateIcao",
      "fuelUnit",
      "payloadUnit",
      "taxiFuel",
      "tripFuel",
      "contingencyFuel",
      "alternateFuel",
      "finalReserveFuel",
      "blockFuel",
      "plannedPayload",
    ],
    properties: {
      operationalRoute: { type: "string", minLength: 1, maxLength: 1000 },
      sid: { type: "string", maxLength: 40, nullable: true },
      star: { type: "string", maxLength: 40, nullable: true },
      cruiseLevel: { type: "integer", minimum: 10, maximum: 600 },
      alternateIcao: { type: "string", minLength: 4, maxLength: 4 },
      fuelUnit: schemaRef("DispatchUnit"),
      payloadUnit: schemaRef("DispatchUnit"),
      taxiFuel: { type: "integer", minimum: 0 },
      tripFuel: { type: "integer", minimum: 1 },
      contingencyFuel: { type: "integer", minimum: 0 },
      alternateFuel: { type: "integer", minimum: 0 },
      finalReserveFuel: { type: "integer", minimum: 0 },
      additionalFuel: { type: "integer", minimum: 0, default: 0 },
      blockFuel: {
        type: "integer",
        minimum: 1,
        description: "Must equal the sum of every fuel breakdown field.",
      },
      plannedPayload: { type: "integer", minimum: 0 },
      releaseNotes: { type: "string", maxLength: 4000, nullable: true },
      dispatcherRemarks: {
        type: "string",
        maxLength: 4000,
        nullable: true,
      },
    },
  },
  SendAcarsMessageInput: {
    type: "object",
    required: ["to", "body"],
    properties: {
      to: schemaRef("AcarsStation"),
      body: { type: "string", minLength: 1, maxLength: 4000 },
      flightId: schemaRef("NullableUuid"),
    },
  },
  SimulateAcarsInput: {
    type: "object",
    required: ["from", "body"],
    properties: {
      from: schemaRef("AcarsStation"),
      to: schemaRef("AcarsStation"),
      body: { type: "string", minLength: 1, maxLength: 4000 },
      msgType: schemaRef("AcarsMessageType"),
    },
  },
  ConnectSimbriefInput: {
    type: "object",
    required: ["userId"],
    additionalProperties: false,
    properties: {
      userId: {
        type: "string",
        pattern: "^[1-9]\\d{1,11}$",
        description: "Numeric SimBrief Pilot ID, not a username.",
        example: "123456",
      },
    },
  },
  CreateSimbriefDispatchInput: {
    type: "object",
    required: [
      "expectedFlightVersion",
      "expectedAssignmentRevision",
      "releaseId",
      "releaseRevision",
    ],
    additionalProperties: false,
    properties: {
      expectedFlightVersion: { type: "integer", minimum: 1 },
      expectedAssignmentRevision: { type: "integer", minimum: 1 },
      releaseId: schemaRef("Uuid"),
      releaseRevision: { type: "integer", minimum: 1 },
    },
  },
  CreateSimulatorDeviceInput: {
    type: "object",
    required: ["name"],
    additionalProperties: false,
    properties: {
      name: { type: "string", minLength: 1, maxLength: 80 },
    },
  },
  TelemetryIngestInput: {
    type: "object",
    required: [
      "flightId",
      "sequence",
      "simulatorTime",
      "phase",
      "latitude",
      "longitude",
      "altitudeFeet",
      "groundSpeedKnots",
      "headingDegrees",
    ],
    additionalProperties: false,
    properties: {
      flightId: schemaRef("Uuid"),
      sequence: { type: "integer", minimum: 1, maximum: 2147483647 },
      simulatorTime: schemaRef("DateTime"),
      phase: schemaRef("TelemetryPhase"),
      latitude: { type: "number", minimum: -90, maximum: 90 },
      longitude: { type: "number", minimum: -180, maximum: 180 },
      altitudeFeet: { type: "integer", minimum: -1500, maximum: 100000 },
      groundSpeedKnots: { type: "integer", minimum: 0, maximum: 1500 },
      headingDegrees: { type: "number", minimum: 0, exclusiveMaximum: 360 },
    },
  },
  OooiCorrectionInput: {
    type: "object",
    required: ["expectedVersion", "reason"],
    additionalProperties: false,
    description:
      "Provide at least one OOOI field. A null value clears that timestamp; all resulting timestamps must remain chronological.",
    properties: {
      expectedVersion: { type: "integer", minimum: 1 },
      outAt: schemaRef("NullableDateTime"),
      offAt: schemaRef("NullableDateTime"),
      onAt: schemaRef("NullableDateTime"),
      inAt: schemaRef("NullableDateTime"),
      reason: { type: "string", minLength: 1, maxLength: 500 },
    },
  },
  SeedVsasInput: {
    type: "object",
    properties: {
      authOrgId: { type: "string" },
      adminAuthUserId: { type: "string" },
      hoppieStation: { type: "string" },
    },
  },
  MeResponse: {
    type: "object",
    required: ["user", "membership", "tenant"],
    properties: {
      user: {
        type: "object",
        required: ["authUserId"],
        properties: { authUserId: { type: "string" } },
      },
      membership: {
        allOf: [schemaRef("MembershipProfile")],
        nullable: true,
      },
      tenant: { allOf: [schemaRef("TenantSummary")], nullable: true },
    },
  },
  MembershipResponse: {
    type: "object",
    required: ["membership"],
    properties: { membership: schemaRef("MembershipProfile") },
  },
  MemberListResponse: {
    type: "object",
    required: ["items", "nextCursor"],
    properties: {
      items: { type: "array", items: schemaRef("Member") },
      nextCursor: { type: "string", nullable: true },
    },
  },
  MemberWorkImpact: {
    type: "object",
    required: [
      "openFlightCount",
      "activeFlightCount",
      "openScheduleRequestCount",
      "terminalRequestLinkedFlightCount",
    ],
    properties: {
      openFlightCount: { type: "integer", minimum: 0 },
      activeFlightCount: { type: "integer", minimum: 0 },
      openScheduleRequestCount: { type: "integer", minimum: 0 },
      terminalRequestLinkedFlightCount: { type: "integer", minimum: 0 },
    },
  },
  MemberUpdateResponse: {
    allOf: [
      schemaRef("Member"),
      {
        type: "object",
        required: [
          "reassignedFlightCount",
          "reassignedScheduleRequestCount",
          "directorySynchronized",
        ],
        properties: {
          reassignedFlightCount: { type: "integer", minimum: 0 },
          reassignedScheduleRequestCount: { type: "integer", minimum: 0 },
          directorySynchronized: {
            type: "boolean",
            description:
              "Whether identity-provider organization membership is synchronized with the application membership.",
          },
        },
      },
    ],
  },
  MemberKickResponse: {
    allOf: [
      schemaRef("MemberUpdateResponse"),
      {
        type: "object",
        required: ["completionAuditRecorded"],
        properties: {
          completionAuditRecorded: { type: "boolean" },
        },
      },
    ],
  },
  OrganizationInvitation: {
    type: "object",
    required: [
      "id",
      "emailAddress",
      "role",
      "status",
      "createdAt",
      "updatedAt",
      "expiresAt",
    ],
    properties: {
      id: { type: "string" },
      emailAddress: { type: "string", format: "email" },
      role: { type: "string", example: "org:pilot" },
      status: {
        type: "string",
        enum: ["pending", "accepted", "revoked", "expired"],
      },
      createdAt: schemaRef("DateTime"),
      updatedAt: schemaRef("DateTime"),
      expiresAt: schemaRef("DateTime"),
    },
  },
  OrganizationInvitationListResponse: {
    type: "object",
    required: ["items", "totalCount"],
    properties: {
      items: { type: "array", items: schemaRef("OrganizationInvitation") },
      totalCount: { type: "integer", minimum: 0 },
    },
  },
  OrganizationInvitationMutationResponse: {
    type: "object",
    required: ["invitation", "auditRecorded"],
    properties: {
      invitation: schemaRef("OrganizationInvitation"),
      auditRecorded: { type: "boolean" },
    },
  },
  MembershipApplicationResponse: {
    type: "object",
    required: ["applicationsEnabled", "allowedRoles", "application"],
    properties: {
      applicationsEnabled: { type: "boolean" },
      allowedRoles: {
        type: "array",
        items: { type: "string", enum: ["pilot", "dispatcher"] },
      },
      application: {
        type: "object",
        nullable: true,
        required: [
          "state",
          "requestedRole",
          "displayName",
          "submittedAt",
          "updatedAt",
        ],
        properties: {
          state: { type: "string", enum: ["pending", "active", "closed"] },
          requestedRole: {
            type: "string",
            enum: ["pilot", "dispatcher"],
          },
          displayName: schemaRef("NullableString"),
          submittedAt: schemaRef("DateTime"),
          updatedAt: schemaRef("DateTime"),
        },
      },
      submitted: { type: "boolean" },
    },
  },
  SyncMembersResponse: {
    type: "object",
    required: [
      "complete",
      "summaryAuditRecorded",
      "pages",
      "seen",
      "created",
      "updated",
      "unchanged",
      "skipped",
      "failed",
      "failures",
    ],
    properties: {
      complete: { type: "boolean" },
      summaryAuditRecorded: {
        type: "boolean",
        description:
          "Whether the final aggregate sync summary audit was recorded. Per-member changes are individually atomic and audited even when this is false.",
      },
      pages: { type: "integer", minimum: 0 },
      seen: { type: "integer", minimum: 0 },
      created: { type: "integer", minimum: 0 },
      updated: { type: "integer", minimum: 0 },
      unchanged: { type: "integer", minimum: 0 },
      skipped: { type: "integer", minimum: 0 },
      failed: { type: "integer", minimum: 0 },
      failures: {
        type: "array",
        maxItems: 25,
        items: {
          type: "object",
          required: ["scope", "offset", "code"],
          properties: {
            scope: { type: "string", enum: ["page", "membership"] },
            offset: { type: "integer", minimum: 0 },
            code: { type: "string" },
          },
        },
      },
      note: { type: "string" },
    },
  },
  AuditEvent: {
    type: "object",
    required: [
      "id",
      "action",
      "entityType",
      "entityId",
      "meta",
      "createdAt",
      "actor",
    ],
    properties: {
      id: schemaRef("Uuid"),
      action: { type: "string" },
      entityType: { type: "string" },
      entityId: { type: "string" },
      meta: schemaRef("ArbitraryObject"),
      createdAt: schemaRef("DateTime"),
      actor: {
        type: "object",
        nullable: true,
        required: ["membershipId", "displayName", "pilotCallsign"],
        properties: {
          membershipId: schemaRef("Uuid"),
          displayName: schemaRef("NullableString"),
          pilotCallsign: schemaRef("NullableString"),
        },
      },
    },
  },
  AuditEventListResponse: {
    type: "object",
    required: ["items", "nextCursor"],
    properties: {
      items: { type: "array", items: schemaRef("AuditEvent") },
      nextCursor: { type: "string", nullable: true },
    },
  },
  ScheduleRequestResponse: {
    type: "object",
    required: ["request"],
    properties: { request: schemaRef("ScheduleRequest") },
  },
  ScheduleRequestListResponse: {
    type: "object",
    required: ["items", "nextCursor"],
    properties: {
      items: { type: "array", items: schemaRef("ScheduleRequest") },
      nextCursor: { type: "string", nullable: true },
    },
  },
  ScheduleRequestDetailResponse: {
    type: "object",
    required: ["request", "fulfillment"],
    properties: {
      request: schemaRef("ScheduleRequest"),
      fulfillment: {
        type: "object",
        required: ["linkedFlightCount", "remainingFlightCount"],
        properties: {
          linkedFlightCount: { type: "integer", minimum: 0 },
          remainingFlightCount: { type: "integer", minimum: 0 },
        },
      },
    },
  },
  FlightResponse: {
    type: "object",
    required: ["flight"],
    properties: { flight: schemaRef("Flight") },
  },
  FlightDetailResponse: {
    type: "object",
    required: ["flight", "release", "releaseRevisions", "events"],
    properties: {
      flight: schemaRef("Flight"),
      release: { allOf: [schemaRef("DispatchRelease")], nullable: true },
      releaseRevisions: {
        type: "array",
        items: schemaRef("DispatchRelease"),
      },
      events: {
        type: "array",
        items: schemaRef("FlightOperationalEvent"),
      },
    },
  },
  DispatchReleaseResponse: {
    type: "object",
    required: ["flight", "release"],
    properties: {
      flight: schemaRef("Flight"),
      release: schemaRef("DispatchRelease"),
    },
  },
  FlightListResponse: {
    type: "object",
    required: ["items", "nextCursor"],
    properties: {
      items: { type: "array", items: schemaRef("Flight") },
      nextCursor: { type: "string", nullable: true },
    },
  },
  LogbookResponse: {
    type: "object",
    required: ["filters", "totals", "aircraft", "routes", "airports"],
    properties: {
      filters: {
        type: "object",
        description:
          "Every value the pilot can filter by, independent of the filters in this request.",
        required: ["aircraftTypes", "airports", "months"],
        properties: {
          aircraftTypes: { type: "array", items: { type: "string" } },
          airports: { type: "array", items: { type: "string" } },
          months: {
            type: "array",
            items: { type: "string", example: "2026-09" },
          },
        },
      },
      totals: {
        type: "object",
        required: [
          "flights",
          "timedFlights",
          "blockMinutes",
          "distanceNm",
          "airports",
        ],
        properties: {
          flights: { type: "integer", minimum: 0 },
          timedFlights: {
            type: "integer",
            minimum: 0,
            description:
              "Flights with both OUT and IN times. Only these add block minutes.",
          },
          blockMinutes: { type: "integer", minimum: 0 },
          distanceNm: {
            type: "integer",
            minimum: 0,
            description:
              "Great-circle distance of the flights whose two airports have known coordinates.",
          },
          airports: { type: "integer", minimum: 0 },
        },
      },
      aircraft: {
        type: "array",
        description: "Most flown type first.",
        items: {
          type: "object",
          required: ["type", "flights", "blockMinutes"],
          properties: {
            type: { type: "string" },
            flights: { type: "integer", minimum: 1 },
            blockMinutes: { type: "integer", minimum: 0 },
          },
        },
      },
      routes: {
        type: "array",
        description: "Most flown route first. Each direction is its own route.",
        items: {
          type: "object",
          required: ["depIcao", "arrIcao", "flights", "blockMinutes"],
          properties: {
            depIcao: { type: "string" },
            arrIcao: { type: "string" },
            flights: { type: "integer", minimum: 1 },
            blockMinutes: { type: "integer", minimum: 0 },
            distanceNm: { type: "integer", minimum: 0, nullable: true },
          },
        },
      },
      airports: {
        type: "array",
        description:
          "Airports on these routes, most used first. Coordinates and place are null for a code the bundled OurAirports list does not know.",
        items: {
          type: "object",
          required: ["icao", "movements"],
          properties: {
            icao: { type: "string" },
            movements: { type: "integer", minimum: 1 },
            latitude: { type: "number", nullable: true },
            longitude: { type: "number", nullable: true },
            place: schemaRef("NullableString"),
          },
        },
      },
    },
  },
  LogbookFlightListResponse: {
    type: "object",
    required: ["items", "nextCursor"],
    properties: {
      items: {
        type: "array",
        items: {
          type: "object",
          required: ["id", "flightNumber", "depIcao", "arrIcao", "etd"],
          properties: {
            id: schemaRef("Uuid"),
            flightNumber: { type: "string" },
            depIcao: { type: "string" },
            arrIcao: { type: "string" },
            etd: schemaRef("DateTime"),
            aircraftType: schemaRef("NullableString"),
            outAt: schemaRef("NullableDateTime"),
            inAt: schemaRef("NullableDateTime"),
            blockMinutes: { type: "integer", minimum: 0, nullable: true },
            distanceNm: { type: "integer", minimum: 0, nullable: true },
          },
        },
      },
      nextCursor: { type: "string", nullable: true },
    },
  },
  BulkFlightsResponse: {
    type: "object",
    required: ["flights", "fulfillment"],
    properties: {
      flights: { type: "array", items: schemaRef("Flight") },
      fulfillment: {
        type: "object",
        required: [
          "scheduleRequestId",
          "requestStatus",
          "requestVersion",
          "linkedFlightCount",
          "remainingFlightCount",
          "flightIds",
        ],
        properties: {
          scheduleRequestId: schemaRef("Uuid"),
          requestStatus: {
            type: "string",
            enum: ["partially_fulfilled", "fulfilled"],
          },
          requestVersion: { type: "integer", minimum: 2 },
          linkedFlightCount: { type: "integer", minimum: 1 },
          remainingFlightCount: { type: "integer", minimum: 0 },
          flightIds: {
            type: "array",
            minItems: 1,
            items: schemaRef("Uuid"),
            description:
              "Canonical flight IDs in the exact order created for the original logical submission.",
          },
        },
      },
    },
  },
  SimbriefConnectionResponse: {
    type: "object",
    required: ["connection"],
    properties: { connection: schemaRef("SimbriefConnection") },
  },
  NavigraphOauthStartResponse: {
    type: "object",
    required: ["authorizationUrl", "redirectUri", "expiresAt"],
    properties: {
      authorizationUrl: {
        type: "string",
        format: "uri",
        description:
          "One-time Navigraph Authorization Code URL with S256 PKCE. Open it in the user's browser before expiresAt.",
      },
      redirectUri: {
        type: "string",
        format: "uri",
        example:
          "https://www.va-dispatcher.world/api/v1/simbrief/oauth/callback",
      },
      expiresAt: schemaRef("DateTime"),
    },
  },
  SimbriefDispatchResponse: {
    type: "object",
    required: ["dispatch"],
    properties: { dispatch: schemaRef("SimbriefDispatch") },
  },
  CreateSimbriefDispatchResponse: {
    type: "object",
    required: ["dispatch", "dispatchUrl"],
    properties: {
      dispatch: schemaRef("SimbriefDispatch"),
      dispatchUrl: {
        type: "string",
        format: "uri",
        description:
          "Signed SimBrief Dispatch Redirect URL. Open it directly in the user's browser; do not proxy it through the API.",
      },
    },
  },
  SimbriefDispatchListResponse: {
    type: "object",
    required: ["items", "currentDispatchId"],
    properties: {
      items: { type: "array", items: schemaRef("SimbriefDispatch") },
      currentDispatchId: {
        ...schemaRef("NullableUuid"),
        description:
          "Newest canonical planning revision when its pilot assignment, material flight inputs, and immutable latest release still match the flight. A notes-only flight version change does not invalidate it.",
      },
    },
  },
  SimbriefCallbackResponse: {
    type: "object",
    required: ["dispatch"],
    properties: { dispatch: schemaRef("SimbriefCallbackDispatch") },
  },
  SimulatorDeviceResponse: {
    type: "object",
    required: ["device"],
    properties: { device: schemaRef("SimulatorDevice") },
  },
  SimulatorDeviceCreatedResponse: {
    type: "object",
    required: ["device", "token", "warning"],
    properties: {
      device: schemaRef("SimulatorDevice"),
      token: {
        type: "string",
        writeOnly: true,
        description:
          "One-time simulator-device bearer token. Store it in the MSFS client; it cannot be recovered later.",
      },
      warning: { type: "string" },
    },
  },
  SimulatorDeviceListResponse: {
    type: "object",
    required: ["items"],
    properties: {
      items: { type: "array", items: schemaRef("SimulatorDevice") },
    },
  },
  TelemetryIngestResponse: {
    type: "object",
    required: [
      "accepted",
      "flightId",
      "sequence",
      "receivedAt",
      "presence",
      "oooiEvents",
    ],
    properties: {
      accepted: { type: "boolean", enum: [true] },
      flightId: schemaRef("Uuid"),
      sequence: { type: "integer", minimum: 1 },
      receivedAt: schemaRef("DateTime"),
      presence: schemaRef("PresenceState"),
      oooiEvents: { type: "array", items: schemaRef("OooiEvent") },
    },
  },
  FlightTelemetryResponse: {
    type: "object",
    required: ["flight", "presence", "current", "track", "oooiEvents"],
    properties: {
      flight: schemaRef("FlightOooi"),
      presence: schemaRef("PresenceState"),
      current: {
        allOf: [schemaRef("FlightTelemetry")],
        nullable: true,
      },
      track: { type: "array", items: schemaRef("FlightTelemetry") },
      oooiEvents: { type: "array", items: schemaRef("OooiEvent") },
    },
  },
  DispatchTelemetryResponse: {
    type: "object",
    required: ["items", "summary", "generatedAt"],
    properties: {
      items: {
        type: "array",
        items: {
          allOf: [
            schemaRef("FlightTelemetry"),
            {
              type: "object",
              required: ["presence"],
              properties: { presence: schemaRef("PresenceState") },
            },
          ],
        },
      },
      summary: {
        type: "object",
        required: ["onlinePilots", "flyingPilots", "stalePilots", "definition"],
        properties: {
          onlinePilots: { type: "integer", minimum: 0 },
          flyingPilots: { type: "integer", minimum: 0 },
          stalePilots: { type: "integer", minimum: 0 },
          definition: { type: "string" },
        },
      },
      generatedAt: schemaRef("DateTime"),
    },
  },
  OooiCorrectionResponse: {
    type: "object",
    required: ["flight", "oooiEvents"],
    properties: {
      flight: schemaRef("FlightOooi"),
      oooiEvents: { type: "array", items: schemaRef("OooiEvent") },
    },
  },
  DispatchBoardResponse: {
    type: "object",
    required: [
      "flights",
      "airports",
      "metrics",
      "boardWindow",
      "scheduleRequestCounts",
    ],
    properties: {
      flights: { type: "array", items: schemaRef("DispatchFlight") },
      airports: {
        type: "array",
        description:
          "Positions of the departure and arrival airports of these flights. A code the bundled OurAirports list does not know is left out.",
        items: {
          type: "object",
          required: ["icao", "latitude", "longitude", "place"],
          properties: {
            icao: { type: "string" },
            latitude: { type: "number", minimum: -90, maximum: 90 },
            longitude: { type: "number", minimum: -180, maximum: 180 },
            place: { type: "string" },
          },
        },
      },
      metrics: {
        type: "object",
        required: [
          "window",
          "activeFlights",
          "onTimePerformance",
          "scheduledVsFinished",
        ],
        properties: {
          window: {
            type: "object",
            required: ["from", "toExclusive", "label"],
            properties: {
              from: schemaRef("DateTime"),
              toExclusive: schemaRef("DateTime"),
              label: { type: "string" },
            },
          },
          activeFlights: {
            type: "object",
            required: ["value", "definition"],
            properties: {
              value: { type: "integer", minimum: 0 },
              definition: { type: "string" },
            },
          },
          onTimePerformance: {
            type: "object",
            required: ["value", "onTime", "tracked", "eligible", "definition"],
            properties: {
              value: {
                type: "number",
                minimum: 0,
                maximum: 1,
                nullable: true,
              },
              onTime: { type: "integer", minimum: 0 },
              tracked: { type: "integer", minimum: 0 },
              eligible: { type: "integer", minimum: 0 },
              definition: { type: "string" },
            },
          },
          scheduledVsFinished: {
            type: "object",
            required: ["scheduled", "finished", "value", "definition"],
            properties: {
              scheduled: { type: "integer", minimum: 0 },
              finished: { type: "integer", minimum: 0 },
              value: {
                type: "number",
                minimum: 0,
                maximum: 1,
                nullable: true,
              },
              definition: { type: "string" },
            },
          },
        },
      },
      boardWindow: {
        type: "object",
        required: [
          "generatedAt",
          "overdueFrom",
          "upcomingTo",
          "overdueLookbackHours",
          "upcomingHorizonDays",
        ],
        properties: {
          generatedAt: schemaRef("DateTime"),
          overdueFrom: schemaRef("DateTime"),
          upcomingTo: schemaRef("DateTime"),
          overdueLookbackHours: { type: "integer", minimum: 1 },
          upcomingHorizonDays: { type: "integer", minimum: 1 },
        },
      },
      scheduleRequestCounts: {
        type: "object",
        additionalProperties: { type: "integer", minimum: 0 },
      },
    },
  },
  AcarsMessageListResponse: {
    type: "object",
    required: ["items", "nextCursor"],
    properties: {
      items: { type: "array", items: schemaRef("AcarsMessage") },
      nextCursor: { type: "string", nullable: true },
    },
  },
  AcarsMessageResponse: {
    type: "object",
    required: ["message"],
    properties: { message: schemaRef("AcarsMessage") },
  },
  SentAcarsMessageResponse: {
    type: "object",
    required: ["message"],
    properties: { message: schemaRef("SentAcarsMessage") },
  },
  SimulateAcarsResponse: {
    type: "object",
    required: ["queued", "to"],
    properties: {
      queued: { type: "boolean", example: true },
      to: { type: "string" },
    },
  },
  PollAcarsResponse: {
    type: "object",
    required: ["ok", "tenants", "messages"],
    properties: {
      ok: { type: "boolean", example: true },
      tenants: { type: "integer", minimum: 0 },
      messages: { type: "integer", minimum: 0 },
      skipped: { type: "string", nullable: true },
    },
  },
  SeedVsasResponse: {
    type: "object",
    required: ["ok", "tenant", "adminMembershipId"],
    properties: {
      ok: { type: "boolean", example: true },
      tenant: {
        type: "object",
        required: ["id", "slug", "name", "authOrgId", "hoppieStation"],
        properties: {
          id: schemaRef("Uuid"),
          slug: { type: "string" },
          name: { type: "string" },
          authOrgId: { type: "string" },
          hoppieStation: { type: "string", nullable: true },
        },
      },
      adminMembershipId: schemaRef("NullableUuid"),
    },
  },
};

const responses = {
  BadRequest: jsonResponse("The request or cursor is invalid.", {
    oneOf: [schemaRef("ErrorResponse"), schemaRef("ValidatorErrorResponse")],
  }),
  Unauthorized: jsonResponse(
    "Authentication is missing or invalid.",
    schemaRef("ErrorResponse"),
  ),
  Forbidden: jsonResponse(
    "The authenticated member does not have access.",
    schemaRef("ErrorResponse"),
  ),
  NotFound: jsonResponse(
    "The requested tenant-scoped resource does not exist.",
    schemaRef("ErrorResponse"),
  ),
  Conflict: jsonResponse(
    "The request conflicts with current state or violates a uniqueness rule.",
    schemaRef("ErrorResponse"),
  ),
  UnprocessableEntity: jsonResponse(
    "The request is valid but cannot be processed with the current configuration.",
    schemaRef("ErrorResponse"),
  ),
  UpstreamError: jsonResponse(
    "A configured upstream provider rejected or failed the request.",
    schemaRef("ErrorResponse"),
  ),
  TooManyRequests: jsonResponse(
    "The upstream provider is rate-limiting requests.",
    schemaRef("ErrorResponse"),
  ),
  GatewayTimeout: jsonResponse(
    "The upstream provider did not respond before the timeout.",
    schemaRef("ErrorResponse"),
  ),
  InternalError: jsonResponse(
    "An unexpected server error occurred.",
    schemaRef("ErrorResponse"),
  ),
  ServiceUnavailable: jsonResponse(
    "A required service or configuration is unavailable.",
    {
      oneOf: [schemaRef("ErrorResponse"), schemaRef("UnavailableResponse")],
    },
  ),
};

export const openApiDocument = {
  openapi: "3.0.3",
  info: {
    title: "VA Dispatch API",
    version: "0.1.0",
    description:
      "Multi-tenant REST API for Virtual Airline scheduling, live dispatch, flights, SimBrief flight planning, simulator telemetry, membership administration, and ACARS messaging. All tenant data is resolved from authenticated organization membership or a scoped simulator-device credential; clients never supply a tenant ID.",
    license: {
      name: "MIT",
      url: "https://opensource.org/licenses/MIT",
    },
  },
  externalDocs: {
    description: "VA Dispatch source repository",
    url: "https://github.com/shiftbloom-studio/va-dispatcher",
  },
  servers: [
    {
      url: "/api/v1",
      description: "Public same-origin API",
    },
    {
      url: "/v1",
      description: "Service-scoped alias when the /api prefix is stripped",
    },
  ],
  security: bearerOrDevSecurity,
  tags: [
    {
      name: "Health",
      description: "Service liveness and configuration state.",
    },
    { name: "Profile", description: "Current user and membership profile." },
    {
      name: "Tenant",
      description: "Virtual Airline settings and ACARS configuration.",
    },
    { name: "Members", description: "Tenant membership administration." },
    {
      name: "Audit",
      description: "Redacted, tenant-scoped administrative audit history.",
    },
    {
      name: "Privacy",
      description:
        "Dual-controlled retention, verified data-subject workflows, legal holds, bounded exports, and provider follow-up.",
    },
    {
      name: "Schedule requests",
      description: "Pilot schedule demand and dispatcher review.",
    },
    {
      name: "Flights",
      description: "Flight creation, assignment, and lifecycle transitions.",
    },
    {
      name: "SimBrief",
      description:
        "Navigraph account linking and tenant-scoped SimBrief flight-plan dispatches.",
    },
    {
      name: "Telemetry",
      description:
        "Scoped simulator-device credentials, assigned-flight telemetry, presence, and auditable OOOI timestamps.",
    },
    { name: "Dispatch", description: "Dispatcher operational views." },
    { name: "ACARS", description: "Tenant-scoped ACARS messaging." },
    {
      name: "Internal",
      description:
        "Secret-authenticated deployment and development operations.",
    },
  ],
  paths: {
    "/health": {
      servers: [
        { url: "/", description: "Direct service path" },
        { url: "/api", description: "Public rewrite-compatible path" },
      ],
      get: {
        tags: ["Health"],
        operationId: "getHealth",
        summary: "Get service health",
        description:
          "Returns liveness plus database availability and the active ACARS adapter. This endpoint does not perform a database round trip.",
        security: [],
        responses: {
          "200": jsonResponse(
            "Current service health.",
            schemaRef("HealthResponse"),
          ),
        },
      },
    },
    "/ready": {
      servers: [
        { url: "/", description: "Direct service path" },
        { url: "/api", description: "Public rewrite-compatible path" },
      ],
      get: {
        tags: ["Health"],
        operationId: "getReadiness",
        summary: "Verify workspace readiness",
        description:
          "Performs zero-row tenant and membership projections so PostgreSQL validates the schema required for authenticated workspace loading without reading tenant records.",
        security: [],
        responses: {
          "200": jsonResponse(
            "The database is configured and workspace schema is compatible.",
            schemaRef("ReadinessResponse"),
          ),
          "503": jsonResponse(
            "The database is unavailable or its workspace schema is incompatible.",
            schemaRef("ReadinessResponse"),
          ),
        },
      },
    },
    "/me": {
      get: {
        tags: ["Profile"],
        operationId: "getCurrentUser",
        summary: "Get the current user context",
        responses: {
          "200": jsonResponse(
            "Resolved user, membership, and tenant.",
            schemaRef("MeResponse"),
          ),
          ...authenticatedErrors,
        },
      },
      patch: {
        tags: ["Profile"],
        operationId: "updateCurrentUser",
        summary: "Update the current member profile",
        description:
          "Updates the caller's display name and/or personal aircraft ACARS callsign.",
        requestBody: jsonRequest(schemaRef("UpdateProfileInput")),
        responses: {
          "200": jsonResponse(
            "Updated membership profile.",
            schemaRef("MembershipResponse"),
          ),
          ...mutationErrors,
        },
      },
    },
    "/public/tenants/{slug}": {
      get: {
        tags: ["Tenant"],
        operationId: "getPublicTenantBrand",
        summary: "Get public tenant identity",
        description:
          "Returns only the name and visual identity needed before sign-in.",
        security: [],
        parameters: [
          {
            name: "slug",
            in: "path",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": jsonResponse(
            "Public tenant identity.",
            schemaRef("PublicTenantResponse"),
          ),
          "404": responseRef("NotFound"),
          "500": responseRef("InternalError"),
          "503": responseRef("ServiceUnavailable"),
        },
      },
    },
    "/public/tenant-logos/{slug}/{file}": {
      get: {
        tags: ["Tenant"],
        operationId: "getPublicTenantLogo",
        summary: "Get an organization logo",
        description:
          "Streams an uploaded organization logo. Logo keys are random and never reused, so responses are cached as immutable.",
        security: [],
        parameters: [
          {
            name: "slug",
            in: "path",
            required: true,
            schema: { type: "string" },
          },
          {
            name: "file",
            in: "path",
            required: true,
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": {
            description: "Logo image.",
            content: {
              "image/png": { schema: { type: "string", format: "binary" } },
              "image/jpeg": { schema: { type: "string", format: "binary" } },
              "image/webp": { schema: { type: "string", format: "binary" } },
            },
          },
          "404": responseRef("NotFound"),
          "500": responseRef("InternalError"),
        },
      },
    },
    "/tenant": {
      get: {
        tags: ["Tenant"],
        operationId: "getTenant",
        summary: "Get the current tenant",
        responses: {
          "200": jsonResponse(
            "Current Virtual Airline configuration.",
            schemaRef("Tenant"),
          ),
          ...resourceErrors,
        },
      },
      patch: {
        tags: ["Tenant"],
        operationId: "updateTenant",
        summary: "Update tenant settings",
        description: "Requires the admin role.",
        "x-required-role": "admin",
        requestBody: jsonRequest(schemaRef("UpdateTenantInput")),
        responses: {
          "200": jsonResponse(
            "Updated tenant settings.",
            schemaRef("TenantPatchResponse"),
          ),
          ...resourceErrors,
        },
      },
    },
    "/tenant/acars-config": {
      put: {
        tags: ["Tenant"],
        operationId: "configureTenantAcars",
        summary: "Configure and verify Hoppie ACARS",
        description:
          "Requires the admin role. Tests the supplied station/logon before encrypting and storing the logon. Omit hoppieLogon to retain an existing stored secret.",
        "x-required-role": "admin",
        requestBody: jsonRequest(schemaRef("AcarsConfigInput")),
        responses: {
          "200": jsonResponse(
            "Verified ACARS configuration state.",
            schemaRef("AcarsConfig"),
          ),
          ...acarsMutationErrors,
          "502": responseRef("UpstreamError"),
        },
      },
      delete: {
        tags: ["Tenant"],
        operationId: "clearTenantAcars",
        summary: "Clear the stored Hoppie logon",
        description:
          "Requires the admin role. The station name is retained while the encrypted secret and last-tested timestamp are removed.",
        "x-required-role": "admin",
        responses: {
          "200": jsonResponse(
            "Cleared ACARS configuration state.",
            schemaRef("AcarsConfig"),
          ),
          ...resourceErrors,
        },
      },
    },
    "/tenant/brand": {
      patch: {
        tags: ["Tenant"],
        operationId: "updateTenantBrand",
        summary: "Update the derived tenant theme",
        description:
          "Requires admin. The server stores one seed color and one presence level; clients derive all supporting tones.",
        "x-required-role": "admin",
        requestBody: jsonRequest(schemaRef("UpdateTenantBrandInput")),
        responses: {
          "200": jsonResponse(
            "Updated tenant identity.",
            schemaRef("TenantBrandResponse"),
          ),
          ...resourceErrors,
          "422": responseRef("UnprocessableEntity"),
        },
      },
    },
    "/tenant/brand/logo": {
      post: {
        tags: ["Tenant"],
        operationId: "uploadTenantLogo",
        summary: "Upload the tenant square logo",
        description:
          "Requires admin. Accepts one PNG, JPEG, or WebP logo up to 1 MB and replaces the previously stored logo.",
        "x-required-role": "admin",
        requestBody: {
          required: true,
          content: {
            "multipart/form-data": {
              schema: {
                type: "object",
                required: ["logo"],
                properties: {
                  logo: { type: "string", format: "binary" },
                },
              },
            },
          },
        },
        responses: {
          "201": jsonResponse(
            "Updated tenant identity.",
            schemaRef("TenantBrandResponse"),
          ),
          ...acarsMutationErrors,
          "502": responseRef("UpstreamError"),
        },
      },
      delete: {
        tags: ["Tenant"],
        operationId: "clearTenantLogo",
        summary: "Remove the uploaded tenant logo",
        description:
          "Requires admin. The generated initials fallback becomes active.",
        "x-required-role": "admin",
        responses: {
          "200": jsonResponse(
            "Updated tenant identity.",
            schemaRef("TenantBrandResponse"),
          ),
          ...resourceErrors,
        },
      },
    },
    "/tenant/acars-config/test": {
      post: {
        tags: ["Tenant"],
        operationId: "testTenantAcars",
        summary: "Test the stored Hoppie configuration",
        description: "Requires the admin role.",
        "x-required-role": "admin",
        responses: {
          "200": jsonResponse(
            "Tested ACARS configuration state.",
            schemaRef("AcarsConfig"),
          ),
          ...acarsMutationErrors,
          "502": responseRef("UpstreamError"),
        },
      },
    },
    "/membership-application": {
      get: {
        tags: ["Members"],
        operationId: "getMembershipApplication",
        summary: "Get the caller's tenant membership application",
        description:
          "Requires a verified user session, but no active organization membership. The tenant is resolved from the server-known slug.",
        parameters: [
          requiredQueryParameter("tenantSlug", "Virtual Airline tenant slug.", {
            type: "string",
            minLength: 1,
            maxLength: 80,
          }),
        ],
        responses: {
          "200": jsonResponse(
            "Application state and tenant application policy.",
            schemaRef("MembershipApplicationResponse"),
          ),
          ...resourceErrors,
        },
      },
      post: {
        tags: ["Members"],
        operationId: "submitMembershipApplication",
        summary: "Apply to join a tenant",
        description:
          "Requires a verified user session, but no active organization membership. A tenant administrator must approve the application before access becomes active.",
        requestBody: jsonRequest(schemaRef("MembershipApplicationInput")),
        responses: {
          "200": jsonResponse(
            "Submitted or existing application state.",
            schemaRef("MembershipApplicationResponse"),
          ),
          ...mutationErrors,
        },
      },
      delete: {
        tags: ["Members"],
        operationId: "cancelMembershipApplication",
        summary: "Cancel the caller's pending tenant application",
        parameters: [
          requiredQueryParameter("tenantSlug", "Virtual Airline tenant slug.", {
            type: "string",
            minLength: 1,
            maxLength: 80,
          }),
        ],
        responses: {
          "200": jsonResponse(
            "Closed application state.",
            schemaRef("MembershipApplicationResponse"),
          ),
          ...mutationErrors,
        },
      },
    },
    "/members/invitations": {
      get: {
        tags: ["Members"],
        operationId: "listOrganizationInvitations",
        summary: "List pending tenant invitations",
        description:
          "Requires the admin role. Pending invitations are not organization memberships and cannot be imported into the local tenant roster until accepted.",
        "x-required-role": "admin",
        parameters: [
          queryParameter("offset", "Zero-based page offset.", {
            type: "integer",
            minimum: 0,
            default: 0,
          }),
          queryParameter("limit", "Maximum invitations to return.", {
            type: "integer",
            minimum: 1,
            maximum: 100,
            default: 50,
          }),
        ],
        responses: {
          "200": jsonResponse(
            "Pending identity-provider organization invitations.",
            schemaRef("OrganizationInvitationListResponse"),
          ),
          ...authenticatedErrors,
        },
      },
      post: {
        tags: ["Members"],
        operationId: "createOrganizationInvitation",
        summary: "Invite a pilot or dispatcher",
        description:
          "Requires the admin role. Creates a identity-provider organization invitation with the tenant's configured expiry and sends acceptance through the tenant's public sign-in flow. After acceptance, first tenant access or directory sync creates a new local membership; an existing pending or disabled local record remains inactive for explicit administrator review.",
        "x-required-role": "admin",
        requestBody: jsonRequest(
          schemaRef("CreateOrganizationInvitationInput"),
        ),
        responses: {
          "200": jsonResponse(
            "Created invitation.",
            schemaRef("OrganizationInvitationMutationResponse"),
          ),
          ...mutationErrors,
        },
      },
    },
    "/members/invitations/{invitationId}": {
      delete: {
        tags: ["Members"],
        operationId: "revokeOrganizationInvitation",
        summary: "Revoke a pending tenant invitation",
        description: "Requires the admin role.",
        "x-required-role": "admin",
        parameters: [
          {
            name: "invitationId",
            in: "path",
            required: true,
            description: "identity-provider organization invitation ID.",
            schema: { type: "string" },
          },
        ],
        responses: {
          "200": jsonResponse(
            "Revoked invitation.",
            schemaRef("OrganizationInvitationMutationResponse"),
          ),
          ...mutationErrors,
        },
      },
    },
    "/members": {
      get: {
        tags: ["Members"],
        operationId: "listMembers",
        summary: "List tenant members",
        description: "Requires the dispatcher role or higher.",
        "x-required-role": "dispatcher",
        parameters: [
          queryParameter("search", "Search name, callsign, or user ID.", {
            type: "string",
            maxLength: 120,
          }),
          queryParameter(
            "role",
            "Filter by application role.",
            schemaRef("Role"),
          ),
          queryParameter(
            "status",
            "Filter by membership status.",
            schemaRef("MembershipStatus"),
          ),
          queryParameter(
            "cursor",
            "Opaque cursor returned by the previous member page.",
            { type: "string" },
          ),
          queryParameter("limit", "Maximum members to return.", {
            type: "integer",
            minimum: 1,
            maximum: 100,
            default: 100,
          }),
        ],
        responses: {
          "200": jsonResponse(
            "Tenant members.",
            schemaRef("MemberListResponse"),
          ),
          ...authenticatedErrors,
        },
      },
    },
    "/members/{id}": {
      patch: {
        tags: ["Members"],
        operationId: "updateMember",
        summary: "Update a tenant member",
        description: "Requires the admin role.",
        "x-required-role": "admin",
        parameters: [pathParameter("id", "Membership ID.")],
        requestBody: jsonRequest(schemaRef("UpdateMemberInput")),
        responses: {
          "200": jsonResponse(
            "Updated member.",
            schemaRef("MemberUpdateResponse"),
          ),
          ...mutationErrors,
        },
      },
      delete: {
        tags: ["Members"],
        operationId: "kickMember",
        summary: "Remove a member from the tenant",
        description:
          "Requires the admin role. Disables application access atomically before removing the identity-provider organization membership. Outstanding work requires an explicit active-pilot replacement.",
        "x-required-role": "admin",
        parameters: [pathParameter("id", "Membership ID.")],
        requestBody: jsonRequest(schemaRef("KickMemberInput")),
        responses: {
          "200": jsonResponse(
            "Disabled member and directory synchronization state.",
            schemaRef("MemberKickResponse"),
          ),
          ...mutationErrors,
        },
      },
    },
    "/members/{id}/application/approve": {
      post: {
        tags: ["Members"],
        operationId: "approveMembershipApplication",
        summary: "Approve a pending membership application",
        description:
          "Requires the admin role. Synchronizes identity-provider organization membership before activating the application membership.",
        "x-required-role": "admin",
        parameters: [pathParameter("id", "Membership application ID.")],
        requestBody: jsonRequest(
          schemaRef("MembershipApplicationDecisionInput"),
        ),
        responses: {
          "200": jsonResponse(
            "Approved and activated member.",
            schemaRef("MemberUpdateResponse"),
          ),
          ...mutationErrors,
        },
      },
    },
    "/members/{id}/application/reject": {
      post: {
        tags: ["Members"],
        operationId: "rejectMembershipApplication",
        summary: "Reject a pending membership application",
        description: "Requires the admin role.",
        "x-required-role": "admin",
        parameters: [pathParameter("id", "Membership application ID.")],
        responses: {
          "200": jsonResponse(
            "Rejected and closed application.",
            schemaRef("MemberUpdateResponse"),
          ),
          ...mutationErrors,
        },
      },
    },
    "/members/{id}/impact": {
      get: {
        tags: ["Members"],
        operationId: "getMemberWorkImpact",
        summary: "Inspect work affected by a member change",
        description:
          "Requires the admin role. Active flights block an ineligibility change; outstanding offers and open requests require an explicit active-pilot replacement.",
        "x-required-role": "admin",
        parameters: [pathParameter("id", "Membership ID.")],
        responses: {
          "200": jsonResponse(
            "Current operational impact.",
            schemaRef("MemberWorkImpact"),
          ),
          ...resourceErrors,
        },
      },
    },
    "/members/sync": {
      post: {
        tags: ["Members"],
        operationId: "syncMembers",
        summary: "Synchronize members from the identity provider",
        description:
          "Requires the admin role. Pages the complete accepted organization-membership directory; pending organization invitations and application-wide account invitations are not members and are not imported. Missing stable user IDs and locally pending or disabled memberships are reported as incomplete skipped entries; local inactive state is never reactivated or rewritten by sync. Per-member changes and audits are atomic. If the final aggregate audit fails, the response reports summaryAuditRecorded=false without incorrectly claiming prior changes rolled back. In local development bypass mode the operation returns without contacting the identity provider.",
        "x-required-role": "admin",
        responses: {
          "200": jsonResponse(
            "Synchronization result.",
            schemaRef("SyncMembersResponse"),
          ),
          ...authenticatedErrors,
        },
      },
    },
    "/audit-events": {
      get: {
        tags: ["Audit"],
        operationId: "listAuditEvents",
        summary: "List redacted tenant audit events",
        description:
          "Requires the admin role. Results are ordered newest first and provider payloads, credentials, tokens, and other secret-bearing metadata fields are redacted.",
        "x-required-role": "admin",
        parameters: [
          ...paginationParameters,
          queryParameter("action", "Filter by exact audit action.", {
            type: "string",
            maxLength: 120,
          }),
          queryParameter("entityType", "Filter by exact entity type.", {
            type: "string",
            maxLength: 120,
          }),
          queryParameter(
            "actorMembershipId",
            "Filter by actor membership.",
            schemaRef("Uuid"),
          ),
          queryParameter("from", "Include events at or after this instant.", {
            type: "string",
            format: "date-time",
          }),
          queryParameter("to", "Include events at or before this instant.", {
            type: "string",
            format: "date-time",
          }),
        ],
        responses: {
          "200": jsonResponse(
            "A page of redacted audit events.",
            schemaRef("AuditEventListResponse"),
          ),
          ...authenticatedErrors,
        },
      },
    },
    "/audit-events/export": {
      get: {
        tags: ["Audit"],
        operationId: "exportAuditEvents",
        summary: "Export a bounded redacted audit page",
        description:
          "Requires the admin role. Returns at most 1,000 events and a next cursor when additional events remain. The response is marked no-store and downloaded as JSON.",
        "x-required-role": "admin",
        parameters: [
          queryParameter("cursor", "Continue a previous bounded export.", {
            type: "string",
          }),
          queryParameter("limit", "Maximum events in this export file.", {
            type: "integer",
            minimum: 1,
            maximum: 1000,
            default: 500,
          }),
          queryParameter("action", "Filter by exact audit action.", {
            type: "string",
            maxLength: 120,
          }),
          queryParameter("entityType", "Filter by exact entity type.", {
            type: "string",
            maxLength: 120,
          }),
          queryParameter(
            "actorMembershipId",
            "Filter by actor membership.",
            schemaRef("Uuid"),
          ),
          queryParameter("from", "Include events at or after this instant.", {
            type: "string",
            format: "date-time",
          }),
          queryParameter("to", "Include events at or before this instant.", {
            type: "string",
            format: "date-time",
          }),
        ],
        responses: {
          "200": {
            description: "A bounded redacted JSON audit export.",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: [
                    "generatedAt",
                    "filters",
                    "itemCount",
                    "nextCursor",
                    "items",
                  ],
                  properties: {
                    generatedAt: schemaRef("DateTime"),
                    filters: schemaRef("ArbitraryObject"),
                    itemCount: { type: "integer", minimum: 0, maximum: 1000 },
                    nextCursor: { type: "string", nullable: true },
                    items: { type: "array", items: schemaRef("AuditEvent") },
                  },
                },
              },
            },
          },
          ...authenticatedErrors,
        },
      },
    },
    "/schedule-requests": {
      post: {
        tags: ["Schedule requests"],
        operationId: "createScheduleRequest",
        summary: "Create a schedule request",
        description:
          "Creates an availability request owned by the authenticated pilot. Dispatcher and administrator memberships cannot create pilot requests.",
        "x-required-role": "pilot",
        requestBody: jsonRequest(schemaRef("CreateScheduleRequestInput")),
        responses: {
          "201": jsonResponse(
            "Created schedule request.",
            schemaRef("ScheduleRequestResponse"),
          ),
          ...authenticatedErrors,
        },
      },
      get: {
        tags: ["Schedule requests"],
        operationId: "listScheduleRequests",
        summary: "List visible schedule requests",
        description:
          "Pilots see only their own requests; dispatchers and admins see the tenant queue.",
        parameters: [
          ...paginationParameters,
          queryParameter(
            "status",
            "Filter by lifecycle status.",
            schemaRef("ScheduleRequestStatus"),
          ),
        ],
        responses: {
          "200": jsonResponse(
            "A page of schedule requests.",
            schemaRef("ScheduleRequestListResponse"),
          ),
          ...authenticatedErrors,
        },
      },
    },
    "/schedule-requests/{id}": {
      get: {
        tags: ["Schedule requests"],
        operationId: "getScheduleRequest",
        summary: "Get a schedule request and fulfillment counts",
        description:
          "Returns uncapped fulfillment counts. Retrieve linked flight history through the cursor-paginated GET /flights?scheduleRequestId=... collection.",
        parameters: [pathParameter("id", "Schedule request ID.")],
        responses: {
          "200": jsonResponse(
            "Schedule request detail.",
            schemaRef("ScheduleRequestDetailResponse"),
          ),
          ...resourceErrors,
        },
      },
      patch: {
        tags: ["Schedule requests"],
        operationId: "updateScheduleRequest",
        summary: "Edit a pending schedule request",
        description:
          "Only the owning pilot may edit. expectedVersion provides optimistic concurrency. Dispatchers do not edit pilot availability; starting review locks the request. Every edit is normalized server-side and rejected when non-cancelled linked flights exist.",
        parameters: [pathParameter("id", "Schedule request ID.")],
        requestBody: jsonRequest(schemaRef("UpdateScheduleRequestInput")),
        responses: {
          "200": jsonResponse(
            "Updated schedule request.",
            schemaRef("ScheduleRequestResponse"),
          ),
          ...mutationErrors,
        },
      },
    },
    "/schedule-requests/{id}/cancel": {
      post: {
        tags: ["Schedule requests"],
        operationId: "cancelScheduleRequest",
        summary: "Cancel a schedule request",
        description:
          "The owning pilot may cancel their request; dispatchers and admins may cancel any tenant request. The caller must explicitly preserve linked flights or transactionally cancel draft, offered, accepted, and briefed records. Active and terminal flight history is always preserved.",
        parameters: [pathParameter("id", "Schedule request ID.")],
        requestBody: jsonRequest(schemaRef("CancelScheduleRequestInput")),
        responses: {
          "200": jsonResponse(
            "Cancelled schedule request.",
            schemaRef("ScheduleRequestResponse"),
          ),
          ...mutationErrors,
        },
      },
    },
    "/schedule-requests/{id}/review": {
      post: {
        tags: ["Schedule requests"],
        operationId: "reviewScheduleRequest",
        summary: "Move a schedule request into review",
        description: "Requires the dispatcher role or higher.",
        "x-required-role": "dispatcher",
        parameters: [pathParameter("id", "Schedule request ID.")],
        requestBody: jsonRequest(
          schemaRef("ExpectedScheduleRequestVersionInput"),
        ),
        responses: {
          "200": jsonResponse(
            "Schedule request in review.",
            schemaRef("ScheduleRequestResponse"),
          ),
          ...mutationErrors,
        },
      },
    },
    "/schedule-requests/{id}/reject": {
      post: {
        tags: ["Schedule requests"],
        operationId: "rejectScheduleRequest",
        summary: "Reject a schedule request",
        description: "Requires the dispatcher role or higher.",
        "x-required-role": "dispatcher",
        parameters: [pathParameter("id", "Schedule request ID.")],
        requestBody: jsonRequest(schemaRef("RejectScheduleRequestInput")),
        responses: {
          "200": jsonResponse(
            "Rejected schedule request.",
            schemaRef("ScheduleRequestResponse"),
          ),
          ...mutationErrors,
        },
      },
    },
    "/flights": {
      post: {
        tags: ["Flights"],
        operationId: "createFlight",
        summary: "Create a flight",
        description:
          "Creates an ad-hoc flight and requires the dispatcher role or higher. ETA must be after ETD. Offered flights require an active pilot in the current tenant. Schedule-linked offers must use POST /flights/bulk so request state, cumulative capacity, flights, and audits commit atomically.",
        "x-required-role": "dispatcher",
        requestBody: jsonRequest(schemaRef("CreateFlightInput")),
        responses: {
          "201": jsonResponse("Created flight.", schemaRef("FlightResponse")),
          ...mutationErrors,
        },
      },
      get: {
        tags: ["Flights"],
        operationId: "listFlights",
        summary: "List visible flights",
        description:
          "Pilots see only assigned flights; dispatchers and admins see all tenant flights. Results use a stable newest-scheduled-departure-first order with a deterministic tie-breaker.",
        parameters: [
          ...flightPaginationParameters,
          queryParameter(
            "status",
            "Comma-separated FlightStatus values. Empty or unknown values are rejected and duplicates are ignored.",
            {
              type: "string",
              example: "offered,accepted",
            },
          ),
          queryParameter(
            "fromEtd",
            "Earliest estimated departure time.",
            schemaRef("DateTime"),
          ),
          queryParameter(
            "toEtd",
            "Latest estimated departure time.",
            schemaRef("DateTime"),
          ),
          queryParameter(
            "scheduleRequestId",
            "Filter by linked schedule request.",
            schemaRef("Uuid"),
          ),
        ],
        responses: {
          "200": jsonResponse(
            "A page of flights.",
            schemaRef("FlightListResponse"),
          ),
          ...authenticatedErrors,
        },
      },
    },
    "/logbook": {
      get: {
        tags: ["Flights"],
        operationId: "getLogbook",
        summary: "Get your own logbook totals",
        description:
          "Totals, routes and airports of the caller's own completed flights in the current tenant. Every role sees only their own logbook.",
        parameters: logbookFilterParameters,
        responses: {
          "200": jsonResponse("Logbook totals.", schemaRef("LogbookResponse")),
          ...authenticatedErrors,
        },
      },
    },
    "/logbook/flights": {
      get: {
        tags: ["Flights"],
        operationId: "listLogbookFlights",
        summary: "List your own completed flights",
        description:
          "The caller's own completed flights in the current tenant, newest scheduled departure first. Takes the same filters as the totals.",
        parameters: [...flightPaginationParameters, ...logbookFilterParameters],
        responses: {
          "200": jsonResponse(
            "A page of logbook flights.",
            schemaRef("LogbookFlightListResponse"),
          ),
          ...authenticatedErrors,
        },
      },
    },
    "/flights/bulk": {
      post: {
        tags: ["Flights"],
        operationId: "bulkCreateFlights",
        summary: "Create offered flights for a schedule request",
        description:
          "Requires the dispatcher role or higher and a caller-generated Idempotency-Key. The request must be in review or partially fulfilled, expectedRequestVersion must match, and the batch cannot exceed the cumulative remaining non-cancelled flight count. Request locking serializes competing batches; the durable idempotency result, ordered flight IDs, request status/version, canonical flights, and audits commit atomically. A replay with the same key and canonical payload returns the original ordered result even after the request becomes fulfilled; reusing the key with a different payload returns 409. Every flight is assigned to the requesting active pilot, ETA must be after ETD, and the full flight must fit one normalized detailed availability interval. Pilot assignment overrides to another member are rejected.",
        "x-required-role": "dispatcher",
        parameters: [
          requiredHeaderParameter(
            "Idempotency-Key",
            "Caller-generated key scoped to the current tenant and schedule request. Reuse only for an exact retry of the same canonical payload.",
            { type: "string", minLength: 1, maxLength: 200 },
          ),
        ],
        requestBody: jsonRequest(schemaRef("BulkCreateFlightsInput")),
        responses: {
          "201": jsonResponse(
            "Original durable fulfillment result, whether newly committed or safely replayed.",
            schemaRef("BulkFlightsResponse"),
          ),
          ...mutationErrors,
        },
      },
    },
    "/flights/{id}": {
      get: {
        tags: ["Flights"],
        operationId: "getFlight",
        summary: "Get a flight",
        parameters: [pathParameter("id", "Flight ID.")],
        responses: {
          "200": jsonResponse(
            "Flight, current release, immutable release revisions, and progress events.",
            schemaRef("FlightDetailResponse"),
          ),
          ...resourceErrors,
        },
      },
      patch: {
        tags: ["Flights"],
        operationId: "updateFlight",
        summary: "Update a flight",
        description:
          "Requires the dispatcher role or higher and expectedVersion. The merged flight must retain ETA after ETD, an active-pilot assignment when operational, and request-owner plus detailed-availability invariants when request-linked. Flight number, route, schedule, equipment, and pilot assignment changes are material: accepted and scheduled flights return to offered for renewed pilot acceptance, pilot/time changes advance the assignment revision, and material active-flight edits are blocked. Dispatcher-notes-only edits remain accepted or scheduled and are audited. Terminal flights are immutable.",
        "x-required-role": "dispatcher",
        parameters: [pathParameter("id", "Flight ID.")],
        requestBody: jsonRequest(schemaRef("UpdateFlightInput")),
        responses: {
          "200": jsonResponse("Updated flight.", schemaRef("FlightResponse")),
          ...mutationErrors,
        },
      },
    },
    "/flights/{id}/offer": {
      post: {
        tags: ["Flights"],
        operationId: "offerFlight",
        summary: "Offer a flight to its assigned pilot",
        description: "Requires the dispatcher role or higher.",
        "x-required-role": "dispatcher",
        parameters: [pathParameter("id", "Flight ID.")],
        requestBody: jsonRequest(schemaRef("ExpectedFlightVersionInput")),
        responses: {
          "200": jsonResponse("Offered flight.", schemaRef("FlightResponse")),
          ...mutationErrors,
        },
      },
    },
    "/flights/{id}/accept": {
      post: {
        tags: ["Flights"],
        operationId: "acceptFlight",
        summary: "Accept an assigned flight",
        description: "Only the assigned pilot can accept the flight.",
        parameters: [pathParameter("id", "Flight ID.")],
        requestBody: jsonRequest(schemaRef("ExpectedFlightVersionInput")),
        responses: {
          "200": jsonResponse("Accepted flight.", schemaRef("FlightResponse")),
          ...mutationErrors,
        },
      },
    },
    "/flights/{id}/decline": {
      post: {
        tags: ["Flights"],
        operationId: "declineFlight",
        summary: "Decline an assigned flight",
        description: "Only the assigned pilot can decline the flight.",
        parameters: [pathParameter("id", "Flight ID.")],
        requestBody: jsonRequest(schemaRef("VersionedFlightReasonInput")),
        responses: {
          "200": jsonResponse("Declined flight.", schemaRef("FlightResponse")),
          ...mutationErrors,
        },
      },
    },
    "/flights/{id}/cancel": {
      post: {
        tags: ["Flights"],
        operationId: "cancelFlight",
        summary: "Cancel a flight",
        description:
          "Dispatchers and admins may cancel tenant flights. An assigned pilot may cancel only in an allowed lifecycle state.",
        parameters: [pathParameter("id", "Flight ID.")],
        requestBody: jsonRequest(schemaRef("VersionedFlightReasonInput")),
        responses: {
          "200": jsonResponse("Cancelled flight.", schemaRef("FlightResponse")),
          ...mutationErrors,
        },
      },
    },
    "/flights/{id}/status": {
      post: {
        tags: ["Flights"],
        operationId: "updateFlightStatus",
        summary: "Advance the operational flight status",
        description:
          "Requires dispatcher. Active and completed are audited fallback transitions; a flight becomes Scheduled only by publishing a complete release.",
        "x-required-role": "dispatcher",
        parameters: [pathParameter("id", "Flight ID.")],
        requestBody: jsonRequest(schemaRef("UpdateFlightStatusInput")),
        responses: {
          "200": jsonResponse(
            "Updated flight status.",
            schemaRef("FlightResponse"),
          ),
          ...mutationErrors,
        },
      },
    },
    "/flights/{id}/reoffer": {
      post: {
        tags: ["Flights"],
        operationId: "reofferDeclinedFlight",
        summary: "Create a replacement offer for a declined flight",
        description:
          "Requires the dispatcher role or higher. The declined source remains immutable. A new offered flight links back through replacesFlightId. Request-linked replacements remain assigned to the requesting pilot; ad-hoc replacements may choose another active pilot. Concurrent attempts create at most one replacement; a losing request receives 409 details containing the existing replacement so the client can navigate to it.",
        "x-required-role": "dispatcher",
        parameters: [pathParameter("id", "Declined source flight ID.")],
        requestBody: jsonRequest(schemaRef("ReofferFlightInput")),
        responses: {
          "201": jsonResponse(
            "Created replacement offer.",
            schemaRef("FlightResponse"),
          ),
          ...mutationErrors,
        },
      },
    },
    "/simbrief/oauth/callback": {
      get: {
        tags: ["SimBrief"],
        operationId: "completeNavigraphOauth",
        summary: "Complete Navigraph account authorization",
        description:
          "Public Authorization Code callback registered with Navigraph. Exactly one of code or error must be supplied with the one-time state. The server consumes the state, exchanges the code with S256 PKCE, and stores only the stable account identity.",
        security: [],
        parameters: [
          requiredQueryParameter(
            "state",
            "One-time OAuth state returned by Navigraph.",
            {
              type: "string",
              pattern: "^v1\\.[A-Za-z0-9_-]{22}\\.[A-Za-z0-9_-]{43}$",
            },
          ),
          queryParameter(
            "code",
            "Authorization code returned after consent. Mutually exclusive with error.",
            { type: "string", minLength: 1, maxLength: 4096 },
          ),
          queryParameter(
            "error",
            "OAuth error returned when authorization is denied. Mutually exclusive with code.",
            {
              type: "string",
              pattern: "^[A-Za-z0-9_]{1,64}$",
            },
          ),
        ],
        responses: {
          "200": jsonResponse(
            "Connected Navigraph identity and SimBrief account state.",
            schemaRef("SimbriefConnectionResponse"),
          ),
          "400": responseRef("BadRequest"),
          "401": responseRef("Unauthorized"),
          "409": responseRef("Conflict"),
          "429": responseRef("TooManyRequests"),
          "500": responseRef("InternalError"),
          "502": responseRef("UpstreamError"),
          "503": responseRef("ServiceUnavailable"),
          "504": responseRef("GatewayTimeout"),
        },
      },
    },
    "/simbrief/callback": {
      get: {
        tags: ["SimBrief"],
        operationId: "completeSimbriefDispatch",
        summary: "Complete a SimBrief dispatch redirect",
        description:
          "Public, one-time callback reached after SimBrief generation. The server verifies the callback token, fetches the OFP by static ID, checks its pilot and route identifiers, and stores the result.",
        security: [],
        parameters: [
          requiredQueryParameter(
            "dispatchId",
            "Pending SimBrief dispatch ID.",
            schemaRef("Uuid"),
          ),
          requiredQueryParameter(
            "token",
            "One-time callback token embedded in the signed Dispatch Redirect URL.",
            {
              type: "string",
              pattern: "^[A-Za-z0-9_-]{43}$",
            },
          ),
        ],
        responses: {
          "200": jsonResponse(
            "Completed dispatch summary.",
            schemaRef("SimbriefCallbackResponse"),
          ),
          "400": responseRef("BadRequest"),
          "401": responseRef("Unauthorized"),
          "409": responseRef("Conflict"),
          "429": responseRef("TooManyRequests"),
          "500": responseRef("InternalError"),
          "502": responseRef("UpstreamError"),
          "504": responseRef("GatewayTimeout"),
        },
      },
    },
    "/simbrief/connection": {
      get: {
        tags: ["SimBrief"],
        operationId: "getSimbriefConnection",
        summary: "Get the current member's SimBrief connection",
        description:
          "Reports the separate numeric SimBrief Pilot ID and Navigraph OAuth identity states without exposing the Navigraph subject or any OAuth token.",
        responses: {
          "200": jsonResponse(
            "Current connection state.",
            schemaRef("SimbriefConnectionResponse"),
          ),
          ...resourceErrors,
        },
      },
      put: {
        tags: ["SimBrief"],
        operationId: "connectSimbriefPilotId",
        summary: "Connect a numeric SimBrief Pilot ID",
        description:
          "Stores the member's numeric SimBrief Pilot ID. The ID becomes verified only after a generated OFP returns with the same account identifier.",
        requestBody: jsonRequest(schemaRef("ConnectSimbriefInput")),
        responses: {
          "200": jsonResponse(
            "Updated connection state.",
            schemaRef("SimbriefConnectionResponse"),
          ),
          ...mutationErrors,
        },
      },
      delete: {
        tags: ["SimBrief"],
        operationId: "disconnectSimbriefAccount",
        summary: "Disconnect SimBrief and Navigraph account data",
        description:
          "Clears the current member's SimBrief Pilot ID, verification state, and Navigraph identity link. Existing flight-plan records remain subject to the configured retention policy.",
        responses: {
          "200": jsonResponse(
            "Disconnected connection state.",
            schemaRef("SimbriefConnectionResponse"),
          ),
          ...resourceErrors,
        },
      },
    },
    "/simbrief/oauth/start": {
      post: {
        tags: ["SimBrief"],
        operationId: "startNavigraphOauth",
        summary: "Start Navigraph account authorization",
        description:
          "Creates short-lived, single-use, server-authenticated OAuth state and an encrypted S256 PKCE verifier record. Open the returned authorizationUrl in the user's browser. Requires configured Navigraph credentials and TENANT_SECRETS_KEY.",
        responses: {
          "200": jsonResponse(
            "One-time Navigraph authorization URL.",
            schemaRef("NavigraphOauthStartResponse"),
          ),
          ...resourceErrors,
        },
      },
    },
    "/flights/{flightId}/simbrief/dispatches": {
      get: {
        tags: ["SimBrief"],
        operationId: "listSimbriefDispatchRevisions",
        summary: "List SimBrief planning revisions for a flight",
        parameters: [pathParameter("flightId", "Flight ID.")],
        responses: {
          "200": jsonResponse(
            "Newest-first immutable preparation and OFP history.",
            schemaRef("SimbriefDispatchListResponse"),
          ),
          ...resourceErrors,
        },
      },
      post: {
        tags: ["SimBrief"],
        operationId: "prepareSimbriefDispatch",
        summary: "Save a dispatcher planning revision",
        description:
          "Dispatchers and admins atomically prepare the current immutable dispatch release without using a personal SimBrief account. Route, alternate, cruise level, units, and remarks are server-derived from that release; the pilot reviews SimBrief's passenger/freight split before generation. Dispatcher attribution comes from active authenticated context. Stale flight, assignment, or release revisions fail with 409.",
        parameters: [pathParameter("flightId", "Flight ID.")],
        requestBody: jsonRequest(schemaRef("CreateSimbriefDispatchInput")),
        responses: {
          "201": jsonResponse(
            "Created prepared planning revision.",
            schemaRef("SimbriefDispatchResponse"),
          ),
          ...mutationErrors,
          "422": responseRef("UnprocessableEntity"),
        },
      },
    },
    "/flights/{flightId}/simbrief/dispatches/{dispatchId}/generate": {
      post: {
        tags: ["SimBrief"],
        operationId: "generatePreparedSimbriefDispatch",
        summary: "Launch a prepared plan in the assigned pilot's account",
        description:
          "Only the assigned pilot may attach their connected numeric Pilot ID and receive the signed SimBrief Dispatch Redirect URL. The API atomically rejects obsolete revisions and revisions whose assignment, route, schedule, or aircraft snapshot no longer matches the flight. Hoppie, Navigraph, or SimBrief provider traffic is never proxied through a browser API client.",
        parameters: [
          pathParameter("flightId", "Flight ID."),
          pathParameter("dispatchId", "Prepared SimBrief revision ID."),
        ],
        responses: {
          "200": jsonResponse(
            "Pending dispatch and signed browser URL.",
            schemaRef("CreateSimbriefDispatchResponse"),
          ),
          ...mutationErrors,
          "422": responseRef("UnprocessableEntity"),
        },
      },
    },
    "/flights/{flightId}/simbrief": {
      get: {
        tags: ["SimBrief"],
        operationId: "getLatestSimbriefDispatch",
        summary: "Get the latest SimBrief dispatch for a flight",
        description:
          "Returns the latest pending or ready dispatch and its stored OFP. Pilots can read their own assigned flight; dispatchers and admins can read any tenant flight.",
        parameters: [pathParameter("flightId", "Flight ID.")],
        responses: {
          "200": jsonResponse(
            "Latest SimBrief dispatch.",
            schemaRef("SimbriefDispatchResponse"),
          ),
          ...resourceErrors,
        },
      },
    },
    "/flights/{flightId}/simbrief/dispatches/{dispatchId}": {
      get: {
        tags: ["SimBrief"],
        operationId: "getSimbriefDispatch",
        summary: "Get a SimBrief dispatch",
        parameters: [
          pathParameter("flightId", "Flight ID."),
          pathParameter("dispatchId", "SimBrief dispatch ID."),
        ],
        responses: {
          "200": jsonResponse(
            "SimBrief dispatch detail.",
            schemaRef("SimbriefDispatchResponse"),
          ),
          ...resourceErrors,
        },
      },
    },
    "/flights/{flightId}/simbrief/dispatches/{dispatchId}/sync": {
      post: {
        tags: ["SimBrief"],
        operationId: "syncSimbriefDispatch",
        summary: "Retry fetching a generated SimBrief OFP",
        description:
          "Idempotently fetches and verifies the OFP when the browser callback was interrupted after generation.",
        parameters: [
          pathParameter("flightId", "Flight ID."),
          pathParameter("dispatchId", "SimBrief dispatch ID."),
        ],
        responses: {
          "200": jsonResponse(
            "Ready SimBrief dispatch, or the already stored result.",
            schemaRef("SimbriefDispatchResponse"),
          ),
          ...mutationErrors,
          "429": responseRef("TooManyRequests"),
          "502": responseRef("UpstreamError"),
          "504": responseRef("GatewayTimeout"),
        },
      },
    },
    "/flights/{id}/confirm-assignment": {
      post: {
        tags: ["Flights"],
        operationId: "confirmFlightAssignment",
        summary: "Confirm the current assignment revision",
        description:
          "Only the assigned pilot can confirm the current revision.",
        parameters: [pathParameter("id", "Flight ID.")],
        responses: {
          "200": jsonResponse(
            "Confirmed assignment.",
            schemaRef("FlightResponse"),
          ),
          ...mutationErrors,
        },
      },
    },
    "/telemetry/ingest": {
      post: {
        tags: ["Telemetry"],
        operationId: "ingestSimulatorTelemetry",
        summary: "Ingest one assigned-flight simulator sample",
        description:
          "Authenticates with a one-time-issued simulator-device token. Samples are sequence checked, rate limited, and accepted only for the device owner's assigned eligible flight. A short single-writer lease prevents multiple devices from racing one flight. Deterministic phase changes may atomically record OOOI timestamps and provenance.",
        security: simulatorDeviceSecurity,
        requestBody: jsonRequest(schemaRef("TelemetryIngestInput")),
        responses: {
          "200": jsonResponse(
            "Accepted current state and any OOOI transition recorded by this sample.",
            schemaRef("TelemetryIngestResponse"),
          ),
          "400": responseRef("BadRequest"),
          "401": responseRef("Unauthorized"),
          "404": responseRef("NotFound"),
          "409": responseRef("Conflict"),
          "429": responseRef("TooManyRequests"),
          "500": responseRef("InternalError"),
          "503": responseRef("ServiceUnavailable"),
        },
      },
    },
    "/telemetry/devices": {
      get: {
        tags: ["Telemetry"],
        operationId: "listSimulatorDevices",
        summary: "List the current member's simulator devices",
        responses: {
          "200": jsonResponse(
            "Simulator devices without credential material.",
            schemaRef("SimulatorDeviceListResponse"),
          ),
          ...authenticatedErrors,
        },
      },
      post: {
        tags: ["Telemetry"],
        operationId: "createSimulatorDevice",
        summary: "Create a simulator-device credential",
        description:
          "Creates a member-scoped device and returns its bearer token exactly once. The API stores only a keyed token verifier.",
        requestBody: jsonRequest(schemaRef("CreateSimulatorDeviceInput")),
        responses: {
          "201": jsonResponse(
            "Created device and one-time credential.",
            schemaRef("SimulatorDeviceCreatedResponse"),
          ),
          ...mutationErrors,
        },
      },
    },
    "/telemetry/devices/{id}": {
      delete: {
        tags: ["Telemetry"],
        operationId: "revokeSimulatorDevice",
        summary: "Revoke one owned simulator device",
        parameters: [pathParameter("id", "Simulator device ID.")],
        responses: {
          "200": jsonResponse(
            "Revoked device without credential material.",
            schemaRef("SimulatorDeviceResponse"),
          ),
          ...resourceErrors,
        },
      },
    },
    "/flights/{id}/telemetry": {
      get: {
        tags: ["Telemetry"],
        operationId: "getFlightTelemetry",
        summary: "Get current presence, retained track, and OOOI provenance",
        description:
          "Assigned pilots can read their own flight. Dispatchers and admins can read tenant flights. The optional history is bounded; current presence is computed from the latest server receipt time.",
        parameters: [
          pathParameter("id", "Flight ID."),
          queryParameter(
            "trackLimit",
            "Newest retained track samples to return. Use zero for current state only.",
            { type: "integer", minimum: 0, maximum: 500, default: 100 },
          ),
        ],
        responses: {
          "200": jsonResponse(
            "Current telemetry, bounded history, and OOOI provenance.",
            schemaRef("FlightTelemetryResponse"),
          ),
          ...resourceErrors,
        },
      },
    },
    "/flights/{id}/oooi": {
      patch: {
        tags: ["Telemetry"],
        operationId: "correctFlightOooi",
        summary: "Correct or clear flight OOOI timestamps",
        description:
          "Requires the dispatcher role or higher and the current expectedVersion. The versioned timestamp changes, manual provenance events, and audit record are committed atomically after chronological validation.",
        "x-required-role": "dispatcher",
        parameters: [pathParameter("id", "Flight ID.")],
        requestBody: jsonRequest(schemaRef("OooiCorrectionInput")),
        responses: {
          "200": jsonResponse(
            "Corrected timestamps and full provenance history.",
            schemaRef("OooiCorrectionResponse"),
          ),
          ...mutationErrors,
          "422": responseRef("UnprocessableEntity"),
        },
      },
    },
    "/dispatch/telemetry": {
      get: {
        tags: ["Telemetry"],
        operationId: "listDispatchTelemetry",
        summary: "List tenant current telemetry for dispatcher monitoring",
        description:
          "Requires the dispatcher role or higher. Returns each retained current sample with a server-computed online, stale, or disconnected presence state plus distinct online, airborne, and stale pilot counts based on each pilot's newest trusted server receipt.",
        "x-required-role": "dispatcher",
        responses: {
          "200": jsonResponse(
            "Tenant-scoped current telemetry snapshot.",
            schemaRef("DispatchTelemetryResponse"),
          ),
          ...authenticatedErrors,
        },
      },
    },
    "/flights/{id}/release": {
      post: {
        tags: ["Flights"],
        operationId: "publishDispatchRelease",
        summary: "Publish an immutable dispatch release revision",
        description:
          "Requires dispatcher. Fetches a live AviationWeather.gov snapshot, then atomically inserts the immutable release, advances the flight version, moves an initial Accepted flight to Scheduled (stored internally as briefed), and records its audit. Every replacement release invalidates stale SimBrief preparations.",
        "x-required-role": "dispatcher",
        parameters: [pathParameter("id", "Flight ID.")],
        requestBody: jsonRequest(schemaRef("DispatchReleaseInput")),
        responses: {
          "200": jsonResponse(
            "Published release and current flight.",
            schemaRef("DispatchReleaseResponse"),
          ),
          ...acarsMutationErrors,
        },
      },
    },
    "/flights/{id}/start": {
      post: {
        tags: ["Flights"],
        operationId: "startFlight",
        summary: "Record a web flight start",
        description:
          "The assigned pilot may start a scheduled flight; dispatchers retain an audited fallback. Pilot start confirms the current assignment revision.",
        parameters: [pathParameter("id", "Flight ID.")],
        responses: {
          "200": jsonResponse("Active flight.", schemaRef("FlightResponse")),
          ...mutationErrors,
        },
      },
    },
    "/flights/{id}/finish": {
      post: {
        tags: ["Flights"],
        operationId: "finishFlight",
        summary: "Record a web flight finish",
        description:
          "The assigned pilot may finish an active flight; dispatchers retain an audited fallback.",
        parameters: [pathParameter("id", "Flight ID.")],
        responses: {
          "200": jsonResponse("Finished flight.", schemaRef("FlightResponse")),
          ...mutationErrors,
        },
      },
    },
    "/dispatch/board": {
      get: {
        tags: ["Dispatch"],
        operationId: "getDispatchBoard",
        summary: "Get the live dispatch board",
        description:
          "Requires the dispatcher role or higher. Accepted and briefed flights are shown from 24 hours before generation through seven days ahead, with past-ETD records classified into the overdue lane. Offered flights remain in Flight Management. Active flights are unbounded by ETD, and completed flights from the current UTC month remain visible in the Finished lane. Older records remain directly accessible outside the live board.",
        "x-required-role": "dispatcher",
        responses: {
          "200": jsonResponse(
            "Windowed and lane-classified flights with schedule-request counts.",
            schemaRef("DispatchBoardResponse"),
          ),
          ...authenticatedErrors,
        },
      },
    },
    "/dispatch/inbox": {
      get: {
        tags: ["Dispatch"],
        operationId: "getDispatchInbox",
        summary: "Get the latest ACARS inbox page",
        description: "Requires the dispatcher role or higher.",
        "x-required-role": "dispatcher",
        responses: {
          "200": jsonResponse(
            "Latest ACARS messages.",
            schemaRef("AcarsMessageListResponse"),
          ),
          ...authenticatedErrors,
        },
      },
    },
    "/acars/messages": {
      get: {
        tags: ["ACARS"],
        operationId: "listAcarsMessages",
        summary: "List ACARS messages",
        description: "Requires the dispatcher role or higher.",
        "x-required-role": "dispatcher",
        parameters: [
          ...paginationParameters,
          queryParameter(
            "direction",
            "Filter by message direction.",
            schemaRef("AcarsDirection"),
          ),
          queryParameter(
            "flightId",
            "Filter by linked flight.",
            schemaRef("Uuid"),
          ),
          queryParameter(
            "station",
            "Match either the sender or recipient station.",
            { type: "string" },
          ),
        ],
        responses: {
          "200": jsonResponse(
            "A page of ACARS messages.",
            schemaRef("AcarsMessageListResponse"),
          ),
          ...authenticatedErrors,
        },
      },
      post: {
        tags: ["ACARS"],
        operationId: "sendAcarsMessage",
        summary: "Send an ACARS telex",
        description:
          "Requires the dispatcher role or higher. Messages are persisted only after the configured provider accepts the send.",
        "x-required-role": "dispatcher",
        requestBody: jsonRequest(schemaRef("SendAcarsMessageInput")),
        responses: {
          "201": jsonResponse(
            "Sent ACARS message.",
            schemaRef("SentAcarsMessageResponse"),
          ),
          ...acarsMutationErrors,
          "502": responseRef("UpstreamError"),
        },
      },
    },
    "/acars/messages/{id}": {
      get: {
        tags: ["ACARS"],
        operationId: "getAcarsMessage",
        summary: "Get an ACARS message",
        description: "Requires the dispatcher role or higher.",
        "x-required-role": "dispatcher",
        parameters: [pathParameter("id", "ACARS message ID.")],
        responses: {
          "200": jsonResponse(
            "ACARS message detail.",
            schemaRef("AcarsMessageResponse"),
          ),
          ...resourceErrors,
        },
      },
    },
    "/acars/simulate": {
      post: {
        tags: ["ACARS"],
        operationId: "simulateAcarsMessage",
        summary: "Simulate an inbound ACARS message",
        description:
          "Development/test fixture for the mock ACARS adapter. Requires the dispatcher role or higher and returns 404 in production or when the mock adapter is disabled.",
        "x-required-role": "dispatcher",
        requestBody: jsonRequest(schemaRef("SimulateAcarsInput")),
        responses: {
          "201": jsonResponse(
            "Queued and synchronously ingested mock message.",
            schemaRef("SimulateAcarsResponse"),
          ),
          ...resourceErrors,
        },
      },
    },
    "/internal/cron/acars-poll": {
      get: {
        tags: ["Internal"],
        operationId: "pollAcarsGet",
        summary: "Poll configured Hoppie tenants",
        description:
          "Manual trigger; the Worker's scheduled handler runs the same job every minute. Authenticate with CRON_SECRET as a bearer token.",
        security: cronSecurity,
        responses: {
          "200": jsonResponse(
            "Polling summary.",
            schemaRef("PollAcarsResponse"),
          ),
          "401": responseRef("Unauthorized"),
          "500": responseRef("InternalError"),
          "503": responseRef("ServiceUnavailable"),
        },
      },
      post: {
        tags: ["Internal"],
        operationId: "pollAcarsPost",
        summary: "Poll configured Hoppie tenants",
        description:
          "Manual POST form. Authenticate with CRON_SECRET as a bearer token.",
        security: cronSecurity,
        responses: {
          "200": jsonResponse(
            "Polling summary.",
            schemaRef("PollAcarsResponse"),
          ),
          "401": responseRef("Unauthorized"),
          "500": responseRef("InternalError"),
          "503": responseRef("ServiceUnavailable"),
        },
      },
    },
    "/internal/cron/privacy-lifecycle": cronPath(
      "Process bounded privacy lifecycle work",
      "Schedules due dry runs or approved automatic executions and processes a bounded number of resumable checkpoints. Authenticate with CRON_SECRET.",
      "runPrivacyLifecycle",
    ),
    "/privacy/policies/active": adminPrivacyGet(
      "Get the active retention policy",
      "getActivePrivacyPolicy",
    ),
    "/privacy/policies": adminPrivacyPost(
      "Create a retention policy draft",
      "createPrivacyPolicy",
      {
        requestBody: jsonRequest({
          type: "object",
          additionalProperties: false,
          required: ["config"],
          properties: {
            config: schemaRef("PrivacyRetentionPolicyConfig"),
          },
        }),
      },
    ),
    "/privacy/policies/{id}/approve": adminPrivacyPost(
      "Approve and activate a retention policy",
      "approvePrivacyPolicy",
      { parameters: [pathParameter("id", "Privacy policy ID.")] },
    ),
    "/privacy/retention/runs": adminPrivacyPost(
      "Queue a dry run or confirmed execution",
      "queuePrivacyRetentionRun",
      {
        requestBody: jsonRequest(schemaRef("PrivacyRetentionRunInput")),
      },
    ),
    "/privacy/retention/runs/{id}": adminPrivacyGet(
      "Get retention-run progress and report",
      "getPrivacyRetentionRun",
      { parameters: [pathParameter("id", "Privacy retention-run ID.")] },
    ),
    "/privacy/retention/runs/{id}/retry": adminPrivacyPost(
      "Resume a failed retention checkpoint",
      "retryPrivacyRetentionRun",
      { parameters: [pathParameter("id", "Privacy retention-run ID.")] },
    ),
    "/privacy/requests": adminPrivacyPost(
      "Create a verified privacy workflow",
      "createPrivacyRequest",
      {
        requestBody: jsonRequest(schemaRef("PrivacySubjectRequestInput")),
      },
    ),
    "/privacy/requests/{id}": adminPrivacyGet(
      "Get a privacy workflow and provider tasks",
      "getPrivacyRequest",
      { parameters: [pathParameter("id", "Privacy request ID.")] },
    ),
    "/privacy/requests/{id}/verify": adminPrivacyPost(
      "Record subject verification",
      "verifyPrivacyRequest",
      { parameters: [pathParameter("id", "Privacy request ID.")] },
    ),
    "/privacy/requests/{id}/approve": adminPrivacyPost(
      "Second-approve destructive processing",
      "approvePrivacyRequest",
      { parameters: [pathParameter("id", "Privacy request ID.")] },
    ),
    "/privacy/requests/{id}/retry": adminPrivacyPost(
      "Retry a formerly held destructive workflow",
      "retryPrivacyRequest",
      { parameters: [pathParameter("id", "Privacy request ID.")] },
    ),
    "/privacy/requests/{id}/process": adminPrivacyPost(
      "Process an approved privacy workflow",
      "processPrivacyRequest",
      {
        parameters: [pathParameter("id", "Privacy request ID.")],
        requestBody: optionalJsonRequest(
          {
            type: "object",
            additionalProperties: false,
            properties: { confirmation: { type: "string" } },
          },
          "Exact confirmation is required only for destructive processing.",
        ),
      },
    ),
    "/privacy/requests/{id}/export": adminPrivacyGet(
      "Export one bounded verified data page",
      "exportPrivacyRequestPage",
      {
        parameters: [
          pathParameter("id", "Privacy request ID."),
          queryParameter(
            "cursor",
            "Authenticated opaque cursor returned by the previous export page.",
            {
              type: "string",
              maxLength: 1_000,
            },
          ),
          queryParameter("limit", "Maximum records in this export page.", {
            type: "integer",
            minimum: 1,
            maximum: 500,
            default: 100,
          }),
        ],
      },
    ),
    "/privacy/legal-holds": adminPrivacyPost(
      "Create a pending legal hold",
      "createPrivacyLegalHold",
      {
        requestBody: jsonRequest(schemaRef("PrivacyLegalHoldInput")),
      },
    ),
    "/privacy/legal-holds/{id}/approve": adminPrivacyPost(
      "Second-approve a legal hold",
      "approvePrivacyLegalHold",
      { parameters: [pathParameter("id", "Privacy legal-hold ID.")] },
    ),
    "/privacy/legal-holds/{id}/release": adminPrivacyPost(
      "Release an active legal hold",
      "releasePrivacyLegalHold",
      { parameters: [pathParameter("id", "Privacy legal-hold ID.")] },
    ),
    "/privacy/external-tasks/{id}": {
      patch: adminPrivacyOperation(
        "Record provider or backup follow-up",
        "updatePrivacyExternalTask",
        {
          parameters: [pathParameter("id", "Privacy external-task ID.")],
          requestBody: jsonRequest(schemaRef("PrivacyExternalTaskUpdateInput")),
        },
      ),
    },
    "/internal/seed/vsas": {
      post: {
        tags: ["Internal"],
        operationId: "seedVsas",
        summary: "Seed or repair the vSAS development tenant",
        description:
          "Authenticate with CRON_SECRET. Local non-production development may instead use AUTH_DEV_BYPASS.",
        security: [
          ...cronSecurity,
          { devUserId: [], devOrgId: [], devRole: [] },
        ],
        requestBody: optionalJsonRequest(
          schemaRef("SeedVsasInput"),
          "Optional seed overrides.",
        ),
        responses: {
          "200": jsonResponse(
            "Seeded tenant and optional admin membership.",
            schemaRef("SeedVsasResponse"),
          ),
          "400": responseRef("BadRequest"),
          "401": responseRef("Unauthorized"),
          "500": responseRef("InternalError"),
          "503": responseRef("ServiceUnavailable"),
        },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description:
          "stem access token (ML-DSA-65 JWT, typ at+jwt) for this API. Send X-Tenant-Slug with the Virtual Airline slug; the token's orgs claim must contain that tenant's organization. Without the header, the token's organizations that are registered Virtual Airlines decide: the only one, else the primary team (primary_org) when it is one of them; otherwise the API answers 403 with the matching tenant slugs in details.tenants.",
      },
      devUserId: {
        type: "apiKey",
        in: "header",
        name: "X-Dev-User-Id",
        description:
          "Local development identity. Used only when AUTH_DEV_BYPASS=true outside production.",
      },
      devOrgId: {
        type: "apiKey",
        in: "header",
        name: "X-Dev-Org-Id",
        description: "Local development organization ID.",
      },
      devRole: {
        type: "apiKey",
        in: "header",
        name: "X-Dev-Role",
        description: "Local development role: pilot, dispatcher, or admin.",
      },
      cronBearerAuth: {
        type: "http",
        scheme: "bearer",
        description: "CRON_SECRET for internal deployment operations.",
      },
      simulatorDeviceBearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "VA-Dispatch-Simulator-Device",
        description:
          "Member-scoped simulator-device token returned once by POST /telemetry/devices. Tokens are revocable and never recoverable from the API.",
      },
    },
    schemas,
    responses,
  },
} as const;
