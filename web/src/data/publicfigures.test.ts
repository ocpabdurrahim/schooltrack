import { describe, expect, it } from 'vitest';
import {
  cleanCommittee,
  countStaff,
  hasFigures,
  mapLink,
  nextIndex,
  orderSlides,
  safeLink,
  tidyFigures,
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
