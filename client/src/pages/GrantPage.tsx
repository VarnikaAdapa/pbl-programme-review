// Grant reporting assistant, laid out as three steps:
//   1 At a glance      - who, what period, current status and what needs attention
//   2 Check the facts  - performance (recalculated vs grant file), districts, finance, milestones, evidence
//   3 Report section   - printed-page preview generated from the facts, to copy or print

import { useEffect, useState, type ReactNode } from 'react';
import type { GrantReportResponse, MetaResponse } from '../../../shared/types';
import { formatDate, formatInt, formatMonth, formatPct, formatPts } from '../../../shared/format';
import { api } from '../api';
import ActionsTable from '../components/ActionsTable';
import AttentionBox from '../components/AttentionBox';
import EvidenceGallery from '../components/EvidenceGallery';
import Help from '../components/Help';
import ReportPanel from '../components/ReportPanel';
import RiskTag from '../components/RiskTag';

export interface GrantSelection {
  grantId: string;
  month: string;
}

interface Props {
  meta: MetaResponse;
  selection: GrantSelection;
  onSelectionChange: (s: GrantSelection) => void;
  excludeSuspect: boolean;
  onExcludeSuspectChange: (v: boolean) => void;
  onOpenDistrict: (district: string, month: string) => void; // jump to the programme review screen
}

