# PBL Programme Review

A small web app for a programme team. It turns three months of school-level Project-Based Learning (PBL) survey data into a monthly review: headline numbers, trends, district and block rankings, and risk labels that explain themselves. You can drill down from all districts to a district, a block and its schools. A review summary screen prepares the monthly meeting: achievements, changes, gaps, priority areas and discussion prompts. A grant reporting screen checks each grant's figures against the school data and drafts a report section from those facts. The three screens match the brief's three workflows: program review, review preparation and grant reporting.

All data in this repository is **synthetic** and was provided for an assessment. School codes, districts, grants, finance units, images and media records are not real.

- **Live demo:** https://pbl-programme-review.onrender.com/ (free plan: the first visit after 15 idle minutes takes 30–60 seconds to wake up)
- **Stack:** React + Vite + TypeScript · Node + Express + TypeScript · PostgreSQL (Supabase)
- **Live data source:** the demo reads from Supabase PostgreSQL, loaded with `npm run seed`. The footer of every page shows the data source.

---

## Status

| Part of the brief | State |
|---|---|
| Tier 1.1 Filters (month, district, block, class, subject) | Done |
| Tier 1.2 Monthly dashboard with month-over-month change | Done |
| Tier 1.3 District and block performance | Done |
| Tier 1.4 Rule-based risk and gap engine | Done |
| Data-quality checks (unlisted classes, suspected enrollment errors) | Done |
| Tier 1.5 Grant reporting assistant | Done |
| Tier 2.3 Report export: **Copy as text** and **Print / save as PDF** on the grant report, CSV download on every table | Done |
| Tier 2.1 Monthly review summary (Review summary tab) | Done |
| Tier 3 Recommended actions (3–5 per screen, rule-based) | Done |

---

## Using the programme review screen

The page is laid out as three steps, with the filters, a breadcrumb and step links pinned at the top.

1. **Overview: how is this area doing?** A "What needs attention" box with a few sentences written by fixed rules (no AI), the headline numbers with month-over-month change, how the overall label is set, and a trend chart (hover a month for values, click it to switch to that month).
2. **Where to follow up: which areas first?** Recommended actions (see below), then ranked bars for the level below the selected area (districts, then blocks), switchable between the weakest indicator, participation, evidence and attendance. Hover a bar for all three rates; click it to open that area. At block level this step lists the block's schools instead.
3. **Details.** Full district and block tables: sort any column, search, show one risk label only, and download what you see as CSV. Click a name to open it, or a row to see why it has its label.

Every `?` explains a metric or rule in one or two sentences.

## Using the review summary screen

Uses the same filters as the programme review screen, so a summary can be made for any month, district, block, class or subject. It shows a printed-page preview with a key facts table and five sections: **Achievements** (only positive facts), **Month-over-month changes**, **Gaps and risks**, **Priority districts/blocks** and **Discussion points**. Discussion points are questions for the meeting built from the figures, for example who follows up on the top-priority area or what changed where a rate fell. They never guess at causes. Every paragraph has a source line; sections can be unticked, then copied as text or printed.

## Using the grant report screen

Pick a grant and a reporting month. The switch for suspected enrollment errors is shared with the programme review screen.

1. **At a glance.** Donor, period, districts (click one to open it on the programme review screen), report due date, report status as given in the file, overall status, a "What needs attention" list and recommended actions for the grant.
2. **Check the facts.** Everything the report is written from:
   - *Programme performance*: each figure recalculated from the school data for the grant's districts, next to the value in the grant file, with a Matches / Differs check.
   - *By district*: the grant's districts ranked by follow-up priority.
   - *Finance*: budget lines as given in the file, a total row worked out from units, and spending against time.
   - *Milestones*: parsed from the milestone summary.
   - *Evidence*: only items tagged to this grant **and** this month, each labelled "Synthetic". Click a picture to see it full size with its caption and usage note.
