-- Legacy written Question snapshots may contain JSON null rather than SQL NULL.
-- Such responses must never acquire an automatic score without a real key.
CREATE FUNCTION require_frozen_mcq_key() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE config jsonb; q jsonb;
BEGIN
 SELECT snapshot->'mcq' INTO config FROM candidate_station_attempts WHERE attempt_id=NEW.attempt_id AND position=NEW.position;
 IF jsonb_typeof(config) IS DISTINCT FROM 'object' OR config->>'correctOptionId' IS NULL OR config->>'correctOptionId' NOT IN ('A','B','C','D') OR mcq_maximum(config) IS NULL THEN
  RAISE EXCEPTION 'Automatic scores require a real frozen answer key';
 END IF;
 FOR q IN SELECT * FROM jsonb_array_elements(COALESCE(config->'additionalQuestions','[]'::jsonb)) LOOP
  IF q->>'correctOptionId' IS NULL OR q->>'correctOptionId' NOT IN ('A','B','C','D') OR q->>'maximumScore' IS NULL THEN RAISE EXCEPTION 'Every question requires a frozen answer key'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER question_auto_score_key_required BEFORE INSERT ON question_auto_scores FOR EACH ROW EXECUTE FUNCTION require_frozen_mcq_key();
