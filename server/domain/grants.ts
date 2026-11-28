// Grant reporting facts. Pure functions: rows in, facts out.
//
// - Performance is recalculated from the school data for the grant's districts and
//   compared with the values given in the grant file.
// - Finance totals are calculated from units (the file only gives per-line rates).
// - Spending is compared with a straight line over the grant period (our rule).
// - Evidence is only what is tagged to this grant AND this month; nothing is borrowed from other months.
// - The file's draft_report_text is never used.

import type {
  EvidenceAsset,
  EvidenceItem,
  FactCheck,
  FinanceRow,
  FinanceSummary,
  Grant,
  GrantFacts,
  GrantMonthRecord,
  GrantRisk,
  Indicator,
  MonthSnapshot,
  SchoolMonth,
} from '../../shared/types';
import { formatDate, formatInt, formatMonth, formatPct } from '../../shared/format';
import { checkDataQuality, toSelection } from './metrics';
import { buildGeoTable, changeBetween, snapshot } from './review';

export interface GrantInput {
  grant: Grant;
  records: GrantMonthRecord[]; // all months for this grant
  month: string;
  schoolRows: SchoolMonth[]; // all months, grant districts only
  finance: FinanceRow[]; // all months for this grant
  evidence: EvidenceAsset[]; // this grant and month only
  excludeSuspect: boolean;
}

/** Rates in the file have 4 decimals; treat anything closer than half of that as equal. */
const RATE_TOLERANCE = 0.00005;

function monthNumber(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return y * 12 + (m - 1);
}

export function compareWithFile(current: MonthSnapshot, record: GrantMonthRecord): FactCheck[] {
  const m = current.metrics;
  const f = record.file;
  const count = (field: string, computed: number, file: number): FactCheck => ({
    field, computed: formatInt(computed), file: formatInt(file), matches: computed === file,
  });
  const rate = (field: string, computed: number | null, file: number): FactCheck => ({
    field,
    computed: computed === null ? '–' : `${(computed * 100).toFixed(2)}%`,
    file: `${(file * 100).toFixed(2)}%`,
    matches: computed !== null && Math.abs(computed - file) < RATE_TOLERANCE,
  });
  return [
    count('Schools in grant districts', m.totalSchools, f.sampledSchoolRecords),
    count('Schools that ran PBL', m.participatingSchools, f.schoolsCompletedPbl),
    rate('PBL completion rate', m.participationRate, f.pblCompletionRate),
    count('Schools with evidence', m.schoolsWithEvidence, f.schoolsWithEvidence),
    rate('Evidence submission rate', m.evidenceRate, f.evidenceSubmissionRate),
    count('Total enrollment', m.enrollment, f.totalEnrollment),
    count('Total attendance', m.attendance, f.totalAttendance),
    rate('Attendance rate', m.attendanceRate, f.attendanceRate),
    {
      field: 'Risk status',
      computed: current.assessment.overall ?? '–',
      file: f.riskStatus,
      matches: current.assessment.overall === f.riskStatus,
    },
  ];
}

export function summariseFinance(grant: Grant, rows: FinanceRow[], month: string): FinanceSummary {
  const lines = rows
    .filter((r) => r.month === month)
    .map((r) => ({
      budgetLine: r.budgetLine,
      approvedUnits: r.approvedUnits,
      monthlyUnits: r.monthlyUtilizedUnits,
      cumulativeUnits: r.cumulativeUtilizedUnits,
      unspentUnits: r.approvedUnits - r.cumulativeUtilizedUnits,
      fileRate: r.fileCumulativeUtilizationRate,
    }));
  const sum = (key: 'approvedUnits' | 'monthlyUnits' | 'cumulativeUnits' | 'unspentUnits') =>
    lines.reduce((t, l) => t + l[key], 0);

  const approvedUnits = sum('approvedUnits');
  const cumulativeUnits = sum('cumulativeUnits');
  const utilisation = approvedUnits > 0 ? cumulativeUnits / approvedUnits : 0;

  const start = monthNumber(grant.periodStart.slice(0, 7));
  const end = monthNumber(grant.periodEnd.slice(0, 7));
  const monthsTotal = end - start + 1;
  const monthsElapsed = Math.min(Math.max(monthNumber(month) - start + 1, 0), monthsTotal);
  const elapsedShare = monthsElapsed / monthsTotal;

  return {
    lines,
    approvedUnits,
    monthlyUnits: sum('monthlyUnits'),
    cumulativeUnits,
    unspentUnits: sum('unspentUnits'),
    utilisation,
    monthsElapsed,
    monthsTotal,
    elapsedShare,
    gap: utilisation - elapsedShare,
    periodEnded: monthNumber(month) >= end,
  };
}

export function toEvidenceItem(e: EvidenceAsset): EvidenceItem {
  return {
    ...e,
    displayDistrict: e.district === 'District Group' ? 'Grant-wide (multiple districts)' : e.district,
    url: `/evidence/${e.relativePath}`,
  };
}

