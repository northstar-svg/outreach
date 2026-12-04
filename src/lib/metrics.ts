import type { LoxoCampaignRecipient } from "./loxo/types";

export function computeReplyRate(recipients: LoxoCampaignRecipient[]): number {
  const sent = recipients.filter((r) => r.sentAt !== null).length;
  if (sent === 0) return 0;
  const replied = recipients.filter(
    (r) => r.sentAt !== null && r.repliedAt !== null
  ).length;
  return Math.round((replied / sent) * 1000) / 10;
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
