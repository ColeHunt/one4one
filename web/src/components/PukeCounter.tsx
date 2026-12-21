import type { Member, Puke } from '@shared/types.js';
import { formatClock } from '../lib/format.js';
import { Tally } from './Tally.js';

interface PukeCounterProps {
  members: Member[];
  pukes: Puke[];
  meId: string;
  /** Start of tonight (6 AM to 6 AM), for the safety note. */
  since: number;
  onAdd: (memberId: string) => void;
  onRemove: (pukeId: string) => void;
  /** Closed tables show the counts but take no more. */
  readOnly?: boolean;
}

/**
 * A running count, for the whole trip, of who has been sick. It is a joke
 * counter, but being sick is also how alcohol poisoning often starts, so
 * whenever it ticks tonight the table gets a short note on what to watch for.
 */
export function PukeCounter({ members, pukes, meId, since, onAdd, onRemove, readOnly = false }: PukeCounterProps) {
  const rows = members
    .map((member) => {
      const theirs = pukes.filter((puke) => puke.memberId === member.id);
      return { member, theirs, count: theirs.length };
    })
    .sort((a, b) => b.count - a.count || a.member.name.localeCompare(b.member.name));

  const tonight = pukes.filter((puke) => puke.at >= since);
  const nameOf = (memberId: string) => members.find((member) => member.id === memberId)?.name ?? 'Someone';
  const sickTonight = [...new Set(tonight.map((puke) => nameOf(puke.memberId)))];

  return (
    <section className="section">
      <h2>Puke counter</h2>
      <p className="small dim">
        Counts for the whole trip. {readOnly ? '' : "Tap +1 when someone's sick; whoever logged it can take it back."}
      </p>

      {sickTonight.length > 0 && (
        <div className="puke-care" role="note">
          <strong>Keep an eye on {sickTonight.join(', ')}.</strong> Don't leave them alone or let them sleep on
          their back; lie them on their side. Water, not more drinks. If someone is hard to wake, confused,
          breathing slowly or keeps vomiting, call 911.
        </div>
      )}

      <ol className="table-list caught-list">
        {rows.map((row) => {
          // The latest one you can take back: yours to log, or about you.
          const takeBack = [...row.theirs]
            .reverse()
            .find((puke) => puke.reportedBy === meId || puke.memberId === meId);
          const last = row.theirs[row.theirs.length - 1];
          return (
            <li key={row.member.id} className="caught-row">
              <div className="table-who">
                <span className="table-name">
                  <span className="swatch" style={{ background: row.member.color }} aria-hidden="true" />
                  {row.member.name}
                  {row.member.id === meId && <span className="dim"> (you)</span>}
                </span>
                {row.count > 0 ? (
                  <>
                    <Tally count={row.count} color="#9fbf5a" size="sm" max={30} />
                    <span className="small dim">
                      Last at {formatClock(last!.at)}, logged by {last!.reportedBy === meId ? 'you' : nameOf(last!.reportedBy)}
                      {takeBack && !readOnly && (
                        <button className="take-back" onClick={() => onRemove(takeBack.id)}>
                          Take back
                        </button>
                      )}
                    </span>
                  </>
                ) : (
                  <span className="dim small">Held it together</span>
                )}
              </div>
              <div className="caught-actions">
                <span className="table-std" aria-label={`${row.count} times`}>
                  {row.count}
                </span>
                {!readOnly && (
                  <button
                    className="btn btn-small puke-btn"
                    onClick={() => onAdd(row.member.id)}
                    aria-label={`Log that ${row.member.name} was sick`}
                  >
                    +1
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
