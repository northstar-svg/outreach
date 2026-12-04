import { withLoxoClient } from "../../../../../lib/server/withLoxoClient";

// Lets the client preview a saved search's size and build its own batches
// before running a bulk action — see ActionPanel, which drives move-stage
// and campaign-add one batch (one request) at a time so the campaign-add
// guardrail actually limits how many candidates one click enrolls
// (final-review Critical #3), and so the progress bar can advance between
// real requests instead of jumping straight to 100% (Important #9/#10).
export async function GET(
  request: Request,
  { params }: { params: Promise<{ savedSearchId: string }> }
) {
  const { savedSearchId } = await params;
  return withLoxoClient(request, async (client) => {
    const candidates = await client.getSavedSearchCandidates(savedSearchId);
    return { candidates };
  });
}
