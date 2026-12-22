import { useEffect, useMemo, useState } from 'react';
import { AddDrink } from '../components/AddDrink.js';
import { DrinkLog } from '../components/DrinkLog.js';
import { GamesScoreboard } from '../components/GamesScoreboard.js';
import { Leaderboard } from '../components/Leaderboard.js';
import { BannedWord } from '../components/BannedWord.js';
import { CalloutPrompt } from '../components/CalloutPrompt.js';
import { Coaster } from '../components/Coaster.js';
import { MemberDrinksSheet } from '../components/MemberDrinksSheet.js';
import { MemberGamesSheet } from '../components/MemberGamesSheet.js';
import { NightRecap } from '../components/NightRecap.js';
import { PukeCounter } from '../components/PukeCounter.js';
import { ProfileSheet } from '../components/ProfileSheet.js';
import { ReportMatchSheet } from '../components/ReportMatchSheet.js';
import { Timeline } from '../components/Timeline.js';
import { formatClock } from '../lib/format.js';
import { storeName } from '../lib/identity.js';
import { nightStart } from '../lib/night.js';
import { useRoom } from '../lib/useRoom.js';

interface RoomProps {
  roomCode: string;
  memberId: string;
  name: string;
  onLeave: () => void;
}

type Tab = 'me' | 'table' | 'log' | 'games' | 'more';

/** The bottom bar. Each tab is one short page, so nothing is a long scroll away. */
const TABS: { key: Tab; label: string; icon: JSX.Element }[] = [
  {
    key: 'me',
    label: 'My Tab',
    // A glass.
    icon: <path d="M6 3h12l-1.4 16.2a2 2 0 0 1-2 1.8H9.4a2 2 0 0 1-2-1.8L6 3zM6.6 9h10.8" />,
  },
  {
    key: 'table',
    label: 'Table',
    // People.
    icon: (
      <>
        <circle cx="9" cy="8" r="3.2" />
        <path d="M3 20c0-3.3 2.7-5.6 6-5.6s6 2.3 6 5.6M16 5.2a3.2 3.2 0 0 1 0 5.9M17.5 14.7c2.1.7 3.5 2.6 3.5 5.3" />
      </>
    ),
  },
  {
    key: 'log',
    label: 'Log Drink',
    // A plus: the one thing everyone comes here to do, so it sits in the middle.
    icon: <path d="M12 5v14M5 12h14" />,
  },
  {
    key: 'games',
    label: 'Games',
    // A trophy.
    icon: (
      <path d="M8 4h8v5a4 4 0 0 1-8 0V4zM8 6H4.5c0 2.6 1.4 4 3.7 4.2M16 6h3.5c0 2.6-1.4 4-3.7 4.2M12 13v4M8.5 20h7M10 17h4" />
    ),
  },
  {
    key: 'more',
    label: 'More',
    icon: (
      <>
        <circle cx="5" cy="12" r="1.4" />
        <circle cx="12" cy="12" r="1.4" />
        <circle cx="19" cy="12" r="1.4" />
      </>
    ),
  },
];

const STATUS_LABEL = {
  connecting: 'Connecting…',
  online: 'Live',
  offline: 'Offline, retrying',
} as const;

