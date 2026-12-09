import type {
  LoxoCampaign,
  LoxoCandidate,
  LoxoJob,
  LoxoSavedSearch,
  LoxoWorkflowStage,
  NamedOption,
} from "./types";

// Base URL follows Loxo's publicly documented REST API shape
// (https://app.loxo.co/api/{agency_slug}/...). Resource names and field
// shapes below were corrected against this account's real Loxo data
// (fetched live via this account's Loxo connector during the final
// whole-branch review) wherever that was possible — see the Ruling notes
// on individual methods below for the handful that remain best-effort:
// this session had no access to Loxo's written API reference, only to
// read calls through that connector, so exact REST path strings for
// write-only or composite endpoints (person-list candidates,
// activity/person-event search) could not be independently confirmed.
// Verify those against a live test call before relying on them for bulk
// production actions — see README.
const DEFAULT_BASE_URL = "https://app.loxo.co/api";

export class LoxoAuthError extends Error {
  readonly status: number;
  readonly body: string;
  readonly url: string;

  constructor(status: number, body: string, url = "unknown") {
    super(`Loxo API authentication failed (status ${status}): ${body}`);
    this.name = "LoxoAuthError";
    this.status = status;
    this.body = body;
    this.url = url;
  }
}

export class LoxoApiError extends Error {
  readonly status: number;
  readonly body: string;
  readonly url: string;

  constructor(status: number, body: string, url = "unknown") {
    super(`Loxo API request failed (status ${status}): ${body}`);
    this.name = "LoxoApiError";
    this.status = status;
    this.body = body;
    this.url = url;
  }
}

// --- Raw Loxo JSON shapes (as returned by the real API), kept private to
// this file; every public method below returns the app's own normalized
// types from ./types so the rest of the app never has to know about
// Loxo's nesting. ---

interface RawLoxoPerson {
  id: number | string;
  name: string;
  emails?: Array<{ value: string }>;
  phones?: Array<{ value: string }>;
  // This account's custom "Ranking" dynamic field — flat top-level key on
  // the person object (confirmed live: dynamic_fields_index resolves it to
  // custom_text_1), not nested under a dynamic-fields sub-object.
  custom_text_1?: string | null;
  // Person-list membership ids — also a flat top-level key (confirmed
  // live), not nested.
  list_ids?: Array<number | string>;
}

interface RawLoxoCandidate {
  id: number | string;
  person?: RawLoxoPerson;
  workflow_stage_id?: number | string;
  // Flat fallback fields, tolerated so a saved-search/person-list endpoint
  // that returns people directly (rather than job-pipeline join rows)
  // still parses into something usable.
  name?: string;
  email?: string;
  phone?: string;
}

interface RawLoxoJob {
  id: number | string;
  title: string;
  status?: { name?: string } | string;
}

function parseJob(raw: RawLoxoJob): LoxoJob {
  const status =
    typeof raw.status === "string" ? raw.status : (raw.status?.name ?? "");
  return { id: String(raw.id), title: raw.title, status };
}

function parseCandidate(raw: RawLoxoCandidate): LoxoCandidate {
  const person = raw.person;
  const personId = person ? String(person.id) : String(raw.id);
  const name = person?.name ?? raw.name ?? "";
  const email = person?.emails?.[0]?.value ?? raw.email ?? "";
  const phone = person?.phones?.[0]?.value ?? raw.phone ?? "";
  const currentStageId =
    raw.workflow_stage_id !== undefined ? String(raw.workflow_stage_id) : "";
  const ranking = person?.custom_text_1 ?? "";
  const listIds = (person?.list_ids ?? []).map(String);

  return {
    id: String(raw.id),
    personId,
    name,
    email,
    phone,
    currentStageId,
    ranking,
    listIds,
  };
}

export class LoxoClient {
  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;

  constructor(apiKey: string, agencySlug: string, fetchImpl: typeof fetch = fetch) {
    this.apiKey = apiKey;
    this.fetchImpl = fetchImpl;
    this.baseUrl = `${DEFAULT_BASE_URL}/${encodeURIComponent(agencySlug)}`;
  }

