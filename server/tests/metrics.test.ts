import { describe, expect, it } from 'vitest';
import { loadGrantData, loadSchoolMonths, parseGrades, parseMilestones, parseSubjects } from '../data/csv';
import { checkDataQuality, computeMetrics, toSelection } from '../domain/metrics';
import { buildReview } from '../domain/review';
import { assess, classify, explain } from '../domain/risk';
import { attentionText } from '../domain/attention';
import { previousOverall } from '../domain/summary';
import { formatInt } from '../../shared/format';

const rows = loadSchoolMonths();
const months = ['2025-07', '2025-08', '2025-09'];
const inMonth = (m: string) => rows.filter((r) => r.month === m);

describe('risk thresholds', () => {
  it('uses the brief thresholds, inclusive at the lower edge', () => {
    expect(classify(0.75)).toBe('On Track');
    expect(classify(0.7499)).toBe('Behind');
    expect(classify(0.6)).toBe('Behind');
    expect(classify(0.5999)).toBe('At Risk');
    expect(classify(0.35)).toBe('At Risk');
    expect(classify(0.3499)).toBe('Critical');
    expect(classify(0)).toBe('Critical');
  });

  it('explains a label in plain words', () => {
    expect(explain('Attendance', 0.4688)).toBe('At Risk: attendance 46.9% is between 35% and 60%.');
    expect(explain('Participation', 0.9213)).toBe('On Track: participation 92.1% is at or above 75%.');
  });
});

describe('CSV import', () => {
  it('reads 2,300 schools in each of the three months', () => {
    expect(rows).toHaveLength(6900);
    for (const m of months) expect(inMonth(m)).toHaveLength(2300);
  });

  it('parses survey answers', () => {
    expect(parseGrades('Classes 6, 7 and 8')).toEqual([6, 7, 8]);
    expect(parseGrades('Classes 6 and 8')).toEqual([6, 8]);
    expect(parseGrades('Not conducted')).toEqual([]);
    expect(parseGrades('Class 9')).toBeNull();
    expect(parseSubjects('Science')).toEqual(['science']);
    expect(parseSubjects('Art')).toBeNull();
    expect(parseMilestones('Monthly review completed: Completed (Program Manager) | Evidence pack prepared: At Risk (M&E Lead)')).toEqual([
      { name: 'Monthly review completed', status: 'Completed', owner: 'Program Manager' },
      { name: 'Evidence pack prepared', status: 'At Risk', owner: 'M&E Lead' },
    ]);
  });
});

describe('metrics with no filters reproduce the file', () => {
  const all = toSelection();

  it('matches the file totals and attendance rate for every month', () => {
    for (const m of months) {
      const monthRows = inMonth(m);
      const metrics = computeMetrics(monthRows, all);
      const fileEnrollment = monthRows.reduce((t, r) => t + r.fileTotalEnrollment, 0);
      const fileAttendance = monthRows.reduce((t, r) => t + r.fileTotalAttendance, 0);
      expect(metrics.enrollment).toBe(fileEnrollment);
      expect(metrics.attendance).toBe(fileAttendance);
      expect(metrics.attendanceRate).toBeCloseTo(fileAttendance / (2 * fileEnrollment), 10);
    }
  });

  it('gives each school the same label as the file\'s "Derived: Risk status"', () => {
    for (const r of rows) {
      const m = computeMetrics([r], all);
      const label = Object.entries(m.schoolsByLabel).find(([, n]) => n === 1)![0];
      expect(label).toBe(r.fileRiskStatus);
    }
  });

  it('July headline numbers', () => {
    const m = computeMetrics(inMonth('2025-07'), all);
    expect(m.totalSchools).toBe(2300);
    expect(m.participatingSchools).toBe(1687);
    expect(m.schoolsWithEvidence).toBe(1074);
    expect(m.evidenceRate).toBeCloseTo(0.467, 3); // headline: of all schools
    expect(m.evidenceFollowThrough).toBeCloseTo(0.637, 3); // secondary: of schools that ran PBL
  });
});

