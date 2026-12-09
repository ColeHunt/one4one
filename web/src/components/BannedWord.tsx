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
        Say the banned word, take a shot. Faint marks are shots still owed.{' '}
        {readOnly ? '' : 'Tap Caught every time you hear it; they confirm on their phone.'}
      </p>
      <ol className="table-list caught-list">
        {rows.map((row) => {
          // Your most recent unanswered callout on them, if any, so you can take it back.
          const mine = [...row.pending].reverse().find((callout) => callout.callerId === meId);
          return (
            <li key={row.member.id} className="caught-row">
              <div className="table-who">
                <span className="table-name">
                  <span className="swatch" style={{ background: row.member.color }} aria-hidden="true" />
                  {row.member.name}
                  {row.member.id === meId && <span className="dim"> (you)</span>}
                </span>
                {row.taken + row.pending.length > 0 ? (
                  // Taken shots in full ink; owed ones faint until they're paid off.
                  <Tally count={row.taken} pending={row.pending.length} color="#f08a7a" size="sm" max={30} />
                ) : (
                  <span className="dim small">Clean so far</span>
                )}
                {row.pending.length > 0 && (
                  <span className="small caught-waiting">
                    {row.member.id === meId ? 'You owe' : 'Owes'} {row.pending.length} shot
                    {row.pending.length === 1 ? '' : 's'}, caught by{' '}
                    {[...new Set(row.pending.map((callout) => nameOf(callout.callerId)))].join(', ')}
                    {mine && !readOnly && (
                      <button className="take-back" onClick={() => onCancel(mine.id)}>
                        Take back
                      </button>
                    )}
                  </span>
                )}
              </div>
              <div className="caught-actions">
                <span className="table-std" aria-label={`${row.taken} shots taken`}>
                  {row.taken}
                </span>
                {!readOnly && (
                  <button className="btn btn-small caught-btn" onClick={() => onCallOut(row.member.id)}>
                    {row.member.id === meId ? 'I said it' : 'Caught'}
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
