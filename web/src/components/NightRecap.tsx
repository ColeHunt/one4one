import { useState } from 'react';
import { bacProfileOf, peakBac, totalStandardDrinks } from '@shared/drinks.js';
import { recordFor } from '@shared/games.js';
import type { Callout, Drink, Match, Member } from '@shared/types.js';
import { formatBac, formatClock, formatStandardDrinks } from '../lib/format.js';
import { nightLabel, nightsOf } from '../lib/night.js';

interface NightRecapProps {
  members: Member[];
  drinks: Drink[];
  matches: Match[];
  callouts: Callout[];
  meId: string;
  now: number;
  onClose: () => void;
}

const DAY_MS = 24 * 3_600_000;

/**
 * A backward-looking summary for a whole trip on one table: the trip as a
 * whole, or one night at a time (nights run 6 AM to 6 AM). Peak BAC spans the
 * chosen window, since "how high did it get" is exactly what a recap is for.
 */
export function NightRecap({ members, drinks, matches, callouts, meId, now, onClose }: NightRecapProps) {
  const nights = nightsOf([
    ...drinks.map((drink) => drink.consumedAt),
    ...matches.map((match) => match.playedAt),
  ]);
  // Default to the trip when there's more than one night to sum up.
  const [view, setView] = useState<'trip' | number>(() => (nights.length > 1 ? 'trip' : (nights[0] ?? 'trip')));

  const window =
    view === 'trip'
      ? { start: nights[0] ?? now, end: now }
      : { start: view, end: Math.min(view + DAY_MS, now) };
  const inWindow = (time: number) => time >= window.start && time < window.end + 1;

  const windowDrinks = drinks.filter((drink) => inWindow(drink.consumedAt));
  const windowMatches = matches.filter((match) => inWindow(match.playedAt));
  const windowCallouts = callouts.filter(
    (callout) => callout.status === 'taken' && inWindow(callout.resolvedAt ?? callout.calledAt),
  );

  const rows = members
    .map((member) => {
      const theirs = windowDrinks.filter((drink) => drink.memberId === member.id);
      // BAC uses all of their drinks, so one from just before the window still counts.
      const allTheirs = drinks.filter((drink) => drink.memberId === member.id);
      const peak =
        member.weightKg != null && theirs.length > 0
          ? peakBac(allTheirs, bacProfileOf(member), window.start, window.end)
          : null;
      return {
        member,
        count: theirs.length,
        standard: totalStandardDrinks(theirs),
        peak,
        record: recordFor(windowMatches, member.id),
        caught: windowCallouts.filter((callout) => callout.targetId === member.id).length,
      };
    })
    .sort((a, b) => b.standard - a.standard || a.member.name.localeCompare(b.member.name));

  const title = view === 'trip' ? 'Trip Recap' : `${nightLabel(view).replace(' night', ' Night')} Recap`;

  return (
    <div className="sheet-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="sheet stack" onClick={(event) => event.stopPropagation()}>
        <div className="row between">
          <h2 className="sheet-title">{title}</h2>
          <button className="btn btn-quiet btn-small" onClick={onClose}>
            Close
          </button>
        </div>

        {nights.length === 0 ? (
          <p className="dim small">Nothing to recap yet.</p>
        ) : (
          <>
            {nights.length > 1 && (
              <div className="recap-tabs" role="group" aria-label="Which night">
                <button aria-pressed={view === 'trip'} onClick={() => setView('trip')}>
                  Whole trip
                </button>
                {nights.map((night) => (
                  <button key={night} aria-pressed={view === night} onClick={() => setView(night)}>
                    {nightLabel(night).replace(' night', '')}
                  </button>
                ))}
              </div>
            )}

            {view !== 'trip' && windowDrinks.length > 0 && (
              <p className="dim small">
                First drink {formatClock(Math.min(...windowDrinks.map((drink) => drink.consumedAt)))}, last{' '}
                {formatClock(Math.max(...windowDrinks.map((drink) => drink.consumedAt)))}
              </p>
            )}

            <div>
              {rows.map((row) => (
                <div className="member-row" key={row.member.id}>
                  <span className="swatch" style={{ background: row.member.color }} aria-hidden="true" />
                  <div>
                    <div className="member-name">
                      {row.member.name}
                      {row.member.id === meId && <span className="muted"> (you)</span>}
                    </div>
                    <div className="member-meta">
                      {row.count} drink{row.count === 1 ? '' : 's'}, {formatStandardDrinks(row.standard)} standard
                      <br />
                      {row.record.wins > 0 || row.record.losses > 0
                        ? `Games ${row.record.wins}-${row.record.losses}`
                        : 'No games'}
                      {row.caught > 0 && `, caught ${row.caught}×`}
                    </div>
                  </div>
                  <div className="member-stats">
                    <div className="member-count">{row.peak == null ? '—' : formatBac(row.peak)}</div>
                    <div className="member-meta">
                      {row.peak != null
                        ? 'peak BAC'
                        : row.member.shareBac || row.member.id === meId
                          ? 'no estimate'
                          : 'private'}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <p className="tiny disclaimer">
              Peak BAC is a rough estimate from each person's own log, never a measure of
              impairment or of who can drive.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
