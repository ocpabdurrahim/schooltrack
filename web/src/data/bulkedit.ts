/**
 * Correcting a section's records in one go.
 *
 * THIS IS NOT "ADD MANY STUDENTS". That page creates records from a list it
 * has to interpret; this one shows the records that already exist and lets
 * them be typed over. The difference matters, because a page that MATCHES a
 * pasted list against the roll was built here once and removed again (see
 * `git show bdd4740`): with the live school's details already complete it
 * could only ever answer "0 students to update", which is correct and
 * useless. There is nothing to match here. What is on screen is what is in
 * the database, and what is saved is whatever was typed over it.
 *
 * Two things this file exists to prevent, both of them silent:
 *
 *   A ROW IS A STUDENT, NOT A POSITION. Every edit is carried on the
 *   studentId it was read with, never on where the row sits. A grid that
 *   wrote back by position would, the first time a row was sorted or
 *   dropped, put one child's mobile number on another child's record and
 *   report success.
 *
 *   AN UNREADABLE VALUE IS A PROBLEM, NOT A BLANK. normalDate() answers ''
 *   for a date it cannot read, and so does normalGender(). On a page that
 *   CREATES records that is harmless. Here it would mean typing a date badly
 *   erases the date of birth that was there. So: an empty box clears the
 *   field on purpose, and a box with something unreadable in it refuses to
 *   save at all.
 */

import { normalDate, normalGender } from './batch';
import { type Subject, excludedBy } from './exams';
import { GROUPS, normalGroup } from './groups';
import { PRIVILEGES, normalPrivilege } from './privileges';
import type { CellOption, Cells } from './gridedit';
import type { StudentDetail } from './people';
import { RELIGIONS, normalReligion } from './religions';
import { STUDENT_STATUSES, normalStudentStatus, parseStudentStatus } from './studentstatus';
import { matchesStudent, searchNeedle } from './studentsearch';

/** The fields this page may change. Deliberately not classId:
 *  moving a child between sections is promotion's job. */
export type EditField =
  | 'rollNo' | 'fullName' | 'fullNameBn' | 'fatherName' | 'motherName' | 'mobileNo'
  | 'dob' | 'admissionDate' | 'session' | 'regNo' | 'groupName' | 'religion' | 'gender' | 'bloodGroup'
  | 'privilege' | 'studentStatus' | 'optionalSubjectId';

export type EditColumn = {
  /** The heading, in the same words as the "Add many students" grid, so the
   *  office is not learning two vocabularies for one register. */
  key: string;
  field: EditField;
  size: number;
  hint?: string;
  /** Required fields cannot be emptied: a student with no name and no roll
   *  cannot be found again by anybody. */
  required?: boolean;
};

export const COLUMNS: EditColumn[] = [
  { key: 'roll', field: 'rollNo', size: 4, required: true },
  { key: 'name', field: 'fullName', size: 18, required: true },
  { key: 'bangla name', field: 'fullNameBn', size: 18, hint: 'Bangla spelling — auto-transliterated if blank' },
  { key: "father's name", field: 'fatherName', size: 16 },
  { key: "mother's name", field: 'motherName', size: 16 },
  { key: 'mobile', field: 'mobileNo', size: 12 },
  { key: 'date of birth', field: 'dob', size: 10, hint: '05/03/2012 is read as 5 March' },
  { key: 'admission date', field: 'admissionDate', size: 10, hint: 'counts tuition from admission month onward' },
  { key: 'reg no', field: 'regNo', size: 10 },
  { key: 'group', field: 'groupName', size: 10, hint: 'Science, Humanities, Business Studies' },
  { key: 'religion', field: 'religion', size: 8 },
  { key: 'sex', field: 'gender', size: 7 },
  { key: 'blood', field: 'bloodGroup', size: 6 },
  {
    key: 'category',
    field: 'privilege',
    size: 12,
    hint: 'General, Scholarship, Donor family, Half fee — blank is General',
  },
  {
    key: 'status',
    field: 'studentStatus',
    size: 11,
    hint: 'Running, Irregular, Pending, Left on TC — only Running is counted in fee collection',
  },
  {
    key: '4th subject',
    field: 'optionalSubjectId',
    size: 8,
    hint: 'the subject code, or its name — blank means nobody has recorded it',
  },
  {
    key: 'session',
    field: 'session',
    size: 8,
    hint: 'academic session year, e.g. 2026',
  },
];

