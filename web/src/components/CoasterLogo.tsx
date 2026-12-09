import { CoasterStain } from './CoasterStain.js';

/** Short radial ticks around the rim, like the pressed border on a pub beer mat. */
export const RIM_TICKS = Array.from({ length: 72 }, (_, i) => {
  const a = (i / 72) * Math.PI * 2;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return `M ${(100 + c * 90.5).toFixed(2)} ${(100 + s * 90.5).toFixed(2)} L ${(100 + c * 94.5).toFixed(2)} ${(100 + s * 94.5).toFixed(2)}`;
}).join(' ');

/** One pint glass with a foam head, drawn from its base at the origin. */
function Pint() {
  return (
    <g>
      <path d="M -10 0 L -13.5 -40 L 13.5 -40 L 10 0 Z" fill="var(--pulp)" fillOpacity="0.85" />
      <path d="M -10.6 -7 L -12.6 -31 L 12.6 -31 L 10.6 -7 Z" fill="currentColor" fillOpacity="0.16" />
      <path
        d="M -13.5 -40 q -2 -6 3 -7.5 q 3 -5 8 -2.5 q 4 -5 9 -1 q 6 -2 7 4.5 q 2 3 -0.5 6.5"
        fill="var(--pulp)"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M -10 0 L -13.5 -40 M 13.5 -40 L 10 0 L -10 0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M -12.6 -31 L 12.6 -31" stroke="currentColor" strokeWidth="1" />
      <path d="M -6 -5 L -8.4 -27" stroke="currentColor" strokeWidth="1" strokeOpacity="0.55" strokeLinecap="round" />
      <circle cx="3" cy="-14" r="1.1" fill="currentColor" fillOpacity="0.6" />
      <circle cx="6" cy="-21" r="0.8" fill="currentColor" fillOpacity="0.6" />
      <circle cx="2" cy="-25" r="0.7" fill="currentColor" fillOpacity="0.6" />
    </g>
  );
}

/**
 * The home screen's coaster: a two-colour pub beer mat (brick-red print with a
 * pressed rim, curved lettering and two pints clinking) with a glass ring
 * soaked into it.
 */
export function CoasterLogo() {
  return (
    <div className="coaster coaster-home" aria-hidden="true">
      <CoasterStain id="home-coaster" />
      <svg className="coaster-print coaster-mat" viewBox="0 0 200 200">
        <defs>
          <path id="mat-top" d="M 31 100 A 69 69 0 0 1 169 100" />
          <path id="mat-bottom" d="M 22 100 A 78 78 0 0 0 178 100" />
        </defs>

        <path d={RIM_TICKS} stroke="currentColor" strokeWidth="1.3" strokeOpacity="0.75" />
        <circle cx="100" cy="100" r="87.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="100" cy="100" r="58" fill="none" stroke="currentColor" strokeWidth="1" />
        <circle cx="100" cy="100" r="55.5" fill="none" stroke="currentColor" strokeWidth="0.5" />

        <text className="mat-lettering mat-title">
          <textPath href="#mat-top" startOffset="50%" textAnchor="middle">
            one for one
          </textPath>
        </text>
        <text className="mat-lettering mat-slogan">
          <textPath href="#mat-bottom" startOffset="50%" textAnchor="middle">
            keep the tab
          </textPath>
        </text>
        <path className="mat-star" d="M 0 -5 L 1.4 -1.6 L 5 -1.5 L 2.2 0.8 L 3.1 4.3 L 0 2.3 L -3.1 4.3 L -2.2 0.8 L -5 -1.5 L -1.4 -1.6 Z" transform="translate(28.5 101)" />
        <path className="mat-star" d="M 0 -5 L 1.4 -1.6 L 5 -1.5 L 2.2 0.8 L 3.1 4.3 L 0 2.3 L -3.1 4.3 L -2.2 0.8 L -5 -1.5 L -1.4 -1.6 Z" transform="translate(171.5 101)" />

        {/* Two pints meeting in the middle, with the clink drawn above them. */}
        <g transform="translate(76.5 128) rotate(14)">
          <Pint />
        </g>
        <g transform="translate(123.5 128) rotate(-14) scale(-1 1)">
          <Pint />
        </g>
        <g stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <path d="M 100 69 L 100 61" />
          <path d="M 90.5 71.5 L 86 65.5" />
          <path d="M 109.5 71.5 L 114 65.5" />
        </g>
      </svg>
    </div>
  );
}
