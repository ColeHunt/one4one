import { describe, expect, it } from 'vitest';
import {
  ABSORPTION_RATE_PER_HOUR,
  DRINK_TYPES,
  ELIMINATION_RATE_PER_HOUR,
  bacOutlook,
  distributionRatio,
  bacBand,
  bacSampleTimes,
  estimateBac,
  hoursUntilSober,
  pace,
  peakBac,
  resolveStandardDrinks,
  standardDrinks,
  totalStandardDrinks,
  widmarkR,
} from '../src/drinks.js';
import type { Drink } from '../src/types.js';

const HOUR = 3_600_000;
const NOW = 1_700_000_000_000;

function drink(overrides: Partial<Drink> = {}): Drink {
  return {
    id: Math.random().toString(36).slice(2),
    memberId: 'm1',
    kind: 'beer',
    standardDrinks: 1,
    volumeMl: null,
    abv: null,
    consumedAt: NOW,
    ...overrides,
  };
}

describe('standardDrinks', () => {
  it('treats a 12oz 5% beer as one standard drink', () => {
    expect(standardDrinks(355, 0.05)).toBeCloseTo(1, 2);
  });

  it('treats a 5oz 12% glass of wine as one standard drink', () => {
    expect(standardDrinks(148, 0.12)).toBeCloseTo(1, 2);
  });

  it('treats a 1.5oz 40% shot as one standard drink', () => {
    expect(standardDrinks(44, 0.4)).toBeCloseTo(1, 1);
  });

  it('scales linearly with volume and ABV', () => {
    expect(standardDrinks(710, 0.05)).toBeCloseTo(2 * standardDrinks(355, 0.05), 6);
    expect(standardDrinks(355, 0.1)).toBeCloseTo(2 * standardDrinks(355, 0.05), 6);
  });

  it('returns 0 for non-positive or non-finite input', () => {
    expect(standardDrinks(0, 0.05)).toBe(0);
    expect(standardDrinks(355, 0)).toBe(0);
    expect(standardDrinks(-355, 0.05)).toBe(0);
    expect(standardDrinks(Number.NaN, 0.05)).toBe(0);
  });
});

describe('preset stability', () => {
  /**
   * Keys are persisted on every logged drink, so renaming one orphans history
   * from getDrinkType and its log rows degrade to "Custom". Changing this list
   * is a deliberate act: update it only alongside a migration for stored rows.
   */
  it('keeps its keys stable', () => {
    expect(DRINK_TYPES.map((type) => type.key)).toEqual([
      'beer',
      'light_beer',
      'ipa',
      'tall_can',
      'wine',
      'shot',
      'well',
      'cocktail',
      'seltzer',
    ]);
  });

  it('gives every preset a non-empty example, so a button never ships blank', () => {
    for (const type of DRINK_TYPES) {
      expect(type.examples.trim().length, type.key).toBeGreaterThan(0);
    }
  });

  it('measures a well drink as one pour, same as a shot', () => {
    // 44ml is a hair under a true 1.5oz pour, so this lands at 0.992 and
    // displays as "1 std" — the same tolerance the shot preset is held to.
    const well = resolveStandardDrinks('well');
    expect(well).toBeCloseTo(1, 1);
    // The two are the same pour by definition; drift between them is a bug.
    expect(well).toBe(resolveStandardDrinks('shot'));
  });

  it('keeps a craft cocktail measurably bigger than a well drink', () => {
    expect(resolveStandardDrinks('cocktail')!).toBeGreaterThan(resolveStandardDrinks('well')!);
  });
});

