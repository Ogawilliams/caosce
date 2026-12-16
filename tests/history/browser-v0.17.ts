// Historical variable-station/manual-finish workflow. Superseded by circuit.test.ts after the six-station correction.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { mkdir, readFile } from "node:fs/promises";
import { randomUUID, randomBytes } from "node:crypto";
import { Pool } from "pg";
import { migrate } from "../../scripts/migrate";
import { hashPassword } from "../../apps/api/src/security";
import { createApp } from "../../apps/api/src/bootstrap";
test(
  "Browser: registration, stations, marking controls, lost-response retry, draft recovery and submission",
  {
    skip:
      !process.env.TEST_DATABASE_URL || process.env.RUN_BROWSER_TESTS !== "1",
    timeout: 180000,
  },
  async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    process.env.APP_ORIGIN = "http://localhost:3100";
    process.env.COOKIE_SECURE = "false";
    process.env.NODE_ENV = "test";
    const suffix = randomBytes(4).toString("hex"),
      password = `Browser-${randomBytes(10).toString("hex")}`,
      username = `browser-admin-${suffix}`;
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await migrate(pool);
    await pool.query(
      "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,'Browser verification administrator',$3,'SUPER_ADMIN')",
      [randomUUID(), username, await hashPassword(password)],
    );
    const emptyResultsTitle = `Empty results ${suffix}`;
    await pool.query(
      "INSERT INTO examinations(id,title,programme_code,academic_session,marking_mode,candidate_capacity,device_policy,navigation_policy,created_by) SELECT $1,$2,'NURSING','2026/2027','SINGLE',100,'MANAGED_ONLY','SEQUENTIAL',id FROM users WHERE username=$3",
      [randomUUID(), emptyResultsTitle, username],
    );
    const app = await createApp();
    await app.listen(3101, "127.0.0.1");
    const web = spawn(
      process.execPath,
      [
        resolve("node_modules/next/dist/bin/next"),
        "dev",
        "apps/web",
        "--port",
        "3100",
        "--hostname",
        "127.0.0.1",
      ],
      {
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
        env: {
          ...process.env,
          NODE_ENV: "development",
          CAOSCE_API_ORIGIN: "http://127.0.0.1:3101",
          CAOSCE_BUILD_DIR: ".next-e2e",
          NEXT_TELEMETRY_DISABLED: "1",
        },
      },
    );
    let webLogs = "";
    web.stdout.on("data", (chunk) => {
      webLogs += chunk;
    });
    web.stderr.on("data", (chunk) => {
      webLogs += chunk;
    });
    let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
    try {
      let ready = false;
      for (let i = 0; i < 80; i++) {
        try {
          if ((await fetch("http://localhost:3100/api/health")).ok) {
            ready = true;
            break;
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 1000));
      }
      assert(ready, webLogs);
      if (process.platform === "win32") {
        const temp = resolve("work/browser-temp");
        await mkdir(temp, { recursive: true });
        process.env.TEMP = temp;
        process.env.TMP = temp;
      }
      browser = await chromium.launch({
        headless: true,
        ...(process.platform === "win32" ? { channel: "chrome" } : {}),
      });
      const browserContext = await browser.newContext({
        viewport: { width: 1440, height: 1000 },
      });
      const page = await browserContext.newPage();
      await page.goto("http://localhost:3100");
      await page.getByLabel("Username", { exact: true }).fill(username);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Sign in securely" }).click();
      await expect(
        page.getByRole("heading", { name: "Examinations", exact: true }),
      ).toBeVisible();
      const title = `Nursing browser check ${suffix}`,
        name = `Ada Browser ${suffix}`,
        matric = `NU/E2E/${suffix.toUpperCase()}`,
        examinerName = `Dr Examiner ${suffix}`,
        examinerUsername = `browser-examiner-${suffix}`;
      await page.getByLabel("Examination title").fill(title);
      await page
        .getByLabel("Academic session", { exact: true })
        .fill("2026/2027");
      await page
        .getByRole("button", { name: "Save examination draft" })
        .click();
      await expect(
        page.getByRole("heading", { name: title, exact: true }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Candidates", exact: true })
        .click();
      await page.getByLabel("Full name", { exact: true }).fill(name);
      await page.getByLabel("Matriculation number").fill(matric);
      await page.getByLabel("Class or level").fill("300");
      await page
        .getByLabel("Academic session", { exact: true })
        .fill("2026/2027");
      await page
        .getByRole("button", { name: "Register candidate", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name, exact: true }),
      ).toBeVisible();
      const bulkName = `Bulk Candidate ${suffix}`,
        bulkMatric = `NU/BULK/${suffix.toUpperCase()}`;
      const csvHeader =
        "fullName,matricNumber,programmeCode,level,academicSession\r\n";
      const upload = async (content: string) =>
        page.getByLabel("Candidate CSV file", { exact: true }).setInputFiles({
          name: "candidates.csv",
          mimeType: "text/csv",
          buffer: Buffer.from(content, "utf8"),
        });
      await upload(csvHeader + `${bulkName},${bulkMatric},OTHER,300,2026/2027`);
      await page
        .getByRole("button", { name: "Preview candidate import", exact: true })
        .click();
      await expect(
        page.getByText("0 of 1 rows valid.", { exact: false }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", {
          name: "Import validated candidates",
          exact: true,
        }),
      ).toBeDisabled();
      await upload(
        csvHeader + `${bulkName},${bulkMatric},NURSING,300,2026/2027`,
      );
      await page
        .getByRole("button", { name: "Preview candidate import", exact: true })
        .click();
      await expect(
        page.getByText("1 of 1 rows valid. Ready to import.", { exact: true }),
      ).toBeVisible();
      await page.screenshot({
        path: resolve("../caosce-candidate-import.png"),
        fullPage: true,
      });
      await page.route(
        "**/api/candidates/import/commit",
        async (route) => {
          await route.fetch();
          await route.abort("failed");
        },
        { times: 1 },
      );
      page.once("dialog", (dialog) => dialog.accept());
      await page
        .getByRole("button", {
          name: "Import validated candidates",
          exact: true,
        })
        .click();
      await expect(
        page.getByRole("button", {
          name: "Retry candidate import",
          exact: true,
        }),
      ).toBeEnabled();
      page.once("dialog", (dialog) => dialog.accept());
      await page
        .getByRole("button", { name: "Retry candidate import", exact: true })
        .click();
      await expect(
        page.getByText("Imported 1 candidate(s). Import reference:", {
          exact: false,
        }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: bulkName, exact: true }),
      ).toBeVisible();
      assert.equal(
        (
          await pool.query(
            "SELECT count(*) AS n FROM candidates WHERE matric_number=$1",
            [bulkMatric],
          )
        ).rows[0].n,
        "1",
      );
      await pool.query(
        "INSERT INTO candidates(id,full_name,matric_number,programme_code,level,academic_session) SELECT gen_random_uuid(),$1||lpad(n::text,3,'0'),$2||n,'NURSING','300','2026/2027' FROM generate_series(1,60) n",
        [`Paging ${suffix} `, `PAGE/${suffix.toUpperCase()}/`],
      );
      await page
        .getByLabel("Search candidates", { exact: true })
        .fill(`Paging ${suffix}`);
      await expect(
        page.getByText("60 matching candidate(s) · Showing 1-50", {
          exact: true,
        }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Next candidate page", exact: true })
        .click();
      await expect(
        page.getByText("60 matching candidate(s) · Showing 51-60", {
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", {
          name: `Paging ${suffix} 060`,
          exact: true,
        }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Previous candidate page", exact: true })
        .click();
      await expect(
        page.getByText("60 matching candidate(s) · Showing 1-50", {
          exact: true,
        }),
      ).toBeVisible();
      await page
        .getByLabel("Candidate status", { exact: true })
        .selectOption("INACTIVE");
      await expect(
        page.getByText("No matching candidates.", { exact: true }),
      ).toBeVisible();
      await page
        .getByLabel("Candidate status", { exact: true })
        .selectOption("ALL");
      await page
        .getByLabel("Filter academic session", { exact: true })
        .fill("2026/2027");
      await page.getByLabel("Search candidates").fill(matric);
      await expect(
        page.getByRole("button", { name: `Edit ${name}`, exact: true }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Examiners", exact: true })
        .click();
      await page.getByLabel("Full name", { exact: true }).fill(examinerName);
      await page.getByLabel("Username", { exact: true }).fill(examinerUsername);
      await page.getByLabel("Initial password").fill(password);
      await page
        .getByRole("button", { name: "Register examiner", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: examinerName, exact: true }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Assignments", exact: true })
        .click();
      await page
        .getByLabel("Choose an examination")
        .selectOption({ label: `${title} · 2026/2027 · DRAFT` });
      await page
        .getByLabel("Find candidate to assign", { exact: true })
        .fill(matric);
      await page
        .getByLabel("Candidate", { exact: true })
        .selectOption({ label: `${name} · ${matric}` });
      await page.getByLabel("Examination number").fill(`E2E-${suffix}`);
      await page
        .getByLabel("Assignment CSV file", { exact: true })
        .setInputFiles({
          name: "assignments.csv",
          mimeType: "text/csv",
          buffer: Buffer.from(
            `matricNumber,examinationNumber\r\n${matric},E2E-${suffix}`,
          ),
        });
      await page
        .getByRole("button", { name: "Preview assignment import", exact: true })
        .click();
      await expect(
        page.getByText("1 of 1 rows valid. Ready to assign.", { exact: true }),
      ).toBeVisible();
      await page.screenshot({
        path: resolve("../caosce-assignment-import.png"),
        fullPage: true,
      });
      await page.route(
        "**/candidate-import/commit",
        async (route) => {
          await route.fetch();
          await route.abort("failed");
        },
        { times: 1 },
      );
      page.once("dialog", (dialog) => dialog.accept());
      await page
        .getByRole("button", {
          name: "Import validated assignments",
          exact: true,
        })
        .click();
      await expect(
        page.getByRole("button", {
          name: "Retry assignment import",
          exact: true,
        }),
      ).toBeEnabled();
      page.once("dialog", (dialog) => dialog.accept());
      await page
        .getByRole("button", { name: "Retry assignment import", exact: true })
        .click();
      await expect(
        page.getByText(
          "Assigned 1 candidate(s), including 0 reactivated assignment(s). Import reference:",
          { exact: false },
        ),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name, exact: true }),
      ).toBeVisible();
      await page
        .getByLabel("Examiner", { exact: true })
        .selectOption({ label: examinerName });
      await page
        .getByRole("button", { name: "Assign examiner", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: examinerName, exact: true }),
      ).toBeVisible();
      await page.screenshot({
        path: resolve("../caosce-registration.png"),
        fullPage: true,
      });
      await page.getByRole("button", { name: "Stations", exact: true }).click();
      await page
        .getByLabel("Choose an examination for stations", { exact: true })
        .selectOption({ label: `${title} · Examiner pool · DRAFT` });
      await page.getByLabel("Station code", { exact: true }).fill("NUR-01");
      await page
        .getByLabel("Station name", { exact: true })
        .fill("Patient assessment");
      await page
        .getByLabel("Candidate instructions", { exact: true })
        .fill("Explain the assessment to the patient.");
      await page
        .getByLabel("Examiner instructions", { exact: true })
        .fill("Observe identity verification and hand hygiene.");
      await page
        .getByLabel("Competencies", { exact: true })
        .fill("Patient safety");
      await expect(
        page.getByLabel("Criterion 1 description", { exact: true }),
      ).toHaveCount(0);
      await expect(
        page.getByLabel("Examiner for NUR-01", { exact: true }),
      ).toHaveCount(0);
      await page
        .getByRole("button", { name: "Save station", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: "Patient assessment", exact: true }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Configure NUR-01", exact: true })
        .click();
      await page
        .getByLabel("Criterion 1 description", { exact: true })
        .fill("Perform hand hygiene");
      await page
        .getByLabel("Criterion 1 is a critical-fail criterion", { exact: true })
        .check();
      await page
        .getByRole("button", { name: "Add criterion", exact: true })
        .click();
      await page
        .getByLabel("Criterion 2 description", { exact: true })
        .fill("Explain procedure");
      await page
        .getByLabel("Criterion 2 scoring type", { exact: true })
        .selectOption("RATING");
      await page
        .getByLabel("Criterion 2 maximum score", { exact: true })
        .fill("4");
      await page.getByLabel("Criterion 2 weight", { exact: true }).fill("3");
      await page
        .getByRole("button", {
          name: "Save station changes",
          exact: true,
        })
        .click();
      await expect(
        page.getByRole("heading", { name: "Patient assessment", exact: true }),
      ).toBeVisible();
      await page
        .getByLabel("Examiner for NUR-01", { exact: true })
        .selectOption({ label: examinerName });
      await page
        .getByRole("button", {
          name: "Allocate examiner to NUR-01",
          exact: true,
        })
        .click();
      await expect(
        page.getByRole("heading", {
          name: "Examiner pool: 1 allocated (up to 25)",
          exact: true,
        }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Preview scoring NUR-01", exact: true })
        .click();
      await page
        .getByLabel("Preview score: Perform hand hygiene", { exact: true })
        .fill("0");
      await page
        .getByLabel("Preview score: Explain procedure", { exact: true })
        .fill("4");
      await page
        .getByRole("button", { name: "Calculate preview", exact: true })
        .click();
      await expect(
        page.getByText(
          "Preview: 75.00% · Critical fail triggered · Not an official result",
          { exact: true },
        ),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Close preview", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Configure NUR-01", exact: true })
        .click();
      await page
        .getByLabel("Station name", { exact: true })
        .fill("Patient safety assessment");
      await page
        .getByRole("button", { name: "Save station changes", exact: true })
        .click();
      await expect(
        page.getByRole("heading", {
          name: "Patient safety assessment",
          exact: true,
        }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "History NUR-01", exact: true })
        .click();
      await expect(
        page.getByText("Revision 3 · Patient safety assessment · Active", {
          exact: true,
        }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Question bank", exact: true })
        .click();
      const bankCode = `BANK-${suffix.toUpperCase()}`;
      await page
        .getByLabel("Bank question code", { exact: true })
        .fill(bankCode);
      await page
        .getByLabel("Bank question title", { exact: true })
        .fill("Question station");
      await page
        .getByLabel("Bank question prompt", { exact: true })
        .fill("Describe safe hand hygiene.");
      for (const [id, label] of [
        ["A", "Skip hand hygiene"],
        ["B", "Clean hands before patient contact"],
        ["C", "Reuse soiled gloves"],
        ["D", "Ignore patient identity"],
      ])
        await page.getByLabel(`Bank choice ${id}`, { exact: true }).fill(label);
      await page
        .getByLabel("Bank correct answer", { exact: true })
        .selectOption("B");
      await page.getByLabel("Bank marks available", { exact: true }).fill("5");
      await page
        .getByRole("button", { name: "Save bank question", exact: true })
        .click();
      await expect(
        page.getByRole("heading", {
          name: `${bankCode}: Question station`,
          exact: true,
        }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Stations", exact: true }).click();
      await page
        .getByLabel("Choose an examination for stations", { exact: true })
        .selectOption({ label: `${title} \u00b7 Examiner pool \u00b7 DRAFT` });
      await page
        .getByLabel("Choose bank question", { exact: true })
        .selectOption({ label: `${bankCode}: Question station (v1)` });
      await page
        .getByLabel("Copied station code", { exact: true })
        .fill("Q-01");
      await page
        .getByRole("button", { name: "Copy question to station", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: "Question station", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText(
          "Station, examiner and candidate configuration checks passed.",
          { exact: true },
        ),
      ).toBeVisible();
      await page.screenshot({
        path: resolve("../caosce-stations.png"),
        fullPage: true,
      });
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(
        page.getByRole("button", { name: "Candidates", exact: true }),
      ).toBeVisible();
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        "Mobile layout overflows",
      );
      await page.getByRole("button", { name: "Marking", exact: true }).click();
      await page
        .getByLabel("Examination for marking", { exact: true })
        .selectOption({ label: title });
      await page
        .getByLabel("Reason for marking action", { exact: true })
        .fill("Open controlled browser verification");
      page.once("dialog", (dialog) => dialog.accept());
      await page
        .getByRole("button", { name: "Open examiner marking", exact: true })
        .click();
      await expect(
        page.getByRole("heading", {
          name: "Marking status: ACTIVE",
          exact: true,
        }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
      await page.getByLabel("Username", { exact: true }).fill(examinerUsername);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Sign in securely" }).click();
      await expect(
        page.getByRole("heading", {
          name: "Assigned examinations",
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: title, exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Candidates", exact: true }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("heading", {
          name: "Your assigned stations",
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", {
          name: "Patient safety assessment",
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        page.getByText("Observe identity verification and hand hygiene.", {
          exact: true,
        }),
      ).toBeVisible();
      await page.setViewportSize({ width: 1440, height: 1100 });
      await page
        .getByLabel("Station to mark", { exact: true })
        .selectOption({ label: "NUR-01 · Patient safety assessment" });
      await page
        .getByLabel("Candidate to assess", { exact: true })
        .selectOption({ index: 1 });
      await page
        .getByLabel("Score: Perform hand hygiene", { exact: true })
        .selectOption("1");
      await page
        .getByLabel("Assessment comments", { exact: true })
        .fill("Observed independently in the browser test.");
      // Recovery download works without a connection and leaks no plaintext.
      await page.context().setOffline(true);
      await page
        .getByLabel("Recovery password", { exact: true })
        .fill("browser-recovery-password");
      const downloadEvent = page.waitForEvent("download");
      await page
        .getByRole("button", { name: "Download encrypted draft", exact: true })
        .click();
      const recoveryDownload = await downloadEvent;
      const recoveryFile = await recoveryDownload.path();
      assert(recoveryFile);
      const encryptedCopy = await readFile(recoveryFile, "utf8");
      assert(!encryptedCopy.includes("Observed independently"));
      await page.context().setOffline(false);
      // A reload loses unsent memory, but the encrypted copy restores it.
      page.once("dialog", (dialog) => dialog.accept());
      await page.reload();
      await page
        .getByLabel("Station to mark", { exact: true })
        .selectOption({ label: "NUR-01 \u00b7 Patient safety assessment" });
      await page
        .getByLabel("Candidate to assess", { exact: true })
        .selectOption({ index: 1 });
      await expect(
        page.getByLabel("Score: Perform hand hygiene", { exact: true }),
      ).toHaveValue("");
      await page
        .getByLabel("Encrypted recovery file", { exact: true })
        .setInputFiles(recoveryFile);
      await page
        .getByLabel("Recovery password", { exact: true })
        .fill("incorrect-recovery-password");
      await page
        .getByRole("button", { name: "Restore encrypted draft", exact: true })
        .click();
      await expect(
        page.getByText(
          "Cannot unlock this recovery file. Check the password and file.",
          { exact: true },
        ),
      ).toBeVisible();
      await page
        .getByLabel("Recovery password", { exact: true })
        .fill("browser-recovery-password");
      page.once("dialog", (dialog) => dialog.accept());
      await page
        .getByRole("button", { name: "Restore encrypted draft", exact: true })
        .click();
      await expect(
        page.getByLabel("Score: Perform hand hygiene", { exact: true }),
      ).toHaveValue("1");
      await expect(
        page.getByLabel("Assessment comments", { exact: true }),
      ).toHaveValue("Observed independently in the browser test.");
      await page.screenshot({
        path: resolve("../caosce-recovery.png"),
        fullPage: true,
      });
      // Commit the save, then deliberately lose its HTTP response to test recovery.
      await page.route(
        "**/api/examiner/stations/*/candidates/*/assessment",
        async (route) => {
          await route.fetch();
          await route.abort("failed");
        },
        { times: 1 },
      );
      await page
        .getByRole("button", { name: "Save assessment draft", exact: true })
        .click();
      await expect(
        page.getByRole("button", {
          name: "Retry last assessment request",
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        page.getByLabel("Score: Perform hand hygiene", { exact: true }),
      ).toBeDisabled();
      await page
        .getByLabel("Recovery password", { exact: true })
        .fill("pending-recovery-password");
      const pendingDownloadEvent = page.waitForEvent("download");
      await page
        .getByRole("button", { name: "Download encrypted draft", exact: true })
        .click();
      const pendingFile = await (await pendingDownloadEvent).path();
      assert(pendingFile);
      page.once("dialog", (dialog) => dialog.accept());
      await page.reload();
      await page
        .getByLabel("Station to mark", { exact: true })
        .selectOption({ label: "NUR-01 \u00b7 Patient safety assessment" });
      await page
        .getByLabel("Candidate to assess", { exact: true })
        .selectOption({ index: 1 });
      await page
        .getByLabel("Encrypted recovery file", { exact: true })
        .setInputFiles(pendingFile);
      await page
        .getByLabel("Recovery password", { exact: true })
        .fill("pending-recovery-password");
      page.once("dialog", (dialog) => dialog.accept());
      await page
        .getByRole("button", { name: "Restore encrypted draft", exact: true })
        .click();
      await expect(
        page.getByRole("button", {
          name: "Retry last assessment request",
          exact: true,
        }),
      ).toBeVisible();
      await page
        .getByRole("button", {
          name: "Retry last assessment request",
          exact: true,
        })
        .click();
      await expect(
        page.getByText("Draft saved to the server.", { exact: true }),
      ).toBeVisible();
      await expect(page.getByText(/^Saved revision 1 ·/)).toBeVisible();
      await page.reload();
      await page
        .getByLabel("Station to mark", { exact: true })
        .selectOption({ label: "NUR-01 · Patient safety assessment" });
      await page
        .getByLabel("Candidate to assess", { exact: true })
        .selectOption({ index: 1 });
      await expect(
        page.getByLabel("Score: Perform hand hygiene", { exact: true }),
      ).toHaveValue("1");
      await expect(
        page.getByLabel("Assessment comments", { exact: true }),
      ).toHaveValue("Observed independently in the browser test.");
      // Automatic encrypted storage survives a reload; no plaintext or keys are persisted.
      const devicePassword = "browser-device-draft-password";
      await page.context().setOffline(true);
      await page
        .getByLabel("Device draft password", { exact: true })
        .fill(devicePassword);
      await page
        .getByRole("button", {
          name: "Enable automatic draft saving",
          exact: true,
        })
        .click();
      await expect(
        page.getByText("Device saving is unlocked for this assessment.", {
          exact: true,
        }),
      ).toBeVisible();
      await page
        .getByLabel("Assessment comments", { exact: true })
        .fill("Automatically protected during outage.");
      await page
        .getByLabel("Score: Explain procedure", { exact: true })
        .fill("2");
      await expect(
        page.getByText(
          "Saved securely on this device. Server confirmation is still required.",
          { exact: true },
        ),
      ).toBeVisible();
      const storedCiphertext = await page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open("caosce-encrypted-drafts-v1", 1);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const records = await new Promise<unknown[]>((resolve, reject) => {
          const tx = db.transaction("drafts", "readonly");
          const request = tx.objectStore("drafts").getAll();
          tx.oncomplete = () => resolve(request.result);
          tx.onabort = () => reject(tx.error);
        });
        db.close();
        return JSON.stringify(records);
      });
      assert(!storedCiphertext.includes("Automatically protected"));
      assert(!storedCiphertext.includes(devicePassword));
      assert(!storedCiphertext.includes("scores"));
      await page
        .getByLabel("Sync drafts automatically when connected", { exact: true })
        .uncheck();
      await page.context().setOffline(false);
      page.once("dialog", (dialog) => dialog.accept());
      await page.reload();
      await page
        .getByLabel("Station to mark", { exact: true })
        .selectOption({ label: "NUR-01 \u00b7 Patient safety assessment" });
      await page
        .getByLabel("Candidate to assess", { exact: true })
        .selectOption({ index: 1 });
      await page
        .getByLabel("Device draft password", { exact: true })
        .fill("wrong-device-unlock-password");
      await page
        .getByRole("button", { name: "Unlock device draft", exact: true })
        .click();
      await expect(
        page.getByText(
          "Cannot unlock the device copy. Check its password; do not delete it if you still need the draft.",
          { exact: true },
        ),
      ).toBeVisible();
      await expect(
        page.getByLabel("Assessment comments", { exact: true }),
      ).toHaveValue("Observed independently in the browser test.");
      await page
        .getByLabel("Device draft password", { exact: true })
        .fill(devicePassword);
      await page
        .getByRole("button", { name: "Unlock device draft", exact: true })
        .click();
      await expect(
        page.getByRole("button", {
          name: "Restore device draft for review",
          exact: true,
        }),
      ).toBeVisible();
      page.once("dialog", (dialog) => dialog.accept());
      await page
        .getByRole("button", {
          name: "Restore device draft for review",
          exact: true,
        })
        .click();
      await expect(
        page.getByLabel("Assessment comments", { exact: true }),
      ).toHaveValue("Automatically protected during outage.");
      await expect(
        page.getByLabel("Score: Explain procedure", { exact: true }),
      ).toHaveValue("2");
      await expect(
        page.getByLabel("Sync drafts automatically when connected", {
          exact: true,
        }),
      ).not.toBeChecked();
      await page.context().setOffline(true);
      await page
        .getByLabel("Assessment comments", { exact: true })
        .fill("Reconnect draft synchronization verified.");
      await page
        .getByLabel("Sync drafts automatically when connected", { exact: true })
        .check();
      await expect(
        page.getByText(
          "Saved securely on this device. Server confirmation is still required.",
          { exact: true },
        ),
      ).toBeVisible();
      await page.context().setOffline(false);
      await expect(
        page.getByText("Draft saved to the server.", { exact: true }),
      ).toBeVisible();
      await expect(page.getByText(/^Saved revision 2 \u00b7/)).toBeVisible();
      await expect(
        page.getByText(
          "Server save confirmed. The device draft has been cleared.",
          { exact: true },
        ),
      ).toBeVisible();
      // Persist the exact pending request before a committed save loses its response.
      await page.route(
        "**/api/examiner/stations/*/candidates/*/assessment",
        async (route) => {
          if (route.request().method() === "PUT") {
            await route.fetch();
            await route.abort("failed");
          } else await route.continue();
        },
        { times: 1 },
      );
      await page
        .getByLabel("Assessment comments", { exact: true })
        .fill("Automatic receipt recovery verified.");
      await expect(
        page.getByRole("button", {
          name: "Retry last assessment request",
          exact: true,
        }),
      ).toBeVisible();
      page.once("dialog", (dialog) => dialog.accept());
      await page.reload();
      await page
        .getByLabel("Station to mark", { exact: true })
        .selectOption({ label: "NUR-01 \u00b7 Patient safety assessment" });
      await page
        .getByLabel("Candidate to assess", { exact: true })
        .selectOption({ index: 1 });
      await page
        .getByLabel("Device draft password", { exact: true })
        .fill(devicePassword);
      await page
        .getByRole("button", { name: "Unlock device draft", exact: true })
        .click();
      page.once("dialog", (dialog) => dialog.accept());
      await page
        .getByRole("button", {
          name: "Restore device draft for review",
          exact: true,
        })
        .click();
      await page
        .getByRole("button", {
          name: "Retry last assessment request",
          exact: true,
        })
        .click();
      await expect(page.getByText(/^Saved revision 3 \u00b7/)).toBeVisible();
      await expect(
        page.getByText(
          "Server save confirmed. The device draft has been cleared.",
          { exact: true },
        ),
      ).toBeVisible();
      // Real IndexedDB compare-and-swap protects a device copy across two open tabs.
      const secondTab = await page.context().newPage();
      await secondTab.goto("http://localhost:3100");
      await secondTab
        .getByLabel("Station to mark", { exact: true })
        .selectOption({ label: "NUR-01 \u00b7 Patient safety assessment" });
      await secondTab
        .getByLabel("Candidate to assess", { exact: true })
        .selectOption({ index: 1 });
      await secondTab
        .getByLabel("Device draft password", { exact: true })
        .fill(devicePassword);
      await secondTab
        .getByRole("button", { name: "Unlock device draft", exact: true })
        .click();
      await secondTab
        .getByLabel("Sync drafts automatically when connected", { exact: true })
        .uncheck();
      await page.context().setOffline(true);
      await page
        .getByLabel("Assessment comments", { exact: true })
        .fill("First tab retains the device copy.");
      await expect(
        page.getByText(
          "Saved securely on this device. Server confirmation is still required.",
          { exact: true },
        ),
      ).toBeVisible();
      await secondTab
        .getByLabel("Assessment comments", { exact: true })
        .fill("Second tab must not overwrite it.");
      await expect(
        secondTab.getByText(
          "Another tab changed this device copy. Lock and unlock it again to review the latest copy.",
          { exact: true },
        ),
      ).toBeVisible();
      await secondTab
        .getByRole("button", { name: "Lock device drafts", exact: true })
        .click();
      await secondTab
        .getByLabel("Device draft password", { exact: true })
        .fill(devicePassword);
      await secondTab
        .getByRole("button", { name: "Unlock device draft", exact: true })
        .click();
      await secondTab
        .getByText("Review entries saved on this device", { exact: true })
        .click();
      await expect(
        secondTab.getByText("First tab retains the device copy.", {
          exact: true,
        }),
      ).toBeVisible();
      await secondTab.close();
      await page.context().setOffline(false);
      await page
        .getByRole("button", { name: "Save assessment draft", exact: true })
        .click();
      await expect(page.getByText(/^Saved revision 4 \u00b7/)).toBeVisible();
      // A newer server draft wins; the offline copy remains available for review.
      await page.context().setOffline(true);
      await page
        .getByLabel("Assessment comments", { exact: true })
        .fill("Keep this stale device copy for review.");
      await expect(
        page.getByText(
          "Saved securely on this device. Server confirmation is still required.",
          { exact: true },
        ),
      ).toBeVisible();
      const currentAssessment = (
        await pool.query(
          "SELECT station_id,candidate_id,station_version,scores,version FROM assessments WHERE comment=$1",
          ["First tab retains the device copy."],
        )
      ).rows[0];
      const updated = await page.request.put(
        `http://localhost:3100/api/examiner/stations/${currentAssessment.station_id}/candidates/${currentAssessment.candidate_id}/assessment`,
        {
          headers: { Origin: "http://localhost:3100" },
          data: {
            version: currentAssessment.version,
            stationVersion: currentAssessment.station_version,
            operationId: randomUUID(),
            scores: currentAssessment.scores,
            comment: "Newer server draft is protected.",
          },
        },
      );
      assert.equal(updated.status(), 200);
      await page
        .getByLabel("Sync drafts automatically when connected", { exact: true })
        .check();
      await page.context().setOffline(false);
      await expect(
        page.getByText(
          "Automatic syncing is paused because the server rejected a save. Keep the device copy and review the server message before reloading or retrying.",
          { exact: true },
        ),
      ).toBeVisible();
      await expect(
        page.getByRole("button", {
          name: "Save assessment draft",
          exact: true,
        }),
      ).toBeEnabled();
      assert.equal(
        (
          await pool.query("SELECT version FROM assessments WHERE comment=$1", [
            "Newer server draft is protected.",
          ])
        ).rows[0].version,
        5,
      );
      page.once("dialog", (dialog) => dialog.accept());
      await page.reload();
      await page
        .getByLabel("Station to mark", { exact: true })
        .selectOption({ label: "NUR-01 \u00b7 Patient safety assessment" });
      await page
        .getByLabel("Candidate to assess", { exact: true })
        .selectOption({ index: 1 });
      await page
        .getByLabel("Device draft password", { exact: true })
        .fill(devicePassword);
      await page
        .getByRole("button", { name: "Unlock device draft", exact: true })
        .click();
      page.once("dialog", (dialog) => dialog.accept());
      await page
        .getByRole("button", {
          name: "Restore device draft for review",
          exact: true,
        })
        .click();
      await expect(
        page.getByText(
          "The server assessment has changed or is locked. Recovery cannot replace it.",
          { exact: true },
        ),
      ).toBeVisible();
      await page
        .getByText("Review entries saved on this device", { exact: true })
        .click();
      await expect(
        page.getByText("Keep this stale device copy for review.", {
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        page.getByLabel("Assessment comments", { exact: true }),
      ).toHaveValue("Newer server draft is protected.");
      page.once("dialog", (dialog) => dialog.accept());
      await page
        .getByRole("button", { name: "Delete device copy", exact: true })
        .click();
      await page
        .getByLabel("Device draft password", { exact: true })
        .fill(devicePassword);
      await page
        .getByRole("button", {
          name: "Enable automatic draft saving",
          exact: true,
        })
        .click();
      await expect(
        page.getByText("Device saving is unlocked for this assessment.", {
          exact: true,
        }),
      ).toBeVisible();
      await page.screenshot({
        path: resolve("../caosce-automatic-drafts.png"),
        fullPage: true,
      });
      await page.setViewportSize({ width: 390, height: 844 });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        "Automatic draft layout overflows on mobile",
      );
      await page.setViewportSize({ width: 1440, height: 1100 });
      // A submission with a lost response stays an explicit retry after device recovery.
      await page.route(
        "**/api/examiner/stations/*/candidates/*/assessment/submit",
        async (route) => {
          await route.fetch();
          await route.abort("failed");
        },
        { times: 1 },
      );
      page.once("dialog", (dialog) => dialog.accept());
      await page
        .getByRole("button", { name: "Submit assessment", exact: true })
        .click();
      await expect(
        page.getByRole("button", {
          name: "Retry last assessment request",
          exact: true,
        }),
      ).toBeVisible();
      page.once("dialog", (dialog) => dialog.accept());
      await page.reload();
      await page
        .getByLabel("Station to mark", { exact: true })
        .selectOption({ label: "NUR-01 \u00b7 Patient safety assessment" });
      await page
        .getByLabel("Candidate to assess", { exact: true })
        .selectOption({ index: 1 });
      await page
        .getByLabel("Device draft password", { exact: true })
        .fill(devicePassword);
      await page
        .getByRole("button", { name: "Unlock device draft", exact: true })
        .click();
      page.once("dialog", (dialog) => dialog.accept());
      await page
        .getByRole("button", {
          name: "Restore device draft for review",
          exact: true,
        })
        .click();
      await page
        .getByLabel("Sync drafts automatically when connected", { exact: true })
        .check();
      let automaticSubmissions = 0;
      const countSubmission = (request: import("@playwright/test").Request) => {
        if (
          request.method() === "POST" &&
          request.url().endsWith("/assessment/submit")
        )
          automaticSubmissions++;
      };
      page.on("request", countSubmission);
      await expect(
        page.getByText(
          "Saved securely on this device. Server confirmation is still required.",
          { exact: true },
        ),
      ).toBeVisible();
      assert.equal(
        automaticSubmissions,
        0,
        "An uncertain submission was retried without an explicit action",
      );
      page.off("request", countSubmission);
      const localSubmission = await pool.query(
        "SELECT version,status FROM assessments WHERE comment=$1",
        ["Newer server draft is protected."],
      );
      assert.equal(localSubmission.rows[0].status, "SUBMITTED");
      assert.equal(localSubmission.rows[0].version, 6);
      await page
        .getByRole("button", {
          name: "Retry last assessment request",
          exact: true,
        })
        .click();
      await expect(
        page.getByText("Assessment submitted. It is now read-only.", {
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        page.getByText(
          "Submitted station calculation: 62.50% · No critical fail triggered · Unpublished assessment",
          { exact: true },
        ),
      ).toBeVisible();
      await expect(
        page.getByLabel("Score: Explain procedure", { exact: true }),
      ).toBeDisabled();
      await page.screenshot({
        path: resolve("../caosce-marking.png"),
        fullPage: true,
      });
      await page.setViewportSize({ width: 390, height: 844 });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        "Assessment layout overflows on mobile",
      );
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
      await page.getByLabel("Username", { exact: true }).fill(username);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page
        .getByRole("button", { name: "Sign in securely", exact: true })
        .click();
      await page.getByRole("button", { name: "Marking", exact: true }).click();
      await page
        .getByLabel("Examination for marking", { exact: true })
        .selectOption({ label: title });
      await expect(
        page.getByText("1 of 1 expected assessments submitted · 0 draft(s)", {
          exact: true,
        }),
      ).toBeVisible();
      // Candidate admission, separate candidate cookie, persistent responses and server timing.
      await page.setViewportSize({ width: 1440, height: 1100 });
      await page.getByRole("button", { name: "Delivery", exact: true }).click();
      await page
        .getByLabel("Examination for delivery", { exact: true })
        .selectOption({ label: title });
      await page
        .getByLabel("Candidate for delivery", { exact: true })
        .selectOption({ index: 1 });
      await page
        .getByLabel("I verified this candidate's identity", { exact: true })
        .check();
      await page
        .getByLabel("I approved this device under the recorded policy", {
          exact: true,
        })
        .check();
      await page
        .getByLabel("Approved device reference", { exact: true })
        .fill("Browser lab PC-01");
      await page
        .getByLabel("Reason for candidate action", { exact: true })
        .fill("Identity and approved device verified");
      page.once("dialog", (dialog) => dialog.accept());
      await page
        .getByRole("button", {
          name: "Issue private candidate code",
          exact: true,
        })
        .click();
      const privateCode = await page
        .getByLabel("Issued private candidate code", { exact: true })
        .inputValue();
      const candidateUrl = await page
        .getByRole("link", { name: "Open candidate sign-in", exact: true })
        .getAttribute("href");
      assert(candidateUrl);
      await page
        .getByRole("button", { name: "Hide private code", exact: true })
        .click();
      const candidateTab = await browserContext.newPage();
      await candidateTab.goto(`http://localhost:3100${candidateUrl}`);
      await candidateTab
        .getByLabel("Examination number", { exact: true })
        .fill(`E2E-${suffix}`);
      await candidateTab
        .getByLabel("Private access code", { exact: true })
        .fill(privateCode);
      await candidateTab
        .getByRole("button", { name: "Enter examination", exact: true })
        .click();
      await expect(
        candidateTab.getByRole("button", {
          name: "Start station",
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        candidateTab.getByText(
          "Observe identity verification and hand hygiene.",
          { exact: true },
        ),
      ).toHaveCount(0);
      await candidateTab
        .getByRole("button", { name: "Start station", exact: true })
        .click();
      await expect(
        candidateTab.getByLabel("Station response", { exact: true }),
      ).toHaveCount(0);
      await expect(
        candidateTab.getByText(/Your examiner grades it using a checklist/),
      ).toBeVisible();
      candidateTab.once("dialog", (dialog) => dialog.accept());
      await candidateTab
        .getByRole("button", { name: "Finish procedure station", exact: true })
        .click();
      await candidateTab
        .getByRole("button", { name: "Start station", exact: true })
        .click();
      await candidateTab
        .getByLabel("Choice B: Clean hands before patient contact", {
          exact: true,
        })
        .check();
      await candidateTab.route(
        "**/api/candidate/attempt/action",
        async (route) => {
          await route.fetch();
          await route.abort("failed");
        },
        { times: 1 },
      );
      await candidateTab
        .getByRole("button", { name: "Save selected answer", exact: true })
        .click();
      await expect(
        candidateTab.getByRole("button", {
          name: "Retry candidate action",
          exact: true,
        }),
      ).toBeVisible();
      await candidateTab
        .getByRole("button", { name: "Retry candidate action", exact: true })
        .click();
      await expect(
        candidateTab.getByText("Response saved to the server.", {
          exact: true,
        }),
      ).toBeVisible();
      await candidateTab.reload();
      await expect(
        candidateTab.getByLabel(
          "Choice B: Clean hands before patient contact",
          { exact: true },
        ),
      ).toBeChecked();
      await page
        .getByRole("button", { name: "Refresh delivery status", exact: true })
        .click();
      page.once("dialog", (dialog) => dialog.accept());
      await page
        .getByRole("button", { name: "Pause candidate timer", exact: true })
        .click();
      await expect(
        page.getByText("Candidate timer action pause confirmed.", {
          exact: true,
        }),
      ).toBeVisible();
      await candidateTab
        .getByRole("button", { name: "Refresh candidate status", exact: true })
        .click();
      await expect(
        candidateTab.getByLabel(
          "Choice B: Clean hands before patient contact",
          { exact: true },
        ),
      ).toBeDisabled();
      await expect(
        candidateTab.getByRole("timer", {
          name: "Station time remaining",
          exact: true,
        }),
      ).toContainText("Paused");
      await page.getByLabel("Additional seconds", { exact: true }).fill("30");
      page.once("dialog", (dialog) => dialog.accept());
      await page
        .getByRole("button", { name: "Extend candidate time", exact: true })
        .click();
      await expect(
        page.getByText("Candidate timer action extend confirmed.", {
          exact: true,
        }),
      ).toBeVisible();
      page.once("dialog", (dialog) => dialog.accept());
      await page
        .getByRole("button", { name: "Resume candidate timer", exact: true })
        .click();
      await expect(
        page.getByText("Candidate timer action resume confirmed.", {
          exact: true,
        }),
      ).toBeVisible();
      await candidateTab
        .getByRole("button", { name: "Refresh candidate status", exact: true })
        .click();
      await expect(
        candidateTab.getByLabel(
          "Choice B: Clean hands before patient contact",
          { exact: true },
        ),
      ).toBeEnabled();
      await candidateTab.screenshot({
        path: resolve("../caosce-candidate.png"),
        fullPage: true,
      });
      await candidateTab.setViewportSize({ width: 390, height: 844 });
      assert(
        await candidateTab.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        "Candidate layout overflows on mobile",
      );
      await candidateTab.setViewportSize({ width: 1440, height: 1100 });
      candidateTab.once("dialog", (dialog) => dialog.accept());
      await candidateTab
        .getByRole("button", { name: "Finish station", exact: true })
        .click();
      await expect(
        candidateTab.getByRole("heading", {
          name: "Stations complete",
          exact: true,
        }),
      ).toBeVisible();
      await candidateTab
        .getByRole("button", { name: "Candidate sign out", exact: true })
        .click();
      await expect(
        candidateTab.getByRole("heading", {
          name: "Candidate access",
          exact: true,
        }),
      ).toBeVisible();
      await candidateTab.close();
      await page
        .getByRole("button", { name: "Question review", exact: true })
        .click();
      await page
        .getByLabel("Examination for question review", { exact: true })
        .selectOption({ label: title });
      await page
        .getByLabel("Question answer", { exact: true })
        .selectOption({ index: 1 });
      await expect(
        page.getByRole("heading", {
          name: "Automatic score: 5 / 5",
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", {
          name: "Save provisional review",
          exact: true,
        }),
      ).toHaveCount(0);
      await page.screenshot({
        path: resolve("../caosce-automatic-question-score.png"),
        fullPage: true,
      });
      await page.getByRole("button", { name: "Delivery", exact: true }).click();
      await page
        .getByLabel("Examination for delivery", { exact: true })
        .selectOption({ label: title });

      await page
        .getByRole("button", { name: "Refresh delivery status", exact: true })
        .click();
      await expect(page.getByText(/FINISHED/).first()).toBeVisible();
      await page.screenshot({
        path: resolve("../caosce-delivery.png"),
        fullPage: true,
      });
      await page.getByRole("button", { name: "Marking", exact: true }).click();
      await page
        .getByLabel("Examination for marking", { exact: true })
        .selectOption({ label: title });
      await page
        .getByLabel("Reason for marking action", { exact: true })
        .fill("All expected assessments verified");
      page.once("dialog", (dialog) => dialog.accept());
      await page
        .getByRole("button", { name: "Close marking", exact: true })
        .click();
      await expect(
        page.getByRole("heading", {
          name: "Marking status: COMPLETED",
          exact: true,
        }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Results", exact: true }).click();
      await page
        .getByLabel("Examination for results", { exact: true })
        .selectOption({ label: title });
      await expect(
        page.getByText(
          "1 of 1 candidate(s) have all required marks and completed station delivery.",
          { exact: true },
        ),
      ).toBeVisible();
      await expect(
        page.getByText("5 marks earned from 5 scored marks available", {
          exact: true,
        }),
      ).toBeVisible();
      await page
        .getByText(`View station marks for E2E-${suffix.toUpperCase()}`, {
          exact: true,
        })
        .click();
      await expect(page.getByText(/Checklist revision/)).toBeVisible();
      await expect(
        page.getByText(/Q-01 - Question station: 5 \/ 5/),
      ).toBeVisible();
      await page
        .getByLabel("Find candidate in results", { exact: true })
        .fill("unknown-candidate");
      await expect(
        page.getByText("No matching candidates.", { exact: true }),
      ).toBeVisible();
      await page
        .getByLabel("Find candidate in results", { exact: true })
        .fill("");
      await page
        .getByText("Institution branding and result sheet settings", {
          exact: true,
        })
        .click();
      await page
        .getByLabel("Institution name", { exact: true })
        .fill("Demonstration College of Nursing and Midwifery");
      await page
        .getByRole("button", {
          name: "Save result sheet settings",
          exact: true,
        })
        .click();
      await expect(
        page.getByRole("button", {
          name: "Download result sheet (PDF)",
          exact: true,
        }),
      ).toBeEnabled();
      await expect(page.locator(".result-stat-green strong")).toHaveText("1");
      await expect(page.locator(".result-stat-red strong")).toHaveText("0");
      await expect(page.locator(".result-stat-blue strong")).toHaveText("1");
      await expect(
        page.getByRole("heading", {
          name: "No Results Submitted Yet",
          exact: true,
        }),
      ).toHaveCount(0);
      for (const card of ["blue", "green", "red"]) {
        const white = await page
          .locator(`.result-stat-${card}`)
          .evaluate((el) =>
            Array.from(el.querySelectorAll("h3,strong,p")).every(
              (n) => getComputedStyle(n).color === "rgb(255, 255, 255)",
            ),
          );
        assert(white, "All result statistic text must be white");
      }
      await page.evaluate(() => document.fonts.ready);
      assert(
        await page.evaluate(() => document.fonts.check("14px Inter")),
        "Local Inter font loads",
      );
      const pdfDownload = page.waitForEvent("download");
      await page
        .getByRole("button", {
          name: "Download result sheet (PDF)",
          exact: true,
        })
        .click();
      const pdf = await pdfDownload;
      const pdfPath = resolve("work/browser-result-sheet.pdf");
      await pdf.saveAs(pdfPath);
      assert((await readFile(pdfPath)).subarray(0, 5).toString() === "%PDF-");
      const summaryDownload = page.waitForEvent("download");
      await page
        .getByRole("button", {
          name: "Download full summary (CSV)",
          exact: true,
        })
        .click();
      const downloaded = await summaryDownload;
      assert(
        downloaded.suggestedFilename().startsWith("caosce-working-summary-"),
      );
      const summaryPath = resolve("work/browser-working-summary.csv");
      await downloaded.saveAs(summaryPath);
      const summaryCsv = await readFile(summaryPath, "utf8");
      assert(summaryCsv.includes("WORKING - NOT APPROVED"));
      assert(summaryCsv.includes(`E2E-${suffix.toUpperCase()}`));
      const stationDownload = page.waitForEvent("download");
      await page
        .getByRole("button", {
          name: "Download station marks (CSV)",
          exact: true,
        })
        .click();
      const stationFile = await stationDownload;
      const stationPath = resolve("work/browser-working-stations.csv");
      await stationFile.saveAs(stationPath);
      const stationCsv = await readFile(stationPath, "utf8");
      assert(stationCsv.includes("PROCEDURE_SUBMITTED"));
      assert(stationCsv.includes('"QUESTION"'));
      assert(!stationCsv.includes("correctOptionId"));
      await page.screenshot({
        path: resolve("../caosce-results.png"),
        fullPage: true,
      });
      await page.setViewportSize({ width: 390, height: 844 });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        "Results overflow on mobile",
      );
      const statBoxes = await page
        .locator(".result-stat")
        .evaluateAll((els) =>
          els.map((el) => ({
            x: el.getBoundingClientRect().x,
            y: el.getBoundingClientRect().y,
          })),
        );
      assert.equal(statBoxes.length, 3);
      assert.equal(statBoxes[0].x, statBoxes[1].x);
      assert(
        statBoxes[1].y > statBoxes[0].y,
        "Statistic cards stack on mobile",
      );
      await page
        .getByLabel("Examination for results", { exact: true })
        .selectOption({ label: emptyResultsTitle });
      await expect(
        page.getByRole("heading", {
          name: "No Results Submitted Yet",
          exact: true,
        }),
      ).toBeVisible();
      await expect(page.locator(".result-stat")).toHaveCount(0);
      await expect(page.locator(".results-status")).toHaveText("DRAFT status");
      await page
        .getByRole("button", { name: "Refresh results", exact: true })
        .click();
      await expect(
        page.getByRole("heading", {
          name: "No Results Submitted Yet",
          exact: true,
        }),
      ).toBeVisible();
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        "Empty Results layout fits mobile",
      );
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.screenshot({
        path: resolve("../caosce-results-empty.png"),
        fullPage: true,
      });
    } catch (error) {
      const failurePage = browser?.contexts()[0]?.pages()[0];
      if (failurePage) {
        console.log(
          "Browser page at failure:",
          await failurePage.locator("body").innerText(),
        );
        await failurePage
          .screenshot({
            path: resolve("work/browser-failure.png"),
            fullPage: true,
          })
          .catch(() => {});
      }
      throw error;
    } finally {
      await browser?.close();
      web.kill();
      await app.close();
      await pool.end();
    }
  },
);
