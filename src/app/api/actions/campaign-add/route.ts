import { withLoxoClient, RouteValidationError } from "../../../../lib/server/withLoxoClient";
import { validateCampaignBatchSize } from "../../../../lib/batching";

interface CampaignAddRequestBody {
  campaignId?: string;
  personIds?: string[];
}

// Processes exactly one batch per request (see move-stage/route.ts for why).
// Validating personIds.length here is what actually enforces the 20-100
// guardrail now — previously the cap only sized each internal chunk while
// still sending every chunk from a saved search of any size in one click
// (final-review Critical #3).
export async function POST(request: Request) {
  return withLoxoClient(request, async (client) => {
    const body: CampaignAddRequestBody = await request.json().catch(() => ({}));
    const { campaignId, personIds } = body;

    if (!campaignId || !Array.isArray(personIds)) {
      throw new RouteValidationError(400, "campaignId and a personIds array are required");
    }

    const validation = validateCampaignBatchSize(personIds.length);
    if (!validation.valid) {
      throw new RouteValidationError(400, validation.message ?? "Invalid batch size");
    }

    const failures: Array<{ candidateId: string; error: string }> = [];
    let succeeded = 0;
    try {
      await client.addCandidatesToCampaign(campaignId, personIds);
      succeeded = personIds.length;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      for (const personId of personIds) {
        failures.push({ candidateId: personId, error: message });
      }
    }

    return {
      total: personIds.length,
      succeeded,
      failed: failures.length,
      failures,
    };
  });
}
