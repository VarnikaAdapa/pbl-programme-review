// Reads the six CSV files in data/ and turns each row into a typed record.
// Used by the seed script (CSV -> Postgres) and by the in-memory fallback.
// Any unexpected value stops the import with the file name and line number.

import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'csv-parse/sync';
import type {
  EvidenceAsset,
  FinanceRow,
  Grade,
  Grant,
  GrantMonthRecord,
  Milestone,
  SchoolMonth,
  Subject,
} from '../../shared/types';

export const DATA_DIR = path.join(process.cwd(), 'data');

export const PBL_FILES = [
  'pbl/PBL_School_Response_Data_July_2025.csv',
  'pbl/PBL_School_Response_Data_August_2025.csv',
  'pbl/PBL_School_Response_Data_September_2025.csv',
];

const GRANT_FILES = {
  finance: 'grants/01_Grant_Profile_and_Finance.csv',
  performance: 'grants/02_Grant_Performance_and_Report_Material.csv',
  evidence: 'grants/03_Evidence_and_Media_Index.csv',
};

// Survey column headers, exactly as they appear in the monthly files.
const PBL_COLUMNS = {
  month: 'Reporting Month',
  submittedAt: 'Timestamp',
  schoolName: 'What is the name of your school?',
  schoolCode: "What is your school's synthetic school code?",
  district: 'What is the name of your district?',
  block: 'Block Details',
  pblConducted: 'Was the PBL project conducted in your school this month?',
  evidenceSubmitted: 'Was evidence submitted for the completed PBL project?',
  classes: 'In which class/classes did you conduct the PBL project?',
  subject: 'Which subject do you teach?',
  enrolled6: 'Total number of students enrolled in Class 6, including all sections',
  science6: 'Average student attendance during the Class 6 PBL Science session. If you did not teach Science in Class 6, enter 0.',
  math6: 'Average student attendance during the Class 6 PBL Math session. If you did not teach Math in Class 6, enter 0.',
  enrolled7: 'Total number of students enrolled in Class 7, including all sections',
  science7: 'Average student attendance during the Class 7 PBL Science session. If you did not teach Science in Class 7, enter 0.',
  math7: 'Average student attendance during the Class 7 PBL Math session. If you did not teach Math in Class 7, enter 0.',
  enrolled8: 'Total number of students enrolled in Class 8, including all sections',
  science8: 'Average student attendance during the Class 8 PBL Science session. If you did not teach Science in Class 8, enter 0.',
  math8: 'Average student attendance during the Class 8 PBL Math session. If you did not teach Math in Class 8, enter 0.',
  totalEnrollment: 'Derived: Total enrollment across Classes 6-8',
  totalAttendance: 'Derived: Total attendance across PBL Science and Math sessions',
  attendanceRate: 'Derived: Overall PBL attendance rate',
  riskStatus: 'Derived: Risk status',
} as const;

type Row = Record<string, string>;

class ImportError extends Error {}

function readCsv(relativePath: string, requiredColumns: string[]): Row[] {
  const fullPath = path.join(DATA_DIR, relativePath);
  const rows: Row[] = parse(fs.readFileSync(fullPath), {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    bom: true,
  });
  const header = rows.length > 0 ? Object.keys(rows[0]) : [];
  const missing = requiredColumns.filter((c) => !header.includes(c));
  if (missing.length > 0) {
    throw new ImportError(`${relativePath}: missing column(s): ${missing.join(' | ')}`);
  }
  return rows;
}

// ---------- value parsers (each throws with a clear message) ----------

function fail(file: string, line: number, message: string): never {
  throw new ImportError(`${file}, line ${line}: ${message}`);
}

function toInt(v: string, file: string, line: number, field: string): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) fail(file, line, `${field} should be a whole number >= 0, got "${v}"`);
  return n;
}

function toNumber(v: string, file: string, line: number, field: string): number {
  const n = Number(v);
  if (v === '' || Number.isNaN(n)) fail(file, line, `${field} should be a number, got "${v}"`);
  return n;
}

function toYesNo(v: string, file: string, line: number, field: string): boolean {
  if (v === 'Yes') return true;
  if (v === 'No') return false;
  return fail(file, line, `${field} should be Yes or No, got "${v}"`);
}

function toMonth(v: string, file: string, line: number): string {
  if (!/^\d{4}-\d{2}$/.test(v)) fail(file, line, `reporting month should look like 2025-07, got "${v}"`);
  return v;
}

/** "Classes 6, 7 and 8" -> [6, 7, 8]; "Class 6" -> [6]; "Not conducted" -> [] */
export function parseGrades(v: string): Grade[] | null {
  if (v === 'Not conducted') return [];
  if (!/^Class(es)? [678]/.test(v)) return null;
  const grades = (v.match(/[678]/g) ?? []).map(Number) as Grade[];
  return [...new Set(grades)].sort();
}

