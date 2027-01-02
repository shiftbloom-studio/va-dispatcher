import { webcrypto } from "node:crypto";
import { exportJWK, generateKeyPair, SignJWT, type JWK } from "jose";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type { AuthConfig } from "@/lib/auth/config";
import {
  CLIENT_IP_HEADER,
  exchangeCode,
  refreshTokens,
  verifyIdToken,
} from "@/lib/auth/oidc";

const ISSUER = "https://stem-oidc.example.test";
const TOKEN_ENDPOINT = `${ISSUER}/api/auth/oauth2/token`;
const JWKS_URI = `${ISSUER}/api/auth/jwks`;

const config = {
  issuer: ISSUER,
  clientId: "va-client",
  clientSecret: "va-secret",
  resource: "https://va.example.test/api",
} as AuthConfig;

/** stem's signing algorithm, plus classical ones that are refused. */
const ALGORITHMS = {
  "ML-DSA-65": "ML-DSA-65",
  EdDSA: "Ed25519",
  ES256: "ES256",
} as const;
type Alg = keyof typeof ALGORITHMS;

const signingKeys = {} as Record<
  Alg,
  Awaited<ReturnType<typeof generateKeyPair>>["privateKey"]
>;
const jwks: JWK[] = [];

function unsignedJwt(payload: Record<string, unknown>) {
  const part = (value: unknown) =>
    btoa(JSON.stringify(value))
      .replace(/=+$/, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");
  return `${part({ alg: "none" })}.${part(payload)}.`;
}

function idToken(alg: Alg, nonce = "nonce-1") {
  return new SignJWT({
    nonce,
    name: "Test Pilot",
    email: "pilot@example.test",
  })
    .setProtectedHeader({ alg, kid: alg })
    .setIssuer(ISSUER)
    .setAudience(config.clientId)
    .setSubject("user-1")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(signingKeys[alg]);
}

const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.endsWith("/.well-known/openid-configuration")) {
    return Response.json({
      authorization_endpoint: `${ISSUER}/api/auth/oauth2/authorize`,
      token_endpoint: TOKEN_ENDPOINT,
      jwks_uri: JWKS_URI,
    });
  }
  if (url === JWKS_URI) return Response.json({ keys: jwks });
  return Response.json({
    access_token: unsignedJwt({ exp: Math.floor(Date.now() / 1000) + 600 }),
    refresh_token: "refresh-2",
  });
});

function tokenCallHeaders(): Headers {
  const call = fetchMock.mock.calls.find(
    ([input]) => String(input) === TOKEN_ENDPOINT,
  ) as unknown as [string, RequestInit] | undefined;
  return new Headers(call?.[1].headers);
}

beforeAll(async () => {
  // jsdom has no WebCrypto; Node's has Ed25519 and ML-DSA.
  vi.stubGlobal("crypto", webcrypto);
  for (const [alg, keyType] of Object.entries(ALGORITHMS)) {
    const pair = await generateKeyPair(keyType);
    signingKeys[alg as Alg] = pair.privateKey;
    jwks.push({ ...(await exportJWK(pair.publicKey)), kid: alg, alg });
  }
});

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe("token requests", () => {
  it("passes the person's IP on for stem's rate limits", async () => {
    await refreshTokens(config, "refresh-1", "203.0.113.7");
    expect(tokenCallHeaders().get(CLIENT_IP_HEADER)).toBe("203.0.113.7");

    fetchMock.mockClear();
    await exchangeCode(config, {
      code: "code-1",
      codeVerifier: "verifier",
      redirectUri: "https://va.example.test/auth/callback",
      clientIp: "2001:db8::1",
    });
    expect(tokenCallHeaders().get(CLIENT_IP_HEADER)).toBe("2001:db8::1");
  });

  it("leaves the header out when the IP is unknown", async () => {
    await refreshTokens(config, "refresh-1", null);
    const headers = tokenCallHeaders();
    expect(headers.get("Authorization")).toMatch(/^Basic /);
    expect(headers.has(CLIENT_IP_HEADER)).toBe(false);
  });
});

describe("ID token verification", () => {
  it("accepts an ID token signed with ML-DSA-65", async () => {
    await expect(
      verifyIdToken(config, await idToken("ML-DSA-65"), "nonce-1"),
    ).resolves.toEqual({
      sub: "user-1",
      name: "Test Pilot",
      email: "pilot@example.test",
    });
  });

  it.each(["EdDSA", "ES256"] as const)(
    "rejects an ID token signed with %s, even when its key is published",
    async (alg) => {
      await expect(
        verifyIdToken(config, await idToken(alg), "nonce-1"),
      ).rejects.toMatchObject({ code: "ERR_JOSE_ALG_NOT_ALLOWED" });
    },
  );

  it("rejects an ML-DSA-65 ID token with another nonce", async () => {
    await expect(
      verifyIdToken(config, await idToken("ML-DSA-65", "other"), "nonce-1"),
    ).rejects.toThrow("nonce");
  });
});
