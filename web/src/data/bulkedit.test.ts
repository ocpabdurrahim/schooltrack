import { describe, expect, it } from 'vitest';
import {
  type Choices, type RowFilter,
  COLUMNS, COLUMN_KEYS, NO_CHOICES, NO_FILTER, cellsFor, changesIn, describe as describeEdit,
  fillMissingBanglaCells, isNarrowed, mergePlans, mergeView, optionsFor, parseRolls, planFor, rowFor, rowsKept,
  shownColumns, valuesIn, viewOf, wantedColumns, wantedRoll,
} from './bulkedit';
import type { StudentDetail } from './people';

/**
 * The page that corrects a whole section at once.
 *
 * Most of these guard against a SILENT wrong answer rather than a crash: a
 * mark of a good page here is that it refuses, loudly, rather than saving
 * something nobody meant.
 */

const student = (over: Partial<StudentDetail> = {}): StudentDetail => ({
  studentId: 's1',
  fullName: 'Hasan Ali',
  rollNo: 1,
  classId: '91',
  className: 'Class 9',
  section: 'A',
  status: 'A',
  ...over,
});

/** A row as the grid would hold it for this student, with one cell changed. */
function rowWith(s: StudentDetail, key: string, value: string): string[] {
  const row = rowFor(s);
  row[COLUMNS.findIndex((c) => c.key === key)] = value;
  return row;
}

describe('rowFor', () => {
  it('lays a record out in the grid\'s own column order', () => {
    const row = rowFor(student({
      rollNo: 12, fullName: 'Ishrat Jahan', fullNameBn: 'ইশরাত জাহান', fatherName: 'Karim', motherName: 'Fatema',
      mobileNo: '01711000000', dob: '2011-03-05', admissionDate: '2026-07-05', regNo: 'R-9', groupName: 'Science',
      religion: 'Islam', gender: 'F', bloodGroup: 'B+',
      privilege: 'Half fee', optionalSubjectId: 'AGRI', session: '2026',
    }));
    expect(row).toEqual([
      '12', 'Ishrat Jahan', 'ইশরাত জাহান', 'Karim', 'Fatema', '01711000000',
      '2011-03-05', '2026-07-05', 'R-9', 'Science', 'Islam', 'F', 'B+',
      'Half fee', 'Running', 'AGRI', '2026',
    ]);
  });

  it('leaves a box empty for a field the record does not carry', () => {
    // Not the word "undefined", which is what a careless template gives you
    // and what the office would then dutifully save back.
    // Category and Status are exceptions: blank means General / Running.
    expect(rowFor(student()))
      .toEqual(['1', 'Hasan Ali', '', '', '', '', '', '', '', '', '', '', '', 'General', 'Running', '', '']);
  });

  it('gives one row per student, in the order handed to it', () => {
    const got = cellsFor([student({ rollNo: 1 }), student({ studentId: 's2', rollNo: 2 })]);
    expect(got.map((r) => r[0])).toEqual(['1', '2']);
  });

  it('fills blank bangla name cells while preserving saved bangla names', () => {
    const bnAt = COLUMNS.findIndex((c) => c.field === 'fullNameBn');
    const s1 = student({ studentId: 's1', rollNo: 1, fullName: 'Hasan Ali' });
    const s2 = student({ studentId: 's2', rollNo: 2, fullName: 'Ishrat Jahan', fullNameBn: 'ইশরাত জাহান (সংরক্ষিত)' });
    const { cells, filled } = fillMissingBanglaCells(
      cellsFor([s1, s2]),
      [s1, s2],
      (n) => `BN:${n ?? ''}`,
    );
    expect(filled).toBe(1);
    expect(cells[0][bnAt]).toBe('BN:Hasan Ali');
    expect(cells[1][bnAt]).toBe('ইশরাত জাহান (সংরক্ষিত)');
  });
});