/**
 * The optional (4th) papers in play, as whole subjects.
 *
 * Only the 4th subject column needs this, and it needs it badly.
 * optionalSubjectId is an id, and excludedBy() reads an id it does not
 * recognise as "this child's 4th subject is something else", which shuts
 * them out of EVERY optional paper at once. A slip in this column is
 * therefore not a wrong label — it is a child quietly missing from a paper
 * they sit, found out when the marksheet is printed.
 *
 * WHOLE subjects rather than id and name, because the check is per CHILD and
 * not per class. This school's two optional papers are streamed: Higher
 * Maths is Science's, Agriculture is Humanities' and Business Studies'.
 * Giving a Science student Agriculture passes any class-level check and
 * leaves them sitting neither paper.
 */
export type Choices = {
  optionals: Subject[];
};

export const NO_CHOICES: Choices = { optionals: [] };

/** Letters and digits only, for matching a code however it was written. */
const loose = (raw: string) => raw.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * A paper's name without the marker that says it is the 4th subject.
 *
 * The school names these papers "AGRICULTURE (4th)" and "HIGHER MATHS (4th)"
 * so that a subject list reads properly. Nobody types the marker, and
 * refusing "Agriculture" because of it would be the app being clever at the
 * office's expense.
 */
const looseName = (raw: string) => loose(raw.replace(/\(?\s*4th\s*\)?/gi, ''));

/**
 * What goes IN the box for one student and one column.
 *
 * Mostly the stored value as it stands, so the grid is the record rather than
 * a rendering of it. Privilege is the exception: a blank there means Regular
 * everywhere else in the app, so showing it blank would leave a column that
 * is empty for nearly every child and invite somebody to "fill it in".
 */
function shownValue(s: StudentDetail, c: EditColumn): string {
  if (c.field === 'rollNo') return s.rollNo ? String(s.rollNo) : '';
  if (c.field === 'privilege') return normalPrivilege(s.privilege);
  if (c.field === 'studentStatus') return normalStudentStatus(s);
  return (s[c.field] as string | undefined) ?? '';
}

/** What one student looks like in the grid, column for column. */
export const rowFor = (s: StudentDetail): string[] => COLUMNS.map((c) => shownValue(s, c));

export const cellsFor = (students: StudentDetail[]): Cells => students.map(rowFor);

/**
 * Fills blank `bangla name` cells using [transliterate], keeping any already
 * entered or saved Bangla name untouched.
 */
export function fillMissingBanglaCells(
  cells: Cells,
  students: readonly StudentDetail[],
  transliterate: (englishName?: string | null) => string,
): { cells: Cells; filled: number } {
  const bnAt = COLUMNS.findIndex((c) => c.field === 'fullNameBn');
  if (bnAt < 0) return { cells, filled: 0 };
  let filled = 0;
  const next = cells.map((row, idx) => {
    if ((row[bnAt] ?? '').trim() !== '') return row;
    const auto = transliterate(students[idx]?.fullName);
    if (!auto) return row;
    filled += 1;
    const copy = [...row];
    copy[bnAt] = auto;
    return copy;
  });
  return { cells: next, filled };
}

// ---------------------------------------------------------------------------
// which students to pull up

/**
 * The rolls a filter asks for, or null for every one of them.
 *
 * "12" is one roll, "5-20" a run of them, "1,4,9-12" any mixture. Empty, or
 * the word "all", means the whole section — which is the common case, so it
 * is what an untouched box does.
 *
 * A run written backwards ("20-5") is read as the same run. The office means
 * the twenty students between those numbers either way, and refusing it would
 * be pedantry rather than a check.
 */
