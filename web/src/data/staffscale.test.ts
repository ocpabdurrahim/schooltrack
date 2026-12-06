import { describe, expect, it } from 'vitest';
import {
  basicAfter,
  canonicalScale,
  cleanIndexNo,
  effectiveScale,
  formatScale,
  incrementsTo,
  ladder,
  nextRung,
  parseGrade,
  parseScale,
  payLine,
} from './staffscale';

/**
 * The SAME cases exist in android/.../data/StaffScaleTest.kt. If the two ever
 * disagree, a teacher's basic reads differently on the phone from the desk,
 * and one of the two is telling somebody the wrong wage.
 *
 * The figures here are a published government pay scale, not anybody's
 * record: a scale starting at 16,000 with a ceiling of 38,640.
 */

describe('the rung', () => {
  it('is five per cent, rounded UP to the next ten', () => {
    expect(nextRung(16000)).toBe(16800);   // 5% is exactly 800, so no rounding
    expect(nextRung(17640)).toBe(18530);   // 18,522 rounded up
    expect(nextRung(23680)).toBe(24870);   // 24,864 rounded up
  });

  it('does not bump a figure that is already a clean multiple of ten', () => {
    // 16,000 + 5% = 16,800 exactly. Rounding up must leave it alone rather
    // than push it to 16,810 -- the floating-point trap this avoids.
    expect(nextRung(16000)).toBe(16800);
    expect(nextRung(8000)).toBe(8400);
  });

  it('is nothing at all for nothing at all', () => {
    expect(nextRung(0)).toBe(0);
    expect(nextRung(-100)).toBe(0);
  });
});

describe('the ladder, against this school\u2019s own payroll', () => {
  // The anchor. A record of "16,000 scale, 9 increments" was accepted as
  // correct against the real salary sheet, and the basic on it is 24,870.
  it('reaches 24,870 at the ninth rung from 16,000', () => {
    expect(basicAfter(16000, 9)).toBe(24870);
  });

  it('climbs the published rungs on the way', () => {
    expect(ladder(16000, 38640)).toEqual([
      16000, 16800, 17640, 18530, 19460, 20440, 21470, 22550, 23680, 24870,
      26120, 27430, 28810, 30260, 31780, 33370, 35040, 36800, 38640,
    ]);
  });

  // The second anchor, independent of the first: the eighteenth rung is the
  // published ceiling of the scale, exactly.
  it('lands on the ceiling of 38,640 at the eighteenth rung, to the taka', () => {
    expect(basicAfter(16000, 18)).toBe(38640);
    expect(ladder(16000, 38640)).toHaveLength(19);   // the start plus 18 rungs
  });

  it('neither nearest-ten nor rounding down would reach either figure', () => {
    // Guarding the rule itself: if somebody "simplifies" nextRung to
    // Math.round, this test is what fails rather than a payslip.
    expect(basicAfter(16000, 9)).not.toBe(24820);    // nearest ten
    expect(basicAfter(16000, 9)).not.toBe(24800);    // rounded down
  });
});

describe('the ceiling stops the climb', () => {
  it('holds at the top however many years are served', () => {
    expect(basicAfter(16000, 18, 38640)).toBe(38640);
    expect(basicAfter(16000, 25, 38640)).toBe(38640);
    expect(basicAfter(16000, 400, 38640)).toBe(38640);
  });

  it('is ignored when there is not one, because plenty of records have none', () => {
    expect(basicAfter(16000, 1, 0)).toBe(16800);
  });

  it('never climbs past it even on the first rung', () => {
    expect(basicAfter(16000, 1, 16200)).toBe(16200);
  });
});

describe('no increments', () => {
  it('leaves the starting basic alone', () => {
    expect(basicAfter(16000, 0)).toBe(16000);
    expect(basicAfter(16000, -3)).toBe(16000);
  });

  it('is nothing when there is no scale either', () => {
    expect(basicAfter(0, 9)).toBe(0);
  });
});