describe('parseRolls', () => {
  it('means everybody when nothing is asked for', () => {
    expect(parseRolls('').wanted).toBeNull();
    expect(parseRolls('   ').wanted).toBeNull();
    expect(parseRolls('all').wanted).toBeNull();
    expect(parseRolls('ALL').wanted).toBeNull();
  });

  it('reads one roll, a run, and a mixture', () => {
    expect([...parseRolls('12').wanted!]).toEqual([12]);
    expect([...parseRolls('5-8').wanted!]).toEqual([5, 6, 7, 8]);
    expect([...parseRolls('1,4,9-11').wanted!].sort((a, b) => a - b)).toEqual([1, 4, 9, 10, 11]);
  });

  it('reads a run written backwards as the same run', () => {
    // The office means the students between those two numbers either way.
    expect([...parseRolls('8-5').wanted!].sort((a, b) => a - b)).toEqual([5, 6, 7, 8]);
  });

  it('refuses what is not a roll, rather than quietly showing everybody', () => {
    // The dangerous version of this returns "no filter" for a typo, and the
    // office edits the whole section believing it is editing five of them.
    expect(parseRolls('abc').problem).toContain('not a roll');
    expect(parseRolls('1,abc').problem).toContain('not a roll');
    expect(parseRolls('0').problem).toContain('roll 0');
    expect(parseRolls('abc').wanted).toBeNull();
  });

  it('refuses a run too wide to be a section', () => {
    expect(parseRolls('1-100000').problem).toContain('too wide');
  });

  it('matches only the rolls asked for, and every roll when none were', () => {
    const { wanted } = parseRolls('2,5');
    expect(wantedRoll(wanted, 2)).toBe(true);
    expect(wantedRoll(wanted, 3)).toBe(false);
    expect(wantedRoll(null, 999)).toBe(true);
  });
});

describe('changesIn', () => {
  it('finds nothing to do in a row nobody touched', () => {
    const s = student({ mobileNo: '01711000000', groupName: 'Science' });
    expect(changesIn(s, rowFor(s))).toEqual({ changes: {}, problems: [] });
  });

  it('carries only what changed', () => {
    const s = student({ fatherName: 'Karim' });
    const got = changesIn(s, rowWith(s, 'mobile', '01711000000'));
    expect(got.changes).toEqual({ mobileNo: '01711000000' });
  });

  it('empties a field on purpose when the box is cleared', () => {
    // The reason saveStudentEdits exists: saveStudent() would drop this and
    // leave the wrong number in place while reporting that it saved.
    const s = student({ mobileNo: '01711000000' });
    expect(changesIn(s, rowWith(s, 'mobile', '')).changes).toEqual({ mobileNo: '' });
  });

  it('will not let a name or a roll be emptied', () => {
    const s = student();
    expect(changesIn(s, rowWith(s, 'name', '')).problems[0]).toContain('cannot be left empty');
    expect(changesIn(s, rowWith(s, 'roll', '')).problems[0]).toContain('cannot be left empty');
    expect(changesIn(s, rowWith(s, 'name', '')).changes).toEqual({});
  });

  it('refuses a date it cannot read instead of erasing the one on file', () => {
    // normalDate answers '' for an unreadable date. Treating that as "clear
    // it" is how a date of birth is lost to a slip of the finger -- and the
    // date of birth is what a parent needs to find a result on the public
    // page, so losing one is not a cosmetic fault.
    const s = student({ dob: '2011-03-05' });
    const got = changesIn(s, rowWith(s, 'date of birth', '31/31/2011'));
    expect(got.problems[0]).toContain('not a date');
    expect(got.changes).toEqual({});
  });

  it('reads a date the way the school writes it', () => {
    const s = student({ dob: '2011-03-05' });
    expect(changesIn(s, rowWith(s, 'date of birth', '06/04/2011')).changes)
      .toEqual({ dob: '2011-04-06' });
  });

  it('refuses a sex it cannot read instead of erasing it', () => {
    const s = student({ gender: 'F' });
    expect(changesIn(s, rowWith(s, 'sex', 'X')).problems[0]).toContain('not M or F');
    expect(changesIn(s, rowWith(s, 'sex', 'girl')).changes).toEqual({});
  });

  it('refuses a roll that is not a number', () => {
    const s = student();
    expect(changesIn(s, rowWith(s, 'roll', '12a')).problems[0]).toContain('not a roll number');
    expect(changesIn(s, rowWith(s, 'roll', '0')).problems[0]).toContain('not a roll number');
  });

  it('counts a differently spelt group as unchanged', () => {
    // "sci" and "Science" are the same stream. Writing one over the other
    // would churn the audit stamp on records nobody edited.
    const s = student({ groupName: 'Science' });
    expect(changesIn(s, rowWith(s, 'group', 'sci')).changes).toEqual({});
    expect(changesIn(s, rowWith(s, 'group', 'commerce')).changes)
      .toEqual({ groupName: 'Business Studies' });
  });

  it('counts a differently spelt religion as unchanged', () => {
    const s = student({ religion: 'Islam' });
    expect(changesIn(s, rowWith(s, 'religion', 'muslim')).changes).toEqual({});
    expect(changesIn(s, rowWith(s, 'religion', 'hindu')).changes).toEqual({ religion: 'Hindu' });
  });

  it('ignores space typed round a value', () => {
    const s = student({ fatherName: 'Karim' });
    expect(changesIn(s, rowWith(s, "father's name", '  Karim  ')).changes).toEqual({});
  });
});

