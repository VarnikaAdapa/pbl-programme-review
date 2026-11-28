// Monthly review summary for a programme review meeting: facts in, text out.
// Sections follow the brief: achievements, month-over-month changes, gaps and risks,
// priority districts/blocks, discussion points. Rule-based templates only, no AI.
// Discussion points are questions for the meeting; they never guess at causes.

import type { GeoRow, Indicator, ReportDoc, ReportParagraph, ReviewResponse, RiskLabel } from '../../shared/types';
import { formatInt, formatMonth, formatMonthLong, formatPct, formatPts, joinAnd } from '../../shared/format';
import { classify, INDICATOR_NAMES, RISK_ORDER } from './risk';

type ReviewFacts = Omit<ReviewResponse, 'summary'>;

const lower = (ind: Indicator) => INDICATOR_NAMES[ind].toLowerCase();

function shortName(row: GeoRow): string {
  return row.level === 'block' ? `${row.name.replace(`${row.district} - `, '')} (${row.district})` : row.name;
}

function rateOf(row: GeoRow, ind: Indicator): number | null {
  return row.assessment.indicators.find((i) => i.indicator === ind)?.rate ?? null;
}

/** An area's overall label last month, rebuilt from this month's rates minus the change. */
export function previousOverall(row: GeoRow): RiskLabel | null {
  let worst: RiskLabel | null = null;
  for (const ind of row.assessment.indicators) {
    const change = row.change[ind.indicator];
    if (ind.rate === null || change === null) return null;
    const label = classify(ind.rate - change);
    if (worst === null || RISK_ORDER.indexOf(label) < RISK_ORDER.indexOf(worst)) worst = label;
  }
  return worst;
}

function scopeText(r: ReviewFacts): string {
  const f = r.filters;
  const area = f.block ? f.block.replace(`${f.district} - `, '') + ` (${f.district})` : (f.district ?? 'All districts');
  const classes = f.grade ? `Class ${f.grade}` : 'Classes 6–8';
  const subject = f.subject === 'math' ? 'Math' : f.subject === 'science' ? 'Science' : 'Math and Science';
  return `${area} · ${classes} · ${subject}${f.excludeSuspect ? ' · suspected enrollment errors left out' : ''}`;
}

