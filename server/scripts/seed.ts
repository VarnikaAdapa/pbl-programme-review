// Loads the six CSV files from data/ into Postgres.
// Usage: put DATABASE_URL in .env, then `npm run seed`.
// Safe to run again: it drops and recreates the tables (see db/schema.sql).

import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import type pg from 'pg';
import { loadGrantData, loadSchoolMonths } from '../data/csv';
import { createPool } from '../data/postgres';

/** Insert rows in batches with one multi-row INSERT per batch. */
async function insertMany(client: pg.PoolClient, table: string, columns: string[], rows: unknown[][]) {
  const batchSize = 500;
  for (let start = 0; start < rows.length; start += batchSize) {
    const batch = rows.slice(start, start + batchSize);
    const params: unknown[] = [];
    const placeholders = batch.map((row) => {
      const slots = row.map((value) => {
        params.push(value);
        return `$${params.length}`;
      });
      return `(${slots.join(', ')})`;
    });
    await client.query(`INSERT INTO ${table} (${columns.join(', ')}) VALUES ${placeholders.join(', ')}`, params);
  }
  console.log(`  ${table}: ${rows.length} rows`);
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is not set. Copy .env.example to .env and add your Supabase connection string.');
    process.exit(1);
  }

  console.log('Reading CSV files...');
  const schoolMonths = loadSchoolMonths();
  const { grants, finance, monthRecords, evidence } = loadGrantData();

  const pool = createPool(url);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    console.log('Creating tables...');
    await client.query(fs.readFileSync(path.join(process.cwd(), 'db', 'schema.sql'), 'utf8'));

    console.log('Inserting...');
    const schools = new Map<string, unknown[]>();
    for (const s of schoolMonths) schools.set(s.schoolCode, [s.schoolCode, s.schoolName, s.district, s.block]);
    await insertMany(client, 'schools', ['school_code', 'school_name', 'district', 'block'], [...schools.values()]);

    await insertMany(
      client,
      'school_monthly_responses',
      [
        'school_code', 'reporting_month', 'submitted_at', 'pbl_conducted', 'evidence_submitted',
        'reported_classes', 'reported_subject', 'reported_grades', 'reported_subjects',
        'enrolled_c6', 'att_c6_science', 'att_c6_math',
        'enrolled_c7', 'att_c7_science', 'att_c7_math',
        'enrolled_c8', 'att_c8_science', 'att_c8_math',
        'file_total_enrollment', 'file_total_attendance', 'file_attendance_rate', 'file_risk_status',
      ],
      schoolMonths.map((s) => [
        s.schoolCode, s.month, s.submittedAt, s.pblConducted, s.evidenceSubmitted,
        s.reportedClasses, s.reportedSubject, s.reportedGrades, s.reportedSubjects,
        s.enrollment[6], s.attendance[6].science, s.attendance[6].math,
        s.enrollment[7], s.attendance[7].science, s.attendance[7].math,
        s.enrollment[8], s.attendance[8].science, s.attendance[8].math,
        s.fileTotalEnrollment, s.fileTotalAttendance, s.fileAttendanceRate, s.fileRiskStatus,
      ]),
    );

    await insertMany(
      client,
      'grants',
      ['grant_id', 'donor', 'grant_name', 'period_start', 'period_end'],
      grants.map((g) => [g.grantId, g.donor, g.grantName, g.periodStart, g.periodEnd]),
    );
    await insertMany(
      client,
      'grant_districts',
      ['grant_id', 'district', 'position'],
      grants.flatMap((g) => g.districts.map((d, i) => [g.grantId, d, i + 1])),
    );
    await insertMany(
      client,
      'grant_finance',
      [
        'grant_id', 'reporting_month', 'budget_line', 'approved_units', 'monthly_utilized_units',
        'cumulative_utilized_units', 'file_cumulative_utilization_rate', 'finance_note',
      ],
      finance.map((f) => [
        f.grantId, f.month, f.budgetLine, f.approvedUnits, f.monthlyUtilizedUnits,
        f.cumulativeUtilizedUnits, f.fileCumulativeUtilizationRate, f.financeNote,
      ]),
    );
    await insertMany(
      client,
      'grant_monthly_reports',
      [
        'grant_id', 'reporting_month', 'period_end_date', 'report_due_date', 'report_status',
        'sampled_school_records', 'schools_completed_pbl', 'pbl_completion_rate', 'schools_with_evidence',
        'evidence_submission_rate', 'total_enrollment', 'total_attendance', 'attendance_rate', 'risk_status',
        'draft_report_text',
      ],
      monthRecords.map((m) => [
        m.grantId, m.month, m.periodEndDate, m.reportDueDate, m.reportStatus,
        m.file.sampledSchoolRecords, m.file.schoolsCompletedPbl, m.file.pblCompletionRate, m.file.schoolsWithEvidence,
        m.file.evidenceSubmissionRate, m.file.totalEnrollment, m.file.totalAttendance, m.file.attendanceRate,
        m.file.riskStatus, m.draftReportText,
      ]),
    );
    await insertMany(
      client,
      'grant_milestones',
      ['grant_id', 'reporting_month', 'position', 'milestone', 'status', 'owner'],
      monthRecords.flatMap((m) => m.milestones.map((ms, i) => [m.grantId, m.month, i + 1, ms.name, ms.status, ms.owner])),
    );
    await insertMany(
      client,
      'evidence_assets',
      [
        'record_id', 'record_type', 'grant_id', 'reporting_month', 'district', 'title', 'caption',
        'file_name', 'relative_path', 'usage_note',
      ],
      evidence.map((e) => [
        e.recordId, e.recordType, e.grantId, e.month, e.district, e.title, e.caption,
        e.fileName, e.relativePath, e.usageNote,
      ]),
    );

    await client.query('COMMIT');
    console.log('Done.');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});
