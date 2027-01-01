import { describe, expect, it } from 'vitest';
import type { Subject } from './exams';
import type { ResultRow } from './exams';
import { gradeForSubject } from './grading';
import {
  blankTyped, examEntryLockReason, markFieldError, numOrNull, overMax, papersFor, partsAndTotal, typedFrom,
} from './markentry';

/**
 * The SAME cases exist in android/.../data/MarkEntryDataTest.kt. A mark typed
 * on a phone and the same mark typed in a browser must be stored identically.
 */

const whole: Subject = {
  subjectId: 'ENG1', subjectName: 'English First Paper', classNames: ['Class 9'],
  fullMarks: 100, isOptional: false, sortOrder: 1,
};

const parted: Subject = {
  ...whole,
  subjectId: 'MATH',
  subjectName: 'Mathematics',
  fullMarks: 100,
  components: [{ name: 'CQ', max: 70, pass: 23 }, { name: 'MCQ', max: 30, pass: 10 }],
};

describe('numOrNull', () => {
  it('reads a number, however it was typed', () => {
    expect(numOrNull('12')).toBe(12);
    expect(numOrNull('  12  ')).toBe(12);
    expect(numOrNull('12.5')).toBe(12.5);
    expect(numOrNull('0')).toBe(0);
  });

  it('is null for a box that holds nothing, and for one that holds nonsense', () => {
    expect(numOrNull('')).toBeNull();
    expect(numOrNull('   ')).toBeNull();
    expect(numOrNull('ab')).toBeNull();
    // a zero is a real mark and must never be read as "not entered"
    expect(numOrNull('0')).not.toBeNull();
  });
});

describe('partsAndTotal', () => {
  it('stores no parts at all for a paper marked as one mark', () => {
    expect(partsAndTotal(whole, { ...blankTyped(), marks: '71' }))
      .toEqual({ parts: null, marks: 71 });
  });

  it('adds the parts up', () => {
    const got = partsAndTotal(parted, { ...blankTyped(), parts: { CQ: '55', MCQ: '22' } });
    expect(got).toEqual({ parts: { CQ: 55, MCQ: 22 }, marks: 77 });
  });

  it('keeps the total null while a part is blank', () => {
    const got = partsAndTotal(parted, { ...blankTyped(), parts: { CQ: '55', MCQ: '' } });
    expect(got).toEqual({ parts: { CQ: 55, MCQ: null }, marks: null });
  });

  it('ignores a box the subject has no component for', () => {
    const got = partsAndTotal(parted, {
      ...blankTyped(), parts: { CQ: '55', MCQ: '22', PRACTICAL: '20' },
    });
    expect(got.parts).toEqual({ CQ: 55, MCQ: 22 });
    expect(got.marks).toBe(77);
  });

  it('counts a zero as a mark, not as a blank', () => {
    const got = partsAndTotal(parted, { ...blankTyped(), parts: { CQ: '40', MCQ: '0' } });
    expect(got.marks).toBe(40);
  });
});

describe('typedFrom', () => {
  it('puts the stored numbers back in the boxes', () => {
    expect(typedFrom(77, { CQ: 55, MCQ: 22 }, false))
      .toEqual({ marks: '77', parts: { CQ: '55', MCQ: '22' }, absent: false });
  });

  it('leaves a box empty where nothing was stored', () => {
    expect(typedFrom(null, { CQ: 55, MCQ: null }, true))
      .toEqual({ marks: '', parts: { CQ: '55', MCQ: '' }, absent: true });
    expect(typedFrom(undefined, null, false)).toEqual({ marks: '', parts: {}, absent: false });
  });
});

