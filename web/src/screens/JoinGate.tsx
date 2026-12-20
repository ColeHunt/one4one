import { useEffect, useState, type FormEvent } from 'react';
import { getMemberIdFor, setMemberIdFor } from '../lib/identity.js';

interface KnownMember {
  id: string;
  name: string;
  color: string;
}

interface JoinGateProps {
  roomCode: string;
  initialName: string;
  /** Called with the name to join under; the member id is already settled in storage. */
  onReady: (name: string) => void;
  onLeave: () => void;
}

/**
 * Stands between a table link and the table for anyone this device isn't yet
 * at that table as. Without it, a link opened on a new phone, or in a chat
 * app's own browser, joined straight away as a fresh "Someone".
 */
export function JoinGate({ roomCode, initialName, onReady, onLeave }: JoinGateProps) {
  const [members, setMembers] = useState<KnownMember[] | null>(null);
  const [tableName, setTableName] = useState<string | null>(null);
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(`/api/rooms/${roomCode}`);
        if (cancelled) return;
        if (!response.ok) {
          setError('No table with that code. Check it with whoever started the table.');
          return;
        }
        const body = (await response.json()) as { name?: string | null; members?: KnownMember[] };
        if (cancelled) return;
        const known = body.members ?? [];
        const me = known.find((member) => member.id === getMemberIdFor(roomCode));
        // Already at this table on this device: straight in, no questions.
        if (me) {
          onReady(me.name);
          return;
        }
        setTableName(body.name ?? null);
        setMembers(known);
      } catch {
        // The table itself reports a lost connection better than this screen can.
        if (!cancelled) onReady(initialName);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Settled once per table; the name the user is typing must not refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomCode]);

  function joinAsNew(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Add a name so the table knows who you are.');
      return;
    }
    onReady(trimmed);
  }

  function joinAs(member: KnownMember) {
    setMemberIdFor(roomCode, member.id);
    onReady(member.name);
  }

  if (error && !members) {
    return (
      <div className="app">
        <div className="lost">
          <p className="lost-title">{error}</p>
          <button className="btn btn-brass btn-full" onClick={onLeave}>
            Back to the start
          </button>
        </div>
      </div>
    );
  }

  if (!members) return <p className="joining">Pulling up a chair…</p>;

  return (
    <div className="app gate">
      <header className="gate-head">
        <p className="dim small">
          Table <span className="code">{roomCode}</span>
        </p>
        <h1>{tableName ?? 'Pull up a chair'}</h1>
      </header>

      {members.length > 0 && (
        <section className="gate-known">
          <h2>Already at this table? Tap your name</h2>
          <p className="dim small">Your drinks and details carry on from where you left them.</p>
          <div className="gate-list">
            {members.map((member) => (
              <button key={member.id} className="btn gate-member" onClick={() => joinAs(member)}>
                <span className="swatch" style={{ background: member.color }} aria-hidden="true" />
                {member.name}
              </button>
            ))}
          </div>
        </section>
      )}

      <form className="gate-new" onSubmit={joinAsNew}>
        <h2>{members.length > 0 ? 'New here?' : 'What should the table call you?'}</h2>
        <label className="field">
          <span>Your name</span>
          <input
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setError(null);
            }}
            placeholder="What should the table call you?"
            maxLength={24}
            autoComplete="nickname"
          />
        </label>
        <button className="btn btn-brass btn-full" type="submit">
          Join the table
        </button>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>

      <button className="btn btn-quiet gate-back" onClick={onLeave}>
        Back to the start
      </button>
    </div>
  );
}
