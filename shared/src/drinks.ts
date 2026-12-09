import type { Drink, Sex } from './types.js';

/** Grams of ethanol in one US standard drink. */
export const GRAMS_PER_STANDARD_DRINK = 14;

/** Density of ethanol in g/mL. */
export const ETHANOL_DENSITY = 0.789;

/** Widmark elimination rate, in BAC percentage points per hour. */
export const ELIMINATION_RATE_PER_HOUR = 0.015;

export const ML_PER_OZ = 29.5735;

export interface DrinkType {
  key: string;
  label: string;
  emoji: string;
  volumeMl: number;
  /** Alcohol by volume as a fraction, e.g. 0.05 for 5%. */
  abv: number;
  /** Short "does this match what's in my hand" reference, shown on the button. */
  examples: string;
  /** Which section of the log menu it sits in. */
  group: DrinkGroup;
}

export type DrinkGroup = 'beer' | 'wine' | 'liquor' | 'other';

/** Menu sections, in display order. */
export const DRINK_GROUPS: { key: DrinkGroup; label: string }[] = [
  { key: 'beer', label: 'Beer' },
  { key: 'wine', label: 'Wine' },
  { key: 'liquor', label: 'Liquor' },
  { key: 'other', label: 'Seltzers and the rest' },
];

/**
 * Preset drinks. Standard-drink values are derived from volume and ABV with the
 * same formula as custom entries, so nothing is hardcoded twice.
 *
 * A preset's `key`, `volumeMl` and `abv` are effectively frozen once anyone has
 * logged a drink. Standard drinks are computed at insert time and stored, so
 * changing a measurement makes one button mean two different numbers within a
 * single night's log; changing a key orphans stored drinks from `getDrinkType`,
 * and their log rows fall back to "Custom". Labels are free to change.
 */
export const DRINK_TYPES: DrinkType[] = [
  { key: 'beer', label: 'Beer', emoji: '🍺', volumeMl: 355, abv: 0.05, examples: 'Budweiser, Corona, Modelo, a 12oz can or bottle', group: 'beer' },
  { key: 'light_beer', label: 'Light beer', emoji: '🍻', volumeMl: 355, abv: 0.042, examples: 'Bud Light, Coors Light, Michelob Ultra', group: 'beer' },
  { key: 'ipa', label: 'IPA', emoji: '🍺', volumeMl: 473, abv: 0.065, examples: 'a 16oz IPA can: Voodoo Ranger, Lagunitas, Sierra Nevada Torpedo', group: 'beer' },
  // Same 16oz pour as the IPA preset but regular-strength beer, so it counts
  // about a third less: an IPA's extra ABV is the whole difference.
  { key: 'tall_can', label: 'Tall can', emoji: '🥫', volumeMl: 473, abv: 0.05, examples: 'a 16oz tallboy: Budweiser, Modelo, PBR, Twisted Tea', group: 'beer' },
  { key: 'wine', label: 'Wine', emoji: '🍷', volumeMl: 148, abv: 0.12, examples: 'a 5oz glass, red, white or rosé', group: 'wine' },
  { key: 'shot', label: 'Shot', emoji: '🥃', volumeMl: 44, abv: 0.4, examples: 'vodka, tequila, whiskey, a 1.5oz pour', group: 'liquor' },
  // A well highball is one pour plus a mixer, and the mixer contributes no
  // alcohol — so it measures exactly as a shot does, under its own label.
  { key: 'well', label: 'Well drink', emoji: '🍹', volumeMl: 44, abv: 0.4, examples: 'one pour plus mixer: vodka soda, rum and Coke, gin and tonic', group: 'liquor' },
  { key: 'cocktail', label: 'Craft cocktail', emoji: '🍸', volumeMl: 66, abv: 0.4, examples: 'a stronger mixed drink: margarita, old fashioned, mojito', group: 'liquor' },
  { key: 'seltzer', label: 'Seltzer', emoji: '🥤', volumeMl: 355, abv: 0.05, examples: 'White Claw, Truly, High Noon', group: 'other' },
];

export const CUSTOM_DRINK_KEY = 'custom';

const DRINK_TYPES_BY_KEY = new Map(DRINK_TYPES.map((t) => [t.key, t]));

export function getDrinkType(key: string): DrinkType | undefined {
  return DRINK_TYPES_BY_KEY.get(key);
}

/** US standard drinks contained in `volumeMl` of liquid at `abv` (fraction). */
export function standardDrinks(volumeMl: number, abv: number): number {
  if (!Number.isFinite(volumeMl) || !Number.isFinite(abv)) return 0;
  if (volumeMl <= 0 || abv <= 0) return 0;
  return (volumeMl * abv * ETHANOL_DENSITY) / GRAMS_PER_STANDARD_DRINK;
}

/**
 * Resolve a drink kind (plus optional custom volume/ABV) to standard drinks.
 * Returns null when the input does not describe a drink we can measure.
 */
