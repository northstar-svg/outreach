import {
  withLoxoClient,
  RouteValidationError,
  describeLoxoError,
} from "../../../../lib/server/withLoxoClient";

interface AddToJobCandidate {
  candidateId: string;
  name: string;
  email: string;
  phone: string;
}

interface AddToJobRequestBody {
  targetJobId?: string;
  candidates?: AddToJobCandidate[];
}

interface Failure {
  candidateId: string;
  error: string;
}

// One batch per request — same client-owns-chunking pattern as
// move-stage/campaign-add.
export async function POST(request: Request) {
  return withLoxoClient(request, async (client) => {
    const body: AddToJobRequestBody = await request.json().catch(() => ({}));
    const { targetJobId, candidates } = body;

    if (!targetJobId || !Array.isArray(candidates) || candidates.length === 0) {
      throw new RouteValidationError(
        400,
        "targetJobId and a non-empty candidates array are required"
      );
    }

    let succeeded = 0;
    const failures: Failure[] = [];

    for (const candidate of candidates) {
      try {
        await client.applyCandidateToJob(targetJobId, {
          name: candidate.name,
          email: candidate.email,
          phone: candidate.phone,
        });
        succeeded += 1;
      } catch (error) {
        failures.push({ candidateId: candidate.candidateId, error: describeLoxoError(error) });
      }
    }

    console.log("add_to_job_batch", {
      targetJobId,
      total: candidates.length,
      succeeded,
      failed: failures.length,
    });

    return {
      total: candidates.length,
      succeeded,
      failed: failures.length,
      failures,
    };
  });
}
