import { useEffect, useRef } from 'react';

interface TallyProps {
  /** Confirmed marks. */
  count: number;
  /** Marks still in flight, drawn faint after the confirmed ones. */
  pending?: number;
  color: string;
  size?: 'lg' | 'sm';
  /** Past this many marks the rest collapse into "+N". */
  max?: number;
  /** Draw strokes added after mount with a pen-stroke animation. */
  animate?: boolean;
}

const SIZES = {
  lg: { height: 34, gap: 7.5, stroke: 3, gateGap: 10 },
  sm: { height: 15, gap: 3.6, stroke: 1.8, gateGap: 5 },
} as const;

/**
 * A stable pseudo-random value in [-1, 1] for stroke `i`, part `k`, so each
 * mark keeps its hand-drawn wobble across renders instead of jittering.
 */
function wobble(i: number, k: number): number {
  const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return (v - Math.floor(v)) * 2 - 1;
}

/** Tally marks in gates of five, the way a bartender keeps a tab on a coaster. */
export function Tally({ count, pending = 0, color, size = 'lg', max = 40, animate = false }: TallyProps) {
  const total = count + pending;
  const shown = Math.min(total, max);
  const overflow = total - shown;
  const s = SIZES[size];

  // Strokes with an index at or past this number were added while mounted.
  const seenRef = useRef<number | null>(null);
  const firstFresh = seenRef.current ?? shown;
  useEffect(() => {
    seenRef.current = shown;
  }, [shown]);

  const gates: number[][] = [];
  for (let i = 0; i < shown; i += 1) {
    const gate = Math.floor(i / 5);
    (gates[gate] ??= []).push(i);
  }

  const gateWidth = 3 * s.gap + s.stroke * 2 + 4;

  return (
    <span className={`tally tally-${size}`} role="img" aria-label={`${total} drink${total === 1 ? '' : 's'}`}>
      {gates.map((strokes, gateIndex) => (
        <svg
          key={gateIndex}
          width={gateWidth}
          height={s.height + 4}
          viewBox={`-2 -2 ${gateWidth} ${s.height + 4}`}
          aria-hidden="true"
          style={{ marginRight: s.gateGap }}
        >
          {strokes.map((i) => {
            const slot = i % 5;
            const isPending = i >= count;
            const fresh = animate && i >= firstFresh;
            let d: string;
            if (slot < 4) {
              const x = slot * s.gap + s.stroke;
              const x1 = x + wobble(i, 1) * 0.9;
              const y1 = wobble(i, 2) * 1.6 + 1;
              const x2 = x + wobble(i, 3) * 0.9;
              const y2 = s.height - 1 + wobble(i, 4) * 1.6;
              const cx = (x1 + x2) / 2 + wobble(i, 5) * 1.2;
              d = `M ${x1} ${y1} Q ${cx} ${s.height / 2} ${x2} ${y2}`;
            } else {
              // The fifth mark strikes through the four, bottom-left to top-right.
              const y1 = s.height * 0.78 + wobble(i, 1) * 1.5;
              const y2 = s.height * 0.2 + wobble(i, 2) * 1.5;
              const x2 = 3 * s.gap + s.stroke * 2.6;
              d = `M ${-1} ${y1} Q ${x2 / 2} ${(y1 + y2) / 2 + wobble(i, 3) * 1.5} ${x2} ${y2}`;
            }
            return (
              <path
                key={i}
                d={d}
                pathLength={1}
                className={fresh ? 'stroke-fresh' : undefined}
                fill="none"
                stroke={color}
                strokeWidth={s.stroke}
                strokeLinecap="round"
                opacity={isPending ? 0.35 : 1}
              />
            );
          })}
        </svg>
      ))}
      {overflow > 0 && <span className="tally-more">+{overflow}</span>}
    </span>
  );
}
