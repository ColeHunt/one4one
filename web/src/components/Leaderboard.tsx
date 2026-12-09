import { bacBand, bacProfileOf, estimateBac, pace, totalStandardDrinks } from '@shared/drinks.js';
import type { Drink, Member } from '@shared/types.js';
import { BAND_LABEL, formatBac, formatStandardDrinks } from '../lib/format.js';
import { Tally } from './Tally.js';

interface LeaderboardProps {
  members: Member[];
  drinks: Drink[];
  meId: string;
  now: number;
  /** When tonight started: counts reset here; the estimate uses every drink. */
  since: number;
  onSelectMember: (memberId: string) => void;
}

export function Leaderboard({ members, drinks, meId, now, since, onSelectMember }: LeaderboardProps) {
  const rows = members
    .map((member) => {
      const all = drinks.filter((drink) => drink.memberId === member.id);
      const theirs = all.filter((drink) => drink.consumedAt >= since);
      // Members who opted out have their weight redacted server-side, so this
      // is null for them and no estimate can be shown.
      const bac = member.shareBac
        ? estimateBac(all, bacProfileOf(member), now)
        : null;
      return {
        member,
        count: theirs.length,
        standard: totalStandardDrinks(theirs),
        perHour: pace(theirs, now, 60),
        bac,
      };
    })
    .sort((a, b) => b.standard - a.standard || a.member.name.localeCompare(b.member.name));

  return (
    <section className="section">
      <h2>The table</h2>
      <ol className="table-list">
        {rows.map((row) => (
          <li key={row.member.id}>
            <button
              className={`table-row${row.member.id === meId ? ' is-me' : ''}`}
              onClick={() => onSelectMember(row.member.id)}
              aria-label={`See ${row.member.name}'s drinks`}
            >
            <div className="table-who">
              <span className="table-name">
                <span className="swatch" style={{ background: row.member.color }} aria-hidden="true" />
                {row.member.name}
                {row.member.id === meId && <span className="dim"> (you)</span>}
              </span>
              {row.count > 0 ? (
                <Tally count={row.count} color={row.member.color} size="sm" max={30} />
              ) : (
                <span className="dim small">Nothing yet</span>
              )}
            </div>
            <div className="table-stats">
              <span className="table-std">{formatStandardDrinks(row.standard)}</span>
              <span className="dim small">
                {row.bac == null
                  ? row.member.shareBac
                    ? `${row.perHour.toFixed(1)} last hr`
                    : 'Estimate private'
                  : `${formatBac(row.bac)} ${BAND_LABEL[bacBand(row.bac)].toLowerCase()}`}
              </span>
            </div>
            </button>
          </li>
        ))}
      </ol>
      <p className="fine">
        One standard drink is 14 g of alcohol, so a shot and a pint compare fairly. Estimates are
        rough and never a judgement about who can drive.
      </p>
    </section>
  );
}
