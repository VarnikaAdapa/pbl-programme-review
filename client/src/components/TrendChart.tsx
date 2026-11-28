// Small hand-drawn SVG line chart: three indicators over the reporting months.
// Lines are told apart by style and direct labels, so colour stays reserved for risk labels.
// Hover a month to see its values; click a month to switch the whole page to it.

import { useState } from 'react';
import type { MonthSnapshot } from '../../../shared/types';
import { formatMonth, formatPct } from '../../../shared/format';

interface Props {
  trend: MonthSnapshot[];
  selectedMonth: string;
  onSelectMonth: (month: string) => void;
}

const W = 460;
const H = 230;
const PAD = { left: 38, right: 112, top: 12, bottom: 28 };

const SERIES = [
  { key: 'participationRate', idx: 0, label: 'Participation', dash: '', marker: 'circle', stroke: '#1d3b63' },
  { key: 'evidenceRate', idx: 1, label: 'Evidence', dash: '6 4', marker: 'square', stroke: '#1d3b63' },
  { key: 'attendanceRate', idx: 2, label: 'Attendance', dash: '', marker: 'triangle', stroke: '#6b7480' },
] as const;

// Dotted lines at the risk thresholds (explained in a caption under the chart).
const THRESHOLD_LINES = [0.75, 0.6, 0.35];

export default function TrendChart({ trend, selectedMonth, onSelectMonth }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (trend.length === 1 ? plotW / 2 : (i / (trend.length - 1)) * plotW);
  const y = (rate: number) => PAD.top + (1 - rate) * plotH;
  const colW = trend.length > 1 ? plotW / (trend.length - 1) : plotW;

  const marker = (shape: string, cx: number, cy: number, stroke: string) => {
    if (shape === 'circle') return <circle cx={cx} cy={cy} r={3.5} fill="#fff" stroke={stroke} strokeWidth={1.5} />;
    if (shape === 'square') return <rect x={cx - 3.5} y={cy - 3.5} width={7} height={7} fill="#fff" stroke={stroke} strokeWidth={1.5} />;
    return <path d={`M${cx},${cy - 4.5} L${cx + 4.5},${cy + 3.5} L${cx - 4.5},${cy + 3.5} Z`} fill="#fff" stroke={stroke} strokeWidth={1.5} />;
  };

  // Spread the end labels apart if two lines finish close together.
  const last = trend.length - 1;
  const endLabels = SERIES.map((s) => ({ s, rate: trend[last].metrics[s.key] ?? 0 }))
    .sort((a, b) => b.rate - a.rate)
    .map((item) => ({ ...item, y: y(item.rate) }));
  for (let i = 1; i < endLabels.length; i++) {
    if (endLabels[i].y - endLabels[i - 1].y < 13) endLabels[i].y = endLabels[i - 1].y + 13;
  }

  // Tooltip box for the hovered month.
  const tipW = 178;
  const tipH = 74;
  const tip = hover !== null ? trend[hover] : null;
  const tipX = hover !== null ? (x(hover) + 12 + tipW > W ? x(hover) - 12 - tipW : x(hover) + 12) : 0;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="trend-chart" role="img" aria-label="Indicator trend by month">
      {trend.map((t, i) =>
        t.month === selectedMonth ? <rect key={t.month} x={x(i) - 22} y={PAD.top} width={44} height={plotH} fill="#eef2f7" /> : null,
      )}

      {[0, 0.25, 0.5, 0.75, 1].map((v) => (
        <g key={v}>
          <line x1={PAD.left} x2={PAD.left + plotW} y1={y(v)} y2={y(v)} stroke="#eceff3" />
          <text x={PAD.left - 6} y={y(v) + 4} textAnchor="end" className="chart-axis">
            {v * 100}%
          </text>
        </g>
      ))}

      {THRESHOLD_LINES.map((v) => (
        <line key={v} x1={PAD.left} x2={PAD.left + plotW} y1={y(v)} y2={y(v)} stroke="#9aa4b1" strokeDasharray="2 3" />
      ))}

      {trend.map((t, i) => (
        <text key={t.month} x={x(i)} y={H - 8} textAnchor="middle" className={t.month === selectedMonth ? 'chart-axis strong' : 'chart-axis'}>
          {formatMonth(t.month)}
        </text>
      ))}

      {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + plotH} stroke="#9aa4b1" />}

      {SERIES.map((s) => {
        const points = trend
          .map((t, i) => ({ i, rate: t.metrics[s.key] }))
          .filter((p): p is { i: number; rate: number } => p.rate !== null);
        return (
          <g key={s.key}>
            <polyline
              points={points.map((p) => `${x(p.i)},${y(p.rate)}`).join(' ')}
              fill="none"
              stroke={s.stroke}
              strokeWidth={1.75}
              strokeDasharray={s.dash}
            />
            {points.map((p) => (
              <g key={p.i}>{marker(s.marker, x(p.i), y(p.rate), s.stroke)}</g>
            ))}
          </g>
        );
      })}

      {endLabels.map(({ s, rate, y: ly }) => (
        <text key={s.key} x={x(last) + 10} y={ly + 4} className="chart-label">
          {s.label} {formatPct(rate)}
        </text>
      ))}

      {/* invisible hover / click areas, one per month */}
      {trend.map((t, i) => (
        <rect
          key={t.month}
          x={x(i) - colW / 2}
          y={PAD.top}
          width={colW}
          height={plotH + 18}
          fill="transparent"
          className="chart-hit"
          onMouseEnter={() => setHover(i)}
          onMouseLeave={() => setHover(null)}
          onClick={() => onSelectMonth(t.month)}
        >
          <title>{`Show ${formatMonth(t.month)}`}</title>
        </rect>
      ))}

      {tip && (
        <g className="chart-tip" pointerEvents="none">
          <rect x={tipX} y={PAD.top + 4} width={tipW} height={tipH} fill="#fff" stroke="#c4ccd6" />
          <text x={tipX + 8} y={PAD.top + 20} className="chart-tip-title">
            {formatMonth(tip.month)}
            {tip.month !== selectedMonth ? ' · click to view' : ''}
          </text>
          {SERIES.map((s, k) => (
            <text key={s.key} x={tipX + 8} y={PAD.top + 37 + k * 14} className="chart-tip-line">
              {s.label} {formatPct(tip.metrics[s.key])} · {tip.assessment.indicators[s.idx].risk}
            </text>
          ))}
        </g>
      )}
    </svg>
  );
}