describe('resolveStandardDrinks', () => {
  it('resolves every preset to a positive value', () => {
    for (const type of DRINK_TYPES) {
      const sd = resolveStandardDrinks(type.key);
      expect(sd, type.key).not.toBeNull();
      expect(sd!, type.key).toBeGreaterThan(0);
    }
  });

  it('ignores volume and ABV overrides for presets', () => {
    expect(resolveStandardDrinks('beer', 9999, 0.99)).toBeCloseTo(1, 2);
  });

  it('uses volume and ABV for custom drinks', () => {
    expect(resolveStandardDrinks('custom', 355, 0.05)).toBeCloseTo(1, 2);
  });

  it('rejects custom drinks with missing or unusable measurements', () => {
    expect(resolveStandardDrinks('custom')).toBeNull();
    expect(resolveStandardDrinks('custom', 355, null)).toBeNull();
    expect(resolveStandardDrinks('custom', 0, 0.05)).toBeNull();
  });

  it('rejects unknown kinds', () => {
    expect(resolveStandardDrinks('moonshine')).toBeNull();
  });
});

describe('estimateBac', () => {
  const male80 = { weightKg: 80, sex: 'male' as const };
  // One standard drink fully absorbed by an 80 kg male: 14 g / (80 kg * 1000 * 0.68) * 100.
  const FULL = 0.025735;
  const absorbedBy = (hours: number) => 1 - Math.exp(-ABSORPTION_RATE_PER_HOUR * hours);

  it('returns null without a body weight rather than guessing', () => {
    expect(estimateBac([drink()], { weightKg: null, sex: 'male' }, NOW)).toBeNull();
    expect(estimateBac([drink()], { weightKg: 0, sex: 'male' }, NOW)).toBeNull();
  });

  it('starts at zero: a drink takes time to absorb', () => {
    expect(estimateBac([drink()], male80, NOW)).toBe(0);
  });

  it('matches absorbed alcohol minus one hour of elimination', () => {
    const bac = estimateBac([drink({ consumedAt: NOW - HOUR })], male80, NOW)!;
    expect(bac).toBeCloseTo(FULL * absorbedBy(1) - ELIMINATION_RATE_PER_HOUR, 4);
  });

  it('eliminates at one rate for the whole body, not once per drink', () => {
    const one = estimateBac([drink({ consumedAt: NOW - HOUR })], male80, NOW)!;
    const three = estimateBac(
      [1, 2, 3].map(() => drink({ consumedAt: NOW - HOUR })),
      male80,
      NOW,
    )!;
    // Three drinks absorb three times as much, but only one hour of elimination comes off.
    expect(three).toBeCloseTo(3 * FULL * absorbedBy(1) - ELIMINATION_RATE_PER_HOUR, 4);
    expect(three - 3 * one).toBeCloseTo(2 * ELIMINATION_RATE_PER_HOUR, 4);
  });

  it('rises while absorbing, peaks, then falls', () => {
    const drinks = [drink()];
    const at = (minutes: number) => estimateBac(drinks, male80, NOW + minutes * 60_000)!;
    expect(at(10)).toBeLessThan(at(30));
    expect(at(120)).toBeLessThan(at(30));
  });

  it('gives a higher estimate at the same dose for a lower r', () => {
    const later = NOW + HOUR;
    const male = estimateBac([drink()], { weightKg: 70, sex: 'male' }, later)!;
    const female = estimateBac([drink()], { weightKg: 70, sex: 'female' }, later)!;
    expect(female).toBeGreaterThan(male);
    expect(widmarkR('unspecified')).toBeGreaterThan(widmarkR('female'));
  });

  it('clears a single drink completely after a few hours instead of going negative', () => {
    expect(estimateBac([drink({ consumedAt: NOW - 24 * HOUR })], male80, NOW)).toBe(0);
  });

  it('does not let an old, cleared drink cancel out a fresh one', () => {
    const later = NOW + HOUR;
    const fresh = estimateBac([drink()], male80, later)!;
    const withOld = estimateBac([drink({ consumedAt: NOW - 24 * HOUR }), drink()], male80, later)!;
    expect(withOld).toBeCloseTo(fresh, 6);
  });

  it('ignores drinks dated in the future', () => {
    expect(estimateBac([drink({ consumedAt: NOW + HOUR })], male80, NOW)).toBe(0);
  });

  it('is lower for a heavier body', () => {
    const later = NOW + HOUR;
    const light = estimateBac([drink()], { weightKg: 50, sex: 'male' }, later)!;
    const heavy = estimateBac([drink()], { weightKg: 100, sex: 'male' }, later)!;
    expect(light).toBeGreaterThan(heavy);
  });

  it('returns 0 for an empty log', () => {
    expect(estimateBac([], male80, NOW)).toBe(0);
  });
});

