import { getLoxoAgencySlug, getLoxoKey } from "./loxoKeyStorage";

export class NoLoxoKeyError extends Error {
  constructor() {
    super("No Loxo API key/agency is stored");
    this.name = "NoLoxoKeyError";
  }
}

export async function apiFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const key = getLoxoKey();
  const agencySlug = getLoxoAgencySlug();
  if (!key || !agencySlug) {
    throw new NoLoxoKeyError();
  }

  const headers = new Headers(options.headers);
  headers.set("X-Loxo-Api-Key", key);
  headers.set("X-Loxo-Agency-Slug", agencySlug);

  return fetch(path, { ...options, headers });
}
