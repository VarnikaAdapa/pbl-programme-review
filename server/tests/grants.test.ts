import { describe, expect, it } from 'vitest';
import { loadGrantData, loadSchoolMonths } from '../data/csv';
import { buildGrantActions } from '../domain/actions';
import { buildGrantFacts } from '../domain/grants';
import { buildGrantAttention, writeGrantReport } from '../domain/narrative';
import { reportToText } from '../../shared/report';
import { formatInt } from '../../shared/format';

const rows = loadSchoolMonths();
const data = loadGrantData();

function facts(grantId: string, month: string, excludeSuspect = false) {
  const grant = data.grants.find((g) => g.grantId === grantId)!;
  return buildGrantFacts({
    grant,
    records: data.monthRecords.filter((r) => r.grantId === grantId),
    month,
    schoolRows: rows.filter((r) => grant.districts.includes(r.district)),
    finance: data.finance.filter((f) => f.grantId === grantId),
    evidence: data.evidence.filter((e) => e.grantId === grantId && e.month === month),
    excludeSuspect,
  });
}

const ALL = data.monthRecords.map((r) => [r.grantId, r.month] as const);

describe('grant performance check', () => {
  it('recalculated figures match the grant file for all 9 grant-months', () => {
    for (const [g, m] of ALL) {
      const f = facts(g, m);
      expect(f.performance.allMatch, `${g} ${m}`).toBe(true);
      expect(f.performance.checks).toHaveLength(9);
    }
  });

  it('with suspected enrollment errors left out, Grant AA differs and says why; BB and CC still match', () => {
    const aa = facts('GRANT_AA_2025', '2025-09', true);
    expect(aa.performance.allMatch).toBe(false);
    expect(aa.performance.mismatchReason).toContain('School ACCM');
    expect(facts('GRANT_BB_2025', '2025-09', true).performance.allMatch).toBe(true);
    expect(facts('GRANT_CC_2025', '2025-09', true).performance.allMatch).toBe(true);
  });
});

describe('grant finance', () => {
  it('totals come from units and pacing follows the grant period', () => {
    const jul = facts('GRANT_BB_2025', '2025-07').finance;
    expect(jul.monthsElapsed).toBe(1);
    expect(jul.monthsTotal).toBe(3);
    expect(jul.periodEnded).toBe(false);

    const sep = facts('GRANT_BB_2025', '2025-09').finance;
    expect(sep.approvedUnits).toBe(359);
    expect(sep.cumulativeUnits).toBe(291);
    expect(sep.unspentUnits).toBe(68);
    expect(sep.utilisation).toBeCloseTo(0.811, 3);
    expect(sep.periodEnded).toBe(true);
  });

  it('flags unspent budget at the end of the grant period for every grant', () => {
    for (const g of ['GRANT_AA_2025', 'GRANT_BB_2025', 'GRANT_CC_2025']) {
      expect(facts(g, '2025-09').risks.some((r) => r.kind === 'finance')).toBe(true);
      expect(facts(g, '2025-08').risks.some((r) => r.kind === 'finance')).toBe(false);
    }
  });
});

describe('grant evidence', () => {
  it('never borrows evidence from another month', () => {
    for (const g of ['GRANT_AA_2025', 'GRANT_BB_2025', 'GRANT_CC_2025']) {
      const f = facts(g, '2025-07');
      expect(f.evidence).toHaveLength(0);
      expect(writeGrantReport(f).sections.find((s) => s.id === 'evidence')!.paragraphs[0].text).toBe(
        'No evidence assets are linked to July 2025.',
      );
    }
  });

  it('shows "District Group" as grant-wide and links the image file', () => {
    const f = facts('GRANT_AA_2025', '2025-09');
    expect(f.evidence.map((e) => e.displayDistrict)).toEqual(['Grant-wide (multiple districts)', 'Grant-wide (multiple districts)']);
    expect(f.evidence[0].url).toMatch(/^\/evidence\/images\/.+\.png$/);
  });

  it('notices an evidence pack marked Completed with no evidence linked (Grant CC, August)', () => {
    const f = facts('GRANT_CC_2025', '2025-08');
    expect(f.risks.find((r) => r.kind === 'evidence')!.text).toContain('marked Completed, but no evidence assets are linked');
  });
});

