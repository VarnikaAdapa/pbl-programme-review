// Builds a CSV file in the browser and downloads it. No server round trip.

function cell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function downloadCsv(fileName: string, header: string[], rows: (string | number | null)[][]): void {
  const lines = [header, ...rows].map((r) => r.map(cell).join(','));
  // Byte-order mark so Excel opens the file as UTF-8.
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Rate as a plain number with one decimal for spreadsheets: 0.4345 -> 43.5 */
export function pctNumber(rate: number | null): number | null {
  return rate === null ? null : Math.round(rate * 1000) / 10;
}
