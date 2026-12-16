ALTER TABLE stations ADD COLUMN result_weight integer NOT NULL DEFAULT 1 CHECK(result_weight BETWEEN 1 AND 10000);
UPDATE stations SET result_weight=weight WHERE station_type='ASSESSED';
CREATE TABLE result_sheet_settings (
 examination_id uuid PRIMARY KEY REFERENCES examinations(id),version integer NOT NULL CHECK(version>0),
 document jsonb NOT NULL,updated_by uuid NOT NULL REFERENCES users(id),updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE result_sheet_revisions (
 examination_id uuid NOT NULL REFERENCES examinations(id),version integer NOT NULL,
 document jsonb NOT NULL,actor_id uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(examination_id,version)
);
CREATE TRIGGER result_sheet_revisions_append_only BEFORE UPDATE OR DELETE ON result_sheet_revisions FOR EACH ROW EXECUTE FUNCTION deny_audit_mutation();
