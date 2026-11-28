import { useEffect, useState } from 'react';
import type { MetaResponse, ReviewFilters } from '../../shared/types';
import { api } from './api';
import ReviewPage from './pages/ReviewPage';

type Tab = 'review';

const TABS: { id: Tab; label: string }[] = [{ id: 'review', label: 'Programme review' }];

function tabFromHash(): Tab {
  const id = window.location.hash.replace('#', '');
  return TABS.some((t) => t.id === id) ? (id as Tab) : 'review';
}

export default function App() {
  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(tabFromHash);
  // Filters live here so every screen uses the same month and area.
  const [filters, setFilters] = useState<ReviewFilters | null>(null);

  useEffect(() => {
    api
      .meta()
      .then((m) => {
        setMeta(m);
        setFilters({ month: m.months[m.months.length - 1] });
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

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
      </main>

      <footer className="wrap footer">
        Data source: {meta?.dataSource === 'postgres' ? 'PostgreSQL' : 'CSV files (in memory)'}. All figures are
        calculated from the school response files with fixed rules. No AI model is used.
      </footer>
    </>
  );
}
