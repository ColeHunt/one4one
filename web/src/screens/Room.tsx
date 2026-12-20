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
  const [editingRoomName, setEditingRoomName] = useState(false);
  // Leave sits where a thumb lands for "back", so it takes a second tap.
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
    <div className="app">
      <header className="topbar">
        <button
          className={`btn btn-quiet btn-small${confirmLeave ? ' btn-leave-confirm' : ''}`}
          onClick={() => (confirmLeave ? onLeave() : setConfirmLeave(true))}
          aria-live="polite"
        >
          {confirmLeave ? 'Tap to leave' : 'Leave'}
        </button>
        <button className="table-chip" onClick={share} aria-label={`Share table ${roomCode}`}>
          <span className="dim">Table</span> <span className="code">{roomCode}</span>
          <span className="table-chip-action">{copied ? 'Link copied' : 'Share'}</span>
        </button>
        <span className={`status status-${status}`} role="status">
          <span className="status-dot" aria-hidden="true" />
          {STATUS_LABEL[status]}
        </span>
      </header>

      {room && (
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
          <div className="table-actions">
            <button className="btn btn-quiet btn-small" onClick={shareWatchLink}>
              {copiedWatch ? 'Spectator link copied' : 'Spectator link'}
            </button>
            <button className="btn btn-quiet btn-small" onClick={() => setShowRecap(true)}>
              Recap
            </button>
            <button
              className="btn btn-quiet btn-small"
              onClick={() => {
                if (closed) {
                  reopenRoom();
                } else {
                  closeRoom();
                  setShowRecap(true);
                }
              }}
            >
              {closed ? 'Reopen table' : 'Close table'}
            </button>
          </div>
          {closed && (
            <p className="small dim">
              Closed at {formatClock(room.closedAt!)}. Drinks and games are frozen; reopen to log more.
            </p>
          )}
        </div>
      )}

      {!room ? (
        <p className="joining">Pulling up a chair…</p>
      ) : (
        <>
          {myOwed.length > 0 && !closed && (
            <CalloutPrompt
              owed={myOwed}
              members={room.members}
              meId={memberId}
              onAnswer={resolveCallout}
            />
          )}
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
            <AddDrink
              onAdd={addDrink}
              onUndo={(clientId) => {
                // Still in flight it goes by its client id; once confirmed, by the server's.
                const drink = drinks.find((d) => d.clientId === clientId);
                if (drink) undoDrink(drink.id);
              }}
            />
          )}
          <Leaderboard
            members={room.members}
            drinks={drinks}
            meId={memberId}
            now={now}
            since={since}
            onSelectMember={setSelectedMemberId}
          />
          <BannedWord
            members={room.members}
            callouts={callouts}
            meId={memberId}
            onCallOut={callOut}
            onCancel={cancelCallout}
            readOnly={closed}
          />
          <GamesScoreboard
            members={room.members}
            matches={matches}
            meId={memberId}
            onSelectMember={setSelectedGamesMemberId}
            onReportGame={() => setShowReportMatch(true)}
            readOnly={closed}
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

      <p className="fine footer-note">
        one4one is a counter, not a breathalyser or a medical device. If someone is in trouble,
        confused, vomiting or hard to wake, call emergency services.
      </p>

      {showProfile && me && (
        <ProfileSheet
          me={me}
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
          meId={memberId}
          now={now}
          onClose={() => setShowRecap(false)}
        />
      )}

      {error && <div className="toast">{error}</div>}
    </div>
  );
}
