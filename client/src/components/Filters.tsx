import type { Grade, MetaResponse, ReviewFilters, Subject } from '../../../shared/types';
import { formatMonth } from '../../../shared/format';

interface Props {
  meta: MetaResponse;
  filters: ReviewFilters;
  onChange: (f: ReviewFilters) => void;
}

export default function Filters({ meta, filters, onChange }: Props) {
  const blocks = filters.district ? (meta.geography.find((g) => g.district === filters.district)?.blocks ?? []) : [];
  const latestMonth = meta.months[meta.months.length - 1];

  return (
    <div className="filters">
      <label>
        Month
        <select value={filters.month} onChange={(e) => onChange({ ...filters, month: e.target.value })}>
          {meta.months.map((m) => (
            <option key={m} value={m}>
              {formatMonth(m)}
            </option>
          ))}
        </select>
      </label>

      <label>
        District
        <select
          value={filters.district ?? ''}
          onChange={(e) => onChange({ ...filters, district: e.target.value || undefined, block: undefined })}
        >
          <option value="">All districts ({meta.geography.length})</option>
          {meta.geography.map((g) => (
            <option key={g.district} value={g.district}>
              {g.district}
            </option>
          ))}
        </select>
      </label>

      <label>
        Block
        <select
          value={filters.block ?? ''}
          disabled={!filters.district}
          onChange={(e) => onChange({ ...filters, block: e.target.value || undefined })}
        >
          <option value="">{filters.district ? `All blocks (${blocks.length})` : 'Pick a district first'}</option>
          {blocks.map((b) => (
            <option key={b} value={b}>
              {b.replace(`${filters.district} - `, '')}
            </option>
          ))}
        </select>
      </label>

      <label>
        Class
        <select
          value={filters.grade ?? ''}
          onChange={(e) => onChange({ ...filters, grade: e.target.value ? (Number(e.target.value) as Grade) : undefined })}
        >
          <option value="">Classes 6–8</option>
          <option value="6">Class 6</option>
          <option value="7">Class 7</option>
          <option value="8">Class 8</option>
        </select>
      </label>

      <label>
        Subject
        <select
          value={filters.subject ?? ''}
          onChange={(e) => onChange({ ...filters, subject: (e.target.value || undefined) as Subject | undefined })}
        >
          <option value="">Math and Science</option>
          <option value="math">Math</option>
          <option value="science">Science</option>
        </select>
      </label>

      <label className="check" title="Schools with more than 1,000 students in one class (probably a typing error). Off = figures match the file.">
        <input
          type="checkbox"
          checked={filters.excludeSuspect ?? false}
          onChange={(e) => onChange({ ...filters, excludeSuspect: e.target.checked || undefined })}
        />
        Exclude suspected enrollment errors
      </label>

      <button type="button" className="link-button" onClick={() => onChange({ month: latestMonth })}>
        Reset
      </button>
    </div>
  );
}
