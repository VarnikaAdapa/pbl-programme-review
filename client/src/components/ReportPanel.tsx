// Printed-page preview of a generated report, with tools:
// choose which sections to include, copy as text, print or save as PDF.
// Reused by the grant report and the monthly review summary.

import { useEffect, useState } from 'react';
import type { ReportDoc } from '../../../shared/types';
import { reportToText } from '../../../shared/report';
import { copyText } from '../lib/clipboard';

export default function ReportPanel({ doc }: { doc: ReportDoc }) {
  const allIds = doc.sections.map((s) => s.id);
  const [included, setIncluded] = useState<string[]>(allIds);
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle');

  // New report (other grant/month): include every section again.
  useEffect(() => setIncluded(doc.sections.map((s) => s.id)), [doc]);

  const toggle = (id: string) =>
    setIncluded(included.includes(id) ? included.filter((x) => x !== id) : allIds.filter((x) => x === id || included.includes(x)));

  const copy = async () => {
    const ok = await copyText(reportToText(doc, included));
    setCopied(ok ? 'done' : 'failed');
    setTimeout(() => setCopied('idle'), 2500);
  };

  return (
    <div className="report-panel">
      <div className="report-tools no-print">
        <div className="report-sections">
          <span className="muted small">Include:</span>
          {doc.sections.map((s) => (
            <label key={s.id} className="check-inline">
              <input type="checkbox" checked={included.includes(s.id)} onChange={() => toggle(s.id)} />
              {s.heading}
            </label>
          ))}
        </div>
        <div className="report-buttons">
          <button type="button" className="button primary" onClick={copy}>
            {copied === 'done' ? 'Copied' : copied === 'failed' ? 'Copy failed' : 'Copy as text'}
          </button>
          <button type="button" className="button" onClick={() => window.print()}>
            Print / save as PDF
          </button>
        </div>
      </div>

      <article className="report-page">
        <header>
          <h1>{doc.title}</h1>
          <p className="report-subtitle">{doc.subtitle}</p>
        </header>

        <h2>Key facts</h2>
        <table className="report-facts">
          <tbody>
            {doc.facts.map((f) => (
              <tr key={f.label}>
                <th>{f.label}</th>
                <td>{f.value}</td>
                <td className="report-source">{f.source}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {doc.sections
          .filter((s) => included.includes(s.id))
          .map((s) => (
            <section key={s.id}>
              <h2>{s.heading}</h2>
              {s.paragraphs.map((p, i) => (
                <div key={i} className="report-para">
                  <p>{p.text}</p>
                  <p className="report-source">Source: {p.source}</p>
                </div>
              ))}
            </section>
          ))}

        <footer className="report-note">{doc.note}</footer>
      </article>
    </div>
  );
}
