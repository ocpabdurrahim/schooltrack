import { describe, expect, it } from 'vitest';
import {
  PUBLIC_STAFF_KEYS,
  cleanCommittee,
  countStaff,
  groupPublicStaff,
  hasDrift,
  hasFigures,
  isHeadTeacher,
  mapLink,
  nextIndex,
  orderSlides,
  publishableStaff,
  safeLink,
  sortForDisplay,
  splitSubject,
  staffDrift,
  tidyFigures,
  toPublicStaff,
  wholeNumber,
} from './publicfigures';

describe('a figure on a public page', () => {
  it('is a whole number at or above zero, whatever was typed', () => {
    expect(wholeNumber(128)).toBe(128);
    expect(wholeNumber('128')).toBe(128);
    expect(wholeNumber(' 128 ')).toBe(128);
    expect(wholeNumber(12.9)).toBe(12);
  });

  it('becomes zero rather than showing nonsense to the street', () => {
    expect(wholeNumber('twelve')).toBe(0);
    expect(wholeNumber('12a')).toBe(0);
    expect(wholeNumber(-5)).toBe(0);
    expect(wholeNumber(null)).toBe(0);
    expect(wholeNumber(undefined)).toBe(0);
    expect(wholeNumber(Infinity)).toBe(0);
    expect(wholeNumber(NaN)).toBe(0);
  });

  it('tidies a whole stored record, including one written before the field existed', () => {
    expect(tidyFigures({ students: '128' as unknown as number })).toEqual({
      students: 128, teachers: 0, nonTeaching: 0, classes: 0, countedOn: '',
    });
    expect(tidyFigures(null)).toEqual({
      students: 0, teachers: 0, nonTeaching: 0, classes: 0, countedOn: '',
    });
  });

  it('shows the strip only when there is a figure in it', () => {
    expect(hasFigures(tidyFigures(null))).toBe(false);
    expect(hasFigures(tidyFigures({ students: 128 }))).toBe(true);
    expect(hasFigures(tidyFigures({ classes: 5 }))).toBe(true);
  });
});

describe('counting the staff', () => {
  const staff = [
    { staffType: 'TEACHING', staffStatus: 'ACTIVE' },
    { staffType: 'TEACHING', staffStatus: 'ON_LEAVE' },
    { staffType: 'NON_TEACHING', staffStatus: 'ACTIVE' },
    { staffType: 'TEACHING', staffStatus: 'LEFT' },
    { staffType: 'NON_TEACHING', staffStatus: 'LEFT' },
  ];

  it('leaves out anybody who has left, because they are not working here', () => {
    expect(countStaff(staff)).toEqual({ teachers: 2, nonTeaching: 1 });
  });

  it('still counts somebody on leave, because they are', () => {
    expect(countStaff([{ staffType: 'TEACHING', staffStatus: 'ON_LEAVE' }]))
      .toEqual({ teachers: 1, nonTeaching: 0 });
  });

  it('treats a record with no type as a teacher, which is the common case', () => {
    expect(countStaff([{ staffStatus: 'ACTIVE' }])).toEqual({ teachers: 1, nonTeaching: 0 });
    expect(countStaff([{}])).toEqual({ teachers: 1, nonTeaching: 0 });
  });

  it('counts nothing from nobody', () => {
    expect(countStaff([])).toEqual({ teachers: 0, nonTeaching: 0 });
  });
});

