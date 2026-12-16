import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import request from "supertest";
import {
  readCandidateCsv,
  importColumns,
} from "../apps/api/src/candidate-import.schemas";
import { migrate } from "../scripts/migrate";
import { hashPassword, tokenHash } from "../apps/api/src/security";
import { createApp } from "../apps/api/src/bootstrap";
const header = importColumns.join(",");
test("Candidate CSV: UTF-8 BOM, reordered headers, quoted commas/newlines/quotes, bounded rows and invalid syntax", () => {
  const parsed = readCandidateCsv(
    '\uFEFFmatricNumber,fullName,level,academicSession,programmeCode\r\nnu/001,"Ada, \'Udo\' ""Nurse""",300,2026/2027,nursing\r\nnu/002,"Bisi\nAde",300,2026/2027,MIDWIFERY\r\n\r\n',
  );
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].candidate?.fullName, "Ada, 'Udo' \"Nurse\"");
  assert.equal(parsed[0].candidate?.matricNumber, "NU/001");
  assert.equal(parsed[1].candidate?.programmeCode, "MIDWIFERY");
  assert.equal(parsed[1].candidate?.fullName, "Bisi\nAde");
  for (const csv of [
    header,
    header + '\n"Unclosed',
    header + '\n"Ada"x,NU/01,NURSING,300,2026/2027',
    header + '\nAd"a,NU/01,NURSING,300,2026/2027',
    "fullName,fullName,programmeCode,level,academicSession\nAda,NU/01,NURSING,300,2026/2027",
    header +
      "\n" +
      Array.from(
        { length: 501 },
        (_, i) => `Ada,NU/${i},NURSING,300,2026/2027`,
      ).join("\n"),
  ])
    assert.throws(() => readCandidateCsv(csv));
  assert.equal(
    readCandidateCsv(header + "\nAda,NU/01,NURSING,300,2026/2027,extra")[0]
      .errors.length,
    1,
  );
  assert(
    readCandidateCsv(header + "\nAda,NU/01,OTHER,300,2026/2029")[0].errors
      .length >= 2,
  );
  assert.equal(
    readCandidateCsv(
      header +
        "\n" +
        Array.from(
          { length: 500 },
          (_, i) => `Ada,NU/${i},NURSING,300,2026/2027`,
        ).join("\n"),
    ).length,
    500,
  );
});
test(
  "PostgreSQL: candidate import preview, private access, atomic commit, concurrent deduplication and retry receipts",
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    process.env.APP_ORIGIN = "http://localhost:3000";
    process.env.NODE_ENV = "test";
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await migrate(pool);
    const suffix = randomBytes(5).toString("hex"),
      password = `Import-${randomBytes(12).toString("hex")}`,
      admin = randomUUID();
    await pool.query(
      "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,'Import admin',$3,'EXAM_ADMIN'),($4,$5,'Import examiner',$3,'EXAMINER')",
      [
        admin,
        `import-${suffix}`,
        await hashPassword(password),
        randomUUID(),
        `import-examiner-${suffix}`,
      ],
    );
    const app = await createApp();
    try {
      const server = app.getHttpServer(),
        origin = "http://localhost:3000";
      const login = async (username: string) =>
        (
          await request(server)
            .post("/api/auth/login")
            .set("Origin", origin)
            .send({ username, password })
            .expect(200)
        ).headers["set-cookie"][0].split(";")[0];
      const cookie = await login(`import-${suffix}`),
        examiner = await login(`import-examiner-${suffix}`);
      const post = (action: string, body: unknown, c = cookie) =>
        request(server)
          .post(`/api/candidates/import/${action}`)
          .set("Origin", origin)
          .set("Cookie", c)
          .send(body);
      const csv = (...rows: string[]) => header + "\r\n" + rows.join("\r\n");
      const line = (n: string, name = "Ada Import") =>
        `${name},IMP/${suffix}/${n},NURSING,300,2026/2027`;
      const good = csv(line("01"), line("02", "Bisi Import"));
      await request(server)
        .post("/api/candidates/import/preview")
        .set("Origin", origin)
        .send({ csv: good })
        .expect(401);
      await post("preview", { csv: good }, examiner).expect(403);
      await post(
        "commit",
        { csv: good, previewHash: tokenHash(good), operationId: randomUUID() },
        examiner,
      ).expect(403);
      await request(server)
        .post("/api/candidates/import/preview")
        .set("Origin", "https://untrusted.test")
        .set("Cookie", cookie)
        .send({ csv: good })
        .expect(403);
      await post("preview", { csv: good, role: "SUPER_ADMIN" }).expect(400);
      await post("preview", { csv: "x".repeat(120001) }).expect(400);
      const preview = (await post("preview", { csv: good }).expect(200)).body;
      assert.equal(preview.ready, true);
      assert.equal(preview.valid, 2);
      assert.equal(preview.previewHash, tokenHash(good));
      assert.equal(
        (
          await pool.query(
            "SELECT count(*) AS n FROM candidates WHERE matric_number LIKE $1",
            [`IMP/${suffix.toUpperCase()}/%`],
          )
        ).rows[0].n,
        "0",
      );
      const duplicated = csv(line("03"), line("03"));
      const dup = (await post("preview", { csv: duplicated }).expect(200)).body;
      assert.equal(dup.ready, false);
      assert(
        dup.rows.every((r: any) =>
          r.errors.some((e: string) => e.includes("duplicated")),
        ),
      );
      await post("commit", {
        csv: duplicated,
        previewHash: dup.previewHash,
        operationId: randomUUID(),
      }).expect(400);
      await post("commit", {
        csv: good + "\n",
        previewHash: preview.previewHash,
        operationId: randomUUID(),
      }).expect(409);
      const operationId = randomUUID(),
        payload = { csv: good, previewHash: preview.previewHash, operationId };
      const race = await Promise.all([
        post("commit", payload),
        post("commit", payload),
      ]);
      assert(race.every((r) => r.status === 200));
      assert.deepEqual(race[0].body, race[1].body);
      assert.equal(race[0].body.imported, 2);
      const after = (await post("preview", { csv: good }).expect(200)).body;
      assert.equal(after.ready, false);
      assert(
        after.rows.every((r: any) => r.errors[0].includes("already exists")),
      );
      const replay = (await post("commit", payload).expect(200)).body;
      assert.deepEqual(replay, race[0].body);
      await post("commit", {
        ...payload,
        csv: csv(line("04")),
        previewHash: tokenHash(csv(line("04"))),
      }).expect(409);
      assert.equal(
        (
          await pool.query(
            "SELECT count(*) AS n FROM audit_events WHERE action='CANDIDATE_CREATED' AND details->>'importId'=$1",
            [operationId],
          )
        ).rows[0].n,
        "2",
      );
      await assert.rejects(
        pool.query("DELETE FROM candidate_imports WHERE id=$1", [operationId]),
      );
      const concurrentCsv = csv(line("05"));
      const concurrentHash = (
        await post("preview", { csv: concurrentCsv }).expect(200)
      ).body.previewHash;
      const competing = await Promise.all([
        post("commit", {
          csv: concurrentCsv,
          previewHash: concurrentHash,
          operationId: randomUUID(),
        }),
        post("commit", {
          csv: concurrentCsv,
          previewHash: concurrentHash,
          operationId: randomUUID(),
        }),
      ]);
      assert.equal(competing.filter((r) => r.status === 200).length, 1);
      assert(competing.some((r) => [400, 409].includes(r.status)));
      const stale = csv(line("06"), line("07"));
      const stalePreview = (await post("preview", { csv: stale }).expect(200))
        .body;
      await pool.query(
        "INSERT INTO candidates(id,full_name,matric_number,programme_code,level,academic_session,active) VALUES($1,'Existing inactive',$2,'NURSING','300','2026/2027',false)",
        [randomUUID(), `IMP/${suffix.toUpperCase()}/07`],
      );
      await post("commit", {
        csv: stale,
        previewHash: stalePreview.previewHash,
        operationId: randomUUID(),
      }).expect(400);
      assert.equal(
        (
          await pool.query(
            "SELECT count(*) AS n FROM candidates WHERE matric_number=$1",
            [`IMP/${suffix.toUpperCase()}/06`],
          )
        ).rows[0].n,
        "0",
      );
      await pool.query(
        "CREATE FUNCTION reject_import_audit_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='CANDIDATES_IMPORTED' THEN RAISE EXCEPTION 'import audit test'; END IF; RETURN NEW; END $$; CREATE TRIGGER reject_import_audit_test BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_import_audit_test()",
      );
      const failing = csv(line("08"), line("09")),
        failedId = randomUUID();
      try {
        await post("commit", {
          csv: failing,
          previewHash: tokenHash(failing),
          operationId: failedId,
        }).expect(500);
        assert.equal(
          (
            await pool.query(
              "SELECT count(*) AS n FROM candidates WHERE matric_number=ANY($1::text[])",
              [
                [
                  `IMP/${suffix.toUpperCase()}/08`,
                  `IMP/${suffix.toUpperCase()}/09`,
                ],
              ],
            )
          ).rows[0].n,
          "0",
        );
        assert.equal(
          (
            await pool.query(
              "SELECT count(*) AS n FROM audit_events WHERE details->>'importId'=$1",
              [failedId],
            )
          ).rows[0].n,
          "0",
        );
        assert.equal(
          (
            await pool.query(
              "SELECT count(*) AS n FROM candidate_imports WHERE id=$1",
              [failedId],
            )
          ).rows[0].n,
          "0",
        );
      } finally {
        await pool.query(
          "DROP TRIGGER reject_import_audit_test ON audit_events; DROP FUNCTION reject_import_audit_test()",
        );
      }
      await pool.query("UPDATE users SET active=false WHERE id=$1", [admin]);
      await post("preview", { csv: good }).expect(401);
    } finally {
      await app.close();
      await pool.end();
    }
  },
);
