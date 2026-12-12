import "server-only";

type ServiceBinding = {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
};

// The settled binding (or null), never a pending promise: on Workers a
// promise belongs to the request that created it.
let binding: ServiceBinding | null | undefined;

async function loadBinding(): Promise<ServiceBinding | null> {
  if (binding !== undefined) return binding;
  // `cloudflare:workers` only exists in workerd (the vinext build). Under
  // `next dev` the import fails and requests use API_ORIGIN instead.
  binding = await import("cloudflare:workers").then(
    ({ env }) => (env as { API?: ServiceBinding }).API ?? null,
    () => null,
  );
  return binding;
}

/**
 * Fetch through the API Worker service binding when it is bound (production
 * on Workers). Returns null elsewhere.
 */
export async function apiServiceFetch(): Promise<typeof fetch | null> {
  const api = await loadBinding();
  if (!api) return null;
  return (input, init) => api.fetch(new Request(input, init));
}
