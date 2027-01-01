import { describe, expect, it } from 'vitest';
import {
  EMPTY_FILTERS,
  UNSET,
  activeFilterCount,
  filterOptionsFor,
  filterStudents,
  hasChoices,
  matchesStudent,
  normalSex,
  searchNeedle,
  sexLabel,
  studentExportRows,
  type SearchableStudent,
} from './studentsearch';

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
  extra: Partial<SearchableStudent> = {},
): SearchableStudent => ({ studentId, fullName, rollNo, regNo, ...extra });

// A section shaped like the one that broke: dense, consecutive registration
// numbers, all sharing most of their digits. Invented, like every name here.
const classNine = [
  stu('s1', 'Mitu Akter', 1, '900001', {
    groupName: 'Science', gender: 'F', religion: 'Islam',
    optionalSubjectId: 'HIGHER_MATHS', privilege: 'Scholarship', bloodGroup: 'A+', session: '2026',
  }),
  stu('s2', 'Rony Das', 10, '900010', {
    groupName: 'Science', gender: 'M', religion: 'Hindu',
    optionalSubjectId: 'AGRI', privilege: '', bloodGroup: 'b+', session: '2027',
  }),
  stu('s3', 'Sabbir Ahmed', 7, '900002', {
    groupName: 'sci', gender: 'male', religion: 'muslim',
    optionalSubjectId: 'HIGHER_MATHS', privilege: 'Half fee', bloodGroup: 'O+',
  }),
  stu('s4', 'Tahmina Begum', 12, '900003', {
    groupName: 'Humanities', gender: 'female', religion: 'Islam',
    optionalSubjectId: null, privilege: 'Donor family', bloodGroup: null,
    studentStatus: 'Irregular',
  }),
  stu('s5', 'Kamal Uddin', 2, null, {
    groupName: '', gender: null, religion: 'Other',
    optionalSubjectId: '', privilege: null, bloodGroup: '',
  }),
];

const found = (needle: string) =>
  classNine.filter((s) => matchesStudent(s, searchNeedle(needle))).map((s) => s.fullName);

const filtered = (patch: Partial<typeof EMPTY_FILTERS>) =>
  filterStudents(classNine, { ...EMPTY_FILTERS, ...patch }).map((s) => s.fullName);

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

