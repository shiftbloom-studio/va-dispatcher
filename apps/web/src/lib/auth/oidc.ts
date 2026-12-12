import "server-only";

import { createRemoteJWKSet, customFetch, decodeJwt, jwtVerify } from "jose";

import type { AuthConfig } from "@/lib/auth/config";
import { identityFetch } from "@/lib/auth/identity-fetch";

type Discovery = {
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  end_session_endpoint?: string;
  revocation_endpoint?: string;
};

export const AUTH_SCOPES = "openid profile email offline_access orgs";

// Only settled values are cached between requests. On Workers a pending
// promise belongs to the request that created it: if that request ends
// first, the promise never settles and every later request awaiting it
// fails. So concurrent first requests each fetch, and the first success wins.
const discoveryCache = new Map<string, Discovery>();
const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

export async function discover(issuer: string): Promise<Discovery> {
  const cached = discoveryCache.get(issuer);
  if (cached) return cached;
  const response = await identityFetch(issuer)(
    `${issuer}/.well-known/openid-configuration`,
    {
      headers: { Accept: "application/json" },
    },
  );
  const document = (await response
    .json()
    .catch(() => null)) as Partial<Discovery> | null;
  if (
    !response.ok ||
    typeof document?.authorization_endpoint !== "string" ||
    typeof document.token_endpoint !== "string" ||
    typeof document.jwks_uri !== "string"
  ) {
    // Failures are not cached; the next request tries again.
    throw new Error("Identity provider discovery failed");
  }
  discoveryCache.set(issuer, document as Discovery);
  return document as Discovery;
}

export type TokenSet = {
  accessToken: string;
  /** Unix seconds. */
  accessTokenExpiresAt: number;
  refreshToken: string | null;
  idToken: string | null;
};

export class TokenRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
  ) {
    super(`Token request failed (${code ?? status})`);
    this.name = "TokenRequestError";
  }
}

function basicAuth(config: AuthConfig) {
  const id = encodeURIComponent(config.clientId);
  const secret = encodeURIComponent(config.clientSecret);
  return `Basic ${btoa(`${id}:${secret}`)}`;
}

/**
 * Header that tells stem's app gateway which person a call is made for, so
 * its rate limits apply per person. stem reads it only through the gateway.
 */
export const CLIENT_IP_HEADER = "x-stem-client-ip";

async function tokenRequest(
  config: AuthConfig,
  params: Record<string, string>,
  clientIp?: string | null,
): Promise<TokenSet> {
  const { token_endpoint } = await discover(config.issuer);
  const response = await identityFetch(config.issuer)(token_endpoint, {
    method: "POST",
    headers: {
      Authorization: basicAuth(config),
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
      ...(clientIp ? { [CLIENT_IP_HEADER]: clientIp } : {}),
    },
    body: new URLSearchParams({ ...params, resource: config.resource }),
  });
  const payload = (await response.json().catch(() => null)) as {
    access_token?: unknown;
    expires_in?: unknown;
    refresh_token?: unknown;
    id_token?: unknown;
    error?: unknown;
  } | null;
  if (!response.ok || typeof payload?.access_token !== "string") {
    throw new TokenRequestError(
      response.status,
      typeof payload?.error === "string" ? payload.error : null,
    );
  }
  const accessToken = payload.access_token;
  const claimedExpiry = decodeJwt(accessToken).exp;
  return {
    accessToken,
    accessTokenExpiresAt:
      typeof claimedExpiry === "number"
        ? claimedExpiry
        : Math.floor(Date.now() / 1000) +
          (typeof payload.expires_in === "number" ? payload.expires_in : 300),
    refreshToken:
      typeof payload.refresh_token === "string" ? payload.refresh_token : null,
    idToken: typeof payload.id_token === "string" ? payload.id_token : null,
  };
}

