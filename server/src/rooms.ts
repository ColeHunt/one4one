import { config } from './config.js';
import { getDb } from './db.js';
import { generateId, generateRoomCode } from './ids.js';
import { resolveStandardDrinks } from '../../shared/src/drinks.js';
import { getGameType } from '../../shared/src/games.js';
import type {
  Callout,
  Puke,
  Drink,
  Match,
  Member,
  NewDrink,
  NewMatch,
  ProfilePatch,
  RoomState,
  Sex,
  WatchState,
} from '../../shared/src/types.js';
import { firstFreeColor, isMemberColor } from '../../shared/src/colors.js';

const PLACEHOLDER_NAME = 'Someone';

export class RoomError extends Error {
  constructor(
    readonly code:
      | 'room_not_found'
      | 'room_full'
      | 'not_joined'
      | 'bad_request'
      | 'too_many_drinks'
      | 'too_many_matches'
      | 'room_closed'
      | 'removed',
    message: string,
  ) {
    super(message);
  }
}

const MAX_NAME_LENGTH = 24;

export function sanitiseName(input: unknown): string {
  const name = typeof input === 'string' ? input.replace(/\s+/g, ' ').trim() : '';
  return name.slice(0, MAX_NAME_LENGTH) || PLACEHOLDER_NAME;
}

const MAX_ROOM_NAME_LENGTH = 40;

/** Unlike a member's name, a room name is optional — null clears it back to just the code. */
export function sanitiseRoomName(input: unknown): string | null {
  const name = typeof input === 'string' ? input.replace(/\s+/g, ' ').trim() : '';
  return name ? name.slice(0, MAX_ROOM_NAME_LENGTH) : null;
}

function touch(code: string, now: number): number {
  const db = getDb();
  db.prepare('UPDATE rooms SET rev = rev + 1, last_active_at = ? WHERE code = ?').run(now, code);
  const row = db.prepare('SELECT rev FROM rooms WHERE code = ?').get(code) as
    | { rev: number }
    | undefined;
  return row?.rev ?? 0;
}

function closedAtFor(code: string): number | null {
  const row = getDb().prepare('SELECT closed_at FROM room_closures WHERE room_code = ?').get(code) as
    | { closed_at: number }
    | undefined;
  return row?.closed_at ?? null;
}

/** Rejects a mutation once the room has been closed — reopen it first. */
function requireOpen(code: string): void {
  if (closedAtFor(code) != null) {
    throw new RoomError('room_closed', 'This room is closed. Reopen it to keep logging.');
  }
}

/**
 * Closes a room, freezing new drinks and game reports. Anyone in the room can
 * close it — there is no "host" concept in this app, the same honor-system
 * trust reportMatch/removeDrink already run on. Idempotent: closing an
 * already-closed room is a no-op rather than an error.
 */
export function closeRoom(code: string, memberId: string, now = Date.now()): void {
  if (!isMember(code, memberId)) throw new RoomError('not_joined', 'Join the room first');
  getDb()
    .prepare(
      `INSERT INTO room_closures (room_code, closed_at, closed_by) VALUES (?, ?, ?)
       ON CONFLICT(room_code) DO NOTHING`,
    )
    .run(code, now, memberId);
  touch(code, now);
}

/** Reopens a closed room. Anyone in the room can — a mis-tap isn't a dead end. */
export function reopenRoom(code: string, memberId: string, now = Date.now()): void {
  if (!isMember(code, memberId)) throw new RoomError('not_joined', 'Join the room first');
  getDb().prepare('DELETE FROM room_closures WHERE room_code = ?').run(code);
  touch(code, now);
}

function roomNameFor(code: string): string | null {
  const row = getDb().prepare('SELECT name FROM room_names WHERE room_code = ?').get(code) as
    | { name: string }
    | undefined;
  return row?.name ?? null;
}

function setRoomName(code: string, name: string | null): void {
  const db = getDb();
  if (name == null) {
    db.prepare('DELETE FROM room_names WHERE room_code = ?').run(code);
    return;
  }
  db.prepare(
    `INSERT INTO room_names (room_code, name, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(room_code) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at`,
  ).run(code, name, Date.now());
}

/**
 * Renames a room, or clears its name back to just the code with a blank
 * input. Anyone in the room can — a label like this is cosmetic, not part of
 * the frozen log, so it works even while the room is closed.
 */
