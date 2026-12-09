import type { Callout, Member } from '@shared/types.js';
import { Tally } from './Tally.js';

interface BannedWordProps {
  members: Member[];
  callouts: Callout[];
  meId: string;
  onCallOut: (targetId: string) => void;
  onCancel: (calloutId: string) => void;
  /** Spectators and closed tables see the tally but can't call anyone out. */
  readOnly?: boolean;
}

/**
 * The banned-word game: say the word, take a shot. Runs the whole trip, so
 * unlike the drink counts it never resets at night. The word itself isn't
 * stored; everyone at the table knows it.
 */
export function BannedWord({ members, callouts, meId, onCallOut, onCancel, readOnly = false }: BannedWordProps) {
  const rows = members
    .map((member) => {
      const theirs = callouts.filter((callout) => callout.targetId === member.id);
      return {
        member,
        taken: theirs.filter((callout) => callout.status === 'taken').length,
        pending: theirs.filter((callout) => callout.status === 'pending'),
      };
    })
    .sort((a, b) => b.taken - a.taken || a.member.name.localeCompare(b.member.name));

  const nameOf = (memberId: string) => members.find((member) => member.id === memberId)?.name ?? 'Someone';

  return (
    <section className="section">
      <h2>Caught saying it</h2>
      <p className="small dim">
        Say the banned word, take a shot. {readOnly ? '' : "Tap Caught when you hear it; they confirm on their phone."}
      </p>
      <ol className="table-list caught-list">
        {rows.map((row) => {
          const mine = row.pending.find((callout) => callout.callerId === meId);
          return (
            <li key={row.member.id} className="caught-row">
              <div className="table-who">
                <span className="table-name">
                  <span className="swatch" style={{ background: row.member.color }} aria-hidden="true" />
                  {row.member.name}
                  {row.member.id === meId && <span className="dim"> (you)</span>}
                </span>
                {row.taken > 0 ? (
                  <Tally count={row.taken} color="#f08a7a" size="sm" max={30} />
                ) : (
                  <span className="dim small">Clean so far</span>
                )}
                {row.pending.length > 0 && (
                  <span className="small caught-waiting">
                    Waiting on {row.member.id === meId ? 'you' : row.member.name}
                    {row.pending.length > 1 ? ` (${row.pending.length})` : ''}, called by{' '}
                    {[...new Set(row.pending.map((callout) => nameOf(callout.callerId)))].join(', ')}
                  </span>
                )}
              </div>
              <div className="caught-actions">
                <span className="table-std" aria-label={`${row.taken} shots`}>
                  {row.taken}
                </span>
                {!readOnly &&
                  (mine ? (
                    <button className="btn btn-quiet btn-small" onClick={() => onCancel(mine.id)}>
                      Take it back
                    </button>
                  ) : (
                    <button className="btn btn-small caught-btn" onClick={() => onCallOut(row.member.id)}>
                      {row.member.id === meId ? 'I said it' : 'Caught'}
                    </button>
                  ))}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
