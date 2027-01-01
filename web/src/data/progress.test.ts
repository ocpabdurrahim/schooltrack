import { describe, expect, it } from 'vitest';
import type { Component, Parts, SubjectMark } from './grading';
import type { StudentResult } from './exams';
import { combineUnits, tabulate } from './grading';
import {
  EVEN, combinedRankings, examSummary, filterProgressResults, highestByPaper, highestBySubject, overallPercent,
  pctText, progressFor, shortPart, signed, sortProgressResults, subjectPercent,
} from './progress';

/** The SAME cases exist in android/.../data/ProgressTest.kt. */

const sub = (
  name: string,
  marks: number | null,
  over: Partial<SubjectMark> = {},
): SubjectMark => ({
  subjectId: name,
  subjectName: name,
  fullMarks: 100,
  marks,
  ...over,
});

/** Three compulsory subjects, as a section has. */
const exam = (bangla: number | null, english: number | null, maths: number | null) =>
  tabulate([sub('BANGLA', bangla), sub('ENGLISH', english), sub('MATHEMATICS', maths)]);

describe('one student across two exams', () => {
  it('puts each subject on one line, with the move between them', () => {
    const got = progressFor(exam(60, 55, 70), exam(72, 51, 70));
    expect(got.subjects.map((s) => [s.subjectName, s.before, s.after, s.change])).toEqual([
      ['BANGLA', 60, 72, 12],
      ['ENGLISH', 55, 51, -4],
      ['MATHEMATICS', 70, 70, 0],
    ]);
  });

  it('carries the grade from each exam, not just the marks', () => {
    const got = progressFor(exam(60, 55, 70), exam(82, 51, 70));
    expect(got.subjects[0].beforeLetter).toBe('A-');
    expect(got.subjects[0].afterLetter).toBe('A+');
  });

  it('puts the subjects in the school’s order, whichever exam they came from', () => {
    const got = progressFor(exam(60, 55, 70), exam(72, 51, 70));
    expect(got.subjects.map((s) => s.subjectName))
      .toEqual(['BANGLA', 'ENGLISH', 'MATHEMATICS']);
  });

  it('totals and the GPA move too', () => {
    const got = progressFor(exam(60, 55, 70), exam(72, 51, 70));
    expect([got.totalBefore, got.totalAfter, got.totalChange]).toEqual([185, 193, 8]);
    expect(got.gpaBefore).toBeCloseTo(3.5, 2);
    expect(got.gpaAfter).toBeCloseTo(3.67, 2);
    expect(got.verdict).toBe('better');
  });

  it('says worse when the GPA fell, and same when it did not move', () => {
    expect(progressFor(exam(80, 80, 80), exam(50, 50, 50)).verdict).toBe('worse');
    expect(progressFor(exam(80, 80, 80), exam(81, 82, 83)).verdict).toBe('same');
  });
});

describe('what it refuses to compare', () => {
  it('REFUSES to call a paper that was not sat a fall of seventy marks', () => {
    // The figure that gets a child shouted at. A subject in one exam and not
    // the other has no difference to report, and says so.
    const before = tabulate([sub('BANGLA', 70), sub('ENGLISH', 60), sub('AGRICULTURE', 70)]);
    const after = tabulate([sub('BANGLA', 72), sub('ENGLISH', 61)]);
    const got = progressFor(before, after);
    const agri = got.subjects.find((s) => s.subjectName === 'AGRICULTURE')!;
    expect(agri.before).toBe(70);
    expect(agri.after).toBeNull();
    expect(agri.change).toBeNull();
  });

  it('leaves that subject out of BOTH totals, so the two are of one thing', () => {
    const before = tabulate([sub('BANGLA', 70), sub('ENGLISH', 60), sub('AGRICULTURE', 70)]);
    const after = tabulate([sub('BANGLA', 72), sub('ENGLISH', 61)]);
    const got = progressFor(before, after);
    expect([got.totalBefore, got.totalAfter, got.totalChange]).toEqual([130, 133, 3]);
  });

  it('shows a subject that is new in the later exam, with nothing before it', () => {
    const got = progressFor(
      tabulate([sub('BANGLA', 70)]),
      tabulate([sub('BANGLA', 72), sub('ICT', 44, { fullMarks: 50 })]),
    );
    const ict = got.subjects.find((s) => s.subjectName === 'ICT')!;
    expect([ict.before, ict.after, ict.change]).toEqual([null, 44, null]);
  });

  it('withholds the GPA move while either exam is unfinished', () => {
    const got = progressFor(exam(60, 55, 70), exam(72, null, 70));
    expect(got.gpaAfter).toBeNull();
    expect(got.gpaChange).toBeNull();
    expect(got.verdict).toBe('unknown');   // not 'same': not in yet is not level
  });

  it('counts an absence as nought, because the child did sit the exam', () => {
    const after = tabulate([
      sub('BANGLA', null, { absent: true }), sub('ENGLISH', 51), sub('MATHEMATICS', 70),
    ]);
    const got = progressFor(exam(60, 55, 70), after);
    expect(got.subjects[0].after).toBe(0);
    expect(got.subjects[0].change).toBe(-60);
    expect(got.subjects[0].afterLetter).toBe('F');
  });

  it('copes with a student who has only one of the two exams at all', () => {
    const only = progressFor(null, exam(72, 51, 70));
    expect(only.subjects).toHaveLength(3);
    expect(only.subjects.every((s) => s.before === null)).toBe(true);
    expect(only.totalBefore).toBeNull();
    expect(only.verdict).toBe('unknown');
    expect(progressFor(null, null).subjects).toEqual([]);
  });
});

