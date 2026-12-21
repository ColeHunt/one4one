/** Wire types shared by the server and the web client. */

export type Sex = 'male' | 'female' | 'unspecified';

export interface Member {
  id: string;
  name: string;
  color: string;
  /** Body weight in kilograms. Null when the member has not entered one. */
  weightKg: number | null;
  sex: Sex;
  /** Optional, for a body-water estimate that accounts for build. Null when not entered. */
  heightCm: number | null;
  /** Optional, used with height. Null when not entered. */
  ageYears: number | null;
  /** When false, other members see this member's counts but not their BAC estimate. */
  shareBac: boolean;
  joinedAt: number;
}

export interface Drink {
  id: string;
  memberId: string;
  /** A key of DRINK_TYPES, or 'custom'. */
  kind: string;
  standardDrinks: number;
  volumeMl: number | null;
  abv: number | null;
  /** Epoch ms the drink was actually consumed (may be backdated by the user). */
  consumedAt: number;
  /** Echoed back so the client that logged it can retire its optimistic copy. */
  clientId: string | null;
}

export interface Match {
  id: string;
  /** A key of GAME_TYPES. */
  gameKey: string;
  /** 0+ members — empty for a free-for-all with no real "winner", just a loser. */
  winnerIds: string[];
  /** 1+ members — a match always has someone who lost, or there's no record to keep. */
  loserIds: string[];
  note: string | null;
  /** Epoch ms the game was played. */
  playedAt: number;
  /** Whoever reported it — not necessarily a participant, and the only one who can retract it. */
  reportedBy: string;
}

/**
 * Someone was caught saying the banned word. The app never stores the word
 * itself, only who called whom and whether they took the shot.
 */
export interface Callout {
  id: string;
  /** Who said it. Only they can resolve it. */
  targetId: string;
  /** Who caught them. Only they can cancel it while it's pending. */
  callerId: string;
  calledAt: number;
  /** Pending until the caught person answers; "Didn't say it" deletes the callout. */
  status: 'pending' | 'taken';
  resolvedAt: number | null;
}

/** Someone was sick. Logged by anyone at the table; counts for the whole trip. */
export interface Puke {
  id: string;
  memberId: string;
  /** Who logged it. They, or the person it's about, can take it back. */
  reportedBy: string;
  at: number;
}

export interface RoomState {
  code: string;
  /** Monotonic revision. Clients ignore snapshots older than the one they hold. */
  rev: number;
  createdAt: number;
  members: Member[];
  drinks: Drink[];
  matches: Match[];
  callouts: Callout[];
  pukes: Puke[];
  /** Builds the /watch/:token spectator link. Members only — never sent to a spectator. */
  watchToken: string;
  /** Epoch ms the room was closed, or null while open. Closing freezes logging; reopening is reversible by anyone in the room. */
  closedAt: number | null;
  /** Optional label like "Jake's Birthday". Null until someone sets one. */
  name: string | null;
}

/**
 * A spectator's view of a room. Deliberately a different shape from RoomState,
 * not a redacted copy of it — there is no `code` field anywhere on this type,
 * so there is nothing for a future refactor to accidentally leak to someone
 * who was only ever handed a watch link.
 */
export interface WatchState {
  rev: number;
  members: Member[];
  drinks: Drink[];
  matches: Match[];
  callouts: Callout[];
  closedAt: number | null;
  name: string | null;
}

/** Fields a member is allowed to change about themselves. */
export interface ProfilePatch {
  name?: string;
  color?: string;
  weightKg?: number | null;
  sex?: Sex;
  heightCm?: number | null;
  ageYears?: number | null;
  shareBac?: boolean;
}

export interface NewDrink {
  kind: string;
  volumeMl?: number | null;
  abv?: number | null;
  /** Epoch ms; defaults to now. Used for "I had this 30 minutes ago". */
  consumedAt?: number;
  /** Client-generated id used to reconcile the optimistic copy. */
  clientId?: string;
}

export interface NewMatch {
  gameKey: string;
  winnerIds: string[];
  loserIds: string[];
  note?: string | null;
}

export type ClientMessage =
  /**
   * `rejoin` is set on a reconnect after this socket was already at the table:
   * the server then refuses rather than quietly re-creating a member the host
   * removed in the meantime.
   */
  | { t: 'join'; roomCode: string; memberId: string; name: string; rejoin?: boolean }
  | { t: 'watch'; token: string }
  | { t: 'add_drink'; drink: NewDrink }
  | { t: 'undo_drink'; drinkId: string }
  | { t: 'report_match'; match: NewMatch }
  | { t: 'retract_match'; matchId: string }
  | { t: 'update_profile'; patch: ProfilePatch }
  | { t: 'close_room' }
  | { t: 'reopen_room' }
  | { t: 'rename_room'; name: string }
  | { t: 'call_out'; targetId: string }
  | { t: 'resolve_callout'; calloutId: string; took: boolean }
  | { t: 'cancel_callout'; calloutId: string }
  /** `at` backdates it, up to a day, like a drink's consumedAt; omitted means now. */
  | { t: 'add_puke'; memberId: string; at?: number }
  | { t: 'remove_puke'; pukeId: string }
  /** Host only: the table's first member. */
  | { t: 'remove_member'; memberId: string }
  | { t: 'ping' };

export type ServerMessage =
  | { t: 'state'; room: RoomState; you: string }
  | { t: 'watch_state'; state: WatchState }
  | { t: 'error'; code: ServerErrorCode; message: string }
  | { t: 'pong' };

export type ServerErrorCode =
  | 'room_not_found'
  | 'room_full'
  | 'not_joined'
  | 'bad_request'
  | 'rate_limited'
  | 'too_many_drinks'
  | 'too_many_matches'
  | 'invalid_watch_link'
  | 'too_many_spectators'
  | 'room_closed'
  | 'removed';