describe('planFor', () => {
  const a = student({ studentId: 's1', fullName: 'Hasan Ali', rollNo: 1 });
  const b = student({ studentId: 's2', fullName: 'Ishrat Jahan', rollNo: 2 });
  const section = [a, b].map((s) => ({
    studentId: s.studentId, rollNo: s.rollNo, fullName: s.fullName,
  }));

  it('plans nothing for a section nobody touched', () => {
    expect(planFor([a, b], cellsFor([a, b]), section))
      .toEqual({ edits: [], problems: [] });
  });

  it('carries each edit on its own studentId, never on its position', () => {
    // The failure this guards: a grid that wrote back by position puts one
    // child's details on another child's record and reports success.
    const cells = cellsFor([a, b]);
    cells[1][COLUMNS.findIndex((c) => c.key === 'mobile')] = '01711000000';
    const got = planFor([a, b], cells, section);
    expect(got.edits).toHaveLength(1);
    expect(got.edits[0].studentId).toBe('s2');
    expect(got.edits[0].fullName).toBe('Ishrat Jahan');
  });

  it('refuses two children on one roll, and saves nothing at all', () => {
    const cells = cellsFor([a, b]);
    cells[0][0] = '2';          // Hasan onto Ishrat's roll
    const got = planFor([a, b], cells, section);
    expect(got.problems[0]).toBe('Roll 2 would belong to Hasan Ali and Ishrat Jahan.');
    // Not "save the good rows": a half-applied renumbering is worse than none,
    // because the office cannot see which half went in.
    expect(got.edits).toEqual([]);
  });

  it('notices a clash with a student the roll filter left off the screen', () => {
    // Filtered to roll 1, so Ishrat is not on screen at all -- but she is
    // still in the section, and quick entry looks students up BY ROLL.
    const cells = cellsFor([a]);
    cells[0][0] = '2';
    const got = planFor([a], cells, section);
    expect(got.problems[0]).toContain('Roll 2 would belong to');
  });

  it('allows two students to swap rolls', () => {
    const cells = cellsFor([a, b]);
    cells[0][0] = '2';
    cells[1][0] = '1';
    const got = planFor([a, b], cells, section);
    expect(got.problems).toEqual([]);
    expect(got.edits.map((e) => [e.studentId, e.changes.rollNo]))
      .toEqual([['s1', '2'], ['s2', '1']]);
  });

  it('names the child in every problem it reports', () => {
    const cells = cellsFor([a, b]);
    cells[0][COLUMNS.findIndex((c) => c.key === 'date of birth')] = 'rubbish';
    expect(planFor([a, b], cells, section).problems[0]).toMatch(/^Hasan Ali: /);
  });

  it('saves nothing while any row has a problem', () => {
    const cells = cellsFor([a, b]);
    cells[0][COLUMNS.findIndex((c) => c.key === 'sex')] = 'X';     // bad
    cells[1][COLUMNS.findIndex((c) => c.key === 'mobile')] = '017'; // good
    expect(planFor([a, b], cells, section).edits).toEqual([]);
  });
});