export function resolveStandardDrinks(
  kind: string,
  volumeMl?: number | null,
  abv?: number | null,
): number | null {
  const preset = getDrinkType(kind);
  if (preset) return standardDrinks(preset.volumeMl, preset.abv);
  if (kind !== CUSTOM_DRINK_KEY) return null;
  if (volumeMl == null || abv == null) return null;
  const sd = standardDrinks(volumeMl, abv);
  return sd > 0 ? sd : null;
}

/** Widmark distribution ratio by sex: the fallback when height is unknown. */
export function widmarkR(sex: Sex): number {
  switch (sex) {
    case 'male':
      return 0.68;
    case 'female':
      return 0.55;
    default:
      return 0.615;
  }
}

export interface BacProfile {
  weightKg: number | null;
  sex: Sex;
  /** Optional. With height (and age, except for female), body water uses Watson's formula. */
  heightCm?: number | null;
  ageYears?: number | null;
}

/** The BAC-relevant fields of a member, in one place for every call site. */
export function bacProfileOf(member: {
  weightKg: number | null;
  sex: Sex;
  heightCm?: number | null;
  ageYears?: number | null;
}): BacProfile {
  return {
    weightKg: member.weightKg,
    sex: member.sex,
    heightCm: member.heightCm ?? null,
    ageYears: member.ageYears ?? null,
  };
}

/** Blood is about 80% water, so alcohol in blood is 0.8x its concentration in body water. */
const BLOOD_WATER_FRACTION = 0.8;

/** Watson total body water in litres, or null when the inputs it needs are missing. */
export function watsonBodyWater(profile: BacProfile): number | null {
  const { weightKg: w, heightCm: h, ageYears: a, sex } = profile;
  if (w == null || h == null || !(h >= 120 && h <= 230)) return null;
  const female = -2.097 + 0.1069 * h + 0.2466 * w;
  if (sex === 'female') return female;
  if (a == null || !(a >= 18 && a <= 100)) return null;
  const male = 2.447 - 0.09516 * a + 0.1074 * h + 0.3362 * w;
  return sex === 'male' ? male : (male + female) / 2;
}

/**
 * The fraction of body weight alcohol spreads into (Widmark's r). From
 * Watson's body water when height and age are known, which accounts for build
 * and age; otherwise the classic per-sex constant.
 */
export function distributionRatio(profile: BacProfile): number {
  const weight = profile.weightKg;
  const water = watsonBodyWater(profile);
  if (weight == null || water == null) return widmarkR(profile.sex);
  const r = water / (BLOOD_WATER_FRACTION * weight);
  return Math.min(0.9, Math.max(0.4, r));
}

/**
 * First-order absorption rate, per hour. A drink is about half absorbed after
 * 15 minutes and ~95% after an hour: between an empty stomach (faster) and a
 * full meal (slower), since we don't ask about food.
 */
export const ABSORPTION_RATE_PER_HOUR = 3;

function hasWeight(profile: BacProfile): profile is BacProfile & { weightKg: number } {
  const { weightKg } = profile;
  return weightKg != null && Number.isFinite(weightKg) && weightKg > 0;
}

/** Simulation step. One minute is far finer than the model's own accuracy. */
const STEP_MS = 60_000;

/**
 * BAC (as a percentage) at each of `times`, which must be sorted ascending.
 *
 * One timeline for the whole night: each drink is absorbed gradually
 * (first-order), and the body removes alcohol at a single fixed rate no matter
 * how much is in it (zero-order elimination). The elimination is on the total,
 * not per drink: three drinks take three times as long to clear as one.
 */
export function bacAtTimes(drinks: Drink[], profile: BacProfile, times: number[]): number[] {
  if (!hasWeight(profile)) return times.map(() => 0);
  const last = times[times.length - 1];
  const relevant = drinks
    .filter((drink) => last != null && drink.consumedAt <= last)
    .sort((a, b) => a.consumedAt - b.consumedAt);
  if (relevant.length === 0) return times.map(() => 0);

  const gramsToBac = 100 / (profile.weightKg * 1000 * distributionRatio(profile));
  const doses = relevant.map((drink) => ({
    at: drink.consumedAt,
    peak: drink.standardDrinks * GRAMS_PER_STANDARD_DRINK * gramsToBac,
    ka: ABSORPTION_RATE_PER_HOUR,
  }));

  /** Alcohol absorbed into the blood by time t, before any elimination. */
  const absorbed = (t: number): number => {
    let total = 0;
    for (const dose of doses) {
      if (dose.at > t) break;
      total += dose.peak * (1 - Math.exp((-dose.ka * (t - dose.at)) / 3_600_000));
    }
    return total;
  };

  let t = doses[0]!.at;
  let bac = 0;
  let input = 0;
  return times.map((target) => {
    while (t < target) {
      const next = Math.min(t + STEP_MS, target);
      const nextInput = absorbed(next);
      bac = Math.max(0, bac + (nextInput - input) - (ELIMINATION_RATE_PER_HOUR * (next - t)) / 3_600_000);
      input = nextInput;
      t = next;
    }
    return target < doses[0]!.at ? 0 : bac;
  });
}