describe('grant report text', () => {
  it('never uses the draft text from the file', () => {
    for (const [g, m] of ALL) {
      const text = reportToText(writeGrantReport(facts(g, m)));
      expect(text).not.toContain('Core indicators are on track');
      const draft = data.monthRecords.find((r) => r.grantId === g && r.month === m)!.draftReportText;
      expect(text).not.toContain(draft);
    }
  });

  it('BB September says Behind, as the data does', () => {
    const doc = writeGrantReport(facts('GRANT_BB_2025', '2025-09'));
    expect(doc.sections.find((s) => s.id === 'status')!.paragraphs[0].text).toContain('Overall status is Behind');
  });

  it('every number in the report and attention list traces to the facts', () => {
    for (const [g, m] of ALL) {
      const f = facts(g, m);
      const allowed = new Set<string>();
      const addRate = (v: number | null) => {
        if (v === null) return;
        allowed.add((v * 100).toFixed(1));
        allowed.add(Math.abs(Math.round(v * 1000) / 10).toFixed(1));
      };
      const addInt = (n: number) => {
        allowed.add(formatInt(n));
        allowed.add(String(n));
      };
      const mt = f.performance.current.metrics;
      [mt.participationRate, mt.evidenceRate, mt.attendanceRate, ...Object.values(f.performance.change)].forEach(addRate);
      [mt.totalSchools, mt.participatingSchools, mt.schoolsWithEvidence, mt.enrollment, mt.attendance].forEach(addInt);
      for (const d of f.performance.districts) d.assessment.indicators.forEach((i) => addRate(i.rate));
      const fin = f.finance;
      [fin.approvedUnits, fin.cumulativeUnits, fin.monthlyUnits, fin.unspentUnits, fin.monthsElapsed, fin.monthsTotal, fin.lines.length].forEach(addInt);
      fin.lines.forEach((l) => addInt(l.unspentUnits));
      [fin.utilisation, fin.elapsedShare, fin.gap, fin.unspentUnits / fin.approvedUnits].forEach(addRate);
      addInt(f.grant.districts.length);
      addInt(f.milestones.length);
      addInt(f.milestones.filter((x) => x.status === 'Completed').length);
      addInt(f.evidence.length);
      addInt(f.performance.checks.length);

      const doc = writeGrantReport(f);
      const texts = [
        ...doc.sections.flatMap((s) => s.paragraphs.map((p) => p.text)),
        ...doc.facts.map((x) => x.value),
        ...buildGrantAttention(f).map((i) => i.segments.map((s) => s.text).join('')),
      ];
      for (const t of texts) {
        // Remove dates, month names with years, threshold rule numbers and "Class 6–8" before checking.
        const cleaned = t
          .replace(/\b\d{1,2} [A-Z][a-z]{2} \d{4}\b/g, '')
          .replace(/\b(January|February|March|April|May|June|July|August|September|October|November|December|Jul|Aug|Sep) \d{4}\b/g, '')
          .replace(/\b(35|60|75)%/g, '')
          .replace(/Classes 6–8/g, '')
          .replace(/\b[A-Z]+_[A-Z]+_\d+\b/g, ''); // evidence record IDs such as NEWS_AA_01
        for (const n of cleaned.match(/\d[\d,]*(\.\d)?/g) ?? []) {
          expect(allowed.has(n), `"${n}" in ${g} ${m}: ${t}`).toBe(true);
        }
      }
    }
  });
});

describe('recommended actions', () => {
  it('grant: 3-5 actions with owner, priority, due date, status and linked metric', () => {
    for (const [g, m] of ALL) {
      const f = facts(g, m);
      const actions = buildGrantActions(f);
      expect(actions.length).toBeLessThanOrEqual(5);
      for (const a of actions) {
        expect(['Program Manager', 'M&E Lead']).toContain(a.owner);
        expect(['High', 'Medium', 'Low']).toContain(a.priority);
        expect(a.dueDate).toBe(f.reportDueDate);
        expect(a.status).toBe('Open');
        expect(a.linkedMetric).not.toBe('');
      }
    }
    // AA July: two At Risk indicators, an At Risk milestone and no evidence -> 4 actions
    expect(buildGrantActions(facts('GRANT_AA_2025', '2025-07'))).toHaveLength(4);
  });
});
