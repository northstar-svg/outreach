import { withLoxoClient, RouteValidationError } from "../../../../lib/server/withLoxoClient";
import type { LoxoCandidate } from "../../../../lib/loxo/types";

type AuditField = "email" | "phone";
const VALID_FIELDS: AuditField[] = ["email", "phone"];

interface DataGapAuditRequestBody {
  savedSearchId?: string;
  field?: string;
}

function isMissing(candidate: LoxoCandidate, field: AuditField): boolean {
  const value = candidate[field];
  return value === null || value === undefined || value.trim() === "";
}

export async function POST(request: Request) {
  return withLoxoClient(request, async (client) => {
    const { savedSearchId, field }: DataGapAuditRequestBody = await request
      .json()
      .catch(() => ({}));

    if (!savedSearchId) {
      throw new RouteValidationError(400, "savedSearchId is required");
    }
    if (!field || !VALID_FIELDS.includes(field as AuditField)) {
      throw new RouteValidationError(400, `field must be one of: ${VALID_FIELDS.join(", ")}`);
    }

    const candidates = await client.getSavedSearchCandidates(savedSearchId);

    const missing = candidates
      .filter((candidate) => isMissing(candidate, field as AuditField))
      .map((candidate) => ({ candidateId: candidate.id, name: candidate.name }));

    return { missing };
  });
}
