// Builds everything the programme review screen needs from school rows.
// Pure function: the API route fetches rows, this file does the thinking.

import {
  type Changes,
  type GeoRow,
  type MonthSnapshot,
  type ReviewFilters,
  type ReviewResponse,
  type SchoolMonth,
  type SchoolRow,
} from '../../shared/types';
import { buildReviewActions } from './actions';
import { buildAttention } from './attention';
import { writeReviewSummary } from './summary';
import {
  checkDataQuality,
  computeMetrics,
  hasUnlistedClassAttendance,
  ratio,
  reportedForSelection,
  schoolAttendance,
  schoolEnrollment,
  suspectEnrollmentClass,
  toSelection,
  type Selection,
} from './metrics';
import { assess, classify, RISK_ORDER, THRESHOLDS } from './risk';

export function snapshot(rows: SchoolMonth[], month: string, sel: Selection): MonthSnapshot {
  const metrics = computeMetrics(rows, sel);
  return { month, metrics, assessment: assess(metrics) };
}

/** Change in each indicator's rate between two snapshots (null when either side is missing). */
export function changeBetween(current: MonthSnapshot, previous: MonthSnapshot | null): Changes {
  const diff = (a: number | null, b: number | null | undefined) =>
    a === null || b === null || b === undefined ? null : a - b;
  const p = previous?.metrics;
  return {
    participation: diff(current.metrics.participationRate, p?.participationRate),
    evidence: diff(current.metrics.evidenceRate, p?.evidenceRate),
    attendance: diff(current.metrics.attendanceRate, p?.attendanceRate),
  };
}

/** How far the weakest indicator is below the 75% target (negative when on track). */
export function gapBelowTarget(row: Pick<GeoRow, 'assessment'>): number {
  const rate = row.assessment.weakest?.rate;
  return rate === null || rate === undefined ? 0 : THRESHOLDS.onTrack - rate;
}

/**
 * Follow-up priority:
 *   1. worst overall label first,
 *   2. then the biggest gap below 75% on the weakest indicator,
 *   3. then the biggest month-over-month drop on that same indicator.
 */
export function comparePriority(a: GeoRow, b: GeoRow): number {
  const labelA = a.assessment.overall ? RISK_ORDER.indexOf(a.assessment.overall) : RISK_ORDER.length;
  const labelB = b.assessment.overall ? RISK_ORDER.indexOf(b.assessment.overall) : RISK_ORDER.length;
  if (labelA !== labelB) return labelA - labelB;

  const gapA = gapBelowTarget(a);
  const gapB = gapBelowTarget(b);
  if (gapA !== gapB) return gapB - gapA;

  const dropA = a.assessment.weakest ? (a.change[a.assessment.weakest.indicator] ?? 0) : 0;
  const dropB = b.assessment.weakest ? (b.change[b.assessment.weakest.indicator] ?? 0) : 0;
  if (dropA !== dropB) return dropA - dropB;

  return a.name.localeCompare(b.name);
}

function groupBy(rows: SchoolMonth[], key: (r: SchoolMonth) => string): Map<string, SchoolMonth[]> {
  const groups = new Map<string, SchoolMonth[]>();
  for (const r of rows) {
    const k = key(r);
    const list = groups.get(k);
    if (list) list.push(r);
    else groups.set(k, [r]);
  }
  return groups;
}

/** One row per district or block, ranked by follow-up priority. */
export function buildGeoTable(
  level: 'district' | 'block',
  currentRows: SchoolMonth[],
  previousRows: SchoolMonth[],
  month: string,
  previousMonth: string | null,
  sel: Selection,
): GeoRow[] {
  const keyOf = (r: SchoolMonth) => (level === 'district' ? r.district : r.block);
  const current = groupBy(currentRows, keyOf);
  const previous = groupBy(previousRows, keyOf);

  const rows: GeoRow[] = [];
  for (const [name, schools] of current) {
    const now = snapshot(schools, month, sel);
    const prevSchools = previous.get(name);
    const before = prevSchools && previousMonth ? snapshot(prevSchools, previousMonth, sel) : null;
    rows.push({
      level,
      name,
      district: schools[0].district,
      metrics: now.metrics,
      assessment: now.assessment,
      change: changeBetween(now, before),
      priorityRank: 0,
    });
  }
  rows.sort(comparePriority);
  rows.forEach((r, i) => (r.priorityRank = i + 1));
  return rows;
}