/** "Math and Science" -> ["math", "science"]; "Not applicable" -> [] */
export function parseSubjects(v: string): Subject[] | null {
  switch (v) {
    case 'Math and Science':
      return ['math', 'science'];
    case 'Math':
      return ['math'];
    case 'Science':
      return ['science'];
    case 'Not applicable':
      return [];
    default:
      return null;
  }
}

/** "Monthly review completed: Completed (Program Manager) | Evidence pack prepared: At Risk (M&E Lead)" */
export function parseMilestones(v: string): Milestone[] | null {
  const parts = v.split('|').map((p) => p.trim()).filter(Boolean);
  const milestones: Milestone[] = [];
  for (const part of parts) {
    const m = part.match(/^(.+?):\s*(.+?)\s*\((.+)\)$/);
    if (!m) return null;
    milestones.push({ name: m[1].trim(), status: m[2].trim(), owner: m[3].trim() });
  }
  return milestones;
}

function splitDistricts(v: string): string[] {
  return v.split(';').map((d) => d.trim()).filter(Boolean);
}

// ---------- loaders ----------

export function loadSchoolMonths(): SchoolMonth[] {
  const C = PBL_COLUMNS;
  const all: SchoolMonth[] = [];
  const seen = new Set<string>();

  for (const file of PBL_FILES) {
    const rows = readCsv(file, Object.values(C));
    rows.forEach((r, i) => {
      const line = i + 2; // +1 for the header, +1 because lines start at 1
      const int = (col: string, field: string) => toInt(r[col], file, line, field);

      const grades = parseGrades(r[C.classes]);
      if (grades === null) fail(file, line, `unknown classes answer "${r[C.classes]}"`);
      const subjects = parseSubjects(r[C.subject]);
      if (subjects === null) fail(file, line, `unknown subject answer "${r[C.subject]}"`);

      const record: SchoolMonth = {
        month: toMonth(r[C.month], file, line),
        submittedAt: r[C.submittedAt],
        schoolCode: r[C.schoolCode],
        schoolName: r[C.schoolName],
        district: r[C.district],
        block: r[C.block],
        pblConducted: toYesNo(r[C.pblConducted], file, line, 'PBL conducted'),
        evidenceSubmitted: toYesNo(r[C.evidenceSubmitted], file, line, 'Evidence submitted'),
        reportedClasses: r[C.classes],
        reportedSubject: r[C.subject],
        reportedGrades: grades,
        reportedSubjects: subjects,
        enrollment: {
          6: int(C.enrolled6, 'Class 6 enrollment'),
          7: int(C.enrolled7, 'Class 7 enrollment'),
          8: int(C.enrolled8, 'Class 8 enrollment'),
        },
        attendance: {
          6: { science: int(C.science6, 'Class 6 Science attendance'), math: int(C.math6, 'Class 6 Math attendance') },
          7: { science: int(C.science7, 'Class 7 Science attendance'), math: int(C.math7, 'Class 7 Math attendance') },
          8: { science: int(C.science8, 'Class 8 Science attendance'), math: int(C.math8, 'Class 8 Math attendance') },
        },
        fileTotalEnrollment: int(C.totalEnrollment, 'Derived total enrollment'),
        fileTotalAttendance: int(C.totalAttendance, 'Derived total attendance'),
        fileAttendanceRate: toNumber(r[C.attendanceRate], file, line, 'Derived attendance rate'),
        fileRiskStatus: r[C.riskStatus],
      };

      if (!record.schoolCode) fail(file, line, 'school code is empty');
      if (!record.district || !record.block) fail(file, line, 'district or block is empty');
      if (record.evidenceSubmitted && !record.pblConducted) {
        fail(file, line, 'evidence is "Yes" but PBL conducted is "No"');
      }
      const key = `${record.schoolCode}|${record.month}`;
      if (seen.has(key)) fail(file, line, `duplicate response for ${record.schoolCode} in ${record.month}`);
      seen.add(key);

      all.push(record);
    });
  }
  return all;
}

export interface GrantData {
  grants: Grant[];
  finance: FinanceRow[];
  monthRecords: GrantMonthRecord[];
  evidence: EvidenceAsset[];
}

