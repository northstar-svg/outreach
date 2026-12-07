import { withLoxoClient } from "../../../../../lib/server/withLoxoClient";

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
    const [savedSearches, campaigns, workflowStages, owners, jobStatuses, openJobs] =
      await Promise.all([
        client.listSavedSearches(),
        client.listCampaigns(),
        client.listWorkflowStages(roleId),
        client.listUsers(),
        client.listJobStatuses(),
        client.listOpenJobs(),
      ]);

    // Single source for the "add to job" target list: excludes this role's
    // own job (adding someone to the job they're already in via this
    // action isn't meaningful) and maps LoxoJob's `title` to the NamedOption
    // `name` field every other dropdown in this response already uses.
    const jobs = openJobs
      .filter((job) => job.id !== roleId)
      .map((job) => ({ id: job.id, name: job.title }));

    return { savedSearches, campaigns, workflowStages, owners, jobStatuses, jobs };
  });
}
