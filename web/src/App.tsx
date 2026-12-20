import { useCallback, useEffect, useState } from 'react';
import { Home } from './screens/Home.js';
import { Room } from './screens/Room.js';
import { JoinGate } from './screens/JoinGate.js';
import { WatchRoom } from './screens/WatchRoom.js';
import { getMemberIdFor, getStoredName, storeName } from './lib/identity.js';

/** Room codes live at /r/CODE so a room is a shareable link. */
function readRoomCode(): string | null {
  const match = /^\/r\/([0-9a-zA-Z]{6})$/.exec(location.pathname);
  return match ? match[1]!.toUpperCase() : null;
}

/**
 * Watch links live at /watch/TOKEN — a separate path from /r/:code on
 * purpose, so a spectator's URL never contains anything that resolves to the
 * room code on the client. Tokens are the 32-hex ids generateId() produces.
 */
function readWatchToken(): string | null {
  const match = /^\/watch\/([0-9a-f]{32})$/.exec(location.pathname);
  return match ? match[1]! : null;
}

export function App() {
  const [roomCode, setRoomCode] = useState<string | null>(readRoomCode);
  const [watchToken, setWatchToken] = useState<string | null>(readWatchToken);
  const [name, setName] = useState<string>(getStoredName);
  /** The table this device has settled who it is at; every other one goes through JoinGate. */
  const [admitted, setAdmitted] = useState<string | null>(null);

  useEffect(() => {
    const onPop = () => {
      setRoomCode(readRoomCode());
      setAdmitted(null);
      setWatchToken(readWatchToken());
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  /** `fresh` is a table this device just started, so there is nobody to be yet. */
  const enterRoom = useCallback((code: string, displayName: string, fresh = false) => {
    if (displayName) {
      storeName(displayName);
      setName(displayName);
    }
    setAdmitted(fresh ? code : null);
    setRoomCode(code);
    history.pushState({}, '', `/r/${code}`);
  }, []);

  const leaveRoom = useCallback(() => {
    // "Your details" may have changed the stored name while in the room.
    setName(getStoredName());
    setRoomCode(null);
    setAdmitted(null);
    setWatchToken(null);
    history.pushState({}, '', '/');
  }, []);

  if (watchToken) return <WatchRoom key={watchToken} token={watchToken} onLeave={leaveRoom} />;

  if (!roomCode) return <Home onEnter={enterRoom} initialName={name} />;

  if (admitted !== roomCode) {
    return (
      <JoinGate
        key={roomCode}
        roomCode={roomCode}
        initialName={name}
        onReady={(joinName) => {
          if (joinName) {
            storeName(joinName);
            setName(joinName);
          }
          setAdmitted(roomCode);
        }}
        onLeave={leaveRoom}
      />
    );
  }

  return (
    <Room
      key={roomCode}
      roomCode={roomCode}
      memberId={getMemberIdFor(roomCode)}
      name={name || 'Someone'}
      onLeave={leaveRoom}
    />
  );
}