describe('describe', () => {
  it('says what an edit does in the office\'s own words', () => {
    expect(describeEdit({
      studentId: 's1', fullName: 'Hasan Ali', rollNo: 1,
      changes: { rollNo: '14', mobileNo: '' },
    })).toBe('roll → 14, mobile cleared');
  });
});

describe('category (fee privilege) and status', () => {
  it('shows General for a student who has none, rather than an empty box', () => {
    // Blank MEANS General -- privileges.ts says so, and every student added
    // before the field existed has a blank one and pays the card rate. An
    // empty column would invite somebody to "fill it in" for 78 children.
    const row = rowFor(student());
    expect(row[COLUMNS.findIndex((c) => c.key === 'category')]).toBe('General');
    expect(row[COLUMNS.findIndex((c) => c.key === 'status')]).toBe('Running');
  });

  it('writes nothing when General is left as it was', () => {
    expect(changesIn(student(), rowFor(student())).changes).toEqual({});
    const held = student({ privilege: 'Half fee' });
    expect(changesIn(held, rowFor(held)).changes).toEqual({});
  });

  it("reads the office's own words for an arrangement", () => {
    const s = student();
    expect(changesIn(s, rowWith(s, 'category', 'half')).changes)
      .toEqual({ privilege: 'Half fee' });
    expect(changesIn(s, rowWith(s, 'category', 'britti')).changes)
      .toEqual({ privilege: 'Scholarship' });
  });

  it('reads an emptied box as General, not as nothing', () => {
    // Clearing the field would ALSO read as General everywhere, but writing
    // the word says what was meant and survives somebody changing the
    // default later.
    const s = student({ privilege: 'Half fee' });
    expect(changesIn(s, rowWith(s, 'category', '')).changes)
      .toEqual({ privilege: 'General' });
  });

  it('takes an arrangement it has never heard of rather than dropping it', () => {
    // The record belongs to the school. normalPrivilege passes an unknown
    // word through, and so must this.
    const s = student();
    expect(changesIn(s, rowWith(s, 'category', 'Trustee ward')).changes)
      .toEqual({ privilege: 'Trustee ward' });
  });

  it('accepts Running, Irregular, Pending, Left on TC in status column and refuses rubbish', () => {
    const s = student();
    expect(changesIn(s, rowWith(s, 'status', 'Irregular')).changes)
      .toEqual({ studentStatus: 'Irregular' });
    expect(changesIn(s, rowWith(s, 'status', 'Pending')).changes)
      .toEqual({ studentStatus: 'Pending' });
    expect(changesIn(s, rowWith(s, 'status', 'Left on TC')).changes)
      .toEqual({ studentStatus: 'Left on TC' });
    const bad = changesIn(s, rowWith(s, 'status', 'Stopped'));
    expect(bad.problems[0]).toContain('Running, Irregular, Pending or Left on TC');
    expect(bad.changes).toEqual({});
  });
});

