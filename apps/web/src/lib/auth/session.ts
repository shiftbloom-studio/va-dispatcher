import "server-only";

import type { AuthConfig } from "@/lib/auth/config";
import { refreshTokens, TokenRequestError } from "@/lib/auth/oidc";
import { randomToken, seal, unseal } from "@/lib/auth/seal";
import { sessionStore } from "@/lib/auth/session-store";

/**
 * The app's own session. stem's session cookie stays on stem's host; this
 * session holds the tokens stem issued to this app. They live in the
 * session store (see session-store.ts); the encrypted, HttpOnly cookie only
 * carries a random id for them.
 */
export type Session = {
  sub: string;
  name: string | null;
  email: string | null;
  accessToken: string;
  /** Unix seconds. */
  accessTokenExpiresAt: number;
  refreshToken: string | null;
  idToken: string | null;
};

/**
 * A session as read from a request. `id` names its store entry; it is
 * missing for a cookie written before the store existed, which still holds
 * the whole session and moves to the store at its next refresh.
 */
export type StoredSession = Session & { id?: string };

/** Short-lived state between the authorize redirect and the callback. */
export type AuthTransaction = {
  state: string;
  nonce: string;
  codeVerifier: string;
  returnTo: string;
  /**
   * Set for a step-up: the signed-in person. The new sign-in must be the
   * same account, or the current session stays as it is.
   */
  stepUpSub?: string;
};

const secure = process.env.NODE_ENV === "production";

export const SESSION_COOKIE = secure ? "__Host-va-session" : "va-session";
export const TRANSACTION_COOKIE = secure ? "__Host-va-auth" : "va-auth";

/** Refresh this many seconds before the access token expires. */
export const REFRESH_SKEW_SECONDS = 60;
/**
 * Refresh tokens live much longer, but the cookie and its store entry need
 * not outlive a month.
 */
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
export const TRANSACTION_MAX_AGE_SECONDS = 10 * 60;

export function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure,
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

const storeKey = (id: string) => `session:${id}`;

/**
 * Write the session to the store and return the cookie value for it. A
 * session read from a request keeps its id, so a refresh overwrites its own
 * entry; a new sign-in gets a new random 256-bit id.
 */
export async function sealSession(session: StoredSession, config: AuthConfig) {
  const { id = randomToken(32), ...data } = session;
  const stored: Session = {
    sub: data.sub,
    name: data.name,
    email: data.email,
    accessToken: data.accessToken,
    accessTokenExpiresAt: data.accessTokenExpiresAt,
    refreshToken: data.refreshToken,
    idToken: data.idToken,
  };
  await (
    await sessionStore()
  ).put(
    storeKey(id),
    await seal(stored, config.sessionSecret, "session-store"),
    SESSION_MAX_AGE_SECONDS,
  );
  return seal({ id }, config.sessionSecret, "session");
}

/** The session behind a cookie value, or null when there is none. */
export async function readSession(
  value: string | undefined,
  config: AuthConfig,
): Promise<StoredSession | null> {
  const cookie = await unseal<{ id?: unknown } & Partial<Session>>(
    value,
    config.sessionSecret,
    "session",
  );
  if (!cookie) return null;
  if (typeof cookie.id !== "string") {
    // A cookie from before the session store holds the whole session.
    return typeof cookie.accessToken === "string" ? (cookie as Session) : null;
  }
  const stored = await (await sessionStore()).get(storeKey(cookie.id));
  const session = await unseal<Session>(
    stored ?? undefined,
    config.sessionSecret,
    "session-store",
  );
  return session ? { ...session, id: cookie.id } : null;
}

/**
 * Remove a session's store entry (sign-out, ended or replaced session).
 * Best effort: a failed delete leaves an entry that expires on its own.
 */
export async function deleteSession(session: StoredSession | null) {
  if (!session?.id) return;
  await (
    await sessionStore()
  )
    .delete(storeKey(session.id))
    .catch(() => undefined);
}

export function sealTransaction(tx: AuthTransaction, config: AuthConfig) {
  return seal(tx, config.sessionSecret, "auth-transaction");
}

export function readTransaction(value: string | undefined, config: AuthConfig) {
  return unseal<AuthTransaction>(
    value,
    config.sessionSecret,
    "auth-transaction",
  );
}

export function accessTokenFresh(
  session: Session,
  skew = REFRESH_SKEW_SECONDS,
) {
  return session.accessTokenExpiresAt - skew > Date.now() / 1000;
}

export type RefreshResult =
  | { kind: "fresh"; session: StoredSession }
  | { kind: "refreshed"; session: StoredSession }
  | { kind: "expired" };

/**
 * Keep the access token fresh. Refresh tokens rotate, so the caller must
 * write a refreshed session back with sealSession (same id, new tokens).
 */
export async function ensureFreshSession(
  session: StoredSession,
  config: AuthConfig,
  /** The person's IP (cf-connecting-ip), passed on for stem's rate limits. */
  clientIp?: string | null,
): Promise<RefreshResult> {
  if (accessTokenFresh(session)) return { kind: "fresh", session };
  if (!session.refreshToken) {
    return accessTokenFresh(session, 0)
      ? { kind: "fresh", session }
      : { kind: "expired" };
  }
  try {
    const tokens = await refreshTokens(config, session.refreshToken, clientIp);
    return {
      kind: "refreshed",
      session: {
        ...session,
        accessToken: tokens.accessToken,
        accessTokenExpiresAt: tokens.accessTokenExpiresAt,
        refreshToken: tokens.refreshToken ?? session.refreshToken,
        idToken: tokens.idToken ?? session.idToken,
      },
    };
  } catch (error) {
    // A rejected grant ends the session. A transient failure keeps a token
    // that has not expired yet, so a provider hiccup does not sign anyone out.
    if (
      !(error instanceof TokenRequestError && error.status < 500) &&
      accessTokenFresh(session, 0)
    ) {
      return { kind: "fresh", session };
    }
    return { kind: "expired" };
  }
}

/** Only same-origin paths may be used as a post-sign-in destination. */
export function safeReturnTo(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  if (value.includes("\\") || /[\u0000-\u001f]/.test(value)) return "/";
  return value;
}
