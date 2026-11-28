// Fallback data source: loads the CSV files into memory when the server starts.
// Also used by the unit tests. Same interface as the Postgres repository.

import { loadGrantData, loadSchoolMonths } from './csv';
import { compareDistrictNames } from '../../shared/format';
import type { Repository, SchoolQuery } from './repository';

export function createMemoryRepository(): Repository {
  const schools = loadSchoolMonths();
  const grantData = loadGrantData();

  const months = [...new Set(schools.map((s) => s.month))].sort();

  const blocksByDistrict = new Map<string, Set<string>>();
  for (const s of schools) {
    if (!blocksByDistrict.has(s.district)) blocksByDistrict.set(s.district, new Set());
    blocksByDistrict.get(s.district)!.add(s.block);
  }
  const geography = [...blocksByDistrict.entries()]
    .map(([district, blocks]) => ({ district, blocks: [...blocks].sort() }))
    .sort((a, b) => compareDistrictNames(a.district, b.district));

  return {
    source: 'csv',
    async getMonths() {
      return months;
    },
    async getGeography() {
      return geography;
    },
    async getSchoolMonths(q: SchoolQuery) {
      return schools.filter(
        (s) =>
          (!q.district || s.district === q.district) &&
          (!q.block || s.block === q.block) &&
          (!q.districts || q.districts.includes(s.district)),
      );
    },
    async getGrants() {
      return grantData.grants;
    },
    async getGrantMonthRecords(grantId) {
      return grantData.monthRecords.filter((r) => r.grantId === grantId);
    },
    async getGrantFinance(grantId) {
      return grantData.finance.filter((r) => r.grantId === grantId);
    },
    async getEvidence(grantId, month) {
      return grantData.evidence.filter((e) => e.grantId === grantId && e.month === month);
    },
  };
}
