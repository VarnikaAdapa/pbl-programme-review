// Report writer: facts in, text out.
//
// Every sentence is filled in from GrantFacts by a fixed template. No AI model is used,
// and no number is typed in by hand. To plug in an LLM later, replace writeGrantReport()
// with a call that receives the same GrantFacts and must return the same ReportDoc shape;
// the unit tests check that every number in the text can be traced to the facts.

import type { AttentionItem, GrantFacts, Indicator, ReportDoc, ReportParagraph, ReportSection } from '../../shared/types';
import {
  formatDate,
  formatDistrictList,
  formatInt,
  formatMonth,
  formatMonthLong,
  formatPct,
  joinAnd,
} from '../../shared/format';
import { highestDistrict, lowestDistrict } from './grants';
import { INDICATOR_NAMES } from './risk';

export const REPORT_NOTE =
  'Written by rule-based templates from the computed facts above. No AI model was used. ' +
  'All school figures are recalculated from the school response files.';

/** "+7.2 points" style phrase: ", up 7.2 points from August" */
function changePhrase(change: number | null, previousMonth: string | null): string {
  if (change === null || previousMonth === null) return '';
  const pts = Math.round(change * 1000) / 10;
  const prev = formatMonthLong(previousMonth).split(' ')[0];
  if (pts === 0) return `, unchanged from ${prev}`;
  return `, ${pts > 0 ? 'up' : 'down'} ${Math.abs(pts).toFixed(1)} points from ${prev}`;
}

function lowerName(ind: Indicator): string {
  return INDICATOR_NAMES[ind].toLowerCase();
}

function plural(n: number, one: string, many: string): string {
  return `${formatInt(n)} ${n === 1 ? one : many}`;
}

