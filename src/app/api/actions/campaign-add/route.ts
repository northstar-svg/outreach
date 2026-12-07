import {
  withLoxoClient,
  RouteValidationError,
  describeLoxoError,
} from "../../../../lib/server/withLoxoClient";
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

    // Idempotence: a double-click, a retried request, or two teammates
    // running the same action around the same time must not enroll the
    // same person twice — on a real campaign that means the candidate
    // gets the cold-email sequence sent to them a second time. Checking
    // existing recipients first makes re-running this action with
    // (partly) the same batch safe.
    const alreadyEnrolled = new Set(await client.getCampaignRecipientPersonIds(campaignId));
    const toAdd = personIds.filter((id) => !alreadyEnrolled.has(id));
    const skippedCount = personIds.length - toAdd.length;

    const failures: Array<{ candidateId: string; error: string }> = [];
    let succeeded = skippedCount;
    if (toAdd.length > 0) {
      try {
        await client.addCandidatesToCampaign(campaignId, toAdd);
        succeeded += toAdd.length;
      } catch (error) {
        const message = describeLoxoError(error);
        for (const personId of toAdd) {
          failures.push({ candidateId: personId, error: message });
        }
      }
    }

    // No DB — this console line, captured by Vercel's Runtime Logs, is the
    // only server-side record a bulk action ever ran (the HTTP response is
    // the only other record, and it's lost if the tab closes unread).
    console.log("campaign_add_batch", {
      campaignId,
      total: personIds.length,
      skipped: skippedCount,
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