export function parseRolls(raw: string): { wanted: Set<number> | null; problem: string } {
  const text = raw.trim().toLowerCase();
  if (text === '' || text === 'all') return { wanted: null, problem: '' };

  const wanted = new Set<number>();
  for (const piece of text.split(',')) {
    const part = piece.trim();
    if (part === '') continue;

    const run = /^(\d+)\s*-\s*(\d+)$/.exec(part);
    if (run) {
      const from = Math.min(+run[1], +run[2]);
      const to = Math.max(+run[1], +run[2]);
      if (from < 1) return { wanted: null, problem: `There is no roll ${run[1]}.` };
      // A run is capped so that a slip like "1-100000" asks the database for a
      // section, not for a day's work.
      if (to - from > 999) return { wanted: null, problem: `${part} is too wide a run of rolls.` };
      for (let n = from; n <= to; n++) wanted.add(n);
      continue;
    }

    if (/^\d+$/.test(part)) {
      if (+part < 1) return { wanted: null, problem: 'There is no roll 0.' };
      wanted.add(+part);
      continue;
    }

    return { wanted: null, problem: `"${part}" is not a roll or a run of rolls.` };
  }

  if (wanted.size === 0) return { wanted: null, problem: '' };
  return { wanted, problem: '' };
}

/** Does this student fall inside the roll filter? */
export const wantedRoll = (wanted: Set<number> | null, rollNo: number): boolean =>
  wanted === null || wanted.has(rollNo);

// ---------------------------------------------------------------------------
// what changed

/** A value as it will be STORED, or a reason it cannot be. */
function readCell(
  column: EditColumn,
  raw: string,
  choices: Choices,
  student: StudentDetail,
): { value: string; problem: string } {
  const typed = raw.trim();

  if (typed === '') {
    if (column.required) {
      return { value: '', problem: `${column.key} cannot be left empty` };
    }
    // Blank privilege is not "no privilege", it is Regular -- every student
    // added before the field existed has a blank one and pays the card rate.
    // See privileges.ts, which this is only restating.
    if (column.field === 'privilege') return { value: 'General', problem: '' };
    if (column.field === 'studentStatus') return { value: 'Running', problem: '' };
    return { value: '', problem: '' };
  }

  switch (column.field) {
    case 'rollNo': {
      if (!/^\d+$/.test(typed) || +typed < 1) {
        return { value: '', problem: `"${typed}" is not a roll number` };
      }
      return { value: String(+typed), problem: '' };
    }
    case 'dob':
    case 'admissionDate': {
      const date = normalDate(typed);
      // Empty back from a box that had something in it means the date could
      // not be read. Storing that as "no date of birth" is how a good record
      // is lost to a typing slip.
      return date === ''
        ? { value: '', problem: `"${typed}" is not a date I can read` }
        : { value: date, problem: '' };
    }
    case 'gender': {
      const sex = normalGender(typed);
      return sex === ''
        ? { value: '', problem: `"${typed}" is not M or F` }
        : { value: sex, problem: '' };
    }
    case 'groupName':
      return { value: normalGroup(typed), problem: '' };
    case 'religion':
      return { value: normalReligion(typed), problem: '' };
    case 'privilege':
      return { value: normalPrivilege(typed), problem: '' };
    case 'studentStatus': {
      const parsed = parseStudentStatus(typed);
      return parsed === ''
        ? { value: '', problem: `"${typed}" is not Running, Irregular, Pending or Left on TC` }
        : { value: parsed, problem: '' };
    }
    case 'optionalSubjectId': {
      // The code as stored, or the paper's own name -- the office reads
      // "Agriculture" off a register and should not have to know it is AGRI.
      const found = choices.optionals.find((o) => loose(o.subjectId) === loose(typed))
        ?? choices.optionals.find((o) => looseName(o.subjectName) === looseName(typed));

      if (!found) {
        const offered = choices.optionals.length
          ? choices.optionals.map((o) => `${o.subjectId} (${o.subjectName})`).join(', ')
          : 'this class is offered none';
        return { value: '', problem: `"${typed}" is not a 4th subject here — ${offered}` };
      }

      // Would this child sit it, if it WERE their 4th subject? Asked of
      // excludedBy, the app's own rule, rather than a second copy of it --
      // with optionalSubjectId set to this paper, so the branch being
      // decided here cannot answer its own question.
      const shutOut = excludedBy(found, { ...student, optionalSubjectId: found.subjectId });
      if (shutOut === 'group') {
        return {
          value: '',
          problem: `${found.subjectName} is not offered to ${student.groupName || 'this group'}`,
        };
      }
      if (shutOut !== null) {
        return { value: '', problem: `${found.subjectName} is not a paper this student sits` };
      }

      return { value: found.subjectId, problem: '' };
    }
    default:
      return { value: typed, problem: '' };
  }
}

