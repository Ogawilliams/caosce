export type ScoringCriterion = {
  id: string;
  maxScore: number;
  weight: number;
  criticalFail: boolean;
  criticalThreshold: number;
};
export type CriterionScore = { criterionId: string; score: number };
function gcd(a: bigint, b: bigint): bigint {
  while (b) {
    [a, b] = [b, a % b];
  }
  return a;
}
/** Exact rational arithmetic, then half-up rounding to a percentage basis point.
 * An individual station calculation does not approve/publish an overall result. */
export function calculateChecklist(
  criteria: ScoringCriterion[],
  scores: CriterionScore[],
) {
  if (!criteria.length || scores.length !== criteria.length)
    throw new Error("Provide exactly one score for every criterion.");
  const values = new Map(scores.map((s) => [s.criterionId, s.score]));
  if (values.size !== scores.length)
    throw new Error("Duplicate criterion scores are not allowed.");
  let numerator = 0n,
    denominator = 1n,
    totalWeight = 0n;
  const failedCriticalCriteria: string[] = [];
  for (const c of criteria) {
    const score = values.get(c.id);
    if (
      !Number.isSafeInteger(c.maxScore) ||
      c.maxScore < 1 ||
      !Number.isSafeInteger(c.weight) ||
      c.weight < 1 ||
      !Number.isSafeInteger(c.criticalThreshold) ||
      c.criticalThreshold < 0 ||
      c.criticalThreshold >= c.maxScore
    )
      throw new Error("Invalid checklist configuration.");
    if (
      score === undefined ||
      !Number.isSafeInteger(score) ||
      score < 0 ||
      score > c.maxScore
    )
      throw new Error(
        "Scores must be whole numbers within each criterion maximum.",
      );
    numerator =
      numerator * BigInt(c.maxScore) +
      BigInt(score) * BigInt(c.weight) * denominator;
    denominator *= BigInt(c.maxScore);
    const d = gcd(numerator, denominator);
    numerator /= d;
    denominator /= d;
    totalWeight += BigInt(c.weight);
    if (c.criticalFail && score <= c.criticalThreshold)
      failedCriticalCriteria.push(c.id);
  }
  const divisor = denominator * totalWeight;
  const basisPoints = Number(
    (2n * numerator * 10000n + divisor) / (2n * divisor),
  );
  return {
    percentageBasisPoints: basisPoints,
    percentage: basisPoints / 100,
    criticalFail: failedCriticalCriteria.length > 0,
    failedCriticalCriteria,
  };
}
export function previewScore(
  criteria: ScoringCriterion[],
  scores: CriterionScore[],
) {
  return { ...calculateChecklist(criteria, scores), official: false as const };
}

/** Display a frozen station maximum without changing its weighted percentage. */
export function stationMark(basisPoints: number, maximumScore = 100) {
  if (
    !Number.isSafeInteger(maximumScore) ||
    maximumScore < 1 ||
    maximumScore > 1000 ||
    !Number.isSafeInteger(basisPoints) ||
    basisPoints < 0 ||
    basisPoints > 10000
  )
    throw new Error("Invalid station mark configuration.");
  return {
    score:
      Number((BigInt(basisPoints) * BigInt(maximumScore) + 50n) / 100n) / 100,
    maximumScore,
  };
}
