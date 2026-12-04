const KEY_STORAGE_KEY = "loxo_api_key";
const SLUG_STORAGE_KEY = "loxo_agency_slug";

function hasWindow(): boolean {
  return typeof window !== "undefined";
}

export function saveLoxoCredentials(apiKey: string, agencySlug: string): void {
  if (!hasWindow()) return;
  window.localStorage.setItem(KEY_STORAGE_KEY, apiKey);
  window.localStorage.setItem(SLUG_STORAGE_KEY, agencySlug);
}

export function getLoxoKey(): string | null {
  if (!hasWindow()) return null;
  return window.localStorage.getItem(KEY_STORAGE_KEY);
}

export function getLoxoAgencySlug(): string | null {
  if (!hasWindow()) return null;
  return window.localStorage.getItem(SLUG_STORAGE_KEY);
}

export function clearLoxoKey(): void {
  if (!hasWindow()) return;
  window.localStorage.removeItem(KEY_STORAGE_KEY);
  window.localStorage.removeItem(SLUG_STORAGE_KEY);
}