/**
 * Rough BAC estimate as a percentage (e.g. 0.06 means 0.06% BAC) at `now`.
 *
 * Still a model: it ignores tolerance, medication and individual variation in
 * how fast people clear alcohol. It is never a measure of impairment or of
 * fitness to drive. Returns null when we lack a body weight, rather than
 * guessing one.
 */
export function estimateBac(drinks: Drink[], profile: BacProfile, now: number): number | null {
  if (!hasWeight(profile)) return null;
  return bacAtTimes(drinks, profile, [now])[0]!;
}

/**
 * Times to evaluate BAC across [start, end]: `sampleCount` even steps, plus
 * the instant of every drink in range, so the curve's turns land on a sample.
 */
export function bacSampleTimes(
  drinks: Drink[],
  start: number,
  end: number,
  sampleCount = 60,
): number[] {
  const span = Math.max(1, end - start);
  const times = new Set<number>();
  for (let i = 0; i <= sampleCount; i += 1) {
    times.add(Math.round(start + (span * i) / sampleCount));
  }
  for (const drink of drinks) {
    if (drink.consumedAt < start || drink.consumedAt > end) continue;
    times.add(Math.max(start, drink.consumedAt - 1));
    times.add(drink.consumedAt);
  }
  times.add(end);
  return [...times].sort((a, b) => a - b);
}

/** Evenly spaced times from start to end, inclusive. */
function grid(start: number, end: number, stepMs: number): number[] {
  const times: number[] = [];
  for (let t = start; t < end; t += stepMs) times.push(t);
  times.push(end);
  return times;
}

/**
 * Highest BAC estimate reached anywhere in [start, end], not the value at
 * either endpoint. Null with no weight, same contract as estimateBac.
 */
export function peakBac(
  drinks: Drink[],
  profile: BacProfile,
  start: number,
  end: number,
): number | null {
  if (!hasWeight(profile)) return null;
  if (end <= start) return estimateBac(drinks, profile, end);
  return Math.max(0, ...bacAtTimes(drinks, profile, grid(start, end, STEP_MS)));
}

export interface BacOutlook {
  /** The estimate now. */
  bac: number;
  /** True when alcohol still being absorbed will push the estimate higher. */
  rising: boolean;
  /** Highest the estimate reaches from now on if nothing more is logged. */
  peak: number;
  peakAt: number;
  /** When it reaches zero if nothing more is logged. */
  zeroAt: number;
}

/** Look ahead from `now` assuming no more drinks: where it peaks, and when it clears. */
export function bacOutlook(drinks: Drink[], profile: BacProfile, now: number): BacOutlook | null {
  if (!hasWeight(profile)) return null;
  const past = drinks.filter((drink) => drink.consumedAt <= now);
  const horizon = now + 36 * 3_600_000;
  const times = grid(now, horizon, 2 * 60_000);
  const values = bacAtTimes(past, profile, times);

  let peakIndex = 0;
  for (let i = 1; i < values.length; i += 1) {
    if (values[i]! > values[peakIndex]!) peakIndex = i;
  }
  let zeroAt = horizon;
  for (let i = peakIndex; i < values.length; i += 1) {
    if (values[i]! <= 0) {
      zeroAt = times[i]!;
      break;
    }
  }
  const bac = values[0]!;
  const peak = values[peakIndex]!;
  return {
    bac,
    rising: peak - bac >= 0.002 && times[peakIndex]! - now >= 5 * 60_000,
    peak,
    peakAt: times[peakIndex]!,
    zeroAt: bac <= 0 && peak <= 0 ? now : zeroAt,
  };
}

/** Hours until an already-absorbed estimate reaches zero at the fixed elimination rate. */
export function hoursUntilSober(bac: number): number {
  if (bac <= 0) return 0;
  return bac / ELIMINATION_RATE_PER_HOUR;
}

/** Standard drinks consumed within the last `windowMinutes`, per hour. */
export function pace(drinks: Drink[], now: number, windowMinutes = 60): number {
  const cutoff = now - windowMinutes * 60_000;
  let total = 0;
  for (const drink of drinks) {
    if (drink.consumedAt >= cutoff && drink.consumedAt <= now) total += drink.standardDrinks;
  }
  return total / (windowMinutes / 60);
}

export function totalStandardDrinks(drinks: Drink[]): number {
  let total = 0;
  for (const drink of drinks) total += drink.standardDrinks;
  return total;
}

export type BacBand = 'none' | 'low' | 'moderate' | 'high' | 'very_high';

/**
 * Coarse descriptive band for an estimate. Deliberately descriptive rather than
 * prescriptive: no band ever implies it is fine to drive.
 */
export function bacBand(bac: number | null): BacBand {
  if (bac == null || bac <= 0.001) return 'none';
  if (bac < 0.04) return 'low';
  if (bac < 0.08) return 'moderate';
  if (bac < 0.15) return 'high';
  return 'very_high';
}
