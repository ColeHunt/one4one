import path from 'node:path';

const num = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

export const config = {
  port: num(process.env.PORT, 8080),
  dataDir: path.resolve(process.env.DATA_DIR ?? './data'),
  roomTtlHours: num(process.env.ROOM_TTL_HOURS, 168),
  isProduction: process.env.NODE_ENV === 'production',

  /** Guardrails so one room cannot exhaust the box. */
  maxMembersPerRoom: 20,
  maxDrinksPerRoom: 2000,
  maxMatchesPerRoom: 500,
  maxCalloutsPerRoom: 1000,
  /** Unanswered callouts one person can have waiting at once: a tab of owed shots. */
  maxPendingCalloutsPerMember: 25,
  /**
   * Two taps on the same person this close together are one slip, not two: a
   * double-tap, or two people catching the same word. Kept short, because
   * someone can genuinely say it again a few seconds later.
   */
  calloutDedupeMs: 4_000,
  maxSpectatorsPerRoom: 50,
  maxMessageBytes: 4096,
  /** Client messages allowed per connection per minute. */
  messagesPerMinute: 120,
};
