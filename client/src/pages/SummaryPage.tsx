// Review summary: a one-page summary for a monthly review meeting, for the selected filters.
// Uses the same filters as the programme review screen and the same report preview as the grant report.

import { useEffect, useState } from 'react';
import type { MetaResponse, ReviewFilters, ReviewResponse } from '../../../shared/types';
import { formatInt } from '../../../shared/format';
import { api } from '../api';
import Breadcrumb from '../components/Breadcrumb';
import Filters from '../components/Filters';
import ReportPanel from '../components/ReportPanel';

interface Props {
  meta: MetaResponse;
  filters: ReviewFilters;
  onFiltersChange: (f: ReviewFilters) => void;
}

export default function SummaryPage({ meta, filters, onFiltersChange }: Props) {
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

  return (
    <>
      <div className="sticky-bar">
        <Filters meta={meta} filters={filters} onChange={onFiltersChange} />
        <div className="sticky-sub">
          <Breadcrumb filters={filters} onNavigate={(district, block) => onFiltersChange({ ...filters, district, block })} />
          <span className="muted">
            {review && ` · ${formatInt(review.current.metrics.totalSchools)} schools`}
            {loading && ' · updating…'}
          </span>
        </div>
      </div>

      <p className="muted intro">
        For the monthly review meeting: achievements, changes since last month, gaps, priority areas and questions to
        discuss. It follows the filters above, so you can make one for any month, district, block, class or subject.
      </p>

      {error && <p className="error">Could not load the summary: {error}</p>}
      {!review && !error && <p className="muted">Loading…</p>}
      {review && (
        <div className={loading ? 'updating' : ''}>
          <ReportPanel doc={review.summary} />
        </div>
      )}
    </>
  );
}
