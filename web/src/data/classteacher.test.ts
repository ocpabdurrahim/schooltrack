import { describe, expect, it } from 'vitest';
import {
  canEditStudentInClass, canMarkAttendance, classTeacherName, hasRegisters,
  isClassTeacherOf, managedClassesFor, registersFor,
} from './classteacher';

/**
 * The SAME cases exist in android/.../data/ClassTeacherTest.kt, and the rule
 * they mirror is proved against the emulator in web/rules/firestore.rules.test.ts.
 * Three statements of one rule: if they ever disagree, the rules file wins,
 * because it is the only one that is actually enforced.
 */
const teacher = (email: string) => ({ kind: 'staff' as const, role: 'TEACHER', email });
const admin = { kind: 'staff' as const, role: 'ADMIN', email: 'head@school.bd' };
const accounts = { kind: 'staff' as const, role: 'ACCOUNTS', email: 'cash@school.bd' };

const six = { classId: '61', classTeacher: 'rahim@school.bd' };
const seven = { classId: '62', classTeacher: 'karim@school.bd' };
const nine = { classId: '91' };   // nobody named yet

describe('isClassTeacherOf', () => {
  it('is true only for the named teacher of that section', () => {
    expect(isClassTeacherOf(teacher('rahim@school.bd'), six)).toBe(true);
    expect(isClassTeacherOf(teacher('karim@school.bd'), six)).toBe(false);
  });

  it('folds case and trims, because an admin may have typed it by hand', () => {
    expect(isClassTeacherOf(teacher('Rahim@School.BD'), six)).toBe(true);
    expect(isClassTeacherOf(teacher(' rahim@school.bd '), six)).toBe(true);
  });

  it('is false when no class teacher is named', () => {
    expect(isClassTeacherOf(teacher('rahim@school.bd'), nine)).toBe(false);
    expect(isClassTeacherOf(teacher('rahim@school.bd'), { classId: '91', classTeacher: '' })).toBe(false);
  });

  it('never matches an empty address against an unset one', () => {
    expect(isClassTeacherOf(teacher(''), nine)).toBe(false);
    expect(isClassTeacherOf(teacher(''), { classId: '91', classTeacher: '' })).toBe(false);
  });

  it('is false for a missing section', () => {
    expect(isClassTeacherOf(teacher('rahim@school.bd'), undefined)).toBe(false);
  });

  it('is false for an admin — being able to mark is not being the class teacher', () => {
    expect(isClassTeacherOf(admin, six)).toBe(false);
  });
});

describe('canMarkAttendance', () => {
  it('lets an administrator mark any section, named or not', () => {
    expect(canMarkAttendance(admin, six)).toBe(true);
    expect(canMarkAttendance(admin, nine)).toBe(true);
    expect(canMarkAttendance(admin, undefined)).toBe(true);
  });

  it('lets a class teacher mark their own section only', () => {
    expect(canMarkAttendance(teacher('rahim@school.bd'), six)).toBe(true);
    expect(canMarkAttendance(teacher('rahim@school.bd'), seven)).toBe(false);
  });

  it('lets a teacher who is nobody’s class teacher mark nothing', () => {
    // The safe way round: a brand-new account starts with no reach rather
    // than all of it.
    expect(canMarkAttendance(teacher('new@school.bd'), six)).toBe(false);
    expect(canMarkAttendance(teacher('new@school.bd'), nine)).toBe(false);
  });

  it('lets no other role mark attendance at all', () => {
    expect(canMarkAttendance(accounts, six)).toBe(false);
    // even if somebody put their address on the class
    expect(canMarkAttendance(
      { kind: 'staff', role: 'OFFICE', email: 'rahim@school.bd' },
      six,
    )).toBe(false);
  });

  it('lets a guardian and a stranger mark nothing', () => {
    expect(canMarkAttendance({ kind: 'guardian' }, six)).toBe(false);
    expect(canMarkAttendance({ kind: 'none' }, six)).toBe(false);
    expect(canMarkAttendance({ kind: 'signedOut' }, six)).toBe(false);
  });
});

describe('registersFor', () => {
  const all = [six, seven, nine];

  it('offers an administrator every section', () => {
    expect(registersFor(admin, all).map((c) => c.classId)).toEqual(['61', '62', '91']);
  });

  it('offers a teacher only the sections they are class teacher of', () => {
    expect(registersFor(teacher('rahim@school.bd'), all).map((c) => c.classId)).toEqual(['61']);
  });

  it('can offer a teacher more than one section', () => {
    const both = [{ classId: '61', classTeacher: 'r@s.bd' }, { classId: '62', classTeacher: 'r@s.bd' }];
    expect(registersFor(teacher('r@s.bd'), both)).toHaveLength(2);
  });

  it('offers nothing to a teacher with no section, and says so', () => {
    expect(registersFor(teacher('new@school.bd'), all)).toEqual([]);
    expect(hasRegisters(teacher('new@school.bd'), all)).toBe(false);
    expect(hasRegisters(teacher('rahim@school.bd'), all)).toBe(true);
    expect(hasRegisters(admin, all)).toBe(true);
  });

  it('offers nothing to anybody who is not staff', () => {
    expect(registersFor({ kind: 'guardian' }, all)).toEqual([]);
    expect(registersFor(accounts, all)).toEqual([]);
  });
});