describe('the merit position', () => {
  it('turns the sign over: 12th to 7th is five places BETTER', () => {
    const got = progressFor(exam(60, 55, 70), exam(72, 51, 70), { before: 12, after: 7 });
    expect(got.positionChange).toBe(5);
  });

  it('and 7th to 12th is five worse', () => {
    const got = progressFor(exam(60, 55, 70), exam(72, 51, 70), { before: 7, after: 12 });
    expect(got.positionChange).toBe(-5);
  });

  it('says nothing when either exam left them unranked', () => {
    const got = progressFor(exam(60, 55, 70), exam(72, 51, 70), { before: 12, after: null });
    expect(got.positionChange).toBeNull();
    expect(got.positionBefore).toBe(12);
  });
});

describe('signed', () => {
  it('always shows the sign, because the sign is the point', () => {
    expect(signed(12)).toBe('+12');
    expect(signed(-4)).toBe('−4');
    expect(signed(0.33, 2)).toBe('+0.33');
    expect(signed(-0.33, 2)).toBe('−0.33');
  });

  it('writes no sign on nothing at all', () => {
    expect(signed(0)).toBe('0');
    expect(signed(0, 2)).toBe('0.00');
  });

  it('writes a dash where there is no figure', () => {
    expect(signed(null)).toBe('—');
  });
});

describe('a percentage counted from both exams', () => {
  const half = exam(60, 55, 70);   // 185 / 300  = 61.666…%
  const annual = exam(72, 51, 70); // 193 / 300  = 64.333…%

  it('weighs the two exams the way the split says', () => {
    const p = progressFor(half, annual);
    // 61.6667 x .3 + 64.3333 x .7 = 63.5333…
    expect(overallPercent(p, { before: 30, after: 70 })).toBeCloseTo(63.5333, 3);
    expect(overallPercent(p, { before: 70, after: 30 })).toBeCloseTo(62.4667, 3);
    expect(overallPercent(p, EVEN)).toBeCloseTo(63.0, 3);
  });

  it('reads a split by its proportions, not its digits', () => {
    const p = progressFor(half, annual);
    expect(overallPercent(p, { before: 3, after: 7 }))
      .toBeCloseTo(overallPercent(p, { before: 30, after: 70 })!, 9);
  });

  it('gives each subject its own combined percentage', () => {
    const p = progressFor(half, annual);
    const bangla = p.subjects[0];
    // 60% x .3 + 72% x .7 = 68.4
    expect(subjectPercent(bangla, { before: 30, after: 70 })).toBeCloseTo(68.4, 6);
  });

  it('HOLDS THE SPLIT when the papers are out of different totals', () => {
    // Half-yearly out of 50, annual out of 100 -- the case that catches a
    // percentage built by adding raw marks. 30 of 50 is 60%, 72 of 100 is
    // 72%, so a 30/70 split must give 68.4, exactly as it does above.
    const small = tabulate([sub('BANGLA', 30, { fullMarks: 50 })]);
    const big = tabulate([sub('BANGLA', 72)]);
    const p = progressFor(small, big);
    expect(subjectPercent(p.subjects[0], { before: 30, after: 70 })).toBeCloseTo(68.4, 6);
    expect(overallPercent(p, { before: 30, after: 70 })).toBeCloseTo(68.4, 6);
    // Adding the marks would give 102/150 = 68%, which is NOT a 30/70 split.
    expect(overallPercent(p, { before: 30, after: 70 })).not.toBeCloseTo(68.0, 3);
  });

  it('refuses a subject that only one exam marked', () => {
    const p = progressFor(exam(60, 55, null), exam(72, 51, 70));
    const maths = p.subjects.find((s) => s.subjectName === 'MATHEMATICS')!;
    expect(subjectPercent(maths, EVEN)).toBeNull();
  });

  it('counts an absent paper as nought, because the child sat the exam', () => {
    const p = progressFor(exam(60, 55, 70), tabulate([
      sub('BANGLA', null, { absent: true }), sub('ENGLISH', 51), sub('MATHEMATICS', 70),
    ]));
    expect(subjectPercent(p.subjects[0], EVEN)).toBeCloseTo(30, 6);
  });

  it('says nothing at all when the split is empty', () => {
    const p = progressFor(half, annual);
    expect(overallPercent(p, { before: 0, after: 0 })).toBeNull();
  });

  it('prints a dash rather than NaN%', () => {
    expect(pctText(null)).toBe('—');
    expect(pctText(63.5333)).toBe('63.53%');
    expect(pctText(63.5333, 0)).toBe('64%');
  });
});