const isEvidenceMilestone = (name: string) => /evidence/i.test(name);

export function buildGrantFacts(input: GrantInput): GrantFacts {
  const { grant, month, excludeSuspect } = input;
  const records = [...input.records].sort((a, b) => a.month.localeCompare(b.month));
  const months = records.map((r) => r.month);
  const record = records.find((r) => r.month === month)!;
  const index = months.indexOf(month);
  const previousMonth = index > 0 ? months[index - 1] : null;

  const sel = toSelection(undefined, undefined, excludeSuspect);
  const currentRows = input.schoolRows.filter((r) => r.month === month);
  const previousRows = previousMonth ? input.schoolRows.filter((r) => r.month === previousMonth) : [];
  const current = snapshot(currentRows, month, sel);
  const previous = previousMonth ? snapshot(previousRows, previousMonth, sel) : null;
  const districts = buildGeoTable('district', currentRows, previousRows, month, previousMonth, sel);

  // Check against the grant file
  const checks = compareWithFile(current, record);
  const allMatch = checks.every((c) => c.matches);
  const suspectSchools = checkDataQuality(currentRows, month, sel).suspectSchools;
  let mismatchReason: string | null = null;
  if (!allMatch) {
    mismatchReason =
      excludeSuspect && suspectSchools.length > 0
        ? `Suspected enrollment errors are left out (${suspectSchools.map((s) => s.schoolName).join(', ')}), so enrollment-based figures differ from the grant file, which includes them.`
        : 'Recalculated figures differ from the grant file.';
  }

  const finance = summariseFinance(grant, input.finance, month);
  const evidence = input.evidence.map(toEvidenceItem);
  const monthName = formatMonth(month);

  // Risks: only from computed facts and file statuses
  const risks: GrantRisk[] = [];
  for (const ind of current.assessment.indicators) {
    if (ind.risk === null || ind.risk === 'On Track') continue;
    const lowest = lowestDistrict(districts, ind.indicator);
    risks.push({
      kind: 'indicator',
      text:
        `${ind.name} is ${ind.risk} at ${formatPct(ind.rate)}` +
        (lowest ? `; lowest in ${lowest.name} (${formatPct(lowest.rate)}).` : '.'),
      source: `Risk rules; school responses by district, ${monthName}.`,
    });
  }
  for (const ms of record.milestones) {
    if (ms.status !== 'Completed') {
      risks.push({
        kind: 'milestone',
        text: `Milestone "${ms.name}" is ${ms.status} (owner: ${ms.owner}).`,
        source: `Milestone summary, ${monthName}.`,
      });
    }
  }
  const packDone = record.milestones.some((ms) => isEvidenceMilestone(ms.name) && ms.status === 'Completed');
  if (evidence.length === 0) {
    risks.push({
      kind: 'evidence',
      text: packDone
        ? `The evidence pack is marked Completed, but no evidence assets are linked to ${monthName} in the evidence index.`
        : `No evidence assets are linked to ${monthName}.`,
      source: `Evidence and media index${packDone ? ' and milestone summary' : ''}, ${monthName}.`,
    });
  }
  if (finance.periodEnded && finance.unspentUnits > 0) {
    risks.push({
      kind: 'finance',
      text: `${formatInt(finance.unspentUnits)} of ${formatInt(finance.approvedUnits)} budget units (${formatPct(
        finance.unspentUnits / finance.approvedUnits,
      )}) were unspent when the grant period ended on ${formatDate(grant.periodEnd)}.`,
      source: `Finance records, cumulative units to ${monthName}.`,
    });
  }

  return {
    grant,
    month,
    months,
    previousMonth,
    reportDueDate: record.reportDueDate,
    reportStatus: record.reportStatus,
    excludeSuspect,
    performance: {
      current,
      change: changeBetween(current, previous),
      checks,
      allMatch,
      mismatchReason,
      districts,
      suspectSchools,
    },
    finance,
    milestones: record.milestones,
    evidence,
    risks,
  };
}

/** The district with the lowest rate on one indicator. */
export function lowestDistrict(
  districts: GrantFacts['performance']['districts'],
  indicator: Indicator,
): { name: string; rate: number } | null {
  let best: { name: string; rate: number } | null = null;
  for (const d of districts) {
    const rate = d.assessment.indicators.find((i) => i.indicator === indicator)?.rate ?? null;
    if (rate !== null && (best === null || rate < best.rate)) best = { name: d.name, rate };
  }
  return best;
}

export function highestDistrict(
  districts: GrantFacts['performance']['districts'],
  indicator: Indicator,
): { name: string; rate: number } | null {
  let best: { name: string; rate: number } | null = null;
  for (const d of districts) {
    const rate = d.assessment.indicators.find((i) => i.indicator === indicator)?.rate ?? null;
    if (rate !== null && (best === null || rate > best.rate)) best = { name: d.name, rate };
  }
  return best;
}

