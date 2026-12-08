import { describe, expect, it } from 'vitest';
import {
  type Component,
  type Parts,
  type SubjectMark,
  combineUnits,
  gradeFor,
  partGroups,
  gradeForSubject,
  subjectTotal,
  tabulate,
  unitName,
  enteredSoFar,
  marksTotal,
  missingAsZero,
  passRate,
  tallyPaper,
} from './grading';

/**
 * The SAME cases exist in android/app/src/test/.../GradingTest.kt. If a case
 * is added here, add it there: the two apps must never show a student two
 * different GPAs.
 */

const sub = (name: string, marks: number | null, extra: Partial<SubjectMark> = {}): SubjectMark => ({
  subjectId: name, subjectName: name, fullMarks: 100, marks, ...extra,
});

describe('gradeFor', () => {
  it('maps the bands', () => {
    expect(gradeFor(80)).toEqual({ letter: 'A+', point: 5 });
    expect(gradeFor(79)).toEqual({ letter: 'A', point: 4 });
    expect(gradeFor(70)).toEqual({ letter: 'A', point: 4 });
    expect(gradeFor(69)).toEqual({ letter: 'A-', point: 3.5 });
    expect(gradeFor(50)).toEqual({ letter: 'B', point: 3 });
    expect(gradeFor(40)).toEqual({ letter: 'C', point: 2 });
    expect(gradeFor(33)).toEqual({ letter: 'D', point: 1 });
    expect(gradeFor(32)).toEqual({ letter: 'F', point: 0 });
    expect(gradeFor(0)).toEqual({ letter: 'F', point: 0 });
  });

  it('grades on the percentage, not the raw mark', () => {
    // a 50-mark paper: 20 is 40% = C, not F
    expect(gradeFor(20, 50)).toEqual({ letter: 'C', point: 2 });
    expect(gradeFor(17, 50)).toEqual({ letter: 'D', point: 1 });   // 34%
    expect(gradeFor(16, 50)).toEqual({ letter: 'F', point: 0 });   // 32%, just under the pass mark
  });

  it('counts absent as F, and a missing mark as no grade', () => {
    expect(gradeFor(90, 100, true)).toEqual({ letter: 'F', point: 0 });
    expect(gradeFor(null)).toEqual({ letter: '-', point: 0 });
  });
});

