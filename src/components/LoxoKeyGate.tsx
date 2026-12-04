"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { getLoxoKey, saveLoxoKey } from "../lib/client/loxoKeyStorage";

interface LoxoKeyGateProps {
  children: ReactNode;
}

export function LoxoKeyGate({ children }: LoxoKeyGateProps) {
  const [hasKey, setHasKey] = useState<boolean>(() => getLoxoKey() !== null);
  const [value, setValue] = useState("");

  if (hasKey) {
    return <>{children}</>;
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    saveLoxoKey(value);
    setHasKey(true);
  }

  return (
    <form onSubmit={handleSubmit}>
      <label htmlFor="loxo-api-key">Loxo API key</label>
      <input
        id="loxo-api-key"
        type="password"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <button type="submit">Connect</button>
    </form>
  );
}
