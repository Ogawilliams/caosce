import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import request from "supertest";
import { migrate } from "../scripts/migrate";
import { createApp } from "../apps/api/src/bootstrap";
import { hashPassword } from "../apps/api/src/security";

test(
  "Browser/PostgreSQL: candidate selection, atomic retry and Procedure examiner assignment persist",
  {
    skip:
      !process.env.TEST_DATABASE_URL || process.env.RUN_BROWSER_TESTS !== "1",
  },
  async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    process.env.APP_ORIGIN = "http://localhost:3100";
    process.env.COOKIE_SECURE = "false";
    process.env.NODE_ENV = "test";
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await migrate(pool);
    const suffix = randomBytes(5).toString("hex"),
      admin = randomUUID(),
      password = `Assignment-${randomBytes(12).toString("hex")}`,
      username = `assignment-${suffix}`;
    await pool.query(
      "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,'Assignment administrator',$3,'EXAM_ADMIN')",
      [admin, username, await hashPassword(password)],
    );
    const app = await createApp();
    let web: ReturnType<typeof spawn> | undefined,
      browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
    try {
      const server = app.getHttpServer();
      const auth = await request(server)
        .post("/api/auth/login")
        .set("Origin", process.env.APP_ORIGIN)
        .send({ username, password })
        .expect(200);
      const staff = auth.headers["set-cookie"][0].split(";")[0];
      const post = (p: string, b: unknown) =>
        request(server)
          .post(`/api/${p}`)
          .set("Origin", process.env.APP_ORIGIN!)
          .set("Cookie", staff)
          .send(b);
      const exam = (
        await post("examinations", {
          title: `Assignment workflow ${suffix}`,
          programmeCode: "NURSING",
          academicSession: "2026/2027",
          markingMode: "SINGLE",
          candidateCapacity: 3,
        }).expect(201)
      ).body;
      const candidates = [];
      for (let i = 0; i < 4; i++)
        candidates.push(
          (
            await post("candidates", {
              fullName: `Selection ${suffix} candidate ${i}`,
              matricNumber: `SEL/${suffix}/${i}`,
              programmeCode: "NURSING",
              academicSession: i === 2 ? "2025/2026" : "2026/2027",
              level: "300",
            }).expect(201)
          ).body,
        );
      const examiners = [];
      for (let i = 0; i < 2; i++)
        examiners.push(
          (
            await post("examiners", {
              displayName: `Selection examiner ${i} ${suffix}`,
              username: `sel-examiner-${suffix}-${i}`,
              password,
            }).expect(201)
          ).body,
        );
      const base = {
        code: "P1",
        name: "Hand hygiene procedure",
        position: 1,
        durationSeconds: 600,
        stationType: "ASSESSED",
        candidateInstructions: "Perform hand hygiene",
        examinerInstructions: "Observe steps",
        competencies: "Safe care",
        weight: 1,
        criteria: [],
        mcq: null,
      };
      const procedure = (
        await post(`examinations/${exam.id}/stations`, base).expect(201)
      ).body;
      await post(`examinations/${exam.id}/stations`, {
        ...base,
        code: "Q2",
        name: "Related question",
        position: 2,
        stationType: "QUESTION",
        weight: 0,
        mcq: {
          options: ["A", "B", "C", "D"].map((id) => ({
            id,
            label: `Choice ${id}`,
          })),
          correctOptionId: "A",
          maximumScore: 1,
        },
      }).expect(201);
      await app.listen(3101, "127.0.0.1");
      web = spawn(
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
          windowsHide: true,
          stdio: "ignore",
          env: {
            ...process.env,
            NODE_ENV: "development",
            CAOSCE_API_ORIGIN: "http://127.0.0.1:3101",
            CAOSCE_BUILD_DIR: ".next-assignment-e2e",
            NEXT_TELEMETRY_DISABLED: "1",
          },
        },
      );
      let ready = false;
      for (let n = 0; n < 60; n++) {
        try {
          if ((await fetch("http://localhost:3100/api/health")).ok) {
            ready = true;
            break;
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 1000));
      }
      assert(ready);
      const temp = resolve("work/browser-temp");
      await mkdir(temp, { recursive: true });
      process.env.TEMP = temp;
      process.env.TMP = temp;
      browser = await chromium.launch({
        headless: true,
        ...(process.platform === "win32" ? { channel: "chrome" } : {}),
      });
      const page = await browser.newPage();
      await page.goto("http://localhost:3100/login");
      await page.keyboard.press("Tab");
      await expect(
        page.getByRole("link", { name: "Skip to content", exact: true }),
      ).toBeFocused();
      await page.keyboard.press("Enter");
      await page.screenshot({
        path: resolve("work/uniform-ui-login.png"),
        fullPage: true,
      });
      await page.getByLabel("Username", { exact: true }).fill(username);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page
        .getByRole("button", { name: "Show password", exact: true })
        .click();
      await expect(
        page.getByLabel("Password", { exact: true }),
      ).toHaveAttribute("type", "text");
      await page
        .getByRole("button", { name: "Hide password", exact: true })
        .click();
      await expect(
        page.getByLabel("Password", { exact: true }),
      ).toHaveAttribute("type", "password");
      await page
        .getByRole("button", { name: "Sign in securely", exact: true })
        .click();
      const screens: [string, string?][] = [
        ["Examinations"],
        ["Candidates"],
        ["Examiners"],
        ["Assignments", "Choose an examination"],
        ["Stations", "Choose an examination for stations"],
        ["Marking", "Examination for marking"],
        ["Delivery", "Examination for delivery"],
        ["Question bank"],
        ["Question review", "Examination for question review"],
        ["Results", "Examination for results"],
      ];
      for (const [name, selector] of screens) {
        await page.setViewportSize({ width: 1440, height: 1000 });
        await page
          .getByRole("navigation", { name: "Main", exact: true })
          .getByRole("button", { name, exact: true })
          .click();
        await expect(
          page.getByRole("heading", { name, level: 1, exact: true }),
        ).toBeVisible();
        if (selector)
          await page
            .getByLabel(selector, { exact: true })
            .selectOption(exam.id);
        if (name === "Stations")
          await expect(
            page.getByRole("region", {
              name: "Create station basics",
              exact: true,
            }),
          ).toBeVisible();
        if (name === "Assignments")
          await expect(
            page
              .getByRole("region", {
                name: "Select candidates for examination",
                exact: true,
              })
              .getByRole("checkbox")
              .first(),
          ).toBeVisible();
        if (name === "Marking")
          await expect(
            page.getByRole("heading", {
              name: "Marking status: DRAFT",
              exact: true,
            }),
          ).toBeVisible();
        if (name === "Delivery")
          await expect(
            page
              .getByRole("region", {
                name: "Live examination monitor",
                exact: true,
              })
              .getByText("Last successful refresh:", { exact: false }),
          ).toBeVisible();
        if (name === "Results")
          await expect(
            page.getByRole("heading", {
              name: "No Results Submitted Yet",
              exact: true,
            }),
          ).toBeVisible();
        await page.waitForLoadState("networkidle");
        await page.mouse.move(1400, 980);
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        await page.screenshot({
          path: resolve(
            `work/uniform-ui-${name.toLowerCase().replaceAll(" ", "-")}.png`,
          ),
        });
        await page.setViewportSize({ width: 390, height: 844 });
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          `${name} fits a mobile viewport`,
        );
        await page.screenshot({
          path: resolve(
            `work/uniform-ui-${name.toLowerCase().replaceAll(" ", "-")}-mobile.png`,
          ),
        });
      }
      await page.setViewportSize({ width: 1280, height: 720 });
      await page
        .getByRole("button", { name: "Assignments", exact: true })
        .click();
      await page
        .getByLabel("Choose an examination", { exact: true })
        .selectOption(exam.id);
      const picker = page.getByRole("region", {
        name: "Select candidates for examination",
        exact: true,
      });
      for (let i = 0; i < 2; i++) {
        await page
          .getByLabel("Find candidate to assign", { exact: true })
          .fill(candidates[i].matric_number);
        await picker
          .getByRole("checkbox", {
            name: `Select ${candidates[i].full_name} (${candidates[i].matric_number})`,
            exact: true,
          })
          .check();
      }
      await expect(
        picker.getByText("2 selected", { exact: false }),
      ).toBeVisible();
      for (const c of candidates.slice(0, 2))
        await picker
          .getByLabel(`Examination number for ${c.matric_number}`, {
            exact: true,
          })
          .fill("DUPLICATE");
      await picker
        .getByRole("button", { name: "Add selected candidates", exact: true })
        .click();
      await expect(picker.getByRole("alert")).toContainText("duplicated");
      assert.equal(
        (
          await pool.query(
            "SELECT count(*)::int AS n FROM candidate_enrolments WHERE examination_id=$1",
            [exam.id],
          )
        ).rows[0].n,
        0,
      );
      for (let i = 0; i < 2; i++)
        await picker
          .getByLabel(`Examination number for ${candidates[i].matric_number}`, {
            exact: true,
          })
          .fill(`SEL-${suffix}-${i}`);
      let lost = false;
      await page.route("**/candidate-import/commit", async (route) => {
        if (!lost) {
          lost = true;
          const response = await route.fetch();
          assert.equal(response.status(), 200);
          await route.abort("failed");
        } else await route.continue();
      });
      await picker
        .getByRole("button", { name: "Add selected candidates", exact: true })
        .click();
      await expect(
        picker.getByRole("button", {
          name: "Retry adding selected candidates",
          exact: true,
        }),
      ).toBeEnabled();
      await picker
        .getByRole("button", {
          name: "Retry adding selected candidates",
          exact: true,
        })
        .click();
      await expect(
        page.getByRole("heading", { name: "Candidates · 2/3", exact: true }),
      ).toBeVisible();
      assert.equal(
        (
          await pool.query(
            "SELECT count(*)::int AS n FROM candidate_enrolments WHERE examination_id=$1 AND active",
            [exam.id],
          )
        ).rows[0].n,
        2,
      );
      await page
        .getByLabel("Find candidate to assign", { exact: true })
        .fill(candidates[2].matric_number);
      await expect(
        page.getByText("No matching candidates available.", { exact: false }),
      ).toBeVisible();
      await expect(picker.getByRole("checkbox")).toHaveCount(0);
      await page.screenshot({
        path: resolve("work/assignment-candidates-browser.png"),
        fullPage: true,
      });
      await page.reload();
      await page
        .getByRole("button", { name: "Assignments", exact: true })
        .click();
      await page
        .getByLabel("Choose an examination", { exact: true })
        .selectOption(exam.id);
      await expect(
        page.getByRole("heading", { name: "Candidates · 2/3", exact: true }),
      ).toBeVisible();
      await page
        .getByLabel("Find candidate to assign", { exact: true })
        .fill(candidates[3].matric_number);
      await page
        .getByText("Add one candidate instead", { exact: true })
        .click();
      await page
        .getByLabel("Candidate", { exact: true })
        .selectOption(candidates[3].id);
      await page
        .getByLabel("Examination number", { exact: true })
        .fill(`SEL-${suffix}-3`);
      await page
        .getByRole("button", { name: "Assign candidate", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: "Candidates · 3/3", exact: true }),
      ).toBeVisible();
      assert.equal(
        (
          await pool.query(
            "SELECT count(*)::int AS n FROM candidate_enrolments WHERE examination_id=$1 AND active",
            [exam.id],
          )
        ).rows[0].n,
        3,
      );
      await page.setViewportSize({ width: 390, height: 844 });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        "Candidate assignment fits mobile layout",
      );
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.getByRole("button", { name: "Stations", exact: true }).click();
      await page
        .getByLabel("Choose an examination for stations", { exact: true })
        .selectOption(exam.id);
      await page
        .getByRole("button", { name: "Station configuration", exact: true })
        .click();
      for (const e of examiners) {
        await page
          .getByLabel("Registered examiner for examination", { exact: true })
          .selectOption(e.id);
        await page
          .getByRole("button", {
            name: "Add examiner to examination",
            exact: true,
          })
          .click();
        await expect(
          page
            .getByLabel("Examiner for P1", { exact: true })
            .locator(`option[value="${e.id}"]`),
        ).toHaveCount(1);
        await page
          .getByLabel("Examiner for P1", { exact: true })
          .selectOption(e.id);
        await page
          .getByRole("button", { name: "Allocate examiner to P1", exact: true })
          .click();
        await expect(
          page.getByRole("button", {
            name: `Remove ${e.display_name}`,
            exact: true,
          }),
        ).toBeVisible();
      }
      await expect(
        page.getByLabel("Examiner for Q2", { exact: true }),
      ).toHaveCount(0);
      assert.equal(
        (
          await pool.query(
            "SELECT count(*)::int AS n FROM station_examiner_assignments WHERE station_id=$1 AND active",
            [procedure.id],
          )
        ).rows[0].n,
        2,
      );
      await page.screenshot({
        path: resolve("work/assignment-procedure-browser.png"),
        fullPage: true,
      });
      await page.setViewportSize({ width: 390, height: 844 });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        "Station assignment fits mobile layout",
      );
      const examinerPage = await browser.newPage();
      await examinerPage.goto("http://localhost:3100");
      await examinerPage
        .getByLabel("Username", { exact: true })
        .fill(examiners[0].username);
      await examinerPage.getByLabel("Password", { exact: true }).fill(password);
      await examinerPage
        .getByRole("button", { name: "Sign in securely", exact: true })
        .click();
      await expect(
        examinerPage.getByRole("heading", {
          name: "Assigned examinations",
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        examinerPage
          .getByText("Hand hygiene procedure", { exact: false })
          .first(),
      ).toBeVisible();
      await page.setViewportSize({ width: 1280, height: 900 });
      await page
        .getByRole("button", { name: "Examinations", exact: true })
        .click();
      await page
        .getByLabel("Examination title", { exact: true })
        .fill(`Station wizard ${suffix}`);
      await page
        .getByLabel("Academic session", { exact: true })
        .fill("2026/2027");
      await page
        .getByRole("button", { name: "Save examination draft", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: "Station setup", exact: true }),
      ).toBeVisible();
      const basic = page.getByRole("region", {
        name: "Create station basics",
        exact: true,
      });
      await expect(
        basic.getByLabel("New station type", { exact: true }),
      ).toBeEnabled();
      await basic
        .getByLabel("New station type", { exact: true })
        .selectOption("QUESTION");
      await expect(
        basic.getByLabel("New station number", { exact: true }),
      ).toHaveValue("2");
      await basic
        .getByLabel("New station name", { exact: true })
        .fill("Computer marked station");
      await basic
        .getByLabel("New station code", { exact: true })
        .fill("CBT-02");
      await expect(basic.getByLabel("Choice A", { exact: true })).toHaveCount(
        0,
      );
      await expect(
        basic.getByText("Assessment checklist", { exact: true }),
      ).toHaveCount(0);
      await basic
        .getByRole("button", { name: "Create and configure", exact: true })
        .click();
      await expect(
        page.getByRole("heading", {
          name: "Configure station CBT-02",
          exact: true,
        }),
      ).toBeVisible();
      await page
        .getByLabel("Question prompt and instructions", { exact: true })
        .fill("Which option is correct?");
      for (const id of ["A", "B", "C", "D"])
        await page
          .getByLabel(`Choice ${id}`, { exact: true })
          .fill(`Clinical option ${id}`);
      await page
        .getByLabel("Correct answer", { exact: true })
        .selectOption("B");
      await page.getByLabel("Marks available", { exact: true }).fill("3");
      await page
        .getByRole("button", { name: "Add another question", exact: true })
        .click();
      const additional = page.getByRole("group", {
        name: "Additional question 2",
        exact: true,
      });
      await additional
        .getByLabel("Question prompt", { exact: true })
        .fill("A related question");
      for (const id of ["A", "B", "C", "D"])
        await additional
          .getByLabel(`Choice ${id}`, { exact: true })
          .fill(`Related option ${id}`);
      await additional
        .getByLabel("Marks for this question", { exact: true })
        .fill("2");
      await expect(
        page.getByText("Station maximum mark:", { exact: false }),
      ).toContainText("5");
      await page.screenshot({
        path: resolve("work/question-station-editor-browser.png"),
        fullPage: true,
      });
      await page
        .getByRole("button", { name: "Save station changes", exact: true })
        .click();
      await expect(
        page.getByRole("heading", {
          name: "Configure station CBT-02",
          exact: true,
        }),
      ).toHaveCount(0);
      const questionRow = (
        await pool.query(
          "SELECT * FROM stations WHERE code='CBT-02' AND examination_id IN (SELECT id FROM examinations WHERE title=$1)",
          [`Station wizard ${suffix}`],
        )
      ).rows[0];
      assert.equal(questionRow.maximum_mark, 5);
      assert.equal(questionRow.mcq.additionalQuestions.length, 1);
      await page
        .getByRole("button", { name: "Create station", exact: true })
        .click();
      await basic
        .getByLabel("New station type", { exact: true })
        .selectOption("ASSESSED");
      await basic
        .getByLabel("New station name", { exact: true })
        .fill("Practical station");
      await basic
        .getByLabel("New station code", { exact: true })
        .fill("PROC-01");
      await basic
        .getByRole("button", { name: "Create and configure", exact: true })
        .click();
      await page
        .getByLabel("Procedure station maximum mark", { exact: true })
        .fill("50");
      await page
        .getByLabel("Criterion 1 description", { exact: true })
        .fill("Completes safe hand hygiene");
      await expect(page.getByLabel("Choice A", { exact: true })).toHaveCount(0);
      await page
        .getByRole("button", { name: "Save station changes", exact: true })
        .click();
      await expect(
        page.getByRole("heading", {
          name: "Configure station PROC-01",
          exact: true,
        }),
      ).toHaveCount(0);
      const procedureRow = (
        await pool.query(
          "SELECT * FROM stations WHERE examination_id=$1 AND code='PROC-01'",
          [questionRow.examination_id],
        )
      ).rows[0];
      assert.equal(procedureRow.maximum_mark, 50);
      const criteria = (
        await pool.query(
          "SELECT id FROM station_criteria WHERE station_id=$1",
          [procedureRow.id],
        )
      ).rows;
      const preview = (
        await post(`stations/${procedureRow.id}/score-preview`, {
          version: procedureRow.version,
          scores: [{ criterionId: criteria[0].id, score: 1 }],
        }).expect(201)
      ).body;
      assert.equal(preview.score, 50);
      assert.equal(preview.maximumScore, 50);
      assert.equal(preview.percentage, 100);
      await page.screenshot({
        path: resolve("work/station-configuration-browser.png"),
        fullPage: true,
      });
      await page
        .getByRole("button", { name: "Create station", exact: true })
        .click();
      await basic
        .getByLabel("New station type", { exact: true })
        .selectOption("QUESTION");
      await expect(
        basic.getByLabel("New station number", { exact: true }),
      ).toHaveValue("4");
      await page.screenshot({
        path: resolve("work/station-creation-browser.png"),
        fullPage: true,
      });
      await page.setViewportSize({ width: 390, height: 844 });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        "Station creation fits mobile layout",
      );
    } finally {
      await browser?.close();
      web?.kill();
      await app.close();
      await pool.end();
    }
  },
);
