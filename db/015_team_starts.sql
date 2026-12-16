ALTER TABLE candidate_attempts ADD COLUMN team_plan_id uuid REFERENCES team_plans(id);
CREATE INDEX candidate_attempt_team ON candidate_attempts(team_plan_id);
CREATE TABLE team_runs (
 plan_id uuid PRIMARY KEY REFERENCES team_plans(id),
 operation_id uuid NOT NULL UNIQUE,
 request_hash text NOT NULL,
 actor_id uuid NOT NULL REFERENCES users(id),
 started_at timestamptz NOT NULL,
 first_deadline timestamptz NOT NULL,
 response jsonb NOT NULL
);
CREATE TRIGGER team_run_append_only BEFORE UPDATE OR DELETE ON team_runs FOR EACH ROW EXECUTE FUNCTION deny_audit_mutation();
CREATE OR REPLACE FUNCTION protect_candidate_attempt() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Candidate attempt history cannot be deleted'; END IF;
 IF OLD.phase IN ('FINISHED','CANCELLED') THEN RAISE EXCEPTION 'Finished candidate attempts are immutable'; END IF;
 IF (NEW.id,NEW.examination_id,NEW.candidate_id,NEW.candidate_snapshot,NEW.created_at,NEW.team_plan_id) IS DISTINCT FROM (OLD.id,OLD.examination_id,OLD.candidate_id,OLD.candidate_snapshot,OLD.created_at,OLD.team_plan_id) THEN RAISE EXCEPTION 'Candidate attempt identity and snapshot are immutable'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Candidate attempt version must increment'; END IF;
 RETURN NEW;
END $$;