describe('classTeacherName', () => {
  const staff = [
    { email: 'rahim@school.bd', name: 'Abdur Rahim', role: 'TEACHER', active: true },
    { email: 'gone@school.bd', name: 'Left Us', role: 'TEACHER', active: false },
  ];

  it('gives the name for showing', () => {
    expect(classTeacherName(six, staff)).toBe('Abdur Rahim');
  });

  it('is empty when nobody is named', () => {
    expect(classTeacherName(nine, staff)).toBe('');
    expect(classTeacherName(undefined, staff)).toBe('');
  });

  it('reads as unset when the named person is no longer on the staff list', () => {
    // Better than printing a stranger's address at the top of the register.
    expect(classTeacherName({ classId: '1', classTeacher: 'ghost@school.bd' }, staff)).toBe('');
    expect(classTeacherName({ classId: '1', classTeacher: 'gone@school.bd' }, staff)).toBe('');
  });

  it('falls back to the address when the record has no name', () => {
    expect(classTeacherName(
      { classId: '1', classTeacher: 'x@school.bd' },
      [{ email: 'x@school.bd', name: '', active: true }],
    )).toBe('x@school.bd');
  });
});

describe('CLASS_TEACHER scoped student management', () => {
  const ct = { kind: 'staff' as const, role: 'CLASS_TEACHER', email: 'rahim@school.bd' };
  const office = { kind: 'staff' as const, role: 'OFFICE', email: 'office@school.bd' };
  const all = [six, seven, nine];

  it('scopes CLASS_TEACHER to their assigned class(es) only', () => {
    expect(isClassTeacherOf(ct, six)).toBe(true);
    expect(canMarkAttendance(ct, six)).toBe(true);
    expect(canMarkAttendance(ct, seven)).toBe(false);
    expect(managedClassesFor(ct, all).map((c) => c.classId)).toEqual(['61']);
    expect(canEditStudentInClass(ct, '61', all)).toBe(true);
    expect(canEditStudentInClass(ct, '62', all)).toBe(false);
    expect(canEditStudentInClass(ct, '91', all)).toBe(false);
  });

  it('denies student editing to plain TEACHER while keeping ADMIN and OFFICE school-wide', () => {
    expect(managedClassesFor(teacher('rahim@school.bd'), all)).toEqual([]);
    expect(canEditStudentInClass(teacher('rahim@school.bd'), '61', all)).toBe(false);
    expect(managedClassesFor(office, all)).toHaveLength(3);
    expect(canEditStudentInClass(office, '62', all)).toBe(true);
    expect(canEditStudentInClass(admin, '91', all)).toBe(true);
  });
});

describe('CLASS_TEACHER fee collection access', () => {
  const ct = { kind: 'staff' as const, role: 'CLASS_TEACHER', email: 'rahim@school.bd' };
  const accounts = { kind: 'staff' as const, role: 'ACCOUNTS', email: 'cash@school.bd' };
  const all = [six, seven, nine];

  it('allows fee collection only for assigned class while keeping finance restricted', async () => {
    const { canCollectFeeRole, canSeeFinanceRole, feeClassesFor } = await import('./classteacher');
    expect(canCollectFeeRole(ct)).toBe(true);
    expect(canSeeFinanceRole(ct)).toBe(false);
    expect(feeClassesFor(ct, all).map((c) => c.classId)).toEqual(['61']);

    expect(canCollectFeeRole(accounts)).toBe(true);
    expect(canSeeFinanceRole(accounts)).toBe(true);
    expect(feeClassesFor(accounts, all)).toHaveLength(3);

    expect(canCollectFeeRole(teacher('rahim@school.bd'))).toBe(false);
    expect(feeClassesFor(teacher('rahim@school.bd'), all)).toEqual([]);
  });
});

describe('CLASS_TEACHER visible classes and active session scoping', () => {
  const ct = { kind: 'staff' as const, role: 'CLASS_TEACHER', email: 'rahim@school.bd' };
  const unassigned = { kind: 'staff' as const, role: 'CLASS_TEACHER', email: 'nobody@school.bd' };
  const all = [six, seven, nine];

  it('shows CLASS_TEACHER strictly their assigned class(es) with no all-classes fallback', async () => {
    const { visibleClassesFor, studentMatchesSession } = await import('./classteacher');
    expect(visibleClassesFor(ct, all).map((c) => c.classId)).toEqual(['61']);
    expect(visibleClassesFor(unassigned, all)).toEqual([]);
    expect(visibleClassesFor(admin, all)).toHaveLength(3);

    expect(studentMatchesSession('2027', '2027')).toBe(true);
    expect(studentMatchesSession('2026', '2027')).toBe(false);
    expect(studentMatchesSession(undefined, '2027')).toBe(true);
    expect(studentMatchesSession('', '2027')).toBe(true);
  });
});
