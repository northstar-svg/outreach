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

  if (error) return <p role="alert">{error}</p>;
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
