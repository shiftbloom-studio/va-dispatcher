import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.stubGlobal("crypto", webcrypto);

const mocks = vi.hoisted(() => ({ refreshTokens: vi.fn() }));

vi.mock("@/lib/auth/oidc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/oidc")>()),
  refreshTokens: mocks.refreshTokens,
}));

import type { AuthConfig } from "@/lib/auth/config";
import { TokenRequestError } from "@/lib/auth/oidc";
import { seal, unseal } from "@/lib/auth/seal";
import {
  deleteSession,
  ensureFreshSession,
  readSession,
  safeReturnTo,
  sealSession,
  type Session,
} from "@/lib/auth/session";

const config: AuthConfig = {
  issuer: "https://stem.example.test",
  clientId: "va",
  clientSecret: "secret",
  resource: "https://va.example.test/api",
  sessionSecret: "a-session-secret-that-is-long-enough-for-tests",
};

const now = () => Math.floor(Date.now() / 1000);

function session(overrides: Partial<Session> = {}): Session {
  return {
    sub: "user-1",
    name: "Pilot",
    email: "pilot@example.test",
    accessToken: "access-1",
    accessTokenExpiresAt: now() + 600,
    refreshToken: "refresh-1",
    idToken: "id-1",
    ...overrides,
  };
}

describe("cookie sealing", () => {
  it("round-trips and rejects tampering, other secrets, and other purposes", async () => {
    const sealed = await seal({ a: 1 }, config.sessionSecret, "session");
    await expect(
      unseal(sealed, config.sessionSecret, "session"),
    ).resolves.toEqual({ a: 1 });
    await expect(
      unseal(`${sealed}x`, config.sessionSecret, "session"),
    ).resolves.toBeNull();
    await expect(
      unseal(sealed, `${config.sessionSecret}!`, "session"),
    ).resolves.toBeNull();
    await expect(
      unseal(sealed, config.sessionSecret, "auth-transaction"),
    ).resolves.toBeNull();
    await expect(
      unseal("garbage", config.sessionSecret, "session"),
    ).resolves.toBeNull();
  });

  it("stores the session encrypted", async () => {
    const sealed = await sealSession(session(), config);
    expect(sealed).not.toContain("access-1");
    await expect(readSession(sealed, config)).resolves.toMatchObject({
      sub: "user-1",
    });
  });
});

describe("session store", () => {
  it("keeps the tokens server-side under a random id", async () => {
    const first = await readSession(
      await sealSession(session(), config),
      config,
    );
    const second = await readSession(
      await sealSession(session(), config),
      config,
    );
    expect(first?.id).toMatch(/^[\w-]{43}$/);
    expect(second?.id).not.toBe(first?.id);
    expect(first).toMatchObject({ accessToken: "access-1", idToken: "id-1" });
  });

  it("writes a refreshed session back under the same id", async () => {
    const cookie = await sealSession(session(), config);
    const current = await readSession(cookie, config);
    const rotated = await sealSession(
      { ...current!, accessToken: "access-2", refreshToken: "refresh-2" },
      config,
    );
    const read = await readSession(rotated, config);
    expect(read).toMatchObject({
      id: current!.id,
      accessToken: "access-2",
      refreshToken: "refresh-2",
    });
    // The previous cookie value points at the same, now rotated entry.
    await expect(readSession(cookie, config)).resolves.toMatchObject({
      refreshToken: "refresh-2",
    });
  });

  it("ends the session when its entry is deleted", async () => {
    const cookie = await sealSession(session(), config);
    await deleteSession(await readSession(cookie, config));
    await expect(readSession(cookie, config)).resolves.toBeNull();
  });

  it("ignores a cookie sealed with another secret", async () => {
    const cookie = await sealSession(session(), config);
    await expect(
      readSession(cookie, {
        ...config,
        sessionSecret: `${config.sessionSecret}!`,
      }),
    ).resolves.toBeNull();
  });

  it("still reads a cookie from before the store, without an id", async () => {
    const legacy = await seal(session(), config.sessionSecret, "session");
    const read = await readSession(legacy, config);
    expect(read).toMatchObject({ sub: "user-1", accessToken: "access-1" });
    expect(read?.id).toBeUndefined();
    // Its next write moves it to the store.
    const moved = await readSession(await sealSession(read!, config), config);
    expect(moved?.id).toMatch(/^[\w-]{43}$/);
  });
});

