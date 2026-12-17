/**
 * The class dropdown on /p/result is built from a public exam's classNames,
 * so what goes into that map decides whether a parent can get an answer at
 * all. These are the rules for it.
 */
import { describe, expect, it } from 'vitest';
import {
  buildPublicResult,
  classesOnShow,
  comparePublicExamsAsc,
  earlierSharedExamFor,
  orderPublicResultPair,
  publishDueText,
  resultAwaited,
  type PublicExam,
  type PublicResult,
} from './publicsite';
import { sheetFor, subjectMarkFor } from './exams';
import { tabulate } from './grading';

const routine = [
  { classId: 'class-6-a', subjectId: 's1', subjectName: 'BANGLA', date: '2026-12-10', startTime: '10:00', endTime: '13:00' },
  { classId: 'class-7-a', subjectId: 's1', subjectName: 'BANGLA', date: '2026-12-10', startTime: '10:00', endTime: '13:00' },
  { classId: 'class-6-a', subjectId: 's2', subjectName: 'ENGLISH', date: '2026-12-11', startTime: '10:00', endTime: '13:00' },
];

describe('which classes a public exam names', () => {
  it('names the classes that produced a slip, and no others', () => {
    expect(classesOnShow({
      resultClassIds: ['class-9-a', 'class-8-a'],
      routineShared: false,
      resultsShared: true,
    })).toEqual(['class-8-a', 'class-9-a']);
  });

  it('does NOT widen to the whole register when the routine goes up', () => {
    // The bug this file exists for: sharing a routine for classes 6 and 7
    // used to rewrite the map with every class on the register, putting
    // class 10 -- which has no results and no exam -- into the dropdown.
    const named = classesOnShow({
      routine,
      resultClassIds: ['class-9-a', 'class-8-a'],
      routineShared: true,
      resultsShared: true,
    });
    expect(named).toEqual(['class-6-a', 'class-7-a', 'class-8-a', 'class-9-a']);
    expect(named).not.toContain('class-10-a');
  });

  it('names the routine classes, because PublicHome labels its rows from this map', () => {
    expect(classesOnShow({ routine, routineShared: true, resultsShared: false }))
      .toEqual(['class-6-a', 'class-7-a']);
  });

  it('drops the result classes when the results come down, keeping the routine ones', () => {
    expect(classesOnShow({
      routine,
      resultClassIds: ['class-9-a'],
      routineShared: true,
      resultsShared: false,
    })).toEqual(['class-6-a', 'class-7-a']);
  });

  it('drops the routine classes when the routine comes down, keeping the result ones', () => {
    expect(classesOnShow({
      routine,
      resultClassIds: ['class-9-a'],
      routineShared: false,
      resultsShared: true,
    })).toEqual(['class-9-a']);
  });

  it('names nothing when nothing is shared', () => {
    expect(classesOnShow({ routine, resultClassIds: ['class-9-a'], routineShared: false, resultsShared: false }))
      .toEqual([]);
  });

  it('FALLS BACK to classNames for an exam shared before resultClassIds existed', () => {
    // The live Annual Exam is one of these. Without the fallback, the first
    // routine toggle would drop classes 8 and 9 out of the dropdown and
    // strand 123 slips that are perfectly reachable.
    expect(classesOnShow({
      classNames: { 'class-9-a': 'Class 9 - A', 'class-8-a': 'Class 8 - A' },
      routineShared: false,
      resultsShared: true,
    })).toEqual(['class-8-a', 'class-9-a']);
  });

  it('prefers resultClassIds over classNames once it is there', () => {
    // classNames may carry routine-only classes too, so it is the weaker
    // source: never let it put a class back among the result classes.
    expect(classesOnShow({
      classNames: { 'class-6-a': 'Class 6', 'class-9-a': 'Class 9 - A' },
      resultClassIds: ['class-9-a'],
      routineShared: false,
      resultsShared: true,
    })).toEqual(['class-9-a']);
  });

  it('counts a class once however many routine rows it has', () => {
    expect(classesOnShow({ routine, routineShared: true, resultsShared: false }))
      .toHaveLength(2);
  });

  it('copes with an exam that has neither field', () => {
    expect(classesOnShow({ routineShared: true, resultsShared: true })).toEqual([]);
  });
});

