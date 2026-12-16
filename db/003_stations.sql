CREATE TABLE stations (
 id uuid PRIMARY KEY,
 examination_id uuid NOT NULL REFERENCES examinations(id),
 code text NOT NULL CHECK(code=upper(code)),
 name text NOT NULL CHECK(length(name) BETWEEN 2 AND 160),
 station_type text NOT NULL CHECK(station_type IN ('ASSESSED','REST')),
 position integer NOT NULL CHECK(position BETWEEN 1 AND 1000),
 duration_seconds integer NOT NULL CHECK(duration_seconds BETWEEN 30 AND 7200),
 candidate_instructions text NOT NULL DEFAULT '',
 examiner_instructions text NOT NULL DEFAULT '',
 competencies text NOT NULL DEFAULT '',
 weight integer NOT NULL CHECK(weight BETWEEN 0 AND 10000),
 active boolean NOT NULL DEFAULT true,
 version integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(examination_id,code),
 CHECK((station_type='REST' AND weight=0) OR (station_type='ASSESSED' AND weight>0))
);
CREATE UNIQUE INDEX station_active_position ON stations(examination_id,position) WHERE active;
CREATE TABLE station_criteria (
 id uuid PRIMARY KEY,
 station_id uuid NOT NULL REFERENCES stations(id),
 position integer NOT NULL CHECK(position>0),
 label text NOT NULL CHECK(length(label) BETWEEN 2 AND 500),
 kind text NOT NULL CHECK(kind IN ('BINARY','RATING')),
 max_score integer NOT NULL CHECK(max_score BETWEEN 1 AND 1000),
 weight integer NOT NULL CHECK(weight BETWEEN 1 AND 10000),
 critical_fail boolean NOT NULL DEFAULT false,
 critical_threshold integer NOT NULL DEFAULT 0 CHECK(critical_threshold>=0),
 CHECK(critical_threshold<max_score),
 CHECK(kind<>'BINARY' OR max_score=1),
 UNIQUE(station_id,position)
);
CREATE TABLE station_revisions (
 station_id uuid NOT NULL REFERENCES stations(id),
 version integer NOT NULL,
 document jsonb NOT NULL,
 actor_id uuid NOT NULL REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(station_id,version)
);
CREATE TRIGGER station_revisions_append_only BEFORE UPDATE OR DELETE ON station_revisions FOR EACH ROW EXECUTE FUNCTION deny_audit_mutation();
CREATE TABLE station_examiner_assignments (
 station_id uuid NOT NULL REFERENCES stations(id),
 examiner_id uuid NOT NULL REFERENCES users(id),
 active boolean NOT NULL DEFAULT true,
 assigned_by uuid NOT NULL REFERENCES users(id),
 assigned_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(station_id,examiner_id)
);
CREATE INDEX station_allocations_examiner ON station_examiner_assignments(examiner_id) WHERE active;
