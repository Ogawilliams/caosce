-- Provisional staff reviews are separate from official procedure checklist assessments.
CREATE TABLE question_reviews (
 id uuid PRIMARY KEY,
 attempt_id uuid NOT NULL,
 position integer NOT NULL,
 version integer NOT NULL CHECK(version>0),
 actor_id uuid NOT NULL REFERENCES users(id),
 operation_id uuid NOT NULL,
 request_hash text NOT NULL,
 proposed_score integer NOT NULL CHECK(proposed_score>=0),
 maximum_score integer NOT NULL CHECK(maximum_score BETWEEN 1 AND 1000),
 feedback text NOT NULL CHECK(length(feedback) BETWEEN 3 AND 4000),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(proposed_score<=maximum_score),
 FOREIGN KEY(attempt_id,position) REFERENCES candidate_station_attempts(attempt_id,position),
 UNIQUE(attempt_id,position,version),
 UNIQUE(actor_id,operation_id)
);
CREATE TRIGGER question_reviews_append_only BEFORE UPDATE OR DELETE ON question_reviews
 FOR EACH ROW EXECUTE FUNCTION deny_audit_mutation();
CREATE FUNCTION validate_question_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM candidate_station_attempts sa
  WHERE sa.attempt_id=NEW.attempt_id AND sa.position=NEW.position
  AND sa.snapshot->>'stationType'='QUESTION' AND sa.finished_at IS NOT NULL
  AND sa.outcome IN ('COMPLETED','TIMEOUT')) THEN
  RAISE EXCEPTION 'Only finalized Question answers accept reviews';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER question_review_eligibility BEFORE INSERT ON question_reviews
 FOR EACH ROW EXECUTE FUNCTION validate_question_review();