export function renameRoom(code: string, memberId: string, name: string, now = Date.now()): void {
  if (!isMember(code, memberId)) throw new RoomError('not_joined', 'Join the room first');
  setRoomName(code, sanitiseRoomName(name));
  touch(code, now);
}

export function createRoom(now = Date.now(), name?: string): string {
  const db = getDb();
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = generateRoomCode();
    const existing = db.prepare('SELECT code FROM rooms WHERE code = ?').get(code);
    if (existing) continue;
    db.prepare(
      'INSERT INTO rooms (code, rev, created_at, last_active_at) VALUES (?, 0, ?, ?)',
    ).run(code, now, now);
    // One watch token per room, for the lifetime of the room — a spectator link
    // that never resolves to the room code on the client, only on the server.
    db.prepare('INSERT INTO room_watch_tokens (token, room_code, created_at) VALUES (?, ?, ?)').run(
      generateId(),
      code,
      now,
    );
    const cleanName = sanitiseRoomName(name);
    if (cleanName) setRoomName(code, cleanName);
    return code;
  }
  throw new RoomError('bad_request', 'Could not allocate a room code');
}

export function roomExists(code: string): boolean {
  return Boolean(getDb().prepare('SELECT code FROM rooms WHERE code = ?').get(code));
}

/** Looks up the room a watch token belongs to. Null for an unknown or expired token. */
export function resolveWatchToken(token: string): string | null {
  const row = getDb()
    .prepare('SELECT room_code FROM room_watch_tokens WHERE token = ?')
    .get(token) as { room_code: string } | undefined;
  return row?.room_code ?? null;
}

function watchTokenFor(code: string): string {
  const row = getDb()
    .prepare('SELECT token FROM room_watch_tokens WHERE room_code = ?')
    .get(code) as { token: string } | undefined;
  // Every room gets a token at creation, so this should always be found; the
  // fallback only matters for a room created before this feature existed.
  if (row) return row.token;
  const token = generateId();
  getDb()
    .prepare('INSERT INTO room_watch_tokens (token, room_code, created_at) VALUES (?, ?, ?)')
    .run(token, code, Date.now());
  return token;
}

/**
 * Join `code` as `memberId`, creating the member if this device has not been
 * seen before. Returns the member. Re-joining is idempotent and keeps the
 * member's existing profile.
 */
export function joinRoom(
  code: string,
  memberId: string,
  name: string,
  now = Date.now(),
  rejoin = false,
): Member {
  const db = getDb();
  if (!roomExists(code)) throw new RoomError('room_not_found', 'That room code does not exist');

  const existing = db
    .prepare('SELECT m.*, b.height_cm, b.age_years FROM members m LEFT JOIN member_body b ON b.member_id = m.id AND b.room_code = m.room_code WHERE m.id = ? AND m.room_code = ?')
    .get(memberId, code) as MemberRow | undefined;

  if (existing) {
    // A rejoin keeps the name the table already knows. Every reconnect (a
    // phone waking, a network blip) and every trip back in from the start
    // screen re-sends a join with whatever name this device has stored, which
    // may be stale or blank, so letting it win would undo a rename made in
    // "Your details". The one exception is a member still called the
    // placeholder: a real name replaces it.
    const cleanName = sanitiseName(name);
    if (existing.name === PLACEHOLDER_NAME && cleanName !== PLACEHOLDER_NAME) {
      // Scoped to this room too — id alone is a device's bearer token, not a
      // unique row, so without room_code this would also rename that device
      // in every other room it has joined.
      db.prepare('UPDATE members SET name = ? WHERE id = ? AND room_code = ?').run(
        cleanName,
        memberId,
        code,
      );
      existing.name = cleanName;
    }
    touch(code, now);
    return toMember(existing);
  }

  if (rejoin) {
    throw new RoomError('removed', 'You were removed from this table.');
  }

  const count = (
    db.prepare('SELECT COUNT(*) AS n FROM members WHERE room_code = ?').get(code) as { n: number }
  ).n;
  if (count >= config.maxMembersPerRoom) {
    throw new RoomError('room_full', 'This room is full');
  }

  // The first colour nobody here has: counting by join order would hand out a
  // colour someone already holds once anyone has been removed or recoloured.
  const takenColors = (
    db.prepare('SELECT color FROM members WHERE room_code = ?').all(code) as { color: string }[]
  ).map((row) => row.color);
  const color = firstFreeColor(takenColors);
  db.prepare(
    `INSERT INTO members (id, room_code, name, color, weight_kg, sex, share_bac, joined_at)
     VALUES (?, ?, ?, ?, NULL, 'unspecified', 1, ?)`,
  ).run(memberId, code, sanitiseName(name), color, now);
  touch(code, now);

  return {
    id: memberId,
    name: sanitiseName(name),
    color,
    weightKg: null,
    sex: 'unspecified',
    heightCm: null,
    ageYears: null,
    shareBac: true,
    joinedAt: now,
  };
}