/** What this student's record holds now, in the same form a cell is read into,
 *  so that "unchanged" means unchanged and not merely "spelt differently". */
function storedValue(s: StudentDetail, column: EditColumn): string {
  if (column.field === 'rollNo') return s.rollNo ? String(s.rollNo) : '';
  if (column.field === 'studentStatus') return normalStudentStatus(s);
  const held = (s[column.field] as string | undefined) ?? '';
  if (column.field === 'groupName') return normalGroup(held);
  if (column.field === 'religion') return normalReligion(held);
  if (column.field === 'privilege') return normalPrivilege(held);
  return held.trim();
}

export type Edit = {
  studentId: string;
  /** For telling the office what is about to happen, child by child. */
  fullName: string;
  rollNo: number;
  /** Only the fields that actually changed. '' means clear this field. */
  changes: Partial<Record<EditField, string>>;
};

/**
 * One row read against the record it came from.
 *
 * `changes` holds only what differs, so an untouched row is no write at all —
 * which keeps the audit stamp honest about who last touched a record.
 */
export function changesIn(
  student: StudentDetail,
  row: string[],
  choices: Choices = NO_CHOICES,
): { changes: Partial<Record<EditField, string>>; problems: string[] } {
  const changes: Partial<Record<EditField, string>> = {};
  const problems: string[] = [];

  COLUMNS.forEach((column, i) => {
    const typed = (row[i] ?? '').trim();

    // A box still holding what was put in it is not examined at all. Without
    // this, a value already in the database that this page would refuse --
    // an old 4th subject for a paper the class no longer offers, say -- would
    // report a problem on a row nobody touched and block the whole save.
    if (typed === shownValue(student, column).trim()) return;

    const got = readCell(column, typed, choices, student);
    if (got.problem) { problems.push(got.problem); return; }
    if (got.value !== storedValue(student, column)) changes[column.field] = got.value;
  });

  return { changes, problems };
}

export type Plan = {
  edits: Edit[];
  /** Said in words, naming the child, because a row number means nothing to
   *  somebody holding a register. */
  problems: string[];
};

/**
 * Every row read against its own record, with the whole section's roll
 * numbers in view.
 *
 * `inSection` is every student of the section, not only the rows on screen.
 * Filtering to rolls 1-5 and moving one of them to 40 has to notice the roll
 * 40 that is sitting out of sight, or the section ends up with two of them
 * and every lookup by roll — quick entry most of all — picks whichever it
 * finds first.
 */
