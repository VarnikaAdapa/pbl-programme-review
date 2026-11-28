// Schools in the selected block. Shown when the user has drilled down to block level.

import { useState } from 'react';
import type { SchoolRow } from '../../../shared/types';
import { formatInt, formatPct } from '../../../shared/format';
import { downloadCsv, pctNumber } from '../lib/download';
import { HELP } from '../lib/help';
import Help from './Help';
import RiskTag from './RiskTag';

interface Props {
  schools: SchoolRow[];
  fileName: string;
}

export default function SchoolTable({ schools, fileName }: Props) {
  const [search, setSearch] = useState('');
  const q = search.trim().toLowerCase();
  const visible = q
    ? schools.filter((s) => s.schoolName.toLowerCase().includes(q) || s.schoolCode.toLowerCase().includes(q))
    : schools;

  const download = () =>
    downloadCsv(
      fileName,
      ['School', 'Code', 'Ran PBL', 'Evidence submitted', 'Classes reported', 'Subject reported',
        'Counted as participating', 'Enrollment', 'Attendance', 'Attendance rate %', 'Label', 'Attendance in unlisted classes',
        'Suspected enrollment error', 'Left out of rates'],
      visible.map((s) => [
        s.schoolName, s.schoolCode, s.pblConducted ? 'Yes' : 'No', s.evidenceSubmitted ? 'Yes' : 'No',
        s.reportedClasses, s.reportedSubject, s.countedAsParticipating ? 'Yes' : 'No', s.enrollment, s.attendance,
        pctNumber(s.attendanceRate), s.risk ?? '', s.unlistedClassAttendance ? 'Yes' : 'No',
        s.suspectEnrollment ? `Class ${s.suspectEnrollment.grade}: ${s.suspectEnrollment.enrollment}` : '',
        s.excludedFromRates ? 'Yes' : 'No',
      ]),
    );

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Schools in this block</h2>
        <span className="muted">{schools.length} schools · lowest attendance first</span>
      </div>
      <div className="toolbar">
        <input
          type="search"
          className="search"
          placeholder="Search school name or code"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button type="button" className="button" onClick={download}>
          Download CSV
        </button>
      </div>
      <div className="table-scroll">
        <table className="grid">
          <thead>
            <tr>
              <th>School</th>
              <th>Code</th>
              <th>Ran PBL</th>
              <th>Evidence</th>
              <th>Classes reported</th>
              <th>Subject reported</th>
              <th className="num">Enrollment</th>
              <th className="num">Attendance</th>
              <th className="num">Attendance rate</th>
              <th>
                Label <Help text={HELP.schoolLabels} />
              </th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((s) => (
              <tr key={s.schoolCode}>
                <td className="name">{s.schoolName}</td>
                <td className="muted">{s.schoolCode}</td>
                <td>{s.pblConducted ? 'Yes' : <strong>No</strong>}</td>
                <td>{s.evidenceSubmitted ? 'Yes' : s.pblConducted ? <strong>No</strong> : <span className="muted">No</span>}</td>
                <td>{s.reportedClasses}</td>
                <td>{s.reportedSubject}</td>
                <td className="num">{formatInt(s.enrollment)}</td>
                <td className="num">{formatInt(s.attendance)}</td>
                <td className="num">{formatPct(s.attendanceRate)}</td>
                <td><RiskTag label={s.risk} /></td>
                <td className="muted small">
                  {s.suspectEnrollment && (
                    <div className="note-strong">
                      Class {s.suspectEnrollment.grade} enrollment {formatInt(s.suspectEnrollment.enrollment)} looks like a typing error
                      {s.excludedFromRates ? ' (left out of rates)' : ''}
                    </div>
                  )}
                  {s.unlistedClassAttendance && <div>Attendance recorded in classes not listed</div>}
                  {s.pblConducted && !s.countedAsParticipating && <div>Did not report the selected class/subject</div>}
                </td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={11} className="muted">No school matches “{search}”.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
