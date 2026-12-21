import type { IncomingMessage } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { config } from './config.js';
import { isValidId, isValidRoomCode, normaliseRoomCode } from './ids.js';
import {
  RoomError,
  addDrink,
  callOut,
  cancelCallout,
  closeRoom,
  getRoomState,
  getWatchState,
  joinRoom,
  removeDrink,
  removeMember,
  addPuke,
  removePuke,
  renameRoom,
  reopenRoom,
  reportMatch,
  resolveCallout,
  resolveWatchToken,
  retractMatch,
  updateProfile,
} from './rooms.js';
import type { ClientMessage, ServerErrorCode, ServerMessage } from '../../shared/src/types.js';

interface Session {
  socket: WebSocket;
  roomCode: string | null;
  memberId: string | null;
  /** Set once a spectator connects via a watch link. Never set alongside memberId. */
  watchRoomCode: string | null;
  alive: boolean;
  windowStart: number;
  messagesInWindow: number;
}

const sessions = new Map<WebSocket, Session>();

function send(socket: WebSocket, message: ServerMessage): void {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

function sendError(socket: WebSocket, code: ServerErrorCode, message: string): void {
  send(socket, { t: 'error', code, message });
}

/**
 * Push a fresh snapshot to every session in a room — members and spectators
 * alike. Serialisation happens per viewer: members who opted out of BAC
 * sharing have their weight and sex redacted for everyone else, and a
 * spectator gets a WatchState with no room code in it at all, never a
 * RoomState with fields stripped out.
 */
export function broadcastRoom(roomCode: string): void {
  for (const session of sessions.values()) {
    if (session.roomCode === roomCode && session.memberId) {
      try {
        send(session.socket, {
          t: 'state',
          room: getRoomState(roomCode, session.memberId),
          you: session.memberId,
        });
      } catch {
        // Room disappeared underneath us (purged); drop the session's binding.
        session.roomCode = null;
      }
    } else if (session.watchRoomCode === roomCode) {
      try {
        send(session.socket, { t: 'watch_state', state: getWatchState(roomCode) });
      } catch {
        session.watchRoomCode = null;
      }
    }
  }
}

function withinRateLimit(session: Session, now: number): boolean {
  if (now - session.windowStart >= 60_000) {
    session.windowStart = now;
    session.messagesInWindow = 0;
  }
  session.messagesInWindow += 1;
  return session.messagesInWindow <= config.messagesPerMinute;
}

function handleMessage(session: Session, raw: string): void {
  const now = Date.now();
  if (!withinRateLimit(session, now)) {
    sendError(session.socket, 'rate_limited', 'Slow down a moment');
    return;
  }

  let message: ClientMessage;
  try {
    message = JSON.parse(raw) as ClientMessage;
  } catch {
    sendError(session.socket, 'bad_request', 'Malformed message');
    return;
  }

  try {
    switch (message?.t) {
      case 'ping':
        send(session.socket, { t: 'pong' });
        return;

      case 'join': {
        const code = normaliseRoomCode(String(message.roomCode ?? ''));
        if (!isValidRoomCode(code)) {
          sendError(session.socket, 'room_not_found', 'That room code does not look right');
          return;
        }
        if (!isValidId(message.memberId)) {
          sendError(session.socket, 'bad_request', 'Bad member id');
          return;
        }
        joinRoom(code, message.memberId, String(message.name ?? ''), now, message.rejoin === true);
        session.roomCode = code;
        session.memberId = message.memberId;
        broadcastRoom(code);
        return;
      }

      case 'watch': {
        const token = String(message.token ?? '');
        const roomCode = resolveWatchToken(token);
        if (!roomCode) {
          sendError(session.socket, 'invalid_watch_link', "This link doesn't work");
          return;
        }
        let spectators = 0;
        for (const other of sessions.values()) {
          if (other.watchRoomCode === roomCode) spectators += 1;
        }
        if (spectators >= config.maxSpectatorsPerRoom) {
          sendError(session.socket, 'too_many_spectators', 'Too many people are already watching');
          return;
        }
        session.watchRoomCode = roomCode;
        try {
          send(session.socket, { t: 'watch_state', state: getWatchState(roomCode) });
        } catch {
          session.watchRoomCode = null;
          sendError(session.socket, 'invalid_watch_link', "This link doesn't work");
        }
        return;
      }

      case 'add_drink': {
        const { roomCode, memberId } = requireJoined(session);
        addDrink(roomCode, memberId, message.drink ?? { kind: '' }, now);
        broadcastRoom(roomCode);
        return;
      }

      case 'undo_drink': {
        const { roomCode, memberId } = requireJoined(session);
        removeDrink(roomCode, memberId, String(message.drinkId ?? ''), now);
        broadcastRoom(roomCode);
        return;
      }

      case 'report_match': {
        const { roomCode, memberId } = requireJoined(session);
        reportMatch(roomCode, memberId, message.match ?? { gameKey: '', winnerIds: [], loserIds: [] }, now);
        broadcastRoom(roomCode);
        return;
      }

      case 'retract_match': {
        const { roomCode, memberId } = requireJoined(session);
        retractMatch(roomCode, memberId, String(message.matchId ?? ''), now);
        broadcastRoom(roomCode);
        return;
      }

      case 'update_profile': {
        const { roomCode, memberId } = requireJoined(session);
        updateProfile(roomCode, memberId, message.patch ?? {}, now);
        broadcastRoom(roomCode);
        return;
      }

      case 'close_room': {
        const { roomCode, memberId } = requireJoined(session);
        closeRoom(roomCode, memberId, now);
        broadcastRoom(roomCode);
        return;
      }

      case 'reopen_room': {
        const { roomCode, memberId } = requireJoined(session);
        reopenRoom(roomCode, memberId, now);
        broadcastRoom(roomCode);
        return;
      }

      case 'call_out': {
        const { roomCode, memberId } = requireJoined(session);
        callOut(roomCode, memberId, String(message.targetId ?? ''), now);
        broadcastRoom(roomCode);
        return;
      }

      case 'resolve_callout': {
        const { roomCode, memberId } = requireJoined(session);
        resolveCallout(roomCode, memberId, String(message.calloutId ?? ''), message.took === true, now);
        broadcastRoom(roomCode);
        return;
      }

      case 'cancel_callout': {
        const { roomCode, memberId } = requireJoined(session);
        cancelCallout(roomCode, memberId, String(message.calloutId ?? ''), now);
        broadcastRoom(roomCode);
        return;
      }

      case 'add_puke': {
        const { roomCode, memberId } = requireJoined(session);
        addPuke(roomCode, memberId, String(message.memberId ?? ''), now, message.at);
        broadcastRoom(roomCode);
        return;
      }

      case 'remove_puke': {
        const { roomCode, memberId } = requireJoined(session);
        removePuke(roomCode, memberId, String(message.pukeId ?? ''), now);
        broadcastRoom(roomCode);
        return;
      }

      case 'remove_member': {
        const { roomCode, memberId } = requireJoined(session);
        const targetId = String(message.memberId ?? '');
        removeMember(roomCode, memberId, targetId, now);
        // Tell the removed person's open phones, and stop them acting here.
        for (const other of sessions.values()) {
          if (other.roomCode === roomCode && other.memberId === targetId) {
            sendError(other.socket, 'removed', 'You were removed from this table.');
            other.roomCode = null;
            other.memberId = null;
          }
        }
        broadcastRoom(roomCode);
        return;
      }

      case 'rename_room': {
        const { roomCode, memberId } = requireJoined(session);
        renameRoom(roomCode, memberId, String(message.name ?? ''), now);
        broadcastRoom(roomCode);
        return;
      }

      default:
        sendError(session.socket, 'bad_request', 'Unknown message');
    }
  } catch (error) {
    if (error instanceof RoomError) {
      sendError(session.socket, error.code, error.message);
      return;
    }
    console.error('ws handler failed', error);
    sendError(session.socket, 'bad_request', 'Something went wrong');
  }
}

function requireJoined(session: Session): { roomCode: string; memberId: string } {
  if (!session.roomCode || !session.memberId) {
    throw new RoomError('not_joined', 'Join a room first');
  }
  return { roomCode: session.roomCode, memberId: session.memberId };
}

export function attachHub(wss: WebSocketServer): () => void {
  wss.on('connection', (socket: WebSocket, _request: IncomingMessage) => {
    const session: Session = {
      socket,
      roomCode: null,
      memberId: null,
      watchRoomCode: null,
      alive: true,
      windowStart: Date.now(),
      messagesInWindow: 0,
    };
    sessions.set(socket, session);

    socket.on('message', (data, isBinary) => {
      if (isBinary) return;
      const raw = data.toString();
      if (raw.length > config.maxMessageBytes) {
        sendError(socket, 'bad_request', 'Message too large');
        return;
      }
      handleMessage(session, raw);
    });

    socket.on('pong', () => {
      session.alive = true;
    });

    socket.on('close', () => {
      sessions.delete(socket);
    });

    socket.on('error', () => {
      sessions.delete(socket);
    });
  });

  // Drop connections that stopped answering, so phones that went into a tunnel
  // do not accumulate as ghost sessions.
  const heartbeat = setInterval(() => {
    for (const session of sessions.values()) {
      if (!session.alive) {
        session.socket.terminate();
        continue;
      }
      session.alive = false;
      session.socket.ping();
    }
  }, 30_000);

  return () => clearInterval(heartbeat);
}
