// Programme review, laid out as three steps:
//   1 Overview            - how is the selected area doing this month?
//   2 Where to follow up  - which districts / blocks / schools need attention first?
//   3 Details             - full tables to sort, search, filter and download.
// Drilling down (district -> block -> schools) works from the bars, lists, sentences and tables.

import { useEffect, useState, type ReactNode } from 'react';
import type { GeoRow, Indicator, MetaResponse, ReviewFilters, ReviewResponse } from '../../../shared/types';
import { formatInt, formatMonth, formatPct } from '../../../shared/format';
import { api } from '../api';
import ActionsTable from '../components/ActionsTable';
import AttentionBox from '../components/AttentionBox';
import Breadcrumb from '../components/Breadcrumb';
import Filters from '../components/Filters';
import GeoTable from '../components/GeoTable';
import Help from '../components/Help';
import KpiRow from '../components/KpiRow';
import RankBars from '../components/RankBars';
import RiskTag from '../components/RiskTag';
import SchoolTable from '../components/SchoolTable';
import TrendChart from '../components/TrendChart';
import { HELP } from '../lib/help';

interface Props {
  meta: MetaResponse;
  filters: ReviewFilters;
  onFiltersChange: (f: ReviewFilters) => void;
}

const SHORT_NAMES: Record<Indicator, string> = {
  participation: 'participation',
  evidence: 'evidence',
  attendance: 'attendance',
};

function scopeText(f: ReviewFilters): string {
  const classes = f.grade ? `Class ${f.grade}` : 'Classes 6–8';
  const subject = f.subject === 'math' ? 'Math' : f.subject === 'science' ? 'Science' : 'Math and Science';
  return `${formatMonth(f.month)} · ${classes} · ${subject}${f.excludeSuspect ? ' · suspected enrollment errors left out' : ''}`;
}

function overviewQuestion(f: ReviewFilters): string {
  const month = formatMonth(f.month);
  if (f.block) return `How is ${f.block.replace(`${f.district} - `, '')} (${f.district}) doing in ${month}?`;
  if (f.district) return `How is ${f.district} doing in ${month}?`;
  return `How are all districts doing in ${month}?`;
}