export function planFor(
  shown: StudentDetail[],
  cells: Cells,
  inSection: { studentId: string; rollNo: number; fullName: string }[],
  choices: Choices = NO_CHOICES,
): Plan {
  const edits: Edit[] = [];
  const problems: string[] = [];

  shown.forEach((student, i) => {
    const got = changesIn(student, cells[i] ?? [], choices);
    for (const problem of got.problems) problems.push(`${student.fullName}: ${problem}.`);
    if (Object.keys(got.changes).length > 0) {
      edits.push({
        studentId: student.studentId,
        fullName: student.fullName,
        rollNo: student.rollNo,
        changes: got.changes,
      });
    }
  });

  // The section as it WOULD be, then anywhere two children would share a roll.
  const after = new Map<string, { rollNo: number; fullName: string }>();
  for (const s of inSection) after.set(s.studentId, { rollNo: s.rollNo, fullName: s.fullName });
  for (const e of edits) {
    const was = after.get(e.studentId) ?? { rollNo: e.rollNo, fullName: e.fullName };
    after.set(e.studentId, {
      rollNo: e.changes.rollNo !== undefined ? +e.changes.rollNo : was.rollNo,
      fullName: e.changes.fullName ?? was.fullName,
    });
  }

  const byRoll = new Map<number, string[]>();
  for (const who of after.values()) {
    byRoll.set(who.rollNo, [...(byRoll.get(who.rollNo) ?? []), who.fullName]);
  }
  for (const [roll, names] of [...byRoll.entries()].sort((a, b) => a[0] - b[0])) {
    if (names.length > 1) {
      problems.push(`Roll ${roll} would belong to ${names.sort().join(' and ')}.`);
    }
  }

  return { edits: problems.length ? [] : edits, problems };
}

/** "3 students" / "1 student" — for a button that must not say "1 students". */
export const countOf = (n: number, what = 'student') =>
  `${n} ${what}${n === 1 ? '' : 's'}`;

/** What one edit changed, in words: "roll 12 → 14, mobile cleared". */
export function describe(edit: Edit): string {
  const label = (f: EditField) => COLUMNS.find((c) => c.field === f)?.key ?? f;
  return Object.entries(edit.changes)
    .map(([f, v]) => (v === '' ? `${label(f as EditField)} cleared` : `${label(f as EditField)} → ${v}`))
    .join(', ');
}

// ---------------------------------------------------------------------------
// which columns are on screen

/**
 * Thirteen columns do not fit a screen, and nobody is correcting thirteen
 * things at once. So which columns are drawn is a choice.
 *
 * THE CHOICE NEVER CHANGES WHAT A ROW HOLDS. `cells` is always the full
 * thirteen, read from the record and written back to it; hiding a column only
 * stops it being drawn. Without that, a hidden column would read as an
 * emptied one -- and on this page an empty box clears the field, so narrowing
 * the grid to "mobile" would quietly wipe the date of birth of everybody on
 * screen and report it as a correction.
 */
export const COLUMN_KEYS: string[] = COLUMNS.map((c) => c.key);

/** A column on screen, with WHERE its value sits in a stored row. */
export type ShownColumn = { column: EditColumn; at: number };

/**
 * The columns to draw, in the stored order.
 *
 * An empty choice means all of them, not none. A grid with no columns is a
 * blank rectangle with a Save button under it, and "I have unticked
 * everything" is never what anybody meant by it.
 */
export function shownColumns(picked: ReadonlySet<string>): ShownColumn[] {
  const all = COLUMNS.map((column, at) => ({ column, at }));
  const chosen = all.filter(({ column }) => picked.has(column.key));
  return chosen.length ? chosen : all;
}

/** The rows the grid is handed: the chosen columns of the chosen rows. */
export const viewOf = (cells: Cells, shown: ShownColumn[], rows: number[]): Cells =>
  rows.map((r) => shown.map(({ at }) => cells[r]?.[at] ?? ''));

/**
 * The grid's rows written back onto the rows they were taken from.
 *
 * `rows` is the same list viewOf was given, in the same order, which is what
 * pairs grid row 0 with whichever student it was drawn from. Anything beyond
 * the columns on screen is dropped on purpose: a block pasted wider than the
 * visible columns would otherwise run on into fields nobody can see, putting a
 * religion in the blood group with nothing on screen to notice it by.
 */
