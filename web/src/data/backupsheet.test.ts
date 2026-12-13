import { describe, expect, it } from 'vitest';
import {
  backupFileName, cellOf, columnsFor, rowsFor, sheetTitles, sheetsFor, summaryRows,
} from './backupsheet';

const stamp = (iso: string) => ({ __type: 'timestamp', iso, nanos: 0 });

describe('cellOf', () => {
  it('leaves a number a number, so a column of fees can be summed', () => {
    expect(cellOf(1200)).toBe(1200);
    expect(cellOf(0)).toBe(0);
  });

  it('writes nothing for a missing value, never the word null', () => {
    expect(cellOf(null)).toBe('');
    expect(cellOf(undefined)).toBe('');
  });

  it('keeps a zero apart from a blank', () => {
    // The whole reason cellOf exists rather than String(value): a fee of 0
    // and a fee nobody has set are different facts about a child.
    expect(cellOf(0)).toBe(0);
    expect(cellOf(null)).toBe('');
  });

  it('says TRUE and FALSE rather than true and false', () => {
    expect(cellOf(true)).toBe('TRUE');
    expect(cellOf(false)).toBe('FALSE');
  });

  it('turns a timestamp into its ISO moment', () => {
    expect(cellOf(stamp('2026-12-13T06:24:11Z'))).toBe('2026-12-13T06:24:11Z');
  });

  it('keeps a map that merely looks like a timestamp as a map', () => {
    expect(cellOf({ __type: 'geopoint', iso: 'no' })).toBe('{"__type":"geopoint","iso":"no"}');
    // __type right, iso missing: not something we can read a date out of.
    expect(cellOf({ __type: 'timestamp', nanos: 5 })).toBe('{"__type":"timestamp","nanos":5}');
  });

  it('writes a list as JSON rather than joining it', () => {
    // Joining reads better until a value contains the separator, and then it
    // reads WRONG with nothing to show that it did.
    expect(cellOf(['9-A-MATH', '10-B-ENG'])).toBe('["9-A-MATH","10-B-ENG"]');
    expect(cellOf(['a, b', 'c'])).toBe('["a, b","c"]');
  });

  it('writes a nested map as JSON', () => {
    expect(cellOf({ paid: 500, head: 'Tuition' })).toBe('{"paid":500,"head":"Tuition"}');
  });

  it('does not let a NaN or an Infinity become a broken number cell', () => {
    expect(cellOf(NaN)).toBe('NaN');
    expect(cellOf(Infinity)).toBe('Infinity');
  });
});

describe('columnsFor', () => {
  it('puts id first and sorts the rest, so two backups can be compared', () => {
    const docs = [
      { id: 'a', data: { roll: 1, name: 'Ayesha' } },
      { id: 'b', data: { name: 'Bilal', section: 'A' } },
    ];
    expect(columnsFor(docs)).toEqual(['id', 'name', 'roll', 'section']);
  });

  it('does not depend on the order the documents came back in', () => {
    const one = [{ id: 'a', data: { z: 1 } }, { id: 'b', data: { a: 2 } }];
    const other = [{ id: 'b', data: { a: 2 } }, { id: 'a', data: { z: 1 } }];
    expect(columnsFor(one)).toEqual(columnsFor(other));
  });

  it('gives an empty collection a header of just id, not nothing', () => {
    expect(columnsFor([])).toEqual(['id']);
  });

  it('survives a document whose data is not a map', () => {
    expect(columnsFor([{ id: 'a', data: null }, { id: 'b', data: ['x'] }])).toEqual(['id']);
  });
});

describe('rowsFor', () => {
  it('writes the header, then a row per document, in the order read', () => {
    const rows = rowsFor([
      { id: 's1', data: { name: 'Ayesha', roll: 1 } },
      { id: 's2', data: { name: 'Bilal', roll: 2 } },
    ]);
    expect(rows).toEqual([
      ['id', 'name', 'roll'],
      ['s1', 'Ayesha', 1],
      ['s2', 'Bilal', 2],
    ]);
  });

  it('leaves a field this document does not have blank', () => {
    const rows = rowsFor([
      { id: 's1', data: { name: 'Ayesha', section: 'A' } },
      { id: 's2', data: { name: 'Bilal' } },
    ]);
    expect(rows[2]).toEqual(['s2', 'Bilal', '']);
  });

  it('gives an empty collection its header and nothing else', () => {
    expect(rowsFor([])).toEqual([['id']]);
  });
});

