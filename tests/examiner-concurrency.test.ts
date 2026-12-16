import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { mkdir, writeFile } from "node:fs/promises";
import { Pool } from "pg";
import request from "supertest";
import { migrate } from "../scripts/migrate";
import { hashPassword } from "../apps/api/src/security";
import { createApp } from "../apps/api/src/bootstrap";

test(
  "PostgreSQL: 25 concurrent examiners, isolated autosaves, exact retries and single-grading race",
  {
    skip: !process.env.TEST_DATABASE_URL,
    timeout: 180000,
  },
  async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    process.env.APP_ORIGIN = "http://localhost:3000";
    process.env.NODE_ENV = "test";
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await migrate(pool);
    const suffix = randomBytes(5).toString("hex"),
      password = randomBytes(20).toString("hex");
    const adminId = randomUUID(),
      username = `load-admin-${suffix}`;
    await pool.query(
      "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,'Synthetic load administrator',$3,'EXAM_ADMIN')",
      [adminId, username, await hashPassword(password)],
    );
    const app = await createApp();
    try {
      await app.listen(0, "127.0.0.1");
      const server = app.getHttpServer(),
        origin = process.env.APP_ORIGIN;
      const login = async (username: string) => {
        const r = await request(server)
          .post("/api/auth/login")
          .set("Origin", origin)
          .send({ username, password })
          .expect(200);
        return r.headers["set-cookie"][0].split(";")[0];
      };
      const admin = await login(username);
      const post = (path: string, body: unknown, cookie = admin) =>
        request(server)
          .post(`/api/${path}`)
          .set("Origin", origin)
          .set("Cookie", cookie)
          .send(body);
      const put = (path: string, body: unknown, cookie: string) =>
        request(server)
          .put(`/api/${path}`)
          .set("Origin", origin)
          .set("Cookie", cookie)
          .send(body);
      const get = (path: string, cookie = admin) =>
        request(server).get(`/api/${path}`).set("Cookie", cookie);
      const exam = (
        await post("examinations", {
          title: `25 examiner verification ${suffix}`,
          programmeCode: "NURSING",
          academicSession: "2026/2027",
          markingMode: "SINGLE",
        }).expect(201)
      ).body;
      const examiners: { id: string; cookie: string }[] = [],
        candidates: string[] = [];
      for (let i = 0; i < 25; i++) {
        const name = `load-${suffix}-${i}`;
        const examiner = (
          await post("examiners", {
            displayName: `Synthetic examiner ${i}`,
            username: name,
            password,
          }).expect(201)
        ).body;
        await post(`examinations/${exam.id}/examiners`, {
          examinerId: examiner.id,
        }).expect(201);
        examiners.push({ id: examiner.id, cookie: await login(name) });
        const candidate = (
          await post("candidates", {
            fullName: `Synthetic candidate ${i}`,
            matricNumber: `LOAD/${suffix}/${i}`,
            programmeCode: "NURSING",
            level: "300",
            academicSession: "2026/2027",
          }).expect(201)
        ).body;
        await post(`examinations/${exam.id}/candidates`, {
          candidateId: candidate.id,
          examinationNumber: `LOAD-${suffix}-${i}`,
        }).expect(201);
        candidates.push(candidate.id);
      }
      const shared = (
        await post("candidates", {
          fullName: "Synthetic shared candidate",
          matricNumber: `LOAD/${suffix}/RACE`,
          programmeCode: "NURSING",
          level: "300",
          academicSession: "2026/2027",
        }).expect(201)
      ).body;
      await post(`examinations/${exam.id}/candidates`, {
        candidateId: shared.id,
        examinationNumber: `LOAD-${suffix}-RACE`,
      }).expect(201);
      const stations: any[] = [];
      for (let position = 1; position <= 6; position++) {
        const procedure = position % 2 === 1;
        const station = (
          await post(`examinations/${exam.id}/stations`, {
            code: `S${position}`,
            name: `Station ${position}`,
            stationType: procedure ? "ASSESSED" : "QUESTION",
            position,
            durationSeconds: 600,
            candidateInstructions: "Follow the station instructions",
            examinerInstructions: procedure ? "Observe the candidate" : "",
            competencies: "Safety",
            weight: procedure ? 1 : 0,
            criteria: procedure
              ? [
                  {
                    label: "Performs the observed step",
                    kind: "BINARY",
                    maxScore: 1,
                    weight: 1,
                    criticalFail: false,
                    criticalThreshold: 0,
                  },
                ]
              : [],
            mcq: procedure
              ? null
              : {
                  options: [
                    { id: "A", label: "First" },
                    { id: "B", label: "Second" },
                    { id: "C", label: "Third" },
                    { id: "D", label: "Fourth" },
                  ],
                  correctOptionId: "A",
                  maximumScore: 1,
                },
          }).expect(201)
        ).body;
        stations.push(station);
        if (procedure)
          for (const examiner of position === 1
            ? examiners
            : examiners.slice(0, 1))
            await post(`stations/${station.id}/examiners`, {
              examinerId: examiner.id,
            }).expect(201);
      }
      await post(`examinations/${exam.id}/marking/control`, {
        action: "OPEN",
        version: 1,
        operationId: randomUUID(),
        reason: "Synthetic concurrent marking verification",
        allowComments: false,
      }).expect(200);
      const station = stations[0],
        path = (candidate: string) =>
          `examiner/stations/${station.id}/candidates/${candidate}/assessment`;
      const payload = (version: number, score: number) => ({
        version,
        stationVersion: station.version,
        operationId: randomUUID(),
        scores: [{ criterionId: station.criteria[0].id, score }],
        comment: "",
      });
      const timings: Record<
        string,
        {
          requests: number;
          elapsedMs: number;
          p50Ms: number;
          p95Ms: number;
          maxMs: number;
        }
      > = {};
      async function burst(name: string, tasks: (() => PromiseLike<any>)[]) {
        const durations: number[] = [],
          started = performance.now();
        const results = await Promise.all(
          tasks.map(async (task) => {
            const t = performance.now();
            const r = await task();
            durations.push(performance.now() - t);
            return r;
          }),
        );
        durations.sort((a, b) => a - b);
        const round = (n: number) => Math.round(n * 100) / 100;
        timings[name] = {
          requests: tasks.length,
          elapsedMs: round(performance.now() - started),
          p50Ms: round(durations[Math.ceil(durations.length * 0.5) - 1]),
          p95Ms: round(durations[Math.ceil(durations.length * 0.95) - 1]),
          maxMs: round(durations.at(-1)!),
        };
        return results;
      }
      for (let version = 0; version < 3; version++) {
        const bodies = examiners.map((_, i) =>
          payload(version, (i + version) % 2),
        );
        const saved = await burst(
          `autosave-${version + 1}`,
          examiners.map(
            (e, i) => () =>
              put(path(candidates[i]), bodies[i], e.cookie).expect(200),
          ),
        );
        saved.forEach((r, i) => {
          assert.equal(r.body.assessment.version, version + 1);
          assert.equal(r.body.assessment.scores[0].score, (i + version) % 2);
        });
        if (version === 1) {
          const retries = await burst(
            "duplicate-autosave-receipts",
            examiners.flatMap((e, i) => [
              () => put(path(candidates[i]), bodies[i], e.cookie).expect(200),
              () => put(path(candidates[i]), bodies[i], e.cookie).expect(200),
            ]),
          );
          retries.forEach((r, i) =>
            assert.deepEqual(r.body, saved[Math.floor(i / 2)].body),
          );
        }
      }
      const privateCopies = await burst(
        "private-draft-isolation",
        examiners.map(
          (e, i) => () =>
            get(path(candidates[(i + 1) % 25]), e.cookie).expect(200),
        ),
      );
      privateCopies.forEach((r) => assert.equal(r.body.assessment, null));
      const submissions = examiners.map((_, i) => payload(3, i % 2));
      const final = await burst(
        "submit-and-lost-response-retry",
        examiners.flatMap((e, i) => [
          () =>
            post(
              `${path(candidates[i])}/submit`,
              submissions[i],
              e.cookie,
            ).expect(200),
          () =>
            post(
              `${path(candidates[i])}/submit`,
              submissions[i],
              e.cookie,
            ).expect(200),
        ]),
      );
      for (let i = 0; i < 25; i++) {
        assert.deepEqual(final[2 * i].body, final[2 * i + 1].body);
        assert.equal(final[2 * i].body.assessment.status, "SUBMITTED");
        assert.equal(final[2 * i].body.assessment.version, 4);
        assert.equal(
          final[2 * i].body.assessment.calculation.percentage,
          (i % 2) * 100,
        );
      }
      const totals = (
        await pool.query(
          "SELECT count(*)::int AS total, count(DISTINCT candidate_id)::int AS candidates FROM assessments WHERE station_id=$1 AND status='SUBMITTED'",
          [station.id],
        )
      ).rows[0];
      assert.deepEqual(totals, { total: 25, candidates: 25 });
      const persisted = (
        await pool.query(
          "SELECT candidate_id,examiner_id,scores,version,calculation FROM assessments WHERE station_id=$1",
          [station.id],
        )
      ).rows;
      for (let i = 0; i < 25; i++) {
        const row = persisted.find((r) => r.candidate_id === candidates[i]);
        assert.ok(row);
        assert.equal(row.examiner_id, examiners[i].id);
        assert.equal(row.version, 4);
        assert.equal(row.scores[0].score, i % 2);
        assert.equal(row.calculation.percentage, (i % 2) * 100);
      }

      assert.equal(
        (
          await pool.query(
            "SELECT count(*)::int AS total FROM audit_events WHERE action='ASSESSMENT_SUBMITTED' AND entity_id IN (SELECT id FROM assessments WHERE station_id=$1)",
            [station.id],
          )
        ).rows[0].total,
        25,
      );
      // All 25 examiners attempt to finalize the SAME candidate at the SAME station.
      const race = await burst(
        "same-candidate-finalization-race",
        examiners.map(
          (e, i) => () =>
            post(`${path(shared.id)}/submit`, payload(0, i % 2), e.cookie),
        ),
      );
      assert.equal(race.filter((r) => r.status === 200).length, 1);
      assert.equal(race.filter((r) => r.status === 409).length, 24);
      const winner = race.findIndex((r) => r.status === 200);
      const stored = (
        await pool.query(
          "SELECT examiner_id,scores,status FROM assessments WHERE station_id=$1 AND candidate_id=$2",
          [station.id, shared.id],
        )
      ).rows;
      assert.equal(stored.length, 1);
      assert.equal(stored[0].examiner_id, examiners[winner].id);
      assert.equal(stored[0].scores[0].score, winner % 2);
      assert.equal(stored[0].status, "SUBMITTED");
      await put(
        path(shared.id),
        payload(1, 1),
        examiners[winner].cookie,
      ).expect(409);
      const overview = (
        await get(`examinations/${exam.id}/marking`).expect(200)
      ).body;
      assert.equal(overview.submitted, 26);
      await mkdir("work", { recursive: true });
      await writeFile(
        "work/examiner-concurrency-report.json",
        JSON.stringify(
          {
            generatedAt: new Date().toISOString(),
            node: process.version,
            platform: process.platform,
            examiners: 25,
            topology:
              "Single host, HTTP API with real isolated PostgreSQL; not a wired-LAN hardware benchmark",
            timings,
          },
          null,
          2,
        ),
      );
    } finally {
      await app.close();
      await pool.end();
    }
  },
);
