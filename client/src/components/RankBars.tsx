// Ranked horizontal bars: one bar per district (or block) for the chosen indicator.
// Bar colour follows the risk label, and the label text is always printed next to it.
// Hover a bar for all three rates; click it to open that area.

import { useState } from 'react';
import type { GeoRow, Indicator, RiskLabel } from '../../../shared/types';
import { formatInt, formatPct, formatPts } from '../../../shared/format';
import RiskTag from './RiskTag';

type View = 'overall' | Indicator;

const VIEWS: { id: View; label: string }[] = [
  { id: 'overall', label: 'Weakest indicator' },
  { id: 'participation', label: 'Participation' },
  { id: 'evidence', label: 'Evidence' },
  { id: 'attendance', label: 'Attendance' },
];

const FILL: Record<RiskLabel, string> = {
  'On Track': 'fill-ok',
  Behind: 'fill-behind',
  'At Risk': 'fill-atrisk',
  Critical: 'fill-critical',
};

interface Props {
  rows: GeoRow[]; // already sorted by priority
  hasPreviousMonth: boolean;
  onOpen: (row: GeoRow) => void;
}

function valueFor(row: GeoRow, view: View): { rate: number | null; risk: RiskLabel | null } {
  if (view === 'overall') {
    const w = row.assessment.weakest;
    return { rate: w?.rate ?? null, risk: row.assessment.overall };
  }
  const ind = row.assessment.indicators.find((i) => i.indicator === view)!;
  return { rate: ind.rate, risk: ind.risk };
}

export default function RankBars({ rows, hasPreviousMonth, onOpen }: Props) {
  const [view, setView] = useState<View>('overall');
  const [worstFirst, setWorstFirst] = useState(true);

  const ordered =
    view === 'overall'
      ? worstFirst
        ? rows
        : [...rows].reverse()
      : [...rows].sort((a, b) => {
          const d = (valueFor(a, view).rate ?? -1) - (valueFor(b, view).rate ?? -1);
          return worstFirst ? d : -d;
        });

  const levelWord = rows[0]?.level === 'block' ? 'block' : 'district';
  const shortName = (r: GeoRow) => (r.level === 'block' ? r.name.replace(`${r.district} - `, '') : r.name);

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Ranked {levelWord}s</h2>
        <span className="muted">hover for details · click a bar to open the {levelWord}</span>
      </div>

      <div className="toolbar">
        <div className="segmented" role="group" aria-label="Indicator">
          {VIEWS.map((v) => (
            <button key={v.id} type="button" className={view === v.id ? 'seg active' : 'seg'} onClick={() => setView(v.id)}>
              {v.label}
            </button>
          ))}
        </div>
        <div className="segmented" role="group" aria-label="Order">
          <button type="button" className={worstFirst ? 'seg active' : 'seg'} onClick={() => setWorstFirst(true)}>
            Worst first
          </button>
          <button type="button" className={!worstFirst ? 'seg active' : 'seg'} onClick={() => setWorstFirst(false)}>
            Best first
          </button>
        </div>
      </div>
      <p className="muted small">
        {view === 'overall'
          ? 'Bar = the rate of each area’s weakest indicator, which sets its overall label. Order = follow-up priority.'
          : `Bar = ${view === 'evidence' ? 'evidence submission' : view} rate.`}
      </p>

      <div className="bars">
        <div className="bar-axis" aria-hidden="true">
          <span />
          <span className="bar-axis-track">
            {[0, 35, 60, 75, 100].map((v) => (
              <span key={v} className="bar-axis-tick" style={{ left: `${v}%` }}>
                {v}%
              </span>
            ))}
          </span>
          <span />
        </div>

        {ordered.map((row) => {
          const { rate, risk } = valueFor(row, view);
          return (
            <button key={row.name} type="button" className="bar-row" onClick={() => onOpen(row)}>
              <span className="bar-name">{shortName(row)}</span>
              <span className="bar-track">
                {[35, 60, 75].map((v) => (
                  <span key={v} className="bar-mark" style={{ left: `${v}%` }} />
                ))}
                <span className={`bar-fill ${risk ? FILL[risk] : ''}`} style={{ width: `${(rate ?? 0) * 100}%` }} />
              </span>
              <span className="bar-value">{formatPct(rate)}</span>
              <RiskTag label={risk} />

              <span className="bar-tip" role="tooltip">
                <strong>{row.name}</strong> · {formatInt(row.metrics.totalSchools)} schools
                {row.assessment.indicators.map((ind) => (
                  <span key={ind.indicator} className="bar-tip-line">
                    {ind.name}: {formatPct(ind.rate)} ({ind.risk})
                    {hasPreviousMonth && <span className="muted"> {formatPts(row.change[ind.indicator])}</span>}
                  </span>
                ))}
                <span className="bar-tip-line muted">Click to open this {levelWord}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
