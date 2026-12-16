ALTER TABLE team_plans ADD COLUMN require_station_pairing boolean NOT NULL DEFAULT false;
ALTER TABLE team_plans ALTER COLUMN require_station_pairing SET DEFAULT true;
CREATE TABLE station_devices (
 id uuid PRIMARY KEY,
 plan_id uuid NOT NULL REFERENCES team_plans(id),
 position integer NOT NULL CHECK(position BETWEEN 1 AND 6),
 label text NOT NULL CHECK(length(label) BETWEEN 3 AND 120),
 version integer NOT NULL CHECK(version>0),
 active boolean NOT NULL DEFAULT true,
 claim_hash text UNIQUE,
 claim_expires_at timestamptz,
 token_hash text UNIQUE,
 paired_at timestamptz,
 expires_at timestamptz NOT NULL,
 UNIQUE(plan_id,position)
);
ALTER TABLE candidate_sessions ADD COLUMN station_device_id uuid REFERENCES station_devices(id);
ALTER TABLE candidate_sessions ADD COLUMN station_device_version integer;
ALTER TABLE candidate_sessions ADD CONSTRAINT session_device_binding CHECK((station_device_id IS NULL)=(station_device_version IS NULL));
CREATE FUNCTION protect_station_device() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Station device records cannot be deleted'; END IF;
 IF (NEW.id,NEW.plan_id,NEW.position) IS DISTINCT FROM (OLD.id,OLD.plan_id,OLD.position) THEN RAISE EXCEPTION 'Station device identity is immutable'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Station device version must increment'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER station_device_integrity BEFORE UPDATE OR DELETE ON station_devices FOR EACH ROW EXECUTE FUNCTION protect_station_device();
