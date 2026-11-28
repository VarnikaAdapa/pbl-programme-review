-- PBL programme review: database schema (PostgreSQL / Supabase).
-- Run by `npm run seed`, which drops and recreates these tables, then loads data/.

DROP TABLE IF EXISTS evidence_assets, grant_milestones, grant_monthly_reports, grant_finance,
  grant_districts, grants, school_monthly_responses, schools CASCADE;

-- ---------- Primary PBL data ----------

-- One row per school. A school's district and block never change across months.
CREATE TABLE schools (
  school_code  TEXT PRIMARY KEY,          -- e.g. SYN-264-AAKD
  school_name  TEXT NOT NULL,
  district     TEXT NOT NULL,
  block        TEXT NOT NULL              -- e.g. "District A - Block 001"
);
CREATE INDEX schools_district_idx ON schools (district);
CREATE INDEX schools_block_idx ON schools (block);

-- One row per school per reporting month (one row of a monthly CSV).
CREATE TABLE school_monthly_responses (
  school_code         TEXT NOT NULL REFERENCES schools (school_code),
  reporting_month     TEXT NOT NULL CHECK (reporting_month ~ '^\d{4}-\d{2}$'),  -- '2025-07'
  submitted_at        TIMESTAMP NOT NULL,
  pbl_conducted       BOOLEAN NOT NULL,
  evidence_submitted  BOOLEAN NOT NULL,
  reported_classes    TEXT NOT NULL,       -- raw answer, e.g. 'Classes 6 and 7'
  reported_subject    TEXT NOT NULL,       -- raw answer, e.g. 'Math and Science'
  reported_grades     SMALLINT[] NOT NULL, -- parsed, e.g. {6,7}
  reported_subjects   TEXT[] NOT NULL,     -- parsed, e.g. {math,science}
  enrolled_c6         INT NOT NULL CHECK (enrolled_c6 >= 0),
  att_c6_science      INT NOT NULL CHECK (att_c6_science >= 0),
  att_c6_math         INT NOT NULL CHECK (att_c6_math >= 0),
  enrolled_c7         INT NOT NULL CHECK (enrolled_c7 >= 0),
  att_c7_science      INT NOT NULL CHECK (att_c7_science >= 0),
  att_c7_math         INT NOT NULL CHECK (att_c7_math >= 0),
  enrolled_c8         INT NOT NULL CHECK (enrolled_c8 >= 0),
  att_c8_science      INT NOT NULL CHECK (att_c8_science >= 0),
  att_c8_math         INT NOT NULL CHECK (att_c8_math >= 0),
  -- The file's own "Derived:" columns, kept only to check our calculations against.
  file_total_enrollment  INT NOT NULL,
  file_total_attendance  INT NOT NULL,
  file_attendance_rate   NUMERIC(6, 4) NOT NULL,
  file_risk_status       TEXT NOT NULL,
  PRIMARY KEY (school_code, reporting_month),
  CHECK (NOT evidence_submitted OR pbl_conducted)
);
CREATE INDEX responses_month_idx ON school_monthly_responses (reporting_month);

-- ---------- Grant reporting evidence ----------

CREATE TABLE grants (
  grant_id      TEXT PRIMARY KEY,         -- e.g. GRANT_AA_2025
  donor         TEXT NOT NULL,
  grant_name    TEXT NOT NULL,
  period_start  DATE NOT NULL,
  period_end    DATE NOT NULL
);

-- "District T; District G; ..." in the file, one row per district here.
CREATE TABLE grant_districts (
  grant_id  TEXT NOT NULL REFERENCES grants (grant_id),
  district  TEXT NOT NULL,
  position  SMALLINT NOT NULL,             -- order as listed in the file
  PRIMARY KEY (grant_id, district)
);

CREATE TABLE grant_finance (
  grant_id                          TEXT NOT NULL REFERENCES grants (grant_id),
  reporting_month                   TEXT NOT NULL,
  budget_line                       TEXT NOT NULL,
  approved_units                    INT NOT NULL,
  monthly_utilized_units            INT NOT NULL,
  cumulative_utilized_units         INT NOT NULL,
  file_cumulative_utilization_rate  NUMERIC(6, 4) NOT NULL,
  finance_note                      TEXT NOT NULL,  -- stored, not used (always "Within plan")
  PRIMARY KEY (grant_id, reporting_month, budget_line)
);

CREATE TABLE grant_monthly_reports (
  grant_id                  TEXT NOT NULL REFERENCES grants (grant_id),
  reporting_month           TEXT NOT NULL,
  period_end_date           DATE NOT NULL,
  report_due_date           DATE NOT NULL,
  report_status             TEXT NOT NULL,
  -- Values as given in the file. The app recomputes them from school data and compares.
  sampled_school_records    INT NOT NULL,
  schools_completed_pbl     INT NOT NULL,
  pbl_completion_rate       NUMERIC(6, 4) NOT NULL,
  schools_with_evidence     INT NOT NULL,
  evidence_submission_rate  NUMERIC(6, 4) NOT NULL,
  total_enrollment          INT NOT NULL,
  total_attendance          INT NOT NULL,
  attendance_rate           NUMERIC(6, 4) NOT NULL,
  risk_status               TEXT NOT NULL,
  draft_report_text         TEXT NOT NULL,  -- stored, not used in generated reports
  PRIMARY KEY (grant_id, reporting_month)
);

-- Parsed from milestone_summary, e.g. "Evidence pack prepared: At Risk (M&E Lead)".
CREATE TABLE grant_milestones (
  grant_id         TEXT NOT NULL,
  reporting_month  TEXT NOT NULL,
  position         SMALLINT NOT NULL,       -- order within the summary
  milestone        TEXT NOT NULL,
  status           TEXT NOT NULL,
  owner            TEXT NOT NULL,
  PRIMARY KEY (grant_id, reporting_month, position),
  FOREIGN KEY (grant_id, reporting_month) REFERENCES grant_monthly_reports (grant_id, reporting_month)
);

CREATE TABLE evidence_assets (
  record_id        TEXT PRIMARY KEY,        -- e.g. MEDIA_AA_01
  record_type      TEXT NOT NULL,           -- image | news_clipping
  grant_id         TEXT NOT NULL REFERENCES grants (grant_id),
  reporting_month  TEXT NOT NULL,
  district         TEXT NOT NULL,           -- "District Group" = grant-wide
  title            TEXT NOT NULL,
  caption          TEXT NOT NULL,
  file_name        TEXT NOT NULL,
  relative_path    TEXT NOT NULL,           -- images/....png
  usage_note       TEXT NOT NULL
);
CREATE INDEX evidence_grant_month_idx ON evidence_assets (grant_id, reporting_month);
