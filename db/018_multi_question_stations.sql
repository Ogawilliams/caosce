CREATE FUNCTION mcq_maximum(config jsonb) RETURNS integer LANGUAGE sql IMMUTABLE STRICT AS $$
 SELECT (config->>'maximumScore')::integer + COALESCE((SELECT sum((q->>'maximumScore')::integer) FROM jsonb_array_elements(COALESCE(config->'additionalQuestions','[]'::jsonb)) q),0)::integer
$$;
ALTER TABLE question_auto_scores DROP CONSTRAINT question_auto_scores_algorithm_check;
ALTER TABLE question_auto_scores ADD CONSTRAINT question_auto_scores_algorithm_check CHECK(algorithm IN ('MCQ_EXACT_V1','MCQ_SET_V2'));
CREATE OR REPLACE FUNCTION validate_question_auto_score() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source candidate_station_attempts%ROWTYPE; config jsonb; answers jsonb; q jsonb; expected integer:=0; valid_ids text[]:=ARRAY['Q1']; answer_id text;
BEGIN
 SELECT * INTO source FROM candidate_station_attempts WHERE attempt_id=NEW.attempt_id AND position=NEW.position;
 IF source.finished_at IS NULL OR source.outcome NOT IN ('COMPLETED','TIMEOUT') OR source.snapshot->>'stationType'<>'QUESTION' OR source.snapshot->'mcq' IS NULL THEN RAISE EXCEPTION 'Automatic scores require a finalized keyed Question answer'; END IF;
 config:=source.snapshot->'mcq';
 IF jsonb_array_length(COALESCE(config->'additionalQuestions','[]'::jsonb))=0 THEN
  IF NEW.algorithm<>'MCQ_EXACT_V1' THEN RAISE EXCEPTION 'Incorrect scoring algorithm'; END IF;
  expected:=CASE WHEN source.response=config->>'correctOptionId' THEN (config->>'maximumScore')::integer ELSE 0 END;
 ELSE
  IF NEW.algorithm<>'MCQ_SET_V2' THEN RAISE EXCEPTION 'Incorrect scoring algorithm'; END IF;
  answers:=CASE WHEN source.response='' THEN '{}'::jsonb ELSE source.response::jsonb END;
  IF jsonb_typeof(answers)<>'object' THEN RAISE EXCEPTION 'Answer set must be an object'; END IF;
  IF answers->>'Q1'=config->>'correctOptionId' THEN expected:=(config->>'maximumScore')::integer; END IF;
  FOR q IN SELECT * FROM jsonb_array_elements(config->'additionalQuestions') LOOP
   valid_ids:=array_append(valid_ids,q->>'id');
   IF answers->>(q->>'id')=q->>'correctOptionId' THEN expected:=expected+(q->>'maximumScore')::integer; END IF;
  END LOOP;
  FOR answer_id IN SELECT jsonb_object_keys(answers) LOOP
   IF NOT answer_id=ANY(valid_ids) OR (answers->>answer_id) NOT IN ('','A','B','C','D') THEN RAISE EXCEPTION 'Unknown question or answer'; END IF;
  END LOOP;
 END IF;
 IF NEW.maximum_score<>mcq_maximum(config) OR NEW.score<>expected THEN RAISE EXCEPTION 'Automatic score must match the frozen answer key'; END IF;
 RETURN NEW;
END $$;
