// Plain-language definitions shown in the "?" help pop-ups. One place, so wording stays consistent.

export const HELP = {
  totalSchools: 'Every school in the selected area that sent a response this month.',
  participatingSchools:
    'Schools that answered "Yes" to "Was the PBL project conducted this month?". With a class or subject filter, only schools that reported that class or subject.',
  participation: 'Participating schools ÷ total schools.',
  evidence:
    'Schools that submitted evidence ÷ total schools. Follow-through is schools with evidence ÷ schools that ran PBL.',
  enrollment: 'Students enrolled in the selected classes, all sections.',
  attendance:
    'Sum of average attendance in each PBL session. A student can attend both a Math and a Science session, so this can be higher than enrollment.',
  attendanceRate:
    'Attendance ÷ (enrollment × number of subjects). Schools that did not run PBL count with 0. "PBL schools only" leaves them out.',
  overall: 'Each indicator gets a label. The overall label is the worst of the three.',
  thresholds: 'On Track: 75% or more. Behind: 60% to under 75%. At Risk: 35% to under 60%. Critical: under 35%.',
  priority: 'Worst overall label first, then the biggest gap below 75% on the weakest indicator, then the biggest drop since last month.',
  change: 'Change since the previous month, in percentage points. Worked out from unrounded rates.',
  schoolLabels:
    'Schools grouped by their own attendance rate (a single school’s participation and evidence are just yes or no). Same as the file’s "Derived: Risk status".',
  attention:
    'Sentences written by fixed rules from the figures on this page. No AI is used, and every number can be found in the tables below.',
} as const;