describe('4th subject', () => {
  /** The live school's two, streamed exactly as its own subject table has
   *  them: Higher Maths is Science's, Agriculture is the other two streams'. */
  const offered: Choices = {
    optionals: [
      {
        subjectId: 'HMATH', subjectName: 'HIGHER MATHS (4th)', classNames: ['Class 9'],
        fullMarks: 100, isOptional: true, sortOrder: 20, groupNames: ['Science'],
      },
      {
        subjectId: 'AGRI', subjectName: 'AGRICULTURE (4th)', classNames: ['Class 9'],
        fullMarks: 100, isOptional: true, sortOrder: 21,
        groupNames: ['Humanities', 'Business Studies'],
      },
    ],
  };
  /** Agriculture is this student's stream's paper. */
  const humanities = (over: Partial<StudentDetail> = {}) =>
    student({ groupName: 'Humanities', ...over });

  it('takes the code, in any case', () => {
    const s = humanities();
    expect(changesIn(s, rowWith(s, '4th subject', 'agri'), offered).changes)
      .toEqual({ optionalSubjectId: 'AGRI' });
  });

  it('REFUSES a paper this child\u2019s stream does not sit', () => {
    // The reason the check is per CHILD and not per class. Higher Maths is
    // Science's paper; giving it to a Humanities student passes any
    // class-level check and leaves them sitting NEITHER optional paper,
    // because excludedBy then shuts them out of Agriculture too.
    const s = humanities();
    const got = changesIn(s, rowWith(s, '4th subject', 'HMATH'), offered);
    expect(got.problems[0]).toBe('HIGHER MATHS (4th) is not offered to Humanities');
    expect(got.changes).toEqual({});
  });

  it('lets the Science stream have Higher Maths', () => {
    const s = student({ groupName: 'Science' });
    expect(changesIn(s, rowWith(s, '4th subject', 'HMATH'), offered).changes)
      .toEqual({ optionalSubjectId: 'HMATH' });
  });

  it("takes the paper's own name, however it is written", () => {
    // The office reads "Agriculture" off a register and should not have to
    // know the app calls it AGRI -- nor type the "(4th)" the subject list
    // carries so that it reads properly.
    const s = humanities();
    expect(changesIn(s, rowWith(s, '4th subject', 'agriculture'), offered).changes)
      .toEqual({ optionalSubjectId: 'AGRI' });
    expect(changesIn(s, rowWith(s, '4th subject', 'AGRICULTURE (4th)'), offered).changes)
      .toEqual({ optionalSubjectId: 'AGRI' });
    const sci = student({ groupName: 'Science' });
    expect(changesIn(sci, rowWith(sci, '4th subject', 'higher maths'), offered).changes)
      .toEqual({ optionalSubjectId: 'HMATH' });
  });

  it('REFUSES a paper this class is not offered', () => {
    // The whole reason this column needs a list. excludedBy() reads an id it
    // does not know as "this child's 4th subject is something else", which
    // shuts them out of EVERY optional paper -- a child silently missing
    // from a paper they sit, discovered when the marksheet is printed.
    const s = humanities();
    const got = changesIn(s, rowWith(s, '4th subject', 'PHYSICS'), offered);
    expect(got.problems[0]).toContain('is not a 4th subject here');
    expect(got.problems[0]).toContain('AGRI (AGRICULTURE (4th))');
    expect(got.changes).toEqual({});
  });

  it('refuses anything at all when the class is offered none', () => {
    const s = student();
    const got = changesIn(s, rowWith(s, '4th subject', 'AGRI'));
    expect(got.problems[0]).toContain('this class is offered none');
    expect(got.changes).toEqual({});
  });

  it('clears it, which leaves the child in every optional paper', () => {
    // Not the same as a wrong id. Empty is the documented neutral state:
    // nobody has recorded one. See StudentDetail.optionalSubjectId.
    const s = humanities({ optionalSubjectId: 'AGRI' });
    expect(changesIn(s, rowWith(s, '4th subject', ''), offered).changes)
      .toEqual({ optionalSubjectId: '' });
  });

  it('writes nothing when the code is left as it was', () => {
    const s = humanities({ optionalSubjectId: 'AGRI' });
    expect(changesIn(s, rowFor(s), offered).changes).toEqual({});
  });
});