describe('counting increments backwards from a basic', () => {
  it('reads the increment count off a scale and a basic', () => {
    expect(incrementsTo(16000, 24870)).toBe(9);
    expect(incrementsTo(16000, 16000)).toBe(0);
    expect(incrementsTo(16000, 16800)).toBe(1);
    expect(incrementsTo(16000, 38640, 38640)).toBe(18);
  });

  it('refuses a figure that is not on the ladder, which is how a typo shows', () => {
    // 17,680 was a real transcription error for a basic. It is not a rung.
    expect(incrementsTo(16000, 17680)).toBeNull();
    expect(incrementsTo(16000, 24871)).toBeNull();
    expect(incrementsTo(16000, 20000)).toBeNull();
  });

  it('refuses a basic below the start of the scale', () => {
    expect(incrementsTo(16000, 15000)).toBeNull();
  });

  it('refuses nonsense rather than guessing', () => {
    expect(incrementsTo(0, 24870)).toBeNull();
    expect(incrementsTo(16000, 0)).toBeNull();
  });
});

describe('a scale as somebody wrote it down', () => {
  it('reads a plain hyphenated scale', () => {
    expect(parseScale('16000-38640')).toEqual({ start: 16000, ceiling: 38640 });
  });

  it('reads one with commas, spaces and a taka sign', () => {
    expect(parseScale(' \u09F3 16,000 - 38,640 ')).toEqual({ start: 16000, ceiling: 38640 });
  });

  it('reads an en dash, because a word processor makes one out of a hyphen', () => {
    expect(parseScale('16000\u201338640')).toEqual({ start: 16000, ceiling: 38640 });
    expect(parseScale('16000\u201438640')).toEqual({ start: 16000, ceiling: 38640 });
  });

  it('reads "16000 to 38640"', () => {
    expect(parseScale('16000 to 38640')).toEqual({ start: 16000, ceiling: 38640 });
  });

  it('accepts a bare starting figure, with no ceiling', () => {
    expect(parseScale('16000')).toEqual({ start: 16000, ceiling: 0 });
  });

  it('is null for nothing, so an empty box is not a scale of zero', () => {
    expect(parseScale('')).toBeNull();
    expect(parseScale('   ')).toBeNull();
    expect(parseScale('abc')).toBeNull();
  });

  it('refuses a scale written backwards', () => {
    expect(parseScale('38640-16000')).toBeNull();
  });
});

describe('a scale back into words', () => {
  it('separates the thousands', () => {
    expect(formatScale({ start: 16000, ceiling: 38640 })).toBe('16,000 - 38,640');
  });

  it('shows only the start when there is no ceiling', () => {
    expect(formatScale({ start: 16000, ceiling: 0 })).toBe('16,000');
  });

  it('is empty for nothing, not "0"', () => {
    expect(formatScale(null)).toBe('');
    expect(formatScale({ start: 0, ceiling: 0 })).toBe('');
  });
});

describe('a scale, stored in one form', () => {
  it('turns everything that means the same scale into the same string', () => {
    for (const written of [
      '16000-38640', '16,000 - 38,640', '16000–38640', ' ৳ 16,000 – 38,640 ',
      '16000 to 38640',
    ]) {
      expect(canonicalScale(written)).toBe('16000-38640');
    }
  });

  it('keeps a bare starting figure bare', () => {
    expect(canonicalScale('16,000')).toBe('16000');
  });

  it('leaves text that is not a scale exactly as typed, note and all', () => {
    // a save must not eat what somebody wrote in the box
    expect(canonicalScale('to be confirmed')).toBe('to be confirmed');
    expect(canonicalScale('  ask the head  ')).toBe('ask the head');
    expect(canonicalScale('')).toBe('');
    expect(canonicalScale(undefined)).toBe('');
  });

  it('keeps a backwards scale as typed rather than silently swapping it', () => {
    expect(canonicalScale('38640-16000')).toBe('38640-16000');
  });
});

