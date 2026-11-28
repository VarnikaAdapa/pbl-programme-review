import { useEffect, useState } from 'react';
import type { MetaResponse, ReviewFilters } from '../../shared/types';
import { api } from './api';
import GrantPage, { type GrantSelection } from './pages/GrantPage';
import ReviewPage from './pages/ReviewPage';
import SummaryPage from './pages/SummaryPage';

type Tab = 'review' | 'summary' | 'grants';

const TABS: { id: Tab; label: string }[] = [
  { id: 'review', label: 'Programme review' },
  { id: 'summary', label: 'Review summary' },
  { id: 'grants', label: 'Grant report' },
];

function tabFromHash(): Tab {
  const id = window.location.hash.replace('#', '');
  return TABS.some((t) => t.id === id) ? (id as Tab) : 'review';
}

export default function App() {
  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(tabFromHash);
  // Kept here so each screen remembers its choices when you switch tabs.
  const [filters, setFilters] = useState<ReviewFilters | null>(null);
  const [grant, setGrant] = useState<GrantSelection | null>(null);

  useEffect(() => {
    api
      .meta()
      .then((m) => {
        setMeta(m);
        setFilters({ month: m.months[m.months.length - 1] });
        const g = m.grants[0];
        if (g) setGrant({ grantId: g.grantId, month: g.months[g.months.length - 1] });
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    const onHash = () => {
      setTab(tabFromHash());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  /** From the grant screen: open a district on the programme review screen. */
  const openDistrictInReview = (district: string, month: string) => {
    if (!filters) return;
    setFilters({ month, district, excludeSuspect: filters.excludeSuspect });
    window.location.hash = '#review';
  };

  return (
    <>
      <header className="topbar">
        <div className="wrap topbar-inner">
          <span className="app-name">PBL Programme Review</span>
          <span className="app-note">Synthetic assessment data · Jul–Sep 2025</span>
        </div>
      </header>

      <nav className="tabs">
        <div className="wrap">
          {TABS.map((t) => (
            <a key={t.id} href={`#${t.id}`} className={tab === t.id ? 'tab active' : 'tab'}>
              {t.label}
            </a>
          ))}
        </div>
      </nav>

      <main className="wrap">
        {error && <p className="error">Could not load the app: {error}</p>}
        {!error && (!meta || !filters) && <p className="muted">Loading…</p>}
        {meta && filters && tab === 'review' && <ReviewPage meta={meta} filters={filters} onFiltersChange={setFilters} />}
        {meta && filters && tab === 'summary' && <SummaryPage meta={meta} filters={filters} onFiltersChange={setFilters} />}
        {meta && filters && grant && tab === 'grants' && (
          <GrantPage
            meta={meta}
            selection={grant}
            onSelectionChange={setGrant}
            excludeSuspect={filters.excludeSuspect ?? false}
            onExcludeSuspectChange={(v) => setFilters({ ...filters, excludeSuspect: v || undefined })}
            onOpenDistrict={openDistrictInReview}
          />
        )}
      </main>

      <footer className="wrap footer">
        Data source: {meta?.dataSource === 'postgres' ? 'PostgreSQL' : 'CSV files (in memory)'}. All figures are
        calculated from the provided files with fixed rules. No AI model is used.
      </footer>
    </>
  );
}