/** School list for one block, worst attendance first. */
export function buildSchoolRows(rows: SchoolMonth[], sel: Selection): SchoolRow[] {
  return rows
    .map((s): SchoolRow => {
      const enrollment = schoolEnrollment(s, sel);
      const attendance = schoolAttendance(s, sel);
      const attendanceRate = ratio(attendance, enrollment * sel.subjects.length);
      const suspectGrade = suspectEnrollmentClass(s);
      return {
        schoolCode: s.schoolCode,
        schoolName: s.schoolName,
        pblConducted: s.pblConducted,
        evidenceSubmitted: s.evidenceSubmitted,
        reportedClasses: s.reportedClasses,
        reportedSubject: s.reportedSubject,
        countedAsParticipating: s.pblConducted && reportedForSelection(s, sel),
        enrollment,
        attendance,
        attendanceRate,
        risk: attendanceRate === null ? null : classify(attendanceRate),
        unlistedClassAttendance: hasUnlistedClassAttendance(s),
        suspectEnrollment: suspectGrade === null ? null : { grade: suspectGrade, enrollment: s.enrollment[suspectGrade] },
        excludedFromRates: sel.excludeSuspect && suspectGrade !== null,
      };
    })
    .sort((a, b) => (a.attendanceRate ?? -1) - (b.attendanceRate ?? -1) || a.schoolCode.localeCompare(b.schoolCode));
}

/**
 * @param areaRows every school-month row for the selected district/block (all months)
 * @param months   all reporting months in the data, oldest first
 */
export function buildReview(areaRows: SchoolMonth[], months: string[], filters: ReviewFilters): ReviewResponse {
  const sel = toSelection(filters.grade, filters.subject, filters.excludeSuspect ?? false);
  const monthIndex = months.indexOf(filters.month);
  const previousMonth = monthIndex > 0 ? months[monthIndex - 1] : null;

  const byMonth = groupBy(areaRows, (r) => r.month);
  const currentRows = byMonth.get(filters.month) ?? [];
  const previousRows = previousMonth ? (byMonth.get(previousMonth) ?? []) : [];

  const trend = months.map((m) => snapshot(byMonth.get(m) ?? [], m, sel));
  const current = trend[monthIndex];
  const previous = previousMonth ? trend[monthIndex - 1] : null;

  const change = changeBetween(current, previous);
  const districts = filters.district
    ? null
    : buildGeoTable('district', currentRows, previousRows, filters.month, previousMonth, sel);
  const blocks = buildGeoTable('block', currentRows, previousRows, filters.month, previousMonth, sel);

  const dataQuality = checkDataQuality(currentRows, filters.month, sel);
  const areasBelow = districts ?? (filters.block ? [] : blocks);
  const selectedName = filters.block
    ? `${filters.block.replace(`${filters.district} - `, '')} (${filters.district})`
    : (filters.district ?? 'all districts');

  const review: Omit<ReviewResponse, 'summary'> = {
    filters,
    previousMonth,
    current,
    previous,
    change,
    trend,
    districts,
    blocks,
    schools: filters.block ? buildSchoolRows(currentRows, sel) : null,
    // The sentences and actions talk about the level below the selected area.
    attention: buildAttention({
      current,
      previousMonth,
      change,
      areas: areasBelow,
      dataQuality,
      excludeSuspect: sel.excludeSuspect,
    }),
    actions: buildReviewActions(filters, areasBelow, {
      name: selectedName,
      metrics: current.metrics,
      indicators: current.assessment.indicators,
    }),
    dataQuality,
  };
  return { ...review, summary: writeReviewSummary(review) };
}
