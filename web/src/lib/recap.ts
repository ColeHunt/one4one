import { bacProfileOf, getDrinkType, peakBac, totalStandardDrinks } from '@shared/drinks.js';
import { recordFor, type MatchRecord } from '@shared/games.js';
import type { Callout, Drink, Match, Member, Puke } from '@shared/types.js';
import { NIGHT_STARTS_AT_HOUR, nightStart, nightsOf } from './night.js';

const DAY_MS = 24 * 3_600_000;

export interface RecapInput {
  members: Member[];
  drinks: Drink[];
  matches: Match[];
  callouts: Callout[];
  pukes: Puke[];
  now: number;
}

/** 'trip' for the whole table, or the start of one night (6 AM to 6 AM). */
export type RecapView = 'trip' | number;

export interface RecapPerson {
  member: Member;
  count: number;
  standard: number;
  shots: number;
  /** Null without a weight, or when the person keeps their estimate private. */
  peak: number | null;
  record: MatchRecord;
  /** Banned-word shots they took. */
  caught: number;
  barfs: number;
  firstAt: number | null;
  lastAt: number | null;
  /** Standard drinks per night, lined up with RecapData.nights. */
  byNight: number[];
}

export interface RecapAward {
  title: string;
  /** Up to three names on a tie. */
  winners: Member[];
  detail: string;
  /** Left off the share image: a BAC figure is for the table, not for whoever it's forwarded to. */
  private?: boolean;
}

export interface RecapData {
  view: RecapView;
  window: { start: number; end: number };
  /** First and last moment anything happened in the window, for the date line. */
  span: { first: number; last: number } | null;
  /** Every night the table saw anything, oldest first. */
  nights: number[];
  /** The nights inside this view: all of them for the trip, one for a night. */
  viewNights: number[];
  totals: {
    count: number;
    standard: number;
    people: number;
    games: number;
    shotsTaken: number;
    barfs: number;
  };
  /** Standard drinks per night in view. */
  perNight: { start: number; standard: number; count: number }[];
  /** Standard drinks by clock hour, in night order (6 AM first, 5 AM last). */
  byHour: { hour: number; standard: number }[];
  /** What got drunk, most first. */
  mix: { key: string; label: string; emoji: string; count: number; standard: number }[];
  /** Everyone who did anything in the window, most standard drinks first. */
  people: RecapPerson[];
  awards: RecapAward[];
}

/** Every night anything happened in: drinks, games, banned-word shots or barfs. */
export function recapNights(input: RecapInput): number[] {
  return nightsOf([
    ...input.drinks.map((drink) => drink.consumedAt),
    ...input.matches.map((match) => match.playedAt),
    ...input.callouts.map((callout) => callout.resolvedAt ?? callout.calledAt),
    ...input.pukes.map((puke) => puke.at),
  ]);
}

export function buildRecap(input: RecapInput, view: RecapView): RecapData {
  const { members, drinks, matches, callouts, pukes, now } = input;
  const nights = recapNights(input);
  const window =
    view === 'trip'
      ? { start: nights[0] ?? nightStart(now), end: now }
      : { start: view, end: Math.min(view + DAY_MS, now) };
  const inWindow = (time: number) => time >= window.start && time <= window.end;
  const viewNights = view === 'trip' ? nights : [view];

  const windowDrinks = drinks.filter((drink) => inWindow(drink.consumedAt));
  const windowMatches = matches.filter((match) => inWindow(match.playedAt));
  const takenCallouts = callouts.filter(
    (callout) => callout.status === 'taken' && inWindow(callout.resolvedAt ?? callout.calledAt),
  );
  const windowPukes = pukes.filter((puke) => inWindow(puke.at));
  const activity = [
    ...windowDrinks.map((drink) => drink.consumedAt),
    ...windowMatches.map((match) => match.playedAt),
    ...takenCallouts.map((callout) => callout.resolvedAt ?? callout.calledAt),
    ...windowPukes.map((puke) => puke.at),
  ];

  const people: RecapPerson[] = members
    .map((member) => {
      const theirs = windowDrinks.filter((drink) => drink.memberId === member.id);
      // BAC uses every drink they had, so one from just before the window still counts.
      const allTheirs = drinks.filter((drink) => drink.memberId === member.id);
      const times = theirs.map((drink) => drink.consumedAt);
      return {
        member,
        count: theirs.length,
        standard: totalStandardDrinks(theirs),
        shots: theirs.filter((drink) => drink.kind === 'shot').length,
        peak:
          member.weightKg != null && theirs.length > 0
            ? peakBac(allTheirs, bacProfileOf(member), window.start, window.end)
            : null,
        record: recordFor(windowMatches, member.id),
        caught: takenCallouts.filter((callout) => callout.targetId === member.id).length,
        barfs: windowPukes.filter((puke) => puke.memberId === member.id).length,
        firstAt: times.length > 0 ? Math.min(...times) : null,
        lastAt: times.length > 0 ? Math.max(...times) : null,
        byNight: viewNights.map((night) =>
          totalStandardDrinks(theirs.filter((drink) => nightStart(drink.consumedAt) === night)),
        ),
      };
    })
    .filter(
      (person) =>
        person.count > 0 ||
        person.record.wins + person.record.losses > 0 ||
        person.caught > 0 ||
        person.barfs > 0,
    )
    .sort((a, b) => b.standard - a.standard || a.member.name.localeCompare(b.member.name));

  const perNight = viewNights.map((night) => {
    const those = windowDrinks.filter((drink) => nightStart(drink.consumedAt) === night);
    return { start: night, standard: totalStandardDrinks(those), count: those.length };
  });

  const byHour = Array.from({ length: 24 }, (_, i) => {
    const hour = (NIGHT_STARTS_AT_HOUR + i) % 24;
    const those = windowDrinks.filter((drink) => new Date(drink.consumedAt).getHours() === hour);
    return { hour, standard: totalStandardDrinks(those) };
  });

  const mixByKey = new Map<string, RecapData['mix'][number]>();
  for (const drink of windowDrinks) {
    const type = getDrinkType(drink.kind);
    const entry = mixByKey.get(drink.kind) ?? {
      key: drink.kind,
      label: type?.label ?? 'Custom',
      emoji: type?.emoji ?? '🥂',
      count: 0,
      standard: 0,
    };
    entry.count += 1;
    entry.standard += drink.standardDrinks;
    mixByKey.set(drink.kind, entry);
  }
  const mix = [...mixByKey.values()].sort((a, b) => b.count - a.count || b.standard - a.standard);

  return {
    view,
    window,
    span: activity.length > 0 ? { first: Math.min(...activity), last: Math.max(...activity) } : null,
    nights,
    viewNights,
    totals: {
      count: windowDrinks.length,
      standard: totalStandardDrinks(windowDrinks),
      people: people.filter((person) => person.count > 0).length,
      games: windowMatches.length,
      shotsTaken: takenCallouts.length,
      barfs: windowPukes.length,
    },
    perNight,
    byHour,
    mix,
    people,
    awards: buildAwards(people, view),
  };
}