describe('sheetTitles', () => {
  it('leaves the ordinary collection names alone', () => {
    expect(sheetTitles(['students', 'attendanceMarks']))
      .toEqual(['students', 'attendanceMarks']);
  });

  it('replaces what Excel will not have in a tab name', () => {
    expect(sheetTitles(['a/b', 'c:d', 'e*f', 'g?h', 'i[j]']))
      .toEqual(['a-b', 'c-d', 'e-f', 'g-h', 'i-j-']);
  });

  it('cuts a long name to the thirty-one Excel allows', () => {
    const [title] = sheetTitles(['a'.repeat(50)]);
    expect(title).toHaveLength(31);
  });

  it('never repeats a name, because Excel calls that a corrupt file', () => {
    expect(sheetTitles(['same', 'same', 'same'])).toEqual(['same', 'same~2', 'same~3']);
  });

  it('treats a clash as Excel does, ignoring case', () => {
    expect(sheetTitles(['Same', 'same'])).toEqual(['Same', 'same~2']);
  });

  it('keeps a de-duplicated long name within the limit too', () => {
    const titles = sheetTitles(['b'.repeat(40), 'b'.repeat(40)]);
    expect(titles[0]).toHaveLength(31);
    expect(titles[1]).toHaveLength(31);
    expect(titles[0]).not.toBe(titles[1]);
  });

  it('gives a blank name something to be called', () => {
    expect(sheetTitles([''])).toEqual(['sheet']);
  });
});

describe('summaryRows', () => {
  const backup = {
    school: 'matkhola',
    projectId: 'schooltrack-1941',
    takenAt: '2026-12-13T06:24:11Z',
    collections: { students: [{ id: 'a', data: {} }], classes: [] },
  };

  it('says which school, which project and when, before anything else', () => {
    const rows = summaryRows(backup, ['students', 'classes']);
    expect(rows[0]).toEqual(['SchoolTrack backup']);
    expect(rows[1]).toEqual(['School', 'matkhola']);
    expect(rows[2]).toEqual(['Firebase project', 'schooltrack-1941']);
    expect(rows[3]).toEqual(['Taken', '2026-12-13T06:24:11Z']);
  });

  it('counts every collection, including the empty ones', () => {
    const rows = summaryRows(backup, ['students', 'classes']);
    expect(rows).toContainEqual(['students', 1]);
    expect(rows).toContainEqual(['classes', 0]);
    expect(rows[rows.length - 1]).toEqual(['Total', 1]);
  });

  it('counts a collection that was never read as none, not as missing', () => {
    const rows = summaryRows(backup, ['students', 'notRead']);
    expect(rows).toContainEqual(['notRead', 0]);
  });
});

describe('sheetsFor', () => {
  const backup = {
    school: 'matkhola',
    takenAt: '2026-12-13T06:24:11Z',
    collections: {
      students: [{ id: 's1', data: { name: 'Ayesha' } }],
      classes: [],
    },
  };

  it('puts the summary first, then one sheet per collection in the order given', () => {
    const sheets = sheetsFor(backup, ['students', 'classes']);
    expect(sheets.map((s) => s.name)).toEqual(['Backup', 'students', 'classes']);
  });

  it('gives an EMPTY collection a sheet, because a missing one reads as a failure', () => {
    const sheets = sheetsFor(backup, ['students', 'classes']);
    expect(sheets[2].rows).toEqual([['id']]);
  });

  it('gives a sheet to a collection the read never returned', () => {
    const sheets = sheetsFor(backup, ['students', 'neverRead']);
    expect(sheets.map((s) => s.name)).toContain('neverRead');
    expect(sheets[2].rows).toEqual([['id']]);
  });

  it('carries the documents through to their sheet', () => {
    const sheets = sheetsFor(backup, ['students']);
    expect(sheets[1].rows).toEqual([['id', 'name'], ['s1', 'Ayesha']]);
  });

  it('does not let a collection called Backup collide with the summary', () => {
    const sheets = sheetsFor(backup, ['Backup']);
    expect(sheets.map((s) => s.name)).toEqual(['Backup', 'Backup~2']);
  });
});

describe('backupFileName', () => {
  it('names the school and the day, because nobody keeps only one backup', () => {
    expect(backupFileName({ school: 'matkhola', takenAt: '2026-12-13T06:24:11Z', collections: {} }))
      .toBe('schooltrack-matkhola-2026-12-13.xlsx');
  });

  it('still produces a usable name with nothing to go on', () => {
    expect(backupFileName({ collections: {} })).toBe('schooltrack-school-undated.xlsx');
  });
});