describe('a box nobody touched', () => {
  const onlyAgri: Choices = {
    optionals: [{
      subjectId: 'AGRI', subjectName: 'AGRICULTURE (4th)', classNames: ['Class 9'],
      fullMarks: 100, isOptional: true, sortOrder: 21,
    }],
  };

  it('is not examined, so old data cannot block a different correction', () => {
    // This student's 4th subject is a paper the class no longer offers. That
    // is worth fixing, but it must not stop the office correcting a mobile
    // number three columns away -- which is what validating every box, every
    // time, would do.
    const s = student({ optionalSubjectId: 'RETIRED', mobileNo: '01711000000' });
    const got = changesIn(s, rowWith(s, 'mobile', '01722000000'), onlyAgri);
    expect(got.problems).toEqual([]);
    expect(got.changes).toEqual({ mobileNo: '01722000000' });
  });

  it('still refuses that same value once somebody does touch it', () => {
    const s = student({ optionalSubjectId: 'RETIRED' });
    const got = changesIn(s, rowWith(s, '4th subject', 'RETIRE'), onlyAgri);
    expect(got.problems[0]).toContain('is not a 4th subject here');
  });
});

// ---------------------------------------------------------------------------
// which columns are on screen

describe('shownColumns', () => {
  it('draws the picked columns in the STORED order, not the order they were picked', () => {
    const got = shownColumns(new Set(['mobile', 'roll']));
    expect(got.map(({ column }) => column.key)).toEqual(['roll', 'mobile']);
    // `at` is where the value really sits, which is what pairs a drawn box
    // with the field it writes to.
    expect(got.map(({ at }) => at)).toEqual([0, COLUMNS.findIndex((c) => c.key === 'mobile')]);
  });

  it('draws them all when nothing is picked, because an empty grid is nobody\'s wish', () => {
    expect(shownColumns(new Set()).map(({ column }) => column.key)).toEqual(COLUMN_KEYS);
  });

  it('ignores a column this page does not have', () => {
    expect(shownColumns(new Set(['roll', 'shoe size'])).map(({ column }) => column.key))
      .toEqual(['roll']);
  });
});

describe('viewOf and mergeView', () => {
  const a = student({ studentId: 's1', rollNo: 1, mobileNo: '01711000000', fatherName: 'Karim' });
  const b = student({ studentId: 's2', rollNo: 2, mobileNo: '01722000000', fatherName: 'Jalil' });
  const shown = shownColumns(new Set(['roll', 'mobile']));
  const mobile = COLUMNS.findIndex((c) => c.key === 'mobile');
  const father = COLUMNS.findIndex((c) => c.key === "father's name");

  it('hands the grid only the columns and the rows asked for', () => {
    expect(viewOf(cellsFor([a, b]), shown, [1])).toEqual([['2', '01722000000']]);
  });

  it('writes a typed box back onto the row it was drawn from', () => {
    const cells = cellsFor([a, b]);
    const next = mergeView(cells, shown, [1], [['2', '01799999999']]);
    expect(next[1][mobile]).toBe('01799999999');
    expect(next[0]).toEqual(cells[0]);
  });

  it('leaves a hidden column exactly as it was read', () => {
    // The failure this guards: a hidden column read as an EMPTIED one. An
    // empty box clears the field on this page, so narrowing the grid to one
    // column would wipe every other detail of everybody on screen and report
    // it as a correction.
    const cells = cellsFor([a, b]);
    expect(mergeView(cells, shown, [0, 1], viewOf(cells, shown, [0, 1]))).toEqual(cells);
  });

  it('drops a paste wider than the columns on screen', () => {
    const cells = cellsFor([a, b]);
    const next = mergeView(cells, shown, [0], [['1', '01700000000', 'Dhaka', 'rubbish']]);
    expect(next[0][father]).toBe('Karim');          // not "Dhaka"
    expect(next[0]).toHaveLength(COLUMNS.length);
  });
});