// Every name below is invented. Nobody on the real committee appears here,
// and this file is in a public repository.
describe('the managing committee', () => {
  it('trims what was typed', () => {
    expect(cleanCommittee([{ name: '  Abdul Karim  ', role: '  Chairman ' }]))
      .toEqual([{ name: 'Abdul Karim', role: 'Chairman' }]);
  });

  it('keeps the order the school put them in', () => {
    const rows = [
      { name: 'A', role: 'Chairman' },
      { name: 'B', role: 'Member Secretary' },
      { name: 'C', role: 'Member' },
    ];
    expect(cleanCommittee(rows).map((m) => m.name)).toEqual(['A', 'B', 'C']);
  });

  it('drops a row with no name, so the page never prints "Chairman: (blank)"', () => {
    expect(cleanCommittee([
      { name: '', role: 'Chairman' },
      { name: '   ', role: 'Member' },
      { name: 'Real Person', role: '' },
    ])).toEqual([{ name: 'Real Person', role: '' }]);
  });

  it('survives a missing or malformed list', () => {
    expect(cleanCommittee(null)).toEqual([]);
    expect(cleanCommittee(undefined)).toEqual([]);
    expect(cleanCommittee([{} as never])).toEqual([]);
  });
});

describe('a link typed by a person and shown to the street', () => {
  it('accepts an ordinary https link', () => {
    expect(safeLink('https://maps.app.goo.gl/abc123')).toBe('https://maps.app.goo.gl/abc123');
  });

  // The reason this function exists at all.
  it('REFUSES javascript:, however it is dressed up', () => {
    expect(safeLink('javascript:alert(1)')).toBe('');
    expect(safeLink('  javascript:alert(1)  ')).toBe('');
    expect(safeLink('JavaScript:alert(1)')).toBe('');
    expect(safeLink('data:text/html,<script>alert(1)</script>')).toBe('');
    expect(safeLink('vbscript:msgbox(1)')).toBe('');
  });

  it('refuses plain http and anything that is not a URL at all', () => {
    expect(safeLink('http://example.com')).toBe('');
    expect(safeLink('example.com')).toBe('');
    expect(safeLink('not a link')).toBe('');
    expect(safeLink('')).toBe('');
    expect(safeLink(null)).toBe('');
    expect(safeLink(undefined)).toBe('');
  });
});

describe('the link on the address', () => {
  it('uses the school\'s own pasted link when there is one', () => {
    expect(mapLink('https://maps.app.goo.gl/abc', 'Anywhere'))
      .toBe('https://maps.app.goo.gl/abc');
  });

  it('falls back to a plain maps search, which needs no key and no embed', () => {
    const link = mapLink('', 'Matkhola, Pakundia');
    expect(link.startsWith('https://www.google.com/maps/search/')).toBe(true);
    expect(link).toContain(encodeURIComponent('Matkhola, Pakundia'));
  });

  it('falls back again when the pasted link is not safe', () => {
    expect(mapLink('javascript:alert(1)', 'Somewhere').startsWith('https://')).toBe(true);
  });

  it('gives nothing at all when there is no address either', () => {
    expect(mapLink('', '')).toBe('');
    expect(mapLink(null, '   ')).toBe('');
  });
});

describe('the carousel', () => {
  const slide = (order: number, jpeg = 'data:image/jpeg;base64,xx') => ({ order, jpeg });

  it('shows the slides in the order the school set', () => {
    expect(orderSlides([slide(3), slide(1), slide(2)]).map((s) => s.order)).toEqual([1, 2, 3]);
  });

  it('leaves out a row with no picture in it', () => {
    const rows = [slide(1), { order: 2 }, { order: 3, jpeg: 'not-an-image' }];
    expect(orderSlides(rows as never)).toHaveLength(1);
  });

  it('wraps round at both ends rather than running off', () => {
    expect(nextIndex(0, 3)).toBe(1);
    expect(nextIndex(2, 3)).toBe(0);       // past the last -> back to the first
    expect(nextIndex(0, 3, -1)).toBe(2);   // before the first -> round to the last
  });

  it('stays at zero when there are no slides, so nothing divides by nothing', () => {
    expect(nextIndex(0, 0)).toBe(0);
    expect(nextIndex(5, 0, -1)).toBe(0);
  });
});