describe('distributionRatio', () => {
  it('falls back to the Widmark constant without height', () => {
    expect(distributionRatio({ weightKg: 80, sex: 'male' })).toBe(widmarkR('male'));
  });

  it('needs age for a male Watson estimate, but not for a female one', () => {
    expect(distributionRatio({ weightKg: 80, sex: 'male', heightCm: 180 })).toBe(widmarkR('male'));
    expect(distributionRatio({ weightKg: 65, sex: 'female', heightCm: 165 })).not.toBe(widmarkR('female'));
  });

  it('uses Watson body water when height and age are known', () => {
    // 2.447 - 0.09516*30 + 0.1074*180 + 0.3362*80 = 45.82 L; r = 45.82 / (0.8 * 80)
    const r = distributionRatio({ weightKg: 80, sex: 'male', heightCm: 180, ageYears: 30 });
    expect(r).toBeCloseTo(0.716, 3);
  });

  it('gives a shorter person at the same weight a lower ratio, so a higher estimate', () => {
    const tall = distributionRatio({ weightKg: 80, sex: 'male', heightCm: 190, ageYears: 30 });
    const short = distributionRatio({ weightKg: 80, sex: 'male', heightCm: 165, ageYears: 30 });
    expect(short).toBeLessThan(tall);
  });

  it('ignores an out-of-range height', () => {
    expect(distributionRatio({ weightKg: 80, sex: 'male', heightCm: 20, ageYears: 30 })).toBe(widmarkR('male'));
  });
});

describe('bacOutlook', () => {
  const male80 = { weightKg: 80, sex: 'male' as const };

  it('is null without a weight', () => {
    expect(bacOutlook([drink()], { weightKg: null, sex: 'male' }, NOW)).toBeNull();
  });

  it('reports a still-rising estimate and where it peaks right after a drink', () => {
    const outlook = bacOutlook([drink({ consumedAt: NOW - 5 * 60_000 })], male80, NOW)!;
    expect(outlook.rising).toBe(true);
    expect(outlook.peak).toBeGreaterThan(outlook.bac);
    expect(outlook.peakAt).toBeGreaterThan(NOW);
    expect(outlook.zeroAt).toBeGreaterThan(outlook.peakAt);
  });

  it('is not rising once the drink is absorbed', () => {
    const outlook = bacOutlook([drink({ consumedAt: NOW - 90 * 60_000 })], male80, NOW)!;
    expect(outlook.rising).toBe(false);
  });

  it('reaches zero now for an empty log', () => {
    expect(bacOutlook([], male80, NOW)!.zeroAt).toBe(NOW);
  });
});

