import { useState, type FormEvent } from 'react';
import { CoasterStain } from '../components/CoasterStain.js';
import { Tally } from '../components/Tally.js';
import { getRecentRooms } from '../lib/identity.js';

interface HomeProps {
  initialName: string;
  onEnter: (roomCode: string, name: string) => void;
}

export function Home({ initialName, onEnter }: HomeProps) {
  const [name, setName] = useState(initialName);
  const [roomName, setRoomName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recent = getRecentRooms();

  const displayName = name.trim() || 'Someone';

  async function startRoom() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: roomName.trim() || undefined }),
      });
      if (!response.ok) throw new Error('Could not start a room');
      const { code: newCode } = (await response.json()) as { code: string };
      onEnter(newCode, displayName);
    } catch {
      setError("Couldn't start a table. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function joinRoom(event: FormEvent) {
    event.preventDefault();
    const cleaned = code.trim().toUpperCase();
    if (cleaned.length !== 6) {
      setError('Table codes are six characters.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/rooms/${cleaned}`);
      if (!response.ok) {
        setError('No table with that code. Check it and try again.');
        return;
      }
      onEnter(cleaned, displayName);
    } catch {
      setError('Could not reach the server. Check your connection.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app home">
      <header className="home-hero">
        <div className="coaster coaster-home" aria-hidden="true">
          <CoasterStain id="home-coaster" />
          <svg className="coaster-print" viewBox="0 0 200 200">
            <circle cx="100" cy="100" r="91" fill="none" stroke="#2a44a0" strokeWidth="1.4" opacity="0.55" />
            <circle cx="100" cy="100" r="87.5" fill="none" stroke="#2a44a0" strokeWidth="0.6" opacity="0.4" />
          </svg>
          <div className="coaster-body">
            <Tally count={4} color="#2a44a0" />
          </div>
        </div>
        <h1 className="wordmark">one4one</h1>
        <p className="lede">
          Keep a tab with your friends. Everyone logs from their own phone, and the whole table
          sees the count.
        </p>
      </header>

      <label className="field">
        <span>Your name</span>
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="What should the table call you?"
          maxLength={24}
          autoComplete="nickname"
        />
      </label>

      <div className="start">
        <label className="field">
          <span>Table name (optional)</span>
          <input
            value={roomName}
            onChange={(event) => setRoomName(event.target.value)}
            placeholder="Jake's birthday"
            maxLength={40}
          />
        </label>
        <button className="btn btn-brass btn-full btn-big" onClick={startRoom} disabled={busy}>
          Start a table
        </button>
        <p className="dim small">You'll get a six-character code to share with everyone else.</p>
      </div>

      <form className="join" onSubmit={joinRoom}>
        <h2>Join a table</h2>
        <div className="join-row">
          <input
            className="code-input"
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase().slice(0, 6))}
            placeholder="ABC123"
            inputMode="text"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Table code"
          />
          <button className="btn" type="submit" disabled={busy}>
            Join
          </button>
        </div>
      </form>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {recent.length > 0 && (
        <section className="recent">
          <h2>Back to a recent table</h2>
          <div className="recent-list">
            {recent.map((room) => (
              <button
                key={room.code}
                className="btn btn-quiet recent-btn"
                onClick={() => onEnter(room.code, displayName)}
              >
                {room.name ? (
                  <>
                    <span>{room.name}</span>
                    <span className="small dim code">{room.code}</span>
                  </>
                ) : (
                  <span className="code">{room.code}</span>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      <p className="fine footer-note">
        Anyone with the code can see the table. Tables are deleted automatically after a week
        without activity, so one table can last a whole trip.
      </p>
    </div>
  );
}
