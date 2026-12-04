import { createLoxoClient } from "../../../../lib/loxo/factory";
import type { LoxoCandidate } from "../../../../lib/loxo/types";

type AuditField = "email" | "phone";
const VALID_FIELDS: AuditField[] = ["email", "phone"];

interface DataGapAuditRequestBody {
  savedSearchId: string;
  field: string;
}

function isMissing(candidate: LoxoCandidate, field: AuditField): boolean {
  return candidate[field].trim() === "";
}

export async function POST(request: Request) {
  const apiKey = request.headers.get("X-Loxo-Api-Key");
  if (!apiKey) {
    return Response.json(
      { error: "Connect your Loxo account first" },
      { status: 400 }
    );
  }

  const { savedSearchId, field }: DataGapAuditRequestBody = await request.json();

  if (!VALID_FIELDS.includes(field as AuditField)) {
    return Response.json(
      { error: `field must be one of: ${VALID_FIELDS.join(", ")}` },
      { status: 400 }
    );
  }

  const client = createLoxoClient(apiKey);
  const candidates = await client.getSavedSearchCandidates(savedSearchId);

  const missing = candidates
    .filter((candidate) => isMissing(candidate, field as AuditField))
    .map((candidate) => ({ candidateId: candidate.id, name: candidate.name }));

  return Response.json({ missing });
}
