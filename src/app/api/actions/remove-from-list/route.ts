import {
  withLoxoClient,
  RouteValidationError,
  describeLoxoError,
} from "../../../../lib/server/withLoxoClient";

interface RemoveFromListRequestBody {
  listId?: string;
  personIds?: string[];
}

interface Failure {
  candidateId: string;
  error: string;
}

// One batch per request — client owns chunking, same pattern as
// move-stage/add-to-job. Removing a non-member (stale UI state,
// double-click) surfaces as a normal per-person failure via
// removePersonFromList's "not a member of that list" error, not a crash.
export async function POST(request: Request) {
  return withLoxoClient(request, async (client) => {
    const body: RemoveFromListRequestBody = await request.json().catch(() => ({}));
    const { listId, personIds } = body;

    if (!listId || !Array.isArray(personIds) || personIds.length === 0) {
      throw new RouteValidationError(400, "listId and a non-empty personIds array are required");
    }

    let succeeded = 0;
    const failures: Failure[] = [];

    for (const personId of personIds) {
      try {
        await client.removePersonFromList(personId, listId);
        succeeded += 1;
      } catch (error) {
        failures.push({ candidateId: personId, error: describeLoxoError(error) });
      }
    }

    console.log("remove_from_list_batch", {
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