describe('a pay grade', () => {
  it('reads the number, with or without the word', () => {
    expect(parseGrade('10')).toBe(10);
    expect(parseGrade('Grade 10')).toBe(10);
    expect(parseGrade(10)).toBe(10);
    expect(parseGrade(' grade-1 ')).toBe(1);
  });

  it('knows the grades stop at twenty', () => {
    expect(parseGrade(20)).toBe(20);
    expect(parseGrade(21)).toBeNull();
    expect(parseGrade(0)).toBeNull();
    expect(parseGrade(-5)).toBe(5);     // the minus is not a grade, the 5 is
  });

  it('is null for an empty box', () => {
    expect(parseGrade('')).toBeNull();
    expect(parseGrade(null)).toBeNull();
    expect(parseGrade(undefined)).toBeNull();
  });
});

describe('an index number', () => {
  it('folds case and takes the spaces out, so one index is one string', () => {
    expect(cleanIndexNo(' n9000001 ')).toBe('N9000001');
    expect(cleanIndexNo('N 900 0001')).toBe('N9000001');
  });

  it('leaves an empty one empty', () => {
    expect(cleanIndexNo('')).toBe('');
    expect(cleanIndexNo('   ')).toBe('');
  });
});

describe('which of the two scales counts', () => {
  it('prefers the scale they are on now', () => {
    expect(effectiveScale('22000-53060', '16000-38640'))
      .toEqual({ start: 22000, ceiling: 53060 });
  });

  it('falls back to the joining scale, which is the usual case', () => {
    expect(effectiveScale('', '16000-38640')).toEqual({ start: 16000, ceiling: 38640 });
    expect(effectiveScale(null, '16000-38640')).toEqual({ start: 16000, ceiling: 38640 });
    expect(effectiveScale(undefined, '16000')).toEqual({ start: 16000, ceiling: 0 });
  });

  it('falls back when the current scale is unreadable rather than giving up', () => {
    expect(effectiveScale('n/a', '16000-38640')).toEqual({ start: 16000, ceiling: 38640 });
  });

  it('is null when the record has neither', () => {
    expect(effectiveScale('', '')).toBeNull();
    expect(effectiveScale(null, null)).toBeNull();
  });
});

describe('the one-line summary on the staff list', () => {
  it('reads the whole salary off the record', () => {
    expect(payLine({ payGrade: 10, payScale: '16000-38640', increments: 9 }))
      .toBe('Grade 10  \u00b7  16,000 scale  \u00b7  9 increments  \u00b7  basic 24,870');
  });

  it('says "1 increment", not "1 increments"', () => {
    expect(payLine({ payGrade: 10, payScale: '16000', increments: 1 }))
      .toBe('Grade 10  \u00b7  16,000 scale  \u00b7  1 increment  \u00b7  basic 16,800');
  });

  // The bug this guards: the form fell back to the joining scale and the list
  // did not, so one record read "basic 24,870" while being typed and showed no
  // basic at all the moment it was saved.
  it('uses the joining scale when that is the only one filled in', () => {
    expect(payLine({ payGrade: 10, joinScale: '16000-38640', increments: 9 }))
      .toBe('Grade 10  ·  16,000 scale  ·  9 increments  ·  basic 24,870');
  });

  it('prefers the scale they are on now over the one they joined on', () => {
    expect(payLine({ payScale: '22000-53060', joinScale: '16000-38640', increments: 0 }))
      .toBe('22,000 scale  ·  basic 22,000');
  });

  it('leaves out what the record does not say', () => {
    expect(payLine({ payGrade: 10 })).toBe('Grade 10');
    expect(payLine({ payScale: '16000' })).toBe('16,000 scale  \u00b7  basic 16,000');
    expect(payLine({})).toBe('');
  });

  it('is empty for a record with nothing on it, not a row of separators', () => {
    expect(payLine({ payGrade: null, payScale: null, increments: null })).toBe('');
    expect(payLine({ payGrade: '', payScale: '', increments: 0 })).toBe('');
  });
});
