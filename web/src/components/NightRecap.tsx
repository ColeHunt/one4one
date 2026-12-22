import { useEffect, useMemo, useState } from 'react';
import type { Callout, Drink, Match, Member, Puke } from '@shared/types.js';
import { formatBac, formatClock, formatStandardDrinks } from '../lib/format.js';
import { nightLabel } from '../lib/night.js';
import { buildRecap, formatDateRange, recapNights, shortHour, shortNight, type RecapView } from '../lib/recap.js';
import { canvasToBlob, drawRecapImage } from '../lib/recapImage.js';
import { BarChart, HBarChart, NightGrid } from './RecapCharts.js';
import { Timeline } from './Timeline.js';

interface NightRecapProps {
  members: Member[];
  drinks: Drink[];
  matches: Match[];
  callouts: Callout[];
  pukes: Puke[];
  tableName: string | null;
  meId: string;
  now: number;
  onClose: () => void;
}

/**
 * The look back over the whole table, or one night of it (nights run 6 AM to
 * 6 AM): headline numbers, charts across every night, awards and everyone's
 * line, plus a compact picture of it all to send round.
 */
export function NightRecap({ members, drinks, matches, callouts, pukes, tableName, meId, now, onClose }: NightRecapProps) {
  const input = { members, drinks, matches, callouts, pukes, now };
  const nights = recapNights(input);
  // Default to the whole trip when there's more than one night to sum up.
  const [view, setView] = useState<RecapView>(() => (nights.length > 1 ? 'trip' : (nights[0] ?? 'trip')));
  const data = useMemo(
    () => buildRecap(input, view),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [members, drinks, matches, callouts, pukes, now, view],
  );
  const [showShare, setShowShare] = useState(false);

  // The page sits over the table; the table underneath shouldn't scroll with it.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const title = view === 'trip' ? 'Trip Recap' : `${nightLabel(view).replace(' night', ' Night')} Recap`;
  const hourBars = useMemo(() => {
    const used = data.byHour.map((entry, i) => ({ ...entry, i })).filter((entry) => entry.standard > 0);
    if (used.length === 0) return [];
    return data.byHour.slice(used[0]!.i, used[used.length - 1]!.i + 1);
  }, [data]);
  const windowDrinks = drinks.filter(
    (drink) => drink.consumedAt >= data.window.start && drink.consumedAt <= data.window.end,
  );

  return (
    <div className="recap-page" role="dialog" aria-modal="true" aria-label={title}>
      <header className="recap-head">
        <button className="btn btn-quiet btn-small" onClick={onClose}>
          Close
        </button>
        <button
          className="btn btn-brass btn-small"
          onClick={() => setShowShare(true)}
          disabled={data.totals.count === 0}
        >
          Share image
        </button>
      </header>

      <div className="recap-body">
        <p className="recap-kicker">{title}</p>
        <h1 className="recap-title">{tableName ?? 'Your table'}</h1>
        {data.span && (
          <p className="dim">
            {formatDateRange(data.span.first, data.span.last)}
            {view === 'trip'
              ? ` · ${nights.length} night${nights.length === 1 ? '' : 's'}`
              : ` · first drink ${data.people.length > 0 ? formatClock(Math.min(...data.people.flatMap((p) => (p.firstAt == null ? [] : [p.firstAt])))) : ''}`}
          </p>
        )}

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

        {nights.length === 0 ? (
          <p className="dim">Nothing to recap yet. Log a drink and it starts here.</p>
        ) : (
          <>
            <div className="recap-tiles">
              <Tile value={formatStandardDrinks(data.totals.standard)} label="standard drinks" />
              <Tile value={String(data.totals.count)} label={data.totals.count === 1 ? 'drink logged' : 'drinks logged'} />
              <Tile value={String(data.totals.people)} label={data.totals.people === 1 ? 'drinker' : 'drinkers'} />
              <Tile value={String(data.totals.games)} label={data.totals.games === 1 ? 'game' : 'games'} />
              <Tile value={String(data.totals.shotsTaken)} label="banned-word shots" />
              <Tile value={String(data.totals.barfs)} label={data.totals.barfs === 1 ? 'barf' : 'barfs'} />
            </div>

            {data.awards.length > 0 && (
              <section className="recap-section">
                <h2>Awards</h2>
                <div className="recap-awards">
                  {data.awards.map((award) => (
                    <div key={award.title} className="recap-award">
                      <span className="recap-award-title">{award.title}</span>
                      <span className="recap-award-who">
                        {award.winners.map((winner, i) => (
                          <span key={winner.id}>
                            {i > 0 && ' & '}
                            <span className="swatch" style={{ background: winner.color }} aria-hidden="true" />{' '}
                            {winner.name}
                          </span>
                        ))}
                      </span>
                      <span className="small dim">{award.detail}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {view === 'trip' && data.perNight.length > 1 && (
              <section className="recap-section">
                <h2>Drinks by Night</h2>
                <p className="small dim">Standard drinks for the whole table, each night from 6 AM to 6 AM.</p>
                <BarChart
                  label="Standard drinks by night"
                  bars={data.perNight.map((night) => ({
                    label: shortNight(night.start),
                    value: night.standard,
                    title: `${nightLabel(night.start)}: ${formatStandardDrinks(night.standard)} standard drinks, ${night.count} logged`,
                  }))}
                />
              </section>
            )}

            {view === 'trip' && data.nights.length > 1 && (
              <section className="recap-section">
                <h2>Who Drank When</h2>
                <p className="small dim">Standard drinks per person, each night. Darker is more.</p>
                <NightGrid
                  people={data.people.filter((person) => person.count > 0)}
                  nights={data.viewNights.map((night) => ({ label: shortNight(night) }))}
                />
              </section>
            )}

            {view !== 'trip' && windowDrinks.length > 0 && (
              <section className="recap-section recap-timeline">
                <Timeline
                  members={members}
                  drinks={drinks.filter((drink) => drink.consumedAt <= data.window.end)}
                  meId={meId}
                  now={data.window.end}
                  since={data.window.start}
                />
              </section>
            )}

            {hourBars.length > 0 && (
              <section className="recap-section">
                <h2>Busiest Hours</h2>
                <p className="small dim">
                  Standard drinks by time of day{view === 'trip' ? ', every night added together' : ''}.
                </p>
                <BarChart
                  label="Standard drinks by hour"
                  bars={hourBars.map((entry) => ({
                    label: shortHour(entry.hour),
                    value: entry.standard,
                    title: `${shortHour(entry.hour)}: ${formatStandardDrinks(entry.standard)} standard drinks`,
                  }))}
                />
              </section>
            )}

            {data.mix.length > 0 && (
              <section className="recap-section">
                <h2>What We Drank</h2>
                <HBarChart
                  label="Drinks logged by type"
                  rows={data.mix.map((entry) => ({
                    key: entry.key,
                    label: `${entry.emoji} ${entry.label}`,
                    value: entry.count,
                    valueLabel: `${entry.count} · ${formatStandardDrinks(entry.standard)} std`,
                  }))}
                />
              </section>
            )}

            <section className="recap-section">
              <h2>Everyone</h2>
              <div>
                {data.people.map((row) => (
                  <div className="member-row" key={row.member.id}>
                    <span className="swatch" style={{ background: row.member.color }} aria-hidden="true" />
                    <div>
                      <div className="member-name">
                        {row.member.name}
                        {row.member.id === meId && <span className="muted"> (you)</span>}
                      </div>
                      <div className="member-meta">
                        {row.count} drink{row.count === 1 ? '' : 's'}, {formatStandardDrinks(row.standard)} standard
                        {row.shots > 0 && `, ${row.shots} shot${row.shots === 1 ? '' : 's'}`}
                        <br />
                        {row.record.wins > 0 || row.record.losses > 0
                          ? `Games ${row.record.wins}–${row.record.losses}`
                          : 'No games'}
                        {row.caught > 0 && `, caught ${row.caught}×`}
                        {row.barfs > 0 && `, barfed ${row.barfs}×`}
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
            </section>

            <p className="tiny disclaimer">
              Peak BAC is a rough estimate from each person's own log, never a measure of impairment or of
              who can drive. The share image leaves BAC out.
            </p>
          </>
        )}
      </div>

      {showShare && <ShareSheet data={data} tableName={tableName} onClose={() => setShowShare(false)} />}
    </div>
  );
}

function Tile({ value, label }: { value: string; label: string }) {
  return (
    <div className="recap-tile">
      <span className="recap-tile-value">{value}</span>
      <span className="recap-tile-label">{label}</span>
    </div>
  );
}

/**
 * Draws the picture and offers every way to get it out: the phone's share
 * sheet (straight into a chat), copy to the clipboard, or save. The preview
 * itself can also be long-pressed to copy or save on a phone.
 */
function ShareSheet({
  data,
  tableName,
  onClose,
}: {
  data: Parameters<typeof drawRecapImage>[0];
  tableName: string | null;
  onClose: () => void;
}) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let made: string | null = null;
    (async () => {
      try {
        const canvas = await drawRecapImage(data, tableName);
        const png = await canvasToBlob(canvas);
        if (cancelled) return;
        made = URL.createObjectURL(png);
        setBlob(png);
        setUrl(made);
      } catch {
        if (!cancelled) setNote("Couldn't draw the image on this device.");
      }
    })();
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [data, tableName]);

  const fileName = `${(tableName ?? 'one4one').replace(/[^\w-]+/g, '-').toLowerCase()}-recap.png`;
  const file = blob ? new File([blob], fileName, { type: 'image/png' }) : null;
  const canShare = file != null && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  const canCopy = typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write;

  async function share() {
    if (!file) return;
    try {
      await navigator.share({ files: [file], title: tableName ?? 'one4one recap' });
    } catch {
      // Dismissed the share sheet.
    }
  }

  async function copy() {
    if (!blob) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setNote('Copied. Paste it into any chat.');
    } catch {
      setNote("This browser wouldn't copy it. Long-press the picture, or save it.");
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Share the recap">
      <div className="sheet stack" onClick={(event) => event.stopPropagation()}>
        <div className="row between">
          <strong>Share the Recap</strong>
          <button className="btn btn-ghost" style={{ minHeight: 36 }} onClick={onClose}>
            Close
          </button>
        </div>
        {url ? (
          <img className="recap-preview" src={url} alt={`${tableName ?? 'Table'} recap picture`} />
        ) : (
          !note && <p className="dim small">Drawing it…</p>
        )}
        <div className="recap-share-actions">
          {canShare && (
            <button className="btn btn-brass" onClick={share}>
              Share
            </button>
          )}
          {canCopy && (
            <button className={`btn${canShare ? '' : ' btn-brass'}`} onClick={copy} disabled={!blob}>
              Copy image
            </button>
          )}
          {url && (
            <a className="btn" href={url} download={fileName}>
              Save
            </a>
          )}
        </div>
        {note && <p className="small dim">{note}</p>}
        <p className="tiny muted">Leaves out everyone's BAC; it's for the table, not whoever this gets sent to.</p>
      </div>
    </div>
  );
}