describe('bacSampleTimes', () => {
  it('always includes the domain bounds', () => {
    const times = bacSampleTimes([], NOW, NOW + 3 * HOUR);
    expect(times[0]).toBe(NOW);
    expect(times[times.length - 1]).toBe(NOW + 3 * HOUR);
  });

  it('is sorted ascending', () => {
    const times = bacSampleTimes([drink({ consumedAt: NOW + HOUR })], NOW, NOW + 2 * HOUR);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it('produces roughly sampleCount evenly spaced points with no drinks', () => {
    const times = bacSampleTimes([], NOW, NOW + 6 * HOUR, 60);
    expect(times).toHaveLength(61);
  });

  it("includes a drink's exact instant and the instant before it", () => {
    const at = NOW + HOUR;
    const times = bacSampleTimes([drink({ consumedAt: at })], NOW, NOW + 2 * HOUR);
    expect(times).toContain(at);
    expect(times).toContain(at - 1);
  });

  it('excludes a drink outside the window', () => {
    const times = bacSampleTimes([drink({ consumedAt: NOW - HOUR })], NOW, NOW + HOUR);
    expect(times).not.toContain(NOW - HOUR);
    expect(times).not.toContain(NOW - HOUR - 1);
  });
});

describe('peakBac', () => {
  const male80 = { weightKg: 80, sex: 'male' as const };

  it('returns null with no weight, same as estimateBac', () => {
    expect(peakBac([drink()], { weightKg: null, sex: 'male' }, NOW - HOUR, NOW + HOUR)).toBeNull();
  });

  it('is 0 for a weighted member with no drinks in range', () => {
    expect(peakBac([], male80, NOW - HOUR, NOW + HOUR)).toBe(0);
  });

  it('finds a peak after the drink that has since decayed', () => {
    const drinks = [drink()];
    const peak = peakBac(drinks, male80, NOW - HOUR, NOW + 3 * HOUR)!;
    expect(peak).toBeGreaterThan(estimateBac(drinks, male80, NOW + 3 * HOUR)!);
    expect(peak).toBeGreaterThan(estimateBac(drinks, male80, NOW + 15 * 60_000)!);
    expect(peak).toBeGreaterThanOrEqual(estimateBac(drinks, male80, NOW + 35 * 60_000)! - 1e-9);
  });

  it('finds the higher of two separate peaks', () => {
    const drinks = [
      drink({ consumedAt: NOW, standardDrinks: 1 }),
      drink({ consumedAt: NOW + 3 * HOUR, standardDrinks: 3 }),
    ];
    const first = peakBac(drinks, male80, NOW, NOW + 2 * HOUR)!;
    const whole = peakBac(drinks, male80, NOW, NOW + 6 * HOUR)!;
    expect(whole).toBeGreaterThan(first);
  });
});

describe('hoursUntilSober', () => {
  it('divides the estimate by the elimination rate', () => {
    expect(hoursUntilSober(0.03)).toBeCloseTo(2, 6);
  });

  it('is zero at or below zero', () => {
    expect(hoursUntilSober(0)).toBe(0);
    expect(hoursUntilSober(-0.01)).toBe(0);
  });
});

describe('pace', () => {
  it('counts only drinks inside the window', () => {
    const drinks = [
      drink({ consumedAt: NOW - 10 * 60_000 }),
      drink({ consumedAt: NOW - 30 * 60_000 }),
      drink({ consumedAt: NOW - 3 * HOUR }),
    ];
    expect(pace(drinks, NOW, 60)).toBeCloseTo(2, 6);
  });

  it('normalises a half-hour window to a per-hour rate', () => {
    const drinks = [drink({ consumedAt: NOW - 10 * 60_000 })];
    expect(pace(drinks, NOW, 30)).toBeCloseTo(2, 6);
  });

  it('is zero with no recent drinks', () => {
    expect(pace([drink({ consumedAt: NOW - 5 * HOUR })], NOW, 60)).toBe(0);
  });
});

describe('totalStandardDrinks', () => {
  it('sums fractional standard drinks', () => {
    expect(totalStandardDrinks([drink({ standardDrinks: 0.5 }), drink({ standardDrinks: 1.5 })]))
      .toBeCloseTo(2, 6);
  });
});

describe('bacBand', () => {
  it('bands estimates without implying fitness to drive', () => {
    expect(bacBand(null)).toBe('none');
    expect(bacBand(0)).toBe('none');
    expect(bacBand(0.02)).toBe('low');
    expect(bacBand(0.05)).toBe('moderate');
    expect(bacBand(0.1)).toBe('high');
    expect(bacBand(0.2)).toBe('very_high');
  });
});