/** The people with the top score, ties included (up to three), or none when nobody scored. */
function leaders(people: RecapPerson[], score: (person: RecapPerson) => number | null): RecapPerson[] {
  const scored = people
    .map((person) => ({ person, value: score(person) }))
    .filter((entry): entry is { person: RecapPerson; value: number } => entry.value != null && entry.value > 0);
  if (scored.length === 0) return [];
  const best = Math.max(...scored.map((entry) => entry.value));
  return scored.filter((entry) => entry.value === best).slice(0, 3).map((entry) => entry.person);
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

function clock(time: number): string {
  return new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function buildAwards(people: RecapPerson[], view: RecapView): RecapAward[] {
  const awards: RecapAward[] = [];
  const add = (
    title: string,
    score: (person: RecapPerson) => number | null,
    detail: (winner: RecapPerson) => string,
    extra: Partial<RecapAward> = {},
  ) => {
    const winners = leaders(people, score);
    if (winners.length > 0) {
      awards.push({ title, winners: winners.map((winner) => winner.member), detail: detail(winners[0]!), ...extra });
    }
  };

  add('Most Drinks', (p) => p.standard, (w) => `${w.standard.toFixed(1).replace(/\.0$/, '')} standard drinks`);
  add('Shot Caller', (p) => p.shots, (w) => plural(w.shots, 'shot'));
  add('Game MVP', (p) => p.record.wins, (w) => `${w.record.wins}–${w.record.losses} in games`);
  add('Loose Lips', (p) => p.caught, (w) => `took ${plural(w.caught, 'shot')} for saying it`);
  add('Barf Champion', (p) => p.barfs, (w) => plural(w.barfs, 'barf'));
  if (view !== 'trip') {
    // Later is bigger; scored from the night's start so it's always positive.
    add('Last One Standing', (p) => (p.lastAt == null ? null : p.lastAt - view + 1), (w) => `last drink at ${clock(w.lastAt!)}`);
  }
  add('Highest Peak', (p) => p.peak, (w) => `about ${w.peak!.toFixed(3)} estimated BAC`, { private: true });
  return awards;
}

/** "Dec 19 – 22", "Dec 30 – Jan 2", or one day. */
export function formatDateRange(start: number, end: number): string {
  const a = new Date(start);
  const b = new Date(end);
  const month = (d: Date) => d.toLocaleDateString([], { month: 'short' });
  if (a.toDateString() === b.toDateString()) return `${month(a)} ${a.getDate()}`;
  if (a.getMonth() === b.getMonth()) return `${month(a)} ${a.getDate()} – ${b.getDate()}`;
  return `${month(a)} ${a.getDate()} – ${month(b)} ${b.getDate()}`;
}

/** "6p", "12a": compact hour labels for the by-hour chart. */
export function shortHour(hour: number): string {
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h}${hour < 12 ? 'a' : 'p'}`;
}

/** "Fri" for a night that started on a Friday. */
export function shortNight(start: number): string {
  return new Date(start).toLocaleDateString([], { weekday: 'short' });
}
