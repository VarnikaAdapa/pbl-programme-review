// Turns a report preview into plain text for the Copy button.

import type { ReportDoc } from './types';

export function reportToText(doc: ReportDoc, sectionIds?: string[]): string {
  const lines: string[] = [doc.title, doc.subtitle, ''];
  lines.push('Key facts');
  for (const f of doc.facts) lines.push(`- ${f.label}: ${f.value}`);
  lines.push('');
  for (const section of doc.sections) {
    if (sectionIds && !sectionIds.includes(section.id)) continue;
    lines.push(section.heading.toUpperCase());
    for (const p of section.paragraphs) {
      lines.push(p.text);
      lines.push(`  Source: ${p.source}`);
    }
    lines.push('');
  }
  lines.push(doc.note);
  return lines.join('\n');
}
