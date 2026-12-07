"use client";

import { use, useEffect, useState } from "react";
import { LoxoKeyGate } from "../../../components/LoxoKeyGate";
import { ActionPanel } from "../../../components/ActionPanel";
import { apiFetch } from "../../../lib/client/apiFetch";

interface NamedOption {
  id: string;
  name: string;
}

interface RoleOptions {
  savedSearches: NamedOption[];
  campaigns: NamedOption[];
  workflowStages: NamedOption[];
  owners: NamedOption[];
  jobStatuses: NamedOption[];
  jobs: NamedOption[];
}

function RoleActionPanel({ roleId }: { roleId: string }) {
  const [options, setOptions] = useState<RoleOptions | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch(`/api/roles/${roleId}/options`)
      .then(async (res) => {
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setError(data.error ?? "Failed to load role options");
          return;
        }
        setOptions(data as RoleOptions);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [roleId]);

  if (error) return <p role="alert">{error}</p>;
  if (options === null) return <p>Loading…</p>;

  return (
    <ActionPanel
      jobId={roleId}
      savedSearches={options.savedSearches}
      campaigns={options.campaigns}
      workflowStages={options.workflowStages}
      owners={options.owners}
      jobStatuses={options.jobStatuses}
      jobs={options.jobs}
    />
  );
}

export default function RolePage({
  params,
}: {
  params: Promise<{ roleId: string }>;
}) {
  const { roleId } = use(params);
  return (
    <LoxoKeyGate>
      <RoleActionPanel roleId={roleId} />
    </LoxoKeyGate>
  );
}