3. **Report section.** A printed-page preview: a key facts table, then short sections (performance, status, finance, milestones, evidence, follow-up items). Every paragraph has a source line under it. Untick sections you don't need, then **Copy as text** or **Print / save as PDF**.

---

## Run it locally

Requirements: Node 22.

```bash
npm install
cp .env.example .env      # Windows: copy .env.example .env. Leave DATABASE_URL empty to run from the CSV files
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
                         server/routes.ts     REST API (/api/meta, /api/review, /api/grants/:id)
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
  domain/grants.ts    grant facts: checks against the file, finance, pacing, risks
  domain/narrative.ts report writer: facts in, text out (rule-based templates)
  domain/actions.ts   recommended actions (rule-based)
  domain/summary.ts   monthly review summary: facts in, text out (rule-based templates)
  scripts/seed.ts     CSV -> Postgres
  tests/              unit tests
shared/               types, number formatting and report-to-text used by server and client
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

## Grant reporting rules

| Topic | Rule |
|---|---|
| Performance | Recalculated from the school data for the grant's districts with the same formulas as the dashboard, then compared with the grant file field by field (rates to 4 decimals). All 9 grant-months match exactly. With the suspected-error switch on, Grant AA shows which figures differ and why (School ACCM is in District S). |
| Risk status | Worst of participation, evidence submission and attendance. Reproduces all 9 labels in the grant file. |
| Finance totals | Worked out from units, because the file only gives per-line rates. Per-line rates are shown as given. |
| Finance note | Not used. Every one of the 45 rows says "Within plan", including at the end of the grant period with about a fifth of the budget unspent. |
| Spending against time (our rule) | Share of budget used compared with the share of the grant period that has passed (straight line). At the end of September, the end of every grant's period, 79–81% is used, so 19–21% is unspent. That is listed as a follow-up item. Before the period ends, the gap is reported as a fact, not labelled as a risk. |
| Milestones | Parsed from `milestone_summary` into milestone, status and owner. Anything not "Completed" is a follow-up item. |
| Evidence | Only assets tagged to the selected grant and month. If there are none (true for every grant in July), the screen and report say "No evidence assets linked" and never borrow from another month. "District Group" is shown as "Grant-wide (multiple districts)". Every asset is labelled synthetic. |
| Draft report text | **Not used.** The file's `draft_report_text` contradicts the data: the BB and CC September drafts say "Core indicators are on track" while their status is Behind (attendance 65.8% and 63.6%). The app writes its own text from the facts, and a unit test checks that no draft text ever appears in a generated report. |

**Checks between files.** Besides the draft text, the app notices one more inconsistency. In August, Grant CC's milestone says "Evidence pack prepared: Completed", but the evidence index has no CC assets for August. This is shown as a follow-up item.

**Rounding in the finance file.** In 4 rows the cumulative units are 1 more or less than the running total of monthly units, and the file's per-line utilisation rates differ from units ÷ approved by up to 1.1 points. These look like rounding, so the app shows the file's values and does not flag them on screen.

---

## Recommended actions (Tier 3)

Each screen shows up to 5 actions generated by fixed rules in `server/domain/actions.ts`. They are read-only: the app suggests them, it does not track them.

| Field | Rule |
|---|---|
| Which gaps | Programme review: the weakest indicator of each district (or each block in a selected district) that is not On Track, worst areas first. In a single selected block: each indicator below 75%. Grant: each grant indicator below 75% (aimed at the grant district with the lowest rate), milestones not completed, no evidence linked, unspent budget at the end of the period. |
| Owner | Evidence gaps → M&E Lead; participation and attendance gaps → Program Manager; milestones → the owner named in the file. Both roles come from the grant file. |
| Priority | Critical → High, At Risk → Medium, Behind → Low. Grant milestone, evidence and finance gaps → Medium. |
| Due date | Grant actions: that month's report due date. Programme actions: 14 days after the end of the reporting month (our rule). |
| Status | Always Open. |
| Linked metric | The indicator, its rate and label, plus the class/subject filter if one is set. |

---

## How the text is written (AI approach)

No AI model is used at run time. All narrative text (the "What needs attention" sentences, the review summary and the grant report) is produced by rule-based templates:

- **One function, facts in and text out.** `writeGrantReport(facts: GrantFacts): ReportDoc` in `server/domain/narrative.ts`. `GrantFacts` holds only computed figures and values read from the files. `ReportDoc` is a facts table plus sections of paragraphs, each with a source line.
- **Computed facts and generated text are kept apart** on screen: step 2 shows the facts, step 3 shows the text written from them, and the report itself puts the facts table first.
- **Validation:** unit tests extract every number from the generated text and check that each one is a figure in the facts, for all 9 grant-months. The same kind of test covers the "What needs attention" sentences.
- **Works without AI by design.** There is nothing to switch off: the deterministic summary is the product.

**Plugging in an LLM later** (listed under future improvements): replace the body of `writeGrantReport` with a call that sends `GrantFacts` as JSON and asks for the same `ReportDoc` shape. Keep the current templates as the fallback when the model fails or times out. Run the same number-tracing check on the model's output before showing it, and reject or fall back if any number cannot be found in the facts.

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
- that recalculating each grant's numbers from the school data matches all 9 grant-month rows and their risk labels;
- grant facts: the file check (and how it changes with the switch), finance totals and pacing, unspent budget at period end, evidence never borrowed from another month, "District Group" shown as grant-wide, the CC August evidence-pack inconsistency;
- grant report text: the file's draft text never appears, BB September says Behind, and every number in the report traces to the facts;
- recommended actions: owner, priority, due date and status follow the rules, at most 5 per screen;
- the review summary: it has the five sections, discussion points are questions, July has no month-over-month change, and every number in it is a figure from the review.

---

## Limitations

- **Three months of synthetic data.** Month-over-month change starts in August; there is no longer trend.
- **Small areas swing a lot.** Many blocks have 1–3 schools, so one school changes a block's rate by tens of points. Tables show the school count next to every rate so these can be read with care.
- **Survey answers do not match the attendance columns** (see Assumptions 1). The class/subject filter rule is a reasoned choice, not the only possible one.
- **Attendance is self-reported** "average attendance per session". It cannot tell whether the same students attended both subjects.
- **Data checks are rule-based.** Suspected enrollment errors are found with one fixed threshold (more than 1,000 in a class); other kinds of wrong entries would not be caught.
- **Spending against time assumes straight-line spending.** Real grants often plan uneven spending; the file has no spending plan to compare with.
- **Report text comes from templates.** It is accurate and traceable but plain and a little repetitive, and new kinds of facts need new templates.
- **Read-only.** No sign-in, no saving or editing of reports, no upload of new months through the app (new data goes through the seed script).
- **Free hosting.** The demo sleeps when idle and takes up to a minute to wake.

---

## How I used AI while building this

The brief allows AI during development, so I used Claude as a coding assistant. The split:

- **My decisions:** scope and build order; every metric definition (two evidence rates, the attendance formula, how class and subject filters work given the survey inconsistency); worst-of-three risk labels on combined rates; how each data problem is handled (not using the draft report text or the finance notes, the switch for suspected enrollment errors, never borrowing evidence from another month); no AI at runtime; and the plain internal-tool look.
- **Where AI helped:** exploring the CSV files to find inconsistencies, drafting code, components and tests from those decisions, and checking the README against the data.
- **How the result is checked:** unit tests compare every recalculated figure with the provided files (monthly totals, every school's label, all 9 grant rows and their labels), and test that every number in the generated text traces back to a computed fact. I reviewed the code module by module so I can explain and change any part of it.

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
- Optional LLM wording for the grant report, behind the same facts-in/text-out function and number-tracing check (see "How the text is written").
- Save edited report text and a report status per grant and month, so a team can work on a report together.