export function loadGrantData(): GrantData {
  // Grant profile + finance (one row per grant, month and budget line)
  const fFile = GRANT_FILES.finance;
  const financeCsv = readCsv(fFile, [
    'grant_id', 'donor', 'grant_name', 'period_start', 'period_end', 'covered_districts', 'reporting_month',
    'budget_line', 'approved_budget_units', 'monthly_utilized_units', 'cumulative_utilized_units',
    'cumulative_utilization_rate', 'finance_note',
  ]);
  const grants = new Map<string, Grant>();
  const finance: FinanceRow[] = financeCsv.map((r, i) => {
    const line = i + 2;
    if (!grants.has(r.grant_id)) {
      grants.set(r.grant_id, {
        grantId: r.grant_id,
        donor: r.donor,
        grantName: r.grant_name,
        periodStart: r.period_start,
        periodEnd: r.period_end,
        districts: splitDistricts(r.covered_districts),
      });
    }
    return {
      grantId: r.grant_id,
      month: toMonth(r.reporting_month, fFile, line),
      budgetLine: r.budget_line,
      approvedUnits: toInt(r.approved_budget_units, fFile, line, 'approved_budget_units'),
      monthlyUtilizedUnits: toInt(r.monthly_utilized_units, fFile, line, 'monthly_utilized_units'),
      cumulativeUtilizedUnits: toInt(r.cumulative_utilized_units, fFile, line, 'cumulative_utilized_units'),
      fileCumulativeUtilizationRate: toNumber(r.cumulative_utilization_rate, fFile, line, 'cumulative_utilization_rate'),
      financeNote: r.finance_note,
    };
  });

  // Performance + report material (one row per grant and month)
  const pFile = GRANT_FILES.performance;
  const perfCsv = readCsv(pFile, [
    'grant_id', 'reporting_month', 'period_end_date', 'report_due_date', 'report_status',
    'sampled_school_records', 'schools_completed_pbl', 'pbl_completion_rate', 'schools_with_evidence',
    'evidence_submission_rate', 'total_enrollment', 'total_attendance', 'attendance_rate', 'risk_status',
    'milestone_summary', 'draft_report_text',
  ]);
  const monthRecords: GrantMonthRecord[] = perfCsv.map((r, i) => {
    const line = i + 2;
    if (!grants.has(r.grant_id)) fail(pFile, line, `grant ${r.grant_id} is not in the finance file`);
    const milestones = parseMilestones(r.milestone_summary);
    if (milestones === null) fail(pFile, line, `could not read milestone_summary "${r.milestone_summary}"`);
    return {
      grantId: r.grant_id,
      month: toMonth(r.reporting_month, pFile, line),
      periodEndDate: r.period_end_date,
      reportDueDate: r.report_due_date,
      reportStatus: r.report_status,
      milestones,
      file: {
        sampledSchoolRecords: toInt(r.sampled_school_records, pFile, line, 'sampled_school_records'),
        schoolsCompletedPbl: toInt(r.schools_completed_pbl, pFile, line, 'schools_completed_pbl'),
        pblCompletionRate: toNumber(r.pbl_completion_rate, pFile, line, 'pbl_completion_rate'),
        schoolsWithEvidence: toInt(r.schools_with_evidence, pFile, line, 'schools_with_evidence'),
        evidenceSubmissionRate: toNumber(r.evidence_submission_rate, pFile, line, 'evidence_submission_rate'),
        totalEnrollment: toInt(r.total_enrollment, pFile, line, 'total_enrollment'),
        totalAttendance: toInt(r.total_attendance, pFile, line, 'total_attendance'),
        attendanceRate: toNumber(r.attendance_rate, pFile, line, 'attendance_rate'),
        riskStatus: r.risk_status,
      },
      draftReportText: r.draft_report_text,
    };
  });

  // Evidence and media index (one row per asset)
  const eFile = GRANT_FILES.evidence;
  const evidenceCsv = readCsv(eFile, [
    'record_id', 'record_type', 'grant_id', 'reporting_month', 'district', 'title', 'summary_or_caption',
    'file_name', 'relative_path', 'usage_note',
  ]);
  const evidence: EvidenceAsset[] = evidenceCsv.map((r, i) => {
    const line = i + 2;
    if (!grants.has(r.grant_id)) fail(eFile, line, `grant ${r.grant_id} is not in the finance file`);
    if (!/^images\/[\w.-]+\.png$/.test(r.relative_path)) fail(eFile, line, `unexpected relative_path "${r.relative_path}"`);
    if (!fs.existsSync(path.join(DATA_DIR, r.relative_path))) fail(eFile, line, `image not found: ${r.relative_path}`);
    return {
      recordId: r.record_id,
      recordType: r.record_type,
      grantId: r.grant_id,
      month: toMonth(r.reporting_month, eFile, line),
      district: r.district,
      title: r.title,
      caption: r.summary_or_caption,
      fileName: r.file_name,
      relativePath: r.relative_path,
      usageNote: r.usage_note,
    };
  });

  return { grants: [...grants.values()], finance, monthRecords, evidence };
}
