import { bacBand, bacOutlook, bacProfileOf, pace, totalStandardDrinks } from '@shared/drinks.js';
import type { Drink, Member } from '@shared/types.js';
import { BAND_LABEL, formatBac, formatClock, formatDuration, formatStandardDrinks } from '../lib/format.js';
import { RIM_TICKS } from './CoasterLogo.js';
import { CoasterStain } from './CoasterStain.js';
import { Tally } from './Tally.js';

interface CoasterProps {
  roomCode: string;
  me: Member | null;
  /** All of your drinks on this table; the estimate needs them all. */
  myDrinks: Drink[];
  /** When tonight started: the tally and totals count from here. */
  since: number;
  now: number;
  onOpenProfile: () => void;
  onUndo: () => void;
  /** Once a table is closed, logging is frozen: nothing left to undo. */
  closed?: boolean;
}

const INK = '#2a44a0';
/** The mat's printed brick red, matching the home logo. */
const PRINT = 'var(--print)';

/** Your own tab: tally marks on a beer coaster, with the estimate under it. */
export function Coaster({ roomCode, me, myDrinks, since, now, onOpenProfile, onUndo, closed = false }: CoasterProps) {
  const tonight = myDrinks.filter((drink) => drink.consumedAt >= since);
  const standard = totalStandardDrinks(tonight);
  const outlook = me ? bacOutlook(myDrinks, bacProfileOf(me), now) : null;
  const bac = outlook?.bac ?? null;
  const band = bacBand(bac);
  // Drinks still being absorbed will push the estimate higher; warn on where it's heading.
  const headingBand = bacBand(outlook ? Math.max(outlook.bac, outlook.peak) : null);
  const perHour = pace(myDrinks, now, 60);
  // An optimistic drink carries its client id as its id until the server confirms it.
  const pending = tonight.filter((drink) => drink.id === drink.clientId).length;

  return (
    <section className="coaster-section" aria-label="Your tab">
      <div className="coaster">
        <CoasterStain id="my-coaster" />
        <svg className="coaster-print" viewBox="0 0 200 200" aria-hidden="true">
          <defs>
            <path id="rim-top" d="M 28 100 A 72 72 0 0 1 172 100" />
            <path id="rim-bottom" d="M 22 100 A 78 78 0 0 0 178 100" />
          </defs>
          <path d={RIM_TICKS} stroke={PRINT} strokeWidth="1.3" strokeOpacity="0.75" />
          <circle cx="100" cy="100" r="87.5" fill="none" stroke={PRINT} strokeWidth="1.4" />
          <text className="coaster-brand" fill={PRINT}>
            <textPath href="#rim-top" startOffset="50%" textAnchor="middle">
              one4one
            </textPath>
          </text>
          <text className="coaster-code" fill={PRINT}>
            <textPath href="#rim-bottom" startOffset="50%" textAnchor="middle">
              table {roomCode}
            </textPath>
          </text>
        </svg>

        <div className="coaster-body">
          {tonight.length === 0 ? (
            <p className="coaster-empty">Your tab is clear tonight. Log a drink below.</p>
          ) : (
            <Tally count={tonight.length - pending} pending={pending} color={INK} animate />
          )}
          <div className="coaster-number">{formatStandardDrinks(standard)}</div>
          <div className="coaster-label">standard drink{standard === 1 ? '' : 's'} tonight</div>
        </div>
      </div>

      <div className="readout">
        <div>
          <div className="readout-value">{bac == null ? 'No estimate' : formatBac(bac)}</div>
          <div className="readout-label">
            {bac == null ? 'Add your weight for a BAC estimate' : `Estimated BAC, ${BAND_LABEL[band].toLowerCase()}`}
          </div>
        </div>
        <div className="readout-right">
          <div className="readout-value">{perHour.toFixed(1)}</div>
          <div className="readout-label">standard in the last hour</div>
        </div>
      </div>

      {outlook?.rising && (
        <p className="rising">
          Still rising: recent drinks are still being absorbed. Heading for about{' '}
          <strong>{formatBac(outlook.peak)}</strong> around {formatClock(outlook.peakAt)} if you
          stop here.
        </p>
      )}

      {(headingBand === 'high' || headingBand === 'very_high') && (
        <p className="nudge">
          That's a lot in a short time. Have some water, and line up a ride home rather than
          driving.
        </p>
      )}

      {bac != null && (
        <p className="fine">
          A rough estimate from your body, the time and standard drinks. It ignores food,
          tolerance and medication, and it is not a measure of impairment or of whether you can
          legally or safely drive. Only time lowers it: about{' '}
          {formatDuration(Math.max(0, outlook!.zeroAt - now))} to reach zero if you stop now.
          {me && me.heightCm == null && ' Add your height and age in your details for a closer estimate.'}
        </p>
      )}

      <div className="coaster-actions">
        <button className="btn btn-small btn-details" onClick={onOpenProfile}>
          Your details
        </button>
        {!closed && (
          <button className="btn btn-quiet" onClick={onUndo} disabled={myDrinks.length === 0}>
            Undo last drink
          </button>
        )}
      </div>
    </section>
  );
}