describe('grade and subject filters', () => {
  const july = inMonth('2025-07');
  const total = computeMetrics(july, toSelection());

  it('class 6 + 7 + 8 add up to the total', () => {
    const parts = ([6, 7, 8] as const).map((g) => computeMetrics(july, toSelection(g)));
    expect(parts.reduce((t, p) => t + p.enrollment, 0)).toBe(total.enrollment);
    expect(parts.reduce((t, p) => t + p.attendance, 0)).toBe(total.attendance);
  });

  it('math + science attendance add up to the total, and use one session per student', () => {
    const math = computeMetrics(july, toSelection(undefined, 'math'));
    const science = computeMetrics(july, toSelection(undefined, 'science'));
    expect(math.attendance + science.attendance).toBe(total.attendance);
    expect(math.subjectsCounted).toBe(1);
    expect(math.attendanceRate).toBeCloseTo(math.attendance / math.enrollment, 10);
  });

  it('keeps every school in the denominator for participation', () => {
    const class7 = computeMetrics(july, toSelection(7));
    expect(class7.totalSchools).toBe(2300);
    expect(class7.participatingSchools).toBe(july.filter((r) => r.pblConducted && r.reportedGrades.includes(7)).length);
  });
});

describe('data quality note', () => {
  it('counts schools with attendance in classes they did not list', () => {
    const july = checkDataQuality(inMonth('2025-07'), '2025-07', toSelection());
    expect(july.pblSchools).toBe(1687);
    expect(july.schoolsWithUnlistedClassAttendance).toBe(551);
    expect(checkDataQuality(inMonth('2025-08'), '2025-08', toSelection()).schoolsWithUnlistedClassAttendance).toBe(625);
    expect(checkDataQuality(inMonth('2025-09'), '2025-09', toSelection()).schoolsWithUnlistedClassAttendance).toBe(682);
  });

  it('finds the 4 schools with a class enrollment above 1,000', () => {
    const dq = checkDataQuality(inMonth('2025-09'), '2025-09', toSelection());
    expect(dq.suspectSchools.map((s) => s.schoolName).sort()).toEqual(['School AALP', 'School ABWR', 'School ACCM', 'School ADHI']);
    expect(dq.attendanceRateIncludingSuspect).toBeCloseTo(0.606, 3);
    expect(dq.attendanceRateExcludingSuspect).toBeCloseTo(0.628, 3);
  });
});

describe('exclude suspected enrollment errors (switch)', () => {
  const aa = rows.filter((r) => r.district === 'District AA');

  it('is off by default, so figures match the file', () => {
    const review = buildReview(aa, months, { month: '2025-09', district: 'District AA' });
    expect(review.current.metrics.attendanceRate).toBeCloseTo(0.301, 3);
    expect(review.current.assessment.overall).toBe('Critical');
  });

  it('when on, leaves them out of enrollment and attendance but not school counts', () => {
    const off = buildReview(aa, months, { month: '2025-09', district: 'District AA' });
    const on = buildReview(aa, months, { month: '2025-09', district: 'District AA', excludeSuspect: true });
    expect(on.current.metrics.attendanceRate).toBeCloseTo(0.591, 3);
    expect(on.current.assessment.overall).toBe('At Risk');
    expect(on.current.metrics.totalSchools).toBe(off.current.metrics.totalSchools);
    expect(on.current.metrics.participatingSchools).toBe(off.current.metrics.participatingSchools);
    expect(on.current.metrics.excludedFromRates).toBe(1);
    expect(on.attention.find((i) => i.kind === 'data-quality')).toBeDefined();
  });
});

describe('district risk labels', () => {
  it('July: 13 districts are Critical on evidence submission', () => {
    const review = buildReview(rows, months, { month: '2025-07' });
    const critical = review.districts!.filter(
      (d) => d.assessment.indicators.find((i) => i.indicator === 'evidence')!.risk === 'Critical',
    );
    expect(critical).toHaveLength(13);
  });

  it('ranks the worst overall label first', () => {
    const review = buildReview(rows, months, { month: '2025-09' });
    const order = ['Critical', 'At Risk', 'Behind', 'On Track'];
    const ranks = review.districts!.map((d) => order.indexOf(d.assessment.overall!));
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
    expect(review.districts![0].priorityRank).toBe(1);
  });

  it('has no month-over-month change for the first month', () => {
    const review = buildReview(rows, months, { month: '2025-07' });
    expect(review.previousMonth).toBeNull();
    expect(review.change.attendance).toBeNull();
  });
});

describe('grant labels', () => {
  it('worst-of-three on recomputed school data reproduces all 9 grant risk labels', () => {
    const { grants, monthRecords } = loadGrantData();
    for (const rec of monthRecords) {
      const grant = grants.find((g) => g.grantId === rec.grantId)!;
      const schools = rows.filter((r) => r.month === rec.month && grant.districts.includes(r.district));
      const m = computeMetrics(schools, toSelection());
      expect(m.totalSchools).toBe(rec.file.sampledSchoolRecords);
      expect(m.participatingSchools).toBe(rec.file.schoolsCompletedPbl);
      expect(m.schoolsWithEvidence).toBe(rec.file.schoolsWithEvidence);
      expect(m.enrollment).toBe(rec.file.totalEnrollment);
      expect(m.attendance).toBe(rec.file.totalAttendance);
      expect(assess(m).overall).toBe(rec.file.riskStatus);
    }
  });
});

