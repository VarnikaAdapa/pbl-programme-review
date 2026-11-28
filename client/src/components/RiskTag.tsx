import type { RiskLabel } from '../../../shared/types';

const CLASS_NAMES: Record<RiskLabel, string> = {
  'On Track': 'risk risk-ok',
  Behind: 'risk risk-behind',
  'At Risk': 'risk risk-atrisk',
  Critical: 'risk risk-critical',
};

/** Coloured label. The text is always shown, colour is only a second cue. */
export default function RiskTag({ label }: { label: RiskLabel | null }) {
  if (!label) return <span className="risk risk-none">No data</span>;
  return <span className={CLASS_NAMES[label]}>{label}</span>;
}
