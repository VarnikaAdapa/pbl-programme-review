// Types shared by the server (which computes everything) and the client (which displays it).

export type Grade = 6 | 7 | 8;
export type Subject = 'math' | 'science';
export const GRADES: Grade[] = [6, 7, 8];
export const SUBJECTS: Subject[] = ['math', 'science'];

export type RiskLabel = 'On Track' | 'Behind' | 'At Risk' | 'Critical';
export type Indicator = 'participation' | 'evidence' | 'attendance';
export const INDICATORS: Indicator[] = ['participation', 'evidence', 'attendance'];

export interface SubjectCounts {
  math: number;
  science: number;
}

/** One school's survey response for one reporting month (one row of a monthly CSV). */
export interface SchoolMonth {
  month: string; // "2025-07"
  submittedAt: string;
  schoolCode: string;
  schoolName: string;
  district: string;
  block: string;
  pblConducted: boolean;
  evidenceSubmitted: boolean;
  reportedClasses: string; // raw answer, e.g. "Classes 6 and 7"
  reportedSubject: string; // raw answer, e.g. "Math and Science"
  reportedGrades: Grade[]; // parsed from reportedClasses
  reportedSubjects: Subject[]; // parsed from reportedSubject
  enrollment: Record<Grade, number>;
  attendance: Record<Grade, SubjectCounts>;
  // Values from the file's "Derived:" columns. Kept only to check our own calculations.
  fileTotalEnrollment: number;
  fileTotalAttendance: number;
  fileAttendanceRate: number;
  fileRiskStatus: string;
}

/** Filters chosen on the programme review screen. Empty grade/subject means "all". */
export interface ReviewFilters {
  month: string;
  district?: string;
  block?: string;
  grade?: Grade;
  subject?: Subject;
  excludeSuspect?: boolean; // leave suspected enrollment errors out of enrollment and attendance
}

export interface AreaMetrics {
  totalSchools: number;
  participatingSchools: number;
  schoolsWithEvidence: number;
  participationRate: number | null; // participating / total schools
  evidenceRate: number | null; // with evidence / total schools (headline)
  evidenceFollowThrough: number | null; // with evidence / participating (secondary)
  enrollment: number;
  attendance: number; // sum of session attendance, so it can exceed enrollment
  subjectsCounted: number; // 2 for Math and Science, 1 for a single subject
  attendanceRate: number | null; // attendance / (enrollment x subjectsCounted)
  attendanceRatePbl: number | null; // same, only schools counted as participating
  schoolsByLabel: Record<RiskLabel, number>; // schools grouped by their own attendance rate
  suspectEnrollmentSchools: number; // schools with a class enrollment above the error threshold
  excludedFromRates: number; // of those, left out of enrollment/attendance (only when the switch is on)
}

export interface IndicatorResult {
  indicator: Indicator;
  name: string; // "Participation", "Evidence submission", "Attendance"
  rate: number | null;
  risk: RiskLabel | null;
  reason: string; // e.g. "At Risk: attendance 46.9% is between 35% and 60%."
}

export interface Assessment {
  indicators: IndicatorResult[];
  overall: RiskLabel | null; // worst of the three indicators
  weakest: IndicatorResult | null; // the indicator that sets the overall label
}

export type Changes = Record<Indicator, number | null>; // change in rate vs previous month (fraction)

export interface GeoRow {
  level: 'district' | 'block';
  name: string;
  district: string;
  metrics: AreaMetrics;
  assessment: Assessment;
  change: Changes;
  priorityRank: number; // 1 = follow up first
}

export interface MonthSnapshot {
  month: string;
  metrics: AreaMetrics;
  assessment: Assessment;
}

/** A school whose class enrollment is so large it is probably a typing error. */
export interface SuspectSchool {
  schoolCode: string;
  schoolName: string;
  district: string;
  block: string;
  grade: Grade;
  classEnrollment: number;
}

export interface DataQualityNote {
  month: string;
  pblSchools: number;
  schoolsWithUnlistedClassAttendance: number;
  suspectSchools: SuspectSchool[];
  attendanceRateIncludingSuspect: number | null;
  attendanceRateExcludingSuspect: number | null;
}

/** One school in a block, shown when the user drills down to block level. */
export interface SchoolRow {
  schoolCode: string;
  schoolName: string;
  pblConducted: boolean;
  evidenceSubmitted: boolean;
  reportedClasses: string;
  reportedSubject: string;
  countedAsParticipating: boolean; // ran PBL in a selected class and subject
  enrollment: number;
  attendance: number;
  attendanceRate: number | null;
  risk: RiskLabel | null; // from the school's own attendance rate
  unlistedClassAttendance: boolean; // has attendance in classes it did not list
  suspectEnrollment: { grade: Grade; enrollment: number } | null;
  excludedFromRates: boolean;
}

/** A piece of a sentence. Pieces with a link are area names the user can click to drill down. */
export interface AttentionSegment {
  text: string;
  link?: { district: string; block?: string };
}

/** One rule-generated sentence for the "What needs attention" box. */
export interface AttentionItem {
  kind: 'overall' | 'change' | 'first-month' | 'labels' | 'drop' | 'gain' | 'evidence-gap' | 'data-quality';
  segments: AttentionSegment[];
}

