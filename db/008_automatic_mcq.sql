ALTER TABLE stations ADD COLUMN mcq jsonb;
ALTER TABLE stations ADD CONSTRAINT station_mcq_type CHECK(mcq IS NULL OR (station_type='QUESTION' AND jsonb_typeof(mcq)='object'));
CREATE TABLE question_auto_scores (
 attempt_id uuid NOT NULL, position integer NOT NULL,
 score integer NOT NULL CHECK(score>=0),maximum_score integer NOT NULL CHECK(maximum_score BETWEEN 1 AND 1000),
 algorithm text NOT NULL CHECK(algorithm='MCQ_EXACT_V1'),created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(attempt_id,position),FOREIGN KEY(attempt_id,position) REFERENCES candidate_station_attempts(attempt_id,position),
 CHECK(score<=maximum_score)
);
CREATE TRIGGER question_auto_scores_append_only BEFORE UPDATE OR DELETE ON question_auto_scores FOR EACH ROW EXECUTE FUNCTION deny_audit_mutation();
CREATE FUNCTION validate_question_auto_score() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source candidate_station_attempts%ROWTYPE;
BEGIN
 SELECT * INTO source FROM candidate_station_attempts WHERE attempt_id=NEW.attempt_id AND position=NEW.position;
 IF source.finished_at IS NULL OR source.outcome NOT IN ('COMPLETED','TIMEOUT') OR source.snapshot->>'stationType'<>'QUESTION' OR source.snapshot->'mcq' IS NULL THEN RAISE EXCEPTION 'Automatic scores require a finalized keyed Question answer'; END IF;
 IF NEW.maximum_score<>(source.snapshot->'mcq'->>'maximumScore')::integer OR NEW.score<>(CASE WHEN source.response=source.snapshot->'mcq'->>'correctOptionId' THEN NEW.maximum_score ELSE 0 END) THEN RAISE EXCEPTION 'Automatic score must match the frozen answer key'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER question_auto_score_valid BEFORE INSERT ON question_auto_scores FOR EACH ROW EXECUTE FUNCTION validate_question_auto_score();
