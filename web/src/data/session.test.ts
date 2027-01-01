import { describe, expect, it } from 'vitest';
import type { StudentDetail } from './people';
import {
  defaultSessionExams,
  examsForActiveSession,
  historicalCohort,
  nextSessionYear,
  normalizeSessionYear,
  ratesToCopy,
  sessionPickYears,
  studentAsSat,
  topDownPromotionOrder,
} from './session';

/** The SAME cases exist in android/.../data/SessionTest.kt. */

const student = (
  id: string,
  rollNo: number,
  extra: Partial<StudentDetail> = {},
): StudentDetail => ({
  studentId: id,
  fullName: `Student ${id}`,
  rollNo,
  classId: 'c9a',
  className: 'Class 9',
  section: 'A',
  status: 'A',
  ...extra,
});

describe('session year arithmetic', () => {
  it('increments single and hyphenated sessions cleanly', () => {
    expect(nextSessionYear('2026')).toBe('2027');
    expect(nextSessionYear(' 2026 - 2027 ')).toBe('2027-2028');
    expect(nextSessionYear('', '2027')).toBe('2027');
    expect(nextSessionYear('Spring', '2027')).toBe('2027');
  });

  it('extracts a 4-digit year from session labels and offers next year in pickers', () => {
    expect(normalizeSessionYear('2027', '2026')).toBe('2027');
    expect(normalizeSessionYear('2027-2028', '2026')).toBe('2027');
    expect(normalizeSessionYear('invalid', '2026')).toBe('2026');

    expect(sessionPickYears('2026', null)).toEqual(['2025', '2026', '2027']);
    expect(sessionPickYears('2026', '2028')).toEqual(['2025', '2026', '2027', '2028']);
  });
});

describe('top-down school promotion order', () => {
  it('orders higher class numbers first so lower classes promote into cleared rooms', () => {
    const ordered = topDownPromotionOrder([
      { className: 'Class 6', section: 'A' },
      { className: 'Class 10', section: 'A' },
      { className: 'Class 8', section: 'B' },
      { className: 'Class 8', section: 'A' },
      { className: 'Playgroup', section: 'A' },
    ]);
    expect(ordered.map((c) => `${c.className}-${c.section}`)).toEqual([
      'Class 10-A',
      'Class 8-A',
      'Class 8-B',
      'Class 6-A',
      'Playgroup-A',
    ]);
  });
});

describe('fee structure copy', () => {
  it('copies source-year rates missing in target year without overwriting existing ones', () => {
    const existing = [
      { id: '1', feeHeadId: 'TUITION', className: 'Class 6', sessionYear: '2026', amount: 500 },
      { id: '2', feeHeadId: 'TUITION', className: 'Class 7', sessionYear: '2026', amount: 600 },
      { id: '3', feeHeadId: 'TUITION', className: 'Class 7', sessionYear: '2027', amount: 650 },
      { id: '4', feeHeadId: 'EXAM', className: 'Class 6', sessionYear: '2025', amount: 200 },
    ];
    expect(ratesToCopy(existing, '2026', '2027')).toEqual([
      { feeHeadId: 'TUITION', className: 'Class 6', sessionYear: '2027', amount: 500 },
    ]);
  });
});

describe('default exams for a new session', () => {
  it('proposes Half Yearly and Annual (final) only when missing in that year', () => {
    expect(defaultSessionExams('2027', [])).toEqual([
      { examName: 'Half Yearly 2027', examYear: '2027', sortOrder: 1, isFinal: false },
      { examName: 'Annual 2027', examYear: '2027', sortOrder: 2, isFinal: true },
    ]);

    expect(
      defaultSessionExams('2027', [
        { examName: 'Half Yearly 2027', examYear: '2027', isFinal: false },
      ]),
    ).toEqual([
      { examName: 'Annual 2027', examYear: '2027', sortOrder: 2, isFinal: true },
    ]);
  });
});

describe('historical cohort reconstruction after promotion', () => {
  const c9 = { classId: 'c9a', className: 'Class 9', section: 'A' };

  it('includes unmarked active students during the current session', () => {
    const s1 = student('s1', 1);
    const s2 = student('s2', 2);
    const got = historicalCohort(
      [s1, s2],
      [{ studentId: 's1', classId: 'c9a', rollNo: 1 }],
      new Map(),
      c9,
    );
    expect(got.map((s) => `${s.studentId}:${s.rollNo}`)).toEqual(['s1:1', 's2:2']);
  });

  it('restores promoted/archived students under their exam-time roll without mixing in next year roster', () => {
    const promotedFrom9 = student('s1', 4, { classId: 'c10a', className: 'Class 10' });
    const archivedFrom9 = student('s2', 12, { classId: 'c10a', status: 'I' });
    const incoming2027 = student('s99', 1, { classId: 'c9a' });

    const got = historicalCohort(
      [incoming2027],
      [
        { studentId: 's1', classId: 'c9a', rollNo: 2 },
        { studentId: 's2', classId: 'c9a', rollNo: 5 },
      ],
      new Map([
        ['s1', promotedFrom9],
        ['s2', archivedFrom9],
      ]),
      c9,
    );

    expect(got.map((s) => `${s.studentId}:${s.className}:${s.rollNo}`)).toEqual([
      's1:Class 9:2',
      's2:Class 9:5',
    ]);
  });

  it('restores a single student sitting class and roll from their exam marks', () => {
    const promoted = student('s1', 3, { classId: 'c9a', className: 'Class 9', section: 'A' });
    const classes = [
      { classId: 'c8a', className: 'Class 8', section: 'A' },
      { classId: 'c9a', className: 'Class 9', section: 'A' },
    ];
    const sitter = studentAsSat(
      promoted,
      [{ classId: 'c8a', rollNo: 7 }, { classId: 'c8a', rollNo: 7 }],
      classes,
    );
    expect(sitter.classId).toBe('c8a');
    expect(sitter.className).toBe('Class 8');
    expect(sitter.section).toBe('A');
    expect(sitter.rollNo).toBe(7);
  });
});

describe('examsForActiveSession', () => {
  it('keeps only exams matching the active session year', () => {
    const exams = [
      { examId: 'hy27', examYear: '2027' },
      { examId: 'an26', examYear: '2026' },
      { examId: 'hy26', examYear: '2026' },
      { examId: 'hy25', examYear: '2025' },
    ];
    expect(examsForActiveSession(exams, '2027', '2027').map((e) => e.examId)).toEqual(['hy27']);
    expect(examsForActiveSession(exams, '2027-2028', '2027').map((e) => e.examId)).toEqual(['hy27']);
  });
});
