import { createLoxoClient } from "../../../../../lib/loxo/factory";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ roleId: string }> }
) {
  const apiKey = request.headers.get("X-Loxo-Api-Key");
  if (!apiKey) {
    return Response.json(
      { error: "Connect your Loxo account first" },
      { status: 400 }
    );
  }

  const { roleId } = await params;
  const client = createLoxoClient(apiKey);

  const [savedSearches, campaigns, workflowStages] = await Promise.all([
    client.listSavedSearches(),
    client.listCampaigns(),
    client.listWorkflowStages(roleId),
  ]);

  return Response.json({ savedSearches, campaigns, workflowStages });
}