describe('announcing when results are due', () => {
  it('waits while a date is set and the results are not up', () => {
    expect(resultAwaited({ publishDate: '2026-12-10', resultsShared: false })).toBe(true);
  });

  it('STOPS waiting once the results are actually on the page', () => {
    // Otherwise the board would promise results on the 10th while the
    // lookup was already handing them out -- the page contradicting itself.
    expect(resultAwaited({
      publishDate: '2026-12-10', resultsShared: true, published: true,
    })).toBe(false);
  });

  it('keeps waiting while the exam is shared but UNPUBLISHED', () => {
    // Shared-but-unpublished answers nothing, so the date is still the
    // honest thing to show.
    expect(resultAwaited({
      publishDate: '2026-12-10', resultsShared: true, published: false,
    })).toBe(true);
  });

  it('waits for nothing when no date was announced', () => {
    expect(resultAwaited({ resultsShared: false })).toBe(false);
    expect(resultAwaited({ publishDate: '', resultsShared: false })).toBe(false);
  });

  it('reads the date out in words, with the time as the school typed it', () => {
    expect(publishDueText({ publishDate: '2026-12-10', publishTime: '10:00' }))
      .toContain('10:00');
    expect(publishDueText({ publishDate: '2026-12-10', publishTime: '10:00' }))
      .toMatch(/December/);
  });

  it('manages without a time', () => {
    const text = publishDueText({ publishDate: '2026-12-10' });
    expect(text).toMatch(/December/);
    expect(text).not.toContain('at');
  });

  it('says nothing at all with no date', () => {
    expect(publishDueText({})).toBe('');
    expect(publishDueText({ publishTime: '10:00' })).toBe('');
  });

  it('falls back to the raw value rather than printing "Invalid Date"', () => {
    expect(publishDueText({ publishDate: 'not-a-date' })).toBe('not-a-date');
  });
});

describe('buildPublicResult', () => {
  it('keeps all subjects and uses computed component totals when raw marks is null', () => {
    const subjects = [
      { subjectId: 'BANGLA', subjectName: 'Bangla', classNames: ['Class 6'], fullMarks: 100, isOptional: false, sortOrder: 1 },
      { subjectId: 'ENGLISH', subjectName: 'English', classNames: ['Class 6'], fullMarks: 100, isOptional: false, sortOrder: 2 },
      { subjectId: 'MATH', subjectName: 'Mathematics', classNames: ['Class 6'], fullMarks: 100, isOptional: false, sortOrder: 3 },
      {
        subjectId: 'SCIENCE',
        subjectName: 'Science',
        classNames: ['Class 6'],
        fullMarks: 100,
        isOptional: false,
        sortOrder: 4,
        components: [
          { name: 'CQ', max: 70, pass: 23 },
          { name: 'MCQ', max: 30, pass: 10 },
        ],
      },
      { subjectId: 'ICT', subjectName: 'ICT', classNames: ['Class 6'], fullMarks: 50, isOptional: false, sortOrder: 5 },
    ];
    const students = [
      { studentId: 's1', fullName: 'Amina', rollNo: 1, classId: 'c6', className: 'Class 6', section: 'A', status: 'A' as const },
    ];
    const rows = sheetFor(
      students,
      subjects,
      [
        { examId: 'e1', studentId: 's1', subjectId: 'BANGLA', subjectName: 'Bangla', marks: 80, absent: false, classId: 'c6', rollNo: 1, fullMarks: 100, isOptional: false },
        { examId: 'e1', studentId: 's1', subjectId: 'ENGLISH', subjectName: 'English', marks: 75, absent: false, classId: 'c6', rollNo: 1, fullMarks: 100, isOptional: false },
        { examId: 'e1', studentId: 's1', subjectId: 'MATH', subjectName: 'Mathematics', marks: 90, absent: false, classId: 'c6', rollNo: 1, fullMarks: 100, isOptional: false },
        { examId: 'e1', studentId: 's1', subjectId: 'SCIENCE', subjectName: 'Science', marks: null, parts: { CQ: 55, MCQ: 25 }, absent: false, classId: 'c6', rollNo: 1, fullMarks: 100, isOptional: false },
        { examId: 'e1', studentId: 's1', subjectId: 'ICT', subjectName: 'ICT', marks: 42, absent: false, classId: 'c6', rollNo: 1, fullMarks: 50, isOptional: false },
      ],
      'e1',
    );
    const slip = buildPublicResult(
      { examId: 'e1', examName: 'Annual', examYear: '2026' },
      rows[0],
      1,
      { SCIENCE: 80, ICT: 42 },
    );
    expect(slip.subjects).toHaveLength(5);
    expect(slip.partLabels).toEqual(['MCQ', 'CQ']);
    expect(slip.fullMarks).toBe(450);
    expect(slip.resultLabel).toBe('Passed');
    expect(slip.subjects.find((s) => s.name === 'Science')).toMatchObject({
      name: 'Science',
      marks: 80,
      letter: 'A+',
      fullMarks: 100,
      highest: 80,
      parts: { CQ: 55, MCQ: 25 },
    });
    expect(slip.subjects.find((s) => s.name === 'ICT')).toMatchObject({
      name: 'ICT',
      marks: 42,
      letter: 'A+',
      fullMarks: 50,
      highest: 42,
    });
    expect(tabulate([subjectMarkFor(subjects[3], { examId: 'e1', studentId: 's1', subjectId: 'SCIENCE', subjectName: 'Science', marks: null, parts: { CQ: 55, MCQ: 25 }, absent: false, classId: 'c6', rollNo: 1, fullMarks: 100, isOptional: false })]).subjects[0].total).toBe(80);
  });
});

