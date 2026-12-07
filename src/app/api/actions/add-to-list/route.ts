import {
  withLoxoClient,
  RouteValidationError,
  describeLoxoError,
} from "../../../../lib/server/withLoxoClient";

interface AddToListRequestBody {
  listId?: string;
  personIds?: string[];
}

interface Failure {
  candidateId: string;
  error: string;
}

// One batch per request — client owns chunking, same pattern as
// move-stage/add-to-job. No enrolled-dedup pre-check: list-membership
// idempotency on this account is unconfirmed, so a duplicate add surfaces
// as a normal per-person failure instead.
export async function POST(request: Request) {
  return withLoxoClient(request, async (client) => {
    const body: AddToListRequestBody = await request.json().catch(() => ({}));
    const { listId, personIds } = body;

    if (!listId || !Array.isArray(personIds) || personIds.length === 0) {
      throw new RouteValidationError(400, "listId and a non-empty personIds array are required");
    }

    let succeeded = 0;
    const failures: Failure[] = [];

    for (const personId of personIds) {
      try {
        await client.addPersonToList(personId, listId);
        succeeded += 1;
      } catch (error) {
        failures.push({ candidateId: personId, error: describeLoxoError(error) });
      }
    }

    console.log("add_to_list_batch", {
      listId,
      total: personIds.length,
      succeeded,
      failed: failures.length,
    });

    return {
      total: personIds.length,
      succeeded,
      failed: failures.length,
      failures,
    };
  });
}
