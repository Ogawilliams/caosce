import { LiveMonitorModule } from "./live-monitor";
import { StationDevicesModule } from "./station-devices";
import { TeamPlansModule } from "./team-plans";
import { EnrolmentImportModule } from "./enrolment-import";
import { CandidateImportModule } from "./candidate-import";
import { QuestionBankModule } from "./question-bank";
import "reflect-metadata";
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Module,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { Response } from "express";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { Database } from "./db";
import {
  AuthRequest,
  IdentityModule,
  requirePermission,
  SessionGuard,
} from "./access";
import { PeopleModule } from "./people";
import { StationsModule } from "./stations";
import { AssessmentsModule } from "./assessments";
import { ResultsModule } from "./results";
import { QuestionReviewsModule } from "./question-reviews";
import { DeliveryModule } from "./delivery";
import { createExamination } from "./examinations";
import { hashPassword, tokenHash, verifyPassword } from "./security";
const loginSchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .transform((v) => v.toLowerCase()),
    password: z.string().min(1).max(256),
  })
  .strict();
@Controller("api")
export class ApiController {
  private dummyHash = hashPassword(randomBytes(32).toString("hex"));
  constructor(@Inject(Database) private db: Database) {}
  @Get("health") async health() {
    await this.db.pool.query("SELECT 1");
    return { status: "ok" };
  }
  @Post("auth/login")
  @HttpCode(200)
  async login(
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success)
      throw new BadRequestException("Enter a username and password.");
    const { username, password } = parsed.data;
    const outcome = await this.db.transaction(async (c) => {
      // Row lock serializes concurrent failures for this account across API instances.
      await c.query(
        "INSERT INTO login_attempts(key) VALUES($1) ON CONFLICT DO NOTHING",
        [username],
      );
      const {
        rows: [attempt],
      } = await c.query(
        "SELECT * FROM login_attempts WHERE key=$1 FOR UPDATE",
        [username],
      );
      const recent =
        Date.now() - new Date(attempt.window_start).getTime() < 900000;
      if (recent && attempt.failures >= 5) return { blocked: true };
      const {
        rows: [user],
      } = await c.query("SELECT * FROM users WHERE username=$1 FOR UPDATE", [
        username,
      ]);
      const valid = await verifyPassword(
        password,
        user?.password_hash ?? (await this.dummyHash),
      );
      if (
        !valid ||
        !user?.active ||
        !["SUPER_ADMIN", "EXAM_ADMIN", "EXAMINER"].includes(user.role)
      ) {
        await c.query(
          `UPDATE login_attempts SET failures=$2,window_start=CASE WHEN $3 THEN window_start ELSE now() END WHERE key=$1`,
          [username, recent ? attempt.failures + 1 : 1, recent],
        );
        return { invalid: true };
      }
      await c.query("DELETE FROM login_attempts WHERE key=$1", [username]);
      const token = randomBytes(32).toString("hex");
      await c.query(
        `INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '8 hours')`,
        [tokenHash(token), user.id],
      );
      await c.query(
        "INSERT INTO audit_events(id,actor_id,action) VALUES($1,$2,$3)",
        [randomUUID(), user.id, "AUTH_LOGIN"],
      );
      return { token };
    });
    if (!outcome.token)
      throw new UnauthorizedException(
        "Sign-in failed or temporarily locked. Try again later.",
      );
    res.cookie("caosce_session", outcome.token, {
      httpOnly: true,
      secure: process.env.COOKIE_SECURE === "true",
      sameSite: "strict",
      path: "/api",
      maxAge: 28800000,
    });
    res.setHeader("Cache-Control", "no-store");
    return { ok: true };
  }
  @Get("auth/me")
  @UseGuards(SessionGuard)
  me(@Req() req: AuthRequest) {
    return req.principal;
  }
  @Post("auth/logout")
  @HttpCode(200)
  @UseGuards(SessionGuard)
  async logout(
    @Req() req: AuthRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.db.pool.query("DELETE FROM sessions WHERE token_hash=$1", [
      tokenHash(req.cookies.caosce_session),
    ]);
    res.clearCookie("caosce_session", { path: "/api" });
    return { ok: true };
  }
  @Get("programmes")
  @UseGuards(SessionGuard)
  async programmes(@Req() req: AuthRequest) {
    requirePermission(req, "exam:read");
    return (await this.db.pool.query("SELECT * FROM programmes ORDER BY name"))
      .rows;
  }
  @Get("examinations")
  @UseGuards(SessionGuard)
  async list(@Req() req: AuthRequest) {
    requirePermission(req, "exam:read");
    return (
      await this.db.pool.query(
        "SELECT id,title,programme_code,academic_session,marking_mode,candidate_capacity,device_policy,navigation_policy,status,version,created_at FROM examinations ORDER BY created_at DESC LIMIT 200",
      )
    ).rows;
  }
  @Post("examinations")
  @UseGuards(SessionGuard)
  async create(@Req() req: AuthRequest, @Body() body: unknown) {
    requirePermission(req, "exam:create");
    const parsed = createExamination.safeParse(body);
    if (!parsed.success)
      throw new BadRequestException(
        parsed.error.issues
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join("; "),
      );
    const v = parsed.data;
    return this.db.transaction(async (c) => {
      const id = randomUUID();
      const { rows } = await c.query(
        `INSERT INTO examinations(id,title,programme_code,academic_session,marking_mode,candidate_capacity,device_policy,navigation_policy,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
        [
          id,
          v.title,
          v.programmeCode,
          v.academicSession,
          v.markingMode,
          v.candidateCapacity,
          v.devicePolicy,
          v.navigationPolicy,
          req.principal.id,
        ],
      );
      await c.query(
        "INSERT INTO audit_events(id,actor_id,action,entity_id,details) VALUES($1,$2,$3,$4,$5)",
        [randomUUID(), req.principal.id, "EXAM_CREATED", id, JSON.stringify(v)],
      );
      return rows[0];
    });
  }
  @Get("audit")
  @UseGuards(SessionGuard)
  async audit(@Req() req: AuthRequest) {
    requirePermission(req, "audit:read");
    return (
      await this.db.pool.query(
        "SELECT * FROM audit_events ORDER BY created_at DESC LIMIT 200",
      )
    ).rows;
  }
}
@Module({
  imports: [
    IdentityModule,
    PeopleModule,
    StationsModule,
    AssessmentsModule,
    DeliveryModule,
    TeamPlansModule,
    StationDevicesModule,
    LiveMonitorModule,
    QuestionReviewsModule,
    ResultsModule,
    QuestionBankModule,
    CandidateImportModule,
    EnrolmentImportModule,
  ],
  controllers: [ApiController],
})
export class AppModule {}