describe('earlierSharedExamFor', () => {
  const makeExam = (over: Partial<PublicExam>): PublicExam => ({
    examId: 'e',
    examName: 'Exam',
    examYear: '2026',
    published: true,
    resultsShared: true,
    routine: [],
    classNames: {},
    routineShared: false,
    ...over,
  });

  it('picks an earlier shared & published exam in the same year and returns null for the earliest exam', () => {
    const half = makeExam({ examId: 'hy26', examName: 'Half Yearly Exam', sortOrder: 1 });
    const annual = makeExam({ examId: 'an26', examName: 'Annual Exam', sortOrder: 2 });
    const prevYear = makeExam({ examId: 'hy25', examName: 'Half Yearly Exam', examYear: '2025', sortOrder: 1 });
    const unshared = makeExam({ examId: 'q26', examName: 'Quarter Exam', sortOrder: 1, resultsShared: false });
    const shared = [annual, half, prevYear, unshared];

    expect(earlierSharedExamFor(annual, shared)?.examId).toBe('hy26');
    expect(earlierSharedExamFor(half, shared)).toBeNull();
  });

  it('falls back to exam name keywords when sortOrder is missing', () => {
    const half = makeExam({ examId: 'hy', examName: 'Half Yearly Exam' });
    const annual = makeExam({ examId: 'an', examName: 'Annual Exam' });

    expect(earlierSharedExamFor(annual, [annual, half])?.examId).toBe('hy');
    expect(earlierSharedExamFor(half, [annual, half])).toBeNull();
  });

  it('orders Half Yearly Exam before Annual Exam and compares Annual against Half Yearly regardless of selection order', () => {
    const half = makeExam({ examId: 'half-yearly-exam-2026', examName: 'Half Yearly Exam' });
    const annual = makeExam({ examId: 'annual-exam-2026', examName: 'Annual Exam' });

    expect([annual, half].sort(comparePublicExamsAsc).map((e) => e.examId)).toEqual([
      'half-yearly-exam-2026',
      'annual-exam-2026',
    ]);

    const baseSlip = (examId: string, examName: string): PublicResult => ({
      examId,
      examName,
      examYear: '2026',
      className: 'Class 6',
      section: 'A',
      rollNo: 1,
      fullName: 'Student',
      subjects: [],
      partLabels: [],
      total: 100,
      fullMarks: 100,
      gpa: 5,
      letter: 'A+',
      position: 1,
      outOf: 10,
      incomplete: false,
      failed: [],
    });

    const halfSlip = baseSlip('half-yearly-exam-2026', 'Half Yearly Exam');
    const annualSlip = baseSlip('annual-exam-2026', 'Annual Exam');

    // Selecting Annual primary + Half secondary
    expect(orderPublicResultPair(annualSlip, halfSlip, [half, annual])).toEqual({
      earlier: halfSlip,
      current: annualSlip,
    });
    // Selecting Half primary + Annual secondary still renders Half first and Annual second
    expect(orderPublicResultPair(halfSlip, annualSlip, [half, annual])).toEqual({
      earlier: halfSlip,
      current: annualSlip,
    });
  });
});
