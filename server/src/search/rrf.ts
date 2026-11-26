/** Reciprocal Rank Fusion constant from the original paper; damps the weight of top ranks. */
export const RRF_K = 60;

/**
 * Fuses several ranked id lists: score(id) = Σ 1 / (rankOffset + rank), rank starting at 1.
 * Returns ids by descending fused score; ties keep first-seen order.
 */
export function reciprocalRankFusion(rankings: string[][], rankOffset = RRF_K): { id: string; score: number }[] {
  const scores = new Map<string, number>();
  for (const ranking of rankings) {
    ranking.forEach((itemId, index) => {
      scores.set(itemId, (scores.get(itemId) ?? 0) + 1 / (rankOffset + index + 1));
    });
  }
  return [...scores.entries()]
    .map(([itemId, score]) => ({ id: itemId, score }))
    .sort((left, right) => right.score - left.score);
}
