CREATE TABLE candidate_admissions (
 examination_id uuid NOT NULL,
 candidate_id uuid NOT NULL,
 code_hash text NOT NULL,
 active boolean NOT NULL DEFAULT true,
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 expires_at timestamptz NOT NULL,
 verified_by uuid NOT NULL REFERENCES users(id),
 device_reference text NOT NULL CHECK(length(device_reference) BETWEEN 3 AND 120),
 device_policy text NOT NULL CHECK(device_policy IN ('MANAGED_ONLY','INVIGILATOR_APPROVED')),
 reason text NOT NULL CHECK(length(reason) BETWEEN 3 AND 500),
 issued_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(examination_id,candidate_id),
 FOREIGN KEY(examination_id,candidate_id) REFERENCES candidate_enrolments(examination_id,candidate_id)
);
CREATE TABLE candidate_sessions (
 token_hash text PRIMARY KEY,
 examination_id uuid NOT NULL,
 candidate_id uuid NOT NULL,
 expires_at timestamptz NOT NULL,
 UNIQUE(examination_id,candidate_id),
 FOREIGN KEY(examination_id,candidate_id) REFERENCES candidate_admissions(examination_id,candidate_id)
);
CREATE TABLE candidate_attempts (
 id uuid PRIMARY KEY,
 examination_id uuid NOT NULL,
 candidate_id uuid NOT NULL,
 candidate_snapshot jsonb NOT NULL,
 phase text NOT NULL DEFAULT 'READY' CHECK(phase IN ('READY','RUNNING','PAUSED','FINISHED','CANCELLED')),
 current_position integer NOT NULL DEFAULT 1 CHECK(current_position>0),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 deadline timestamptz,
 remaining_ms bigint NOT NULL DEFAULT 0 CHECK(remaining_ms>=0),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,examination_id),
 UNIQUE(examination_id,candidate_id),
 FOREIGN KEY(examination_id,candidate_id) REFERENCES candidate_enrolments(examination_id,candidate_id),
 CHECK((phase='RUNNING' AND deadline IS NOT NULL AND remaining_ms=0) OR (phase='PAUSED' AND deadline IS NULL AND remaining_ms>0) OR (phase IN ('READY','FINISHED','CANCELLED') AND deadline IS NULL AND remaining_ms=0))
);
CREATE TABLE candidate_station_attempts (
 attempt_id uuid NOT NULL REFERENCES candidate_attempts(id),
 examination_id uuid NOT NULL,
 position integer NOT NULL CHECK(position>0),
 station_id uuid NOT NULL,
 station_version integer NOT NULL,
 snapshot jsonb NOT NULL,
 response text NOT NULL DEFAULT '' CHECK(length(response)<=8000),
 finished_at timestamptz,
 outcome text CHECK(outcome IN ('COMPLETED','TIMEOUT','CANCELLED')),
 PRIMARY KEY(attempt_id,position),
 FOREIGN KEY(attempt_id,examination_id) REFERENCES candidate_attempts(id,examination_id),
 FOREIGN KEY(station_id,examination_id) REFERENCES stations(id,examination_id),
 FOREIGN KEY(station_id,station_version) REFERENCES station_revisions(station_id,version),
 CHECK((finished_at IS NULL AND outcome IS NULL) OR (finished_at IS NOT NULL AND outcome IS NOT NULL))
);
CREATE TABLE candidate_operations (
 actor_key text NOT NULL,
 operation_id uuid NOT NULL,
 request_hash text NOT NULL,
 response jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(actor_key,operation_id)
);
CREATE TRIGGER candidate_operations_append_only BEFORE UPDATE OR DELETE ON candidate_operations FOR EACH ROW EXECUTE FUNCTION deny_audit_mutation();
CREATE FUNCTION protect_candidate_attempt() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Candidate attempt history cannot be deleted'; END IF;
 IF OLD.phase IN ('FINISHED','CANCELLED') THEN RAISE EXCEPTION 'Finished candidate attempts are immutable'; END IF;
 IF (NEW.id,NEW.examination_id,NEW.candidate_id,NEW.candidate_snapshot,NEW.created_at) IS DISTINCT FROM (OLD.id,OLD.examination_id,OLD.candidate_id,OLD.candidate_snapshot,OLD.created_at) THEN RAISE EXCEPTION 'Candidate attempt identity and snapshot are immutable'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Candidate attempt version must increment'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER candidate_attempt_integrity BEFORE UPDATE OR DELETE ON candidate_attempts FOR EACH ROW EXECUTE FUNCTION protect_candidate_attempt();
CREATE FUNCTION protect_candidate_station_attempt() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Candidate station history cannot be deleted'; END IF;
 IF OLD.finished_at IS NOT NULL THEN RAISE EXCEPTION 'Finished candidate station responses are immutable'; END IF;
 IF (NEW.attempt_id,NEW.examination_id,NEW.position,NEW.station_id,NEW.station_version,NEW.snapshot) IS DISTINCT FROM (OLD.attempt_id,OLD.examination_id,OLD.position,OLD.station_id,OLD.station_version,OLD.snapshot) THEN RAISE EXCEPTION 'Candidate station snapshot is immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER candidate_station_integrity BEFORE UPDATE OR DELETE ON candidate_station_attempts FOR EACH ROW EXECUTE FUNCTION protect_candidate_station_attempt();
CREATE INDEX candidate_attempt_exam_phase ON candidate_attempts(examination_id,phase);
CREATE INDEX candidate_session_expiry ON candidate_sessions(expires_at);
