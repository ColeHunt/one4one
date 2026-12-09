import { useEffect } from 'react';
import type { Callout, Member } from '@shared/types.js';
import { formatClock } from '../lib/format.js';

interface CalloutPromptProps {
  /** Your unanswered callouts, oldest first: the shots you owe. */
  owed: Callout[];
  members: Member[];
  meId: string;
  onAnswer: (calloutId: string, took: boolean) => void;
}

/**
 * Shown on the caught person's phone while they owe shots. Slips stack up, so
 * this is a running tab: take one, take them all, or dispute a single line.
 */
export function CalloutPrompt({ owed, members, meId, onAnswer }: CalloutPromptProps) {
  const nameOf = (memberId: string) =>
    memberId === meId ? 'You' : (members.find((member) => member.id === memberId)?.name ?? 'Someone');
  const newest = owed[owed.length - 1];

  // A buzz each time a new slip lands, so it isn't missed with the phone in a pocket.
  useEffect(() => {
    if (newest) navigator.vibrate?.([120, 80, 120]);
  }, [newest?.id]);

  if (owed.length === 0) return null;
  const count = owed.length;

  return (
    <div className="callout-prompt" role="alertdialog" aria-labelledby="callout-title">
      <p id="callout-title" className="callout-title">
        {count === 1
          ? newest!.callerId === meId
            ? 'You owe a shot.'
            : `${nameOf(newest!.callerId)} caught you saying it.`
          : `You owe ${count} shots.`}
      </p>

      {count > 1 && (
        <ul className="owed-list">
          {owed.map((callout) => (
            <li key={callout.id}>
              <span>
                {nameOf(callout.callerId)} caught you at {formatClock(callout.calledAt)}
              </span>
              <button className="btn btn-quiet btn-small" onClick={() => onAnswer(callout.id, false)}>
                Not me
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="small">Each shot you take is logged on your tab.</p>

      <div className="callout-buttons">
        <button className="btn btn-brass" onClick={() => onAnswer(owed[0]!.id, true)}>
          {count === 1 ? 'Took it' : 'Took one'}
        </button>
        {count > 1 ? (
          <button
            className="btn"
            onClick={() => {
              for (const callout of owed) onAnswer(callout.id, true);
            }}
          >
            Took all {count}
          </button>
        ) : (
          <button className="btn btn-quiet" onClick={() => onAnswer(owed[0]!.id, false)}>
            {owed[0]!.callerId === meId ? 'Never mind' : "Didn't say it"}
          </button>
        )}
      </div>
    </div>
  );
}
