// Evidence linked to the selected grant and month. Click a picture to see it full size.

import { useEffect, useState } from 'react';
import type { EvidenceItem } from '../../../shared/types';
import { formatMonth } from '../../../shared/format';

export default function EvidenceGallery({ items, month }: { items: EvidenceItem[]; month: string }) {
  const [open, setOpen] = useState<EvidenceItem | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (items.length === 0) {
    return <p className="empty-note">No evidence assets linked for {formatMonth(month)}. Evidence from other months is not shown here.</p>;
  }

  return (
    <>
      <div className="evidence-grid">
        {items.map((e) => (
          <figure key={e.recordId} className="evidence-card">
            <button type="button" className="evidence-thumb" onClick={() => setOpen(e)} aria-label={`View ${e.title}`}>
              <img src={e.url} alt={e.caption} loading="lazy" />
              <span className="synthetic-tag">Synthetic</span>
            </button>
            <figcaption>
              <strong>{e.title}</strong>
              <span className="muted small">
                {e.recordId} · {e.recordType === 'news_clipping' ? 'News clipping' : 'Image'} · {e.displayDistrict}
              </span>
            </figcaption>
          </figure>
        ))}
      </div>

      {open && (
        <div className="viewer" role="dialog" aria-modal="true" aria-label={open.title} onClick={() => setOpen(null)}>
          <div className="viewer-box" onClick={(ev) => ev.stopPropagation()}>
            <div className="viewer-head">
              <strong>{open.title}</strong>
              <button type="button" className="button" onClick={() => setOpen(null)}>
                Close
              </button>
            </div>
            <img src={open.url} alt={open.caption} />
            <table className="mini">
              <tbody>
                <tr><td className="muted">Record</td><td>{open.recordId} ({open.recordType === 'news_clipping' ? 'news clipping' : 'image'})</td></tr>
                <tr><td className="muted">Month</td><td>{formatMonth(open.month)}</td></tr>
                <tr><td className="muted">District</td><td>{open.displayDistrict}</td></tr>
                <tr><td className="muted">Caption</td><td>{open.caption}</td></tr>
                <tr><td className="muted">Usage note</td><td>{open.usageNote}</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
