import { createLoxoClient } from "../../../lib/loxo/factory";
import { LoxoAuthError } from "../../../lib/loxo/client";
import { computeReplyRate, isOpenJobStatus } from "../../../lib/metrics";
import type { LoxoCampaignRecipient } from "../../../lib/loxo/types";

// This account's configured "open" job-status value(s). Flagged in the
// design doc as an assumption to confirm against the real Loxo workspace —
// adjust here once that's known.
const OPEN_STATUS_VALUES = ["Open"];

export async function GET(request: Request) {
  const apiKey = request.headers.get("X-Loxo-Api-Key");
  if (!apiKey) {
    return Response.json(
      { error: "Connect your Loxo account first" },
      { status: 400 }
    );
  }

  const client = createLoxoClient(apiKey);

  try {
    const jobs = (await client.listOpenJobs()).filter((job) =>
      isOpenJobStatus(job.status, OPEN_STATUS_VALUES)
    );
    const campaigns = await client.listCampaigns();

    const roles = await Promise.all(
      jobs.map(async (job) => {
        const [candidates, stages] = await Promise.all([
          client.getJobCandidates(job.id),
          client.listWorkflowStages(job.id),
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

        const candidateIds = new Set(candidates.map((c) => c.id));
        const relevantRecipients: LoxoCampaignRecipient[] = [];
        for (const campaign of campaigns) {
          const recipients = await client.getCampaignRecipients(campaign.id);
          relevantRecipients.push(
            ...recipients.filter((r) => candidateIds.has(r.candidateId))
          );
        }

        return {
          roleId: job.id,
          title: job.title,
          replyRate: computeReplyRate(relevantRecipients),
          stageCounts,
        };
      })
    );

    return Response.json({ roles });
  } catch (error) {
    if (error instanceof LoxoAuthError) {
      return Response.json(
        { error: "Your Loxo key was rejected — please re-enter it" },
        { status: 401 }
      );
    }
    throw error;
  }
}