export function Room({ roomCode, memberId, name, onLeave }: RoomProps) {
  const {
    status,
    room,
    drinks,
    matches,
    error,
    fatalError,
    addDrink,
    undoDrink,
    reportMatch,
    retractMatch,
    callouts,
    pukes,
    addPuke,
    removePuke,
    callOut,
    resolveCallout,
    cancelCallout,
    updateProfile,
    closeRoom,
    reopenRoom,
    renameRoom,
    removeMember,
  } = useRoom(roomCode, memberId, name);
  const closed = room?.closedAt != null;
  const [showProfile, setShowProfile] = useState(false);
  const [showReportMatch, setShowReportMatch] = useState(false);
  const [showRecap, setShowRecap] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedWatch, setCopiedWatch] = useState(false);
  const [tab, setTab] = useState<Tab>('me');
  // A new tab starts at its top, like a new page.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);
  const [editingRoomName, setEditingRoomName] = useState(false);
  // Leaving takes a second tap, so a stray thumb doesn't walk you out.
  const [confirmLeave, setConfirmLeave] = useState(false);
  useEffect(() => {
    if (!confirmLeave) return;
    const timer = window.setTimeout(() => setConfirmLeave(false), 3000);
    return () => window.clearTimeout(timer);
  }, [confirmLeave]);
  const [roomNameDraft, setRoomNameDraft] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [selectedGamesMemberId, setSelectedGamesMemberId] = useState<string | null>(null);

  // BAC decays with the clock, so the view has to re-render without new data.
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setTick(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // A drink logged between ticks would otherwise sit in the future and be
  // skipped by the estimate; the same holds for a phone whose clock lags the
  // server's, which stamps everyone's drinks.
  useEffect(() => setTick(Date.now()), [drinks.length]);
  const now = useMemo(
    () => drinks.reduce((latest, drink) => Math.max(latest, drink.consumedAt), tick),
    [tick, drinks],
  );

  const me = room?.members.find((member) => member.id === memberId) ?? null;
  // Members arrive in join order: the first is the host, who can remove people.
  const isHost = room?.members[0]?.id === memberId;
  // One table lasts a whole trip; counts reset at 6 AM each day.
  const since = nightStart(now);
  const tonightDrinks = useMemo(() => drinks.filter((drink) => drink.consumedAt >= since), [drinks, since]);
  const myOwed = callouts.filter((callout) => callout.targetId === memberId && callout.status === 'pending');

  const myDrinks = useMemo(
    () => drinks.filter((drink) => drink.memberId === memberId),
    [drinks, memberId],
  );

  const selectedMember = room?.members.find((member) => member.id === selectedMemberId) ?? null;
  const selectedMemberDrinks = useMemo(
    () => drinks.filter((drink) => drink.memberId === selectedMemberId),
    [drinks, selectedMemberId],
  );

  const selectedGamesMember =
    room?.members.find((member) => member.id === selectedGamesMemberId) ?? null;
  const selectedGamesMemberMatches = useMemo(() => {
    if (!selectedGamesMemberId) return [];
    return matches.filter(
      (match) =>
        match.winnerIds.includes(selectedGamesMemberId) ||
        match.loserIds.includes(selectedGamesMemberId),
    );
  }, [matches, selectedGamesMemberId]);

  async function share() {
    const url = `${location.origin}/r/${roomCode}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'one4one', text: `Join my table on one4one: ${roomCode}`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // The user dismissed the share sheet, or the clipboard is unavailable.
    }
  }

  // A watch token, never the room code — see shared/src/types.ts on WatchState
  // for why that split exists. Only shown once the first snapshot has the
  // token in it, so there's never a moment where tapping this does nothing.
  async function shareWatchLink() {
    if (!room) return;
    const url = `${location.origin}/watch/${room.watchToken}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'one4one', text: 'Watch live — no need to join', url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopiedWatch(true);
      window.setTimeout(() => setCopiedWatch(false), 2000);
    } catch {
      // The user dismissed the share sheet, or the clipboard is unavailable.
    }
  }

  if (fatalError) {
    return (
      <div className="app">
        <div className="lost">
          <p className="lost-title">{fatalError}</p>
          <p className="dim">
            {fatalError.startsWith('You were removed')
              ? 'Whoever started the table took you off it. Ask them if that was a mistake.'
              : 'Check the code with whoever started the table, or start a new one.'}
          </p>
          <button className="btn btn-brass btn-full" onClick={onLeave}>
            Back to the start
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="app app-tabs">
      <header className="topbar topbar-tabs">
        <button className="table-chip" onClick={share} aria-label={`Share table ${roomCode}`}>
          <span className="dim">Table</span> <span className="code">{roomCode}</span>
          <span className="table-chip-action">{copied ? 'Link copied' : 'Share'}</span>
        </button>
        <span className={`status status-${status}`} role="status">
          <span className="status-dot" aria-hidden="true" />
          {STATUS_LABEL[status]}
        </span>
      </header>

      {/* Once the table is closed the recap is the main thing left to do, so it leads every tab. */}
      {room && closed && (
        <div className="closed-banner">
          <div>
            <span className="closed-tag">Closed</span>
            <p className="small dim">
              {room.name ? `${room.name} is` : 'This table is'} wrapped up. Drinks and games are frozen
              {tab === 'more' ? '; reopen below to log more.' : '. Reopen it under More.'}
            </p>
          </div>
          <button className="btn btn-brass closed-banner-btn" onClick={() => setShowRecap(true)}>
            See the Recap
          </button>
        </div>
      )}

      {room && tab === 'more' && (
        <div className="table-bar">
          {editingRoomName ? (
            <form
              className="table-name-form"
              onSubmit={(event) => {
                event.preventDefault();
                renameRoom(roomNameDraft);
                setEditingRoomName(false);
              }}
            >
              <input
                value={roomNameDraft}
                onChange={(event) => setRoomNameDraft(event.target.value)}
                placeholder="Jake's birthday"
                maxLength={40}
                autoFocus
                aria-label="Table name"
              />
              <button type="submit" className="btn">
                Save
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => setEditingRoomName(false)}>
                Cancel
              </button>
            </form>
          ) : (
            <button
              className="table-name-btn"
              onClick={() => {
                setRoomNameDraft(room.name ?? '');
                setEditingRoomName(true);
              }}
            >
              {room.name ?? <span className="dim">Name this table</span>}
              {closed && <span className="closed-tag" style={{ marginLeft: '0.5rem' }}>Closed</span>}
            </button>
          )}
          <div className="more-list">
            <button className="btn more-row" onClick={() => setShowProfile(true)}>
              <span>Your details</span>
              <span className="dim small">Name, weight, what the table sees</span>
            </button>
            <button className="btn more-row" onClick={share}>
              <span>{copied ? 'Link copied' : 'Invite people'}</span>
              <span className="dim small">Share the table link</span>
            </button>
            <button className="btn more-row" onClick={shareWatchLink}>
              <span>{copiedWatch ? 'Spectator link copied' : 'Spectator link'}</span>
              <span className="dim small">Lets someone watch without joining</span>
            </button>
            <button className="btn more-row" onClick={() => setShowRecap(true)}>
              <span>Recap</span>
              <span className="dim small">{closed ? 'How the whole thing went' : 'The night so far'}</span>
            </button>
            <button
              className="btn more-row"
              onClick={() => {
                if (closed) {
                  reopenRoom();
                } else {
                  closeRoom();
                  setShowRecap(true);
                }
              }}
            >
              <span>{closed ? 'Reopen table' : 'Close table'}</span>
              <span className="dim small">
                {closed ? 'Lets everyone log again' : 'Freezes drinks and games for everyone'}
              </span>
            </button>
            <button
              className={`btn more-row${confirmLeave ? ' more-row-confirm' : ''}`}
              onClick={() => (confirmLeave ? onLeave() : setConfirmLeave(true))}
              aria-live="polite"
            >
              <span>{confirmLeave ? 'Tap again to leave' : 'Leave table'}</span>
              <span className="dim small">Back to the start. Your drinks stay here.</span>
            </button>
          </div>
          {closed && <p className="small dim">Closed at {formatClock(room.closedAt!)}.</p>}
        </div>
      )}

      {!room ? (
        <p className="joining">Pulling up a chair…</p>
      ) : (
        <>
          {/* Owing a shot is urgent wherever you are, so it shows on every tab. */}
          {myOwed.length > 0 && !closed && (
            <CalloutPrompt
              owed={myOwed}
              members={room.members}
              meId={memberId}
              onAnswer={resolveCallout}
            />
          )}
          {tab === 'me' && (
            <>
          <Coaster
            roomCode={roomCode}
            me={me}
            myDrinks={myDrinks}
            since={since}
            now={now}
            onOpenProfile={() => setShowProfile(true)}
            onUndo={() => {
              const last = [...myDrinks].sort((a, b) => b.consumedAt - a.consumedAt)[0];
              if (last) undoDrink(last.id);
            }}
            closed={closed}
          />
          {!closed && (
            <button className="btn btn-brass btn-full btn-big" onClick={() => setTab('log')}>
              Log a drink
            </button>
          )}
            </>
          )}
          {tab === 'log' && (
            <>
          {closed ? (
            <p className="joining">The table is closed. Reopen it under More to log drinks.</p>
          ) : (
            <AddDrink
              onAdd={addDrink}
              onUndo={(clientId) => {
                // Still in flight it goes by its client id; once confirmed, by the server's.
                const drink = drinks.find((d) => d.clientId === clientId);
                if (drink) undoDrink(drink.id);
              }}
            />
          )}
            </>
          )}
          {tab === 'table' && (
            <>
          <Leaderboard
            members={room.members}
            drinks={drinks}
            meId={memberId}
            now={now}
            since={since}
            onSelectMember={setSelectedMemberId}
          />
          <Timeline members={room.members} drinks={drinks} meId={memberId} now={now} since={since} />
          <DrinkLog
            drinks={tonightDrinks}
            members={room.members}
            meId={memberId}
            onUndo={undoDrink}
            closed={closed}
          />
            </>
          )}
          {tab === 'games' && (
            <>
          <GamesScoreboard
            members={room.members}
            matches={matches}
            meId={memberId}
            onSelectMember={setSelectedGamesMemberId}
            onReportGame={() => setShowReportMatch(true)}
            readOnly={closed}
          />
          <BannedWord
            members={room.members}
            callouts={callouts}
            meId={memberId}
            onCallOut={callOut}
            onCancel={cancelCallout}
            readOnly={closed}
          />
          <PukeCounter
            members={room.members}
            pukes={pukes}
            meId={memberId}
            since={since}
            onAdd={addPuke}
            onRemove={removePuke}
            readOnly={closed}
          />
            </>
          )}
        </>
      )}

      {tab === 'more' && (
        <p className="fine footer-note">
          one4one is a counter, not a breathalyser or a medical device. If someone is in trouble,
          confused, vomiting or hard to wake, call emergency services.
        </p>
      )}

      <nav className="tabbar" aria-label="Sections">
        {TABS.map((item) => (
          <button
            key={item.key}
            className={`tabbar-item${item.key === 'log' ? ' tabbar-main' : ''}`}
            aria-current={tab === item.key ? 'page' : undefined}
            onClick={() => setTab(item.key)}
          >
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
              {item.icon}
            </svg>
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      {showProfile && me && (
        <ProfileSheet
          me={me}
          members={room?.members ?? []}
          onSave={(patch) => {
            // Remember the new name on this device, so the next table you start
            // or join starts with it too.
            if (patch.name && patch.name !== 'Someone') storeName(patch.name);
            updateProfile(patch);
          }}
          onClose={() => setShowProfile(false)}
        />
      )}

      {selectedMember && (
        <MemberDrinksSheet
          member={selectedMember}
          drinks={selectedMemberDrinks}
          meId={memberId}
          onUndo={undoDrink}
          onClose={() => setSelectedMemberId(null)}
          closed={closed}
          onRemove={
            isHost && selectedMember.id !== memberId
              ? () => {
                  removeMember(selectedMember.id);
                  setSelectedMemberId(null);
                }
              : undefined
          }
        />
      )}

      {showReportMatch && room && (
        <ReportMatchSheet
          members={room.members}
          onReport={reportMatch}
          onClose={() => setShowReportMatch(false)}
        />
      )}

      {selectedGamesMember && (
        <MemberGamesSheet
          member={selectedGamesMember}
          matches={selectedGamesMemberMatches}
          members={room?.members ?? []}
          meId={memberId}
          onRetract={retractMatch}
          onClose={() => setSelectedGamesMemberId(null)}
          closed={closed}
        />
      )}

      {showRecap && room && (
        <NightRecap
          members={room.members}
          drinks={drinks}
          matches={matches}
          callouts={callouts}
          pukes={pukes}
          tableName={room.name}
          meId={memberId}
          now={now}
          onClose={() => setShowRecap(false)}
        />
      )}

      {error && <div className="toast">{error}</div>}
    </div>
  );
}