/**
 * The table's host: whoever joined first, normally the person who started it.
 * The only power it carries is removing other members.
 */
export function hostOf(code: string): string | null {
  const row = getDb()
    .prepare('SELECT id FROM members WHERE room_code = ? ORDER BY joined_at ASC, rowid ASC LIMIT 1')
    .get(code) as { id: string } | undefined;
  return row?.id ?? null;
}

/**
 * The host takes someone off the table: a stray "Someone", a duplicate, or a
 * person who shouldn't be there. Their drinks, details, callouts and the games
 * they reported go with them (the foreign keys cascade); they are also taken
 * out of games others reported, and a game left with nobody who lost is
 * dropped, since a match always needs a loser.
 */
export function removeMember(code: string, actorId: string, targetId: string, now = Date.now()): void {
  const db = getDb();
  if (!isMember(code, actorId)) throw new RoomError('not_joined', 'Join the room first');
  if (hostOf(code) !== actorId) {
    throw new RoomError('bad_request', 'Only the person who started the table can remove people');
  }
  if (targetId === actorId) throw new RoomError('bad_request', "You can't remove yourself");
  if (!isMember(code, targetId)) throw new RoomError('bad_request', 'They are not at this table');

  db.transaction(() => {
    const rows = db
      .prepare('SELECT id, winner_ids, loser_ids FROM matches WHERE room_code = ?')
      .all(code) as { id: string; winner_ids: string; loser_ids: string }[];
    for (const row of rows) {
      const winners = JSON.parse(row.winner_ids) as string[];
      const losers = JSON.parse(row.loser_ids) as string[];
      if (!winners.includes(targetId) && !losers.includes(targetId)) continue;
      const keptLosers = losers.filter((id) => id !== targetId);
      if (keptLosers.length === 0) {
        db.prepare('DELETE FROM matches WHERE id = ?').run(row.id);
      } else {
        db.prepare('UPDATE matches SET winner_ids = ?, loser_ids = ? WHERE id = ?').run(
          JSON.stringify(winners.filter((id) => id !== targetId)),
          JSON.stringify(keptLosers),
          row.id,
        );
      }
    }
    db.prepare('DELETE FROM members WHERE id = ? AND room_code = ?').run(targetId, code);
  })();
  touch(code, now);
}

export function isMember(code: string, memberId: string): boolean {
  return Boolean(
    getDb().prepare('SELECT id FROM members WHERE id = ? AND room_code = ?').get(memberId, code),
  );
}