// Every person below is invented. This file is in a public repository.
describe('a staff record on its way to the open internet', () => {
  // A FULL record, carrying everything a real one carries. The point of the
  // first test is that none of the dangerous half survives the journey.
  const full = {
    staffId: '7',
    fullName: 'Abdul Karim',
    fullNameBn: 'আব্দুল করিম',
    designation: 'Assistant Teacher',
    subjectName: 'Mathematics',
    staffType: 'TEACHING',
    staffStatus: 'ACTIVE',
    // none of this may ever reach a public document
    nid: '1234567890',
    bankAccount: '0123456789012',
    mobileNo: '01700000000',
    email: 'karim@example.school',
    dob: '1980-01-01',
    address: 'Somewhere',
    homeDistrict: 'Kishoreganj',
    payGrade: '11',
    payScale: '12500-30230',
    increments: 4,
    indexNo: 'N9000001',
    pdsId: '99999',
    bloodGroup: 'B+',
    gender: 'M',
  };

  // THE TEST THIS WHOLE FEATURE RESTS ON.
  it('carries across the name and the job, and NOTHING ELSE', () => {
    const out = toPublicStaff(full, { order: 0 });

    expect(out).toEqual({
      name: 'Abdul Karim',
      nameBn: 'আব্দুল করিম',
      designation: 'Assistant Teacher',
      subject: 'Mathematics',
      group: 'TEACHING',
      order: 0,
    });

    // Said again the other way round, so that adding a field to the staff
    // record later cannot quietly widen what is published.
    for (const forbidden of [
      'nid', 'bankAccount', 'mobileNo', 'email', 'dob', 'address', 'homeDistrict',
      'payGrade', 'payScale', 'increments', 'indexNo', 'pdsId', 'bloodGroup',
      'gender', 'staffId', 'staffStatus', 'staffType',
    ]) {
      expect(Object.keys(out)).not.toContain(forbidden);
    }

    // And nothing at all outside the agreed list.
    for (const key of Object.keys(out)) {
      expect(PUBLIC_STAFF_KEYS as readonly string[]).toContain(key);
    }
  });

  it('leaves an empty field out rather than storing a blank', () => {
    const out = toPublicStaff({ fullName: '  Rahima Khatun  ' }, { order: 3 });
    expect(out).toEqual({ name: 'Rahima Khatun', group: 'TEACHING', order: 3 });
    expect('designation' in out).toBe(false);
    expect('subject' in out).toBe(false);
    expect('nameBn' in out).toBe(false);
  });

  it('treats a record with no type as teaching, as the rest of the app does', () => {
    expect(toPublicStaff({ fullName: 'A' }, { order: 0 }).group).toBe('TEACHING');
    expect(toPublicStaff({ fullName: 'A', staffType: 'NON_TEACHING' }, { order: 0 }).group)
      .toBe('NON_TEACHING');
  });

  it('takes a photograph only when it is actually a JPEG data URL', () => {
    const jpeg = 'data:image/jpeg;base64,abc';
    expect(toPublicStaff(full, { order: 0, jpeg }).jpeg).toBe(jpeg);

    for (const notAPhoto of [
      undefined, '', 'https://example.com/photo.jpg', 'data:text/html,<script>',
      'data:image/svg+xml;base64,abc',          // SVG can carry script
      'javascript:alert(1)',
    ]) {
      const out = toPublicStaff(full, { order: 0, jpeg: notAPhoto as string });
      expect('jpeg' in out).toBe(false);
    }
  });
});

