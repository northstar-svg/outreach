"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "../lib/client/apiFetch";
import {
  chunkArray,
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

interface SearchCandidate {
  id: string;
  personId: string;
}

interface ActionPanelProps {
  jobId: string;
  savedSearches: NamedOption[];
  campaigns: NamedOption[];
  workflowStages: NamedOption[];
}

interface Failure {
  candidateId: string;
  error: string;
}

interface BatchResult {
  total: number;
  succeeded: number;
  failed: number;
  failures: Failure[];
}

interface AuditResult {
  missing: Array<{ candidateId: string; name: string }>;
}

const ACTION_ROUTES: Record<"move_stage" | "campaign_add" | "data_gap_audit", string> = {
  move_stage: "/api/actions/move-stage",
  campaign_add: "/api/actions/campaign-add",
  data_gap_audit: "/api/actions/data-gap-audit",
};

function defaultBatchSizeFor(actionType: ActionType): number {
  return actionType === "campaign_add" ? CAMPAIGN_BATCH_DEFAULT : STAGE_MOVE_BATCH_DEFAULT;
}

async function parseJsonResponse<T>(
  res: Response
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  let data: unknown;
  try {
    data = await res.json();
  } catch {
    return { ok: false, error: "The server returned an unexpected (non-JSON) response." };
  }
  if (!res.ok) {
    const error =
      data && typeof data === "object" && "error" in data && typeof data.error === "string"
        ? data.error
        : `Request failed (status ${res.status}).`;
    return { ok: false, error };
  }
  return { ok: true, data: data as T };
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
  const [runError, setRunError] = useState<string | null>(null);
  const [batchResult, setBatchResult] = useState<BatchResult | null>(null);
  const [auditResult, setAuditResult] = useState<AuditResult | null>(null);
  const [previewCount, setPreviewCount] = useState<number | null>(null);

  function handleActionTypeChange(next: ActionType) {
    setActionType(next);
    setBatchSize(defaultBatchSizeFor(next));
    setBatchResult(null);
    setAuditResult(null);
    setRunError(null);
  }

  // Best-effort preview of how many candidates a batch action will touch,
  // so the user sees the count before clicking Run rather than finding out
  // only after candidates have already started moving (final-review
  // Important #10 — the spec asks for exactly this). Failures here are
  // silent: this is a convenience, not a requirement, and the Run flow
  // itself surfaces any real error.
  useEffect(() => {
    let cancelled = false;
    setPreviewCount(null);
    if (actionType === "data_gap_audit" || !savedSearchId) {
      return;
    }
    apiFetch(`/api/saved-searches/${encodeURIComponent(savedSearchId)}/candidates`)
      .then((res) => parseJsonResponse<{ candidates: SearchCandidate[] }>(res))
      .then((result) => {
        if (cancelled || !result.ok) return;
        setPreviewCount(result.data.candidates.length);
      })
      .catch(() => {
        // Ignored — preview is best-effort.
      });
    return () => {
      cancelled = true;
    };
  }, [actionType, savedSearchId]);

  const batchValidation =
    actionType === "campaign_add" ? validateCampaignBatchSize(batchSize) : { valid: true };

  const requiredFieldsFilled =
    actionType === "move_stage"
      ? Boolean(savedSearchId && targetStageId)
      : actionType === "campaign_add"
        ? Boolean(savedSearchId && campaignId)
        : Boolean(savedSearchId);

  const canSubmit = batchValidation.valid && requiredFieldsFilled && !running;

  async function runDataGapAudit() {
    const res = await apiFetch(ACTION_ROUTES.data_gap_audit, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ savedSearchId, field: auditField }),
    });
    if (res.status === 401) {
      setKeyRejected(true);
      return;
    }
    const result = await parseJsonResponse<AuditResult>(res);
    if (!result.ok) {
      setRunError(result.error);
      return;
    }
    setAuditResult(result.data);
  }

  async function runBatchAction() {
    const listRes = await apiFetch(
      `/api/saved-searches/${encodeURIComponent(savedSearchId)}/candidates`
    );
    if (listRes.status === 401) {
      setKeyRejected(true);
      return;
    }
    const listResult = await parseJsonResponse<{ candidates: SearchCandidate[] }>(listRes);
    if (!listResult.ok) {
      setRunError(listResult.error);
      return;
    }

    const candidates = listResult.data.candidates;
    const idsForBatching =
      actionType === "campaign_add" ? candidates.map((c) => c.personId) : candidates.map((c) => c.id);
    const batches = chunkArray(idsForBatching, batchSize);

    let succeeded = 0;
    let failed = 0;
    const failures: Failure[] = [];
    setBatchResult({ total: idsForBatching.length, succeeded: 0, failed: 0, failures: [] });

    for (const batch of batches) {
      const body =
        actionType === "move_stage"
          ? { jobId, candidateIds: batch, targetStageId }
          : { campaignId, personIds: batch };

      const res = await apiFetch(ACTION_ROUTES[actionType], {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (res.status === 401) {
        setKeyRejected(true);
        return;
      }

      const result = await parseJsonResponse<BatchResult>(res);
      if (!result.ok) {
        failed += batch.length;
        for (const id of batch) {
          failures.push({ candidateId: id, error: result.error });
        }
      } else {
        succeeded += result.data.succeeded;
        failed += result.data.failed;
        failures.push(...result.data.failures);
      }

      // Update after every batch, not just once at the end, so the
      // progress bar reflects real progress while bulk actions are still
      // in flight (final-review Important #9).
      setBatchResult({ total: idsForBatching.length, succeeded, failed, failures: [...failures] });
    }
  }

  async function handleSubmit() {
    setRunning(true);
    setKeyRejected(false);
    setRunError(null);
    setBatchResult(null);
    setAuditResult(null);

    try {
      if (actionType === "data_gap_audit") {
        await runDataGapAudit();
      } else {
        await runBatchAction();
      }
    } catch (error) {
      setRunError(error instanceof Error ? error.message : String(error));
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
          {previewCount !== null && (
            <p>
              This will process {previewCount} candidate{previewCount === 1 ? "" : "s"} in{" "}
              {Math.max(1, Math.ceil(previewCount / Math.max(batchSize, 1)))} batch
              {previewCount > batchSize ? "es" : ""} of up to {batchSize}.
            </p>
          )}
        </>
      )}

      <button type="button" onClick={handleSubmit} disabled={!canSubmit}>
        Run
      </button>

      {keyRejected && <p role="alert">Your Loxo key was rejected — please re-enter it</p>}
      {runError && <p role="alert">{runError}</p>}

      {running && <p>Running…</p>}

      {batchResult && (
        <>
          <BatchProgressBar
            total={batchResult.total}
            completed={batchResult.succeeded + batchResult.failed}
            failed={batchResult.failed}
          />
          <BatchResultsList failures={batchResult.failures} />
        </>
      )}

      {auditResult && (
        <>
          {auditResult.missing.length === 0 ? (
            <p>No candidates are missing this field.</p>
          ) : (
            <ul>
              {auditResult.missing.map((c) => (
                <li key={c.candidateId}>{c.name}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
