import type { RecapPerson } from '../lib/recap.js';
import { formatStandardDrinks } from '../lib/format.js';

/*
 * Small charts for the recap. One series each, so no legends: bars carry the
 * accent colour, values sit on the bars that matter, and the grid is a single
 * baseline. Each SVG scales to its container through its viewBox.
 */

const ACCENT = '#d9a441';
const INK = '#f3ebdd';
const DIM = '#b3a493';
const RAIL = '#3e302a';

interface Bar {
  label: string;
  value: number;
  /** Shown on hover and to screen readers. */
  title: string;
}

/** Vertical bars on one baseline, with each nonzero value printed on its bar. */
export function BarChart({ bars, height = 150, label }: { bars: Bar[]; height?: number; label: string }) {
  const width = 340;
  const top = 18;
  const bottom = 22;
  const plot = height - top - bottom;
  const max = Math.max(1, ...bars.map((bar) => bar.value));
  const slot = width / Math.max(1, bars.length);
  const barWidth = Math.max(4, Math.min(36, slot - 4));
  // Crowded axes label every other bar.
  const every = slot < 22 ? 2 : 1;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="recap-chart" role="img" aria-label={label}>
      <line x1={0} x2={width} y1={top + plot + 0.5} y2={top + plot + 0.5} stroke={RAIL} />
      {bars.map((bar, i) => {
        const h = (bar.value / max) * plot;
        const x = i * slot + (slot - barWidth) / 2;
        const y = top + plot - h;
        const r = Math.min(4, barWidth / 2, h);
        return (
          <g key={i}>
            <title>{bar.title}</title>
            {bar.value > 0 && (
              // Rounded at the data end only, square on the baseline.
              <path
                d={`M${x},${top + plot} V${y + r} Q${x},${y} ${x + r},${y} H${x + barWidth - r} Q${x + barWidth},${y} ${x + barWidth},${y + r} V${top + plot} Z`}
                fill={ACCENT}
              />
            )}
            {bar.value > 0 && (every === 1 || bars.length <= 12) && (
              <text x={x + barWidth / 2} y={y - 4} textAnchor="middle" fontSize="10" fill={INK} fontWeight="700">
                {formatStandardDrinks(bar.value)}
              </text>
            )}
            {i % every === 0 && (
              <text x={x + barWidth / 2} y={height - 6} textAnchor="middle" fontSize="10" fill={DIM}>
                {bar.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** Horizontal bars, one row each, label on the left and value on the right. */
export function HBarChart({
  rows,
  label,
}: {
  rows: { key: string; label: string; value: number; valueLabel: string; color?: string }[];
  label: string;
}) {
  const width = 340;
  const rowH = 24;
  const labelW = 118;
  // Room after the longest bar for its value, which sits just past the bar's end.
  const valueW = 92;
  const plot = width - labelW - valueW;
  const max = Math.max(1, ...rows.map((row) => row.value));
  const height = rows.length * rowH;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="recap-chart" role="img" aria-label={label}>
      {rows.map((row, i) => {
        const y = i * rowH;
        const w = Math.max(2, (row.value / max) * plot);
        return (
          <g key={row.key}>
            <title>{`${row.label}: ${row.valueLabel}`}</title>
            <text x={0} y={y + 16} fontSize="11.5" fill={INK}>
              {row.label.length > 17 ? `${row.label.slice(0, 16)}…` : row.label}
            </text>
            <rect x={labelW} y={y + 6} width={w} height={12} rx={3} fill={row.color ?? ACCENT} />
            <text x={labelW + w + 6} y={y + 16} fontSize="11" fill={DIM}>
              {row.valueLabel}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/**
 * People down the side, nights across, standard drinks in each cell. One hue
 * from faint to full brass, with the number printed in every cell so the
 * colour is never the only way to read it.
 */
export function NightGrid({ people, nights }: { people: RecapPerson[]; nights: { label: string }[] }) {
  const max = Math.max(1, ...people.flatMap((person) => person.byNight));
  return (
    <div className="night-grid" role="table" aria-label="Standard drinks per person per night">
      <div className="night-grid-row night-grid-head" role="row">
        <span role="columnheader" />
        {nights.map((night, i) => (
          <span key={i} role="columnheader">
            {night.label}
          </span>
        ))}
        <span role="columnheader">Total</span>
      </div>
      {people.map((person) => (
        <div key={person.member.id} className="night-grid-row" role="row">
          <span className="night-grid-name" role="rowheader">
            <span className="swatch" style={{ background: person.member.color }} aria-hidden="true" />
            {person.member.name}
          </span>
          {person.byNight.map((value, i) => {
            const t = value / max;
            return (
              <span
                key={i}
                role="cell"
                className="night-grid-cell"
                style={{
                  background: value > 0 ? `rgb(217 164 65 / ${0.12 + 0.78 * t})` : 'transparent',
                  color: t > 0.55 ? '#241a0b' : INK,
                }}
              >
                {value > 0 ? formatStandardDrinks(value) : '·'}
              </span>
            );
          })}
          <span role="cell" className="night-grid-total">
            {formatStandardDrinks(person.standard)}
          </span>
        </div>
      ))}
    </div>
  );
}
