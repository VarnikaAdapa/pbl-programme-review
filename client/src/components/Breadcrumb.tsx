import type { ReviewFilters } from '../../../shared/types';

interface Props {
  filters: ReviewFilters;
  onNavigate: (district?: string, block?: string) => void;
}

/** All districts › District S › Block 007. Earlier parts are clickable to go back up. */
export default function Breadcrumb({ filters, onNavigate }: Props) {
  const parts: { label: string; go?: () => void }[] = [
    { label: 'All districts', go: filters.district ? () => onNavigate() : undefined },
  ];
  if (filters.district) {
    parts.push({ label: filters.district, go: filters.block ? () => onNavigate(filters.district) : undefined });
  }
  if (filters.block) parts.push({ label: filters.block.replace(`${filters.district} - `, '') });

  return (
    <nav className="breadcrumb" aria-label="Area">
      {parts.map((p, i) => (
        <span key={p.label}>
          {i > 0 && <span className="crumb-sep">›</span>}
          {p.go ? (
            <button type="button" className="crumb-link" onClick={p.go}>
              {p.label}
            </button>
          ) : (
            <span className="crumb-current">{p.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
