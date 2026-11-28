// REST API. Each route: validate the query string, fetch rows, hand them to a pure domain function.

import { Router, type Request } from 'express';
import type { Grade, GrantReportResponse, MetaResponse, ReviewFilters, Subject } from '../shared/types';
import type { Repository } from './data/repository';
import { buildGrantActions } from './domain/actions';
import { buildGrantFacts } from './domain/grants';
import { buildGrantAttention, writeGrantReport } from './domain/narrative';
import { buildReview } from './domain/review';

class BadRequest extends Error {}

function queryString(req: Request, name: string): string | undefined {
  const v = req.query[name];
  if (v === undefined || v === '') return undefined;
  if (typeof v !== 'string') throw new BadRequest(`"${name}" must be a single value`);
  return v;
}

/** Reads and checks the review filters against the values that exist in the data. */
async function parseReviewFilters(req: Request, repo: Repository): Promise<ReviewFilters> {
  const months = await repo.getMonths();
  const geography = await repo.getGeography();

  const month = queryString(req, 'month') ?? months[months.length - 1];
  if (!months.includes(month)) throw new BadRequest(`Unknown month "${month}"`);

  let district = queryString(req, 'district');
  const block = queryString(req, 'block');
  if (district && !geography.some((g) => g.district === district)) {
    throw new BadRequest(`Unknown district "${district}"`);
  }
  if (block) {
    const owner = geography.find((g) => g.blocks.includes(block));
    if (!owner) throw new BadRequest(`Unknown block "${block}"`);
    if (district && owner.district !== district) throw new BadRequest(`Block "${block}" is not in ${district}`);
    district = owner.district;
  }

  const gradeText = queryString(req, 'grade');
  let grade: Grade | undefined;
  if (gradeText) {
    if (!['6', '7', '8'].includes(gradeText)) throw new BadRequest('grade must be 6, 7 or 8');
    grade = Number(gradeText) as Grade;
  }

  const subjectText = queryString(req, 'subject');
  let subject: Subject | undefined;
  if (subjectText) {
    if (subjectText !== 'math' && subjectText !== 'science') throw new BadRequest('subject must be math or science');
    subject = subjectText;
  }

  const excludeSuspect = parseExcludeSuspect(req) || undefined;

  return { month, district, block, grade, subject, excludeSuspect };
}

function parseExcludeSuspect(req: Request): boolean {
  const text = queryString(req, 'excludeSuspect');
  if (text && text !== 'true' && text !== 'false') throw new BadRequest('excludeSuspect must be true or false');
  return text === 'true';
}

export function createApiRouter(repo: Repository): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({ ok: true, dataSource: repo.source });
  });

  router.get('/meta', async (_req, res) => {
    const [months, geography, grants] = await Promise.all([repo.getMonths(), repo.getGeography(), repo.getGrants()]);
    const grantList = await Promise.all(
      grants.map(async (g) => ({
        grantId: g.grantId,
        grantName: g.grantName,
        donor: g.donor,
        months: (await repo.getGrantMonthRecords(g.grantId)).map((r) => r.month),
      })),
    );
    const body: MetaResponse = { months, geography, grants: grantList, dataSource: repo.source };
    res.json(body);
  });

  router.get('/review', async (req, res) => {
    const filters = await parseReviewFilters(req, repo);
    const [rows, months] = await Promise.all([
      repo.getSchoolMonths({ district: filters.district, block: filters.block }),
      repo.getMonths(),
    ]);
    res.json(buildReview(rows, months, filters));
  });

  router.get('/grants/:grantId', async (req, res) => {
    const grants = await repo.getGrants();
    const grant = grants.find((g) => g.grantId === req.params.grantId);
    if (!grant) throw new BadRequest(`Unknown grant "${req.params.grantId}"`);

    const records = await repo.getGrantMonthRecords(grant.grantId);
    const months = records.map((r) => r.month).sort();
    const month = queryString(req, 'month') ?? months[months.length - 1];
    if (!months.includes(month)) throw new BadRequest(`No report for ${grant.grantId} in "${month}"`);

    const [schoolRows, finance, evidence] = await Promise.all([
      repo.getSchoolMonths({ districts: grant.districts }),
      repo.getGrantFinance(grant.grantId),
      repo.getEvidence(grant.grantId, month),
    ]);
    const facts = buildGrantFacts({
      grant, records, month, schoolRows, finance, evidence, excludeSuspect: parseExcludeSuspect(req),
    });
    const body: GrantReportResponse = {
      ...facts,
      attention: buildGrantAttention(facts),
      actions: buildGrantActions(facts),
      report: writeGrantReport(facts),
    };
    res.json(body);
  });

  // Unknown /api paths
  router.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  return router;
}

export { BadRequest };