describe('overMax', () => {
  it('catches a part typed above what that part is out of', () => {
    expect(overMax(parted, { ...blankTyped(), parts: { CQ: '55', MCQ: '31' } })).toBe(true);
    expect(overMax(parted, { ...blankTyped(), parts: { CQ: '70', MCQ: '30' } })).toBe(false);
  });

  it('catches a whole paper typed above its full marks', () => {
    expect(overMax(whole, { ...blankTyped(), marks: '101' })).toBe(true);
    expect(overMax(whole, { ...blankTyped(), marks: '100' })).toBe(false);
  });

  it('catches negative and malformed marks, while ignoring disabled absent rows', () => {
    expect(overMax(whole, { ...blankTyped(), marks: '-1' })).toBe(true);
    expect(overMax(whole, { ...blankTyped(), marks: 'abc' })).toBe(true);
    expect(overMax(whole, { ...blankTyped(), marks: '150', absent: true })).toBe(false);
    expect(markFieldError(70, '71')).toBe('Max 70');
    expect(markFieldError(70, '-2')).toBe('Mark cannot be negative');
    expect(markFieldError(70, '')).toBeNull();
    expect(markFieldError(70, '55')).toBeNull();
    expect(numOrNull('৮৫.৫')).toBe(85.5);
    expect(markFieldError(70, '৫৫')).toBeNull();
    expect(markFieldError(70, '৭১')).toBe('Max 70');
  });
});

describe('examEntryLockReason', () => {
  it('locks published exams and past-session exams, while leaving current drafts open', () => {
    expect(examEntryLockReason({ published: true, examYear: '2027' }, '2027')).toBe('published');
    expect(examEntryLockReason({ published: false, examYear: '2026' }, '2027')).toBe('past_session');
    expect(examEntryLockReason({ published: false, examYear: '2027' }, '2027')).toBeNull();
  });
});

describe('papersFor', () => {
  const optional: Subject = {
    ...whole, subjectId: 'AGRI', subjectName: 'Agriculture', isOptional: true, sortOrder: 3,
  };
  const students = [
    { studentId: 's1', className: 'Class 9', optionalSubjectId: 'AGRI' },
    { studentId: 's2', className: 'Class 9', optionalSubjectId: 'HECO' },
  ];
  const row = (studentId: string, subjectId: string, extra: Partial<ResultRow> = {}) => ({
    examId: 'e1', studentId, subjectId, subjectName: subjectId,
    marks: null, absent: false, ...extra,
  }) as ResultRow;

  it('gives one paper per subject, in the order it was handed', () => {
    const got = papersFor([parted, whole], students, []);
    expect(got.map((p) => p.subject.subjectId)).toEqual(['MATH', 'ENG1']);
  });

  it('counts only the students who sit the paper', () => {
    // The whole point of the table: a 4th subject is two students' paper, not
    // the class's, and a table that said "2 to mark" for Agriculture would
    // send a teacher looking for a mark that is never coming.
    const [agri] = papersFor([optional], students, []);
    expect(agri.marks).toHaveLength(1);
    const [eng] = papersFor([whole], students, []);
    expect(eng.marks).toHaveLength(2);
  });

  it('leaves a student with no saved row unmarked, not zero', () => {
    const [eng] = papersFor([whole], students, [row('s1', 'ENG1', { marks: 71 })]);
    expect(eng.marks.map((m) => m.marks)).toEqual([71, null]);
    // null is "nobody has typed it yet". A 0 here would fail a child who has
    // not been marked, which is the one mistake this table exists to show.
    expect(gradeForSubject(eng.marks[1]).letter).toBe('-');
  });

  it('carries absence through', () => {
    const [eng] = papersFor([whole], students, [row('s1', 'ENG1', { absent: true })]);
    expect(eng.marks[0].absent).toBe(true);
    expect(gradeForSubject(eng.marks[0]).letter).toBe('F');
  });

  it('carries the parts and the components through, so a part minimum still bites', () => {
    const [math] = papersFor([parted], students, [
      row('s1', 'MATH', { marks: 68, parts: { CQ: 60, MCQ: 8 } }),
    ]);
    expect(math.marks[0].components).toEqual(parted.components);
    // 68 out of 100 is a B, but 8 out of 30 in the MCQ is below its pass of
    // 10 -- the subject is failed, and the table must say so.
    expect(gradeForSubject(math.marks[0]).letter).toBe('F');
  });

  it("does not let one subject read another subject's marks", () => {
    const [eng] = papersFor([whole], students, [row('s1', 'MATH', { marks: 99 })]);
    expect(eng.marks[0].marks).toBeNull();
  });
});
