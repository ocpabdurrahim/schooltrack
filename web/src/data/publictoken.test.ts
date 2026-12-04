import { describe, expect, it } from 'vitest';
import {
  canonCode,
  canonDate,
  inputCandidates,
  resultToken,
  storedSecrets,
} from './publictoken';

const SCHOOL = 'matkhola';
const base = { schoolId: SCHOOL, examId: 'annual', classId: 'class-9-a', rollNo: 7 };

describe('canonCode', () => {
  it('folds away the punctuation a registration number is written with', () => {
    expect(canonCode('2026-1234')).toBe('20261234');
    expect(canonCode('2026 1234')).toBe('20261234');
    expect(canonCode(' 2026/1234 ')).toBe('20261234');
    expect(canonCode('REG-2026-1234')).toBe('reg20261234');
  });

  it('is empty for nothing at all, which is how a missing one is spotted', () => {
    expect(canonCode('')).toBe('');
    expect(canonCode(null)).toBe('');
    expect(canonCode(undefined)).toBe('');
    expect(canonCode('---')).toBe('');
  });
});

describe('canonDate', () => {
  it('reads the stored spelling and the typed one as the SAME day', () => {
    expect(canonDate('2012-03-05')).toBe('2012-03-05');
    expect(canonDate('05-03-2012')).toBe('2012-03-05');
    expect(canonDate('05/03/2012')).toBe('2012-03-05');
    expect(canonDate('5/3/2012')).toBe('2012-03-05');
    expect(canonDate('5.3.2012')).toBe('2012-03-05');
    expect(canonDate('  2012/3/5  ')).toBe('2012-03-05');
  });

  it('REFUSES a day that does not exist, however reasonable the parts look', () => {
    expect(canonDate('2012-02-31')).toBeNull();
    expect(canonDate('31-02-2012')).toBeNull();
    expect(canonDate('2013-02-29')).toBeNull();
    expect(canonDate('2012-13-01')).toBeNull();
    expect(canonDate('2012-00-10')).toBeNull();
  });

  it('keeps a real leap day', () => {
    expect(canonDate('2012-02-29')).toBe('2012-02-29');
    expect(canonDate('29/02/2012')).toBe('2012-02-29');
  });

  it('refuses a two-digit year rather than guessing the century', () => {
    expect(canonDate('05-03-12')).toBeNull();
  });

  it('is null for anything that is not a date', () => {
    expect(canonDate('2026-1234')).toBeNull();
    expect(canonDate('hello')).toBeNull();
    expect(canonDate('')).toBeNull();
    expect(canonDate(null)).toBeNull();
  });
});

describe('storedSecrets', () => {
  it('offers a date and a code, each tagged', () => {
    expect(storedSecrets({ dob: '2012-03-05', regNo: '2026-1234' }))
      .toEqual(['d:2012-03-05', 'r:20261234']);
  });

  it('gives just the one a student actually has', () => {
    expect(storedSecrets({ dob: '2012-03-05' })).toEqual(['d:2012-03-05']);
    expect(storedSecrets({ regNo: '2026-1234' })).toEqual(['r:20261234']);
  });

  it('gives NOTHING for a student with neither, so they cannot be published', () => {
    expect(storedSecrets({})).toEqual([]);
    expect(storedSecrets({ dob: '', regNo: '' })).toEqual([]);
    expect(storedSecrets({ dob: 'not a date', regNo: '  ' })).toEqual([]);
  });

  it('TAGS the two apart, so a number cannot answer for a birth date', () => {
    // Without the d:/r: tags these two would canonicalise to the same text
    // and hash to the same address -- one child's result answering to
    // another child's number.
    const byDate = storedSecrets({ dob: '2012-03-05' })[0];
    const byCode = storedSecrets({ regNo: '20120305' })[0];
    expect(byDate).not.toBe(byCode);
  });
});

describe('inputCandidates', () => {
  it('reads a typed date as both a date and a code, date first', () => {
    expect(inputCandidates('5/3/2012')).toEqual(['d:2012-03-05', 'r:532012']);
  });

  it('reads a registration number as a code alone', () => {
    expect(inputCandidates('2026-1234')).toEqual(['r:20261234']);
  });

  it('offers nothing for an empty box, so no pointless lookup is made', () => {
    expect(inputCandidates('')).toEqual([]);
    expect(inputCandidates('  ')).toEqual([]);
  });

  it('MATCHES what was stored, whichever way the parent writes it', async () => {
    // The whole feature rests on this: the admin stored one spelling, the
    // parent types another, and the two must reach the same address.
    const stored = storedSecrets({ dob: '2012-03-05' })[0];
    for (const typed of ['2012-03-05', '05-03-2012', '5/3/2012', '5.3.2012']) {
      expect(inputCandidates(typed)).toContain(stored);
    }
  });
});

describe('resultToken', () => {
  it('is the same every time for the same child', async () => {
    const a = await resultToken({ ...base, secret: 'd:2012-03-05' });
    const b = await resultToken({ ...base, secret: 'd:2012-03-05' });
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });

  it('changes if ANY part changes', async () => {
    const mine = await resultToken({ ...base, secret: 'd:2012-03-05' });
    const others = await Promise.all([
      resultToken({ ...base, schoolId: 'elsewhere', secret: 'd:2012-03-05' }),
      resultToken({ ...base, examId: 'half-year', secret: 'd:2012-03-05' }),
      resultToken({ ...base, classId: 'class-10-a', secret: 'd:2012-03-05' }),
      resultToken({ ...base, rollNo: 8, secret: 'd:2012-03-05' }),
      resultToken({ ...base, secret: 'd:2012-03-06' }),
    ]);
    for (const other of others) expect(other).not.toBe(mine);
    expect(new Set(others).size).toBe(others.length);
  });

  it('cannot be confused by where one part ends and the next begins', async () => {
    // Joined without a separator, roll 12 in class "...a3" and roll 2 in
    // class "...a31" would be one address.
    const one = await resultToken({ ...base, classId: 'c3', rollNo: 12, secret: 's' });
    const two = await resultToken({ ...base, classId: 'c31', rollNo: 2, secret: 's' });
    expect(one).not.toBe(two);
  });

  it('gives nothing away about the birth date it was made from', async () => {
    const token = await resultToken({ ...base, secret: 'd:2012-03-05' });
    expect(token).not.toContain('2012');
    expect(token).not.toContain('matkhola');
  });
});