describe("session refresh", () => {
  beforeEach(() => {
    mocks.refreshTokens.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it("keeps a fresh token without calling the provider", async () => {
    await expect(ensureFreshSession(session(), config)).resolves.toMatchObject({
      kind: "fresh",
    });
    expect(mocks.refreshTokens).not.toHaveBeenCalled();
  });

  it("rotates the refresh token shortly before expiry", async () => {
    mocks.refreshTokens.mockResolvedValue({
      accessToken: "access-2",
      accessTokenExpiresAt: now() + 600,
      refreshToken: "refresh-2",
      idToken: null,
    });
    const result = await ensureFreshSession(
      session({ accessTokenExpiresAt: now() + 30 }),
      config,
      "203.0.113.7",
    );
    expect(mocks.refreshTokens).toHaveBeenCalledWith(
      config,
      "refresh-1",
      "203.0.113.7",
    );
    expect(result).toMatchObject({
      kind: "refreshed",
      session: {
        accessToken: "access-2",
        refreshToken: "refresh-2",
        idToken: "id-1",
      },
    });
  });

  it("ends the session when the provider rejects the grant", async () => {
    mocks.refreshTokens.mockImplementation(async () => {
      throw new TokenRequestError(400, "invalid_grant");
    });
    await expect(
      ensureFreshSession(session({ accessTokenExpiresAt: now() + 30 }), config),
    ).resolves.toEqual({ kind: "expired" });
  });

  it("rides out a provider outage while the token is still valid", async () => {
    mocks.refreshTokens.mockImplementation(async () => {
      throw new TokenRequestError(503, null);
    });
    await expect(
      ensureFreshSession(session({ accessTokenExpiresAt: now() + 30 }), config),
    ).resolves.toMatchObject({ kind: "fresh" });
    await expect(
      ensureFreshSession(session({ accessTokenExpiresAt: now() - 1 }), config),
    ).resolves.toEqual({ kind: "expired" });
  });
});

describe("post-sign-in destinations", () => {
  it.each([
    ["/vsas/portal?x=1", "/vsas/portal?x=1"],
    [null, "/"],
    ["https://evil.example", "/"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
  ])("%s becomes %s", (input, expected) => {
    expect(safeReturnTo(input)).toBe(expected);
  });

  it("keeps a session with two ~5 KB ML-DSA-65 tokens under the cookie size limit", async () => {
    const orgs = Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [
        crypto.randomUUID(),
        i ? "pilot" : "owner",
      ]),
    );
    // An ML-DSA-65 signature is 3309 bytes: 4412 base64url characters.
    const jwt = (claims: object) =>
      `${"e".repeat(48)}.${btoa(JSON.stringify(claims))}.${"s".repeat(4412)}`;
    const common = {
      iss: config.issuer,
      sub: crypto.randomUUID(),
      aud: config.resource,
      exp: now() + 600,
      iat: now(),
      jti: crypto.randomUUID(),
      email: "someone.with.a.long.address@example.test",
      name: "Someone With A Fairly Long Display Name",
    };
    const accessToken = jwt({
      ...common,
      client_id: "va-client",
      azp: "va-client",
      scope: "openid profile email offline_access orgs",
      email_verified: true,
      orgs,
    });
    const idToken = jwt({
      ...common,
      aud: config.clientId,
      nonce: "n".repeat(43),
    });
    expect(accessToken.length).toBeGreaterThan(5000);
    expect(idToken.length).toBeGreaterThan(4500);
    const sealed = await sealSession(
      session({ accessToken, idToken, refreshToken: "r".repeat(64) }),
      config,
    );
    // Browsers drop a Set-Cookie over 4096 bytes, name and attributes included.
    expect(sealed.length + 100).toBeLessThan(4096);
    // The tokens stay whole in the store.
    await expect(readSession(sealed, config)).resolves.toMatchObject({
      accessToken,
      idToken,
    });
  });
});
