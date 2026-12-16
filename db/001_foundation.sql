CREATE TABLE programmes (code text PRIMARY KEY CHECK (code IN ('NURSING','MIDWIFERY')), name text NOT NULL);
INSERT INTO programmes VALUES ('NURSING','Nursing'),('MIDWIFERY','Midwifery');
CREATE TABLE users (
 id uuid PRIMARY KEY, username text NOT NULL UNIQUE CHECK(username=lower(username)),
 display_name text NOT NULL, password_hash text NOT NULL,
 role text NOT NULL CHECK(role IN ('SUPER_ADMIN','EXAM_ADMIN','EXAMINER','CANDIDATE')),
 active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sessions (
 token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id),
 expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE login_attempts (key text PRIMARY KEY, failures integer NOT NULL DEFAULT 0, window_start timestamptz NOT NULL DEFAULT now());
CREATE TABLE examinations (
 id uuid PRIMARY KEY, title text NOT NULL CHECK(length(title) BETWEEN 3 AND 160),
 programme_code text NOT NULL REFERENCES programmes(code), academic_session text NOT NULL,
 marking_mode text NOT NULL CHECK(marking_mode IN ('SINGLE','DUAL')),
 candidate_capacity integer NOT NULL CHECK(candidate_capacity BETWEEN 1 AND 5000),
 device_policy text NOT NULL CHECK(device_policy IN ('MANAGED_ONLY','INVIGILATOR_APPROVED')),
 navigation_policy text NOT NULL CHECK(navigation_policy IN ('SEQUENTIAL','FREE_WITHIN_STATION')),
 status text NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','SCHEDULED','ACTIVE','PAUSED','COMPLETED','APPROVED','PUBLISHED','ARCHIVED')),
 version integer NOT NULL DEFAULT 1, created_by uuid NOT NULL REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX examinations_programme_created ON examinations(programme_code,created_at DESC);
CREATE TABLE audit_events (
 id uuid PRIMARY KEY, actor_id uuid REFERENCES users(id), action text NOT NULL,
 entity_id uuid, details jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
-- Deployment must use a separate non-owner application role; no UPDATE/DELETE grant on audit_events.
CREATE FUNCTION deny_audit_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Audit records are append-only'; END $$;
CREATE TRIGGER audit_append_only BEFORE UPDATE OR DELETE ON audit_events FOR EACH ROW EXECUTE FUNCTION deny_audit_mutation();
