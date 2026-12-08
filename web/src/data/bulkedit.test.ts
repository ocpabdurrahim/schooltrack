import { describe, expect, it } from 'vitest';
import {
  COLUMNS, cellsFor, changesIn, describe as describeEdit, parseRolls, planFor, rowFor, wantedRoll,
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
      rollNo: 12, fullName: 'Ishrat Jahan', fatherName: 'Karim', motherName: 'Fatema',
      mobileNo: '01711000000', dob: '2011-03-05', regNo: 'R-9', groupName: 'Science',
      religion: 'Islam', gender: 'F', bloodGroup: 'B+',
    }));
    expect(row).toEqual([
      '12', 'Ishrat Jahan', 'Karim', 'Fatema', '01711000000',
      '2011-03-05', 'R-9', 'Science', 'Islam', 'F', 'B+',
    ]);
  });

  it('leaves a box empty for a field the record does not carry', () => {
    // Not the word "undefined", which is what a careless template gives you
    // and what the office would then dutifully save back.
    expect(rowFor(student())).toEqual(['1', 'Hasan Ali', '', '', '', '', '', '', '', '', '']);
  });

  it('gives one row per student, in the order handed to it', () => {
    const got = cellsFor([student({ rollNo: 1 }), student({ studentId: 's2', rollNo: 2 })]);
    expect(got.map((r) => r[0])).toEqual(['1', '2']);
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
