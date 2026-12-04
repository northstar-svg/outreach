import { withLoxoClient } from "../../../lib/server/withLoxoClient";
import { computeReplyRate, isOpenJobStatus } from "../../../lib/metrics";
import type { LoxoClient } from "../../../lib/loxo/client";

// This account's configured "open" job-status value(s), confirmed against
// this account's live Loxo data (active jobs carry status.name "Active").
// Still flagged as an assumption to confirm for any other Loxo workspace —
// adjust here once that's known for the deploying team.
const OPEN_STATUS_VALUES = ["Active"];

export async function GET(request: Request) {
  return withLoxoClient(request, async (client: LoxoClient) => {
    const jobs = (await client.listOpenJobs()).filter((job) =>
      isOpenJobStatus(job.status, OPEN_STATUS_VALUES)
    );

    const roles = await Promise.all(
      jobs.map(async (job) => {
        const [candidates, stages, campaigns] = await Promise.all([
          client.getJobCandidates(job.id),
          client.listWorkflowStages(job.id),
          client.listCampaigns(job.id),
        ]);

        const stageNameById = Object.fromEntries(
          stages.map((s) => [s.id, s.name])
        );
        const stageCounts: Record<string, number> = {};
        for (const candidate of candidates) {
          const name =
            stageNameById[candidate.currentStageId] ?? candidate.currentStageId;
          stageCounts[name] = (stageCounts[name] ?? 0) + 1;
        }

        // Campaigns are filtered to this job already (job_id), so this is
        // 1 call per campaign for this job rather than fetching every
        // campaign in the agency and filtering client-side.
        const recipientIdLists = await Promise.all(
          campaigns.map((c) => client.getCampaignRecipientPersonIds(c.id))
        );
        const sentPersonIds = Array.from(new Set(recipientIdLists.flat()));
        const respondedIds = await client.getRespondedPersonIds(sentPersonIds);

        return {
          roleId: job.id,
          title: job.title,
          replyRate: computeReplyRate(sentPersonIds.length, respondedIds.size),
          stageCounts,
        };
      })
    );

    return { roles };
  });
}
