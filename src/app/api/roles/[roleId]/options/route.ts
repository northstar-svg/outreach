import { withLoxoClient } from "../../../../../lib/server/withLoxoClient";
import { isOpenJobStatus } from "../../../../../lib/metrics";

// Same configured "open" status value(s) /api/roles uses — see that
// route's comment. Kept in sync manually since there's no shared config.
const OPEN_STATUS_VALUES = ["Active"];

function settledOrEmpty<T>(result: PromiseSettledResult<T[]>): T[] {
  return result.status === "fulfilled" ? result.value : [];
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ roleId: string }> }
) {
  const { roleId } = await params;
  return withLoxoClient(request, async (client) => {
    // Campaigns are NOT filtered to this role here: on this account's real
    // data most campaigns have no job_id at all (built and sent
    // independently of a specific job), so scoping the dropdown by job
    // would leave it empty for exactly the common case. Job-scoping is
    // used only for the reply-rate metric in /api/roles, a different
    // concern from "which campaign can I add these candidates to".
    const [savedSearches, campaigns, workflowStages] = await Promise.all([
      client.listSavedSearches(),
      client.listCampaigns(),
      client.listWorkflowStages(roleId),
    ]);

    // The three filter/add-to-job lookups below are new, additive options —
    // a failure on any one of them (e.g. a non-admin key rejected on
    // /users) must not take down the existing move-stage/campaign/audit
    // actions this response has always served. Promise.allSettled with an
    // empty-array fallback keeps the rest of the panel working.
    const [ownersResult, jobStatusesResult, openJobsResult] = await Promise.allSettled([
      client.listUsers(),
      client.listJobStatuses(),
      client.listOpenJobs(),
    ]);
    const owners = settledOrEmpty(ownersResult);
    const jobStatuses = settledOrEmpty(jobStatusesResult);
    const openJobs = settledOrEmpty(openJobsResult);

    // Single source for the "add to job" target list: only genuinely open
    // jobs (closed/filled jobs aren't meaningful add-to-job targets),
    // excludes this role's own job (adding someone to the job they're
    // already in via this action isn't meaningful), and maps LoxoJob's
    // `title` to the NamedOption `name` field every other dropdown in this
    // response already uses.
    const jobs = openJobs
      .filter((job) => isOpenJobStatus(job.status, OPEN_STATUS_VALUES))
      .filter((job) => job.id !== roleId)
      .map((job) => ({ id: job.id, name: job.title }));

    return { savedSearches, campaigns, workflowStages, owners, jobStatuses, jobs };
  });
}
