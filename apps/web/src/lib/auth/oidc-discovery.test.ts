import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { discover } from "@/lib/auth/oidc";

const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
  const issuer = new URL(String(input)).origin;
  return Response.json({
    authorization_endpoint: `${issuer}/api/auth/oauth2/authorize`,
    token_endpoint: `${issuer}/api/auth/oauth2/token`,
    jwks_uri: `${issuer}/api/auth/jwks`,
  });
});

const discoveryCalls = (issuer: string) =>
  fetchMock.mock.calls.filter(([input]) =>
    String(input).startsWith(`${issuer}/.well-known/`),
  ).length;

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe("discovery", () => {
  it("caches only a settled document, never a pending lookup", async () => {
    // On Workers a pending promise dies with the request that created it, so
    // concurrent first lookups must not share one.
    const issuer = "https://stem-concurrent.example.test";
    await Promise.all([discover(issuer), discover(issuer)]);
    expect(discoveryCalls(issuer)).toBe(2);

    await discover(issuer);
    expect(discoveryCalls(issuer)).toBe(2);
  });

  it("does not cache a failed lookup", async () => {
    const issuer = "https://stem-flaky.example.test";
    fetchMock.mockImplementationOnce(async () =>
      Response.json({ error: "unavailable" }, { status: 503 }),
    );
    await expect(discover(issuer)).rejects.toThrow("discovery failed");
    await expect(discover(issuer)).resolves.toMatchObject({
      token_endpoint: `${issuer}/api/auth/oauth2/token`,
    });
    expect(discoveryCalls(issuer)).toBe(2);
  });
});