describe('what needs attention', () => {
  it('writes rule-based sentences for September, all districts', () => {
    const review = buildReview(rows, months, { month: '2025-09' });
    const text = review.attention.map(attentionText);
    expect(text[0]).toBe(
      'Overall Behind. The weakest indicator is attendance at 60.6%; participation 92.1% (On Track) and evidence submission 75.4% (On Track).',
    );
    expect(text[1]).toBe('Since Aug 2025: participation +9.6 pts, evidence submission +14.7 pts, attendance +8.5 pts.');
    expect(text[2]).toMatch(/^3 of 38 districts are Critical: District AF, District AA and District AG\. 14 more are At Risk\.$/);
    const gap = review.attention.find((i) => i.kind === 'evidence-gap')!;
    expect(attentionText(gap)).toBe('385 of 2,119 schools that ran PBL did not submit evidence (follow-through 81.8%).');
    expect(attentionText(review.attention.find((i) => i.kind === 'data-quality')!)).toBe(
      '4 schools report more than 1,000 students in one class, probably a typing error: School ABWR (District D, Class 6: 4,626), ' +
        'School ADHI (District M, Class 7: 4,136), School ACCM (District S, Class 8: 4,410) and 1 more. ' +
        'Attendance is 60.6% with them and 62.8% without. They are currently included, as in the file.',
    );
  });

  it('links area names so the user can drill down', () => {
    const review = buildReview(rows, months, { month: '2025-09' });
    const labels = review.attention.find((i) => i.kind === 'labels')!;
    expect(labels.segments.filter((s) => s.link).map((s) => s.link!.district)).toEqual(['District AF', 'District AA', 'District AG']);
  });

  it('says there is no change in the first month', () => {
    const review = buildReview(rows, months, { month: '2025-07' });
    expect(review.attention.some((i) => i.kind === 'first-month')).toBe(true);
    expect(review.attention.some((i) => i.kind === 'drop')).toBe(false);
  });

  it('every number in the sentences is a figure from the review', () => {
    const review = buildReview(rows.filter((r) => r.district === 'District T'), months, { month: '2025-08', district: 'District T' });
    const allowed = new Set<string>();
    const add = (v: number | null) => {
      if (v === null) return;
      allowed.add((v * 100).toFixed(1));
      allowed.add((Math.abs(Math.round(v * 1000) / 10)).toFixed(1));
    };
    const snap = review.current;
    [snap.metrics.participationRate, snap.metrics.evidenceRate, snap.metrics.attendanceRate, snap.metrics.evidenceFollowThrough,
      review.change.participation, review.change.evidence, review.change.attendance].forEach(add);
    for (const b of review.blocks) {
      [b.metrics.participationRate, b.metrics.evidenceRate, b.metrics.attendanceRate, b.change.participation, b.change.evidence, b.change.attendance].forEach(add);
      allowed.add(String(b.metrics.totalSchools));
    }
    allowed.add(String(review.blocks.length));
    for (const label of ['Critical', 'At Risk', 'Behind', 'On Track']) {
      allowed.add(String(review.blocks.filter((b) => b.assessment.overall === label).length));
    }
    allowed.add(formatInt(snap.metrics.participatingSchools));
    allowed.add(formatInt(snap.metrics.participatingSchools - snap.metrics.schoolsWithEvidence));
    for (const item of review.attention) {
      const text = attentionText(item).replace(/Block \d+/g, '').replace(/Aug 2025|Sep 2025|Jul 2025/g, '');
      for (const n of text.match(/\d[\d,]*(\.\d)?/g) ?? []) {
        expect(allowed.has(n), `"${n}" in: ${attentionText(item)}`).toBe(true);
      }
    }
  });
});

describe('block level', () => {
  it('lists the schools of a selected block', () => {
    const review = buildReview(rows.filter((r) => r.block === 'District S - Block 007'), months, {
      month: '2025-09', district: 'District S', block: 'District S - Block 007',
    });
    expect(review.schools).toHaveLength(23);
    expect(review.schools!.filter((s) => s.countedAsParticipating)).toHaveLength(review.current.metrics.participatingSchools);
  });
});