describe('the component columns, as page 43 prints them', () => {
  const CQ_MCQ: Component[] = [
    { name: 'CQ', max: 70, pass: 23 },
    { name: 'MCQ', max: 30, pass: 10 },
  ];
  const SCIENCE: Component[] = [
    { name: 'CQ', max: 50, pass: 17 },
    { name: 'MCQ', max: 25, pass: 8 },
    { name: 'PRACTICAL', max: 25, pass: 8 },
  ];

  const parted = (
    name: string,
    components: Component[],
    parts: Parts,
    extra: Partial<SubjectMark> = {},
  ): SubjectMark => ({
    subjectId: name,
    subjectName: name,
    fullMarks: components.reduce((t, c) => t + c.max, 0),
    marks: null,
    components,
    parts,
    ...extra,
  });

  it('prints only the components the student is actually marked in', () => {
    // Humanities: CQ and MCQ, and NO Practical column at all.
    const e1 = tabulate([parted('BANGLA', CQ_MCQ, { CQ: 45, MCQ: 20 })]);
    const e2 = tabulate([parted('BANGLA', CQ_MCQ, { CQ: 50, MCQ: 22 })]);
    expect(progressFor(e1, e2).partLabels).toEqual(['MCQ', 'CQ']);
  });

  it('adds Practical for a science student, in marksheet order', () => {
    const e1 = tabulate([parted('PHYSICS', SCIENCE, { CQ: 40, MCQ: 20, PRACTICAL: 20 })]);
    const e2 = tabulate([parted('PHYSICS', SCIENCE, { CQ: 42, MCQ: 21, PRACTICAL: 22 })]);
    expect(progressFor(e1, e2).partLabels).toEqual(['MCQ', 'CQ', 'PRACTICAL']);
  });

  it('carries each exam’s component marks onto the row', () => {
    const e1 = tabulate([parted('PHYSICS', SCIENCE, { CQ: 40, MCQ: 20, PRACTICAL: 20 })]);
    const e2 = tabulate([parted('PHYSICS', SCIENCE, { CQ: 42, MCQ: 21, PRACTICAL: 22 })]);
    const row = progressFor(e1, e2).subjects[0];
    expect(row.partsBefore).toEqual({ CQ: 40, MCQ: 20, PRACTICAL: 20 });
    expect(row.partsAfter).toEqual({ CQ: 42, MCQ: 21, PRACTICAL: 22 });
  });

  it('SUMS like parts across papers merged into one graded unit', () => {
    // Bangla 1st + 2nd are one unit out of 200. A column headed MCQ can hold
    // one figure, so the two papers' MCQ marks are added, not listed twice.
    const unit = () => combineUnits([
      parted('B1', CQ_MCQ, { CQ: 45, MCQ: 20 }, { combineGroup: 'BANGLA' }),
      parted('B2', CQ_MCQ, { CQ: 40, MCQ: 18 }, { combineGroup: 'BANGLA' }),
    ]);
    const got = progressFor(tabulate(unit()), tabulate(unit()));
    expect(got.partLabels).toEqual(['MCQ', 'CQ']);
    expect(got.subjects[0].partsBefore).toEqual({ CQ: 85, MCQ: 38 });
  });

  it('shows no parts for an absent paper, rather than a row of noughts', () => {
    const sat = tabulate([parted('PHYSICS', SCIENCE, { CQ: 40, MCQ: 20, PRACTICAL: 20 })]);
    const missed = tabulate([
      parted('PHYSICS', SCIENCE, {}, { absent: true }),
    ]);
    const row = progressFor(sat, missed).subjects[0];
    expect(row.partsBefore).toEqual({ CQ: 40, MCQ: 20, PRACTICAL: 20 });
    expect(row.partsAfter).toEqual({});
  });

  it('leaves out a component with nothing entered in it yet', () => {
    const e1 = tabulate([parted('PHYSICS', SCIENCE, { CQ: 40, MCQ: 20, PRACTICAL: null })]);
    const e2 = tabulate([parted('PHYSICS', SCIENCE, { CQ: 42, MCQ: 21, PRACTICAL: null })]);
    expect(progressFor(e1, e2).partLabels).toEqual(['MCQ', 'CQ']);
  });

  it('omits Writ column for English and keeps 1st and 2nd paper marks for Total cell', () => {
    const WRITTEN: Component[] = [{ name: 'WRITTEN', max: 100, pass: 0 }];
    const before = combineUnits([
      parted('English 1st Paper', WRITTEN, { WRITTEN: 65 }, { combineGroup: 'ENG' }),
      parted('English 2nd Paper', WRITTEN, { WRITTEN: 72 }, { combineGroup: 'ENG' }),
    ]);
    const after = combineUnits([
      parted('English 1st Paper', WRITTEN, { WRITTEN: 70 }, { combineGroup: 'ENG' }),
      parted('English 2nd Paper', WRITTEN, { WRITTEN: 78 }, { combineGroup: 'ENG' }),
    ]);
    const got = progressFor(tabulate(before), tabulate(after));
    expect(got.partLabels).toEqual([]);
    expect(got.subjects[0].partsBefore).toEqual({});
    expect(got.subjects[0].papersBefore).toEqual([65, 72]);
    expect(got.subjects[0].before).toBe(137);
    expect(got.subjects[0].papersAfter).toEqual([70, 78]);
    expect(got.subjects[0].after).toBe(148);
  });

  it('shortens the headings the way the sheet prints them', () => {
    expect(shortPart('MCQ')).toBe('MCQ');
    expect(shortPart('CQ')).toBe('CQ');
    expect(shortPart('PRACTICAL')).toBe('Pract');
    expect(shortPart('WRITTEN')).toBe('Writ');
  });
});

