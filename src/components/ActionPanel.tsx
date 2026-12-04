"use client";

import { useState } from "react";
import { apiFetch } from "../lib/client/apiFetch";
import {
  validateCampaignBatchSize,
  CAMPAIGN_BATCH_DEFAULT,
  STAGE_MOVE_BATCH_DEFAULT,
} from "../lib/batching";
import { BatchProgressBar } from "./BatchProgressBar";
import { BatchResultsList } from "./BatchResultsList";

type ActionType = "move_stage" | "campaign_add" | "data_gap_audit";

interface NamedOption {
  id: string;
  name: string;
}

interface ActionPanelProps {
  jobId: string;
  savedSearches: NamedOption[];
  campaigns: NamedOption[];
  workflowStages: NamedOption[];
}

interface BatchResult {
  total: number;
  succeeded: number;
  failed: number;
  failures: Array<{ candidateId: string; error: string }>;
}

interface AuditResult {
  missing: Array<{ candidateId: string; name: string }>;
}

const ACTION_ROUTES: Record<ActionType, string> = {
  move_stage: "/api/actions/move-stage",
  campaign_add: "/api/actions/campaign-add",
  data_gap_audit: "/api/actions/data-gap-audit",
};

function defaultBatchSizeFor(actionType: ActionType): number {
  return actionType === "campaign_add" ? CAMPAIGN_BATCH_DEFAULT : STAGE_MOVE_BATCH_DEFAULT;
}

export function ActionPanel({
  jobId,
  savedSearches,
  campaigns,
  workflowStages,
}: ActionPanelProps) {
  const [actionType, setActionType] = useState<ActionType>("move_stage");
  const [savedSearchId, setSavedSearchId] = useState(savedSearches[0]?.id ?? "");
  const [targetStageId, setTargetStageId] = useState(workflowStages[0]?.id ?? "");
  const [campaignId, setCampaignId] = useState(campaigns[0]?.id ?? "");
  const [auditField, setAuditField] = useState<"email" | "phone">("email");
  const [batchSize, setBatchSize] = useState(defaultBatchSizeFor("move_stage"));
  const [running, setRunning] = useState(false);
  const [keyRejected, setKeyRejected] = useState(false);
  const [batchResult, setBatchResult] = useState<BatchResult | null>(null);
  const [auditResult, setAuditResult] = useState<AuditResult | null>(null);

  function handleActionTypeChange(next: ActionType) {
    setActionType(next);
    setBatchSize(defaultBatchSizeFor(next));
    setBatchResult(null);
    setAuditResult(null);
  }

  const batchValidation =
    actionType === "campaign_add" ? validateCampaignBatchSize(batchSize) : { valid: true };
  const canSubmit = batchValidation.valid && !running;

  async function handleSubmit() {
    setRunning(true);
    setKeyRejected(false);
    setBatchResult(null);
    setAuditResult(null);

    const body =
      actionType === "move_stage"
        ? { jobId, savedSearchId, targetStageId, batchSize }
        : actionType === "campaign_add"
          ? { savedSearchId, campaignId, batchSize }
          : { savedSearchId, field: auditField };

    try {
      const res = await apiFetch(ACTION_ROUTES[actionType], {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (res.status === 401) {
        setKeyRejected(true);
        return;
      }

      const data = await res.json();
      if (actionType === "data_gap_audit") {
        setAuditResult(data as AuditResult);
      } else {
        setBatchResult(data as BatchResult);
      }
    } finally {
      setRunning(false);
    }
  }

  return (
    <div>
      <label htmlFor="action-type">Action</label>
      <select
        id="action-type"
        value={actionType}
        onChange={(e) => handleActionTypeChange(e.target.value as ActionType)}
      >
        <option value="move_stage">Move stage</option>
        <option value="campaign_add">Add to campaign</option>
        <option value="data_gap_audit">Data-gap audit</option>
      </select>

      <label htmlFor="saved-search">Saved search</label>
      <select
        id="saved-search"
        value={savedSearchId}
        onChange={(e) => setSavedSearchId(e.target.value)}
      >
        {savedSearches.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>

      {actionType === "move_stage" && (
        <>
          <label htmlFor="target-stage">Target stage</label>
          <select
            id="target-stage"
            value={targetStageId}
            onChange={(e) => setTargetStageId(e.target.value)}
          >
            {workflowStages.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </>
      )}

      {actionType === "campaign_add" && (
        <>
          <label htmlFor="campaign">Campaign</label>
          <select id="campaign" value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </>
      )}

      {actionType === "data_gap_audit" && (
        <>
          <label htmlFor="audit-field">Missing field</label>
          <select
            id="audit-field"
            value={auditField}
            onChange={(e) => setAuditField(e.target.value as "email" | "phone")}
          >
            <option value="email">Email</option>
            <option value="phone">Phone</option>
          </select>
        </>
      )}

      {actionType !== "data_gap_audit" && (
        <>
          <label htmlFor="batch-size">Batch size</label>
          <input
            id="batch-size"
            type="number"
            value={batchSize}
            onChange={(e) => setBatchSize(Number(e.target.value))}
          />
          {!batchValidation.valid && <p role="alert">{batchValidation.message}</p>}
        </>
      )}

      <button
        type="button"
        onClick={handleSubmit}
        disabled={!canSubmit}
      >
        Run
      </button>

      {keyRejected && <p role="alert">Your Loxo key was rejected — please re-enter it</p>}

      {running && <p>Running…</p>}

      {batchResult && (
        <>
          <BatchProgressBar
            total={batchResult.total}
            completed={batchResult.total}
            failed={batchResult.failed}
          />
          <BatchResultsList failures={batchResult.failures} />
        </>
      )}

      {auditResult && (
        <ul>
          {auditResult.missing.map((c) => (
            <li key={c.candidateId}>{c.name}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
