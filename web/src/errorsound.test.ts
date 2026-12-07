import { describe, expect, it } from 'vitest';
import { shouldSound } from './errorsound';

// The sound itself -- the notes and the playing -- belongs to data/sounds.ts
// and data/play.ts and is tested there. What is this file's own is the
// decision of WHEN, which is all that is tested here.

describe('shouldSound', () => {
  it('says nothing when there is no refusal', () => {
    expect(shouldSound('', '')).toBe(false);
  });

  it('sounds a refusal that has just appeared', () => {
    expect(shouldSound('', 'That mark is more than the paper is out of.')).toBe(true);
  });

  it('does not sound the same refusal twice', () => {
    const same = 'No roll 14 in Class 9 A.';
    expect(shouldSound(same, same)).toBe(false);
  });

  it('sounds a DIFFERENT refusal straight after one, because it is news', () => {
    expect(shouldSound('No roll 14 in Class 9 A.', 'That exam is published.')).toBe(true);
  });

  it('says nothing when a refusal is cleared', () => {
    expect(shouldSound('No roll 14 in Class 9 A.', '')).toBe(false);
  });

  it('sounds the same refusal again once it has been cleared in between', () => {
    expect(shouldSound('', 'No roll 14 in Class 9 A.')).toBe(true);
  });

  it('treats a message of nothing but spaces as no refusal at all', () => {
    expect(shouldSound('', '   ')).toBe(false);
  });
});
