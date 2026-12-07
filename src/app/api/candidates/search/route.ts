import { withLoxoClient } from "../../../../lib/server/withLoxoClient";

export async function GET(request: Request) {
  return withLoxoClient(request, async (client) => {
    const url = new URL(request.url);
    const ownerIds = url.searchParams.getAll("ownerIds");
    const jobStatusIds = url.searchParams.getAll("jobStatusIds");
    const workflowStageIds = url.searchParams.getAll("workflowStageIds");
    const excludeRejected = url.searchParams.get("excludeRejected") === "true";

    const candidates = await client.searchCandidates({
      ownerIds,
      jobStatusIds,
      workflowStageIds,
      excludeRejected,
    });

    return { candidates };
  });
}
