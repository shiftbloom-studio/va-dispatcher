import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { Hono } from "hono";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { setDbForTests, type Db } from "../db/client.js";
import { loadEnv, resetEnvCache } from "../env.js";
import { AppError } from "../lib/errors.js";
import { errorHandler } from "../middleware/error.js";
import { requireUser, type AppVariables } from "../middleware/auth.js";
import { setAccessTokenKeysForTests, verifyAccessToken } from "./token.js";

const ISSUER = "https://auth.example.test";
const AUDIENCE = "va-dispatch-api";
const CLIENT_ID = "va-client";

/** stem's signing algorithm, plus classical ones that are refused. */
const ALGORITHMS = {
  "ML-DSA-65": "ML-DSA-65",
  EdDSA: "Ed25519",
  ES256: "ES256",
} as const;
type Alg = keyof typeof ALGORITHMS;

const privateKeys = {} as Record<
  Alg,
  Awaited<ReturnType<typeof generateKeyPair>>["privateKey"]
>;

async function token(
  claims: Record<string, unknown>,
  options: {
    issuer?: string;
    audience?: string;
    subject?: string | null;
    typ?: string;
    clientId?: string;
    alg?: Alg;
  } = {},
) {
  const alg = options.alg ?? "ML-DSA-65";
  const jwt = new SignJWT({ azp: options.clientId ?? CLIENT_ID, ...claims })
    .setProtectedHeader({
      alg,
      kid: alg,
      typ: options.typ ?? "at+jwt",
    })
    .setIssuer(options.issuer ?? ISSUER)
    .setAudience(options.audience ?? AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("5m");
  if (options.subject !== null) jwt.setSubject(options.subject ?? "user_1");
  return jwt.sign(privateKeys[alg]);
}

describe("access token verification", () => {
  beforeAll(async () => {
    const keys = [];
    for (const [alg, keyType] of Object.entries(ALGORITHMS)) {
      const pair = await generateKeyPair(keyType);
      privateKeys[alg as Alg] = pair.privateKey;
      keys.push({ ...(await exportJWK(pair.publicKey)), kid: alg, alg });
    }
    setAccessTokenKeysForTests(createLocalJWKSet({ keys }));
  });

  beforeEach(() => {
    resetEnvCache();
    loadEnv({
      NODE_ENV: "test",
      AUTH_ISSUER: ISSUER,
      AUTH_AUDIENCE: AUDIENCE,
      AUTH_CLIENT_ID: CLIENT_ID,
    });
  });

  afterEach(() => resetEnvCache());

  it("returns the user, profile claims, and organization roles", async () => {
    await expect(
      verifyAccessToken(
        await token({
          orgs: { org_1: "dispatcher", org_2: "owner", org_3: 7 },
          email: "pilot@example.test",
          email_verified: true,
          name: "Test Pilot",
        }),
      ),
    ).resolves.toEqual({
      userId: "user_1",
      orgs: { org_1: "dispatcher", org_2: "owner" },
      primaryOrg: null,
      email: "pilot@example.test",
      emailVerified: true,
      name: "Test Pilot",
      signIn: { method: "unknown", at: null },
    });
  });

  it("reads how and when the person signed in", async () => {
    const signedInAt = Math.floor(Date.now() / 1000) - 30;
    await expect(
      verifyAccessToken(
        await token({ auth_method: "passkey", signed_in_at: signedInAt }),
      ),
    ).resolves.toMatchObject({
      signIn: { method: "passkey", at: signedInAt },
    });
    await expect(
      verifyAccessToken(
        await token({ auth_method: "webauthn", signed_in_at: "yesterday" }),
      ),
    ).resolves.toMatchObject({ signIn: { method: "unknown", at: null } });
  });

  it("keeps the primary team only when it is one of the organizations", async () => {
    await expect(
      verifyAccessToken(
        await token({ orgs: { org_1: "member" }, primary_org: "org_1" }),
      ),
    ).resolves.toMatchObject({ primaryOrg: "org_1" });
    await expect(
      verifyAccessToken(
        await token({ orgs: { org_1: "member" }, primary_org: "org_9" }),
      ),
    ).resolves.toMatchObject({ primaryOrg: null });
  });

  it("accepts a token without organizations", async () => {
    await expect(verifyAccessToken(await token({ orgs: {} }))).resolves.toEqual(
      {
        userId: "user_1",
        orgs: {},
        primaryOrg: null,
        email: null,
        emailVerified: false,
        name: null,
        signIn: { method: "unknown", at: null },
      },
    );
  });

  it.each([
    ["a foreign issuer", { issuer: "https://evil.example.test" }],
    ["a foreign audience", { audience: "another-api" }],
    ["no subject", { subject: null }],
    ["an ID token type", { typ: "JWT" }],
    ["another client", { clientId: "other-client" }],
  ])("rejects a token with %s", async (_label, options) => {
    const result = verifyAccessToken(
      await token({ orgs: { org_1: "member" } }, options),
    );
    await expect(result).rejects.toBeInstanceOf(AppError);
    await expect(result).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("fails closed when the identity provider is not configured", async () => {
    resetEnvCache();
    loadEnv({ NODE_ENV: "test" });
    await expect(verifyAccessToken(await token({}))).rejects.toMatchObject({
      code: "INTERNAL",
    });
  });

  it("accepts a token signed with ML-DSA-65", async () => {
    await expect(
      verifyAccessToken(
        await token({ orgs: { org_1: "member" } }, { alg: "ML-DSA-65" }),
      ),
    ).resolves.toMatchObject({
      userId: "user_1",
      orgs: { org_1: "member" },
    });
  });

  it.each(["EdDSA", "ES256"] as const)(
    "rejects a token signed with %s, even when its key is published",
    async (alg) => {
      const result = verifyAccessToken(
        await token({ orgs: { org_1: "member" } }, { alg }),
      );
      await expect(result).rejects.toBeInstanceOf(AppError);
      await expect(result).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    },
  );

  it("accepts a ~5 KB ML-DSA-65 bearer token in the auth middleware", async () => {
    const app = new Hono<{ Variables: AppVariables }>();
    app.onError(errorHandler);
    app.use("*", requireUser);
    app.get("/", (c) => c.json(c.get("authUser")));
    const bearer = await token(
      { email: "pilot@example.test", email_verified: true },
      { alg: "ML-DSA-65" },
    );
    // The 3309-byte signature alone is 4412 base64url characters.
    expect(bearer.length).toBeGreaterThan(4500);

    setDbForTests({} as Db);
    try {
      const response = await app.request("/", {
        headers: { Authorization: `Bearer ${bearer}` },
      });
      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toMatchObject({
        authUserId: "user_1",
        email: "pilot@example.test",
      });
    } finally {
      setDbForTests(null);
    }
  });
});
