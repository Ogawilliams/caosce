CREATE TABLE team_plans (
 id uuid PRIMARY KEY,
 examination_id uuid NOT NULL REFERENCES examinations(id),
 name text NOT NULL CHECK(length(name) BETWEEN 2 AND 100),
 members jsonb NOT NULL CHECK(jsonb_typeof(members)='array' AND jsonb_array_length(members) BETWEEN 1 AND 6),
 active boolean NOT NULL DEFAULT true,
 version integer NOT NULL CHECK(version>0),
 created_by uuid NOT NULL REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX team_plan_active_name ON team_plans(examination_id,lower(name)) WHERE active;
CREATE INDEX team_plan_exam ON team_plans(examination_id);
CREATE FUNCTION protect_team_plan() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Team plans must be archived, not deleted'; END IF;
 IF (NEW.id,NEW.examination_id,NEW.created_by,NEW.created_at) IS DISTINCT FROM (OLD.id,OLD.examination_id,OLD.created_by,OLD.created_at) THEN RAISE EXCEPTION 'Team plan identity is immutable'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Team plan version must increment'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER team_plan_integrity BEFORE UPDATE OR DELETE ON team_plans FOR EACH ROW EXECUTE FUNCTION protect_team_plan();
