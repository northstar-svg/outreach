"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "../lib/client/apiFetch";
import type { LoxoCandidate } from "../lib/loxo/types";
import { sortByRank } from "../lib/ranking";
import {
  chunkArray,
  validateCampaignBatchSize,
  CAMPAIGN_BATCH_DEFAULT,
  STAGE_MOVE_BATCH_DEFAULT,
} from "../lib/batching";
import { BatchProgressBar } from "./BatchProgressBar";
import { BatchResultsList } from "./BatchResultsList";

type ActionType =
  | "move_stage"
  | "campaign_add"
  | "add_to_job"
  | "add_to_list"
  | "remove_from_list"
  | "data_gap_audit";

type CandidateSource = "saved_search" | "filtered_search";

interface NamedOption {
  id: string;
  name: string;
}

interface ActionPanelProps {
  jobId: string;
  savedSearches: NamedOption[];
  campaigns: NamedOption[];
  workflowStages: NamedOption[];
  owners?: NamedOption[];
  jobStatuses?: NamedOption[];
  jobs?: NamedOption[];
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

const ACTION_ROUTES: Record<
  "move_stage" | "campaign_add" | "add_to_job" | "add_to_list" | "remove_from_list" | "data_gap_audit",
  string
> = {
  move_stage: "/api/actions/move-stage",
  campaign_add: "/api/actions/campaign-add",
  add_to_job: "/api/actions/add-to-job",
  add_to_list: "/api/actions/add-to-list",
  remove_from_list: "/api/actions/remove-from-list",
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
  owners = [],
  jobStatuses = [],
  jobs = [],
}: ActionPanelProps) {
  const [actionType, setActionType] = useState<ActionType>("move_stage");
  const [candidateSource, setCandidateSource] = useState<CandidateSource>("saved_search");
  const [savedSearchId, setSavedSearchId] = useState(savedSearches[0]?.id ?? "");
  const [targetStageId, setTargetStageId] = useState(workflowStages[0]?.id ?? "");
  const [campaignId, setCampaignId] = useState(campaigns[0]?.id ?? "");
  const [targetJobId, setTargetJobId] = useState(jobs[0]?.id ?? "");
  const [targetListId, setTargetListId] = useState(savedSearches[0]?.id ?? "");
  // These three start unselected ("Any") rather than pinned to the first
  // option — switching to "Filtered search" must not silently apply a
  // filter the user never chose.
  const [ownerId, setOwnerId] = useState("");
  const [jobStatusId, setJobStatusId] = useState("");
  const [filterStageId, setFilterStageId] = useState("");
  const [excludeRejected, setExcludeRejected] = useState(false);
  const [auditField, setAuditField] = useState<"email" | "phone">("email");
  const [batchSize, setBatchSize] = useState(defaultBatchSizeFor("move_stage"));
  const [running, setRunning] = useState(false);
  const [keyRejected, setKeyRejected] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [batchResult, setBatchResult] = useState<BatchResult | null>(null);
  const [auditResult, setAuditResult] = useState<AuditResult | null>(null);
  const [previewCandidates, setPreviewCandidates] = useState<LoxoCandidate[] | null>(null);

  function handleActionTypeChange(next: ActionType) {
    setActionType(next);
    setBatchSize(defaultBatchSizeFor(next));
    setBatchResult(null);
    setAuditResult(null);
    setRunError(null);
    // move_stage writes directly into this job's own pipeline
    // (/jobs/{jobId}/candidates/{candidateId}); Loxo's structured candidate
    // search has no job filter, so a filtered-search source could silently
    // hand it candidate ids that belong to a different job's pipeline. Force
    // the safe source back on whenever a filtered-search selection would be
    // unsafe to carry over from a previous action.
    if (next === "move_stage" || next === "data_gap_audit") {
      setCandidateSource("saved_search");
    }
  }

  function filteredSearchQuery(): string {
    const params = new URLSearchParams();
    if (ownerId) params.append("ownerIds", ownerId);
    if (jobStatusId) params.append("jobStatusIds", jobStatusId);
    if (filterStageId) params.append("workflowStageIds", filterStageId);
    if (excludeRejected) params.set("excludeRejected", "true");
    return params.toString();
  }

  async function fetchCandidates(): Promise<
    { ok: true; candidates: LoxoCandidate[] } | { ok: false; status: number; error: string }
  > {
    const path =
      candidateSource === "filtered_search"
        ? `/api/candidates/search?${filteredSearchQuery()}`
        : `/api/saved-searches/${encodeURIComponent(savedSearchId)}/candidates`;
    const res = await apiFetch(path);
    if (res.status === 401) {
      return { ok: false, status: 401, error: "" };
    }
    const result = await parseJsonResponse<{ candidates: LoxoCandidate[] }>(res);
    if (!result.ok) {
      return { ok: false, status: res.status, error: result.error };
    }
    return { ok: true, candidates: result.data.candidates };
  }

  // Best-effort preview of how many candidates a batch action will touch,
  // so the user sees the count before clicking Run rather than finding out
  // only after candidates have already started moving (final-review
  // Important #10 — the spec asks for exactly this). Failures here are
  // silent: this is a convenience, not a requirement, and the Run flow
  // itself surfaces any real error. Also drives the add-to-job
  // email-missing warning, which needs the full candidate list, not just a
  // count.
  useEffect(() => {
    let cancelled = false;
    setPreviewCandidates(null);
    if (actionType === "data_gap_audit") {
      return;
    }
    if (candidateSource === "saved_search" && !savedSearchId) {
      return;
    }
    fetchCandidates()
      .then((result) => {
        if (cancelled || !result.ok) return;
        setPreviewCandidates(result.candidates);
      })
      .catch(() => {
        // Ignored — preview is best-effort.
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actionType, candidateSource, savedSearchId, ownerId, jobStatusId, filterStageId, excludeRejected]);

  const previewCount = previewCandidates?.length ?? null;
  const missingEmailCount =
    actionType === "add_to_job" && previewCandidates
      ? previewCandidates.filter((c) => !c.email.trim()).length
      : 0;

  const batchValidation =
    actionType === "campaign_add" ? validateCampaignBatchSize(batchSize) : { valid: true };

  const candidateSourceReady =
    candidateSource === "filtered_search" ? true : Boolean(savedSearchId);

  const requiredFieldsFilled =
    actionType === "move_stage"
      ? Boolean(candidateSourceReady && targetStageId)
      : actionType === "campaign_add"
        ? Boolean(candidateSourceReady && campaignId)
        : actionType === "add_to_job"
          ? Boolean(candidateSourceReady && targetJobId)
          : actionType === "add_to_list" || actionType === "remove_from_list"
            ? Boolean(candidateSourceReady && targetListId)
            : Boolean(candidateSourceReady);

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

  // Shared batch loop for the four id-keyed actions (move_stage,
  // campaign_add, add_to_list, remove_from_list). add_to_job needs full
  // candidate records (name/email/phone), not just ids, so it has its own
  // function below instead of being forced through this shape.
  async function runIdBatchAction(ids: string[], buildBody: (idBatch: string[]) => unknown) {
    const batches = chunkArray(ids, batchSize);
    let succeeded = 0;
    let failed = 0;
    const failures: Failure[] = [];
    setBatchResult({ total: ids.length, succeeded: 0, failed: 0, failures: [] });

    for (const idBatch of batches) {
      const res = await apiFetch(ACTION_ROUTES[actionType], {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildBody(idBatch)),
      });

      if (res.status === 401) {
        setKeyRejected(true);
        return;
      }

      const result = await parseJsonResponse<BatchResult>(res);
      if (!result.ok) {
        failed += idBatch.length;
        for (const id of idBatch) {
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
      setBatchResult({ total: ids.length, succeeded, failed, failures: [...failures] });
    }
  }

  // Candidates with no email can't be applied to a job at all (Loxo's apply
  // endpoint requires one) — they're reported up front as their own failure
  // reason so the total always adds up, rather than silently vanishing from
  // the count or being sent as an empty batch (Review Focus #2).
  async function runAddToJobBatch(rankedCandidates: LoxoCandidate[]) {
    const total = rankedCandidates.length;
    const withEmail = rankedCandidates.filter((c) => c.email.trim());
    const withoutEmail = rankedCandidates.filter((c) => !c.email.trim());

    let succeeded = 0;
    let failed = withoutEmail.length;
    const failures: Failure[] = withoutEmail.map((c) => ({
      candidateId: c.id,
      error: "No email on file",
    }));
    setBatchResult({ total, succeeded, failed, failures: [...failures] });

    const batches = chunkArray(withEmail, batchSize);
    for (const batch of batches) {
      const res = await apiFetch(ACTION_ROUTES.add_to_job, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetJobId,
          candidates: batch.map((c) => ({
            candidateId: c.id,
            name: c.name,
            email: c.email,
            phone: c.phone,
          })),
        }),
      });

      if (res.status === 401) {
        setKeyRejected(true);
        return;
      }

      const result = await parseJsonResponse<BatchResult>(res);
      if (!result.ok) {
        failed += batch.length;
        for (const c of batch) {
          failures.push({ candidateId: c.id, error: result.error });
        }
      } else {
        succeeded += result.data.succeeded;
        failed += result.data.failed;
        failures.push(...result.data.failures);
      }

      setBatchResult({ total, succeeded, failed, failures: [...failures] });
    }
  }

  async function runBatchAction() {
    const listResult = await fetchCandidates();
    if (!listResult.ok) {
      if (listResult.status === 401) {
        setKeyRejected(true);
      } else {
        setRunError(listResult.error);
      }
      return;
    }

    // Rank-tier order (A+ first, D last, blank/unrecognized last of all)
    // applied before any batch-size cut, so the highest-priority candidates
    // are the ones acted on first when a batch is smaller than the full
    // list (Global Constraints).
    const rankedCandidates = sortByRank(listResult.candidates);

    if (actionType === "add_to_job") {
      await runAddToJobBatch(rankedCandidates);
      return;
    }

    const ids =
      actionType === "move_stage" ? rankedCandidates.map((c) => c.id) : rankedCandidates.map((c) => c.personId);
    const buildBody = (idBatch: string[]) =>
      actionType === "move_stage"
        ? { jobId, candidateIds: idBatch, targetStageId }
        : actionType === "campaign_add"
          ? { campaignId, personIds: idBatch }
          : { listId: targetListId, personIds: idBatch }; // add_to_list / remove_from_list

    await runIdBatchAction(ids, buildBody);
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

  // move_stage writes directly into this job's pipeline and Loxo's
  // structured search has no job filter, so filtered-search is not a safe
  // candidate source for it (Important #3) — the toggle isn't offered, and
  // handleActionTypeChange already forces the source back to saved_search
  // when this action is selected.
  const candidateSourceSelectable = actionType !== "move_stage" && actionType !== "data_gap_audit";
  const showSourcePicker = candidateSource === "saved_search";
  const showTargetListPicker = actionType === "add_to_list" || actionType === "remove_from_list";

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
        <option value="add_to_job">Add to job</option>
        <option value="add_to_list">Add to list</option>
        <option value="remove_from_list">Remove from list</option>
        <option value="data_gap_audit">Data-gap audit</option>
      </select>

      {candidateSourceSelectable && (
        <>
          <label htmlFor="candidate-source">Candidate source</label>
          <select
            id="candidate-source"
            value={candidateSource}
            onChange={(e) => setCandidateSource(e.target.value as CandidateSource)}
          >
            <option value="saved_search">Saved search</option>
            <option value="filtered_search">Filtered search</option>
          </select>
        </>
      )}

      {showTargetListPicker && (
        <>
          <label htmlFor="target-list">Target list</label>
          <select
            id="target-list"
            value={targetListId}
            onChange={(e) => setTargetListId(e.target.value)}
          >
            {savedSearches.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </>
      )}

      {showSourcePicker && (
        <>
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
        </>
      )}

      {candidateSource === "filtered_search" && candidateSourceSelectable && (
        <>
            <label htmlFor="filter-owner">Owner</label>
            <select id="filter-owner" value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
              <option value="">Any owner</option>
              {owners.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>

            <label htmlFor="filter-job-status">Job status</label>
            <select
              id="filter-job-status"
              value={jobStatusId}
              onChange={(e) => setJobStatusId(e.target.value)}
            >
              <option value="">Any job status</option>
              {jobStatuses.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <label htmlFor="filter-workflow-stage">Workflow stage</label>
            <select
              id="filter-workflow-stage"
              value={filterStageId}
              onChange={(e) => setFilterStageId(e.target.value)}
            >
              <option value="">Any stage</option>
              {workflowStages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <label htmlFor="exclude-rejected">
              <input
                id="exclude-rejected"
                type="checkbox"
                checked={excludeRejected}
                onChange={(e) => setExcludeRejected(e.target.checked)}
              />
              Exclude rejected
            </label>
          </>
        )}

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

      {actionType === "add_to_job" && (
        <>
          <label htmlFor="target-job">Target job</label>
          <select
            id="target-job"
            value={targetJobId}
            onChange={(e) => setTargetJobId(e.target.value)}
          >
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.name}
              </option>
            ))}
          </select>
          {previewCandidates && previewCandidates.length > 0 && missingEmailCount > 0 && (
            <p>
              {missingEmailCount} of {previewCandidates.length} candidates have no email on
              file. Only candidates with an email on file will be added. If you&apos;d like to
              add everyone selected, including those without an email, add them to a list
              instead.
            </p>
          )}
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