export function addDrink(
  code: string,
  memberId: string,
  input: NewDrink,
  now = Date.now(),
): Drink {
  const db = getDb();
  if (!isMember(code, memberId)) throw new RoomError('not_joined', 'Join the room first');
  requireOpen(code);

  const kind = typeof input.kind === 'string' ? input.kind : '';
  const volumeMl = numberOrNull(input.volumeMl);
  const abv = numberOrNull(input.abv);
  const standardDrinks = resolveStandardDrinks(kind, volumeMl, abv);
  if (standardDrinks == null || standardDrinks <= 0 || standardDrinks > 20) {
    throw new RoomError('bad_request', 'That is not a drink we can measure');
  }

  // Backdating is allowed within the last 24h; future timestamps are not.
  const requested = numberOrNull(input.consumedAt) ?? now;
  const consumedAt = Math.min(Math.max(requested, now - 24 * 3_600_000), now);

  const total = (
    db.prepare('SELECT COUNT(*) AS n FROM drinks WHERE room_code = ?').get(code) as { n: number }
  ).n;
  if (total >= config.maxDrinksPerRoom) {
    throw new RoomError('too_many_drinks', 'This room has logged too many drinks');
  }

  const id = generateId();
  const clientId =
    typeof input.clientId === 'string' && input.clientId.length <= 64 ? input.clientId : null;
  db.prepare(
    `INSERT INTO drinks (id, room_code, member_id, kind, std_drinks, volume_ml, abv, consumed_at, created_at, client_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, code, memberId, kind, standardDrinks, volumeMl, abv, consumedAt, now, clientId);
  touch(code, now);

  return { id, memberId, kind, standardDrinks, volumeMl, abv, consumedAt, clientId };
}

/** Removes a drink. A member may only remove their own. */
export function removeDrink(
  code: string,
  memberId: string,
  drinkId: string,
  now = Date.now(),
): void {
  const db = getDb();
  requireOpen(code);
  const result = db
    .prepare('DELETE FROM drinks WHERE id = ? AND room_code = ? AND member_id = ?')
    .run(drinkId, code, memberId);
  if (result.changes === 0) throw new RoomError('bad_request', 'That drink is not yours to remove');
  touch(code, now);
}

const MAX_NOTE_LENGTH = 140;
/** A match with more people than this on one side is almost certainly a mis-tap. */
const MAX_PARTICIPANTS_PER_SIDE = 8;

/**
 * Records a match result. The reporter only needs to be in the room — not a
 * participant — so a bystander can report a game two other people just
 * played, the same honor-system trust the rest of the app already runs on.
 */
export function reportMatch(
  code: string,
  reporterId: string,
  input: NewMatch,
  now = Date.now(),
): Match {
  const db = getDb();
  if (!isMember(code, reporterId)) throw new RoomError('not_joined', 'Join the room first');
  requireOpen(code);

  const gameKey = typeof input.gameKey === 'string' ? input.gameKey : '';
  if (!getGameType(gameKey)) throw new RoomError('bad_request', "That's not a game we know");

  const winnerIds = uniqueIds(input.winnerIds);
  const loserIds = uniqueIds(input.loserIds);
  if (loserIds.length === 0) {
    throw new RoomError('bad_request', 'A match needs at least one loser');
  }
  if (winnerIds.length > MAX_PARTICIPANTS_PER_SIDE || loserIds.length > MAX_PARTICIPANTS_PER_SIDE) {
    throw new RoomError('bad_request', 'That is too many people for one match');
  }
  if (winnerIds.some((id) => loserIds.includes(id))) {
    throw new RoomError('bad_request', "Someone can't be on both sides of the same match");
  }
  for (const id of [...winnerIds, ...loserIds]) {
    if (!isMember(code, id)) throw new RoomError('bad_request', "That's not someone in this room");
  }

  const total = (
    db.prepare('SELECT COUNT(*) AS n FROM matches WHERE room_code = ?').get(code) as { n: number }
  ).n;
  if (total >= config.maxMatchesPerRoom) {
    throw new RoomError('too_many_matches', 'This room has logged too many games');
  }

  const note =
    typeof input.note === 'string' ? input.note.trim().slice(0, MAX_NOTE_LENGTH) || null : null;

  const id = generateId();
  db.prepare(
    `INSERT INTO matches (id, room_code, game_key, winner_ids, loser_ids, note, played_at, reported_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, code, gameKey, JSON.stringify(winnerIds), JSON.stringify(loserIds), note, now, reporterId, now);
  touch(code, now);

  return { id, gameKey, winnerIds, loserIds, note, playedAt: now, reportedBy: reporterId };
}

/** Retracts a match. Only whoever reported it can — the same rule removeDrink enforces. */
export function retractMatch(
  code: string,
  memberId: string,
  matchId: string,
  now = Date.now(),
): void {
  const db = getDb();
  requireOpen(code);
  const result = db
    .prepare('DELETE FROM matches WHERE id = ? AND room_code = ? AND reported_by = ?')
    .run(matchId, code, memberId);
  if (result.changes === 0) {
    throw new RoomError('bad_request', 'That match is not yours to retract');
  }
  touch(code, now);
}

function uniqueIds(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  for (const value of input) {
    if (typeof value === 'string') seen.add(value);
  }
  return [...seen];
}

const SEXES: Sex[] = ['male', 'female', 'unspecified'];

export function updateProfile(
  code: string,
  memberId: string,
  patch: ProfilePatch,
  now = Date.now(),
): void {
  const db = getDb();
  if (!isMember(code, memberId)) throw new RoomError('not_joined', 'Join the room first');

  const sets: string[] = [];
  const values: unknown[] = [];

  if (patch.name !== undefined) {
    sets.push('name = ?');
    values.push(sanitiseName(patch.name));
  }
  if (patch.color !== undefined) {
    if (!isMemberColor(patch.color)) throw new RoomError('bad_request', "That isn't one of the table's colours");
    const color = patch.color.toLowerCase();
    const holder = db
      .prepare('SELECT name FROM members WHERE room_code = ? AND lower(color) = ? AND id != ?')
      .get(code, color, memberId) as { name: string } | undefined;
    if (holder) throw new RoomError('bad_request', `${holder.name} already has that colour`);
    sets.push('color = ?');
    values.push(color);
  }
  if (patch.weightKg !== undefined) {
    const weight = numberOrNull(patch.weightKg);
    // Outside this range the Widmark model is meaningless, so store nothing.
    const valid = weight != null && weight >= 25 && weight <= 400 ? weight : null;
    sets.push('weight_kg = ?');
    values.push(valid);
  }
  if (patch.sex !== undefined && SEXES.includes(patch.sex)) {
    sets.push('sex = ?');
    values.push(patch.sex);
  }
  if (patch.shareBac !== undefined) {
    sets.push('share_bac = ?');
    values.push(patch.shareBac ? 1 : 0);
  }

  // Optional body inputs live in member_body; out-of-range values store nothing.
  const bodySets: string[] = [];
  const bodyValues: unknown[] = [];
  if (patch.heightCm !== undefined) {
    const height = numberOrNull(patch.heightCm);
    bodySets.push('height_cm = ?');
    bodyValues.push(height != null && height >= 120 && height <= 230 ? height : null);
  }
  if (patch.ageYears !== undefined) {
    const age = numberOrNull(patch.ageYears);
    bodySets.push('age_years = ?');
    bodyValues.push(age != null && age >= 18 && age <= 100 ? Math.round(age) : null);
  }

  if (sets.length === 0 && bodySets.length === 0) return;
  if (sets.length > 0) {
    values.push(memberId, code);
    db.prepare(`UPDATE members SET ${sets.join(', ')} WHERE id = ? AND room_code = ?`).run(...values);
  }
  if (bodySets.length > 0) {
    db.prepare('INSERT OR IGNORE INTO member_body (member_id, room_code) VALUES (?, ?)').run(memberId, code);
    db.prepare(`UPDATE member_body SET ${bodySets.join(', ')} WHERE member_id = ? AND room_code = ?`).run(
      ...bodyValues,
      memberId,
      code,
    );
  }
  touch(code, now);
}

/**
 * Calls someone out for saying the banned word. It stays pending until they
 * answer on their own phone, so nobody gets a shot logged on their tab
 * without agreeing to it. Pending callouts stack up as a tab of owed shots.
 *
 * Two people tapping on the same slip at once is one callout: a second one on
 * the same person within a few seconds returns the first instead.
 */
function nameOfMember(code: string, memberId: string): string {
  const row = getDb().prepare('SELECT name FROM members WHERE id = ? AND room_code = ?').get(memberId, code) as
    | { name: string }
    | undefined;
  return row?.name ?? 'Someone';
}

export function callOut(code: string, callerId: string, targetId: string, now = Date.now()): Callout {
  const db = getDb();
  if (!isMember(code, callerId)) throw new RoomError('not_joined', 'Join the room first');
  requireOpen(code);
  if (!isMember(code, targetId)) throw new RoomError('bad_request', "That person isn't at this table");

  const recent = db
    .prepare(
      'SELECT * FROM callouts WHERE room_code = ? AND target_id = ? AND called_at > ? ORDER BY called_at DESC LIMIT 1',
    )
    .get(code, targetId, now - config.calloutDedupeMs) as CalloutRow | undefined;
  if (recent) {
    // Say so rather than silently doing nothing, so a second tap isn't a mystery.
    const caller = recent.caller_id === callerId ? 'You' : nameOfMember(code, recent.caller_id);
    throw new RoomError('bad_request', `${caller} just caught them for that one. Tap again if they say it again.`);
  }

  const pending = (
    db
      .prepare("SELECT COUNT(*) AS n FROM callouts WHERE room_code = ? AND target_id = ? AND status = 'pending'")
      .get(code, targetId) as { n: number }
  ).n;
  if (pending >= config.maxPendingCalloutsPerMember) {
    throw new RoomError('bad_request', `They already owe ${config.maxPendingCalloutsPerMember} shots. Let them catch up first.`);
  }
  const total = (
    db.prepare('SELECT COUNT(*) AS n FROM callouts WHERE room_code = ?').get(code) as { n: number }
  ).n;
  if (total >= config.maxCalloutsPerRoom) {
    throw new RoomError('bad_request', 'This table has logged too many callouts');
  }

  const id = generateId();
  db.prepare(
    `INSERT INTO callouts (id, room_code, target_id, caller_id, called_at, status)
     VALUES (?, ?, ?, ?, ?, 'pending')`,
  ).run(id, code, targetId, callerId, now);
  touch(code, now);
  return { id, targetId, callerId, calledAt: now, status: 'pending', resolvedAt: null };
}

/**
 * The caught person answers. "Took it" logs a shot on their own tab and counts
 * the penalty; "Didn't say it" drops the callout. Only the target can answer.
 */
export function resolveCallout(
  code: string,
  memberId: string,
  calloutId: string,
  took: boolean,
  now = Date.now(),
): void {
  const db = getDb();
  if (!isMember(code, memberId)) throw new RoomError('not_joined', 'Join the room first');
  const row = db
    .prepare("SELECT id FROM callouts WHERE id = ? AND room_code = ? AND target_id = ? AND status = 'pending'")
    .get(calloutId, code, memberId);
  if (!row) return;

  if (!took) {
    db.prepare('DELETE FROM callouts WHERE id = ?').run(calloutId);
    touch(code, now);
    return;
  }
  const shot = addDrink(code, memberId, { kind: 'shot' }, now);
  db.prepare("UPDATE callouts SET status = 'taken', resolved_at = ?, drink_id = ? WHERE id = ?").run(
    now,
    shot.id,
    calloutId,
  );
  touch(code, now);
}

/** The caller takes back a callout nobody has answered yet. */
export function cancelCallout(code: string, memberId: string, calloutId: string, now = Date.now()): void {
  const db = getDb();
  if (!isMember(code, memberId)) throw new RoomError('not_joined', 'Join the room first');
  const result = db
    .prepare("DELETE FROM callouts WHERE id = ? AND room_code = ? AND caller_id = ? AND status = 'pending'")
    .run(calloutId, code, memberId);
  if (result.changes > 0) touch(code, now);
}

interface PukeRow {
  id: string;
  member_id: string;
  reported_by: string;
  at: number;
}

function pukesFor(code: string): Puke[] {
  const rows = getDb()
    .prepare('SELECT * FROM pukes WHERE room_code = ? ORDER BY at ASC')
    .all(code) as PukeRow[];
  return rows.map((row) => ({ id: row.id, memberId: row.member_id, reportedBy: row.reported_by, at: row.at }));
}

/** Two taps on the same person this close together are one time being sick, not two. */
const PUKE_DEDUPE_MS = 4_000;
const MAX_PUKES_PER_ROOM = 500;

/** Anyone at the table can log that someone was sick, themselves included. */
export function addPuke(
  code: string,
  reporterId: string,
  targetId: string,
  now = Date.now(),
  requestedAt?: unknown,
): Puke {
  const db = getDb();
  if (!isMember(code, reporterId)) throw new RoomError('not_joined', 'Join the room first');
  requireOpen(code);
  if (!isMember(code, targetId)) throw new RoomError('bad_request', "That person isn't at this table");

  // Backdating gets the same limits as a drink: no later than now, no earlier than a day ago.
  const requested = numberOrNull(requestedAt) ?? now;
  const at = Math.min(Math.max(requested, now - 24 * 3_600_000), now);

  const recent = db
    .prepare('SELECT reported_by FROM pukes WHERE room_code = ? AND member_id = ? AND ABS(at - ?) < ? ORDER BY at DESC LIMIT 1')
    .get(code, targetId, at, PUKE_DEDUPE_MS) as { reported_by: string } | undefined;
  if (recent) {
    const who = recent.reported_by === reporterId ? 'You' : nameOfMember(code, recent.reported_by);
    throw new RoomError('bad_request', `${who} just logged that one.`);
  }
  const total = (db.prepare('SELECT COUNT(*) AS n FROM pukes WHERE room_code = ?').get(code) as { n: number }).n;
  if (total >= MAX_PUKES_PER_ROOM) throw new RoomError('bad_request', 'This table has logged too many');

  const id = generateId();
  db.prepare('INSERT INTO pukes (id, room_code, member_id, reported_by, at) VALUES (?, ?, ?, ?, ?)').run(
    id,
    code,
    targetId,
    reporterId,
    at,
  );
  touch(code, now);
  return { id, memberId: targetId, reportedBy: reporterId, at };
}

/** Whoever logged it, or the person it's about, can take it back. */
export function removePuke(code: string, memberId: string, pukeId: string, now = Date.now()): void {
  const db = getDb();
  if (!isMember(code, memberId)) throw new RoomError('not_joined', 'Join the room first');
  requireOpen(code);
  const result = db
    .prepare('DELETE FROM pukes WHERE id = ? AND room_code = ? AND (reported_by = ? OR member_id = ?)')
    .run(pukeId, code, memberId, memberId);
  if (result.changes === 0) throw new RoomError('bad_request', "That one isn't yours to take back");
  touch(code, now);
}

function calloutsFor(code: string): Callout[] {
  const rows = getDb()
    .prepare('SELECT * FROM callouts WHERE room_code = ? ORDER BY called_at ASC')
    .all(code) as CalloutRow[];
  return rows.map(toCallout);
}

function toCallout(row: CalloutRow): Callout {
  return {
    id: row.id,
    targetId: row.target_id,
    callerId: row.caller_id,
    calledAt: row.called_at,
    status: row.status === 'taken' ? 'taken' : 'pending',
    resolvedAt: row.resolved_at,
  };
}

interface CalloutRow {
  id: string;
  target_id: string;
  caller_id: string;
  called_at: number;
  status: string;
  resolved_at: number | null;
}

/**
 * Full room snapshot. Rooms are small, so the server broadcasts the whole state
 * on every change rather than patching — it removes a class of divergence bugs.
 *
 * `viewerId` controls BAC privacy: a member who has turned off sharing has their
 * weight and sex redacted for everyone but themselves, so other clients cannot
 * recompute the estimate they chose not to share.
 */
export function getRoomState(code: string, viewerId: string | null): RoomState {
  const db = getDb();
  const room = db.prepare('SELECT * FROM rooms WHERE code = ?').get(code) as RoomRow | undefined;
  if (!room) throw new RoomError('room_not_found', 'That room code does not exist');

  const memberRows = db
    .prepare('SELECT m.*, b.height_cm, b.age_years FROM members m LEFT JOIN member_body b ON b.member_id = m.id AND b.room_code = m.room_code WHERE m.room_code = ? ORDER BY m.joined_at ASC')
    .all(code) as MemberRow[];
  const drinkRows = db
    .prepare('SELECT * FROM drinks WHERE room_code = ? ORDER BY consumed_at ASC')
    .all(code) as DrinkRow[];
  const matchRows = db
    .prepare('SELECT * FROM matches WHERE room_code = ? ORDER BY played_at ASC')
    .all(code) as MatchRow[];

  return {
    code: room.code,
    rev: room.rev,
    createdAt: room.created_at,
    members: memberRows.map((row) => {
      const member = toMember(row);
      if (!member.shareBac && member.id !== viewerId) {
        return redactBody(member);
      }
      return member;
    }),
    drinks: drinkRows.map(toDrink),
    matches: matchRows.map(toMatch),
    callouts: calloutsFor(code),
    pukes: pukesFor(code),
    watchToken: watchTokenFor(code),
    closedAt: closedAtFor(code),
    name: roomNameFor(code),
  };
}

/**
 * A spectator's view. Deliberately not "getRoomState with a field removed" —
 * there is no `code` anywhere in this function's return value or in WatchState
 * itself, so there is nothing for a future refactor to accidentally leak to
 * someone who only ever held a watch link. `viewerId` is always null: a
 * spectator has no identity in the room, the same as anyone who hasn't opted
 * a member out of BAC sharing would see.
 */
export function getWatchState(code: string): WatchState {
  const db = getDb();
  const room = db.prepare('SELECT rev FROM rooms WHERE code = ?').get(code) as
    | { rev: number }
    | undefined;
  if (!room) throw new RoomError('room_not_found', 'That room code does not exist');

  const memberRows = db
    .prepare('SELECT m.*, b.height_cm, b.age_years FROM members m LEFT JOIN member_body b ON b.member_id = m.id AND b.room_code = m.room_code WHERE m.room_code = ? ORDER BY m.joined_at ASC')
    .all(code) as MemberRow[];
  const drinkRows = db
    .prepare('SELECT * FROM drinks WHERE room_code = ? ORDER BY consumed_at ASC')
    .all(code) as DrinkRow[];
  const matchRows = db
    .prepare('SELECT * FROM matches WHERE room_code = ? ORDER BY played_at ASC')
    .all(code) as MatchRow[];

  return {
    rev: room.rev,
    members: memberRows.map((row) => {
      const member = toMember(row);
      if (!member.shareBac) return redactBody(member);
      return member;
    }),
    drinks: drinkRows.map(toDrink),
    matches: matchRows.map(toMatch),
    callouts: calloutsFor(code),
    closedAt: closedAtFor(code),
    name: roomNameFor(code),
  };
}

/** Deletes rooms that have seen no activity for `ttlHours`. Returns the count. */
export function purgeStaleRooms(ttlHours = config.roomTtlHours, now = Date.now()): number {
  const cutoff = now - ttlHours * 3_600_000;
  const db = getDb();
  // Children are removed explicitly: SQLite only cascades when the pragma is on
  // for the connection doing the delete, and this also runs from the cron path.
  db.prepare('DELETE FROM drinks WHERE room_code IN (SELECT code FROM rooms WHERE last_active_at < ?)')
    .run(cutoff);
  db.prepare('DELETE FROM matches WHERE room_code IN (SELECT code FROM rooms WHERE last_active_at < ?)')
    .run(cutoff);
  db.prepare('DELETE FROM room_watch_tokens WHERE room_code IN (SELECT code FROM rooms WHERE last_active_at < ?)')
    .run(cutoff);
  db.prepare('DELETE FROM room_closures WHERE room_code IN (SELECT code FROM rooms WHERE last_active_at < ?)')
    .run(cutoff);
  db.prepare('DELETE FROM room_names WHERE room_code IN (SELECT code FROM rooms WHERE last_active_at < ?)')
    .run(cutoff);
  db.prepare('DELETE FROM callouts WHERE room_code IN (SELECT code FROM rooms WHERE last_active_at < ?)')
    .run(cutoff);
  db.prepare('DELETE FROM pukes WHERE room_code IN (SELECT code FROM rooms WHERE last_active_at < ?)')
    .run(cutoff);
  db.prepare('DELETE FROM member_body WHERE room_code IN (SELECT code FROM rooms WHERE last_active_at < ?)')
    .run(cutoff);
  db.prepare('DELETE FROM members WHERE room_code IN (SELECT code FROM rooms WHERE last_active_at < ?)')
    .run(cutoff);
  return db.prepare('DELETE FROM rooms WHERE last_active_at < ?').run(cutoff).changes;
}

function numberOrNull(value: unknown): number | null {
  if (value == null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

interface RoomRow {
  code: string;
  rev: number;
  created_at: number;
  last_active_at: number;
}

interface MemberRow {
  id: string;
  room_code: string;
  name: string;
  color: string;
  weight_kg: number | null;
  sex: string;
  share_bac: number;
  joined_at: number;
  height_cm: number | null;
  age_years: number | null;
}

interface DrinkRow {
  id: string;
  member_id: string;
  kind: string;
  std_drinks: number;
  volume_ml: number | null;
  abv: number | null;
  consumed_at: number;
  client_id: string | null;
}

interface MatchRow {
  id: string;
  game_key: string;
  winner_ids: string;
  loser_ids: string;
  note: string | null;
  played_at: number;
  reported_by: string;
}

function toMember(row: MemberRow): Member {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    weightKg: row.weight_kg,
    sex: (SEXES.includes(row.sex as Sex) ? row.sex : 'unspecified') as Sex,
    heightCm: row.height_cm ?? null,
    ageYears: row.age_years ?? null,
    shareBac: row.share_bac === 1,
    joinedAt: row.joined_at,
  };
}

/** Everything that would let someone recompute an estimate the member chose not to share. */
function redactBody(member: Member): Member {
  return { ...member, weightKg: null, sex: 'unspecified', heightCm: null, ageYears: null };
}

function toDrink(row: DrinkRow): Drink {
  return {
    id: row.id,
    memberId: row.member_id,
    kind: row.kind,
    standardDrinks: row.std_drinks,
    volumeMl: row.volume_ml,
    abv: row.abv,
    consumedAt: row.consumed_at,
    clientId: row.client_id,
  };
}

function toMatch(row: MatchRow): Match {
  return {
    id: row.id,
    gameKey: row.game_key,
    winnerIds: JSON.parse(row.winner_ids) as string[],
    loserIds: JSON.parse(row.loser_ids) as string[],
    note: row.note,
    playedAt: row.played_at,
    reportedBy: row.reported_by,
  };
}