describe('attribute filters for group, sex, religion, 4th subject, privilege and blood group', () => {
  it('normalises sex spellings and formats labels', () => {
    expect(normalSex('male')).toBe('M');
    expect(normalSex('F')).toBe('F');
    expect(normalSex('  ')).toBe('');
    expect(sexLabel('M')).toBe('Male');
    expect(sexLabel('F')).toBe('Female');
  });

  it('filters by group using normalised names and supports unset', () => {
    expect(filtered({ group: 'Science' })).toEqual(['Mitu Akter', 'Rony Das', 'Sabbir Ahmed']);
    expect(filtered({ group: 'Humanities' })).toEqual(['Tahmina Begum']);
    expect(filtered({ group: UNSET })).toEqual(['Kamal Uddin']);
  });

  it('filters by sex using normalised M/F and supports unset', () => {
    expect(filtered({ gender: 'F' })).toEqual(['Mitu Akter', 'Tahmina Begum']);
    expect(filtered({ gender: 'M' })).toEqual(['Rony Das', 'Sabbir Ahmed']);
    expect(filtered({ gender: UNSET })).toEqual(['Kamal Uddin']);
  });

  it('filters by religion using normalised names', () => {
    expect(filtered({ religion: 'Islam' })).toEqual(['Mitu Akter', 'Sabbir Ahmed', 'Tahmina Begum']);
    expect(filtered({ religion: 'Hindu' })).toEqual(['Rony Das']);
    expect(filtered({ religion: 'Other' })).toEqual(['Kamal Uddin']);
  });

  it('filters by 4th subject and lets the office find students with none set', () => {
    expect(filtered({ optionalSubjectId: 'HIGHER_MATHS' })).toEqual(['Mitu Akter', 'Sabbir Ahmed']);
    expect(filtered({ optionalSubjectId: 'AGRI' })).toEqual(['Rony Das']);
    expect(filtered({ optionalSubjectId: UNSET })).toEqual(['Tahmina Begum', 'Kamal Uddin']);
  });

  it('filters by session including unset students', () => {
    expect(filtered({ session: '2026' })).toEqual(['Mitu Akter']);
    expect(filtered({ session: '2027' })).toEqual(['Rony Das']);
    expect(filtered({ session: UNSET })).toEqual(['Sabbir Ahmed', 'Tahmina Begum', 'Kamal Uddin']);
  });

  it('filters by category treating blank as General', () => {
    expect(filtered({ privilege: 'General' })).toEqual(['Rony Das', 'Kamal Uddin']);
    expect(filtered({ privilege: 'Half fee' })).toEqual(['Sabbir Ahmed']);
    expect(filtered({ privilege: 'Scholarship' })).toEqual(['Mitu Akter']);
    expect(filtered({ studentStatus: 'Irregular' })).toEqual(['Tahmina Begum']);
  });

  it('filters by blood group ignoring case and whitespace, and supports unset', () => {
    expect(filtered({ bloodGroup: 'B+' })).toEqual(['Rony Das']);
    expect(filtered({ bloodGroup: UNSET })).toEqual(['Tahmina Begum', 'Kamal Uddin']);
  });

  it('combines text search with multiple attribute filters', () => {
    expect(filtered({ group: 'Science', gender: 'M', religion: 'Islam' })).toEqual(['Sabbir Ahmed']);
    expect(filtered({ group: 'Science', text: 'mitu' })).toEqual(['Mitu Akter']);
    expect(filtered({ group: 'Science', text: 'tahmina' })).toEqual([]);
  });

  it('collects distinct choices present and counts active filters', () => {
    const opts = filterOptionsFor(classNine);
    expect(opts.groups).toEqual({ values: ['Humanities', 'Science'], hasUnset: true });
    expect(opts.genders).toEqual({ values: ['F', 'M'], hasUnset: true });
    expect(opts.religions).toEqual({ values: ['Hindu', 'Islam', 'Other'], hasUnset: false });
    expect(opts.optionals).toEqual({ values: ['AGRI', 'HIGHER_MATHS'], hasUnset: true });
    expect(opts.privileges).toEqual({
      values: ['Donor family', 'General', 'Half fee', 'Scholarship'],
      hasUnset: false,
    });
    expect(opts.bloodGroups).toEqual({ values: ['A+', 'B+', 'O+'], hasUnset: true });
    expect(hasChoices({ values: ['Islam'], hasUnset: false })).toBe(false);
    expect(hasChoices({ values: ['Islam'], hasUnset: true })).toBe(true);
    expect(activeFilterCount(EMPTY_FILTERS)).toBe(0);
    expect(activeFilterCount({ ...EMPTY_FILTERS, group: 'Science', gender: 'F' })).toBe(2);
  });
});

describe('studentExportRows', () => {
  it('exports only the given filtered students with normalised labels and optional attendance/fees', () => {
    const filteredList = filterStudents(classNine, {
      ...EMPTY_FILTERS,
      group: 'Science',
      gender: 'F',
    }).map((s) => ({
      ...s,
      className: 'Class 9',
      section: 'A',
      rollNo: 1,
      session: '2026',
      fatherName: 'Rafiqul Islam',
      mobileNo: '01700000000',
      status: 'A' as const,
    }));

    const rows = studentExportRows(filteredList, {
      subjectName: new Map([['HIGHER_MATHS', 'Higher Mathematics']]),
      attendance: new Map([['s1', { present: 18, marked: 20, percent: 90 }]]),
      includeAttendance: true,
      fees: new Map([['s1', { paid: 1200, due: 400 }]]),
      includeMoney: true,
    });

    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual([
      'Roll', 'Name', 'Bangla Name', 'Student ID', 'Reg No', 'Class', 'Section', 'Session',
      'Group', 'Sex', 'Religion', '4th Subject', 'Category',
      'Blood Group', 'Date of Birth', 'Admission Date', "Father's Name", "Mother's Name",
      'Mobile No', 'Status', 'Present Days', 'Marked Days', 'Attendance %',
      'Paid', 'Due',
    ]);
    expect(rows[1]).toEqual([
      1, 'Mitu Akter', 'মিতু আক্তার', 's1', '900001', 'Class 9', 'A', '2026',
      'Science', 'Female', 'Islam', 'Higher Mathematics', 'Scholarship',
      'A+', '', '', 'Rafiqul Islam', '', '01700000000', 'Running',
      18, 20, 90, 1200, 400,
    ]);
  });
});
