import { getDrinkType } from '@shared/drinks.js';
import type { Drink, Member } from '@shared/types.js';
import { formatClock, formatStandardDrinks } from '../lib/format.js';

interface DrinkLogProps {
  drinks: Drink[];
  members: Member[];
  meId: string;
  onUndo: (drinkId: string) => void;
  /** Once a table is closed, logging is frozen: nothing left to undo. */
  closed?: boolean;
}

export function DrinkLog({ drinks, members, meId, onUndo, closed = false }: DrinkLogProps) {
  const memberOf = (memberId: string) => members.find((member) => member.id === memberId);
  const recent = [...drinks].sort((a, b) => b.consumedAt - a.consumedAt).slice(0, 25);

  return (
    <section className="section">
      <h2>Tonight's tab</h2>
      {recent.length === 0 ? (
        <p className="dim small">Nothing on the tab yet. The first drink anyone logs shows up here.</p>
      ) : (
        <ul className="log">
          {recent.map((drink) => {
            const type = getDrinkType(drink.kind);
            const member = memberOf(drink.memberId);
            // An optimistic row has no server id yet; it is shown faded.
            const isPending = drink.id === drink.clientId;
            return (
              <li className={`log-row${isPending ? ' pending' : ''}`} key={drink.id}>
                <span className="log-time">{formatClock(drink.consumedAt)}</span>
                <span className="log-what">
                  <span className="swatch" style={{ background: member?.color ?? 'var(--dregs)' }} aria-hidden="true" />
                  <span>
                    {member?.name ?? 'Someone'}, {type?.label ?? 'Custom'}{' '}
                    <span className="dim">{formatStandardDrinks(drink.standardDrinks)} std</span>
                  </span>
                </span>
                {drink.memberId === meId && !closed && (
                  <button
                    className="btn btn-quiet btn-small"
                    onClick={() => onUndo(drink.id)}
                    aria-label={`Remove ${type?.label ?? 'drink'} at ${formatClock(drink.consumedAt)}`}
                  >
                    Undo
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
