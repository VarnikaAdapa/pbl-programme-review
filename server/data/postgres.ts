// Main data source: PostgreSQL (Supabase). All queries are parameterised.
// Rows are mapped back into the same types the CSV loader produces.

import pg from 'pg';
import type { EvidenceAsset, FinanceRow, Grade, Grant, GrantMonthRecord, SchoolMonth, Subject } from '../../shared/types';
import { compareDistrictNames } from '../../shared/format';
import type { Repository, SchoolQuery } from './repository';

// Return DATE and NUMERIC columns as plain values instead of JS Dates / strings.
pg.types.setTypeParser(1082, (v: string) => v); // DATE -> "2025-09-30"
pg.types.setTypeParser(1700, (v: string) => Number(v)); // NUMERIC -> number

export function createPool(connectionString: string): pg.Pool {
  const isLocal = /localhost|127\.0\.0\.1/.test(connectionString);
  return new pg.Pool({
    connectionString,
    max: 5,
    // Supabase requires SSL. See README > Production notes about certificate verification.
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });
}

const SCHOOL_COLUMNS = `
  r.reporting_month, to_char(r.submitted_at, 'YYYY-MM-DD HH24:MI:SS') AS submitted_at,
  r.school_code, s.school_name, s.district, s.block,
  r.pbl_conducted, r.evidence_submitted, r.reported_classes, r.reported_subject,
  r.reported_grades, r.reported_subjects,
  r.enrolled_c6, r.att_c6_science, r.att_c6_math,
  r.enrolled_c7, r.att_c7_science, r.att_c7_math,
  r.enrolled_c8, r.att_c8_science, r.att_c8_math,
  r.file_total_enrollment, r.file_total_attendance, r.file_attendance_rate, r.file_risk_status`;

function toSchoolMonth(r: any): SchoolMonth {
  return {
    month: r.reporting_month,
    submittedAt: r.submitted_at,
    schoolCode: r.school_code,
    schoolName: r.school_name,
    district: r.district,
    block: r.block,
    pblConducted: r.pbl_conducted,
    evidenceSubmitted: r.evidence_submitted,
    reportedClasses: r.reported_classes,
    reportedSubject: r.reported_subject,
    reportedGrades: (r.reported_grades as number[]).map((g) => g as Grade),
    reportedSubjects: r.reported_subjects as Subject[],
    enrollment: { 6: r.enrolled_c6, 7: r.enrolled_c7, 8: r.enrolled_c8 },
    attendance: {
      6: { science: r.att_c6_science, math: r.att_c6_math },
      7: { science: r.att_c7_science, math: r.att_c7_math },
      8: { science: r.att_c8_science, math: r.att_c8_math },
    },
    fileTotalEnrollment: r.file_total_enrollment,
    fileTotalAttendance: r.file_total_attendance,
    fileAttendanceRate: r.file_attendance_rate,
    fileRiskStatus: r.file_risk_status,
  };
}

export function createPostgresRepository(connectionString: string): Repository {
  const pool = createPool(connectionString);

  return {
    source: 'postgres',

    async getMonths() {
      const { rows } = await pool.query(
        'SELECT DISTINCT reporting_month FROM school_monthly_responses ORDER BY reporting_month',
      );
      return rows.map((r) => r.reporting_month as string);
    },

    async getGeography() {
      const { rows } = await pool.query(
        'SELECT district, array_agg(DISTINCT block ORDER BY block) AS blocks FROM schools GROUP BY district',
      );
      return rows
        .map((r) => ({ district: r.district as string, blocks: r.blocks as string[] }))
        .sort((a, b) => compareDistrictNames(a.district, b.district));
    },

    async getSchoolMonths(q: SchoolQuery) {
      const { rows } = await pool.query(
        `SELECT ${SCHOOL_COLUMNS}
           FROM school_monthly_responses r
           JOIN schools s USING (school_code)
          WHERE ($1::text IS NULL OR s.district = $1)
            AND ($2::text IS NULL OR s.block = $2)
            AND ($3::text[] IS NULL OR s.district = ANY($3))
          ORDER BY r.reporting_month, r.school_code`,
        [q.district ?? null, q.block ?? null, q.districts ?? null],
      );
      return rows.map(toSchoolMonth);
    },

    async getGrants() {
      const { rows } = await pool.query(
        `SELECT g.grant_id, g.donor, g.grant_name, g.period_start, g.period_end,
                array_agg(d.district ORDER BY d.position) AS districts
           FROM grants g JOIN grant_districts d USING (grant_id)
          GROUP BY g.grant_id ORDER BY g.grant_id`,
      );
      return rows.map(
        (r): Grant => ({
          grantId: r.grant_id,
          donor: r.donor,
          grantName: r.grant_name,
          periodStart: r.period_start,
          periodEnd: r.period_end,
          districts: r.districts as string[], // in the order the file lists them
        }),
      );
    },

    async getGrantMonthRecords(grantId) {
      const { rows } = await pool.query(
        `SELECT m.*,
                COALESCE(
                  (SELECT json_agg(json_build_object('name', ms.milestone, 'status', ms.status, 'owner', ms.owner)
                                   ORDER BY ms.position)
                     FROM grant_milestones ms
                    WHERE ms.grant_id = m.grant_id AND ms.reporting_month = m.reporting_month),
                  '[]') AS milestones
           FROM grant_monthly_reports m
          WHERE m.grant_id = $1
          ORDER BY m.reporting_month`,
        [grantId],
      );
      return rows.map(
        (r): GrantMonthRecord => ({
          grantId: r.grant_id,
          month: r.reporting_month,
          periodEndDate: r.period_end_date,
          reportDueDate: r.report_due_date,
          reportStatus: r.report_status,
          milestones: r.milestones,
          file: {
            sampledSchoolRecords: r.sampled_school_records,
            schoolsCompletedPbl: r.schools_completed_pbl,
            pblCompletionRate: r.pbl_completion_rate,
            schoolsWithEvidence: r.schools_with_evidence,
            evidenceSubmissionRate: r.evidence_submission_rate,
            totalEnrollment: r.total_enrollment,
            totalAttendance: r.total_attendance,
            attendanceRate: r.attendance_rate,
            riskStatus: r.risk_status,
          },
          draftReportText: r.draft_report_text,
        }),
      );
    },

    async getGrantFinance(grantId) {
      const { rows } = await pool.query(
        `SELECT * FROM grant_finance WHERE grant_id = $1 ORDER BY reporting_month, approved_units DESC`,
        [grantId],
      );
      return rows.map(
        (r): FinanceRow => ({
          grantId: r.grant_id,
          month: r.reporting_month,
          budgetLine: r.budget_line,
          approvedUnits: r.approved_units,
          monthlyUtilizedUnits: r.monthly_utilized_units,
          cumulativeUtilizedUnits: r.cumulative_utilized_units,
          fileCumulativeUtilizationRate: r.file_cumulative_utilization_rate,
          financeNote: r.finance_note,
        }),
      );
    },

    async getEvidence(grantId, month) {
      const { rows } = await pool.query(
        `SELECT * FROM evidence_assets WHERE grant_id = $1 AND reporting_month = $2 ORDER BY record_id`,
        [grantId, month],
      );
      return rows.map(
        (r): EvidenceAsset => ({
          recordId: r.record_id,
          recordType: r.record_type,
          grantId: r.grant_id,
          month: r.reporting_month,
          district: r.district,
          title: r.title,
          caption: r.caption,
          fileName: r.file_name,
          relativePath: r.relative_path,
          usageNote: r.usage_note,
        }),
      );
    },
  };
}
