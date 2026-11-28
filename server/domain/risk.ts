// Risk rules. Pure functions, no database and no AI.
// Thresholds come from the assignment brief.

import type { AreaMetrics, Assessment, Indicator, IndicatorResult, RiskLabel } from '../../shared/types';
import { formatPct } from '../../shared/format';

export const THRESHOLDS = {
  onTrack: 0.75, // On Track: rate >= 75%
  behind: 0.6, // Behind:   60% <= rate < 75%
  atRisk: 0.35, // At Risk:  35% <= rate < 60%
  // Critical: rate < 35%
};

/** Worst first. Used to pick the overall label and to sort follow-up priority. */
export const RISK_ORDER: RiskLabel[] = ['Critical', 'At Risk', 'Behind', 'On Track'];

export const INDICATOR_NAMES: Record<Indicator, string> = {
  participation: 'Participation',
  evidence: 'Evidence submission',
  attendance: 'Attendance',
};

/** Labels use the exact rate (not the rounded one shown on screen), so they match the file. */
export function classify(rate: number): RiskLabel {
  if (rate >= THRESHOLDS.onTrack) return 'On Track';
  if (rate >= THRESHOLDS.behind) return 'Behind';
  if (rate >= THRESHOLDS.atRisk) return 'At Risk';
  return 'Critical';
}

/** Plain-language reason, e.g. "At Risk: attendance 46.9% is between 35% and 60%." */
export function explain(indicatorName: string, rate: number): string {
  const label = classify(rate);
  const what = `${indicatorName.toLowerCase()} ${formatPct(rate)}`;
  switch (label) {
    case 'On Track':
      return `On Track: ${what} is at or above 75%.`;
    case 'Behind':
      return `Behind: ${what} is between 60% and 75%.`;
    case 'At Risk':
      return `At Risk: ${what} is between 35% and 60%.`;
    case 'Critical':
      return `Critical: ${what} is below 35%.`;
  }
}

export function assessIndicator(indicator: Indicator, rate: number | null): IndicatorResult {
  const name = INDICATOR_NAMES[indicator];
  if (rate === null) {
    return { indicator, name, rate, risk: null, reason: `No data: ${name.toLowerCase()} has no schools to count.` };
  }
  return { indicator, name, rate, risk: classify(rate), reason: explain(name, rate) };
}

/** One label per indicator; the overall label is the worst of the three. */
export function assess(m: AreaMetrics): Assessment {
  const indicators = [
    assessIndicator('participation', m.participationRate),
    assessIndicator('evidence', m.evidenceRate),
    assessIndicator('attendance', m.attendanceRate),
  ];
  let weakest: IndicatorResult | null = null;
  for (const ind of indicators) {
    if (ind.risk === null || ind.rate === null) continue;
    if (
      weakest === null ||
      RISK_ORDER.indexOf(ind.risk) < RISK_ORDER.indexOf(weakest.risk!) ||
      (ind.risk === weakest.risk && ind.rate < weakest.rate!)
    ) {
      weakest = ind;
    }
  }
  return { indicators, overall: weakest ? weakest.risk : null, weakest };
}
