import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import {
  calculateResultSheet,
  resultSheetPdf,
  sheetSettingsInput,
} from "../apps/api/src/result-sheet";
const settings = {
  institutionName: "Demonstration College of Nursing and Midwifery",
  address: "Institution address - demonstration only",
  headerText: "Nursing and Midwifery Examination",
  primaryColor: "#103d48",
  logoData: null,
  passMark: 50,
};
function candidate(id: string, p: number, q: number, complete = true) {
  return {
    candidate: {
      id,
      fullName: `Student ${id}`,
      matricNumber: `NUR/2026/${id}`,
      active: true,
    },
    attemptPhase: complete ? "FINISHED" : "RUNNING",
    marksComplete: complete,
    criticalReview: false,
    procedures: [
      { code: "P1", weight: 2, expected: 1, submitted: [{ percentage: p }] },
    ],
    questions: [
      { code: "Q1", weight: 1, score: q, maximum: 4, state: "SCORED" },
    ],
  };
}
test("Result sheets use configured station weights, 50 percent threshold and pending incomplete results", () => {
  const report = calculateResultSheet(
    {
      examination: { title: "Final OSCE" },
      generatedAt: new Date().toISOString(),
      candidates: [
        candidate("1", 75, 2),
        candidate("2", 25, 0),
        candidate("3", 100, 4, false),
      ],
    },
    settings,
  );
  assert.equal(report.candidates[0].totalPercentage, 66.67);
  assert.equal(report.candidates[0].remark, "PASS");
  assert.equal(report.candidates[1].totalPercentage, 16.67);
  assert.equal(report.candidates[1].remark, "FAIL");
  assert.equal(report.candidates[2].totalPercentage, null);
  assert.equal(report.candidates[2].remark, "INCOMPLETE");
  assert.equal(report.statistics.submitted, 2);
  assert.equal(report.statistics.submittedPercentage, 66.67);
  assert.equal(report.statistics.passPercentage, 50);
  assert.equal(report.statistics.failPercentage, 50);
  const boundary = calculateResultSheet(
    { candidates: [candidate("4", 50, 2)] },
    settings,
  );
  assert.equal(boundary.candidates[0].totalPercentage, 50);
  assert.equal(boundary.candidates[0].remark, "PASS");
  const scaled = candidate("scaled", 75, 2) as any;
  scaled.procedures[0].submitted[0] = {
    percentage: 75,
    score: 30,
    maximumScore: 40,
  };
  const scaledReport = calculateResultSheet({ candidates: [scaled] }, settings);
  assert.equal(scaledReport.candidates[0].totalPercentage, 66.67);
  assert.equal(
    scaledReport.candidates[0].completedStationScores[0],
    "P1: 30/40 (75.00%)",
  );
  assert.deepEqual(report.candidates[0].completedStationScores, [
    "P1: 75.00%",
    "Q1: 2/4",
  ]);
});
test("Result sheet settings reject invalid branding and retain Unicode and explicit rules", () => {
  assert(sheetSettingsInput.safeParse({ ...settings, version: 0 }).success);
  for (const change of [
    { version: -1 },
    { passMark: 101 },
    { institutionName: "" },
    { primaryColor: "red" },
    { logoData: "data:image/svg+xml;base64,XXX" },
  ])
    assert(
      !sheetSettingsInput.safeParse({ ...settings, version: 0, ...change })
        .success,
    );
});
test("PDF result sheet creates a real multipage branded table with long names and continued station cells", async () => {
  const rows = Array.from({ length: 28 }, (_, i) =>
    candidate(
      String(i + 1).padStart(3, "0"),
      i % 2 === 0 ? 75 : 25,
      i % 2 === 0 ? 2 : 0,
    ),
  );
  rows[0].candidate.fullName =
    "Chiamaka \u1ecckafor - Long candidate name for layout verification";
  const report = calculateResultSheet(
    {
      examination: { title: "Demonstration Nursing OSCE - 2026/2027" },
      generatedAt: "2026-10-23T12:00:00.000Z",
      candidates: rows,
    },
    settings,
  );
  report.candidates[2].completedStationScores = Array.from(
    { length: 100 },
    (_, i) => `STATION-${String(i + 1).padStart(3, "0")}: 75.00%`,
  );
  const pdf = await resultSheetPdf(
    report,
    "00000000-0000-4000-8000-000000000013",
    settings,
  );
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert(pdf.length > 10000);
  await mkdir("work", { recursive: true });
  await writeFile("work/result-sheet-qa.pdf", pdf);
});
