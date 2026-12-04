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
    const [savedSearches, campaigns, workflowStages] = await Promise.all([
      client.listSavedSearches(),
      client.listCampaigns(),
      client.listWorkflowStages(roleId),
    ]);

    return { savedSearches, campaigns, workflowStages };
  });
}