function fileSlug(f: ReviewFilters): string {
  const parts = [
    f.month, f.district, f.block?.replace(`${f.district} - `, ''), f.grade ? `class${f.grade}` : '', f.subject ?? '',
    f.excludeSuspect ? 'excl-suspect' : '',
  ];
  return parts.filter(Boolean).join('_').replace(/\s+/g, '-');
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

/** Short clickable list of areas: name, overall label and the weakest indicator. */
function ShortList({ title, rows, note, onOpen }: { title: string; rows: GeoRow[]; note: string; onOpen: (r: GeoRow) => void }) {
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{title}</h2>
      </div>
      <p className="muted small">{note}</p>
      <table className="grid compact">
        <tbody>
          {rows.map((r) => (
            <tr key={r.name}>
              <td className="name">
                <button type="button" className="inline-link" onClick={() => onOpen(r)}>
                  {r.level === 'block' ? r.name.replace(`${r.district} - `, '') : r.name}
                </button>
              </td>
              <td>
                <RiskTag label={r.assessment.overall} />
              </td>
              <td className="muted small">
                {r.assessment.weakest ? `weakest: ${SHORT_NAMES[r.assessment.weakest.indicator]} ${formatPct(r.assessment.weakest.rate)}` : ''}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default function ReviewPage({ meta, filters, onFiltersChange }: Props) {
  const [review, setReview] = useState<ReviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .review(filters)
      .then((r) => !cancelled && setReview(r))
      .catch((e: Error) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [filters]);

  /** Change the area and bring the user back to the overview of the new area. */
  const openArea = (district?: string, block?: string) => {
    onFiltersChange({ ...filters, district, block });
    scrollToId('step-1');
  };
  const openRow = (row: GeoRow) =>
    row.level === 'district' ? openArea(row.district) : openArea(row.district, row.name);

  // The level below the selected area: districts, or the blocks of a district.
  const ranked = review ? (review.districts ?? (filters.block ? [] : review.blocks)) : [];
  const levelWord = review?.districts ? 'districts' : 'blocks';
  const listSize = Math.min(6, Math.ceil(ranked.length / 2));
  const strongSize = Math.min(6, Math.floor(ranked.length / 2));
  const dq = review?.dataQuality;
  const followQuestion = filters.block
    ? 'Which schools in this block need attention?'
    : `Which ${levelWord} need attention first?`;

  return (
    <>
      <div className="sticky-bar">
        <Filters meta={meta} filters={filters} onChange={onFiltersChange} />
        <div className="sticky-sub">
          <Breadcrumb filters={filters} onNavigate={(d, b) => openArea(d, b)} />
          <span className="muted">
            · {scopeText(filters)}
            {review && ` · ${formatInt(review.current.metrics.totalSchools)} schools`}
            {loading && ' · updating…'}
          </span>
          <nav className="step-links" aria-label="Steps">
            <button type="button" onClick={() => scrollToId('step-1')}>1 Overview</button>
            <button type="button" onClick={() => scrollToId('step-2')}>2 Where to follow up</button>
            <button type="button" onClick={() => scrollToId('step-3')}>3 Details</button>
          </nav>
        </div>
      </div>

      {error && <p className="error">Could not load figures: {error}</p>}
      {!review && !error && <p className="muted">Loading…</p>}

      {review && (
        <div className={loading ? 'updating' : ''}>
          <Step id="step-1" n={1} title="Overview" question={overviewQuestion(review.filters)}>
            <AttentionBox items={review.attention} onOpenArea={openArea} />

            <KpiRow review={review} />

            <div className="two-col">
              <section className="panel">
                <div className="panel-head">
                  <h2>
                    How the overall label is set <Help text={HELP.thresholds} />
                  </h2>
                </div>
                <div className="status-overall">
                  <span className="status-title">Overall</span>
                  <RiskTag label={review.current.assessment.overall} />
                  <span className="muted">= the worst of the three labels below.</span>
                </div>
                <table className="grid compact">
                  <thead>
                    <tr>
                      <th>Indicator</th>
                      <th className="num">Rate</th>
                      <th>Label</th>
                      <th>Rule applied</th>
                    </tr>
                  </thead>
                  <tbody>
                    {review.current.assessment.indicators.map((ind) => (
                      <tr key={ind.indicator} className={ind.indicator === review.current.assessment.weakest?.indicator ? 'selected' : ''}>
                        <td>{ind.name}</td>
                        <td className="num">{formatPct(ind.rate)}</td>
                        <td>
                          <RiskTag label={ind.risk} />
                        </td>
                        <td className="muted">{ind.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="muted small">Shaded row: the indicator that sets the overall label.</p>
              </section>

              <section className="panel">
                <div className="panel-head">
                  <h2>Trend</h2>
                  <span className="muted">hover a month for values · click to switch to it</span>
                </div>
                <TrendChart
                  trend={review.trend}
                  selectedMonth={review.filters.month}
                  onSelectMonth={(month) => onFiltersChange({ ...filters, month })}
                />
                <p className="muted small">Dotted lines mark the 35%, 60% and 75% thresholds. Selected month shaded.</p>
              </section>
            </div>
          </Step>

          <Step id="step-2" n={2} title="Where to follow up" question={followQuestion}>
            <ActionsTable actions={review.actions} emptyText="No actions: every area here is On Track." />
            {review.schools ? (
              <SchoolTable schools={review.schools} fileName={`schools_${fileSlug(filters)}.csv`} />
            ) : (
              <div className="two-col wide-left">
                <RankBars rows={ranked} hasPreviousMonth={review.previousMonth !== null} onOpen={openRow} />
                <div>
                  <ShortList
                    title="Follow up first"
                    rows={ranked.slice(0, listSize)}
                    note={`Top ${listSize} ${levelWord} by priority: worst label, then biggest gap below 75%, then biggest drop.`}
                    onOpen={openRow}
                  />
                  <ShortList
                    title="Strongest"
                    rows={[...ranked].reverse().slice(0, strongSize)}
                    note={`Bottom ${strongSize} of the same ranking: furthest above the thresholds.`}
                    onOpen={openRow}
                  />
                </div>
              </div>
            )}
          </Step>

          <Step id="step-3" n={3} title="Details" question="Full tables: sort any column, search, show one label, download as CSV.">
            {dq && dq.schoolsWithUnlistedClassAttendance > 0 && (
              <p className="data-note">
                <strong>Data note: classes.</strong> {formatInt(dq.schoolsWithUnlistedClassAttendance)} of {formatInt(dq.pblSchools)} schools
                that ran PBL here in {formatMonth(dq.month)} recorded attendance for classes they did not list as PBL classes. Class and
                subject filters take enrollment and attendance from the class/subject columns of every school, and take school counts
                from the classes and subject each school reported. See the README, “Assumptions”.
              </p>
            )}
            {dq && dq.suspectSchools.length > 0 && (
              <div className="data-note">
                <strong>Data note: enrollment.</strong>{' '}
                {dq.suspectSchools.length === 1 ? '1 school here reports' : `${dq.suspectSchools.length} schools here report`} more than
                1,000 students in one class, which is probably a typing error. Attendance rate here is{' '}
                {formatPct(dq.attendanceRateIncludingSuspect)} with {dq.suspectSchools.length === 1 ? 'it' : 'them'} and{' '}
                {formatPct(dq.attendanceRateExcludingSuspect)} without.{' '}
                {filters.excludeSuspect
                  ? 'They are currently left out of enrollment and attendance (still counted for participation and evidence).'
                  : 'They are currently included, so figures match the file. Use “Exclude suspected enrollment errors” at the top to leave them out.'}
                <table className="mini dq-table">
                  <tbody>
                    {dq.suspectSchools.map((sc) => (
                      <tr key={sc.schoolCode}>
                        <td>{sc.schoolName}</td>
                        <td className="muted">{sc.schoolCode}</td>
                        <td>
                          <button type="button" className="inline-link" onClick={() => openArea(sc.district, sc.block)}>
                            {sc.block}
                          </button>
                        </td>
                        <td className="num">
                          Class {sc.grade}: {formatInt(sc.classEnrollment)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {review.districts && (
              <GeoTable
                title="Districts"
                rows={review.districts}
                hasPreviousMonth={review.previousMonth !== null}
                fileName={`districts_${fileSlug(filters)}.csv`}
                onOpen={openRow}
              />
            )}

            <GeoTable
              title={filters.block ? 'This block' : filters.district ? `Blocks in ${filters.district}` : 'All blocks'}
              rows={review.blocks}
              showDistrictColumn={!filters.district}
              hasPreviousMonth={review.previousMonth !== null}
              initialLimit={filters.district ? undefined : 25}
              fileName={`blocks_${fileSlug(filters)}.csv`}
              onOpen={filters.block ? undefined : openRow}
            />
          </Step>
        </div>
      )}
    </>
  );
}
