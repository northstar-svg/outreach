export const CAMPAIGN_BATCH_MIN = 20;
export const CAMPAIGN_BATCH_DEFAULT = 50;
export const CAMPAIGN_BATCH_MAX = 100;
export const STAGE_MOVE_BATCH_DEFAULT = 100;

function isPositiveInteger(size: number): boolean {
  return Number.isInteger(size) && size >= 1;
}

export function chunkArray<T>(items: T[], size: number): T[][] {
  if (!isPositiveInteger(size)) {
    throw new Error(`chunkArray size must be a positive integer, got ${size}`);
  }
  if (items.length === 0) return [];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export function validateCampaignBatchSize(
  size: number
): { valid: boolean; message?: string } {
  if (!isPositiveInteger(size) || size < CAMPAIGN_BATCH_MIN || size > CAMPAIGN_BATCH_MAX) {
    return {
      valid: false,
      message: `Batch size must be a whole number between ${CAMPAIGN_BATCH_MIN}-${CAMPAIGN_BATCH_MAX} (cold-email sending domains limit how many you can send per day).`,
    };
  }
  return { valid: true };
}
