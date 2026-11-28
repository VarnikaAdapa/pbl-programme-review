// Dashboard metrics. Pure functions: rows in, numbers out.
//
// Grade/subject rule (see README > Assumptions):
//   - Enrollment and attendance come from the matching class/subject COLUMNS of every school in the area.
//   - School counts (participating, with evidence) use what the school REPORTED in the
//     "classes" and "subject" answers.
//   - Total schools is always every school in the area.
// With no grade/subject filter this reproduces the file's own "Derived:" totals exactly.

import {
  GRADES,
  SUBJECTS,
  type AreaMetrics,
  type DataQualityNote,
  type Grade,
  type RiskLabel,
  type SchoolMonth,
  type Subject,
  type SuspectSchool,
} from '../../shared/types';
import { compareDistrictNames } from '../../shared/format';
import { classify } from './risk';

export interface Selection {
  grades: Grade[];
  subjects: Subject[];
  excludeSuspect: boolean; // leave suspected enrollment errors out of enrollment and attendance
}

/** Turn the optional grade/subject filters into explicit lists ("all" when empty). */
export function toSelection(grade?: Grade, subject?: Subject, excludeSuspect = false): Selection {
  return {
    grades: grade ? [grade] : GRADES,
    subjects: subject ? [subject] : SUBJECTS,
    excludeSuspect,
  };
}

/**
 * A single class with more than this many students is treated as a likely typing error.
 * In the data, 4 schools have one class above 4,000 while their other classes have 11-60;
 * the next largest single class anywhere is 513.
 */
export const SUSPECT_CLASS_ENROLLMENT = 1000;

/** The class whose enrollment looks like a typing error, or null. */
export function suspectEnrollmentClass(s: SchoolMonth): Grade | null {
  for (const g of GRADES) {
    if (s.enrollment[g] > SUSPECT_CLASS_ENROLLMENT) return g;
  }
  return null;
}

/** a / b, or null when there is nothing to divide by. */
export function ratio(a: number, b: number): number | null {
  return b > 0 ? a / b : null;
}

export function emptyLabelCounts(): Record<RiskLabel, number> {
  return { 'On Track': 0, Behind: 0, 'At Risk': 0, Critical: 0 };
}

/** Enrollment of the selected classes for one school. */
export function schoolEnrollment(s: SchoolMonth, sel: Selection): number {
  let total = 0;
  for (const g of sel.grades) total += s.enrollment[g];
  return total;
}

/** Session attendance of the selected classes and subjects for one school. */
export function schoolAttendance(s: SchoolMonth, sel: Selection): number {
  let total = 0;
  for (const g of sel.grades) {
    for (const subj of sel.subjects) total += s.attendance[g][subj];
  }
  return total;
}

/** Did the school report running PBL in at least one selected class and subject? */
export function reportedForSelection(s: SchoolMonth, sel: Selection): boolean {
  return (
    s.reportedGrades.some((g) => sel.grades.includes(g)) &&
    s.reportedSubjects.some((subj) => sel.subjects.includes(subj))
  );
}

export function computeMetrics(rows: SchoolMonth[], sel: Selection): AreaMetrics {
  let participating = 0;
  let withEvidence = 0;
  let enrollment = 0;
  let attendance = 0;
  let pblEnrollment = 0;
  let pblAttendance = 0;
  let suspect = 0;
  let excluded = 0;
  const schoolsByLabel = emptyLabelCounts();
  const subjectsCounted = sel.subjects.length;

  for (const s of rows) {
    const enr = schoolEnrollment(s, sel);
    const att = schoolAttendance(s, sel);
    const isSuspect = suspectEnrollmentClass(s) !== null;
    if (isSuspect) suspect += 1;
    // With the switch on, suspected errors stay in school counts but not in enrollment/attendance.
    const countInRates = !(sel.excludeSuspect && isSuspect);
    if (!countInRates) excluded += 1;

    if (countInRates) {
      enrollment += enr;
      attendance += att;
    }

    const reported = reportedForSelection(s, sel);
    if (s.pblConducted && reported) {
      participating += 1;
      if (countInRates) {
        pblEnrollment += enr;
        pblAttendance += att;
      }
    }
    if (s.evidenceSubmitted && reported) withEvidence += 1;

    // A single school's participation and evidence are yes/no, so a school's own
    // label uses its attendance rate. This matches the file's "Derived: Risk status".
    const schoolRate = ratio(att, enr * subjectsCounted);
    if (countInRates && schoolRate !== null) schoolsByLabel[classify(schoolRate)] += 1;
  }

  return {
    totalSchools: rows.length,
    participatingSchools: participating,
    schoolsWithEvidence: withEvidence,
    participationRate: ratio(participating, rows.length),
    evidenceRate: ratio(withEvidence, rows.length),
    evidenceFollowThrough: ratio(withEvidence, participating),
    enrollment,
    attendance,
    subjectsCounted,
    attendanceRate: ratio(attendance, enrollment * subjectsCounted),
    attendanceRatePbl: ratio(pblAttendance, pblEnrollment * subjectsCounted),
    schoolsByLabel,
    suspectEnrollmentSchools: suspect,
    excludedFromRates: excluded,
  };
}

/**
 * Data-quality check: schools that ran PBL but have attendance recorded for a class
 * they did not list in "In which class/classes did you conduct the PBL project?".
 */
export function hasUnlistedClassAttendance(s: SchoolMonth): boolean {
  return (
    s.pblConducted &&
    GRADES.some((g) => !s.reportedGrades.includes(g) && s.attendance[g].math + s.attendance[g].science > 0)
  );
}

/**
 * Data-quality checks for one month of an area:
 *  - schools that ran PBL but recorded attendance in classes they did not list;
 *  - schools with a class enrollment so large it is probably a typing error,
 *    with the attendance rate both including and excluding them.
 */
export function checkDataQuality(rows: SchoolMonth[], month: string, sel: Selection): DataQualityNote {
  let pblSchools = 0;
  let flagged = 0;
  const suspectSchools: SuspectSchool[] = [];
  for (const s of rows) {
    if (s.pblConducted) pblSchools += 1;
    if (hasUnlistedClassAttendance(s)) flagged += 1;
    const g = suspectEnrollmentClass(s);
    if (g !== null) {
      suspectSchools.push({
        schoolCode: s.schoolCode,
        schoolName: s.schoolName,
        district: s.district,
        block: s.block,
        grade: g,
        classEnrollment: s.enrollment[g],
      });
    }
  }
  // Fixed order (district, then school code) so the result does not depend on row order.
  suspectSchools.sort((a, b) => compareDistrictNames(a.district, b.district) || a.schoolCode.localeCompare(b.schoolCode));
  const withSuspect = suspectSchools.length ? computeMetrics(rows, { ...sel, excludeSuspect: false }).attendanceRate : null;
  const withoutSuspect = suspectSchools.length ? computeMetrics(rows, { ...sel, excludeSuspect: true }).attendanceRate : null;
  return {
    month,
    pblSchools,
    schoolsWithUnlistedClassAttendance: flagged,
    suspectSchools,
    attendanceRateIncludingSuspect: withSuspect,
    attendanceRateExcludingSuspect: withoutSuspect,
  };
}
