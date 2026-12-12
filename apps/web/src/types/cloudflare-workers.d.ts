// Minimal typing for the Workers runtime module. Full binding types are
// generated into .cloudflare/types by `vite dev` / `vite build`.
declare module "cloudflare:workers" {
  export const env: Record<string, unknown>;

  /** The parts of the Durable Object state this app uses. */
  export interface DurableObjectState {
    storage: {
      get<T>(key: string): Promise<T | undefined>;
      put<T>(key: string, value: T): Promise<void>;
      deleteAll(): Promise<void>;
      setAlarm(scheduledTime: number): Promise<void>;
      deleteAlarm(): Promise<void>;
    };
  }

  export abstract class DurableObject<Env = unknown> {
    protected ctx: DurableObjectState;
    protected env: Env;
    constructor(ctx: DurableObjectState, env: Env);
  }
}