export function mergeView(
  cells: Cells,
  shown: ShownColumn[],
  rows: number[],
  view: Cells,
): Cells {
  const next = cells.map((row) => [...row]);
  rows.forEach((r, j) => {
    const typed = view[j];
    if (!next[r] || !typed) return;
    shown.forEach(({ at }, i) => {
      if (typed[i] !== undefined) next[r][at] = typed[i];
    });
  });
  return next;
}

const COLUMN_SETTING = 'schooltrack.bulk.columns';

/**
 * The remembered choice of columns.
 *
 * Unreadable, missing, or naming nothing this page has means all of them --
 * so a setting written by an older version, or by a hand, cannot leave
 * somebody staring at a grid with no columns in it.
 *
 * Pure, so the rule is tested where there is no browser to store it in.
 */
export function wantedColumns(stored: string | null): Set<string> {
  const mapped = (stored ?? '').split('|').map((k) => (k === 'fee privilege' ? 'category' : k));
  const keys = mapped.filter((k) => COLUMN_KEYS.includes(k));
  return new Set(keys.length ? keys : COLUMN_KEYS);
}

export function pickedColumns(): Set<string> {
  try {
    return wantedColumns(localStorage.getItem(COLUMN_SETTING));
  } catch {
    return new Set(COLUMN_KEYS);            // private window, blocked storage
  }
}

export function storeColumns(picked: ReadonlySet<string>) {
  try {
    localStorage.setItem(COLUMN_SETTING, [...picked].join('|'));
  } catch { /* the choice simply will not be remembered */ }
}

// ---------------------------------------------------------------------------
// which rows are on screen

const columnFor = (field: EditField): EditColumn =>
  COLUMNS.find((c) => c.field === field) as EditColumn;

/** One field of a record, spelt the way the grid and the filters both spell
 *  it, so that "Science" from a filter and "science" in the database are the
 *  same thing and a run of the filter does not come back empty. */
const storedFor = (s: StudentDetail, field: EditField): string =>
  storedValue(s, columnFor(field));

/**
 * What narrows the rows, once a class is up.
 *
 * EVERY ONE OF THESE IS MATCHED AGAINST THE STORED RECORD, never against what
 * is typed in the grid. Match the typed value instead and a row leaves the
 * screen the moment it is corrected: set the filter to Science, put one
 * child's group right as Humanities, and the row being worked in vanishes
 * mid-word -- carrying an edit that is still in `cells` and still about to be
 * saved. Filtering on what is STORED keeps a row where it is until it has
 * been saved and read back.
 */
export type RowFilter = {
  group: string;
  religion: string;
  gender: string;
  privilege: string;
  studentStatus?: string;
  /** A name, a roll or a registration number -- the student list's own rule. */
  text: string;
  /** The rolls asked for, as parseRolls answers it. null is every roll. */
  rolls: Set<number> | null;
};

export const NO_FILTER: RowFilter = {
  group: '', religion: '', gender: '', privilege: '', studentStatus: '', text: '', rolls: null,
};

/** Is this filter doing anything at all? For telling somebody that the rows
 *  they cannot see are hidden rather than missing. */
export const isNarrowed = (f: RowFilter): boolean =>
  f.group !== '' || f.religion !== '' || f.gender !== ''
  || f.privilege !== '' || (f.studentStatus ?? '') !== '' || f.text.trim() !== '' || f.rolls !== null;

export function keeps(s: StudentDetail, f: RowFilter): boolean {
  if (f.group && storedFor(s, 'groupName') !== f.group) return false;
  if (f.religion && storedFor(s, 'religion') !== f.religion) return false;
  if (f.gender && storedFor(s, 'gender') !== f.gender) return false;
  if (f.privilege && storedFor(s, 'privilege') !== f.privilege) return false;
  if (f.studentStatus && normalStudentStatus(s) !== f.studentStatus) return false;
  if (!wantedRoll(f.rolls, s.rollNo)) return false;
  return matchesStudent(s, searchNeedle(f.text));
}