export function writeReviewSummary(r: ReviewFacts): ReportDoc {
  const m = r.current.metrics;
  const a = r.current.assessment;
  const month = formatMonth(r.filters.month);
  const prev = r.previousMonth ? formatMonth(r.previousMonth) : null;
  const areas = r.districts ?? (r.filters.block ? [] : r.blocks);
  const word = areas[0]?.level === 'block' ? 'blocks' : 'districts';
  const src = `School responses, ${month}${prev ? ` and ${prev}` : ''}; ${scopeText(r)}.`;

  const facts = [
    { label: 'Schools', value: formatInt(m.totalSchools), source: `School responses, ${month}` },
    { label: 'Schools that ran PBL', value: `${formatInt(m.participatingSchools)} (${formatPct(m.participationRate)})`, source: 'Participation' },
    { label: 'Schools that submitted evidence', value: `${formatInt(m.schoolsWithEvidence)} (${formatPct(m.evidenceRate)})`, source: 'Evidence submission, of all schools' },
    { label: 'Evidence follow-through', value: formatPct(m.evidenceFollowThrough), source: 'Of schools that ran PBL' },
    { label: 'Enrollment', value: formatInt(m.enrollment), source: 'Selected classes' },
    { label: 'Attendance rate', value: formatPct(m.attendanceRate), source: 'Attendance ÷ (enrollment × subjects)' },
    { label: 'Overall status', value: a.overall ?? '–', source: 'Worst of the three indicator labels' },
  ];
  if (areas.length > 1) {
    const counts = (['Critical', 'At Risk', 'Behind', 'On Track'] as RiskLabel[]).map(
      (l) => `${l} ${areas.filter((x) => x.assessment.overall === l).length}`,
    );
    facts.push({ label: `${word[0].toUpperCase()}${word.slice(1)} by overall label`, value: counts.join(', '), source: 'Risk rules applied to each area' });
  }

  // 1. Achievements: only positive facts.
  const achievements: ReportParagraph[] = [];
  const onTrack = a.indicators.filter((i) => i.risk === 'On Track');
  if (onTrack.length > 0) {
    achievements.push({
      text: `${joinAnd(onTrack.map((i) => `${i.name.toLowerCase()} (${formatPct(i.rate)})`)).replace(/^./, (c) => c.toUpperCase())} ${onTrack.length === 1 ? 'is' : 'are'} On Track.`,
      source: 'Risk rules: On Track is 75% or more.',
    });
  }
  if (r.previousMonth) {
    const rose = a.indicators.filter((i) => (r.change[i.indicator] ?? 0) > 0);
    if (rose.length > 0) {
      achievements.push({
        text: `Since ${prev}, ${joinAnd(rose.map((i) => `${i.name.toLowerCase()} rose ${formatPts(r.change[i.indicator]).replace('+', '')} to ${formatPct(i.rate)}`))}.`,
        source: src,
      });
    }
    const movedUp = areas.filter((row) => {
      const before = previousOverall(row);
      return before && row.assessment.overall && RISK_ORDER.indexOf(row.assessment.overall) > RISK_ORDER.indexOf(before);
    });
    if (movedUp.length > 0) {
      const examples = movedUp.slice(0, 3).map((row) => `${shortName(row)}: ${previousOverall(row)} to ${row.assessment.overall}`);
      achievements.push({
        text: `${movedUp.length} of ${areas.length} ${word} moved up at least one overall label since ${prev}, for example ${joinAnd(examples)}.`,
        source: `Overall labels for ${month} and ${prev}.`,
      });
    }
  }
  const areasOnTrack = areas.filter((row) => row.assessment.overall === 'On Track');
  if (areasOnTrack.length > 0) {
    achievements.push({
      text: `${areasOnTrack.length} ${areasOnTrack.length === 1 ? word.slice(0, -1) + ' is' : word + ' are'} On Track on all three indicators: ${joinAnd(areasOnTrack.slice(0, 5).map(shortName))}${areasOnTrack.length > 5 ? ` and ${areasOnTrack.length - 5} more` : ''}.`,
      source: 'Risk rules applied to each area.',
    });
  }
  if (achievements.length === 0) {
    achievements.push({ text: 'No indicator is On Track and none improved this month.', source: src });
  }

  // 2. Month-over-month changes
  const changes: ReportParagraph[] = [];
  if (r.previousMonth && r.previous) {
    const lines = a.indicators.map((i) => {
      const before = r.previous!.assessment.indicators.find((p) => p.indicator === i.indicator)!;
      return `${i.name.toLowerCase()} ${formatPct(before.rate)} to ${formatPct(i.rate)} (${formatPts(r.change[i.indicator])})`;
    });
    changes.push({ text: `From ${prev} to ${month}: ${joinAnd(lines)}.`, source: src });
    let drop: { row: GeoRow; ind: Indicator; v: number } | null = null;
    let gain: { row: GeoRow; ind: Indicator; v: number } | null = null;
    for (const row of areas) {
      for (const ind of ['participation', 'evidence', 'attendance'] as Indicator[]) {
        const v = row.change[ind];
        if (v === null) continue;
        if (v < 0 && (!drop || v < drop.v)) drop = { row, ind, v };
        if (v > 0 && (!gain || v > gain.v)) gain = { row, ind, v };
      }
    }
    if (gain) {
      changes.push({
        text: `Largest gain: ${shortName(gain.row)}, ${lower(gain.ind)} ${formatPts(gain.v)} to ${formatPct(rateOf(gain.row, gain.ind))} (${formatInt(gain.row.metrics.totalSchools)} schools).`,
        source: `School responses by ${word.slice(0, -1)}, ${month} and ${prev}.`,
      });
    }
    if (drop) {
      changes.push({
        text: `Largest drop: ${shortName(drop.row)}, ${lower(drop.ind)} ${formatPts(drop.v)} to ${formatPct(rateOf(drop.row, drop.ind))} (${formatInt(drop.row.metrics.totalSchools)} schools).`,
        source: `School responses by ${word.slice(0, -1)}, ${month} and ${prev}.`,
      });
    }
  } else {
    changes.push({ text: `${formatMonthLong(r.filters.month)} is the first month in the data, so there is no month-over-month change.`, source: src });
  }

  // 3. Gaps and risks
  const gaps: ReportParagraph[] = [];
  if (a.overall && a.weakest) {
    gaps.push({ text: `Overall status is ${a.overall}, set by the weakest indicator. ${a.weakest.reason}`, source: 'Risk rules; overall = worst of the three.' });
  }
  for (const ind of a.indicators) {
    if (ind.risk && ind.risk !== 'On Track' && ind.indicator !== a.weakest?.indicator) {
      gaps.push({ text: ind.reason, source: 'Risk rules.' });
    }
  }
  const evidenceGap = m.participatingSchools - m.schoolsWithEvidence;
  if (evidenceGap > 0) {
    gaps.push({
      text: `${formatInt(evidenceGap)} of ${formatInt(m.participatingSchools)} schools that ran PBL did not submit evidence.`,
      source: src,
    });
  }
  const dq = r.dataQuality;
  if (dq.suspectSchools.length > 0) {
    gaps.push({
      text: `${dq.suspectSchools.length} ${dq.suspectSchools.length === 1 ? 'school reports' : 'schools report'} more than 1,000 students in one class, probably a typing error. Attendance is ${formatPct(dq.attendanceRateIncludingSuspect)} with ${dq.suspectSchools.length === 1 ? 'it' : 'them'} and ${formatPct(dq.attendanceRateExcludingSuspect)} without.`,
      source: 'Data-quality check: any class with more than 1,000 enrolled.',
    });
  }

  // 4. Priority districts/blocks
  const priority: ReportParagraph[] = areas.length
    ? areas
        .filter((row) => row.assessment.overall && row.assessment.overall !== 'On Track')
        .slice(0, 5)
        .map((row) => ({
          text: `${row.priorityRank}. ${shortName(row)} (${formatInt(row.metrics.totalSchools)} schools): ${row.assessment.weakest?.reason ?? ''}`,
          source: 'Priority: worst label, then biggest gap below 75%, then biggest drop.',
        }))
    : [];
  if (priority.length === 0) {
    priority.push({
      text: areas.length ? `No ${word.slice(0, -1)} is below On Track.` : 'A single block is selected; see its schools on the programme review screen.',
      source: 'Risk rules applied to each area.',
    });
  }

  // 5. Discussion points: questions for the meeting, built from the facts above.
  const discussion: ReportParagraph[] = [];
  if (a.weakest && a.weakest.risk !== 'On Track') {
    const lowest = areas.length ? [...areas].sort((x, y) => (rateOf(x, a.weakest!.indicator) ?? 1) - (rateOf(y, a.weakest!.indicator) ?? 1))[0] : null;
    discussion.push({
      text: `${a.weakest.name} is the weakest indicator at ${formatPct(a.weakest.rate)} (${a.weakest.risk}). Which ${word} should get support first${lowest ? `, starting with ${shortName(lowest)} at ${formatPct(rateOf(lowest, a.weakest.indicator))}` : ''}?`,
      source: src,
    });
  }
  const top = areas.find((row) => row.assessment.overall && row.assessment.overall !== 'On Track');
  if (top && top.assessment.weakest) {
    discussion.push({
      text: `${shortName(top)} is first on the follow-up list (${top.assessment.overall}: ${lower(top.assessment.weakest.indicator)} ${formatPct(top.assessment.weakest.rate)}). Who will follow up, and by when?`,
      source: 'Follow-up priority.',
    });
  }
  if (evidenceGap > 0) {
    discussion.push({
      text: `${formatInt(evidenceGap)} schools ran PBL but sent no evidence. What is stopping them, and how will it be collected before the next report?`,
      source: src,
    });
  }
  if (r.previousMonth) {
    let drop: { row: GeoRow; ind: Indicator; v: number } | null = null;
    for (const row of areas) {
      for (const ind of ['participation', 'evidence', 'attendance'] as Indicator[]) {
        const v = row.change[ind];
        if (v !== null && v < 0 && (!drop || v < drop.v)) drop = { row, ind, v };
      }
    }
    if (drop) {
      discussion.push({
        text: `${shortName(drop.row)}'s ${lower(drop.ind)} fell ${formatPts(drop.v).replace('−', '')} since ${prev}. What changed there?`,
        source: `School responses, ${month} and ${prev}.`,
      });
    }
  }
  if (dq.suspectSchools.length > 0) {
    discussion.push({
      text: `Who will confirm the real enrollment of ${joinAnd(dq.suspectSchools.slice(0, 4).map((s) => s.schoolName))}, so attendance can be reported correctly?`,
      source: 'Data-quality check.',
    });
  }
  if (dq.schoolsWithUnlistedClassAttendance > 0) {
    discussion.push({
      text: `${formatInt(dq.schoolsWithUnlistedClassAttendance)} of ${formatInt(dq.pblSchools)} schools that ran PBL recorded attendance for classes they did not list. Should the survey form check this?`,
      source: 'Data-quality check.',
    });
  }
  if (r.actions.length > 0) {
    discussion.push({
      text: `Agree owners and dates for the ${r.actions.length} recommended ${r.actions.length === 1 ? 'action' : 'actions'} on the programme review screen.`,
      source: 'Recommended actions (rule-based).',
    });
  }

  return {
    title: `Programme review summary, ${formatMonthLong(r.filters.month)}`,
    subtitle: scopeText(r),
    facts,
    sections: [
      { id: 'achievements', heading: 'Achievements', paragraphs: achievements },
      { id: 'changes', heading: 'Month-over-month changes', paragraphs: changes },
      { id: 'gaps', heading: 'Gaps and risks', paragraphs: gaps },
      { id: 'priority', heading: `Priority ${word}`, paragraphs: priority },
      { id: 'discussion', heading: 'Discussion points', paragraphs: discussion },
    ],
    note: 'Written by rule-based templates from the computed figures on the programme review screen. No AI model was used.',
  };
}

