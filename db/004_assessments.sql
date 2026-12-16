ALTER TABLE examinations ADD COLUMN marking_opened_at timestamptz;
ALTER TABLE examinations ADD COLUMN marking_closed_at timestamptz;
ALTER TABLE examinations ADD COLUMN allow_examiner_comments boolean NOT NULL DEFAULT true;
ALTER TABLE stations ADD CONSTRAINT station_id_exam_key UNIQUE(id,examination_id);
CREATE TABLE assessments (
 id uuid PRIMARY KEY,
 examination_id uuid NOT NULL REFERENCES examinations(id),
 station_id uuid NOT NULL,
 candidate_id uuid NOT NULL,
 examiner_id uuid NOT NULL REFERENCES users(id),
 station_version integer NOT NULL,
 checklist_snapshot jsonb NOT NULL,
 candidate_snapshot jsonb NOT NULL,
 scores jsonb NOT NULL CHECK(jsonb_typeof(scores)='array'),
 comment text NOT NULL DEFAULT '' CHECK(length(comment)<=2000),
 status text NOT NULL CHECK(status IN ('DRAFT','SUBMITTED')),
 version integer NOT NULL CHECK(version>0),
 calculation jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 submitted_at timestamptz,
 UNIQUE(station_id,candidate_id,examiner_id),
 FOREIGN KEY(station_id,examination_id) REFERENCES stations(id,examination_id),
 FOREIGN KEY(examination_id,candidate_id) REFERENCES candidate_enrolments(examination_id,candidate_id),
 FOREIGN KEY(examination_id,examiner_id) REFERENCES examiner_assignments(examination_id,examiner_id),
 FOREIGN KEY(station_id,examiner_id) REFERENCES station_examiner_assignments(station_id,examiner_id),
 FOREIGN KEY(station_id,station_version) REFERENCES station_revisions(station_id,version),
 CHECK((status='DRAFT' AND calculation IS NULL AND submitted_at IS NULL) OR (status='SUBMITTED' AND calculation IS NOT NULL AND submitted_at IS NOT NULL))
);
CREATE INDEX assessments_exam_status ON assessments(examination_id,status);
CREATE FUNCTION protect_assessment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Assessment history cannot be deleted'; END IF;
 IF OLD.status='SUBMITTED' THEN RAISE EXCEPTION 'Submitted assessments are immutable'; END IF;
 IF (NEW.id,NEW.examination_id,NEW.station_id,NEW.candidate_id,NEW.examiner_id,NEW.station_version,NEW.checklist_snapshot,NEW.candidate_snapshot,NEW.created_at)
 IS DISTINCT FROM (OLD.id,OLD.examination_id,OLD.station_id,OLD.candidate_id,OLD.examiner_id,OLD.station_version,OLD.checklist_snapshot,OLD.candidate_snapshot,OLD.created_at)
 THEN RAISE EXCEPTION 'Assessment identity and snapshots are immutable'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Assessment version must increment'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER assessment_integrity BEFORE UPDATE OR DELETE ON assessments FOR EACH ROW EXECUTE FUNCTION protect_assessment();
CREATE TABLE marking_operations (
 actor_id uuid NOT NULL REFERENCES users(id),
 operation_id uuid NOT NULL,
 request_hash text NOT NULL,
 response jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(actor_id,operation_id)
);
CREATE TRIGGER marking_operations_append_only BEFORE UPDATE OR DELETE ON marking_operations FOR EACH ROW EXECUTE FUNCTION deny_audit_mutation();