describe('wantedColumns', () => {
  it('means all of them when nothing has been stored', () => {
    expect([...wantedColumns(null)]).toEqual(COLUMN_KEYS);
  });

  it('reads back what was stored and migrates legacy fee privilege key to category', () => {
    expect([...wantedColumns('roll|mobile')]).toEqual(['roll', 'mobile']);
    expect([...wantedColumns('roll|fee privilege')]).toEqual(['roll', 'category']);
  });

  it('falls back to all of them rather than leaving a grid with no columns', () => {
    expect([...wantedColumns('shoe size|house')]).toEqual(COLUMN_KEYS);
  });
});

// ---------------------------------------------------------------------------
// which rows are on screen

describe('keeps and rowsKept', () => {
  const sci = student({
    studentId: 's1', rollNo: 1, fullName: 'Hasan Ali',
    groupName: 'science', religion: 'islam', gender: 'M',
  });
  const hum = student({
    studentId: 's2', rollNo: 9, fullName: 'Ishrat Jahan',
    groupName: 'Humanities', religion: 'Hindu', gender: 'F', privilege: 'Half fee',
  });
  const filter = (over: Partial<RowFilter> = {}): RowFilter => ({ ...NO_FILTER, ...over });

  it('keeps everybody while nothing is asked for', () => {
    expect(isNarrowed(NO_FILTER)).toBe(false);
    expect(rowsKept([sci, hum], NO_FILTER)).toEqual([0, 1]);
  });

  it('matches a group however the record spells it', () => {
    // "science" in the database and "Science" on the filter are one group.
    // Compare them raw and the filter answers "no students" for a whole
    // section, which reads as a fault rather than as a spelling.
    expect(rowsKept([sci, hum], filter({ group: 'Science' }))).toEqual([0]);
    expect(isNarrowed(filter({ group: 'Science' }))).toBe(true);
  });

  it('matches a religion however the record spells it', () => {
    expect(rowsKept([sci, hum], filter({ religion: 'Islam' }))).toEqual([0]);
  });

  it('counts a blank category as General, the way the rest of the app does', () => {
    expect(rowsKept([sci, hum], filter({ privilege: 'General' }))).toEqual([0]);
    expect(rowsKept([sci, hum], filter({ privilege: 'Half fee' }))).toEqual([1]);
  });

  it('takes rolls, a name, and both at once', () => {
    expect(rowsKept([sci, hum], filter({ rolls: new Set([9]) }))).toEqual([1]);
    expect(rowsKept([sci, hum], filter({ text: 'ishrat' }))).toEqual([1]);
    expect(rowsKept([sci, hum], filter({ text: 'ishrat', gender: 'M' }))).toEqual([]);
  });

  it('answers POSITIONS, which is what pairs a row with its cells', () => {
    expect(rowsKept([sci, hum], filter({ gender: 'F' }))).toEqual([1]);
  });
});

describe('valuesIn', () => {
  const sci = student({ studentId: 's1', groupName: 'science' });
  const hum = student({ studentId: 's2', groupName: 'Humanities', privilege: 'Half fee' });

  it('offers only what the rows in hand actually hold', () => {
    expect(valuesIn([sci, hum], 'groupName')).toEqual(['Humanities', 'Science']);
  });

  it('offers nothing for a field nobody has filled in', () => {
    expect(valuesIn([sci, hum], 'bloodGroup')).toEqual([]);
  });

  it('shows General for the children with no arrangement recorded', () => {
    expect(valuesIn([sci, hum], 'privilege')).toEqual(['General', 'Half fee']);
  });
});

// ---------------------------------------------------------------------------
// several sections at once

