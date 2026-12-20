const MEMBER_ID_KEY = 'one4one.memberId';
const NAME_KEY = 'one4one.name';
const RECENT_KEY = 'one4one.recentRooms';

function randomId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/*
 * Who you are has to survive a refresh, and some phone browsers won't keep
 * localStorage: private modes, and the in-app browsers chat apps open links
 * in (Android's WebView ships with it switched off). Without it every refresh
 * was a stranger at the table. So each value is kept three ways: in memory
 * for this page, in localStorage, and in a first-party cookie, which those
 * browsers nearly always still allow. Reads take the first that answers.
 */
const memory = new Map<string, string>();
const COOKIE_MAX_AGE = 60 * 60 * 24 * 400; // the most browsers honour

function cookieName(key: string): string {
  return key.replace(/[^a-zA-Z0-9]/g, '_');
}

function readCookie(key: string): string | null {
  try {
    const prefix = `${cookieName(key)}=`;
    const found = document.cookie.split('; ').find((part) => part.startsWith(prefix));
    return found ? decodeURIComponent(found.slice(prefix.length)) : null;
  } catch {
    return null;
  }
}

function writeCookie(key: string, value: string): void {
  try {
    const secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${cookieName(key)}=${encodeURIComponent(value)}; Max-Age=${COOKIE_MAX_AGE}; Path=/; SameSite=Lax${secure}`;
  } catch {
    // Cookies blocked too: memory alone keeps this page going.
  }
}

function read(key: string): string | null {
  const held = memory.get(key);
  if (held != null) return held;
  let value: string | null = null;
  try {
    value = localStorage.getItem(key);
  } catch {
    // Blocked storage: fall through to the cookie.
  }
  const cookie = readCookie(key);
  // Saved before the cookie existed: copy it across now, so losing
  // localStorage later doesn't lose it.
  if (value != null && cookie !== value) writeCookie(key, value);
  value ??= cookie;
  if (value != null) memory.set(key, value);
  return value;
}

function write(key: string, value: string): void {
  memory.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // Blocked storage: the cookie below still holds it.
  }
  writeCookie(key, value);
}

/**
 * The device's member id doubles as its bearer token: whoever holds it is that
 * member. It is generated once and reused so a refresh keeps your drinks.
 */
export function getMemberId(): string {
  const existing = read(MEMBER_ID_KEY);
  if (existing && /^[0-9a-f]{32}$/.test(existing)) return existing;
  const fresh = randomId();
  write(MEMBER_ID_KEY, fresh);
  return fresh;
}

const ROOM_MEMBER_KEY = 'one4one.roomMembers';

function readRoomMembers(): Record<string, string> {
  try {
    const parsed = JSON.parse(read(ROOM_MEMBER_KEY) ?? '{}') as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/**
 * Who this device is at one table. Normally the device's own id, but someone
 * who picked their existing name on a new phone (or a different browser)
 * becomes that member at that table only, leaving their other tables alone.
 */
export function getMemberIdFor(roomCode: string): string {
  const chosen = readRoomMembers()[roomCode];
  return chosen && /^[0-9a-f]{32}$/.test(chosen) ? chosen : getMemberId();
}

export function setMemberIdFor(roomCode: string, memberId: string): void {
  write(ROOM_MEMBER_KEY, JSON.stringify({ ...readRoomMembers(), [roomCode]: memberId }));
}

export function getStoredName(): string {
  return read(NAME_KEY) ?? '';
}

export function storeName(name: string): void {
  write(NAME_KEY, name);
}

export interface RecentRoom {
  code: string;
  lastSeen: number;
  /** The room's name as of the last time this device saw it — may be stale. */
  name?: string | null;
}

export function getRecentRooms(): RecentRoom[] {
  try {
    const parsed = JSON.parse(read(RECENT_KEY) ?? '[]') as RecentRoom[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry) => typeof entry?.code === 'string')
      .sort((a, b) => b.lastSeen - a.lastSeen)
      .slice(0, 5);
  } catch {
    return [];
  }
}

/** `name` is optional so callers that never see a room's name (none currently) can skip it. */
export function rememberRoom(code: string, name?: string | null): void {
  const others = getRecentRooms().filter((entry) => entry.code !== code);
  write(RECENT_KEY, JSON.stringify([{ code, lastSeen: Date.now(), name }, ...others].slice(0, 5)));
}
