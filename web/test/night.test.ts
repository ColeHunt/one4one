import { describe, expect, it } from 'vitest';
import { nightStart, nightsOf } from '../src/lib/night.js';

const at = (day: number, hour: number, minute = 0) => new Date(2026, 6, day, hour, minute).getTime();

describe('nightStart', () => {
  it('starts the night at 6 AM the same day for an evening drink', () => {
    expect(nightStart(at(10, 21))).toBe(at(10, 6));
  });

  it('keeps a 1 AM drink in the night before', () => {
    expect(nightStart(at(11, 1))).toBe(at(10, 6));
  });

  it('starts a new night exactly at 6 AM', () => {
    expect(nightStart(at(11, 5, 59))).toBe(at(10, 6));
    expect(nightStart(at(11, 6))).toBe(at(11, 6));
  });
});

describe('nightsOf', () => {
  it('lists each night once, oldest first', () => {
    expect(nightsOf([at(11, 22), at(10, 23), at(11, 2), at(12, 0, 30)])).toEqual([at(10, 6), at(11, 6)]);
  });
});
