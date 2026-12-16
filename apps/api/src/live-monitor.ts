import { browserPairingEnabled } from "./station-policy";
import {
  Controller,
  Get,
  Inject,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  AuthRequest,
  IdentityModule,
  requirePermission,
  SessionGuard,
} from "./access";
import { Database } from "./db";
@Controller("api/examinations")
@UseGuards(SessionGuard)
export class LiveMonitorController {
  constructor(@Inject(Database) private db: Database) {}
  @Get(":id/live-monitor")
  async read(@Param("id", ParseUUIDPipe) id: string, @Req() req: AuthRequest) {
    requirePermission(req, "exam:control");
    return this.db.transaction(async (c) => {
      await c.query(
        "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY",
      );
      const {
        rows: [exam],
      } = await c.query(
        "SELECT id,title,status,clock_timestamp() AS observed_at FROM examinations WHERE id=$1",
        [id],
      );
      if (!exam) throw new NotFoundException();
      const { rows } = await c.query(
        `SELECT ce.candidate_id,ce.examination_number,u.full_name,
        a.id AS attempt_id,a.phase,a.current_position AS visit,a.deadline,
        CASE WHEN a.phase IN ('READY','RUNNING') THEN COALESCE((sa.snapshot->>'actualPosition')::integer,sa.position) END AS station_position,
        CASE WHEN a.phase IN ('READY','RUNNING') THEN sa.snapshot->>'stationType' END AS station_type,
        tp.name AS team_name,${browserPairingEnabled() ? "COALESCE(tp.require_station_pairing,false)" : "false"} AS pairing_required,
        (SELECT count(*)::integer FROM candidate_station_attempts f WHERE f.attempt_id=a.id AND f.finished_at IS NOT NULL) AS completed,
        EXISTS(SELECT 1 FROM candidate_sessions cs WHERE cs.examination_id=a.examination_id AND cs.candidate_id=a.candidate_id AND cs.expires_at>now()) AS signed_in,
        EXISTS(SELECT 1 FROM candidate_sessions cs JOIN station_devices d ON d.id=cs.station_device_id AND d.version=cs.station_device_version
          WHERE cs.examination_id=a.examination_id AND cs.candidate_id=a.candidate_id AND cs.expires_at>now() AND d.active AND d.token_hash IS NOT NULL AND d.expires_at>now()
          AND d.plan_id=a.team_plan_id AND d.position=COALESCE((sa.snapshot->>'actualPosition')::integer,sa.position)) AS correct_pairing,
        (a.phase='RUNNING' AND a.deadline<=clock_timestamp()) AS overdue
        FROM candidate_enrolments ce JOIN candidates u ON u.id=ce.candidate_id
        LEFT JOIN candidate_attempts a ON a.examination_id=ce.examination_id AND a.candidate_id=ce.candidate_id
        LEFT JOIN candidate_station_attempts sa ON sa.attempt_id=a.id AND sa.position=a.current_position
        LEFT JOIN team_plans tp ON tp.id=a.team_plan_id
        WHERE ce.examination_id=$1 AND ce.active ORDER BY ce.examination_number`,
        [id],
      );
      return { examination: exam, candidates: rows };
    });
  }
}
@Module({ imports: [IdentityModule], controllers: [LiveMonitorController] })
export class LiveMonitorModule {}