export function writeGrantReport(f: GrantFacts): ReportDoc {
  const { grant, performance: perf, finance: fin } = f;
  const m = perf.current.metrics;
  const a = perf.current.assessment;
  const monthLong = formatMonthLong(f.month);
  const monthShort = formatMonth(f.month);
  const districtList = formatDistrictList(grant.districts);
  const completedMilestones = f.milestones.filter((ms) => ms.status === 'Completed').length;

  const facts = [
    { label: 'Schools in grant districts', value: formatInt(m.totalSchools), source: `School responses, ${monthShort}` },
    { label: 'Schools that ran PBL', value: `${formatInt(m.participatingSchools)} (${formatPct(m.participationRate)})`, source: `School responses, ${monthShort}` },
    { label: 'Schools that submitted evidence', value: `${formatInt(m.schoolsWithEvidence)} (${formatPct(m.evidenceRate)})`, source: `School responses, ${monthShort}` },
    { label: 'Enrollment, Classes 6–8', value: formatInt(m.enrollment), source: `School responses, ${monthShort}` },
    { label: 'Attendance, Math + Science sessions', value: formatInt(m.attendance), source: `School responses, ${monthShort}` },
    { label: 'Attendance rate', value: formatPct(m.attendanceRate), source: 'Attendance ÷ (enrollment × 2 subjects)' },
    { label: 'Overall status', value: a.overall ?? '–', source: 'Risk rules, worst of three indicators' },
    {
      label: 'Budget used to date',
      value: `${formatInt(fin.cumulativeUnits)} of ${formatInt(fin.approvedUnits)} units (${formatPct(fin.utilisation)})`,
      source: `Finance records, cumulative to ${monthShort}`,
    },
    { label: 'Milestones completed', value: `${completedMilestones} of ${f.milestones.length}`, source: `Milestone summary, ${monthShort}` },
    { label: 'Evidence items linked', value: formatInt(f.evidence.length), source: `Evidence and media index, ${monthShort}` },
  ];

  const sections: ReportSection[] = [];

  // 1. Programme performance
  const perfText =
    `In ${monthLong}, ${formatInt(m.participatingSchools)} of ${formatInt(m.totalSchools)} schools in the grant's ` +
    `${grant.districts.length} districts (${formatPct(m.participationRate)}) ran a PBL project${changePhrase(perf.change.participation, f.previousMonth)}. ` +
    `${formatInt(m.schoolsWithEvidence)} schools (${formatPct(m.evidenceRate)}) submitted evidence${changePhrase(perf.change.evidence, f.previousMonth)}. ` +
    `Attendance across Math and Science PBL sessions was ${formatPct(m.attendanceRate)} of enrolled students${changePhrase(perf.change.attendance, f.previousMonth)}.` +
    (f.previousMonth ? '' : ` ${monthLong} is the first reporting month, so no change is shown.`);
  sections.push({
    id: 'performance',
    heading: 'Programme performance',
    paragraphs: [
      {
        text: perfText,
        source:
          `School responses for ${districtList}, ${monthShort}${f.previousMonth ? ` and ${formatMonth(f.previousMonth)}` : ''}. ` +
          (perf.allMatch ? 'Recalculated from school data; matches the grant file.' : `Recalculated from school data. ${perf.mismatchReason}`),
      },
    ],
  });

  // 2. Status and risks
  const statusParas: ReportParagraph[] = [];
  if (a.overall && a.weakest) {
    const others = a.indicators
      .filter((i) => i.indicator !== a.weakest!.indicator)
      .map((i) => `${i.name.toLowerCase()} (${formatPct(i.rate)}) is ${i.risk}`);
    statusParas.push({
      text: `Overall status is ${a.overall}, set by the weakest indicator. ${a.weakest.reason} ${capitalise(joinAnd(others))}.`,
      source: 'Risk rules: On Track 75% or more, Behind 60–75%, At Risk 35–60%, Critical under 35%; overall = worst of the three.',
    });
    const low = lowestDistrict(perf.districts, a.weakest.indicator);
    const high = highestDistrict(perf.districts, a.weakest.indicator);
    if (low && high && low.name !== high.name) {
      statusParas.push({
        text: `By district, ${lowerName(a.weakest.indicator)} ranges from ${formatPct(low.rate)} in ${low.name} to ${formatPct(high.rate)} in ${high.name}.`,
        source: `School responses by district, ${monthShort}.`,
      });
    }
  }
  sections.push({ id: 'status', heading: 'Status', paragraphs: statusParas });

  // 3. Finance
  const prevMonthWord = monthLong.split(' ')[0];
  const gapPts = Math.round(fin.gap * 1000) / 10;
  const financeParas: ReportParagraph[] = [
    {
      text:
        `By the end of ${prevMonthWord} ${f.month.slice(0, 4)}, ${formatInt(fin.cumulativeUnits)} of ${formatInt(fin.approvedUnits)} approved budget units ` +
        `(${formatPct(fin.utilisation)}) had been used across ${plural(fin.lines.length, 'budget line', 'budget lines')}, ` +
        `including ${formatInt(fin.monthlyUnits)} units this month. ` +
        `${fin.monthsElapsed} of ${fin.monthsTotal} months of the grant period had passed (${formatPct(fin.elapsedShare)} on straight-line spending)` +
        (gapPts === 0 ? '.' : `, so spending was ${Math.abs(gapPts).toFixed(1)} points ${gapPts < 0 ? 'below' : 'above'} that line.`),
      source: `Finance records, cumulative units by budget line, ${monthShort}. The straight-line comparison is our rule, not part of the file.`,
    },
  ];
  if (fin.periodEnded) {
    const largest = [...fin.lines].sort((x, y) => y.unspentUnits - x.unspentUnits).filter((l) => l.unspentUnits > 0).slice(0, 2);
    financeParas.push({
      text:
        `The grant period ended on ${formatDate(grant.periodEnd)} with ${formatInt(fin.unspentUnits)} units (${formatPct(
          fin.unspentUnits / fin.approvedUnits,
        )}) unspent.` +
        (largest.length
          ? ` The largest unspent amounts are in ${joinAnd(largest.map((l) => `${l.budgetLine.toLowerCase()} (${formatInt(l.unspentUnits)} units)`))}.`
          : ''),
      source: `Finance records, approved minus cumulative units by budget line, ${monthShort}.`,
    });
  }
  sections.push({ id: 'finance', heading: 'Finance', paragraphs: financeParas });

  // 4. Milestones
  const milestoneParas: ReportParagraph[] = [
    {
      text:
        `${completedMilestones} of ${plural(f.milestones.length, 'milestone', 'milestones')} ${completedMilestones === 1 ? 'is' : 'are'} complete. ` +
        f.milestones.map((ms) => `${ms.name}: ${ms.status} (owner: ${ms.owner}).`).join(' '),
      source: `Milestone summary, ${grant.grantId}, ${monthShort}.`,
    },
  ];
  sections.push({ id: 'milestones', heading: 'Milestones', paragraphs: milestoneParas });

  // 5. Evidence
  const evidenceText =
    f.evidence.length === 0
      ? `No evidence assets are linked to ${monthLong}.`
      : `${plural(f.evidence.length, 'evidence item is', 'evidence items are')} linked to ${monthLong}: ` +
        joinAnd(f.evidence.map((e) => `${e.recordId} "${e.title}" (${e.recordType === 'news_clipping' ? 'news clipping' : 'image'}, ${e.displayDistrict.toLowerCase().startsWith('grant-wide') ? 'grant-wide' : e.displayDistrict})`)) +
        '. All are synthetic assessment material, not real field records.';
  sections.push({
    id: 'evidence',
    heading: 'Evidence',
    paragraphs: [{ text: evidenceText, source: `Evidence and media index, ${grant.grantId}, ${monthShort}. Only items tagged to this month are listed.` }],
  });

  // 6. Follow-up items (the risk list, word for word)
  sections.push({
    id: 'follow-up',
    heading: 'Follow-up items',
    paragraphs:
      f.risks.length > 0
        ? f.risks.map((r) => ({ text: r.text, source: r.source }))
        : [{ text: 'No open items: all indicators are On Track, milestones are complete and evidence is linked.', source: 'Risk rules, milestone summary, evidence index.' }],
  });

  return {
    title: `${grant.grantName}: monthly report, ${monthLong}`,
    subtitle: `${grant.donor} · Grant period ${formatDate(grant.periodStart)} to ${formatDate(grant.periodEnd)} · ${districtList} · Report due ${formatDate(f.reportDueDate)}`,
    facts,
    sections,
    note: REPORT_NOTE,
  };
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Short "what needs attention" list for the top of the grant screen. */
export function buildGrantAttention(f: GrantFacts): AttentionItem[] {
  const items: AttentionItem[] = [];
  const a = f.performance.current.assessment;
  if (a.overall && a.weakest) {
    items.push({
      kind: 'overall',
      segments: [{ text: `Overall ${a.overall}. ${a.weakest.reason}` }],
    });
  }
  if (f.previousMonth) {
    const c = f.performance.change;
    const fmt = (v: number | null) => (v === null ? '–' : `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v * 1000) / 10).toFixed(1)} pts`);
    items.push({
      kind: 'change',
      segments: [{ text: `Since ${formatMonth(f.previousMonth)}: participation ${fmt(c.participation)}, evidence submission ${fmt(c.evidence)}, attendance ${fmt(c.attendance)}.` }],
    });
  } else {
    items.push({ kind: 'first-month', segments: [{ text: `${formatMonth(f.month)} is the first reporting month, so there is no change to show.` }] });
  }
  for (const r of f.risks) {
    if (r.kind === 'indicator') {
      // Make the district name clickable (opens it on the programme review screen).
      const match = r.text.match(/lowest in (District [A-Z]+)/);
      if (match) {
        const [before, after] = r.text.split(match[1]);
        items.push({ kind: 'labels', segments: [{ text: before }, { text: match[1], link: { district: match[1] } }, { text: after }] });
        continue;
      }
    }
    items.push({ kind: r.kind === 'finance' ? 'drop' : 'evidence-gap', segments: [{ text: r.text }] });
  }
  items.push({
    kind: 'data-quality',
    segments: [
      {
        text: f.performance.allMatch
          ? `All ${f.performance.checks.length} performance figures recalculated from school data match the grant file.`
          : `${f.performance.checks.filter((c) => !c.matches).length} of ${f.performance.checks.length} figures differ from the grant file. ${f.performance.mismatchReason}`,
      },
    ],
  });
  return items;
}