export async function authorizationUrl(
  config: AuthConfig,
  input: {
    redirectUri: string;
    state: string;
    nonce: string;
    codeChallenge: string;
    /**
     * Ask stem to confirm the person again, offering their passkey first,
     * before a sensitive action (step-up).
     */
    stepUp?: boolean;
  },
): Promise<string> {
  const { authorization_endpoint } = await discover(config.issuer);
  const url = new URL(authorization_endpoint);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: config.clientId,
    redirect_uri: input.redirectUri,
    scope: AUTH_SCOPES,
    state: input.state,
    nonce: input.nonce,
    code_challenge: input.codeChallenge,
    code_challenge_method: "S256",
    resource: config.resource,
    // OpenID EAP "phishing-resistant": stem offers the passkey first.
    ...(input.stepUp ? { prompt: "login", acr_values: "phr" } : {}),
  }).toString();
  return url.toString();
}

export function exchangeCode(
  config: AuthConfig,
  input: {
    code: string;
    codeVerifier: string;
    redirectUri: string;
    /** The signed-in person's IP (cf-connecting-ip), for stem's rate limits. */
    clientIp?: string | null;
  },
): Promise<TokenSet> {
  return tokenRequest(
    config,
    {
      grant_type: "authorization_code",
      code: input.code,
      code_verifier: input.codeVerifier,
      redirect_uri: input.redirectUri,
    },
    input.clientIp,
  );
}

export function refreshTokens(
  config: AuthConfig,
  refreshToken: string,
  clientIp?: string | null,
): Promise<TokenSet> {
  return tokenRequest(
    config,
    {
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    },
    clientIp,
  );
}

export type IdTokenProfile = {
  sub: string;
  name: string | null;
  email: string | null;
};

/** Verify the ID token from the code exchange, including its nonce. */
export async function verifyIdToken(
  config: AuthConfig,
  idToken: string,
  nonce: string,
): Promise<IdTokenProfile> {
  const { jwks_uri } = await discover(config.issuer);
  let jwks = jwksCache.get(jwks_uri);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(jwks_uri), {
      [customFetch]: identityFetch(config.issuer),
    });
    jwksCache.set(jwks_uri, jwks);
  }
  const { payload } = await jwtVerify(idToken, jwks, {
    issuer: config.issuer,
    audience: config.clientId,
    // stem signs with Ed25519 or ML-DSA-65 (post-quantum). On Workers,
    // ML-DSA needs the webcrypto_modern_algorithms compatibility flag.
    algorithms: ["EdDSA", "ML-DSA-65"],
  });
  if (payload.nonce !== nonce || typeof payload.sub !== "string") {
    throw new Error("ID token nonce or subject mismatch");
  }
  return {
    sub: payload.sub,
    name: typeof payload.name === "string" ? payload.name : null,
    email: typeof payload.email === "string" ? payload.email : null,
  };
}

/**
 * Revoke a refresh token (RFC 7009) so a copied session cookie stops
 * working at sign-out. Best effort: sign-out continues if this fails.
 */
export async function revokeRefreshToken(
  config: AuthConfig,
  refreshToken: string,
): Promise<boolean> {
  const { revocation_endpoint } = await discover(config.issuer);
  if (!revocation_endpoint) return false;
  const response = await identityFetch(config.issuer)(revocation_endpoint, {
    method: "POST",
    headers: {
      Authorization: basicAuth(config),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      token: refreshToken,
      token_type_hint: "refresh_token",
    }),
  });
  return response.ok;
}

export async function endSessionUrl(
  config: AuthConfig,
  input: { idToken: string | null; postLogoutRedirectUri: string },
): Promise<string | null> {
  const { end_session_endpoint } = await discover(config.issuer);
  if (!end_session_endpoint) return null;
  const url = new URL(end_session_endpoint);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("post_logout_redirect_uri", input.postLogoutRedirectUri);
  if (input.idToken) url.searchParams.set("id_token_hint", input.idToken);
  return url.toString();
}
