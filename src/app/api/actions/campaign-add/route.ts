import { createLoxoClient } from "../../../../lib/loxo/factory";
import {
  chunkArray,
  validateCampaignBatchSize,
  CAMPAIGN_BATCH_DEFAULT,
} from "../../../../lib/batching";

interface CampaignAddRequestBody {
  savedSearchId: string;
  campaignId: string;
  batchSize?: number;
}

interface Failure {
  candidateId: string;
  error: string;
}

export async function POST(request: Request) {
  const apiKey = request.headers.get("X-Loxo-Api-Key");
  if (!apiKey) {
    return Response.json(
      { error: "Connect your Loxo account first" },
      { status: 400 }
    );
  }

  const { savedSearchId, campaignId, batchSize }: CampaignAddRequestBody =
    await request.json();
  const effectiveBatchSize = batchSize ?? CAMPAIGN_BATCH_DEFAULT;

  const validation = validateCampaignBatchSize(effectiveBatchSize);
  if (!validation.valid) {
    return Response.json({ error: validation.message }, { status: 400 });
  }

  const client = createLoxoClient(apiKey);
  const candidates = await client.getSavedSearchCandidates(savedSearchId);
  const batches = chunkArray(candidates, effectiveBatchSize);

  let succeeded = 0;
  const failures: Failure[] = [];

  for (const batch of batches) {
    try {
      await client.addCandidatesToCampaign(
        campaignId,
        batch.map((c) => c.id)
      );
      succeeded += batch.length;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      for (const candidate of batch) {
        failures.push({ candidateId: candidate.id, error: message });
      }
    }
  }

  return Response.json({
    total: candidates.length,
    succeeded,
    failed: failures.length,
    failures,
  });
}
