// Test stand-in for the Workers runtime module: no bindings are present.
export const env: Record<string, unknown> = {};

/** Base class for Durable Object unit tests; tests pass a fake state. */
export abstract class DurableObject<Env = unknown> {
  constructor(
    protected ctx: unknown,
    protected env: Env,
  ) {}
}
