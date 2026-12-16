CREATE TABLE candidate_imports (
 id uuid PRIMARY KEY,actor_id uuid NOT NULL REFERENCES users(id),request_hash text NOT NULL,
 receipt jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TRIGGER candidate_imports_append_only BEFORE UPDATE OR DELETE ON candidate_imports FOR EACH ROW EXECUTE FUNCTION deny_audit_mutation();
