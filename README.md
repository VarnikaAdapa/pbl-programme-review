# PBL Programme Review

A small web app for a programme team. It turns three months of school-level Project-Based Learning (PBL) survey data into a monthly review: headline numbers, trends, district and block rankings, and risk labels that explain themselves. You can drill down from all districts to a district, a block and its schools. A grant reporting section and a monthly review summary are being added next (see [Status](#status)).

All data in this repository is **synthetic** and was provided for an assessment. School codes, districts, grants, finance units, images and media records are not real.

- **Live demo:** _add Render URL here_
- **Stack:** React + Vite + TypeScript · Node + Express + TypeScript · PostgreSQL (Supabase)

---

## Status

| Part of the brief | State |
|---|---|
| Tier 1.1 Filters (month, district, block, class, subject) | Done |
| Tier 1.2 Monthly dashboard with month-over-month change | Done |
| Tier 1.3 District and block performance | Done |
| Tier 1.4 Rule-based risk and gap engine | Done |
| Data-quality checks (unlisted classes, suspected enrollment errors) | Done |
| Tier 1.5 Grant reporting assistant | Next |
| Tier 2 Monthly review summary + copy button | Planned |
| Tier 3 Recommended actions | If time allows |

---

## Using the programme review screen

The page is laid out as three steps, with the filters, a breadcrumb and step links pinned at the top.

1. **Overview: how is this area doing?** A "What needs attention" box with a few sentences written by fixed rules (no AI), the headline numbers with month-over-month change, how the overall label is set, and a trend chart (hover a month for values, click it to switch to that month).
2. **Where to follow up: which areas first?** Ranked bars for the level below the selected area (districts, then blocks), switchable between the weakest indicator, participation, evidence and attendance. Hover a bar for all three rates; click it to open that area. At block level this step lists the block's schools instead.
3. **Details.** Full district and block tables: sort any column, search, show one risk label only, and download what you see as CSV. Click a name to open it, or a row to see why it has its label.

Every `?` explains a metric or rule in one or two sentences.

---

## Run it locally

Requirements: Node 22.

```bash
npm install
cp .env.example .env      # leave DATABASE_URL empty to run from the CSV files
npm run dev               # API on :3001, app on http://localhost:5173
```

With a database (Supabase or any Postgres):

```bash
# put the connection string in .env as DATABASE_URL=...
npm run seed              # creates the tables and loads data/ (safe to re-run)
npm run dev
```

Other commands:

```bash
npm test                  # unit tests (Vitest)
npm run typecheck         # TypeScript check
npm run build             # builds the React app and the server into dist/
npm start                 # runs the built app on PORT (default 3001)
```

### Deploying (Render, one web service)

| Setting | Value |
|---|---|
| Build command | `npm ci --include=dev && npm run build` |
| Start command | `npm start` |
| Environment | `DATABASE_URL` = Supabase "Session pooler" connection string |

Express serves the API, the built React app and the evidence images from one URL, so there is no CORS setup.

---

## Architecture

```
data/*.csv ──► server/data/csv.ts ──► npm run seed ──► PostgreSQL (Supabase)
                (parse + validate)                          │
                                                            ▼
                         server/data/repository.ts  (Postgres, or CSV in memory if no DATABASE_URL)
                                                            │ rows
                                                            ▼
                         server/domain/*.ts   pure functions: metrics, risk rules, rankings
                                                            │ computed facts
                                                            ▼
                         server/routes.ts     REST API (/api/meta, /api/review)
                                                            │ JSON
                                                            ▼
                         client/src           React screens (no calculations in the browser)
```

- **All calculations live in `server/domain/`** as plain TypeScript functions with no database or HTTP code in them. That keeps them easy to test and easy to change in one place.
- **The repository layer** hides where data comes from. With `DATABASE_URL` set the server queries Postgres. Without it, it loads the CSV files into memory at start-up. Both return the same types, and the API output is identical in both modes (checked during development).
- **The CSV loader** checks every row: required columns, Yes/No values, whole numbers, known class and subject answers, no duplicate school-month, and no "evidence submitted" without "PBL conducted". A bad row stops the import with the file name and line number.

```
server/
  index.ts            Express app: API, images, built front end
  routes.ts           API routes and input validation
  data/csv.ts         CSV parsing and validation
  data/repository.ts  data source interface
  data/postgres.ts    Postgres implementation (parameterised queries)
  data/memory.ts      in-memory implementation (fallback and tests)
  domain/metrics.ts   dashboard metrics
  domain/risk.ts      thresholds, labels, explanations
  domain/review.ts    month-over-month change, district/block tables, priority, school list
  domain/attention.ts "What needs attention" sentences (rule-based)
  scripts/seed.ts     CSV -> Postgres
  tests/              unit tests
shared/               types and number formatting used by server and client
client/src/           React app
db/schema.sql         database schema
```

---

## Data model

Primary PBL data, normalised into two tables:

| Table | One row per | Key columns |
|---|---|---|
| `schools` | school | `school_code` (PK), name, district, block |
| `school_monthly_responses` | school × month | (`school_code`, `reporting_month`) PK; Yes/No answers; raw and parsed class/subject answers; enrollment and Math/Science attendance per class; the file's derived columns (kept only for checking) |

Grant data:

| Table | One row per |
|---|---|
| `grants` | grant (donor, name, period) |
| `grant_districts` | grant × covered district (split from "District T; District G; ...") |
| `grant_finance` | grant × month × budget line |
| `grant_monthly_reports` | grant × month (report dates, status, performance values as given in the file) |
| `grant_milestones` | milestone parsed from `milestone_summary`, e.g. "Evidence pack prepared: At Risk (M&E Lead)" |
| `evidence_assets` | image or news clipping, linked to grant and month |

Full definitions with constraints are in [`db/schema.sql`](db/schema.sql).

---

## How the dashboard numbers are calculated

For the schools in the selected area and month:

| Metric | Formula |
|---|---|
| Total schools | every school in the area |
| Participating schools | schools that answered "Yes" to PBL conducted |
| Participation | participating ÷ total schools |
| **Evidence submission** (headline) | schools with evidence ÷ **total schools**. Used for risk labels; matches the grant file. |
| Evidence follow-through (secondary) | schools with evidence ÷ **schools that ran PBL** |
| Enrollment | sum of Class 6, 7 and 8 enrollment |
| Attendance | sum of average attendance in every Math and Science session |
| **Attendance rate** (headline) | attendance ÷ (enrollment × number of subjects) |
| Attendance rate, PBL schools only (secondary) | same, counting only schools that ran PBL |
| Month-over-month change | this month's rate minus last month's, in percentage points. July is the first month, so it has none. |

**Why attendance can be higher than enrollment.** A student can attend both a Math session and a Science session, so attendance counts sessions, not students. That is why the rate divides by enrollment × 2 (or × 1 when one subject is selected). Schools that did not run PBL stay in the rate with 0 attendance. This is the same formula as the file's `Derived: Overall PBL attendance rate`, and the unit tests check that our totals equal the file's for every month and that every school gets the same label as the file's `Derived: Risk status`.

---

## Risk rules

Thresholds from the brief, applied by code (`server/domain/risk.ts`):

| Label | Rate |
|---|---|
| On Track | 75% or more |
| Behind | 60% to below 75% |
| At Risk | 35% to below 60% |
| Critical | below 35% |

- **One label per indicator**: participation, evidence submission and attendance.
- **Overall label = the worst of the three.** The indicator that sets it is shown as the reason, e.g. "At Risk: attendance 46.9% is between 35% and 60%."
- **Areas are labelled on their combined rate** (sum ÷ sum), not on the share of schools that are On Track. The number of schools in each label is shown alongside as supporting detail.
- **A single school's label uses its attendance rate**, because its participation and evidence are yes/no. This matches the file's `Derived: Risk status` column.
- Labels use the exact rate, not the rounded number on screen, so they always agree with the file. (Three schools sit within 0.05 points below a threshold; rounding first would have changed their labels.)

Why worst-of-three on combined rates: it reproduces all 9 risk labels in the grant file from the school data, and in July it shows evidence gaps (13 districts Critical on evidence submission) that an attendance-only label would hide.

**Follow-up priority** (the `#` column and "Follow up first" list):

1. worst overall label first,
2. then the biggest gap below 75% on the weakest indicator,
3. then the biggest month-over-month drop on that indicator.

---

## Assumptions

1. **Class and subject filters.** The survey's "which classes" and "which subject" answers do not match the attendance columns: about a third of schools that ran PBL each month have attendance in classes they did not list (July 551 of 1,687; August 625 of 1,899; September 682 of 2,119), and every "Math" or "Science" only school also has attendance in the other subject. So the filters work like this:
   - Enrollment and attendance come from the matching class/subject **columns** of every school in the area.
   - Participating schools and schools with evidence come from what each school **reported** in the classes and subject answers.
   - Total schools stays as every school in the area. (Counting only schools that reported a class would make participation 100%, because schools without PBL answer "Not conducted".)
   - The denominator is the selected classes' enrollment × the number of selected subjects.
   - With no filter, every figure equals the file's own derived totals, and Class 6 + 7 + 8 add up exactly to the total.
   - The dashboard shows a data note with the count for the selected month and area.
2. Enrollment is the same in all three months for every school, so enrollment does not move month to month.
3. District and block never change for a school across months.
4. **Suspected enrollment errors.** Four schools report more than 4,000 students in one class while their other classes have 11 to 60: School ABWR (District D, Class 6: 4,626), School ADHI (District M, Class 7: 4,136), School ACCM (District S, Class 8: 4,410) and School AALP (District AA, Class 6: 4,530). The next largest single class anywhere is 513. These look like typing errors.
   - Rule: a class with more than 1,000 enrolled is flagged (`SUSPECT_CLASS_ENROLLMENT` in `server/domain/metrics.ts`). This catches exactly these four. A relative rule ("10 times the school's other classes") was rejected because it also flags schools that only have one class.
   - By default they are **included**, so every figure matches the provided files (including the grant file, since School ACCM is in Grant AA's District S).
   - The switch **"Exclude suspected enrollment errors"** leaves them out of enrollment and attendance. They are still counted as schools for participation and evidence, because those answers do not depend on enrollment.
   - Impact in September: overall attendance 60.6% with them, 62.8% without. District AA moves from Critical to At Risk in every month; Districts D and M move from At Risk to Behind in September.
   - Wherever the selected area contains one of these schools, the page says so and shows the attendance rate both ways.

---

## Testing

`npm test` runs the unit tests in `server/tests/`. They check:

- threshold edges (75% is On Track, 74.99% is Behind, and so on) and the wording of explanations;
- CSV parsing of class, subject and milestone answers;
- that unfiltered totals equal the file's derived totals for every month, and every school's label equals the file's;
- that Class 6 + 7 + 8 and Math + Science add up to the totals;
- the data-quality counts (551 / 625 / 682) and the four suspected enrollment errors;
- the exclude switch: off by default, and when on it changes attendance (District AA 30.1% to 59.1%) but not school counts;
- the "What needs attention" sentences, including a check that every number in them is a figure from the review;
- that 13 districts are Critical on evidence in July, and that rankings put the worst label first;
- that recalculating each grant's numbers from the school data matches all 9 grant-month rows and their risk labels.

---

## Production notes

- **Security:** all SQL is parameterised; query-string filters are checked against values that exist in the data; error responses do not expose internals; secrets only come from environment variables (`.env` is git-ignored).
- **SSL to Supabase:** the connection uses SSL with `rejectUnauthorized: false` to keep setup simple. In production, pin Supabase's CA certificate instead.
- **Scale:** the API fetches the rows for the selected area and computes in TypeScript. That is fine for 6,900 rows. At larger scale, move the sums into SQL (`GROUP BY district, block, month`) or a materialised view, and cache results per filter combination; the domain functions would then take aggregates instead of rows.
- **No authentication yet:** this is internal programme data, so a real deployment would need sign-in and role-based access (for example programme managers vs M&E leads).

---

## Future improvements

- Move aggregation into SQL views once data grows beyond a few hundred thousand rows.
- Add sign-in and roles.
- Let users upload a new month's CSV through the app, with the same validation as the seed script.