describe('tabulate', () => {
  it('averages the points', () => {
    const t = tabulate([sub('Bangla', 85), sub('English', 75), sub('Maths', 65)]);
    expect(t.gpa).toBe(4.17);          // (5 + 4 + 3.5) / 3
    expect(t.letter).toBe('A');
    expect(t.incomplete).toBe(false);
  });

  it('fails the whole exam on one F, whatever the rest are', () => {
    const t = tabulate([sub('Bangla', 95), sub('English', 92), sub('Maths', 20)]);
    expect(t.gpa).toBe(0);
    expect(t.letter).toBe('F');
    expect(t.failed).toEqual(['Maths']);
  });

  it('counts an absence as a fail', () => {
    const t = tabulate([sub('Bangla', 95), sub('Maths', null, { absent: true })]);
    expect(t.letter).toBe('F');
    expect(t.failed).toEqual(['Maths']);
  });

  it('adds only the points above 2 from the optional subject', () => {
    const base = [sub('Bangla', 75), sub('English', 75), sub('Maths', 75)];   // 4.00
    const withOptional = tabulate([...base, sub('Agriculture', 85, { isOptional: true })]);
    // (4+4+4 + (5-2)) / 3 = 5.00, and the optional is NOT in the divisor
    expect(withOptional.gpa).toBe(5);
    expect(withOptional.letter).toBe('A+');
  });

  it('gives no bonus for an optional subject at or below 2 points', () => {
    const base = [sub('Bangla', 75), sub('English', 75), sub('Maths', 75)];
    const t = tabulate([...base, sub('Agriculture', 45, { isOptional: true })]);
    expect(t.gpa).toBe(4);
  });

  it('does not fail a student for failing the optional subject', () => {
    const t = tabulate([
      sub('Bangla', 75), sub('English', 75), sub('Maths', 75),
      sub('Agriculture', 10, { isOptional: true }),
    ]);
    expect(t.gpa).toBe(4);
    expect(t.letter).toBe('A');
    expect(t.failed).toEqual([]);
  });

  it('never exceeds 5.00', () => {
    const t = tabulate([
      sub('Bangla', 100), sub('English', 100), sub('Maths', 100),
      sub('Agriculture', 100, { isOptional: true }),
    ]);
    expect(t.gpa).toBe(5);
  });

  it('reports incomplete rather than guessing a GPA', () => {
    const t = tabulate([sub('Bangla', 75), sub('English', null), sub('Maths', 75)]);
    expect(t.gpa).toBeNull();
    expect(t.incomplete).toBe(true);
    expect(t.letter).toBe('-');
  });

  it('is incomplete when there are no compulsory subjects at all', () => {
    const t = tabulate([sub('Agriculture', 80, { isOptional: true })]);
    expect(t.gpa).toBeNull();
    expect(t.incomplete).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// components

const MCQ30_CQ70: Component[] = [
  { name: 'MCQ', max: 30, pass: 10 },
  { name: 'CQ', max: 70, pass: 23 },
];

const SCIENCE: Component[] = [
  { name: 'MCQ', max: 25, pass: 8 },
  { name: 'CQ', max: 50, pass: 17 },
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

describe('a paper marked in parts', () => {
  it('adds the parts up and grades the total', () => {
    const g = gradeForSubject(parted('Maths', MCQ30_CQ70, { MCQ: 22, CQ: 55 }));
    expect(g.total).toBe(77);
    expect(g).toMatchObject({ letter: 'A', point: 4, failedParts: [] });
  });

  it('FAILS the subject when one part is below its own pass mark', () => {
    // 68 out of 100 is a C by percentage, but the MCQ pass is 10.
    const g = gradeForSubject(parted('Maths', MCQ30_CQ70, { MCQ: 8, CQ: 60 }));
    expect(g.total).toBe(68);
    expect(g).toMatchObject({ letter: 'F', point: 0, failedParts: ['MCQ'] });
  });

  it('names every part that failed, not just the first', () => {
    const g = gradeForSubject(parted('Physics', SCIENCE, { MCQ: 5, CQ: 40, PRACTICAL: 3 }));
    expect(g.failedParts).toEqual(['MCQ', 'PRACTICAL']);
    expect(g.letter).toBe('F');
  });

  it('grades a practical subject on all three parts', () => {
    const g = gradeForSubject(parted('Physics', SCIENCE, { MCQ: 20, CQ: 40, PRACTICAL: 20 }));
    expect(g.total).toBe(80);
    expect(g).toMatchObject({ letter: 'A+', point: 5 });
  });

  it('treats one blank part as not entered, NOT as a zero', () => {
    // The practical has not been marked yet. Scoring it 0 would fail a child
    // who has not sat it.
    const g = gradeForSubject(parted('Physics', SCIENCE, { MCQ: 20, CQ: 40, PRACTICAL: null }));
    expect(g.total).toBeNull();
    expect(g).toMatchObject({ letter: '-', point: 0, failedParts: [] });
  });

  it('still reads a result entered before components existed', () => {
    // Components are defined on the subject, but this row has only a total.
    const g = gradeForSubject({
      subjectId: 'Maths', subjectName: 'Maths', fullMarks: 100,
      marks: 68, components: MCQ30_CQ70,
    });
    expect(g.total).toBe(68);
    expect(g).toMatchObject({ letter: 'A-', point: 3.5, failedParts: [] });
  });

  it('is F when absent, whatever is in the parts', () => {
    const g = gradeForSubject(parted('Maths', MCQ30_CQ70, { MCQ: 30, CQ: 70 }, { absent: true }));
    expect(g).toMatchObject({ letter: 'F', point: 0 });
  });
});

describe('papers graded as one unit', () => {
  const ban1 = parted('Bengali First Paper', MCQ30_CQ70, { MCQ: 25, CQ: 45 },
    { combineGroup: 'BAN' });
  const ban2 = parted('Bengali Second Paper', MCQ30_CQ70, { MCQ: 24, CQ: 56 },
    { combineGroup: 'BAN' });

  it('merges the two papers into one subject out of 200', () => {
    const [unit] = combineUnits([ban1, ban2]);
    expect(unit.subjectName).toBe('Bengali');
    expect(unit.fullMarks).toBe(200);
    expect(subjectTotal(unit)).toBe(150);
    expect(gradeForSubject(unit)).toMatchObject({ letter: 'A', point: 4 });
  });

  it('keeps the unit where the first paper was, not at the end', () => {
    const maths = parted('Maths', MCQ30_CQ70, { MCQ: 20, CQ: 50 });
    const names = combineUnits([ban1, maths, ban2]).map((u) => u.subjectName);
    expect(names).toEqual(['Bengali', 'Maths']);
  });

  it('keeps each paper on the sheet, but judges the parts together', () => {
    const [unit] = combineUnits([ban1, ban2]);
    // The sheet still shows four figures, one per paper per part...
    expect(unit.components?.map((c) => c.name)).toEqual([
      'Bengali First Paper MCQ', 'Bengali First Paper CQ',
      'Bengali Second Paper MCQ', 'Bengali Second Paper CQ',
    ]);
    // ...and the pass marks are applied to the two of them added together.
    expect(partGroups(unit)).toEqual([
      { label: 'MCQ', mark: 49, pass: 20, max: 60 },
      { label: 'CQ', mark: 101, pass: 46, max: 140 },
    ]);
  });

  it('passes a student who clears the COMBINED part, not each paper', () => {
    // The real case, 2026-11-28: 46 + 19 in the first paper, 18 + 13 in the
    // second. The second paper's CQ alone is under 23, but 46 + 18 = 64 is
    // over the combined 46, so the subject passes.
    const first = parted('Bengali First Paper', MCQ30_CQ70, { MCQ: 19, CQ: 46 },
      { combineGroup: 'BAN' });
    const second = parted('Bengali Second Paper', MCQ30_CQ70, { MCQ: 13, CQ: 18 },
      { combineGroup: 'BAN' });
    const [unit] = combineUnits([first, second]);
    const grade = gradeForSubject(unit);
    expect(grade.failedParts).toEqual([]);
    expect(grade.total).toBe(96);          // 65 + 31, out of 200
    expect(grade.letter).not.toBe('F');
  });

  it('still fails a student who is under the combined pass mark', () => {
    const first = parted('Bengali First Paper', MCQ30_CQ70, { MCQ: 19, CQ: 20 },
      { combineGroup: 'BAN' });
    const second = parted('Bengali Second Paper', MCQ30_CQ70, { MCQ: 13, CQ: 18 },
      { combineGroup: 'BAN' });
    const [unit] = combineUnits([first, second]);
    // 20 + 18 = 38, under 46. The UNIT's CQ failed, so that is what is named:
    // neither paper failed on its own terms.
    expect(gradeForSubject(unit).failedParts).toEqual(['CQ']);
    expect(gradeForSubject(unit).letter).toBe('F');
  });

  it('judges nothing while one paper of the pair is unmarked', () => {
    const half = parted('Bengali Second Paper', MCQ30_CQ70, { MCQ: 13, CQ: null },
      { combineGroup: 'BAN' });
    const [unit] = combineUnits([ban1, half]);
    // Half the evidence is not grounds for failing somebody.
    expect(partGroups(unit).find((g) => g.label === 'CQ')?.mark).toBeNull();
    expect(gradeForSubject(unit).failedParts).toEqual([]);
  });

  it('counts the unit once in the GPA, not twice', () => {
    // Four papers, three units: Bengali, English, Maths.
    const eng1 = sub('English First Paper', 70, { combineGroup: 'ENG' });
    const eng2 = sub('English Second Paper', 80, { combineGroup: 'ENG' });
    const maths = sub('Maths', 90);
    const t = tabulate([eng1, eng2, maths]);
    expect(t.subjects.map((s) => s.subjectName)).toEqual(['English', 'Maths']);
    // English 150/200 = 75% = 4.0, Maths 90 = 5.0 -> 4.5
    expect(t.gpa).toBe(4.5);
  });

  it('leaves a lone paper alone when its partner is not in the list', () => {
    const only = sub('Bengali First Paper', 70, { combineGroup: 'BAN' });
    expect(combineUnits([only]).map((u) => u.subjectName)).toEqual(['Bengali First Paper']);
  });

  it('is incomplete while either paper is unmarked', () => {
    const blank = sub('English Second Paper', null, { combineGroup: 'ENG' });
    const eng1 = sub('English First Paper', 70, { combineGroup: 'ENG' });
    expect(tabulate([eng1, blank]).incomplete).toBe(true);
  });
});

describe('unitName', () => {
  it('takes the common beginning of the paper names', () => {
    expect(unitName(['Bengali First Paper', 'Bengali Second Paper'], 'BAN')).toBe('Bengali');
    expect(unitName(['English 1st Paper', 'English 2nd Paper'], 'ENG')).toBe('English');
  });

  it('falls back to the group when the names share nothing', () => {
    expect(unitName(['Bangla', 'Sahitya'], 'BAN')).toBe('BAN');
    expect(unitName([], 'ENG')).toBe('ENG');
  });
});

// ---------------------------------------------------------------------------
// half a subject
//
// From a real morning at the school: English First Paper was keyed in for a
// whole section and the sheet showed a dash, exactly as it did before anyone
// had typed anything. English First and Second are ONE subject out of 200, so
// there genuinely was no mark yet — but the teacher had no way to tell that
// from their work having been thrown away.

describe('enteredSoFar', () => {
  const english: SubjectMark = {
    subjectId: 'UNIT_ENG',
    subjectName: 'ENGLISH',
    fullMarks: 200,
    marks: null,
    combineGroup: 'ENG',
    components: [
      { name: 'ENGLISH 1ST PAPER WRITTEN', max: 100, pass: 0 },
      { name: 'ENGLISH 2ND PAPER WRITTEN', max: 100, pass: 0 },
    ],
  };

  it('adds up the papers that ARE in, while the subject has no total', () => {
    const half = { ...english, parts: { 'ENGLISH 1ST PAPER WRITTEN': 50,
                                        'ENGLISH 2ND PAPER WRITTEN': null } };
    expect(subjectTotal(half)).toBeNull();     // the subject still has no mark
    expect(enteredSoFar(half)).toBe(50);       // but half of it has arrived
  });

  it('is null when the subject is finished — there is a real total to print', () => {
    const whole = { ...english, parts: { 'ENGLISH 1ST PAPER WRITTEN': 50,
                                         'ENGLISH 2ND PAPER WRITTEN': 60 } };
    expect(subjectTotal(whole)).toBe(110);
    expect(enteredSoFar(whole)).toBeNull();
  });

  it('is null when nothing has been entered at all', () => {
    expect(enteredSoFar({ ...english, parts: { 'ENGLISH 1ST PAPER WRITTEN': null,
                                               'ENGLISH 2ND PAPER WRITTEN': null } }))
      .toBeNull();
    expect(enteredSoFar({ ...english, parts: {} })).toBeNull();
  });

  it('says nothing about a paper marked as one mark', () => {
    expect(enteredSoFar({
      subjectId: 'REL', subjectName: 'Religion', fullMarks: 100, marks: null,
    })).toBeNull();
  });
});


// ---------------------------------------------------------------------------
// the total, and the 4th subject
//
// From a real sheet: a Science student had every compulsory subject marked and
// Higher Maths (optional) marked 85, but Agriculture — the other optional one
// the class is offered — had no mark, because nobody sits two. The GPA printed
// 4.33 and the total printed a dash beside it.

describe('marksTotal', () => {
  const sub = (marks: number | null, over: Partial<SubjectMark> = {}): SubjectMark => ({
    subjectId: 'S', subjectName: 'S', fullMarks: 100, marks, ...over,
  });

  it('adds up what was marked', () => {
    expect(marksTotal([sub(70), sub(80), sub(90)]))
      .toEqual({ obtained: 240, outOf: 300 });
  });

  it('withholds the total while a COMPULSORY mark is missing', () => {
    expect(marksTotal([sub(70), sub(null)]).obtained).toBeNull();
  });

  it('does NOT withhold it for an optional subject nobody marked', () => {
    const got = marksTotal([sub(70), sub(80), sub(null, { isOptional: true })]);
    expect(got.obtained).toBe(150);
    expect(got.outOf).toBe(200);     // the unsat 4th subject is out of neither side
  });

  it('counts an optional subject that WAS marked, on both sides', () => {
    expect(marksTotal([sub(70), sub(80), sub(85, { isOptional: true })]))
      .toEqual({ obtained: 235, outOf: 300 });
  });

  it('counts an absence as nothing scored, but still out of its marks', () => {
    expect(marksTotal([sub(70), sub(null, { absent: true })]))
      .toEqual({ obtained: 70, outOf: 200 });
  });

  it('agrees with the GPA about whether a result is finished', () => {
    // The bug in one line: these two must never disagree.
    const subjects = [sub(70), sub(80), sub(null, { isOptional: true })];
    expect(tabulate(subjects).incomplete).toBe(false);
    expect(marksTotal(subjects).obtained).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// ranking marks that are not all in
//
// The school wanted a merit position before the last subject was keyed in, so
// a blank compulsory mark is read as a zero FOR THE ORDER ONLY. Everything
// below is about keeping that zero out of the result: see merit.ts.

describe('missingAsZero', () => {
  it('fills a blank compulsory mark with a zero and leaves the rest alone', () => {
    const got = missingAsZero([sub('Bangla', 70), sub('Maths', null)]);
    expect(got.map((m) => m.marks)).toEqual([70, 0]);
  });

  it('turns an unfinished result into a finished failure, for ranking', () => {
    const marks = [sub('Bangla', 70), sub('English', 80), sub('Maths', null)];
    // The result itself: nothing to say yet.
    expect(tabulate(marks).incomplete).toBe(true);
    expect(tabulate(marks).gpa).toBeNull();
    // The same marks, ranked: a zero in Maths is an F, so GPA 0 and one
    // subject failed — which is what puts the student among the failures
    // rather than nowhere at all.
    const standing = tabulate(missingAsZero(marks));
    expect(standing.incomplete).toBe(false);
    expect(standing.gpa).toBe(0);
    expect(standing.failed).toEqual(['Maths']);
  });

  it('LEAVES AN ABSENCE ALONE — it is already a zero, with a reason', () => {
    const [m] = missingAsZero([sub('Maths', null, { absent: true })]);
    expect([m.marks, m.absent]).toEqual([null, true]);
  });

  it('leaves the optional subject alone, marked or not', () => {
    // Zeroing an unmarked 4th subject would invent a paper the student may
    // never have taken, and the optional one only ever helps.
    const [m] = missingAsZero([sub('Agri', null, { isOptional: true })]);
    expect(m.marks).toBeNull();
  });

  it('zeroes the missing PARTS, so a part under its own pass mark fails it', () => {
    // 25 in MCQ is a pass on its own; the blank CQ is what fails the subject,
    // and only zeroing the part rather than the total can show that.
    const [m] = missingAsZero([parted('Maths', MCQ30_CQ70, { MCQ: 25 })]);
    expect(m.parts).toEqual({ MCQ: 25, CQ: 0 });
    expect(subjectTotal(m)).toBe(25);
    expect(gradeForSubject(m)).toMatchObject({ letter: 'F', failedParts: ['CQ'] });
  });

  it('leaves a result entered before components existed alone', () => {
    // Components on the subject, a bare total on the row. It has a total, so
    // there is no blank to fill.
    const [m] = missingAsZero([{
      subjectId: 'Maths', subjectName: 'Maths', fullMarks: 100,
      marks: 68, components: MCQ30_CQ70,
    }]);
    expect(m.marks).toBe(68);
    expect(m.parts).toBeUndefined();
  });

  it('CAN STILL PASS a pair of papers graded as one unit', () => {
    // The surprise worth writing down. English 1st and 2nd are ONE subject out
    // of 200, passed at 33% of the pair. A student with 71 in the first and
    // the second not yet marked ranks on 71/200 = 35.5%, which is a D — so
    // they rank as PASSING English, not as failing it, and sit above students
    // who really failed something.
    //
    // That follows from the school's own rule rather than from this function:
    // what passes or fails is the unit, never one paper of it. It shows up
    // here because the WRITTEN part of an English paper has no pass mark of
    // its own (pass 0), so the zero cannot fail the part either.
    const eng = (marks: number | null, paper: string): SubjectMark => ({
      subjectId: paper, subjectName: `English ${paper}`, fullMarks: 100,
      marks, combineGroup: 'ENGLISH',
      components: [{ name: 'WRITTEN', max: 100, pass: 0 }],
      parts: { WRITTEN: marks },
    });
    const half = [eng(71, '1st'), eng(null, '2nd')];
    expect(tabulate(half).incomplete).toBe(true);

    const standing = tabulate(missingAsZero(half));
    expect(standing.incomplete).toBe(false);
    expect(standing.failed).toEqual([]);
    expect(standing.subjects[0].letter).toBe('D');
    expect(standing.gpa).toBe(1);
  });

  it('does not touch the marks it was handed', () => {
    // The caller holds the real result and ranks a copy. If this ever wrote
    // through, a report card would start claiming a zero nobody entered.
    const marks = [sub('Maths', null), parted('Science', SCIENCE, { MCQ: 20 })];
    missingAsZero(marks);
    expect(marks[0].marks).toBeNull();
    expect(marks[1].parts).toEqual({ MCQ: 20 });
  });
});

// ---------------------------------------------------------------------------

describe('tallyPaper', () => {
  /** One student's paper out of 100, marked as a whole. */
  const sat = (marks: number | null): SubjectMark =>
    ({ subjectId: 'MATH', subjectName: 'Mathematics', fullMarks: 100, marks });
  const away: SubjectMark =
    { subjectId: 'MATH', subjectName: 'Mathematics', fullMarks: 100, marks: null, absent: true };

  it('counts nobody when nobody sits the paper', () => {
    expect(tallyPaper([])).toEqual({
      onRoll: 0, appeared: 0, absent: 0, waiting: 0,
      passed: 0, failed: 0, highest: null, average: null,
    });
  });

  it('counts a finished paper', () => {
    const t = tallyPaper([sat(80), sat(33), sat(32), sat(10)]);
    expect(t.onRoll).toBe(4);
    expect(t.appeared).toBe(4);
    expect(t.passed).toBe(2);       // 33 is the pass mark, so 33 passes
    expect(t.failed).toBe(2);
    expect(t.highest).toBe(80);
    expect(t.average).toBe((80 + 33 + 32 + 10) / 4);
  });

  it('keeps absent apart from failed', () => {
    // The decision this whole function turns on. The marksheet still grades
    // an absent student F -- that is gradeForSubject's business and it is
    // unchanged -- but a teacher reading "failed" means scripts that fell
    // short, not scripts that were never written.
    const t = tallyPaper([sat(70), away, away]);
    expect(t.appeared).toBe(1);
    expect(t.passed).toBe(1);
    expect(t.failed).toBe(0);
    expect(t.absent).toBe(2);
    // and the marksheet has not changed its mind
    expect(gradeForSubject(away).letter).toBe('F');
  });

  it('does not count an unmarked student as failed', () => {
    // Half way through keying in, a fail count that includes the untouched
    // would read as a disaster and then quietly melt away.
    const t = tallyPaper([sat(70), sat(null), sat(null)]);
    expect(t.appeared).toBe(1);
    expect(t.waiting).toBe(2);
    expect(t.failed).toBe(0);
  });

  it('does not count a part-entered paper as failed', () => {
    const components: Component[] = [
      { name: 'CQ', max: 70, pass: 23 },
      { name: 'MCQ', max: 30, pass: 10 },
    ];
    const parts: Parts = { CQ: 60, MCQ: null };   // the MCQ has not arrived
    const half: SubjectMark = {
      subjectId: 'MATH', subjectName: 'Mathematics', fullMarks: 100,
      marks: null, components, parts,
    };
    const t = tallyPaper([half]);
    expect(t.waiting).toBe(1);
    expect(t.appeared).toBe(0);
    expect(t.failed).toBe(0);
  });

  it('fails a paper that passed on total but failed a component', () => {
    // 60 + 8 is 68 out of 100 and still a fail, because the MCQ pass is 10.
    const components: Component[] = [
      { name: 'CQ', max: 70, pass: 23 },
      { name: 'MCQ', max: 30, pass: 10 },
    ];
    const t = tallyPaper([{
      subjectId: 'MATH', subjectName: 'Mathematics', fullMarks: 100,
      marks: null, components, parts: { CQ: 60, MCQ: 8 },
    }]);
    expect(t.appeared).toBe(1);
    expect(t.failed).toBe(1);
    expect(t.passed).toBe(0);
    expect(t.highest).toBe(68);     // it still counts as a mark
  });

  it('counts everyone exactly once', () => {
    const t = tallyPaper([sat(90), sat(5), sat(null), away]);
    expect(t.appeared + t.absent + t.waiting).toBe(t.onRoll);
    expect(t.passed + t.failed).toBe(t.appeared);
  });

  it('takes the highest and the average from those who appeared only', () => {
    // An absent student must not drag the average down as a zero: they sat
    // nothing, so there is no mark of theirs to average.
    const t = tallyPaper([sat(60), sat(40), away, sat(null)]);
    expect(t.highest).toBe(60);
    expect(t.average).toBe(50);
  });
});

describe('passRate', () => {
  const sat = (marks: number | null): SubjectMark =>
    ({ subjectId: 'MATH', subjectName: 'Mathematics', fullMarks: 100, marks });

  it('is null before anybody has appeared', () => {
    expect(passRate(tallyPaper([]))).toBeNull();
    expect(passRate(tallyPaper([sat(null)]))).toBeNull();
  });

  it('is out of those who appeared, not those on the roll', () => {
    const away: SubjectMark =
      { subjectId: 'MATH', subjectName: 'Mathematics', fullMarks: 100, marks: null, absent: true };
    expect(passRate(tallyPaper([sat(50), sat(10), away, away]))).toBe(50);
  });

  it('is 100 when everyone who sat it passed', () => {
    expect(passRate(tallyPaper([sat(50), sat(90)]))).toBe(100);
  });
});
