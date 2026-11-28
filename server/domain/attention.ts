// "What needs attention": a few plain sentences written by fixed rules from computed figures.
// No AI. Every number in a sentence comes straight from the metrics passed in.
//
// Rules, in order:
//   1. overall      - overall label, the weakest indicator, and how the other two stand
//   2. change       - month-over-month change of the three indicators (or a first-month note)
//   3. labels       - how many districts/blocks are Critical (else At Risk), naming up to 5
//   4. drop         - the single biggest fall in any indicator among districts/blocks
//   5. gain         - the single biggest rise
//   6. evidence-gap - schools that ran PBL but sent no evidence
//   7. data-quality - schools with a class enrollment above 1,000 (likely typing errors),
//                     with the attendance rate both with and without them

import type {
  AttentionItem,
  AttentionSegment,
  Changes,
  DataQualityNote,
  GeoRow,
  Indicator,
  MonthSnapshot,
} from '../../shared/types';
import { formatInt, formatMonth, formatPct, formatPts } from '../../shared/format';
import { INDICATOR_NAMES } from './risk';

export interface AttentionInput {
  current: MonthSnapshot;
  previousMonth: string | null;
  change: Changes;
  areas: GeoRow[]; // the level below the selected area (districts, or blocks of a district)
  dataQuality?: DataQualityNote;
  excludeSuspect?: boolean;
}

const MAX_NAMED = 5;

function schoolsWord(n: number): string {
  return `${formatInt(n)} ${n === 1 ? 'school' : 'schools'}`;
}

function lower(indicator: Indicator): string {
  return INDICATOR_NAMES[indicator].toLowerCase();
}

function areaLink(row: GeoRow): AttentionSegment {
  return row.level === 'district'
    ? { text: row.name, link: { district: row.district } }
    : { text: row.name.replace(`${row.district} - `, ''), link: { district: row.district, block: row.name } };
}

/** "A, B and C" as segments, with each area clickable. */
function listAreas(rows: GeoRow[]): AttentionSegment[] {
  const out: AttentionSegment[] = [];
  const named = rows.slice(0, MAX_NAMED);
  named.forEach((row, i) => {
    if (i > 0) out.push({ text: i === named.length - 1 && rows.length <= MAX_NAMED ? ' and ' : ', ' });
    out.push(areaLink(row));
  });
  if (rows.length > MAX_NAMED) out.push({ text: ` and ${rows.length - MAX_NAMED} more` });
  return out;
}

