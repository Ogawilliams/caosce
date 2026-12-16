CREATE TABLE candidates (
 id uuid PRIMARY KEY,
 full_name text NOT NULL CHECK(length(full_name) BETWEEN 2 AND 160),
 matric_number text NOT NULL UNIQUE CHECK(matric_number=upper(matric_number)),
 programme_code text NOT NULL REFERENCES programmes(code),
 level text NOT NULL, academic_session text NOT NULL,
 active boolean NOT NULL DEFAULT true,
 version integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE candidate_enrolments (
 examination_id uuid NOT NULL REFERENCES examinations(id),
 candidate_id uuid NOT NULL REFERENCES candidates(id),
 examination_number text NOT NULL CHECK(examination_number=upper(examination_number)),
 active boolean NOT NULL DEFAULT true,
 assigned_by uuid NOT NULL REFERENCES users(id),
 assigned_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(examination_id,candidate_id),
 UNIQUE(examination_id,examination_number)
);
CREATE TABLE examiner_assignments (
 examination_id uuid NOT NULL REFERENCES examinations(id),
 examiner_id uuid NOT NULL REFERENCES users(id),
 active boolean NOT NULL DEFAULT true,
 assigned_by uuid NOT NULL REFERENCES users(id),
 assigned_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(examination_id,examiner_id)
);
CREATE INDEX candidate_enrolments_candidate ON candidate_enrolments(candidate_id);
CREATE INDEX examiner_assignments_examiner ON examiner_assignments(examiner_id);
