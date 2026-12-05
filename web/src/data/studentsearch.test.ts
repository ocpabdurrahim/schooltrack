import { describe, expect, it } from 'vitest';
import { matchesStudent, searchNeedle } from './studentsearch';

/**
 * The SAME cases exist in android/.../data/StudentSearchTest.kt. If the two
 * ever disagree, the office gets a different answer on the phone from the one
 * on the desk, which is worse than either answer being wrong.
 */
const stu = (
  studentId: string,
  fullName: string,
  rollNo: number | string | null,
  regNo?: string | null,
) => ({ studentId, fullName, rollNo, regNo });

// A section shaped like the one that broke: dense, consecutive registration
// numbers, all sharing most of their digits. Invented, like every name here.
const classNine = [
  stu('s1', 'Mitu Akter', 1, '900001'),
  stu('s2', 'Rony Das', 10, '900010'),
  stu('s3', 'Sabbir Ahmed', 7, '900002'),
  stu('s4', 'Tahmina Begum', 12, '900003'),
  stu('s5', 'Kamal Uddin', 2, null),   // a child with no regNo yet
];

const found = (needle: string) =>
  classNine.filter((s) => matchesStudent(s, searchNeedle(needle))).map((s) => s.fullName);

describe('searchNeedle', () => {
  it('trims and folds, so a stray space or a capital does not lose the student', () => {
    expect(searchNeedle('  Mitu  ')).toBe('mitu');
    expect(searchNeedle('R-1001')).toBe('r-1001');
    expect(searchNeedle('')).toBe('');
  });
});

describe('a roll number finds one child, not the whole section', () => {
  // The bug, in one test: every registration number here contains a "1".
  it('does not drag in everyone whose registration number contains the digit', () => {
    expect(found('1')).toEqual(['Mitu Akter']);
    expect(found('2')).toEqual(['Kamal Uddin']);
    expect(found('7')).toEqual(['Sabbir Ahmed']);
    expect(found('12')).toEqual(['Tahmina Begum']);
  });

  it('finds nothing for a roll nobody has', () => {
    expect(found('99')).toEqual([]);
  });

  it('matches a roll stored as a string just the same', () => {
    expect(matchesStudent(stu('x', 'Someone', '14'), '14')).toBe(true);
  });
});

describe('a registration number must be given in full', () => {
  it('finds the one child when the whole number is typed', () => {
    expect(found('900001')).toEqual(['Mitu Akter']);
    expect(found('900010')).toEqual(['Rony Das']);
  });

  it('does not match on part of it, which is what swamped the search', () => {
    expect(found('900')).toEqual([]);
    expect(found('9000')).toEqual([]);
    expect(found('001')).toEqual([]);
  });

  it('ignores surrounding space and case', () => {
    expect(matchesStudent(stu('x', 'Someone', 3, 'R-1001'), searchNeedle(' r-1001 '))).toBe(true);
  });

  it('never matches a student who has no registration number', () => {
    expect(matchesStudent(stu('x', 'Someone', 3, null), '')).toBe(true);   // empty box: everybody
    expect(matchesStudent(stu('x', 'Someone', 3, null), 'anything')).toBe(false);
    expect(matchesStudent(stu('x', 'Someone', 3, ''), 'anything')).toBe(false);
  });
});

describe('a name is matched loosely, because that is how names are searched', () => {
  it('matches part of a name, anywhere in it', () => {
    expect(found('mitu')).toEqual(['Mitu Akter']);        // the start
    expect(found('begum')).toEqual(['Tahmina Begum']);    // the end
    expect(found('bbir')).toEqual(['Sabbir Ahmed']);      // the middle
  });

  it('matches more than one child when the fragment is shared', () => {
    const two = [stu('a', 'Sabbir Ahmed', 1), stu('b', 'Ahmed Uddin', 2)];
    expect(two.filter((s) => matchesStudent(s, 'ahmed'))).toHaveLength(2);
  });

  it('ignores case', () => {
    expect(found('MITU')).toEqual(['Mitu Akter']);
  });
});

describe('the student id', () => {
  it('matches exactly', () => {
    expect(matchesStudent(stu('abc900', 'Someone', 5), 'abc900')).toBe(true);
  });

  it('does not match on part of it', () => {
    expect(matchesStudent(stu('abc900', 'Someone', 5), 'abc')).toBe(false);
  });
});

describe('an empty box', () => {
  it('matches everybody, so the list is simply the section', () => {
    expect(found('')).toHaveLength(classNine.length);
    expect(found('   ')).toHaveLength(classNine.length);
  });
});

describe('a record missing fields costs that record, not the search', () => {
  it('does not throw on a student with no name', () => {
    const noName = { studentId: 'x', rollNo: 4 } as { studentId: string; rollNo: number };
    expect(() => matchesStudent(noName, 'anything')).not.toThrow();
    expect(matchesStudent(noName, 'anything')).toBe(false);
    expect(matchesStudent(noName, '4')).toBe(true);
  });

  it('does not match the word "undefined" against a missing roll', () => {
    expect(matchesStudent({ studentId: 'x', fullName: 'Someone' }, 'undefined')).toBe(false);
  });
});
