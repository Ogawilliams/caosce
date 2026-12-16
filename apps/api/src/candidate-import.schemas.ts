import { z } from "zod";
import { candidateSchema } from "./people.schemas";
export const importColumns = [
  "fullName",
  "matricNumber",
  "programmeCode",
  "level",
  "academicSession",
] as const;
export const importPreviewInput = z
  .object({ csv: z.string().min(1).max(120000) })
  .strict();
export const importCommitInput = importPreviewInput
  .extend({
    previewHash: z.string().regex(/^[a-f0-9]{64}$/),
    operationId: z.uuid(),
  })
  .strict();
export function readCsv(source: string, columns: readonly string[]) {
  const text = source.replace(/^\uFEFF/, "");
  const records: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false,
    closed = false;
  const field = () => {
    row.push(cell);
    cell = "";
    closed = false;
  };
  const record = () => {
    field();
    if (row.some((v) => v.trim())) records.push(row);
    row = [];
    if (records.length > 501)
      throw new Error("Use at most 500 candidate rows per file.");
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else cell += ch;
      continue;
    }
    if (ch === ",") {
      field();
      continue;
    }
    if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      record();
      continue;
    }
    if (closed)
      throw new Error(
        "Unexpected characters after a quoted field. Check the CSV format.",
      );
    if (ch === '"') {
      if (cell !== "")
        throw new Error("Quotes must surround the whole CSV field.");
      quoted = true;
    } else cell += ch;
  }
  if (quoted) throw new Error("A quoted CSV field is not closed.");
  if (cell || row.length || closed) record();
  const header = records.shift();
  if (
    !header ||
    header.length !== columns.length ||
    new Set(header.map((v) => v.trim().toLowerCase())).size !==
      columns.length ||
    columns.some(
      (c) => !header.some((h) => h.trim().toLowerCase() === c.toLowerCase()),
    )
  )
    throw new Error(`Use exactly these column headers: ${columns.join(",")}`);
  if (!records.length) throw new Error("The file contains no candidate rows.");
  const indexes = columns.map((c) =>
    header.findIndex((h) => h.trim().toLowerCase() === c.toLowerCase()),
  );
  return records.map((cells, i) => ({
    row: i + 2,
    values: Object.fromEntries(
      columns.map((c, n) => [c, cells[indexes[n]] ?? ""]),
    ),
    errors:
      cells.length === columns.length
        ? []
        : [`Expected exactly ${columns.length} fields.`],
  }));
}
export function readCandidateCsv(source: string) {
  return readCsv(source, importColumns).map(({ row, values, errors }) => {
    values.programmeCode = values.programmeCode.trim().toUpperCase();
    const result = candidateSchema.safeParse(values);
    if (!errors.length && !result.success)
      errors.push(
        ...result.error.issues.map((e) => `${e.path.join(".")}: ${e.message}`),
      );
    return {
      row,
      values,
      candidate: errors.length || !result.success ? null : result.data,
      errors,
    };
  });
}
