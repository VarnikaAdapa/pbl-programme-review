// Dense, sortable table of districts or blocks.
// Tools: search, show-only buttons per risk label, sticky header, CSV download.
// Click a name to open that area; click elsewhere on a row to see why it has its label.

import { Fragment, useState, type ReactNode } from 'react';
import type { GeoRow, RiskLabel } from '../../../shared/types';
import { formatInt, formatPct, formatPts } from '../../../shared/format';
import { downloadCsv, pctNumber } from '../lib/download';
import { HELP } from '../lib/help';
import Help from './Help';
import RiskTag from './RiskTag';

type SortKey =
  | 'priorityRank' | 'name' | 'district' | 'schools'
  | 'participation' | 'participationChange'
  | 'evidence' | 'evidenceChange'
  | 'attendance' | 'attendanceChange'
  | 'overall' | RiskLabel;

const RISK_SORT: Record<string, number> = { Critical: 0, 'At Risk': 1, Behind: 2, 'On Track': 3 };
const LABELS: RiskLabel[] = ['On Track', 'Behind', 'At Risk', 'Critical'];
const LABELS_WORST_FIRST: RiskLabel[] = ['Critical', 'At Risk', 'Behind', 'On Track'];
const CHIP_CLASS: Record<RiskLabel, string> = {
  'On Track': 'risk-ok',
  Behind: 'risk-behind',
  'At Risk': 'risk-atrisk',
  Critical: 'risk-critical',
};

function sortValue(row: GeoRow, key: SortKey): number | string {
  const m = row.metrics;
  switch (key) {
    case 'priorityRank': return row.priorityRank;
    case 'name': return row.name;
    case 'district': return row.district;
    case 'schools': return m.totalSchools;
    case 'participation': return m.participationRate ?? -1;
    case 'participationChange': return row.change.participation ?? -99;
    case 'evidence': return m.evidenceRate ?? -1;
    case 'evidenceChange': return row.change.evidence ?? -99;
    case 'attendance': return m.attendanceRate ?? -1;
    case 'attendanceChange': return row.change.attendance ?? -99;
    case 'overall': return row.assessment.overall ? RISK_SORT[row.assessment.overall] : 9;
    default: return m.schoolsByLabel[key];
  }
}

const shortName = (row: GeoRow) => (row.level === 'block' ? row.name.replace(`${row.district} - `, '') : row.name);

interface Props {
  title: string;
  rows: GeoRow[];
  showDistrictColumn?: boolean;
  hasPreviousMonth: boolean;
  initialLimit?: number;
  fileName: string;
  onOpen?: (row: GeoRow) => void; // click a name to drill down
}

