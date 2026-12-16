import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { Pool } from "pg";
import request from "supertest";
import { migrate } from "../scripts/migrate";
import { hashPassword } from "../apps/api/src/security";
import { createApp } from "../apps/api/src/bootstrap";
test(
  "PostgreSQL: paged candidate register beyond 1000, literal filters and full-register examination eligibility",
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    process.env.APP_ORIGIN = "http://localhost:3000";
    process.env.NODE_ENV = "test";
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await migrate(pool);
    const suffix = randomBytes(5).toString("hex"),
      prefix = `SEARCH/${suffix.toUpperCase()}`,
      password = `Search-${randomBytes(12).toString("hex")}`,
      admin = randomUUID();
    await pool.query(
      "INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,'Search admin',$3,'EXAM_ADMIN'),($4,$5,'Search examiner',$3,'EXAMINER')",
      [
        admin,
        `search-${suffix}`,
        await hashPassword(password),
        randomUUID(),
        `search-examiner-${suffix}`,
      ],
    );
    await pool.query(
      "INSERT INTO candidates(id,full_name,matric_number,programme_code,level,academic_session,active) SELECT gen_random_uuid(),$1||lpad(n::text,4,'0'),$2||'/'||n,CASE WHEN n%2=0 THEN 'NURSING' ELSE 'MIDWIFERY' END,'300',CASE WHEN n%3=0 THEN '2025/2026' ELSE '2026/2027' END,n%5<>0 FROM generate_series(1,1005) n",
      [`Browse ${suffix} `, prefix],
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
      const cookie = await login(`search-${suffix}`),
        examiner = await login(`search-examiner-${suffix}`);
      const get = (params: Record<string, string> = {}, c = cookie) =>
        request(server)
          .get(`/api/candidates/page?${new URLSearchParams(params)}`)
          .set("Cookie", c);
      await request(server).get("/api/candidates/page").expect(401);
      await get({}, examiner).expect(403);
      for (const params of [
        { limit: "101" },
        { offset: "-1" },
        { offset: "1.5" },
        { programme: "OTHER" },
        { status: "OTHER" },
        { academicSession: "2026/2029" },
        { eligibleFor: "invalid" },
        { unknown: "true" },
        { search: "x".repeat(101) },
      ])
        await get(params).expect(400);
      const first = (await get({ search: suffix }).expect(200)).body;
      assert.equal(first.total, 1005);
      assert.equal(first.items.length, 50);
      assert.equal(first.items[0].full_name, `Browse ${suffix} 0001`);
      const second = (await get({ search: suffix, offset: "50" }).expect(200))
        .body;
      assert.equal(second.items.length, 50);
      assert(
        !second.items.some((r: any) =>
          first.items.some((s: any) => s.id === r.id),
        ),
      );
      const beyond = (
        await get({ search: suffix, offset: "1000", limit: "10" }).expect(200)
      ).body;
      assert.equal(beyond.total, 1005);
      assert.equal(beyond.items.length, 5);
      assert.equal(beyond.items[4].full_name, `Browse ${suffix} 1005`);
      const targeted = (await get({ search: `${prefix}/1004` }).expect(200))
        .body;
      assert.equal(targeted.total, 1);
      assert.equal(targeted.items[0].matric_number, `${prefix}/1004`);
      assert.equal(
        (await get({ search: suffix, offset: "1050" }).expect(200)).body.items
          .length,
        0,
      );
      for (const status of ["ACTIVE", "INACTIVE"]) {
        const page = (
          await get({
            search: suffix,
            programme: "NURSING",
            status,
            academicSession: "2026/2027",
            limit: "100",
          }).expect(200)
        ).body;
        assert(page.total > 0);
        assert(
          page.items.every(
            (c: any) =>
              c.programme_code === "NURSING" &&
              c.active === (status === "ACTIVE") &&
              c.academic_session === "2026/2027",
          ),
        );
      }
      assert.equal((await get({ search: "%" }).expect(200)).body.total, 0);
      assert.equal(
        (await get({ search: "' OR 1=1 --" }).expect(200)).body.total,
        0,
      );
      const exam = (
        await request(server)
          .post("/api/examinations")
          .set("Origin", origin)
          .set("Cookie", cookie)
          .send({
            title: `Search ${suffix}`,
            programmeCode: "NURSING",
            academicSession: "2026/2027",
            markingMode: "SINGLE",
          })
          .expect(201)
      ).body;
      const eligible = (
        await get({ search: `${prefix}/1004`, eligibleFor: exam.id }).expect(
          200,
        )
      ).body;
      assert.equal(eligible.total, 1);
      await request(server)
        .post(`/api/examinations/${exam.id}/candidates`)
        .set("Origin", origin)
        .set("Cookie", cookie)
        .send({
          candidateId: eligible.items[0].id,
          examinationNumber: `E-${suffix}`,
        })
        .expect(201);
      assert.equal(
        (
          await get({ search: `${prefix}/1004`, eligibleFor: exam.id }).expect(
            200,
          )
        ).body.total,
        0,
      );
      const eligibleAll = (
        await get({
          search: suffix,
          eligibleFor: exam.id,
          limit: "100",
        }).expect(200)
      ).body;
      assert(eligibleAll.total > 0);
      assert(
        eligibleAll.items.every(
          (c: any) =>
            c.active &&
            c.programme_code === "NURSING" &&
            c.academic_session === "2026/2027",
        ),
      );
      await pool.query(
        "UPDATE candidate_enrolments SET active=false WHERE examination_id=$1",
        [exam.id],
      );
      assert.equal(
        (
          await get({ search: `${prefix}/1004`, eligibleFor: exam.id }).expect(
            200,
          )
        ).body.total,
        1,
      );
      await get({ eligibleFor: randomUUID() }).expect(404);
      await pool.query("UPDATE users SET active=false WHERE id=$1", [admin]);
      await get().expect(401);
    } finally {
      await app.close();
      await pool.end();
    }
  },
);
