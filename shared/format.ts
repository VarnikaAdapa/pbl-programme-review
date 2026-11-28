// Number and label formatting used by both the server (report text) and the client (screens).

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAMES_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** 0.43458 -> "43.5%" */
export function formatPct(rate: number | null): string {
  if (rate === null || Number.isNaN(rate)) return '–';
  return `${(rate * 100).toFixed(1)}%`;
}

/** Change in a rate, in percentage points: 0.095 -> "+9.5 pts" */
export function formatPts(change: number | null): string {
  if (change === null || Number.isNaN(change)) return '–';
  const pts = Math.round(change * 1000) / 10; // one decimal
  if (pts === 0) return '0.0 pts';
  return `${pts > 0 ? '+' : '−'}${Math.abs(pts).toFixed(1)} pts`;
}

/** Indian digit grouping, as used in programme reports: 402142 -> "4,02,142" */
export function formatInt(n: number | null): string {
  if (n === null || Number.isNaN(n)) return '–';
  return Math.round(n).toLocaleString('en-IN');
}

/** Signed whole-number change: 212 -> "+212" */
export function formatIntChange(n: number | null): string {
  if (n === null) return '–';
  if (n === 0) return '0';
  return `${n > 0 ? '+' : '−'}${formatInt(Math.abs(n))}`;
}

/** "2025-07" -> "Jul 2025" */
export function formatMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

/** "2025-07" -> "July 2025" */
export function formatMonthLong(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${MONTH_NAMES_LONG[m - 1]} ${y}`;
}

/** "2025-10-12" -> "12 Oct 2025" */
export function formatDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return `${d} ${MONTH_NAMES[m - 1]} ${y}`;
}

/** Sort districts naturally: District A, B, ..., Z, AA, AB, ... */
export function compareDistrictNames(a: string, b: string): number {
  const sa = a.replace(/^District /, '');
  const sb = b.replace(/^District /, '');
  return sa.length - sb.length || sa.localeCompare(sb);
}

/** ["District T", "District G", "District AK"] -> "Districts T, G and AK" */
export function formatDistrictList(districts: string[]): string {
  const short = districts.map((d) => d.replace(/^District /, ''));
  if (short.length === 1) return `District ${short[0]}`;
  return `Districts ${short.slice(0, -1).join(', ')} and ${short[short.length - 1]}`;
}

/** "a, b and c" */
export function joinAnd(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}
