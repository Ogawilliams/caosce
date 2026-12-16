import { z } from "zod";
const fields = {
  options: z
    .array(
      z
        .object({
          id: z.enum(["A", "B", "C", "D"]),
          label: z.string().trim().min(1).max(500),
        })
        .strict(),
    )
    .length(4),
  correctOptionId: z.enum(["A", "B", "C", "D"]),
  maximumScore: z.number().int().min(1).max(1000),
};
function distinct(
  v: { options: { id: string; label: string }[] },
  c: z.RefinementCtx,
) {
  if (
    new Set(v.options.map((o) => o.id)).size !== 4 ||
    new Set(v.options.map((o) => o.label.toLowerCase())).size !== 4
  )
    c.addIssue({
      code: "custom",
      message:
        "Each question needs four distinct choices with unique identifiers.",
    });
}
export const additionalQuestionSchema = z
  .object({
    ...fields,
    id: z.uuid(),
    prompt: z.string().trim().min(1).max(2000),
  })
  .strict()
  .superRefine(distinct);
export const mcqSchema = z
  .object({
    ...fields,
    additionalQuestions: z.array(additionalQuestionSchema).max(49).optional(),
  })
  .strict()
  .superRefine((v, c) => {
    distinct(v, c);
    const extras = v.additionalQuestions ?? [];
    if (new Set(extras.map((q) => q.id)).size !== extras.length)
      c.addIssue({
        code: "custom",
        message: "Question identifiers must be unique.",
      });
    if (v.maximumScore + extras.reduce((n, q) => n + q.maximumScore, 0) > 1000)
      c.addIssue({
        code: "custom",
        message: "The complete station must have at most 1000 available marks.",
      });
  });
export function publicMcq(config: unknown) {
  const key = mcqSchema.parse(config);
  const { correctOptionId, additionalQuestions, ...head } = key;
  return {
    ...head,
    ...(additionalQuestions?.length
      ? {
          additionalQuestions: additionalQuestions.map(
            ({ correctOptionId, ...q }) => q,
          ),
        }
      : {}),
  };
}
export function calculateMcq(config: unknown, response: string) {
  const key = mcqSchema.parse(config),
    extras = key.additionalQuestions ?? [];
  if (!extras.length) {
    if (response !== "" && !key.options.some((o) => o.id === response))
      throw new Error("Choose one of the saved answer options.");
    return {
      score: response === key.correctOptionId ? key.maximumScore : 0,
      maximumScore: key.maximumScore,
      algorithm: "MCQ_EXACT_V1",
    };
  }
  let answers: Record<string, unknown> = {};
  try {
    answers = response ? JSON.parse(response) : {};
  } catch {
    throw new Error("Saved question answers must be a valid answer set.");
  }
  if (!answers || Array.isArray(answers) || typeof answers !== "object")
    throw new Error("Saved question answers must be an object.");
  const questions = [{ id: "Q1", ...key }, ...extras],
    ids = new Set(questions.map((q) => q.id));
  if (Object.keys(answers).some((id) => !ids.has(id)))
    throw new Error("The response contains an unknown question.");
  let score = 0,
    maximumScore = 0;
  for (const q of questions) {
    const answer = answers[q.id] ?? "";
    if (answer !== "" && !q.options.some((o) => o.id === answer))
      throw new Error("Choose a valid option for each question.");
    maximumScore += q.maximumScore;
    if (answer === q.correctOptionId) score += q.maximumScore;
  }
  return { score, maximumScore, algorithm: "MCQ_SET_V2" };
}