describe('each exam’s own bottom line', () => {
  it('reports a pass, with that exam’s own figures', () => {
    const t = tabulate([sub('BANGLA', 80), sub('ENGLISH', 75), sub('MATHEMATICS', 70)]);
    const got = examSummary(t, 225, 3);
    expect([got.total, got.position, got.result]).toEqual([225, 3, 'Passed']);
    expect(got.letter).not.toBe('—');
  });

  it('reports a fail when a compulsory subject was failed', () => {
    const t = tabulate([sub('BANGLA', 20), sub('ENGLISH', 75), sub('MATHEMATICS', 70)]);
    expect(examSummary(t, 165, 9).result).toBe('Failed');
  });

  it('says neither passed nor failed while a mark is missing', () => {
    const t = tabulate([sub('BANGLA', null), sub('ENGLISH', 75), sub('MATHEMATICS', 70)]);
    const got = examSummary(t, null, null);
    expect(got.result).toBe('—');
    expect(got.gpa).toBeNull();
    expect(got.letter).toBe('—');
  });

  it('has nothing to say about an exam the student did not sit', () => {
    const got = examSummary(null, null, null);
    expect([got.total, got.gpa, got.position]).toEqual([null, null, null]);
    expect(got.result).toBe('—');
  });
});

describe('progress report filtering and merit sorting', () => {
  const mkStudent = (rollNo: number, fullName: string) => ({
    studentId: `S${rollNo}`,
    fullName,
    rollNo,
    classId: 'c6a',
    className: 'Class 6',
    section: 'A',
    status: 'A' as const,
  });

  const mkRow = (
    rollNo: number,
    fullName: string,
    tabulation: ReturnType<typeof tabulate>,
    position: number,
    gpa: number | null,
    total: number | null,
  ): StudentResult => ({
    student: mkStudent(rollNo, fullName),
    tabulation,
    position,
    merit: { gpa, failed: gpa === 0 ? 1 : 0, total, firstPaper: total, rollNo },
  });

  // 4 students:
  // Roll 1: present & complete in both, lower marks later
  // Roll 2: absent in later exam
  // Roll 3: unentered mark in later exam
  // Roll 4: present & complete in both, highest marks later (merit #1 later)
  const beforeRows: StudentResult[] = [
    mkRow(1, 'Roll One', exam(70, 70, 70), 2, 4, 210),
    mkRow(2, 'Roll Two', exam(60, 60, 60), 3, 3.5, 180),
    mkRow(3, 'Roll Three', exam(50, 50, 50), 4, 3, 150),
    mkRow(4, 'Roll Four', exam(80, 80, 80), 1, 5, 240),
  ];
  const afterRows: StudentResult[] = [
    mkRow(1, 'Roll One', exam(65, 65, 65), 2, 3.5, 195),
    mkRow(2, 'Roll Two', tabulate([sub('BANGLA', null, { absent: true }), sub('ENGLISH', 60), sub('MATHEMATICS', 60)]), 3, 0, 120),
    mkRow(3, 'Roll Three', exam(null, 75, 75), 4, 0, 150),
    mkRow(4, 'Roll Four', exam(90, 90, 90), 1, 5, 270),
  ];

  it('filters out absent students when hideAbsent is on', () => {
    const got = filterProgressResults(afterRows, beforeRows, { hideAbsent: true });
    expect(got.map((r) => r.student.rollNo)).toEqual([1, 3, 4]);
  });

  it('filters out students whose marks are not entered when hideUnentered is on', () => {
    const got = filterProgressResults(afterRows, beforeRows, { hideUnentered: true });
    expect(got.map((r) => r.student.rollNo)).toEqual([1, 2, 4]);
  });

  it('filters out both when both toggles are enabled', () => {
    const got = filterProgressResults(afterRows, beforeRows, {
      hideAbsent: true,
      hideUnentered: true,
    });
    expect(got.map((r) => r.student.rollNo)).toEqual([1, 4]);
  });

  it('sorts by roll number, later merit list, or earlier merit list', () => {
    const filtered = filterProgressResults(afterRows, beforeRows, {
      hideAbsent: true,
      hideUnentered: true,
    });
    expect(sortProgressResults(filtered, beforeRows, 'roll').map((r) => r.student.rollNo))
      .toEqual([1, 4]);
    expect(sortProgressResults(filtered, beforeRows, 'merit-after').map((r) => r.student.rollNo))
      .toEqual([4, 1]);
    expect(sortProgressResults(filtered, beforeRows, 'merit-before').map((r) => r.student.rollNo))
      .toEqual([4, 1]);
  });

  it('distinguishes earlier vs later merit ordering when ranks swap', () => {
    const eBefore = [
      mkRow(1, 'Roll One', exam(90, 90, 90), 1, 5, 270),
      mkRow(2, 'Roll Two', exam(60, 60, 60), 2, 3.5, 180),
    ];
    const eAfter = [
      mkRow(1, 'Roll One', exam(60, 60, 60), 2, 3.5, 180),
      mkRow(2, 'Roll Two', exam(90, 90, 90), 1, 5, 270),
    ];
    expect(sortProgressResults(eAfter, eBefore, 'merit-after').map((r) => r.student.rollNo))
      .toEqual([2, 1]);
    expect(sortProgressResults(eAfter, eBefore, 'merit-before').map((r) => r.student.rollNo))
      .toEqual([1, 2]);
  });

  it('filters absent and unentered marks independently for earlier vs later exam', () => {
    const eBefore = [
      mkRow(1, 'Roll One', exam(70, 70, 70), 1, 4, 210),
      mkRow(2, 'Roll Two', tabulate([sub('BANGLA', null, { absent: true }), sub('ENGLISH', 60), sub('MATHEMATICS', 60)]), 3, 0, 120),
      mkRow(3, 'Roll Three', exam(null, 75, 75), 4, 0, 150),
    ];
    const eAfter = [
      mkRow(1, 'Roll One', exam(80, 80, 80), 1, 5, 240),
      mkRow(2, 'Roll Two', exam(65, 65, 65), 2, 3.5, 195),
      mkRow(3, 'Roll Three', exam(70, 70, 70), 3, 4, 210),
    ];

    expect(
      filterProgressResults(eAfter, eBefore, {
        hideBeforeAbsent: true,
        hideBeforeUnentered: true,
      }).map((r) => r.student.rollNo),
    ).toEqual([1]);

    expect(
      filterProgressResults(eAfter, eBefore, {
        hideAfterAbsent: true,
        hideAfterUnentered: true,
      }).map((r) => r.student.rollNo),
    ).toEqual([1, 2, 3]);
  });

  it('computes highest marks per subject for both exams while ignoring absent rows', () => {
    const eBefore = [
      mkRow(1, 'Roll One', exam(70, 88, 60), 2, 4, 218),
      mkRow(2, 'Roll Two', tabulate([sub('BANGLA', null, { absent: true }), sub('ENGLISH', 75), sub('MATHEMATICS', 92)]), 1, 0, 167),
    ];
    const eAfter = [
      mkRow(1, 'Roll One', exam(84, 80, 95), 1, 5, 259),
      mkRow(2, 'Roll Two', exam(78, 91, 88), 2, 4.5, 257),
    ];
    const hb = highestBySubject(eBefore);
    const ha = highestBySubject(eAfter);
    expect(hb).toEqual({ BANGLA: 70, ENGLISH: 88, MATHEMATICS: 92 });
    expect(ha).toEqual({ BANGLA: 84, ENGLISH: 91, MATHEMATICS: 95 });

    const p = progressFor(eBefore[0].tabulation, eAfter[0].tabulation, {
      highestBefore: hb,
      highestAfter: ha,
    });
    expect(p.subjects.map((s) => [s.subjectName, s.highestBefore, s.highestAfter])).toEqual([
      ['BANGLA', 70, 84],
      ['ENGLISH', 88, 91],
      ['MATHEMATICS', 92, 95],
    ]);
  });

  it('splits Bangla and English into per-paper rows with per-paper highest and merged total/grade', () => {
    const CQ_MCQ: Component[] = [
      { name: 'CQ', max: 70, pass: 23 },
      { name: 'MCQ', max: 30, pass: 10 },
    ];
    const WRITTEN: Component[] = [{ name: 'WRITTEN', max: 100, pass: 0 }];
    const mkSub = (
      id: string,
      components: Component[],
      parts: Parts,
      combineGroup: string,
    ): SubjectMark => ({
      subjectId: id,
      subjectName: id,
      fullMarks: components.reduce((t, c) => t + c.max, 0),
      marks: null,
      components,
      parts,
      combineGroup,
    });

    const student1Before = tabulate(combineUnits([
      mkSub('Bangla 1st Paper', CQ_MCQ, { CQ: 55, MCQ: 22 }, 'BAN'),
      mkSub('Bangla 2nd Paper', CQ_MCQ, { CQ: 50, MCQ: 20 }, 'BAN'),
      mkSub('English 1st Paper', WRITTEN, { WRITTEN: 65 }, 'ENG'),
      mkSub('English 2nd Paper', WRITTEN, { WRITTEN: 72 }, 'ENG'),
    ]));
    const student2Before = tabulate(combineUnits([
      mkSub('Bangla 1st Paper', CQ_MCQ, { CQ: 60, MCQ: 24 }, 'BAN'),
      mkSub('Bangla 2nd Paper', CQ_MCQ, { CQ: 48, MCQ: 19 }, 'BAN'),
      mkSub('English 1st Paper', WRITTEN, { WRITTEN: 70 }, 'ENG'),
      mkSub('English 2nd Paper', WRITTEN, { WRITTEN: 68 }, 'ENG'),
    ]));
    const student1After = tabulate(combineUnits([
      mkSub('Bangla 1st Paper', CQ_MCQ, { CQ: 62, MCQ: 25 }, 'BAN'),
      mkSub('Bangla 2nd Paper', CQ_MCQ, { CQ: 58, MCQ: 23 }, 'BAN'),
      mkSub('English 1st Paper', WRITTEN, { WRITTEN: 74 }, 'ENG'),
      mkSub('English 2nd Paper', WRITTEN, { WRITTEN: 80 }, 'ENG'),
    ]));

    const beforeRows = [
      mkRow(1, 'Roll One', student1Before, 2, 4, 284),
      mkRow(2, 'Roll Two', student2Before, 1, 4, 289),
    ];
    const afterRows = [
      mkRow(1, 'Roll One', student1After, 1, 5, 322),
    ];

    const p = progressFor(student1Before, student1After, {
      highestPapersBefore: highestByPaper(beforeRows),
      highestPapersAfter: highestByPaper(afterRows),
    });
    const ban = p.subjects.find((s) => s.subjectId === 'UNIT_BAN')!;
    const eng = p.subjects.find((s) => s.subjectId === 'UNIT_ENG')!;

    expect(ban.before).toBe(147);
    expect(ban.after).toBe(168);
    expect(ban.papers).toEqual([
      {
        paperName: 'Bangla 1st Paper',
        fullMarks: 100,
        fullBefore: 100,
        fullAfter: 100,
        before: 77,
        after: 87,
        partsBefore: { CQ: 55, MCQ: 22 },
        partsAfter: { CQ: 62, MCQ: 25 },
        hasParts: true,
        highestBefore: 84,
        highestAfter: 87,
      },
      {
        paperName: 'Bangla 2nd Paper',
        fullMarks: 100,
        fullBefore: 100,
        fullAfter: 100,
        before: 70,
        after: 81,
        partsBefore: { CQ: 50, MCQ: 20 },
        partsAfter: { CQ: 58, MCQ: 23 },
        hasParts: true,
        highestBefore: 70,
        highestAfter: 81,
      },
    ]);

    expect(eng.before).toBe(137);
    expect(eng.after).toBe(154);
    expect(eng.papers).toEqual([
      {
        paperName: 'English 1st Paper',
        fullMarks: 100,
        fullBefore: 100,
        fullAfter: 100,
        before: 65,
        after: 74,
        partsBefore: {},
        partsAfter: {},
        hasParts: false,
        highestBefore: 70,
        highestAfter: 74,
      },
      {
        paperName: 'English 2nd Paper',
        fullMarks: 100,
        fullBefore: 100,
        fullAfter: 100,
        before: 72,
        after: 80,
        partsBefore: {},
        partsAfter: {},
        hasParts: false,
        highestBefore: 72,
        highestAfter: 80,
      },
    ]);
  });

  it('ranks a student who sat both exams above one who skipped the earlier exam when combined', () => {
    // Roll 3 skipped Half Yearly, scored 80% in Annual (ranks 1st on Annual alone).
    // Roll 4 sat both: 70% in Half Yearly + 75% in Annual (ranks 2nd on Annual alone).
    // At 30% Half Yearly + 70% Annual: Roll 4 = 73.5%, Roll 3 = 56.0%.
    const roll3After = exam(80, 80, 80); // 240/300 = 80%, GPA 5
    const roll4Before = exam(70, 70, 70); // 210/300 = 70%, GPA 4
    const roll4After = exam(75, 75, 75); // 225/300 = 75%, GPA 4
    const emptyBefore = tabulate([sub('BANGLA', null), sub('ENGLISH', null), sub('MATHEMATICS', null)]);

    const r3 = mkRow(3, 'Roll Three', roll3After, 1, 5, 240);
    const r4 = mkRow(4, 'Roll Four', roll4After, 2, 4, 225);
    const b3 = mkRow(3, 'Roll Three', emptyBefore, 2, 0, 0);
    const b4 = mkRow(4, 'Roll Four', roll4Before, 1, 4, 210);

    const w = { before: 30, after: 70 };
    const ranked = combinedRankings([r3, r4], [b3, b4], w);
    expect(ranked.get('S4')?.position).toBe(1);
    expect(ranked.get('S4')?.combinedPercent).toBeCloseTo(73.5, 4);
    expect(ranked.get('S3')?.position).toBe(2);
    expect(ranked.get('S3')?.combinedPercent).toBeCloseTo(56.0, 4);
    expect(ranked.get('S3')?.satBefore).toBe(false);

    const sorted = sortProgressResults([r3, r4], [b3, b4], 'merit-combined', w);
    expect(sorted.map((x) => x.student.rollNo)).toEqual([4, 3]);
  });
});
