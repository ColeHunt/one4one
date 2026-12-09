import { useEffect } from 'react';
import type { Callout, Member } from '@shared/types.js';

interface CalloutPromptProps {
  callout: Callout;
  members: Member[];
  meId: string;
  onAnswer: (calloutId: string, took: boolean) => void;
}

/** Shown on the caught person's phone until they answer. */
export function CalloutPrompt({ callout, members, meId, onAnswer }: CalloutPromptProps) {
  const caller = members.find((member) => member.id === callout.callerId)?.name ?? 'Someone';
  const self = callout.callerId === meId;

  // A buzz, so it isn't missed with the phone in a pocket.
  useEffect(() => {
    navigator.vibrate?.([120, 80, 120]);
  }, [callout.id]);

  return (
    <div className="callout-prompt" role="alertdialog" aria-labelledby="callout-title">
      <p id="callout-title" className="callout-title">
        {self ? 'You owned up to saying it.' : `${caller} caught you saying it.`}
      </p>
      <p className="small">Take your shot. Tapping Took it logs a shot on your tab.</p>
      <div className="callout-buttons">
        <button className="btn btn-brass" onClick={() => onAnswer(callout.id, true)}>
          Took it
        </button>
        <button className="btn btn-quiet" onClick={() => onAnswer(callout.id, false)}>
          {self ? 'Never mind' : "Didn't say it"}
        </button>
      </div>
    </div>
  );
}
