"use client";

import { useEffect, useState } from "react";
import { LoxoKeyGate } from "../../components/LoxoKeyGate";
import { RolesTable } from "../../components/RolesTable";
import { apiFetch } from "../../lib/client/apiFetch";

interface Role {
  roleId: string;
  title: string;
  replyRate: number;
  stageCounts: Record<string, number>;
}

function DashboardContent() {
  const [roles, setRoles] = useState<Role[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // TEMPORARY diagnostic state — remove alongside /api/diagnostics/loxo-probe
  // once the real Loxo base URL is confirmed and client.ts is fixed.
  const [probeResult, setProbeResult] = useState<string | null>(null);
  const [probing, setProbing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiFetch("/api/roles")
      .then(async (res) => {
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setError(data.error ?? "Failed to load roles");
          return;
        }
        setRoles(data.roles);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function runDiagnosticProbe() {
    setProbing(true);
    setProbeResult(null);
    try {
      const res = await apiFetch("/api/diagnostics/loxo-probe");
      const data = await res.json();
      setProbeResult(JSON.stringify(data, null, 2));
    } catch (err) {
      setProbeResult(`Probe request failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setProbing(false);
    }
  }

  if (error) {
    return (
      <div>
        <p role="alert">{error}</p>
        <button onClick={runDiagnosticProbe} disabled={probing}>
          {probing ? "Diagnosing…" : "Diagnose Loxo connection"}
        </button>
        {probeResult && (
          <pre style={{ whiteSpace: "pre-wrap", fontSize: "0.8rem", marginTop: "1rem" }}>
            {probeResult}
          </pre>
        )}
      </div>
    );
  }
  if (roles === null) return <p>Loading…</p>;
  return <RolesTable roles={roles} />;
}

export default function DashboardPage() {
  return (
    <LoxoKeyGate>
      <DashboardContent />
    </LoxoKeyGate>
  );
}