describe('the job and the subject, prised apart', () => {
  // All four of these shapes are in the real staff register. The job titles
  // are real; the people they belong to are not named here.
  it('lifts a bracketed subject out of the job title', () => {
    expect(splitSubject('Assistant Teacher [English]', ''))
      .toEqual({ designation: 'Assistant Teacher', subject: 'English' });
    expect(splitSubject('Assistant Teacher [Science]', undefined))
      .toEqual({ designation: 'Assistant Teacher', subject: 'Science' });
  });

  it('unwraps a subject that was bracketed in its own field', () => {
    expect(splitSubject('Assistant Teacher', '[Mathematics]'))
      .toEqual({ designation: 'Assistant Teacher', subject: 'Mathematics' });
  });

  // The case the user pointed at: both filled in, so it printed twice.
  it('does not say it twice when the title and the field agree', () => {
    expect(splitSubject('Assistant Teacher [English]', 'English'))
      .toEqual({ designation: 'Assistant Teacher', subject: 'English' });
  });

  it('lets the subject field win when the two disagree', () => {
    expect(splitSubject('Assistant Teacher [English]', 'Bangla'))
      .toEqual({ designation: 'Assistant Teacher', subject: 'Bangla' });
  });

  it('leaves an ordinary title completely alone', () => {
    expect(splitSubject('Head Teacher', ''))
      .toEqual({ designation: 'Head Teacher', subject: '' });
    expect(splitSubject('Assistant Librarian', ''))
      .toEqual({ designation: 'Assistant Librarian', subject: '' });
    expect(splitSubject('Assistant Teacher', 'Mathematics'))
      .toEqual({ designation: 'Assistant Teacher', subject: 'Mathematics' });
  });

  it('copes with nothing, and with a bracket and nothing else', () => {
    expect(splitSubject('', '')).toEqual({ designation: '', subject: '' });
    expect(splitSubject(undefined, undefined)).toEqual({ designation: '', subject: '' });
    expect(splitSubject('[English]', '')).toEqual({ designation: '', subject: 'English' });
    expect(splitSubject('Assistant Teacher []', ''))
      .toEqual({ designation: 'Assistant Teacher', subject: '' });
  });

  it('does not touch a bracket in the middle, which is not a subject', () => {
    expect(splitSubject('Teacher [acting] of Science', ''))
      .toEqual({ designation: 'Teacher [acting] of Science', subject: '' });
  });

  it('reaches the published record, which is the point', () => {
    const out = toPublicStaff(
      { fullName: 'Someone', designation: 'Assistant Teacher [English]', subjectName: 'English' },
      { order: 0 },
    );
    expect(out.designation).toBe('Assistant Teacher');
    expect(out.subject).toBe('English');
  });
});

describe('the order a school reads its own staff list in', () => {
  it('knows a head teacher by several titles, in both languages', () => {
    expect(isHeadTeacher('Head Teacher')).toBe(true);
    expect(isHeadTeacher('headmaster')).toBe(true);
    expect(isHeadTeacher('Head Master')).toBe(true);
    expect(isHeadTeacher('Principal')).toBe(true);
    expect(isHeadTeacher('প্রধান শিক্ষক')).toBe(true);
  });

  it('does NOT mistake the assistant head for the head', () => {
    expect(isHeadTeacher('Assistant Head Teacher')).toBe(false);
    expect(isHeadTeacher('Asst Head Teacher')).toBe(false);
    expect(isHeadTeacher('Assistant Teacher')).toBe(false);
    expect(isHeadTeacher('')).toBe(false);
    expect(isHeadTeacher(undefined)).toBe(false);
  });

  it('puts the head first, then the school\'s own order, then the name', () => {
    const rows = [
      { name: 'Zahir', order: 2 },
      { name: 'Ayesha', order: 1 },
      { name: 'Bodrul', designation: 'Head Teacher', order: 9 },
      { name: 'Anwar', order: 1 },
    ];
    expect(sortForDisplay(rows).map((r) => r.name))
      .toEqual(['Bodrul', 'Anwar', 'Ayesha', 'Zahir']);
  });

  it('does not reorder the caller\'s array', () => {
    const rows = [{ name: 'B', order: 2 }, { name: 'A', order: 1 }];
    sortForDisplay(rows);
    expect(rows.map((r) => r.name)).toEqual(['B', 'A']);
  });
});