function scrollToId(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function Step({ id, n, title, question, children }: { id: string; n: number; title: string; question: string; children: ReactNode }) {
  return (
    <section id={id} className="step">
      <div className="step-head">
        <span className="step-num">{n}</span>
        <h2>{title}</h2>
        <span className="muted">{question}</span>
      </div>
      {children}
    </section>
  );
}

const PACING_HELP =
  'Our rule, not part of the file: compare the share of budget used with the share of the grant period that has passed (straight-line spending). The file’s finance note says "Within plan" on every row, so it is not used.';

export default function GrantPage({ meta, selection, onSelectionChange, excludeSuspect, onExcludeSuspectChange, onOpenDistrict }: Props) {
  const [data, setData] = useState<GrantReportResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .grant(selection.grantId, selection.month, excludeSuspect)
      .then((d) => !cancelled && setData(d))
      .catch((e: Error) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [selection, excludeSuspect]);

  const grantMeta = meta.grants.find((g) => g.grantId === selection.grantId)!;

  return (
    <>
      <div className="sticky-bar">
        <div className="filters">
          <label>
            Grant
            <select
              value={selection.grantId}
              onChange={(e) => {
                const g = meta.grants.find((x) => x.grantId === e.target.value)!;
                onSelectionChange({ grantId: g.grantId, month: g.months.includes(selection.month) ? selection.month : g.months[g.months.length - 1] });
              }}
            >
              {meta.grants.map((g) => (
                <option key={g.grantId} value={g.grantId}>
                  {g.grantName} ({g.donor})
                </option>
              ))}
            </select>
          </label>
          <label>
            Reporting month
            <select value={selection.month} onChange={(e) => onSelectionChange({ ...selection, month: e.target.value })}>
              {grantMeta.months.map((m) => (
                <option key={m} value={m}>
                  {formatMonth(m)}
                </option>
              ))}
            </select>
          </label>
          <label className="check" title="Schools with more than 1,000 students in one class (probably a typing error). Off = figures match the file.">
            <input type="checkbox" checked={excludeSuspect} onChange={(e) => onExcludeSuspectChange(e.target.checked)} />
            Exclude suspected enrollment errors
          </label>
        </div>
        <div className="sticky-sub">
          <span className="breadcrumb">
            <span className="crumb-current">{grantMeta.grantName}</span>
          </span>
          <span className="muted">
            · {formatMonth(selection.month)}
            {loading && ' · updating…'}
          </span>
          <nav className="step-links" aria-label="Steps">
            <button type="button" onClick={() => scrollToId('g-step-1')}>1 At a glance</button>
            <button type="button" onClick={() => scrollToId('g-step-2')}>2 Check the facts</button>
            <button type="button" onClick={() => scrollToId('g-step-3')}>3 Report section</button>
          </nav>
        </div>
      </div>

      {error && <p className="error">Could not load the grant: {error}</p>}
      {!data && !error && <p className="muted">Loading…</p>}

      {data && (
        <div className={loading ? 'updating' : ''}>
          <Step id="g-step-1" n={1} title="At a glance" question={`Where does ${data.grant.grantName} stand for ${formatMonth(data.month)}?`}>
            <div className="grant-header">
              <table className="mini grant-meta">
                <tbody>
                  <tr><td className="muted">Donor</td><td>{data.grant.donor}</td></tr>
                  <tr><td className="muted">Grant period</td><td>{formatDate(data.grant.periodStart)} to {formatDate(data.grant.periodEnd)}</td></tr>
                  <tr>
                    <td className="muted">Districts</td>
                    <td>
                      {data.grant.districts.map((d, i) => (
                        <span key={d}>
                          {i > 0 && ', '}
                          <button type="button" className="inline-link" onClick={() => onOpenDistrict(d, data.month)} title="Open in programme review">
                            {d}
                          </button>
                        </span>
                      ))}
                    </td>
                  </tr>
                  <tr><td className="muted">Report due</td><td>{formatDate(data.reportDueDate)}</td></tr>
                  <tr>
                    <td className="muted">Report status</td>
                    <td>
                      {data.reportStatus} <span className="muted small">(as given in the file)</span>
                    </td>
                  </tr>
                </tbody>
              </table>
              <div className="grant-status">
                <div className="kpi-label">Overall status</div>
                <RiskTag label={data.performance.current.assessment.overall} />
                <div className="small">{data.performance.current.assessment.weakest?.reason}</div>
              </div>
            </div>
            <AttentionBox items={data.attention} onOpenArea={(district) => onOpenDistrict(district, data.month)} />
            <ActionsTable actions={data.actions} emptyText="No actions: indicators are On Track, milestones complete and evidence linked." />
          </Step>

          <Step id="g-step-2" n={2} title="Check the facts" question="Everything the report is written from, with where it comes from.">
            <div className="two-col">
              <section className="panel">
                <div className="panel-head">
                  <h2>Programme performance</h2>
                  <span className="muted">recalculated from school data and compared with the grant file</span>
                </div>
                <table className="grid compact">
                  <thead>
                    <tr>
                      <th>Measure</th>
                      <th className="num">From school data</th>
                      <th className="num">In grant file</th>
                      <th>Check</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.performance.checks.map((c) => (
                      <tr key={c.field}>
                        <td>{c.field}</td>
                        <td className="num">{c.computed}</td>
                        <td className="num">{c.file}</td>
                        <td className={c.matches ? 'check-ok' : 'check-diff'}>{c.matches ? 'Matches' : 'Differs'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className={data.performance.allMatch ? 'muted small' : 'small check-diff-note'}>
                  {data.performance.allMatch
                    ? 'All figures match the grant file.'
                    : data.performance.mismatchReason}
                </p>
                {data.previousMonth && (
                  <p className="muted small">
                    Change since {formatMonth(data.previousMonth)}: participation {formatPts(data.performance.change.participation)},
                    evidence {formatPts(data.performance.change.evidence)}, attendance {formatPts(data.performance.change.attendance)}.
                  </p>
                )}
              </section>

              <section className="panel">
                <div className="panel-head">
                  <h2>By district</h2>
                  <span className="muted">click a district to open it in programme review</span>
                </div>
                <table className="grid compact">
                  <thead>
                    <tr>
                      <th>District</th>
                      <th className="num">Schools</th>
                      <th className="num">Participation</th>
                      <th className="num">Evidence</th>
                      <th className="num">Attendance</th>
                      <th>Overall</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.performance.districts.map((d) => (
                      <tr key={d.name}>
                        <td className="name">
                          <button type="button" className="inline-link" onClick={() => onOpenDistrict(d.name, data.month)}>
                            {d.name}
                          </button>
                        </td>
                        <td className="num">{formatInt(d.metrics.totalSchools)}</td>
                        <td className="num">{formatPct(d.metrics.participationRate)}</td>
                        <td className="num">{formatPct(d.metrics.evidenceRate)}</td>
                        <td className="num">{formatPct(d.metrics.attendanceRate)}</td>
                        <td>
                          <RiskTag label={d.assessment.overall} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="muted small">Sorted by follow-up priority (worst first).</p>
              </section>
            </div>

            <div className="two-col">
              <section className="panel">
                <div className="panel-head">
                  <h2>Finance</h2>
                  <span className="muted">units as given in the file; totals worked out from units</span>
                </div>
                <table className="grid compact">
                  <thead>
                    <tr>
                      <th>Budget line</th>
                      <th className="num">Approved</th>
                      <th className="num">This month</th>
                      <th className="num">Used to date</th>
                      <th className="num">Unspent</th>
                      <th className="num">Used % (file)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.finance.lines.map((l) => (
                      <tr key={l.budgetLine}>
                        <td>{l.budgetLine}</td>
                        <td className="num">{formatInt(l.approvedUnits)}</td>
                        <td className="num">{formatInt(l.monthlyUnits)}</td>
                        <td className="num">{formatInt(l.cumulativeUnits)}</td>
                        <td className="num">{formatInt(l.unspentUnits)}</td>
                        <td className="num">{formatPct(l.fileRate)}</td>
                      </tr>
                    ))}
                    <tr className="total-row">
                      <td>Total</td>
                      <td className="num">{formatInt(data.finance.approvedUnits)}</td>
                      <td className="num">{formatInt(data.finance.monthlyUnits)}</td>
                      <td className="num">{formatInt(data.finance.cumulativeUnits)}</td>
                      <td className="num">{formatInt(data.finance.unspentUnits)}</td>
                      <td className="num">{formatPct(data.finance.utilisation)}</td>
                    </tr>
                  </tbody>
                </table>

                <div className="pacing">
                  <div className="pacing-title">
                    Spending against time <Help text={PACING_HELP} />
                  </div>
                  <div className="pacing-row">
                    <span>Budget used</span>
                    <span className="pacing-track"><span className="pacing-fill" style={{ width: `${data.finance.utilisation * 100}%` }} /></span>
                    <span className="num">{formatPct(data.finance.utilisation)}</span>
                  </div>
                  <div className="pacing-row">
                    <span>Grant period passed</span>
                    <span className="pacing-track"><span className="pacing-fill time" style={{ width: `${data.finance.elapsedShare * 100}%` }} /></span>
                    <span className="num">{formatPct(data.finance.elapsedShare)}</span>
                  </div>
                  <p className="small">
                    {data.finance.monthsElapsed} of {data.finance.monthsTotal} months passed. Spending is{' '}
                    {Math.abs(data.finance.gap * 100).toFixed(1)} points {data.finance.gap < 0 ? 'below' : 'above'} a straight line.
                    {data.finance.periodEnded &&
                      ` The grant period has ended with ${formatInt(data.finance.unspentUnits)} units (${formatPct(
                        data.finance.unspentUnits / data.finance.approvedUnits,
                      )}) unspent.`}
                  </p>
                </div>
              </section>

              <div>
                <section className="panel">
                  <div className="panel-head">
                    <h2>Milestones</h2>
                    <span className="muted">from the milestone summary</span>
                  </div>
                  <table className="grid compact">
                    <thead>
                      <tr>
                        <th>Milestone</th>
                        <th>Status</th>
                        <th>Owner</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.milestones.map((ms) => (
                        <tr key={ms.name}>
                          <td>{ms.name}</td>
                          <td>{ms.status === 'Completed' ? ms.status : <strong>{ms.status}</strong>}</td>
                          <td>{ms.owner}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>

                <section className="panel">
                  <div className="panel-head">
                    <h2>Evidence</h2>
                    <span className="muted">only items tagged to this grant and month · all synthetic</span>
                  </div>
                  <EvidenceGallery items={data.evidence} month={data.month} />
                </section>
              </div>
            </div>
          </Step>

          <Step id="g-step-3" n={3} title="Report section" question="Generated from the facts above. Pick sections, then copy or print.">
            <ReportPanel doc={data.report} />
          </Step>
        </div>
      )}
    </>
  );
}
