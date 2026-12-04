import type {
  LoxoCampaign,
  LoxoCampaignRecipient,
  LoxoCandidate,
  LoxoJob,
  LoxoSavedSearch,
  LoxoWorkflowStage,
} from "./types";

// Base URL and paths below follow Loxo's REST API shape as indicated by this
// account's Loxo MCP tool names (jobs_index, candidates_job_index,
// workflow_stages_index, candidates_update, campaigns_index,
// campaign_recipients_index, campaign_recipients_update,
// email_tracking_index). Loxo scopes its API under an agency slug
// (https://app.loxo.co/api/<agency_slug>/...); exact paths/payload shapes
// must be confirmed against Loxo's own API reference and a live GET
// response before this is wired to real traffic.
const DEFAULT_BASE_URL = "https://app.loxo.co/api";

function agencySlug(): string {
  return process.env.LOXO_AGENCY_SLUG ?? "";
}

export class LoxoAuthError extends Error {
  readonly status: number;

  constructor(status: number, body: string) {
    super(`Loxo API authentication failed (status ${status}): ${body}`);
    this.name = "LoxoAuthError";
    this.status = status;
  }
}

export class LoxoApiError extends Error {
  readonly status: number;
  readonly body: string;

  constructor(status: number, body: string) {
    super(`Loxo API request failed (status ${status}): ${body}`);
    this.name = "LoxoApiError";
    this.status = status;
    this.body = body;
  }
}

export class LoxoClient {
  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;

  constructor(apiKey: string, fetchImpl: typeof fetch = fetch) {
    this.apiKey = apiKey;
    this.fetchImpl = fetchImpl;
    this.baseUrl = `${DEFAULT_BASE_URL}/${agencySlug()}`;
  }

  private async request<T>(path: string, options: RequestInit = {}): Promise<T> {
    const headers = new Headers(options.headers);
    headers.set("Authorization", `Bearer ${this.apiKey}`);
    if (options.body !== undefined && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method: options.method ?? "GET",
      ...options,
      headers,
    });

    if (!response.ok) {
      const body = await response.text();
      if (response.status === 401 || response.status === 403) {
        throw new LoxoAuthError(response.status, body);
      }
      throw new LoxoApiError(response.status, body);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return (await response.json()) as T;
  }

  async listOpenJobs(): Promise<LoxoJob[]> {
    const data = await this.request<{ jobs: LoxoJob[] }>("/jobs?status=open");
    return data.jobs;
  }

  async getJobCandidates(jobId: string): Promise<LoxoCandidate[]> {
    const data = await this.request<{ candidates: LoxoCandidate[] }>(
      `/jobs/${jobId}/candidates`,
    );
    return data.candidates;
  }

  async listWorkflowStages(jobId: string): Promise<LoxoWorkflowStage[]> {
    const data = await this.request<{ workflow_stages: LoxoWorkflowStage[] }>(
      `/jobs/${jobId}/workflow_stages`,
    );
    return data.workflow_stages;
  }

  async moveCandidateStage(jobId: string, candidateId: string, stageId: string): Promise<void> {
    await this.request<void>(`/jobs/${jobId}/candidates/${candidateId}`, {
      method: "PUT",
      body: JSON.stringify({ workflow_stage_id: stageId }),
    });
  }

  async listSavedSearches(): Promise<LoxoSavedSearch[]> {
    const data = await this.request<{ saved_searches: LoxoSavedSearch[] }>("/saved_searches");
    return data.saved_searches;
  }

  async getSavedSearchCandidates(searchId: string): Promise<LoxoCandidate[]> {
    const data = await this.request<{ candidates: LoxoCandidate[] }>(
      `/saved_searches/${searchId}/candidates`,
    );
    return data.candidates;
  }

  async listCampaigns(): Promise<LoxoCampaign[]> {
    const data = await this.request<{ campaigns: LoxoCampaign[] }>("/campaigns");
    return data.campaigns;
  }

  async getCampaignRecipients(campaignId: string): Promise<LoxoCampaignRecipient[]> {
    const data = await this.request<{ recipients: LoxoCampaignRecipient[] }>(
      `/campaigns/${campaignId}/recipients`,
    );
    return data.recipients;
  }

  async addCandidatesToCampaign(campaignId: string, candidateIds: string[]): Promise<void> {
    await this.request<void>(`/campaigns/${campaignId}/recipients`, {
      method: "POST",
      body: JSON.stringify({ candidate_ids: candidateIds }),
    });
  }
}
