import { LoxoClient } from "./client";

// Isolated in its own module so API routes can depend on this factory
// function, which test files mock via `vi.doMock`, rather than mocking the
// `LoxoClient` class itself.
export function createLoxoClient(apiKey: string, agencySlug: string): LoxoClient {
  return new LoxoClient(apiKey, agencySlug);
}