export default function GeoTable({ title, rows, showDistrictColumn = false, hasPreviousMonth, initialLimit, fileName, onOpen }: Props) {
  const [sortKey, setSortKey] = useState<SortKey>('priorityRank');
  const [ascending, setAscending] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [search, setSearch] = useState('');
  const [onlyLabel, setOnlyLabel] = useState<RiskLabel | null>(null);

  const levelWord = rows[0]?.level === 'block' ? 'blocks' : 'districts';
  const q = search.trim().toLowerCase();

  const filtered = rows.filter(
    (r) =>
      (!onlyLabel || r.assessment.overall === onlyLabel) &&
      (!q || r.name.toLowerCase().includes(q) || r.district.toLowerCase().includes(q)),
  );
  const sorted = [...filtered].sort((a, b) => {
    const va = sortValue(a, sortKey);
    const vb = sortValue(b, sortKey);
    const cmp = typeof va === 'string' ? va.localeCompare(vb as string) : va - (vb as number);
    return ascending ? cmp : -cmp;
  });
  const limited = initialLimit && !showAll && !q && !onlyLabel;
  const visible = limited ? sorted.slice(0, initialLimit) : sorted;

  const countByLabel = (label: RiskLabel) => rows.filter((r) => r.assessment.overall === label).length;

  const sortBy = (key: SortKey) => {
    if (key === sortKey) setAscending(!ascending);
    else {
      setSortKey(key);
      // Rank and names read best 1→n / A→Z; numbers read best highest first.
      setAscending(key === 'priorityRank' || key === 'name' || key === 'district' || key === 'overall');
    }
  };

  const download = () =>
    downloadCsv(
      fileName,
      [
        'Priority', levelWord === 'blocks' ? 'Block' : 'District', 'District', 'Schools', 'Schools that ran PBL',
        'Schools with evidence', 'Participation %', 'Participation change pts', 'Evidence submission %',
        'Evidence change pts', 'Evidence follow-through %', 'Attendance rate %', 'Attendance change pts',
        'Overall label', 'Reason', 'Schools On Track', 'Schools Behind', 'Schools At Risk', 'Schools Critical',
      ],
      sorted.map((r) => [
        r.priorityRank, r.name, r.district, r.metrics.totalSchools, r.metrics.participatingSchools,
        r.metrics.schoolsWithEvidence, pctNumber(r.metrics.participationRate), pctNumber(r.change.participation),
        pctNumber(r.metrics.evidenceRate), pctNumber(r.change.evidence), pctNumber(r.metrics.evidenceFollowThrough),
        pctNumber(r.metrics.attendanceRate), pctNumber(r.change.attendance), r.assessment.overall ?? '',
        r.assessment.weakest?.reason ?? '', r.metrics.schoolsByLabel['On Track'], r.metrics.schoolsByLabel.Behind,
        r.metrics.schoolsByLabel['At Risk'], r.metrics.schoolsByLabel.Critical,
      ]),
    );

  const Th = ({ k, children, className }: { k: SortKey; children: ReactNode; className?: string }) => (
    <th
      className={`sortable ${className ?? ''}`}
      onClick={() => sortBy(k)}
      aria-sort={sortKey === k ? (ascending ? 'ascending' : 'descending') : 'none'}
    >
      {children}
      {sortKey === k && <span className="sort-mark">{ascending ? '▲' : '▼'}</span>}
    </th>
  );

  const changeCell = (v: number | null) => {
    const text = hasPreviousMonth ? formatPts(v).replace(' pts', '') : '–';
    const cls = text.startsWith('+') ? 'num up' : text.startsWith('−') ? 'num down' : 'num muted';
    return <td className={cls}>{text}</td>;
  };

  const columnCount = 14 + (showDistrictColumn ? 1 : 0);

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{title}</h2>
        <span className="muted">
          {filtered.length === rows.length ? `${rows.length} ${levelWord}` : `${filtered.length} of ${rows.length} ${levelWord}`}
          {' · '}click a name to open it, or a row to see why it has its label
        </span>
      </div>

      <div className="toolbar">
        <input
          type="search"
          className="search"
          placeholder={`Search ${levelWord}`}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label={`Search ${levelWord}`}
        />
        <div className="chips" role="group" aria-label="Show only one label">
          <button type="button" className={onlyLabel === null ? 'chip active' : 'chip'} onClick={() => setOnlyLabel(null)}>
            All
          </button>
          {LABELS_WORST_FIRST.map((l) => (
            <button
              key={l}
              type="button"
              className={`chip ${CHIP_CLASS[l]} ${onlyLabel === l ? 'active' : ''}`}
              onClick={() => setOnlyLabel(onlyLabel === l ? null : l)}
              disabled={countByLabel(l) === 0}
            >
              {l} <span className="chip-count">{countByLabel(l)}</span>
            </button>
          ))}
        </div>
        <button type="button" className="button push-right" onClick={download}>
          Download CSV
        </button>
      </div>

      <div className="table-scroll tall">
        <table className="grid">
          <thead>
            <tr>
              <Th k="priorityRank" className="num">
                # <Help text={HELP.priority} />
              </Th>
              <Th k="name">{levelWord === 'blocks' ? 'Block' : 'District'}</Th>
              {showDistrictColumn && <Th k="district">District</Th>}
              <Th k="schools" className="num">Schools</Th>
              <Th k="participation" className="num">Participation</Th>
              <Th k="participationChange" className="num">
                Δ pts
              </Th>
              <Th k="evidence" className="num">Evidence</Th>
              <Th k="evidenceChange" className="num">Δ pts</Th>
              <Th k="attendance" className="num">Attendance</Th>
              <Th k="attendanceChange" className="num">Δ pts</Th>
              <Th k="overall">
                Overall <Help text={HELP.overall} />
              </Th>
              {LABELS.map((l, i) => (
                <Th key={l} k={l} className="num small-head">
                  {l}
                  {i === 0 && <Help text={HELP.schoolLabels} />}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => {
              const isOpen = expanded === row.name;
              return (
                <Fragment key={row.name}>
                  <tr className={isOpen ? 'row open' : 'row'} onClick={() => setExpanded(isOpen ? null : row.name)}>
                    <td className="num muted">{row.priorityRank}</td>
                    <td className="name">
                      {onOpen ? (
                        <button
                          type="button"
                          className="inline-link"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpen(row);
                          }}
                        >
                          {shortName(row)}
                        </button>
                      ) : (
                        shortName(row)
                      )}
                    </td>
                    {showDistrictColumn && <td>{row.district}</td>}
                    <td className="num">{formatInt(row.metrics.totalSchools)}</td>
                    <td className="num">{formatPct(row.metrics.participationRate)}</td>
                    {changeCell(row.change.participation)}
                    <td className="num">{formatPct(row.metrics.evidenceRate)}</td>
                    {changeCell(row.change.evidence)}
                    <td className="num">{formatPct(row.metrics.attendanceRate)}</td>
                    {changeCell(row.change.attendance)}
                    <td>
                      <RiskTag label={row.assessment.overall} />
                    </td>
                    {LABELS.map((l) => (
                      <td key={l} className="num">
                        {row.metrics.schoolsByLabel[l] || <span className="muted">0</span>}
                      </td>
                    ))}
                  </tr>
                  {isOpen && (
                    <tr className="detail">
                      <td colSpan={columnCount}>
                        <div className="detail-grid">
                          <div>
                            <div className="detail-title">Why this label</div>
                            <ul className="reasons">
                              {row.assessment.indicators.map((ind) => (
                                <li key={ind.indicator}>
                                  <RiskTag label={ind.risk} /> {ind.reason}
                                </li>
                              ))}
                            </ul>
                            <div className="muted">Overall label = the worst of the three.</div>
                          </div>
                          <div>
                            <div className="detail-title">Counts</div>
                            <table className="mini">
                              <tbody>
                                <tr><td>Schools that ran PBL</td><td className="num">{formatInt(row.metrics.participatingSchools)}</td></tr>
                                <tr><td>Schools with evidence</td><td className="num">{formatInt(row.metrics.schoolsWithEvidence)}</td></tr>
                                <tr><td>Evidence follow-through</td><td className="num">{formatPct(row.metrics.evidenceFollowThrough)}</td></tr>
                                <tr><td>Enrollment</td><td className="num">{formatInt(row.metrics.enrollment)}</td></tr>
                                <tr><td>Attendance (sessions)</td><td className="num">{formatInt(row.metrics.attendance)}</td></tr>
                                <tr><td>Attendance, PBL schools only</td><td className="num">{formatPct(row.metrics.attendanceRatePbl)}</td></tr>
                              </tbody>
                            </table>
                          </div>
                        </div>
                        {onOpen && (
                          <button
                            type="button"
                            className="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpen(row);
                            }}
                          >
                            Open {shortName(row)}
                          </button>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {visible.length === 0 && (
              <tr>
                <td colSpan={columnCount} className="muted">
                  Nothing matches. Clear the search or pick “All”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {limited && sorted.length > (initialLimit ?? 0) && (
        <button type="button" className="link-button" onClick={() => setShowAll(true)}>
          Show all {sorted.length} {levelWord}
        </button>
      )}
      {showAll && initialLimit && !q && !onlyLabel && (
        <button type="button" className="link-button" onClick={() => setShowAll(false)}>
          Show first {initialLimit}
        </button>
      )}
    </section>
  );
}
