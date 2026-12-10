import "server-only";

import type { SessionObject } from "@/lib/auth/session-object";

/**
 * Server-side storage for session tokens. stem's ML-DSA-65 tokens are about
 * 5 KB each, too large for a cookie, so the cookie only carries a sealed,
 * random session id and the tokens live here.
 *
 * Workers keep each session in its own Durable Object (SessionObject, bound
 * as SESSIONS), which is strongly consistent across locations. Local
 * development and tests without that binding fall back to memory, which
 * lasts as long as the process.
 */
export type SessionStore = {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, ttlSeconds: number): Promise<void>;
  delete(key: string): Promise<void>;
};

type SessionObjectStub = Pick<SessionObject, "read" | "write" | "remove">;

export type SessionNamespace = {
  idFromName(name: string): unknown;
  get(id: never): SessionObjectStub;
};

const memory = new Map<string, { value: string; expiresAt: number }>();

const memoryStore: SessionStore = {
  async get(key) {
    const entry = memory.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      memory.delete(key);
      return null;
    }
    return entry.value;
  },
  async put(key, value, ttlSeconds) {
    memory.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
  },
  async delete(key) {
    memory.delete(key);
  },
};

/** One Durable Object per key, so sessions never share an object. */
export function durableObjectStore(namespace: SessionNamespace): SessionStore {
  const object = (key: string) =>
    namespace.get(namespace.idFromName(key) as never);
  return {
    get: (key) => object(key).read(),
    put: (key, value, ttlSeconds) => object(key).write(value, ttlSeconds),
    delete: (key) => object(key).remove(),
  };
}

// Only the settled store is kept between requests, never a pending promise:
// on Workers a promise belongs to the request that created it.
let resolved: SessionStore | null = null;

export async function sessionStore(): Promise<SessionStore> {
  if (resolved) return resolved;
  // `cloudflare:workers` only exists in workerd (the vinext build). Elsewhere
  // the import fails and sessions stay in memory.
  const namespace = await import("cloudflare:workers").then(
    ({ env }) => (env as { SESSIONS?: SessionNamespace }).SESSIONS ?? null,
    () => null,
  );
  if (namespace) {
    resolved = durableObjectStore(namespace);
  } else if (process.env.NODE_ENV === "production") {
    // Memory is per isolate: sign-ins would vanish at random.
    throw new Error("The SESSIONS Durable Object binding is missing");
  } else {
    resolved = memoryStore;
  }
  return resolved;
}
