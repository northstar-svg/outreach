import {
  withLoxoClient,
  RouteValidationError,
  describeLoxoError,
} from "../../../../lib/server/withLoxoClient";

interface MoveStageRequestBody {
  jobId?: string;
  candidateIds?: string[];
  targetStageId?: string;
}

interface Failure {
  candidateId: string;
  error: string;
}

// Processes exactly one batch per request — the client (ActionPanel) owns
// chunking a saved search's full candidate list and looping over batches,
// so it can show real incremental progress and so a batch is never larger
// than what the user actually chose (final-review Important #9/#10, and
// the client-driven-batches fix that also makes campaign-add's guardrail
// in that route meaningful).
export async function POST(request: Request) {
  return withLoxoClient(request, async (client) => {
    const body: MoveStageRequestBody = await request.json().catch(() => ({}));
    const { jobId, candidateIds, targetStageId } = body;

    if (!jobId || !targetStageId || !Array.isArray(candidateIds) || candidateIds.length === 0) {
      throw new RouteValidationError(
        400,
        "jobId, targetStageId, and a non-empty candidateIds array are required"
      );
    }

    let succeeded = 0;
    const failures: Failure[] = [];

    for (const candidateId of candidateIds) {
      try {
        await client.moveCandidateStage(jobId, candidateId, targetStageId);
        succeeded += 1;
      } catch (error) {
        failures.push({ candidateId, error: describeLoxoError(error) });
      }
    }

    // No DB — this console line, captured by Vercel's Runtime Logs, is the
    // only server-side record a bulk action ever ran (the HTTP response is
    // the only other record, and it's lost if the tab closes unread).
    console.log("move_stage_batch", {
      jobId,
      targetStageId,
      total: candidateIds.length,
      succeeded,
      failed: failures.length,
    });

    return {
      total: candidateIds.length,
      succeeded,
      failed: failures.length,
      failures,
    };
  });
}
