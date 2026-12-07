const TIER_ORDER: Record<string, number> = {
  "A+": 0,
  A: 1,
  B: 2,
  C: 3,
  D: 4,
};

function tierValue(ranking: string): number {
  return TIER_ORDER[ranking] ?? Number.POSITIVE_INFINITY;
}

// Sorts a copy of `items` by rank tier (A+ first, D last, blank/unrecognized
// last of all). Array.prototype.sort is stable per the JS spec, so items
// within the same tier keep their original relative order.
export function sortByRank<T extends { ranking: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => tierValue(a.ranking) - tierValue(b.ranking));
}