/**
 * Which rows the filter keeps, as POSITIONS in the list handed in.
 *
 * Positions rather than students, because a position is what pairs a row with
 * its cells, and the page holds one full-width row per student read.
 */
export const rowsKept = (students: StudentDetail[], f: RowFilter): number[] =>
  students.map((_, i) => i).filter((i) => keeps(students[i], f));

/**
 * The values a field actually holds in the rows that are up.
 *
 * A filter should offer only what is in front of somebody: a religion the
 * school does not record, or a group this class does not stream, is a dead
 * option that answers "no students" and looks like a fault.
 */
export function valuesIn(students: StudentDetail[], field: EditField): string[] {
  const seen = new Set<string>();
  for (const s of students) {
    const value = storedFor(s, field);
    if (value) seen.add(value);
  }
  return [...seen].sort();
}

// ---------------------------------------------------------------------------
// several sections at once

/**
 * Sections planned together.
 *
 * One call of planFor PER SECTION, because the roll check is a section's
 * check: roll 1 exists in every section of a class, and a plan that pooled
 * them would report a whole class as a pile of clashes. The label is the
 * section's own name, put in front of its problems, so that with more than
 * one section up "Roll 2 would belong to two people" says which roll 2.
 *
 * Nothing is saved while anything is wrong, across all of them. A save that
 * applied one section and refused another would leave the office unable to
 * see which half went in -- the same reason planFor itself returns no edits
 * at all once it has a problem to report.
 */
export function mergePlans(parts: { label?: string; plan: Plan }[]): Plan {
  const problems = parts.flatMap(
    ({ label, plan }) => plan.problems.map((p) => (label ? `${label} — ${p}` : p)),
  );
  const edits = parts.flatMap(({ plan }) => plan.edits);
  return { edits: problems.length ? [] : edits, problems };
}

// ---------------------------------------------------------------------------
// the columns that are a list rather than a box

/**
 * The values a column will take, where it takes only a few.
 *
 * Five of the thirteen have a closed set of answers, and a box is the wrong
 * shape for all five. Typing them out invites a spelling the rest of the app
 * does not recognise, and every one of those spellings comes back as a
 * refusal in the problem list -- "Science" typed as "Sciense", a fee
 * arrangement as "half-fee", a sex as anything but M or F, a paper by a name
 * the class does not offer. The normalisers in groups.ts, religions.ts,
 * privileges.ts and batch.ts exist to forgive much of that, which is exactly
 * the sign that nobody should have been typing it in the first place.
 *
 * The 4th subject is shown by NAME and stored by its id. The office reads
 * "Agriculture" off a register; AGRI is the app's business, not theirs. It is
 * also the column where a slip is invisible -- an id excludedBy() does not
 * know shuts a child out of EVERY optional paper at once -- so it is the one
 * that most deserves to be unmistakable.
 *
 * Anything else answers undefined and stays a box.
 */
export function optionsFor(column: EditColumn, choices: Choices): CellOption[] | undefined {
  const plain = (list: string[]) => list.map((value) => ({ value, label: value }));

  switch (column.field) {
    case 'groupName': return plain(GROUPS);
    case 'religion': return plain(RELIGIONS);
    case 'privilege': return plain(PRIVILEGES);
    case 'studentStatus': return plain(STUDENT_STATUSES);
    case 'gender':
      // Said as the student form says it, stored as M and F the way every
      // other screen reads it. This is the column normalGender() works
      // hardest on -- it forgives male, boy, girl, g, b -- and the forgiving
      // is only needed because somebody was typing.
      return [{ value: 'M', label: 'Male' }, { value: 'F', label: 'Female' }];
    case 'optionalSubjectId':
      return choices.optionals.map((o) => ({ value: o.subjectId, label: o.subjectName }));
    default: return undefined;
  }
}