describe('recommended actions (programme review)', () => {
  it('September, all districts: 5 actions for the worst districts, due 14 days after month end', () => {
    const review = buildReview(rows, months, { month: '2025-09' });
    expect(review.actions).toHaveLength(5);
    expect(review.actions[0].linkedTo).toBe(review.districts![0].name);
    expect(review.actions[0].priority).toBe('High');
    expect(review.actions.every((a) => a.dueDate === '2025-10-14' && a.status === 'Open')).toBe(true);
  });

  it('evidence gaps go to the M&E Lead, others to the Program Manager', () => {
    const review = buildReview(rows, months, { month: '2025-07' });
    for (const a of review.actions) {
      expect(a.owner).toBe(a.linkedMetric.startsWith('Evidence') ? 'M&E Lead' : 'Program Manager');
    }
  });
});

describe('monthly review summary', () => {
  it('has the sections the brief asks for', () => {
    const review = buildReview(rows, months, { month: '2025-09' });
    expect(review.summary.sections.map((s) => s.heading)).toEqual([
      'Achievements', 'Month-over-month changes', 'Gaps and risks', 'Priority districts', 'Discussion points',
    ]);
    const discussion = review.summary.sections.find((s) => s.id === 'discussion')!;
    expect(discussion.paragraphs.every((p) => p.text.trim().endsWith('?') || p.text.startsWith('Agree'))).toBe(true);
  });

  it('July has no month-over-month change', () => {
    const review = buildReview(rows, months, { month: '2025-07' });
    const changes = review.summary.sections.find((s) => s.id === 'changes')!;
    expect(changes.paragraphs[0].text).toBe('July 2025 is the first month in the data, so there is no month-over-month change.');
  });

  it('every number in the summary is a figure from the review', () => {
    for (const f of [{ month: '2025-09' }, { month: '2025-08', district: 'District T' }] as const) {
      const review = buildReview(f.district ? rows.filter((r) => r.district === f.district) : rows, months, f);
      const allowed = new Set<string>();
      const addRate = (v: number | null) => {
        if (v === null) return;
        allowed.add((v * 100).toFixed(1));
        allowed.add(Math.abs(Math.round(v * 1000) / 10).toFixed(1));
      };
      const addInt = (n: number) => { allowed.add(formatInt(n)); allowed.add(String(n)); };
      for (const snap of [review.current, review.previous!]) {
        const mm = snap.metrics;
        [mm.participationRate, mm.evidenceRate, mm.attendanceRate, mm.evidenceFollowThrough].forEach(addRate);
        [mm.totalSchools, mm.participatingSchools, mm.schoolsWithEvidence, mm.enrollment, mm.participatingSchools - mm.schoolsWithEvidence].forEach(addInt);
      }
      Object.values(review.change).forEach(addRate);
      const areas = review.districts ?? review.blocks;
      addInt(areas.length);
      for (const label of ['Critical', 'At Risk', 'Behind', 'On Track']) addInt(areas.filter((a) => a.assessment.overall === label).length);
      for (const a of areas) {
        a.assessment.indicators.forEach((i) => addRate(i.rate));
        Object.values(a.change).forEach(addRate);
        addInt(a.metrics.totalSchools);
        addInt(a.priorityRank);
      }
      addInt(review.actions.length);
      addInt(review.dataQuality.suspectSchools.length);
      addInt(review.dataQuality.pblSchools);
      addInt(review.dataQuality.schoolsWithUnlistedClassAttendance);
      [review.dataQuality.attendanceRateIncludingSuspect, review.dataQuality.attendanceRateExcludingSuspect].forEach(addRate);
      const movedUp = areas.filter((a) => {
        const prev = previousOverall(a);
        const order = ['Critical', 'At Risk', 'Behind', 'On Track'];
        return prev && order.indexOf(a.assessment.overall!) > order.indexOf(prev);
      }).length;
      addInt(movedUp);

      const texts = [...review.summary.sections.flatMap((s) => s.paragraphs.map((p) => p.text)), ...review.summary.facts.map((x) => x.value)];
      for (const t of texts) {
        const cleaned = t
          .replace(/\b(January|February|March|April|May|June|July|August|September|October|November|December|Jul|Aug|Sep) \d{4}\b/g, '')
          .replace(/\b(35|60|75)%/g, '')
          .replace(/Block \d+/g, '')
          .replace(/more than 1,000/g, '')
          .replace(/Classes 6–8/g, '');
        for (const n of cleaned.match(/\d+(?:,\d+)*(?:\.\d)?/g) ?? []) {
          expect(allowed.has(n), `"${n}" in: ${t}`).toBe(true);
        }
      }
    }
  });
});
