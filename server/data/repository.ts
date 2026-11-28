// The rest of the app only talks to this interface, so it does not care
// whether the data comes from Postgres or from the CSV files in memory.

import type { EvidenceAsset, FinanceRow, Grant, GrantMonthRecord, SchoolMonth } from '../../shared/types';
import { createMemoryRepository } from './memory';
import { createPostgresRepository } from './postgres';

export interface SchoolQuery {
  district?: string;
  block?: string;
  districts?: string[]; // used for grants, which cover several districts
}

export interface Repository {
  source: 'postgres' | 'csv';
  getMonths(): Promise<string[]>; // oldest first
  getGeography(): Promise<{ district: string; blocks: string[] }[]>;
  getSchoolMonths(query: SchoolQuery): Promise<SchoolMonth[]>; // all months for the area
  getGrants(): Promise<Grant[]>;
  getGrantMonthRecords(grantId: string): Promise<GrantMonthRecord[]>;
  getGrantFinance(grantId: string): Promise<FinanceRow[]>;
  getEvidence(grantId: string, month: string): Promise<EvidenceAsset[]>;
}

/** Postgres when DATABASE_URL is set, otherwise the CSV files loaded into memory. */
export function createRepository(): Repository {
  const url = process.env.DATABASE_URL;
  if (url && url.trim() !== '') return createPostgresRepository(url);
  return createMemoryRepository();
}
