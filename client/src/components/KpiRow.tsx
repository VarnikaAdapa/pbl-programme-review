import type { ReactNode } from 'react';
import type { ReviewResponse } from '../../../shared/types';
import { formatInt, formatIntChange, formatMonth, formatPct, formatPts } from '../../../shared/format';
import { HELP } from '../lib/help';
import Help from './Help';
import RiskTag from './RiskTag';

function Kpi({ label, help, value, children }: { label: string; help: string; value: string; children?: ReactNode }) {
  return (
    <div className="kpi">
      <div className="kpi-label">
        {label} <Help text={help} />
      </div>
      <div className="kpi-value">{value}</div>
      <div className="kpi-sub">{children}</div>
    </div>
  );
}

/** Change line, e.g. "+9.5 pts vs Aug 2025", or a note that there is no earlier month. */
function Change({ text, previousMonth }: { text: string; previousMonth: string | null }) {
  if (!previousMonth) return <div className="muted">No earlier month</div>;
  const cls = text.startsWith('+') ? 'up' : text.startsWith('−') ? 'down' : '';
  return (
    <div>
      <span className={cls}>{text}</span> <span className="muted">vs {formatMonth(previousMonth)}</span>
    </div>
  );
}

export default function KpiRow({ review }: { review: ReviewResponse }) {
  const m = review.current.metrics;
  const p = review.previous?.metrics ?? null;
  const risk = (i: number) => review.current.assessment.indicators[i].risk;
  const pm = review.previousMonth;

  return (
    <div className="kpi-row">
      <Kpi label="Total schools" help={HELP.totalSchools} value={formatInt(m.totalSchools)}>
        <div className="muted">in the selected area</div>
      </Kpi>

      <Kpi label="Participating schools" help={HELP.participatingSchools} value={formatInt(m.participatingSchools)}>
        <Change text={p ? formatIntChange(m.participatingSchools - p.participatingSchools) : ''} previousMonth={pm} />
      </Kpi>

      <Kpi label="Participation" help={HELP.participation} value={formatPct(m.participationRate)}>
        <RiskTag label={risk(0)} />
        <Change text={formatPts(review.change.participation)} previousMonth={pm} />
      </Kpi>

      <Kpi label="Evidence submission" help={HELP.evidence} value={formatPct(m.evidenceRate)}>
        <RiskTag label={risk(1)} />
        <Change text={formatPts(review.change.evidence)} previousMonth={pm} />
        <div className="muted" title="Schools with evidence ÷ schools that ran PBL">
          Follow-through {formatPct(m.evidenceFollowThrough)}
        </div>
      </Kpi>

      <Kpi label="Enrollment" help={HELP.enrollment} value={formatInt(m.enrollment)}>
        <div className="muted">students in the selected classes</div>
        {m.excludedFromRates > 0 && (
          <div className="muted">
            leaves out {m.excludedFromRates} school{m.excludedFromRates === 1 ? '' : 's'} with suspected errors
          </div>
        )}
      </Kpi>

      <Kpi label="Attendance" help={HELP.attendance} value={formatInt(m.attendance)}>
        <div className="muted" title="Each student can attend a Math and a Science session, so this can exceed enrollment.">
          {m.subjectsCounted === 2 ? 'Math + Science sessions' : 'one subject’s sessions'}
        </div>
      </Kpi>

      <Kpi label="Attendance rate" help={HELP.attendanceRate} value={formatPct(m.attendanceRate)}>
        <RiskTag label={risk(2)} />
        <Change text={formatPts(review.change.attendance)} previousMonth={pm} />
        <div className="muted" title="Same rate, counting only schools that ran PBL">
          PBL schools only {formatPct(m.attendanceRatePbl)}
        </div>
      </Kpi>
    </div>
  );
}
