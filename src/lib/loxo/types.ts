export interface LoxoJob {
  id: string;
  title: string;
  status: string;
}

export interface LoxoCandidate {
  // Loxo's "candidate" (candidates_job_index) is a join between a person
  // and one job's pipeline. `id` is that join's own id (job-scoped: use it
  // for stage moves within this job). `personId` is the underlying person
  // (use it anywhere Loxo keys by person, e.g. campaign enrollment).
  id: string;
  personId: string;
  name: string;
  email: string;
  phone: string;
  currentStageId: string;
  // Raw value of this account's custom "Ranking" dynamic field
  // (custom_text_1), e.g. "A+" / "A" / "B" / "C" / "D"; "" when unset.
  ranking: string;
  // Person-list membership ids this candidate currently belongs to
  // (stringified), [] when on no lists.
  listIds: string[];
}

export interface LoxoWorkflowStage {
  id: string;
  name: string;
}

// The app's domain name for what Loxo itself calls a "person list" — kept
// as the public name here since the rest of the app (routes, UI, the
// design doc) already talks in terms of "saved search" and renaming it
// pervasively isn't worth the diff; only the backing Loxo resource changed.
export interface LoxoSavedSearch {
  id: string;
  name: string;
}

export interface LoxoCampaign {
  id: string;
  name: string;
}

// Shared { id, name } shape for simple option lists (owners, job statuses,
// jobs-as-targets, etc.) surfaced by the options route and consumed by
// ActionPanel's dropdowns.
export interface NamedOption {
  id: string;
  name: string;
}
