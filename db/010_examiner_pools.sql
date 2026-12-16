-- Existing submissions remain immutable. New records enforce one final grading.
ALTER TABLE assessments ADD COLUMN enforce_single_marker boolean NOT NULL DEFAULT false;
ALTER TABLE assessments ALTER COLUMN enforce_single_marker SET DEFAULT true;
CREATE UNIQUE INDEX assessment_one_final_per_station_candidate ON assessments(station_id,candidate_id)
 WHERE status='SUBMITTED' AND enforce_single_marker;
CREATE FUNCTION enforce_one_station_grading() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status='SUBMITTED' THEN
  PERFORM pg_advisory_xact_lock(hashtextextended('assessment:'||NEW.station_id::text||':'||NEW.candidate_id::text,0));
  IF EXISTS(SELECT 1 FROM assessments a WHERE a.station_id=NEW.station_id AND a.candidate_id=NEW.candidate_id AND a.status='SUBMITTED' AND a.id<>NEW.id) THEN
   RAISE EXCEPTION 'Student already graded at this Procedure station';
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER assessment_one_marker BEFORE INSERT OR UPDATE ON assessments FOR EACH ROW EXECUTE FUNCTION enforce_one_station_grading();
