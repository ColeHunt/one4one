/**
 * The ring a wet glass leaves on a coaster: slightly off-centre, darker where
 * the glass sat heavier, broken in a couple of places, with a faint wash
 * inside and one drip that ran off the rim. Drawn under the coaster's print,
 * in the same 200x200 box. `id` keeps the SVG filter ids unique per instance.
 */
export function CoasterStain({ id }: { id: string }) {
  return (
    <svg className="coaster-stain" viewBox="0 0 200 200" aria-hidden="true">
      <defs>
        <filter id={`${id}-rough`} x="-15%" y="-15%" width="130%" height="130%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7" />
          <feDisplacementMap in="SourceGraphic" scale="3.5" />
        </filter>
        <clipPath id={`${id}-edge`}>
          <circle cx="100" cy="100" r="99" />
        </clipPath>
        <radialGradient id={`${id}-wash`} cx="50%" cy="50%" r="50%">
          <stop offset="60%" stopColor="#8a5a2b" stopOpacity="0.04" />
          <stop offset="100%" stopColor="#8a5a2b" stopOpacity="0.14" />
        </radialGradient>
      </defs>
      {/* About the size of the coaster and a little off-centre, so it runs off one edge. */}
      <g clipPath={`url(#${id}-edge)`}>
      <g filter={`url(#${id}-rough)`} transform="translate(116 112) rotate(-25)">
        <circle r="80" fill={`url(#${id}-wash)`} />
        <circle
          r="80"
          fill="none"
          stroke="#7a4b22"
          strokeOpacity="0.34"
          strokeWidth="3.4"
          strokeDasharray="290 22 130 61"
          strokeLinecap="round"
        />
        <circle
          r="82.5"
          fill="none"
          stroke="#7a4b22"
          strokeOpacity="0.16"
          strokeWidth="1.5"
          strokeDasharray="160 40 210 108"
          strokeLinecap="round"
        />
        <path
          d="M 70 38 q 12 7 15 20"
          fill="none"
          stroke="#7a4b22"
          strokeOpacity="0.24"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </g>
      </g>
    </svg>
  );
}