describe('the published staff, split for the page', () => {
  const member = (name: string, group: 'TEACHING' | 'NON_TEACHING', order = 0) =>
    ({ staffId: name, name, group, order });

  it('splits teaching from everybody else', () => {
    const { teaching, nonTeaching } = groupPublicStaff([
      member('Teacher One', 'TEACHING'),
      member('Office Clerk', 'NON_TEACHING'),
      member('Teacher Two', 'TEACHING'),
    ]);
    expect(teaching.map((m) => m.name)).toEqual(['Teacher One', 'Teacher Two']);
    expect(nonTeaching.map((m) => m.name)).toEqual(['Office Clerk']);
  });

  it('drops a nameless row rather than printing an empty card', () => {
    const { teaching } = groupPublicStaff([
      member('Real Person', 'TEACHING'),
      { staffId: 'x', name: '   ', group: 'TEACHING', order: 0 },
    ]);
    expect(teaching).toHaveLength(1);
  });

  it('survives a missing list', () => {
    expect(groupPublicStaff(null)).toEqual({ teaching: [], nonTeaching: [] });
    expect(groupPublicStaff(undefined)).toEqual({ teaching: [], nonTeaching: [] });
  });
});

describe('who may be offered for the public list', () => {
  it('leaves out anybody who has left, because they are not staff here', () => {
    const rows = publishableStaff([
      { fullName: 'Still Here', staffStatus: 'ACTIVE' },
      { fullName: 'Gone Away', staffStatus: 'LEFT' },
      { fullName: 'On Leave', staffStatus: 'ON_LEAVE' },
    ]);
    expect(rows.map((r) => r.fullName)).toEqual(['On Leave', 'Still Here']);
  });

  it('does not reorder the caller\'s array', () => {
    const rows = [
      { fullName: 'Zed', staffStatus: 'ACTIVE' },
      { fullName: 'Amin', staffStatus: 'ACTIVE' },
    ];
    publishableStaff(rows);
    expect(rows.map((r) => r.fullName)).toEqual(['Zed', 'Amin']);
  });

  it('offers the head teacher first', () => {
    const rows = publishableStaff([
      { fullName: 'Zed Teacher', staffStatus: 'ACTIVE' },
      { fullName: 'The Head', designation: 'Head Teacher', staffStatus: 'ACTIVE' },
    ]);
    expect(rows[0].fullName).toBe('The Head');
  });
});