export function buildAttention({ current, previousMonth, change, areas, dataQuality, excludeSuspect }: AttentionInput): AttentionItem[] {
  const items: AttentionItem[] = [];
  const a = current.assessment;
  const m = current.metrics;

  // 1. Overall
  if (a.overall && a.weakest) {
    const others = a.indicators
      .filter((i) => i.indicator !== a.weakest!.indicator)
      .map((i) => `${lower(i.indicator)} ${formatPct(i.rate)} (${i.risk})`)
      .join(' and ');
    items.push({
      kind: 'overall',
      segments: [
        {
          text: `Overall ${a.overall}. The weakest indicator is ${lower(a.weakest.indicator)} at ${formatPct(a.weakest.rate)}; ${others}.`,
        },
      ],
    });
  }

  // 2. Month-over-month change
  if (previousMonth) {
    const parts = (['participation', 'evidence', 'attendance'] as Indicator[]).map(
      (ind) => `${lower(ind)} ${formatPts(change[ind])}`,
    );
    items.push({ kind: 'change', segments: [{ text: `Since ${formatMonth(previousMonth)}: ${parts.join(', ')}.` }] });
  } else {
    items.push({
      kind: 'first-month',
      segments: [{ text: `${formatMonth(current.month)} is the first month in the data, so there is no month-over-month change.` }],
    });
  }

  if (areas.length > 1) {
    const word = areas[0].level === 'district' ? 'districts' : 'blocks';
    const singular = areas[0].level === 'district' ? 'district' : 'block';

    // 3. Label counts (areas are already sorted by priority, worst first)
    const critical = areas.filter((r) => r.assessment.overall === 'Critical');
    const atRisk = areas.filter((r) => r.assessment.overall === 'At Risk');
    if (critical.length > 0) {
      items.push({
        kind: 'labels',
        segments: [
          { text: `${critical.length} of ${areas.length} ${word} ${critical.length === 1 ? 'is' : 'are'} Critical: ` },
          ...listAreas(critical),
          { text: atRisk.length > 0 ? `. ${atRisk.length} more ${atRisk.length === 1 ? 'is' : 'are'} At Risk.` : '.' },
        ],
      });
    } else if (atRisk.length > 0) {
      items.push({
        kind: 'labels',
        segments: [
          { text: `No ${singular} is Critical. ${atRisk.length} of ${areas.length} ${atRisk.length === 1 ? 'is' : 'are'} At Risk: ` },
          ...listAreas(atRisk),
          { text: '.' },
        ],
      });
    } else {
      items.push({ kind: 'labels', segments: [{ text: `No ${singular} is Critical or At Risk.` }] });
    }

    // 4 and 5. Biggest single drop and gain across all areas and indicators
    if (previousMonth) {
      let drop: { row: GeoRow; ind: Indicator; value: number } | null = null;
      let gain: { row: GeoRow; ind: Indicator; value: number } | null = null;
      for (const row of areas) {
        for (const ind of ['participation', 'evidence', 'attendance'] as Indicator[]) {
          const v = row.change[ind];
          if (v === null) continue;
          if (v < 0 && (!drop || v < drop.value)) drop = { row, ind, value: v };
          if (v > 0 && (!gain || v > gain.value)) gain = { row, ind, value: v };
        }
      }
      const rateOf = (row: GeoRow, ind: Indicator) =>
        ind === 'participation' ? row.metrics.participationRate : ind === 'evidence' ? row.metrics.evidenceRate : row.metrics.attendanceRate;
      if (drop) {
        items.push({
          kind: 'drop',
          segments: [
            { text: 'Biggest drop: ' },
            areaLink(drop.row),
            {
              text: `, ${lower(drop.ind)} ${formatPts(drop.value)} to ${formatPct(rateOf(drop.row, drop.ind))} (${schoolsWord(drop.row.metrics.totalSchools)}).`,
            },
          ],
        });
      } else {
        items.push({ kind: 'drop', segments: [{ text: `No ${singular} fell on any indicator.` }] });
      }
      if (gain) {
        items.push({
          kind: 'gain',
          segments: [
            { text: 'Biggest gain: ' },
            areaLink(gain.row),
            {
              text: `, ${lower(gain.ind)} ${formatPts(gain.value)} to ${formatPct(rateOf(gain.row, gain.ind))} (${schoolsWord(gain.row.metrics.totalSchools)}).`,
            },
          ],
        });
      }
    }
  }

  // 6. Evidence gap
  const gap = m.participatingSchools - m.schoolsWithEvidence;
  if (gap > 0) {
    items.push({
      kind: 'evidence-gap',
      segments: [
        {
          text: `${formatInt(gap)} of ${formatInt(m.participatingSchools)} schools that ran PBL did not submit evidence (follow-through ${formatPct(m.evidenceFollowThrough)}).`,
        },
      ],
    });
  }

  // 7. Suspected enrollment errors in this area
  const suspects = dataQuality?.suspectSchools ?? [];
  if (suspects.length > 0) {
    const named = suspects
      .slice(0, 3)
      .map((sc) => `${sc.schoolName} (${sc.district}, Class ${sc.grade}: ${formatInt(sc.classEnrollment)})`)
      .join(', ');
    const more = suspects.length > 3 ? ` and ${suspects.length - 3} more` : '';
    items.push({
      kind: 'data-quality',
      segments: [
        {
          text:
            `${suspects.length} ${suspects.length === 1 ? 'school reports' : 'schools report'} more than 1,000 students in one class, ` +
            `probably a typing error: ${named}${more}. Attendance is ${formatPct(dataQuality!.attendanceRateIncludingSuspect)} with ` +
            `${suspects.length === 1 ? 'it' : 'them'} and ${formatPct(dataQuality!.attendanceRateExcludingSuspect)} without. ` +
            (excludeSuspect ? 'They are currently left out of enrollment and attendance.' : 'They are currently included, as in the file.'),
        },
      ],
    });
  }

  return items;
}

/** Plain text of one item, for copying and for tests. */
export function attentionText(item: AttentionItem): string {
  return item.segments.map((s) => s.text).join('');
}
