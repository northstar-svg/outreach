// Loxo's campaign_recipients resource carries no sent/replied timestamps
// (confirmed against this account's live data), so the caller computes
// both counts itself — sent from campaign recipients, responded from
// LoxoClient.getRespondedPersonIds — rather than this function inspecting
// per-recipient records.
export function computeReplyRate(sentCount: number, respondedCount: number): number {
  if (sentCount === 0) return 0;
  return Math.round((respondedCount / sentCount) * 1000) / 10;
}

export function isOpenJobStatus(
  status: string,
  openStatusValues: string[]
): boolean {
  const normalized = status.trim().toLowerCase();
  return openStatusValues.some((v) => v.trim().toLowerCase() === normalized);
}

export function replyRateColor(rate: number): "red" | "yellow" | "green" {
  if (rate < 20) return "red";
  if (rate <= 40) return "yellow";
  return "green";
}
