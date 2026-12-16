import {
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Inject,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  Query,
  UseGuards,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { PoolClient } from "pg";
import { Database } from "./db";
import {
  AuthRequest,
  IdentityModule,
  requirePermission,
  SessionGuard,
} from "./access";
import {
  activeSchema,
  assignSchema,
  candidateSchema,
  candidatePageSchema,
  candidateUpdateSchema,
  enrolSchema,
  examinerSchema,
  parse,
} from "./people.schemas";
import { hashPassword } from "./security";
const candidateColumns =
  "id,full_name,matric_number,programme_code,level,academic_session,active,version";
const examinerColumns = "id,username,display_name,active";
@Controller("api")
@UseGuards(SessionGuard)
export class PeopleController {
  constructor(@Inject(Database) private db: Database) {}
  private async write<T>(fn: (c: PoolClient) => Promise<T>) {
    try {
      return await this.db.transaction(fn);
    } catch (e) {
      if ((e as { code?: string }).code === "23505")
        throw new ConflictException(
          "That identifier or assignment already exists.",
        );
      throw e;
    }
  }
  private async audit(
    c: PoolClient,
    req: AuthRequest,
    action: string,
    id: string,
    details: unknown,
  ) {
    await c.query(
      "INSERT INTO audit_events(id,actor_id,action,entity_id,details) VALUES($1,$2,$3,$4,$5)",
      [randomUUID(), req.principal.id, action, id, JSON.stringify(details)],
    );
  }
  private async draft(c: PoolClient, id: string) {
    const {
      rows: [exam],
    } = await c.query("SELECT * FROM examinations WHERE id=$1 FOR UPDATE", [
      id,
    ]);
    if (!exam) throw new NotFoundException("Examination not found.");
    if (exam.status !== "DRAFT")
      throw new ConflictException(
        "Assignments can only change while the examination is a draft.",
      );
    return exam;
  }
  @Get("candidates") async candidates(@Req() req: AuthRequest) {
    requirePermission(req, "people:manage");
    return (
      await this.db.pool.query(
        `SELECT ${candidateColumns} FROM candidates ORDER BY full_name,id LIMIT 1000`,
      )
    ).rows;
  }
  @Get("candidates/page") async candidatePage(
    @Req() req: AuthRequest,
    @Query() query: unknown,
  ) {
    requirePermission(req, "people:manage");
    const v = parse(candidatePageSchema, query);
    return this.db.transaction(async (c) => {
      await c.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      if (
        v.eligibleFor &&
        !(
          await c.query("SELECT id FROM examinations WHERE id=$1", [
            v.eligibleFor,
          ])
        ).rowCount
      )
        throw new NotFoundException("Examination not found.");
      const where = `WHERE ($1='' OR strpos(lower(c.full_name||' '||c.matric_number||' '||c.level),lower($1))>0)
        AND ($2::text IS NULL OR c.programme_code=$2)
        AND ($3='ALL' OR c.active=($3='ACTIVE'))
        AND ($4::text IS NULL OR c.academic_session=$4)
        AND ($5::uuid IS NULL OR (c.active AND EXISTS(SELECT 1 FROM examinations e WHERE e.id=$5 AND c.programme_code=e.programme_code AND c.academic_session=e.academic_session) AND NOT EXISTS(SELECT 1 FROM candidate_enrolments a WHERE a.examination_id=$5 AND a.candidate_id=c.id AND a.active)))`;
      const params = [
        v.search,
        v.programme ?? null,
        v.status,
        v.academicSession ?? null,
        v.eligibleFor ?? null,
      ];
      const total = Number(
        (
          await c.query(
            `SELECT count(*) AS n FROM candidates c ${where}`,
            params,
          )
        ).rows[0].n,
      );
      const items = (
        await c.query(
          `SELECT c.id,c.full_name,c.matric_number,c.programme_code,c.level,c.academic_session,c.active,c.version FROM candidates c ${where} ORDER BY c.full_name,c.id LIMIT $6 OFFSET $7`,
          [...params, v.limit, v.offset],
        )
      ).rows;
      return { items, total, offset: v.offset, limit: v.limit };
    });
  }
  @Post("candidates") async createCandidate(
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    requirePermission(req, "people:manage");
    const v = parse(candidateSchema, body);
    return this.write(async (c) => {
      const id = randomUUID();
      const {
        rows: [row],
      } = await c.query(
        `INSERT INTO candidates(id,full_name,matric_number,programme_code,level,academic_session) VALUES($1,$2,$3,$4,$5,$6) RETURNING ${candidateColumns}`,
        [
          id,
          v.fullName,
          v.matricNumber,
          v.programmeCode,
          v.level,
          v.academicSession,
        ],
      );
      await this.audit(c, req, "CANDIDATE_CREATED", id, {
        matricNumber: v.matricNumber,
        programmeCode: v.programmeCode,
      });
      return row;
    });
  }
  @Patch("candidates/:id") async updateCandidate(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
  ) {
    requirePermission(req, "people:manage");
    const v = parse(candidateUpdateSchema, body);
    return this.write(async (c) => {
      const {
        rows: [current],
      } = await c.query("SELECT * FROM candidates WHERE id=$1 FOR UPDATE", [
        id,
      ]);
      if (!current) throw new NotFoundException("Candidate not found.");
      if (current.version !== v.version)
        throw new ConflictException(
          "This record changed. Reload before editing.",
        );
      const {
        rows: [assigned],
      } = await c.query(
        `SELECT e.programme_code,e.academic_session,e.status FROM candidate_enrolments a JOIN examinations e ON e.id=a.examination_id WHERE a.candidate_id=$1 AND a.active AND (e.status<>'DRAFT' OR e.programme_code<>$2 OR e.academic_session<>$3) LIMIT 1`,
        [id, v.programmeCode, v.academicSession],
      );
      if (assigned)
        throw new ConflictException(
          "Remove conflicting draft assignments first. Records in a non-draft examination cannot be edited here.",
        );
      const {
        rows: [row],
      } = await c.query(
        `UPDATE candidates SET full_name=$2,matric_number=$3,programme_code=$4,level=$5,academic_session=$6,active=$7,version=version+1 WHERE id=$1 RETURNING ${candidateColumns}`,
        [
          id,
          v.fullName,
          v.matricNumber,
          v.programmeCode,
          v.level,
          v.academicSession,
          v.active,
        ],
      );
      await this.audit(c, req, "CANDIDATE_UPDATED", id, {
        before: current,
        after: row,
      });
      return row;
    });
  }
  @Get("examiners") async examiners(@Req() req: AuthRequest) {
    requirePermission(req, "people:manage");
    return (
      await this.db.pool.query(
        `SELECT ${examinerColumns} FROM users WHERE role='EXAMINER' ORDER BY display_name,id LIMIT 1000`,
      )
    ).rows;
  }
  @Post("examiners") async createExaminer(
    @Req() req: AuthRequest,
    @Body() body: unknown,
  ) {
    requirePermission(req, "people:manage");
    const v = parse(examinerSchema, body);
    const passwordHash = await hashPassword(v.password);
    return this.write(async (c) => {
      const id = randomUUID();
      const {
        rows: [row],
      } = await c.query(
        `INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,$3,$4,'EXAMINER') RETURNING ${examinerColumns}`,
        [id, v.username, v.displayName, passwordHash],
      );
      await this.audit(c, req, "EXAMINER_CREATED", id, {
        username: v.username,
        displayName: v.displayName,
      });
      return row;
    });
  }
  @Patch("examiners/:id") async setExaminerActive(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
  ) {
    requirePermission(req, "people:manage");
    const v = parse(activeSchema, body);
    return this.write(async (c) => {
      const {
        rows: [current],
      } = await c.query(
        "SELECT id,active FROM users WHERE id=$1 AND role='EXAMINER' FOR UPDATE",
        [id],
      );
      if (!current) throw new NotFoundException("Examiner not found.");
      const {
        rows: [row],
      } = await c.query(
        `UPDATE users SET active=$2 WHERE id=$1 RETURNING ${examinerColumns}`,
        [id, v.active],
      );
      if (!v.active)
        await c.query("DELETE FROM sessions WHERE user_id=$1", [id]);
      await this.audit(c, req, "EXAMINER_STATUS_CHANGED", id, {
        before: current.active,
        active: v.active,
      });
      return row;
    });
  }
  @Get("examinations/:id/people") async roster(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    requirePermission(req, "people:manage");
    if (
      !(
        await this.db.pool.query("SELECT id FROM examinations WHERE id=$1", [
          id,
        ])
      ).rowCount
    )
      throw new NotFoundException("Examination not found.");
    const [candidates, examiners] = await Promise.all([
      this.db.pool.query(
        `SELECT c.id,c.full_name,c.matric_number,c.active,a.examination_number FROM candidate_enrolments a JOIN candidates c ON c.id=a.candidate_id WHERE a.examination_id=$1 AND a.active ORDER BY c.full_name`,
        [id],
      ),
      this.db.pool.query(
        `SELECT u.id,u.display_name,u.username,u.active FROM examiner_assignments a JOIN users u ON u.id=a.examiner_id WHERE a.examination_id=$1 AND a.active ORDER BY u.display_name`,
        [id],
      ),
    ]);
    return { candidates: candidates.rows, examiners: examiners.rows };
  }
  @Post("examinations/:id/candidates") async enrol(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
  ) {
    requirePermission(req, "people:manage");
    const v = parse(enrolSchema, body);
    return this.write(async (c) => {
      const exam = await this.draft(c, id);
      const {
        rows: [candidate],
      } = await c.query("SELECT * FROM candidates WHERE id=$1 FOR UPDATE", [
        v.candidateId,
      ]);
      if (!candidate) throw new NotFoundException("Candidate not found.");
      if (
        !candidate.active ||
        candidate.programme_code !== exam.programme_code ||
        candidate.academic_session !== exam.academic_session
      )
        throw new ConflictException(
          "Candidate must be active and match the examination programme and academic session.",
        );
      if (
        (
          await c.query(
            "SELECT 1 FROM candidate_enrolments WHERE examination_id=$1 AND candidate_id=$2 AND active",
            [id, v.candidateId],
          )
        ).rowCount
      )
        throw new ConflictException("Candidate is already assigned.");
      const {
        rows: [count],
      } = await c.query(
        "SELECT count(*)::integer AS total FROM candidate_enrolments WHERE examination_id=$1 AND active",
        [id],
      );
      if (count.total >= exam.candidate_capacity)
        throw new ConflictException(
          "The planned candidate capacity has been reached.",
        );
      await c.query(
        "INSERT INTO candidate_enrolments(examination_id,candidate_id,examination_number,assigned_by) VALUES($1,$2,$3,$4) ON CONFLICT(examination_id,candidate_id) DO UPDATE SET examination_number=excluded.examination_number,active=true,assigned_by=excluded.assigned_by,assigned_at=now()",
        [id, v.candidateId, v.examinationNumber, req.principal.id],
      );
      await this.audit(c, req, "CANDIDATE_ASSIGNED", id, v);
      return { ok: true };
    });
  }
  @Post("examinations/:id/examiners") async assign(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
  ) {
    requirePermission(req, "people:manage");
    const v = parse(assignSchema, body);
    return this.write(async (c) => {
      await this.draft(c, id);
      const {
        rows: [examiner],
      } = await c.query(
        "SELECT id,active FROM users WHERE id=$1 AND role='EXAMINER' FOR UPDATE",
        [v.examinerId],
      );
      if (!examiner) throw new NotFoundException("Examiner not found.");
      if (!examiner.active)
        throw new ConflictException("Examiner account is inactive.");
      if (
        (
          await c.query(
            "SELECT 1 FROM examiner_assignments WHERE examination_id=$1 AND examiner_id=$2 AND active",
            [id, v.examinerId],
          )
        ).rowCount
      )
        throw new ConflictException("Examiner is already assigned.");
      await c.query(
        "INSERT INTO examiner_assignments(examination_id,examiner_id,assigned_by) VALUES($1,$2,$3) ON CONFLICT(examination_id,examiner_id) DO UPDATE SET active=true,assigned_by=excluded.assigned_by,assigned_at=now()",
        [id, v.examinerId, req.principal.id],
      );
      await this.audit(c, req, "EXAMINER_ASSIGNED", id, v);
      return { ok: true };
    });
  }
  @Delete("examinations/:id/candidates/:personId") async unenrol(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("personId", new ParseUUIDPipe()) personId: string,
  ) {
    requirePermission(req, "people:manage");
    return this.write(async (c) => {
      await this.draft(c, id);
      const result = await c.query(
        "UPDATE candidate_enrolments SET active=false WHERE examination_id=$1 AND candidate_id=$2 AND active",
        [id, personId],
      );
      if (!result.rowCount)
        throw new NotFoundException("Active assignment not found.");
      await this.audit(c, req, "CANDIDATE_UNASSIGNED", id, {
        candidateId: personId,
      });
      return { ok: true };
    });
  }
  @Delete("examinations/:id/examiners/:personId") async unassign(
    @Req() req: AuthRequest,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("personId", new ParseUUIDPipe()) personId: string,
  ) {
    requirePermission(req, "people:manage");
    return this.write(async (c) => {
      await this.draft(c, id);
      const result = await c.query(
        "UPDATE examiner_assignments SET active=false WHERE examination_id=$1 AND examiner_id=$2 AND active",
        [id, personId],
      );
      if (!result.rowCount)
        throw new NotFoundException("Active assignment not found.");
      await c.query(
        "UPDATE station_examiner_assignments a SET active=false FROM stations s WHERE a.station_id=s.id AND s.examination_id=$1 AND a.examiner_id=$2 AND a.active",
        [id, personId],
      );
      await this.audit(c, req, "EXAMINER_UNASSIGNED", id, {
        examinerId: personId,
      });
      return { ok: true };
    });
  }
  @Get("examiner/examinations") async assigned(@Req() req: AuthRequest) {
    if (req.principal.role !== "EXAMINER") throw new ForbiddenException();
    return (
      await this.db.pool.query(
        `SELECT e.id,e.title,e.programme_code,e.academic_session,e.status FROM examiner_assignments a JOIN examinations e ON e.id=a.examination_id WHERE a.examiner_id=$1 AND a.active ORDER BY e.created_at DESC LIMIT 200`,
        [req.principal.id],
      )
    ).rows;
  }
}
@Module({ imports: [IdentityModule], controllers: [PeopleController] })
export class PeopleModule {}