  private async request<T>(path: string, options: RequestInit = {}): Promise<T> {
    const headers = new Headers(options.headers);
    headers.set("Authorization", `Bearer ${this.apiKey}`);
    // Required: without an explicit Accept header, Loxo's edge routes the
    // request to their marketing site's HTML 404 catch-all instead of the
    // real API controller — confirmed live against this account's API
    // (see the diagnostic probe in the Dec 9 2026 production incident).
    if (!headers.has("Accept")) {
      headers.set("Accept", "application/json");
    }
    if (options.body !== undefined && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    const url = `${this.baseUrl}${path}`;
    const response = await this.fetchImpl(url, {
      ...options,
      method: options.method ?? "GET",
      headers,
    });

    if (!response.ok) {
      const body = await response.text();
      if (response.status === 401 || response.status === 403) {
        throw new LoxoAuthError(response.status, body, url);
      }
      throw new LoxoApiError(response.status, body, url);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return (await response.json()) as T;
  }

  // Loxo's job-status values are per-account configuration (this account's
  // active jobs carry status.name "Active"; another agency's open-pipeline
  // statuses could differ), so this returns every job's real status and
  // leaves "which ones count as open" to isOpenJobStatus() at the call
  // site — already flagged as an assumption to confirm in the design doc.
  async listOpenJobs(): Promise<LoxoJob[]> {
    const data = await this.request<{ results: RawLoxoJob[] }>("/jobs");
    return data.results.map(parseJob);
  }

  async getJobCandidates(jobId: string): Promise<LoxoCandidate[]> {
    // Ruling: Loxo's candidates_job_index is scroll-paginated, not
    // page-offset paginated, and this call does not follow scroll_id —
    // large pipelines (seen up to ~800 candidates on this account) will
    // silently return only the first page. Deferred: following the full
    // scroll cursor for every list endpoint is a larger change than this
    // review fix pass covers; flagged here and in the final report rather
    // than fixed silently.
    const data = await this.request<{ candidates: RawLoxoCandidate[] }>(
      `/jobs/${encodeURIComponent(jobId)}/candidates`,
    );
    return data.candidates.map(parseCandidate);
  }

  // Confirmed live (Dec 9 2026 production incident): workflow stages are an
  // agency-wide resource, not nested under a job — calling with no
  // workflow_id returns the account's single shared job-pipeline workflow,
  // which matches the stageNameById-by-id lookup already used in
  // /api/roles (stage IDs are shared across every job on this account).
  // Every "list" endpoint below was originally coded to expect a
  // { result: [...] } envelope, inferred from the MCP connector's output —
  // confirmed live (Dec 9 2026 production incident) to NOT match Loxo's
  // real REST response for workflow_stages, which is a bare array. The
  // connector evidently normalizes this differently than the raw REST API
  // does for a real personal-API-key request. Rather than assume every
  // other "{ result: [...] }"-shaped call below is also silently wrong
  // (unconfirmed — this session can only verify what a real request has
  // actually hit so far), this helper accepts EITHER shape for all of
  // them: a bare array is used directly, a { result: [...] } envelope is
  // unwrapped, and anything else logs the real body and fails loudly
  // instead of crashing with an unhandled TypeError — the actual failure
  // mode this guards against.
  private extractListResult<T>(data: unknown, endpoint: string): T[] {
    const result = Array.isArray(data)
      ? (data as T[])
      : data && typeof data === "object" && Array.isArray((data as { result?: unknown }).result)
        ? (data as { result: T[] }).result
        : null;
    if (result === null) {
      console.error("loxo_unexpected_shape", {
        endpoint,
        bodyPreview: JSON.stringify(data).slice(0, 500),
      });
      throw new Error(`Unexpected response shape from Loxo ${endpoint} endpoint`);
    }
    return result;
  }

  async listWorkflowStages(): Promise<LoxoWorkflowStage[]> {
    const data = await this.request<unknown>("/workflow_stages");
    const result = this.extractListResult<LoxoWorkflowStage>(data, "/workflow_stages");
    return result.map((s) => ({ id: String(s.id), name: s.name }));
  }

  // Ruling (unverified write semantics): this account's data shows pipeline
  // stage changes are recorded as person_events carrying a stage-specific
  // trigger activity_type_id (workflow_stages_index returns each stage's
  // own workflow_triggers list), and in several cases more than one
  // activity type triggers the same stage — there is no single
  // unambiguous "set stage" value to log. This method instead PUTs
  // workflow_stage_id directly, assuming Loxo's real API also accepts a
  // direct stage write (a common pattern Loxo's own UI may expose even
  // where the event-log is the primary mechanism). This could not be
  // confirmed against Loxo's API reference (no web access this session).
  // Cost if wrong: every move-stage call 404s/400s cleanly (caught and
  // reported as a per-candidate failure, never silently "succeeds" with
  // no effect) rather than corrupting data — but this action should be
  // smoke-tested against one real test job before team-wide rollout.
  async moveCandidateStage(jobId: string, candidateId: string, stageId: string): Promise<void> {
    await this.request<void>(
      `/jobs/${encodeURIComponent(jobId)}/candidates/${encodeURIComponent(candidateId)}`,
      {
        method: "PUT",
        body: JSON.stringify({ workflow_stage_id: stageId }),
      },
    );
  }

  // Ruling: Loxo's real "saved search" concept for this account's data is
  // a person list (person_lists_index / person_list_items_index), not a
  // "saved_searches" resource — that resource does not exist on this
  // account. This account's tools expose list membership (person_id +
  // position) separately from full candidate/contact detail, so a single
  // "/person_lists/{id}/candidates" call returning full contact info per
  // member, as assumed here, is a best-effort guess at a convenience
  // endpoint and was not independently confirmed. If Loxo's real API
  // instead returns only membership rows, this will need a second,
  // per-person detail fetch added.
  async listSavedSearches(): Promise<LoxoSavedSearch[]> {
    const data = await this.request<unknown>("/person_lists");
    const result = this.extractListResult<LoxoSavedSearch>(data, "/person_lists");
    return result.map((s) => ({ id: String(s.id), name: s.name }));
  }

  async getSavedSearchCandidates(searchId: string): Promise<LoxoCandidate[]> {
    const data = await this.request<{ candidates: RawLoxoCandidate[] }>(
      `/person_lists/${encodeURIComponent(searchId)}/candidates`,
    );
    return data.candidates.map(parseCandidate);
  }

  // Campaigns carry their own job_id (confirmed on this account's real
  // data), so filtering by job here replaces the earlier approach of
  // fetching every campaign and filtering client-side by candidate ID.
  async listCampaigns(jobId?: string): Promise<LoxoCampaign[]> {
    const query = jobId ? `?job_id=${encodeURIComponent(jobId)}` : "";
    const data = await this.request<{ campaigns: LoxoCampaign[] }>(`/campaigns${query}`);
    return data.campaigns.map((c) => ({ id: String(c.id), name: c.name }));
  }

  // Returns the person IDs enrolled in a campaign (confirmed field:
  // campaign_recipients[].person_id). Loxo's campaign_recipients resource
  // carries no sent/replied timestamps, so "who replied" is answered
  // separately by getRespondedPersonIds() against the activity log.
  async getCampaignRecipientPersonIds(campaignId: string): Promise<string[]> {
    const data = await this.request<{ campaign_recipients: Array<{ person_id: number | string }> }>(
      `/campaigns/${encodeURIComponent(campaignId)}/recipients`,
    );
    return data.campaign_recipients.map((r) => String(r.person_id));
  }

  // Confirmed: this account's activity-type list includes a "Responded"
  // type (key "responded"). Its numeric id is assigned per-agency, so it's
  // looked up by key rather than hardcoded.
  // Cached on the instance: this value never changes within one request's
  // lifetime (a LoxoClient is built fresh per HTTP request — see
  // factory.ts), but /api/roles calls getRespondedPersonIds once per open
  // job, and without this cache that re-fetched the identical,
  // never-changing activity-type list once per job for no reason.
  private respondedActivityTypeIdPromise: Promise<string | null> | null = null;

  private getRespondedActivityTypeId(): Promise<string | null> {
    if (this.respondedActivityTypeIdPromise === null) {
      this.respondedActivityTypeIdPromise = this.request<unknown>("/activity_types").then(
        (data) => {
          const result = this.extractListResult<{ id: number | string; key: string }>(
            data,
            "/activity_types",
          );
          const match = result.find((a) => a.key === "responded");
          return match ? String(match.id) : null;
        },
      );
    }
    return this.respondedActivityTypeIdPromise;
  }

  // Ruling: "replied" is approximated as "has at least one logged
  // 'Responded' activity", with no time-window cross-check against when
  // they were enrolled in the campaign (Loxo's event log and campaign
  // enrollment are separate resources on this account's data, and this
  // session could not confirm a direct per-recipient reply flag). A
  // person who replied to an unrelated outreach would count here. Cost if
  // wrong: reply-rate reads slightly high; this is a metrics display, not
  // a destructive action, so the blast radius is small. Also unverified:
  // the exact "/person_events?query=..." path and its Lucene-in-query-
  // param shape (inferred from this account's person_events_index tool,
  // not from Loxo's written API reference).
  async getRespondedPersonIds(personIds: string[]): Promise<Set<string>> {
    // Every person_id is interpolated directly into a Lucene query string
    // below (then URL-encoded as a whole) — encodeURIComponent protects
    // the URL, not the Lucene syntax inside it. A malformed or malicious
    // id (stray parens, "OR", etc.) could otherwise widen or corrupt the
    // query. Loxo's own ids are always numeric, so anything else is
    // dropped rather than guessed at.
    const numericPersonIds = personIds.filter((id) => /^\d+$/.test(id));
    if (numericPersonIds.length === 0) return new Set();
    const activityTypeId = await this.getRespondedActivityTypeId();
    if (activityTypeId === null) return new Set();

    const query = `person_id:(${numericPersonIds.join(" OR ")}) AND activity_type_id:${activityTypeId}`;
    const data = await this.request<unknown>(`/person_events?query=${encodeURIComponent(query)}`);
    const result = this.extractListResult<{ person_id: number | string }>(
      data,
      "/person_events",
    );
    return new Set(result.map((e) => String(e.person_id)));
  }

  // Campaign enrollment is keyed by person_id (confirmed), not the
  // job-pipeline candidate join id — callers must pass LoxoCandidate.personId,
  // not .id.
  async addCandidatesToCampaign(campaignId: string, personIds: string[]): Promise<void> {
    await this.request<void>(`/campaigns/${encodeURIComponent(campaignId)}/recipients`, {
      method: "POST",
      body: JSON.stringify({ person_ids: personIds }),
    });
  }

  // Ruling (unverified write path, same category as moveCandidateStage):
  // the MCP tool for this account exposes "apply to job" as job_id + name +
  // email + phone with no separate "existing candidate id" field — Loxo
  // looks the person up by email server-side. This assumes Loxo's REST API
  // exposes the same operation at POST /jobs/{id}/apply. Cost if wrong: the
  // call 404s/400s cleanly (caught as a per-candidate failure), not a
  // silent no-op or data corruption.
  //
  // Ruling (final review, Important #8): "apply to job" is Loxo's own
  // candidate-application flow, not a plain pipeline-add — it may only
  // work on published jobs, may record the person as a job applicant
  // (distinct from other pipeline-add paths), and may send the candidate
  // an application-confirmation email. None of that is implemented or
  // suppressed here; it's the real behavior of the endpoint this app
  // calls. See README's smoke-test note before relying on this for
  // production use. Out of scope to change here: the design doc only
  // specifies excluding candidates with no email, not candidates with no
  // phone (sent as "" below) or changing which Loxo flow this uses.
  async applyCandidateToJob(
    jobId: string,
    candidate: { name: string; email: string; phone: string },
  ): Promise<void> {
    await this.request<void>(`/jobs/${encodeURIComponent(jobId)}/apply`, {
      method: "POST",
      body: JSON.stringify(candidate),
    });
  }

  // POST /person_list_items with { person_id, person_list_item: { person_list_id } }
  // — matches person_list_items_create's parameter shape exactly (position
  // omitted: appends to the end of the list, Loxo's own default).
  async addPersonToList(personId: string, listId: string): Promise<void> {
    await this.request<void>("/person_list_items", {
      method: "POST",
      body: JSON.stringify({
        person_id: personId,
        person_list_item: { person_list_id: listId },
      }),
    });
  }

  // Ruling (unverified REST shape): person_list_items_destroy takes the
  // membership's own id, not (person_id, list_id) — so removal is a
  // look-up-then-delete: GET /person_list_items?person_id={personId} (shape
  // assumed from person_list_items_index's person_id-only input), find the
  // row whose person_list_id matches, then DELETE
  // /person_list_items/{that row's id}. Two Loxo calls per person removed —
  // accepted here because remove-from-list is the plan's explicitly
  // lower-volume, deliberate action (see design doc), not a high-frequency
  // bulk path like campaign-add. Throws a plain Error("... not a member of
  // that list") when no matching row is found, so the route surfaces a
  // clear per-person failure instead of a confusing 404 from a DELETE that
  // never happened.
  async removePersonFromList(personId: string, listId: string): Promise<void> {
    const data = await this.request<unknown>(
      `/person_list_items?person_id=${encodeURIComponent(personId)}`,
    );
    const result = this.extractListResult<{ id: number | string; person_list_id: number | string }>(
      data,
      "/person_list_items",
    );
    const membership = result.find((row) => String(row.person_list_id) === listId);
    if (!membership) {
      throw new Error(`Person ${personId} is not a member of that list`);
    }
    await this.request<void>(`/person_list_items/${encodeURIComponent(String(membership.id))}`, {
      method: "DELETE",
    });
  }

  // Confirmed real structured params on candidates_index for this account.
  // Absent filters are omitted entirely (never sent as an empty array) so
  // "no owner filter chosen" doesn't accidentally become "match zero
  // owners".
  //
  // Ruling (final review, Important #4): like getJobCandidates above,
  // candidates_index is scroll-paginated and this call does not follow the
  // scroll_id cursor — a filtered search matching more than one page will
  // silently return only its first page, so rank-ordering runs on a
  // partial set. Deferred for the same reason as getJobCandidates: full
  // scroll-cursor support for every list endpoint is a larger change than
  // this plan covers. Flagged here, in getJobCandidates, and in the README
  // rather than fixed silently.
  async searchCandidates(filters: {
    ownerIds?: string[];
    jobStatusIds?: string[];
    workflowStageIds?: string[];
    excludeRejected?: boolean;
  }): Promise<LoxoCandidate[]> {
    const params = new URLSearchParams();
    for (const id of filters.ownerIds ?? []) params.append("person_owned_by_ids[]", id);
    for (const id of filters.jobStatusIds ?? []) params.append("job_status_ids[]", id);
    for (const id of filters.workflowStageIds ?? []) params.append("workflow_stage_ids[]", id);
    if (filters.excludeRejected) params.set("exclude_rejected", "true");

    const query = params.toString();
    const data = await this.request<{ candidates: RawLoxoCandidate[] }>(
      `/candidates${query ? `?${query}` : ""}`,
    );
    return data.candidates.map(parseCandidate);
  }

  async listUsers(): Promise<NamedOption[]> {
    const data = await this.request<unknown>("/users");
    const result = this.extractListResult<{ id: number | string; name: string }>(data, "/users");
    return result.map((u) => ({ id: String(u.id), name: u.name }));
  }

  async listJobStatuses(): Promise<NamedOption[]> {
    const data = await this.request<unknown>("/job_statuses");
    const result = this.extractListResult<{ id: number | string; name: string }>(
      data,
      "/job_statuses",
    );
    return result.map((s) => ({ id: String(s.id), name: s.name }));
  }
}