export interface ReviewResponse {
  filters: ReviewFilters;
  previousMonth: string | null;
  current: MonthSnapshot;
  previous: MonthSnapshot | null;
  change: Changes;
  trend: MonthSnapshot[];
  districts: GeoRow[] | null; // null when a district is selected
  blocks: GeoRow[];
  schools: SchoolRow[] | null; // only when a block is selected
  attention: AttentionItem[];
  actions: ActionItem[];
  dataQuality: DataQualityNote;
  summary: ReportDoc; // monthly review summary for the selected filters
}

export interface MetaResponse {
  months: string[];
  geography: { district: string; blocks: string[] }[];
  grants: { grantId: string; grantName: string; donor: string; months: string[] }[];
  dataSource: 'postgres' | 'csv';
}

// ---------- Grant reporting ----------

export interface Grant {
  grantId: string;
  donor: string;
  grantName: string;
  periodStart: string; // "2025-07-01"
  periodEnd: string; // "2025-09-30"
  districts: string[];
}

export interface FinanceRow {
  grantId: string;
  month: string;
  budgetLine: string;
  approvedUnits: number;
  monthlyUtilizedUnits: number;
  cumulativeUtilizedUnits: number;
  fileCumulativeUtilizationRate: number; // as given in the file (per budget line)
  financeNote: string; // stored, not used: every row says "Within plan"
}

export interface Milestone {
  name: string;
  status: string;
  owner: string;
}

/** One row of 02_Grant_Performance_and_Report_Material.csv. */
export interface GrantMonthRecord {
  grantId: string;
  month: string;
  periodEndDate: string;
  reportDueDate: string;
  reportStatus: string;
  milestones: Milestone[];
  // Values as given in the file. We recompute these from school data and compare.
  file: {
    sampledSchoolRecords: number;
    schoolsCompletedPbl: number;
    pblCompletionRate: number;
    schoolsWithEvidence: number;
    evidenceSubmissionRate: number;
    totalEnrollment: number;
    totalAttendance: number;
    attendanceRate: number;
    riskStatus: string;
  };
  draftReportText: string; // stored, not used in reports (contradicts the data for BB/CC Sep)
}

export interface EvidenceAsset {
  recordId: string;
  recordType: string; // "image" | "news_clipping"
  grantId: string;
  month: string;
  district: string; // "District Group" in the file means grant-wide
  title: string;
  caption: string;
  fileName: string;
  relativePath: string; // "images/....png", served at /evidence/images/....png
  usageNote: string;
}

// ---------- Grant report screen ----------

/** One line of a printed report, with where its numbers come from. */
export interface ReportParagraph {
  text: string;
  source: string;
}

export interface ReportSection {
  id: string;
  heading: string;
  paragraphs: ReportParagraph[];
}

export interface ReportFact {
  label: string;
  value: string;
  source: string;
}

/** A report preview: computed facts table + generated paragraphs, each with a source line. */
export interface ReportDoc {
  title: string;
  subtitle: string;
  facts: ReportFact[];
  sections: ReportSection[];
  note: string; // how the text was produced
}

/** Recalculated value vs the value given in the grant file. */
export interface FactCheck {
  field: string;
  computed: string;
  file: string;
  matches: boolean;
}

export interface FinanceLine {
  budgetLine: string;
  approvedUnits: number;
  monthlyUnits: number;
  cumulativeUnits: number;
  unspentUnits: number;
  fileRate: number; // as given in the file
}

export interface FinanceSummary {
  lines: FinanceLine[];
  approvedUnits: number;
  monthlyUnits: number;
  cumulativeUnits: number;
  unspentUnits: number;
  utilisation: number; // cumulative / approved, from units (the file only gives per-line rates)
  monthsElapsed: number;
  monthsTotal: number;
  elapsedShare: number; // straight-line expectation (our rule)
  gap: number; // utilisation - elapsedShare
  periodEnded: boolean;
}

export interface GrantRisk {
  kind: 'indicator' | 'milestone' | 'evidence' | 'finance';
  text: string;
  source: string;
}

export interface EvidenceItem extends EvidenceAsset {
  displayDistrict: string; // "District Group" shown as "Grant-wide (multiple districts)"
  url: string;
}

/** The facts the report writer works from. Everything here is computed or read from the files. */
export interface GrantFacts {
  grant: Grant;
  month: string;
  months: string[];
  previousMonth: string | null;
  reportDueDate: string;
  reportStatus: string; // as given in the file
  excludeSuspect: boolean;
  performance: {
    current: MonthSnapshot;
    change: Changes;
    checks: FactCheck[];
    allMatch: boolean;
    mismatchReason: string | null;
    districts: GeoRow[];
    suspectSchools: SuspectSchool[];
  };
  finance: FinanceSummary;
  milestones: Milestone[];
  evidence: EvidenceItem[];
  risks: GrantRisk[];
}

export interface GrantReportResponse extends GrantFacts {
  attention: AttentionItem[];
  actions: ActionItem[];
  report: ReportDoc;
}

// ---------- Recommended actions (Tier 3) ----------

export interface ActionItem {
  priority: 'High' | 'Medium' | 'Low';
  action: string; // what to do
  linkedTo: string; // district, block or grant the gap belongs to
  linkedMetric: string; // e.g. "Evidence submission 22.2% (Critical)"
  owner: string; // a role that appears in the data: Program Manager or M&E Lead
  dueDate: string; // "2025-10-14"
  status: 'Open';
  rule: string; // which rule produced it
}
