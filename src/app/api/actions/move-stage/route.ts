import { createLoxoClient } from "../../../../lib/loxo/factory";
import { chunkArray, STAGE_MOVE_BATCH_DEFAULT } from "../../../../lib/batching";

interface MoveStageRequestBody {
  jobId: string;
  savedSearchId: string;
  targetStageId: string;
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

  const { jobId, savedSearchId, targetStageId, batchSize }: MoveStageRequestBody =
    await request.json();
  const effectiveBatchSize = batchSize ?? STAGE_MOVE_BATCH_DEFAULT;

  const client = createLoxoClient(apiKey);
  const candidates = await client.getSavedSearchCandidates(savedSearchId);
  const batches = chunkArray(candidates, effectiveBatchSize);

  let succeeded = 0;
  const failures: Failure[] = [];

  for (const batch of batches) {
    for (const candidate of batch) {
      try {
        await client.moveCandidateStage(jobId, candidate.id, targetStageId);
        succeeded += 1;
      } catch (error) {
        failures.push({
          candidateId: candidate.id,
          error: error instanceof Error ? error.message : String(error),
        });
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