describe('staffDrift', () => {
  const ACTIVE = { staffStatus: 'ACTIVE' };

  it('says nothing when nothing is published', () => {
    const d = staffDrift([{ staffId: '1', fullName: 'Abdur Rahim', ...ACTIVE }], []);
    expect(hasDrift(d)).toBe(false);
  });

  it('says nothing when the page and the register agree', () => {
    const row = { staffId: '1', fullName: 'Abdur Rahim', designation: 'Assistant Teacher', subjectName: 'English', ...ACTIVE };
    const d = staffDrift([row], [{ staffId: '1', ...toPublicStaff(row, { order: 0 }) }]);
    expect(d).toEqual({ changed: [], departed: [] });
  });

  // the real case: the register was corrected AFTER the list was published
  it('notices a designation corrected since publishing', () => {
    const published = [{
      staffId: '1', name: 'Abdur Rahim', designation: 'Assistant Teacher [English]',
      subject: 'English', group: 'TEACHING' as const, order: 0,
    }];
    const d = staffDrift(
      [{ staffId: '1', fullName: 'Abdur Rahim', designation: 'Assistant Teacher', subjectName: 'English', ...ACTIVE }],
      published,
    );
    expect(d.changed).toEqual([{ staffId: '1', name: 'Abdur Rahim' }]);
    expect(d.departed).toEqual([]);
  });

  it('notices a subject corrected since publishing', () => {
    const published = [{
      staffId: '13', name: 'AKRAM HOSSAIN', designation: 'Assistant Teacher',
      subject: '[Mathematics]', group: 'TEACHING' as const, order: 3,
    }];
    const d = staffDrift(
      [{ staffId: '13', fullName: 'AKRAM HOSSAIN', designation: 'Assistant Teacher', subjectName: 'Mathematics', ...ACTIVE }],
      published,
    );
    expect(d.changed.map((c) => c.name)).toEqual(['AKRAM HOSSAIN']);
  });

  it('notices somebody moved between the two groups', () => {
    const published = [{
      staffId: '10', name: 'MOHAMMAD RAHMAT ULLAH', designation: 'Assistant Librarian',
      group: 'TEACHING' as const, order: 0,
    }];
    const d = staffDrift(
      [{ staffId: '10', fullName: 'MOHAMMAD RAHMAT ULLAH', designation: 'Assistant Librarian', staffType: 'NON_TEACHING', ...ACTIVE }],
      published,
    );
    expect(d.changed.map((c) => c.name)).toEqual(['MOHAMMAD RAHMAT ULLAH']);
  });

  it('reports somebody still on the page who has left the school', () => {
    // publishableStaff() drops LEFT, so a departed teacher is simply absent
    const register = publishableStaff([
      { staffId: '1', fullName: 'Still Here', ...ACTIVE },
      { staffId: '2', fullName: 'Gone Away', staffStatus: 'LEFT' },
    ] as (typeof ACTIVE & { staffId: string; fullName: string })[]);
    const d = staffDrift(register, [
      { staffId: '1', name: 'Still Here', group: 'TEACHING', order: 0 },
      { staffId: '2', name: 'Gone Away', group: 'TEACHING', order: 1 },
    ]);
    expect(d.departed).toEqual([{ staffId: '2', name: 'Gone Away' }]);
    expect(d.changed).toEqual([]);
  });

  it('treats a missing optional field and an empty one as the same thing', () => {
    // toPublicStaff leaves an empty nameBn OUT; a hand-written card may hold ''
    const row = { staffId: '1', fullName: 'Abdur Rahim', fullNameBn: '', designation: 'Assistant Teacher', ...ACTIVE };
    const d = staffDrift([row], [{
      staffId: '1', name: 'Abdur Rahim', nameBn: '', designation: 'Assistant Teacher',
      subject: '', group: 'TEACHING', order: 0,
    }]);
    expect(hasDrift(d)).toBe(false);
  });

  it('does NOT compare photographs, which are only read at publish time', () => {
    const row = { staffId: '1', fullName: 'Abdur Rahim', designation: 'Assistant Teacher', ...ACTIVE };
    const d = staffDrift([row], [{
      staffId: '1', name: 'Abdur Rahim', designation: 'Assistant Teacher',
      group: 'TEACHING', order: 0, jpeg: 'data:image/jpeg;base64,AAAA',
    }]);
    expect(hasDrift(d)).toBe(false);
  });

  it('does not call a reordering a change', () => {
    const row = { staffId: '1', fullName: 'Abdur Rahim', designation: 'Assistant Teacher', ...ACTIVE };
    const d = staffDrift([row], [{
      staffId: '1', name: 'Abdur Rahim', designation: 'Assistant Teacher',
      group: 'TEACHING', order: 97,
    }]);
    expect(hasDrift(d)).toBe(false);
  });

  it('ignores a staff record that was never published, which is a choice not a fault', () => {
    const d = staffDrift([
      { staffId: '1', fullName: 'On The Page', ...ACTIVE },
      { staffId: '2', fullName: 'Deliberately Not', ...ACTIVE },
    ], [{ staffId: '1', name: 'On The Page', group: 'TEACHING', order: 0 }]);
    expect(hasDrift(d)).toBe(false);
  });

  it('puts the names in a settled order rather than the order they were read', () => {
    const register = [
      { staffId: '1', fullName: 'Zed', designation: 'New Title', ...ACTIVE },
      { staffId: '2', fullName: 'Amin', designation: 'New Title', ...ACTIVE },
    ];
    const d = staffDrift(register, [
      { staffId: '1', name: 'Zed', designation: 'Old Title', group: 'TEACHING', order: 0 },
      { staffId: '2', name: 'Amin', designation: 'Old Title', group: 'TEACHING', order: 1 },
    ]);
    expect(d.changed.map((c) => c.name)).toEqual(['Amin', 'Zed']);
  });

  it('survives nothing at all', () => {
    expect(hasDrift(staffDrift(null, null))).toBe(false);
    expect(hasDrift(staffDrift(undefined, undefined))).toBe(false);
  });
});
