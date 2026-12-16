CREATE TABLE question_bank (
 id uuid PRIMARY KEY,code text NOT NULL UNIQUE CHECK(code=upper(code)),
 programme_code text NOT NULL REFERENCES programmes(code),document jsonb NOT NULL CHECK(jsonb_typeof(document)='object'),
 active boolean NOT NULL DEFAULT true,version integer NOT NULL DEFAULT 1 CHECK(version>0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE question_bank_revisions (
 question_id uuid NOT NULL REFERENCES question_bank(id),version integer NOT NULL,document jsonb NOT NULL,
 actor_id uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(question_id,version)
);
CREATE TRIGGER question_bank_revisions_append_only BEFORE UPDATE OR DELETE ON question_bank_revisions FOR EACH ROW EXECUTE FUNCTION deny_audit_mutation();
CREATE INDEX question_bank_programme_active ON question_bank(programme_code,active);
ALTER TABLE stations ADD COLUMN question_bank_id uuid;
ALTER TABLE stations ADD COLUMN question_bank_version integer;
ALTER TABLE stations ADD CONSTRAINT station_question_bank_revision FOREIGN KEY(question_bank_id,question_bank_version) REFERENCES question_bank_revisions(question_id,version);
ALTER TABLE stations ADD CONSTRAINT station_question_bank_pair CHECK((question_bank_id IS NULL)=(question_bank_version IS NULL));
