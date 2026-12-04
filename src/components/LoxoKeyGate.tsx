"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import {
  clearLoxoKey,
  getLoxoAgencySlug,
  getLoxoKey,
  saveLoxoCredentials,
} from "../lib/client/loxoKeyStorage";

interface LoxoKeyGateProps {
  children: ReactNode;
}

export function LoxoKeyGate({ children }: LoxoKeyGateProps) {
  // getLoxoKey/getLoxoAgencySlug are SSR-safe (return null without touching
  // `window` on the server), so this lazy initializer no longer crashes
  // prerendering the way it used to — see src/lib/client/loxoKeyStorage.ts.
  // Server render always sees "no key" and the client may briefly show the
  // form before hydration replaces it, which is the standard, accepted
  // trade-off for client-only localStorage auth state.
  const [hasKey, setHasKey] = useState<boolean>(
    () => getLoxoKey() !== null && getLoxoAgencySlug() !== null
  );
  const [apiKey, setApiKey] = useState("");
  const [agencySlug, setAgencySlug] = useState("");
  const [error, setError] = useState<string | null>(null);

  function handleChangeKey() {
    clearLoxoKey();
    setApiKey("");
    setAgencySlug("");
    setError(null);
    setHasKey(false);
  }

  if (hasKey) {
    return (
      <>
        <button type="button" onClick={handleChangeKey}>
          Change key
        </button>
        {children}
      </>
    );
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmedKey = apiKey.trim();
    const trimmedSlug = agencySlug.trim();
    if (!trimmedKey || !trimmedSlug) {
      setError("Both your Loxo API key and agency slug are required.");
      return;
    }
    saveLoxoCredentials(trimmedKey, trimmedSlug);
    setHasKey(true);
  }

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor="loxo-api-key">Loxo API key</label>
      <input
        id="loxo-api-key"
        type="password"
        value={apiKey}
        onChange={(e) => setApiKey(e.target.value)}
      />

      <label htmlFor="loxo-agency-slug">Agency slug</label>
      <input
        id="loxo-agency-slug"
        type="text"
        value={agencySlug}
        onChange={(e) => setAgencySlug(e.target.value)}
      />
      <p>The part of your Loxo URL before .app.loxo.co, e.g. "acme-staffing".</p>

      {error && <p role="alert">{error}</p>}

      <button type="submit">Connect</button>
    </form>
  );
}
