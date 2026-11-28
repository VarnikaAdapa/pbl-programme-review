// Small wrapper around fetch for the Express API.

import type { GrantReportResponse, MetaResponse, ReviewFilters, ReviewResponse } from '../../shared/types';

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
  return body as T;
}

/** Filters -> "month=2025-09&district=District%20A" (empty values left out). */
export function toQuery(filters: ReviewFilters): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '' && value !== false) params.set(key, String(value));
  }
  return params.toString();
}

export const api = {
  meta: () => getJson<MetaResponse>('/api/meta'),
  review: (filters: ReviewFilters) => getJson<ReviewResponse>(`/api/review?${toQuery(filters)}`),
  grant: (grantId: string, month: string, excludeSuspect: boolean) =>
    getJson<GrantReportResponse>(
      `/api/grants/${encodeURIComponent(grantId)}?month=${month}${excludeSuspect ? '&excludeSuspect=true' : ''}`,
    ),
};
