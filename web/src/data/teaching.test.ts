import { describe, expect, it } from 'vitest';
import {
  canEnterMarks, classesFor, subjectsFor, teachKey, teachParts, teachesPaper,
} from './teaching';

const TEACHES = ['class-9-a|ENGLISH_1ST_PAPER', 'class-9-a|ENGLISH_2ND_PAPER', 'class-8-a|ENGLISH_1ST_PAPER'];
const teacher = (teaches = TEACHES) => ({ kind: 'staff', role: 'TEACHER', teaches });
const admin = { kind: 'staff', role: 'ADMIN' as const };

const CLASSES = [
  { classId: 'class-6-a' }, { classId: 'class-8-a' }, { classId: 'class-9-a' },
];
const SUBJECTS = [
  { subjectId: 'ENGLISH_1ST_PAPER' }, { subjectId: 'MATHEMATICS' }, { subjectId: 'ENGLISH_2ND_PAPER' },
];

describe('the key a paper is remembered by', () => {
  it('survives a round trip', () => {
    expect(teachParts(teachKey('class-9-a', 'ENGLISH_1ST_PAPER')))
      .toEqual({ classId: 'class-9-a', subjectId: 'ENGLISH_1ST_PAPER' });
  });

  it('splits on the FIRST bar only, so a subject id may contain one', () => {
    expect(teachParts('class-9-a|ODD|ID')).toEqual({ classId: 'class-9-a', subjectId: 'ODD|ID' });
  });
});

describe('may this person save this paper', () => {
  it('lets a teacher save a paper they were given', () => {
    expect(canEnterMarks(teacher(), 'class-9-a', 'ENGLISH_1ST_PAPER')).toBe(true);
  });

  it('REFUSES the same subject in a class that is not theirs', () => {
    expect(canEnterMarks(teacher(), 'class-6-a', 'ENGLISH_1ST_PAPER')).toBe(false);
  });

  it('REFUSES another subject in a class that IS theirs', () => {
    expect(canEnterMarks(teacher(), 'class-9-a', 'MATHEMATICS')).toBe(false);
  });

  it('gives a teacher with no papers NOTHING, not everything', () => {
    // The safe way round. A new account starts with no reach.
    expect(canEnterMarks(teacher([]), 'class-9-a', 'ENGLISH_1ST_PAPER')).toBe(false);
    expect(canEnterMarks({ kind: 'staff', role: 'TEACHER' }, 'class-9-a', 'ENGLISH_1ST_PAPER'))
      .toBe(false);
  });

  it('lets an ADMIN save anything, assigned or not', () => {
    expect(canEnterMarks(admin, 'class-6-a', 'MATHEMATICS')).toBe(true);
  });

  it('refuses ACCOUNTS, OFFICE, a guardian and a stranger', () => {
    expect(canEnterMarks({ kind: 'staff', role: 'ACCOUNTS' }, 'class-9-a', 'ENGLISH_1ST_PAPER')).toBe(false);
    expect(canEnterMarks({ kind: 'staff', role: 'OFFICE' }, 'class-9-a', 'ENGLISH_1ST_PAPER')).toBe(false);
    expect(canEnterMarks({ kind: 'guardian' }, 'class-9-a', 'ENGLISH_1ST_PAPER')).toBe(false);
    expect(canEnterMarks({ kind: 'none' }, 'class-9-a', 'ENGLISH_1ST_PAPER')).toBe(false);
  });

  it('refuses a half-empty question rather than guessing', () => {
    expect(canEnterMarks(teacher(), '', 'ENGLISH_1ST_PAPER')).toBe(false);
    expect(canEnterMarks(teacher(), 'class-9-a', '')).toBe(false);
    expect(teachesPaper(TEACHES, 'class-9-a', '')).toBe(false);
  });
});

describe('what to offer on screen', () => {
  it('offers a teacher only the classes they have a paper in', () => {
    expect(classesFor(teacher(), CLASSES).map((c) => c.classId))
      .toEqual(['class-8-a', 'class-9-a']);
  });

  it('offers a teacher only their subjects WITHIN that class', () => {
    expect(subjectsFor(teacher(), 'class-8-a', SUBJECTS).map((s) => s.subjectId))
      .toEqual(['ENGLISH_1ST_PAPER']);
    expect(subjectsFor(teacher(), 'class-9-a', SUBJECTS).map((s) => s.subjectId))
      .toEqual(['ENGLISH_1ST_PAPER', 'ENGLISH_2ND_PAPER']);
  });

  it('offers an ADMIN everything there is', () => {
    expect(classesFor(admin, CLASSES)).toHaveLength(3);
    expect(subjectsFor(admin, 'class-6-a', SUBJECTS)).toHaveLength(3);
  });

  it('offers a teacher with no papers an empty list, not the whole school', () => {
    expect(classesFor(teacher([]), CLASSES)).toEqual([]);
    expect(subjectsFor(teacher([]), 'class-9-a', SUBJECTS)).toEqual([]);
  });

  it('offers a guardian nothing', () => {
    expect(classesFor({ kind: 'guardian' }, CLASSES)).toEqual([]);
  });

  it('scopes CLASS_TEACHER mark entry classes to their taught papers too', () => {
    const ct = { kind: 'staff', role: 'CLASS_TEACHER', teaches: ['class-8-a|ENGLISH_1ST_PAPER'] };
    expect(classesFor(ct, CLASSES).map((c) => c.classId)).toEqual(['class-8-a']);
    expect(subjectsFor(ct, 'class-8-a', SUBJECTS).map((s) => s.subjectId))
      .toEqual(['ENGLISH_1ST_PAPER']);
    expect(classesFor({ kind: 'staff', role: 'CLASS_TEACHER', teaches: [] }, CLASSES)).toEqual([]);
  });
});