describe('mergePlans', () => {
  const edit = {
    studentId: 's1', fullName: 'Hasan Ali', rollNo: 1, changes: { mobileNo: '01711000000' },
  };
  const clash = 'Roll 2 would belong to Hasan Ali and Ishrat Jahan.';

  it('says which section a problem is in, when more than one is up', () => {
    expect(mergePlans([{ label: 'Class 9 A', plan: { edits: [], problems: [clash] } }]).problems)
      .toEqual([`Class 9 A — ${clash}`]);
  });

  it('leaves a lone section\'s problems in their own words', () => {
    expect(mergePlans([{ plan: { edits: [], problems: [clash] } }]).problems).toEqual([clash]);
  });

  it('gathers the edits of every section when they are all sound', () => {
    const got = mergePlans([
      { label: 'A', plan: { edits: [edit], problems: [] } },
      { label: 'B', plan: { edits: [{ ...edit, studentId: 's9' }], problems: [] } },
    ]);
    expect(got.edits.map((e) => e.studentId)).toEqual(['s1', 's9']);
    expect(got.problems).toEqual([]);
  });

  it('saves nothing ANYWHERE while one section is wrong', () => {
    // Half a renumbering applied across a class is worse than none: the
    // office cannot see which half went in. Same reason planFor itself
    // returns no edits once it has a problem.
    const got = mergePlans([
      { label: 'A', plan: { edits: [edit], problems: [] } },
      { label: 'B', plan: { edits: [], problems: [clash] } },
    ]);
    expect(got.edits).toEqual([]);
    expect(got.problems).toEqual([`B — ${clash}`]);
  });
});

// ---------------------------------------------------------------------------
// the columns that are a list rather than a box

describe('optionsFor', () => {
  const column = (key: string) => COLUMNS.find((c) => c.key === key)!;
  const offered: Choices = {
    optionals: [
      {
        subjectId: 'HMATH', subjectName: 'HIGHER MATHS (4th)', classNames: ['Class 9'],
        fullMarks: 100, isOptional: true, sortOrder: 20, groupNames: ['Science'],
      },
      {
        subjectId: 'AGRI', subjectName: 'AGRICULTURE (4th)', classNames: ['Class 9'],
        fullMarks: 100, isOptional: true, sortOrder: 21,
        groupNames: ['Humanities', 'Business Studies'],
      },
    ],
  };

  it('says a sex the way the student form says it, and stores M or F', () => {
    expect(optionsFor(column('sex'), NO_CHOICES))
      .toEqual([{ value: 'M', label: 'Male' }, { value: 'F', label: 'Female' }]);
  });

  it('offers the three groups, the three religions and the four arrangements', () => {
    expect(optionsFor(column('group'), NO_CHOICES)?.map((o) => o.value))
      .toEqual(['Science', 'Humanities', 'Business Studies']);
    expect(optionsFor(column('religion'), NO_CHOICES)?.map((o) => o.value))
      .toEqual(['Islam', 'Hindu', 'Other']);
    expect(optionsFor(column('category'), NO_CHOICES)?.map((o) => o.value))
      .toEqual(['General', 'Scholarship', 'Donor family', 'Half fee']);
    expect(optionsFor(column('status'), NO_CHOICES)?.map((o) => o.value))
      .toEqual(['Running', 'Irregular', 'Pending', 'Left on TC']);
  });

  it('shows a 4th subject by NAME and stores it by id', () => {
    // The office reads "Agriculture" off a register; AGRI is the app's
    // business. It is also the column where a wrong id is invisible -- it
    // shuts a child out of every optional paper at once -- so it is the one
    // that most deserves not to be typed.
    expect(optionsFor(column('4th subject'), offered)).toEqual([
      { value: 'HMATH', label: 'HIGHER MATHS (4th)' },
      { value: 'AGRI', label: 'AGRICULTURE (4th)' },
    ]);
  });

  it('offers no 4th subject to a class that sits none', () => {
    expect(optionsFor(column('4th subject'), NO_CHOICES)).toEqual([]);
  });

  it('leaves every other column a box', () => {
    for (const key of ['roll', 'name', "father's name", 'mother\'s name', 'mobile',
      'date of birth', 'reg no', 'blood']) {
      expect(optionsFor(column(key), offered)).toBeUndefined();
    }
  });
});
