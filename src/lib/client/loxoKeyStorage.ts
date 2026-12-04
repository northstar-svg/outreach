const STORAGE_KEY = "loxo_api_key";

export function saveLoxoKey(key: string): void {
  window.localStorage.setItem(STORAGE_KEY, key);
}

export function getLoxoKey(): string | null {
  return window.localStorage.getItem(STORAGE_KEY);
}

export function clearLoxoKey(): void {
  window.localStorage.removeItem(STORAGE_KEY);
}
