import { z } from "zod";
import PDFDocument from "pdfkit";
import { resolve } from "node:path";
export const sheetSettingsInput = z
  .object({
    version: z.number().int().min(0),
    institutionName: z.string().trim().min(2).max(160),
    address: z.string().trim().max(240),
    headerText: z.string().trim().max(160),
    primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    logoData: z.string().max(23000).nullable(),
    passMark: z.number().int().min(0).max(100),
  })
  .strict()
  .superRefine((v, c) => {
    if (v.logoData) {
      try {
        if (!v.logoData.startsWith("data:image/png;base64,")) throw 0;
        const b = Buffer.from(v.logoData.slice(22), "base64");
        if (
          b.length > 16384 ||
          b.length < 33 ||
          b.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
          b.readUInt32BE(16) > 1000 ||
          b.readUInt32BE(20) > 1000 ||
          !b.readUInt32BE(16) ||
          !b.readUInt32BE(20)
        )
          throw 0;
      } catch {
        c.addIssue({
          code: "custom",
          message: "Use a valid PNG logo up to 16 KB and 1000 pixels per side.",
        });
      }
    }
  });
export type SheetSettings = Omit<z.infer<typeof sheetSettingsInput>, "version">;
export function calculateResultSheet(
  overview: any,
  settings: SheetSettings | null,
) {
  const policy = settings ?? { passMark: 50 };
  const candidates = overview.candidates.map((c: any) => {
    let numerator = 0n,
      denominator = 1n,
      totalWeight = 0n;
    const completed: string[] = [];
    let unresolved = false;
    function add(n: bigint, d: bigint, w: number) {
      numerator = numerator * d + n * BigInt(w) * denominator;
      denominator *= d;
      totalWeight += BigInt(w);
    }
    for (const p of c.procedures) {
      if (p.submitted.length > 1) unresolved = true;
      if (p.submitted.length === p.expected) {
        const labels = p.submitted.map((a: any) =>
          a.maximumScore && a.maximumScore !== 100
            ? `${a.score}/${a.maximumScore} (${a.percentage.toFixed(2)}%)`
            : `${a.percentage.toFixed(2)}%`,
        );
        completed.push(`${p.code}: ${labels.join(" / ")}`);
        if (p.submitted.length > 1) unresolved = true;
        else
          add(
            p.submitted.reduce(
              (n: bigint, a: any) => n + BigInt(Math.round(a.percentage * 100)),
              0n,
            ),
            BigInt(p.expected),
            p.weight,
          );
      }
    }
    for (const q of c.questions) {
      if (q.state === "SCORED") {
        completed.push(`${q.code}: ${q.score}/${q.maximum}`);
        add(BigInt(q.score) * 10000n, BigInt(q.maximum), q.weight ?? 1);
      }
    }
    let percentage: number | null = null,
      remark = "INCOMPLETE";
    if (c.marksComplete && !unresolved && totalWeight > 0n) {
      const divisor = denominator * totalWeight;
      percentage = Number((numerator * 2n + divisor) / (divisor * 2n)) / 100;
      remark = percentage >= policy.passMark ? "PASS" : "FAIL";
    } else if (unresolved) remark = "PENDING MODERATION";
    if (c.attemptPhase === "CANCELLED") remark = "CANCELLED";
    return {
      ...c,
      completedStationScores: completed,
      totalPercentage: percentage,
      remark,
    };
  });
  const submitted = candidates.filter((c: any) => c.marksComplete).length,
    passed = candidates.filter((c: any) => c.remark === "PASS").length,
    failed = candidates.filter((c: any) => c.remark === "FAIL").length,
    graded = passed + failed;
  return {
    ...overview,
    settingsVersion: 0,
    candidates,
    reportSettings: settings,
    statistics: {
      totalCandidates: candidates.length,
      submitted,
      submittedPercentage: candidates.length
        ? Math.round((submitted * 10000) / candidates.length) / 100
        : 0,
      passed,
      failed,
      graded,
      passPercentage: graded ? Math.round((passed * 10000) / graded) / 100 : 0,
      failPercentage: graded ? Math.round((failed * 10000) / graded) / 100 : 0,
      pending: candidates.length - graded,
      passMark: policy.passMark,
    },
  };
}
export async function resultSheetPdf(
  overview: any,
  reportId: string,
  settings: SheetSettings,
): Promise<Buffer> {
  return new Promise((resolveBuffer, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      layout: "landscape",
      margin: 24,
      bufferPages: true,
      info: {
        Title: `${settings.institutionName} - Result sheet`,
        Author: settings.institutionName,
      },
    });
    const chunks: Buffer[] = [];
    doc.on("data", (b) => chunks.push(b));
    doc.on("end", () => resolveBuffer(Buffer.concat(chunks)));
    doc.on("error", reject);
    try {
      doc.registerFont("Body", resolve("assets/fonts/DejaVuSans.ttf"));
      doc.font("Body");
      const widths = [50, 160, 110, 250, 90, 118],
        left = 32,
        width = 778;
      let y = 0,
        page = 0;
      const channels = settings.primaryColor
        .slice(1)
        .match(/../g)!
        .map((h) => parseInt(h, 16) / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      const headerInk =
        0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2] >
        0.179
          ? "#000000"
          : "#ffffff";
      const cols = [
        "Serial number",
        "Candidate name",
        "Matric number",
        "Exams attempted score",
        "Total score",
        "Remarks",
      ];
      function header() {
        page++;
        doc.rect(0, 0, 842, 8).fill(settings.primaryColor);
        doc.fillColor("#163647");
        if (settings.logoData)
          doc.image(
            Buffer.from(settings.logoData.slice(22), "base64"),
            left,
            22,
            { fit: [46, 46] },
          );
        const tx = settings.logoData ? left + 60 : left;
        doc.fontSize(16);
        const nameHeight = doc.heightOfString(settings.institutionName, {
          width: width - (tx - left),
        });
        doc.fillColor("#163647").text(settings.institutionName, tx, 23, {
          width: width - (tx - left),
        });
        let nextY = 23 + Math.max(nameHeight, settings.logoData ? 46 : 0) + 7;
        const sub = [settings.address, settings.headerText]
          .filter(Boolean)
          .join(" | ");
        doc.fontSize(8).fillColor("#506171");
        if (sub) {
          const h = doc.heightOfString(sub, { width });
          doc.text(sub, left, nextY, { width });
          nextY += h + 9;
        }
        doc
          .fontSize(11)
          .fillColor(settings.primaryColor)
          .text("EXAMINATION RESULT SHEET", left, nextY, { width });
        nextY += 22;
        const examLine = `${overview.examination.title} | Pass mark: ${overview.statistics.passMark}% | WORKING - NOT PUBLISHED`;
        doc.fontSize(8).fillColor("#344658");
        const examH = doc.heightOfString(examLine, { width });
        doc.text(examLine, left, nextY, { width });
        nextY += examH + 10;
        doc.text(
          `Submitted: ${overview.statistics.submitted} (${overview.statistics.submittedPercentage}%)    Pass: ${overview.statistics.passed} (${overview.statistics.passPercentage}%)    Fail: ${overview.statistics.failed} (${overview.statistics.failPercentage}%)    Pending: ${overview.statistics.pending}`,
          left,
          nextY,
          { width },
        );
        y = nextY + 24;
        let x = left;
        for (let i = 0; i < cols.length; i++) {
          doc
            .rect(x, y, widths[i], 35)
            .fillAndStroke(settings.primaryColor, "#d8e1e7");
          doc
            .fillColor(headerInk)
            .fontSize(8)
            .text(cols[i], x + 6, y + 7, { width: widths[i] - 12, height: 27 });
          x += widths[i];
        }
        y += 35;
      }
      header();
      if (!overview.candidates.length) {
        doc
          .fillColor("#4b5b68")
          .fontSize(9)
          .text("No candidates enrolled.", left, y + 12, { width });
      }
      for (const [index, c] of overview.candidates.entries()) {
        const groups: string[] = [];
        let group = "";
        doc.fontSize(8);
        for (const entry of c.completedStationScores) {
          const proposed = group ? `${group}; ${entry}` : entry;
          if (
            group &&
            doc.heightOfString(proposed, { width: widths[3] - 12 }) > 180
          ) {
            groups.push(group);
            group = entry;
          } else group = proposed;
        }
        groups.push(group || "No completed stations");
        for (const [part, stationText] of groups.entries()) {
          const values = [
            String(index + 1) + (part ? " cont." : ""),
            c.candidate.fullName,
            c.candidate.matricNumber ?? "Not recorded",
            stationText,
            c.totalPercentage === null
              ? "Pending"
              : `${c.totalPercentage.toFixed(2)}%`,
            c.remark + (c.criticalReview ? "\nCritical flag" : ""),
          ];
          doc.fontSize(8);
          const rowHeight = Math.max(
            34,
            ...values.map(
              (v, i) => doc.heightOfString(v, { width: widths[i] - 12 }) + 14,
            ),
          );
          if (y + rowHeight > 535) {
            doc.addPage();
            header();
          }
          let x = left;
          for (let i = 0; i < values.length; i++) {
            doc
              .rect(x, y, widths[i], rowHeight)
              .fillAndStroke(
                index % 2 === 0 ? "#f2f6f8" : "#ffffff",
                "#d8e1e7",
              );
            doc
              .fillColor(
                i === 5
                  ? c.remark === "PASS"
                    ? "#16743e"
                    : c.remark === "FAIL"
                      ? "#bf2638"
                      : "#455366"
                  : "#263b4b",
              )
              .fontSize(8)
              .text(values[i], x + 6, y + 7, {
                width: widths[i] - 12,
                height: rowHeight - 10,
              });
            x += widths[i];
          }
          y += rowHeight;
        }
      }
      const pages = doc.bufferedPageRange();
      for (let p = 0; p < pages.count; p++) {
        doc.switchToPage(p);
        doc
          .fillColor("#667484")
          .fontSize(6)
          .text(
            `Report ${reportId} | ${overview.generatedAt} | Page ${p + 1} of ${pages.count}`,
            left,
            557,
            { width, height: 12 },
          );
      }
      doc.end();
    } catch (error) {
      reject(error);
      (doc as PDFKit.PDFDocument & { destroy(): void }).destroy();
    }
  });
}
