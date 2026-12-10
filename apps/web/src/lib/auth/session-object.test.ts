import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SessionObject } from "@/lib/auth/session-object";
import { durableObjectStore } from "@/lib/auth/session-store";

/** In-memory stand-in for a Durable Object's storage and alarm. */
function fakeState() {
  const data = new Map<string, unknown>();
  let alarm: number | null = null;
  return {
    data,
    alarm: () => alarm,
    storage: {
      get: async <T>(key: string) => data.get(key) as T | undefined,
      put: async <T>(key: string, value: T) => void data.set(key, value),
      deleteAll: async () => data.clear(),
      setAlarm: async (time: number) => void (alarm = time),
      deleteAlarm: async () => void (alarm = null),
    },
  };
}

function object() {
  const state = fakeState();
  return { state, session: new SessionObject(state as never, {}) };
}

beforeEach(() => vi.useFakeTimers({ now: Date.UTC(2026, 11, 10) }));
afterEach(() => vi.useRealTimers());

describe("SessionObject", () => {
  it("stores a value and schedules its expiry", async () => {
    const { state, session } = object();
    await session.write("sealed", 60);
    await expect(session.read()).resolves.toBe("sealed");
    expect(state.alarm()).toBe(Date.now() + 60_000);
  });

  it("returns nothing once the entry has expired", async () => {
    const { state, session } = object();
    await session.write("sealed", 60);
    vi.advanceTimersByTime(60_000);
    await expect(session.read()).resolves.toBeNull();
    expect(state.data.size).toBe(0);
    expect(state.alarm()).toBeNull();
  });

  it("clears its storage when removed or when the alarm fires", async () => {
    const { state, session } = object();
    await session.write("sealed", 60);
    await session.remove();
    expect(state.data.size).toBe(0);
    expect(state.alarm()).toBeNull();

    await session.write("sealed", 60);
    await session.alarm();
    await expect(session.read()).resolves.toBeNull();
  });
});

describe("durableObjectStore", () => {
  it("keeps every key in its own object", async () => {
    const objects = new Map<string, SessionObject>();
    const namespace = {
      idFromName: (name: string) => `id:${name}`,
      get: (id: never) => {
        const key = String(id);
        if (!objects.has(key)) objects.set(key, object().session);
        return objects.get(key)!;
      },
    };
    const store = durableObjectStore(namespace);

    await store.put("session:a", "first", 60);
    await store.put("session:b", "second", 60);
    expect([...objects.keys()]).toEqual(["id:session:a", "id:session:b"]);
    await expect(store.get("session:a")).resolves.toBe("first");

    await store.delete("session:a");
    await expect(store.get("session:a")).resolves.toBeNull();
    await expect(store.get("session:b")).resolves.toBe("second");
  });
});
