import { DurableObject } from "cloudflare:workers";

type Entry = { value: string; expiresAt: number };

const KEY = "session";

/**
 * One sign-in session's sealed tokens, in a Durable Object of its own (one
 * object per session id). A Durable Object is strongly consistent, so a
 * rotated refresh token is visible to the next request at once, from any
 * location. An alarm deletes the entry when it expires.
 */
export class SessionObject extends DurableObject {
  async read(): Promise<string | null> {
    const entry = await this.ctx.storage.get<Entry>(KEY);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      await this.remove();
      return null;
    }
    return entry.value;
  }

  async write(value: string, ttlSeconds: number): Promise<void> {
    const expiresAt = Date.now() + ttlSeconds * 1000;
    await this.ctx.storage.put<Entry>(KEY, { value, expiresAt });
    await this.ctx.storage.setAlarm(expiresAt);
  }

  async remove(): Promise<void> {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}
