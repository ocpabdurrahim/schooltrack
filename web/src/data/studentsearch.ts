/**
 * What counts as a match when somebody types in the student search box or
 * narrows the list by group, sex, religion, 4th subject, fee privilege or
 * blood group.
 *
 * The box accepts three different things at once -- a name, a roll number, a
 * registration number -- so the rule for each has to be chosen deliberately,
 * and the choice is this:
 *
 *   a NAME is matched LOOSELY, anywhere in the name, because that is how
 *   people look for a name: half of one, the bit they can remember, the
 *   spelling they think it is.
 *
 *   every IDENTIFIER -- roll, registration number, student id -- is matched
 *   EXACTLY, because an identifier is a thing you have in front of you and
 *   copy out in full, and because a loose identifier swamps everything else.
 *
 * That second rule is here because of a real bug. The registration number used
 * to be matched loosely, like the name. One section's registration numbers are
 * a dense consecutive block of six-digit numbers, so typing a single digit --
 * meaning a roll -- matched almost every child in the section, because every
 * one of those numbers contains that digit somewhere. The section next to it
 * had no registration numbers at all, so the same search looked perfect there,
 * which is exactly how it was reported: works in one class but not the other.
 * A loose match on a dense numeric identifier is not a search, it is a way of
 * returning the whole class.
 *
 * Pure, so the web and the phone can be read side by side and seen to agree.
 * The Kotlin twin is android/.../data/StudentSearch.kt and the SAME cases are
 * tested on both.
 */

import { normalGroup } from './groups';
import { normalPrivilege } from './privileges';
import { normalReligion } from './religions';
import { normalStudentStatus } from './studentstatus';
import type { Cell } from './xlsx';
import { transliterateNameToBn } from '../i18n';

/** A student, as far as searching and filtering are concerned. */
export type SearchableStudent = {
  studentId: string;
  fullName?: string;
  fullNameBn?: string | null;
  rollNo?: number | string | null;
  regNo?: string | null;
  groupName?: string | null;
  gender?: string | null;
  religion?: string | null;
  optionalSubjectId?: string | null;
  privilege?: string | null;
  bloodGroup?: string | null;
  session?: string | null;
  status?: 'A' | 'I' | string | null;
  studentStatus?: string | null;
};

/** Sentinel filter value matching students whose field is empty / not recorded. */
export const UNSET = '__NONE__';

export type StudentFilters = {
  text: string;
  session?: string;
  group: string;
  gender: string;
  religion: string;
  optionalSubjectId: string;
  privilege: string;
  studentStatus?: string;
  bloodGroup: string;
};

export const EMPTY_FILTERS: StudentFilters = {
  text: '',
  session: '',
  group: '',
  gender: '',
  religion: '',
  optionalSubjectId: '',
  privilege: '',
  studentStatus: '',
  bloodGroup: '',
};

/** What was typed, ready to compare: trimmed and folded. */
export function searchNeedle(text: string): string {
  return text.trim().toLowerCase();
}

/** An identifier matches only when it is the whole thing, folded and trimmed. */
function sameId(value: unknown, needle: string): boolean {
  if (value === undefined || value === null) return false;
  const v = String(value).trim().toLowerCase();
  return v !== '' && v === needle;
}

/** Sex folded to 'M' or 'F' when recognised, or trimmed otherwise. */
export function normalSex(raw: string | null | undefined): string {
  const v = (raw ?? '').trim();
  if (!v) return '';
  const letters = v.toLowerCase().replace(/[^a-z]/g, '');
  if (letters === 'm' || letters === 'male' || letters === 'boy' || letters === 'b') return 'M';
  if (letters === 'f' || letters === 'female' || letters === 'girl' || letters === 'g') return 'F';
  return v;
}

export function sexLabel(code: string): string {
  if (code === 'M') return 'Male';
  if (code === 'F') return 'Female';
  return code;
}

function normSession(raw: string | null | undefined): string {
  return (raw ?? '').trim();
}

function normOptional(raw: string | null | undefined): string {
  return (raw ?? '').trim();
}

function normBlood(raw: string | null | undefined): string {
  return (raw ?? '').trim().toUpperCase().replace(/\s+/g, '');
}

/**
 * Does this student match what was typed?
 *
 * An empty box matches everybody -- the list is then just the section.
 *
 * Note the `?? ''` on the name. A student record with no name at all used to
 * throw here, and because the throw happened inside the filter it took the
 * whole search down and the page showed "Could not read the student list."
 * One bad row should cost you that row, not the search.
 */
export function matchesStudent(s: SearchableStudent, needle: string): boolean {
  if (!needle) return true;

  // the name, loosely (English, stored Bangla, or auto-transliterated Bangla)
  if ((s.fullName ?? '').toLowerCase().includes(needle)) return true;
  if ((s.fullNameBn ?? '').toLowerCase().includes(needle)) return true;
  if (/[\u0980-\u09FF]/.test(needle)) {
    if (transliterateNameToBn(s.fullName).toLowerCase().includes(needle)) return true;
  }

  // the identifiers, exactly
  return sameId(s.rollNo, needle)
    || sameId(s.studentId, needle)
    || sameId(s.regNo, needle);
}

function matchesChoice(actual: string, wanted: string): boolean {
  if (!wanted) return true;
  if (wanted === UNSET) return actual === '';
  return actual === wanted;
}

/** Does this student satisfy every text and attribute filter? */
export function matchesFilters(s: SearchableStudent, f: StudentFilters): boolean {
  if (!matchesChoice(normSession(s.session), f.session ?? '')) return false;
  if (!matchesChoice(normalGroup(s.groupName), f.group)) return false;
  if (!matchesChoice(normalSex(s.gender), f.gender)) return false;
  if (!matchesChoice(normalReligion(s.religion), f.religion)) return false;
  if (!matchesChoice(normOptional(s.optionalSubjectId), f.optionalSubjectId)) return false;
  if (f.privilege && normalPrivilege(s.privilege) !== f.privilege) return false;
  if (f.studentStatus && normalStudentStatus(s) !== f.studentStatus) return false;
  if (!matchesChoice(normBlood(s.bloodGroup), f.bloodGroup)) return false;
  return matchesStudent(s, searchNeedle(f.text));
}

export function filterStudents<T extends SearchableStudent>(
  students: readonly T[],
  filters: StudentFilters,
): T[] {
  return students.filter((s) => matchesFilters(s, filters));
}

/** Count of active attribute filters (excluding the free-text box). */
export function activeFilterCount(f: StudentFilters): number {
  return [
    f.session ?? '', f.group, f.gender, f.religion, f.optionalSubjectId,
    f.privilege, f.studentStatus ?? '', f.bloodGroup,
  ].filter((v) => v !== '').length;
}

export type FilterChoices = {
  values: string[];
  hasUnset: boolean;
};

function collectChoices(
  students: readonly SearchableStudent[],
  read: (s: SearchableStudent) => string,
  allowUnset = true,
): FilterChoices {
  const seen = new Set<string>();
  let hasUnset = false;
  for (const s of students) {
    const v = read(s);
    if (v === '') {
      if (allowUnset) hasUnset = true;
    } else {
      seen.add(v);
    }
  }
  return { values: [...seen].sort((a, b) => a.localeCompare(b)), hasUnset };
}

export type StudentFilterOptions = {
  sessions: FilterChoices;
  groups: FilterChoices;
  genders: FilterChoices;
  religions: FilterChoices;
  optionals: FilterChoices;
  privileges: FilterChoices;
  studentStatuses: FilterChoices;
  bloodGroups: FilterChoices;
};

/**
 * Distinct values present in the loaded list for each filter.
 *
 * Built from the students already fetched rather than hard-coded so a school
 * or class sees only the options that actually exist there (including "Not set"
 * whenever some students lack that field, so missing records are easy to spot).
 */
export function filterOptionsFor(students: readonly SearchableStudent[]): StudentFilterOptions {
  return {
    sessions: collectChoices(students, (s) => normSession(s.session)),
    groups: collectChoices(students, (s) => normalGroup(s.groupName)),
    genders: collectChoices(students, (s) => normalSex(s.gender)),
    religions: collectChoices(students, (s) => normalReligion(s.religion)),
    optionals: collectChoices(students, (s) => normOptional(s.optionalSubjectId)),
    // Blank privilege means Regular everywhere in the app, so there is no separate unset bucket.
    privileges: collectChoices(students, (s) => normalPrivilege(s.privilege), false),
    studentStatuses: collectChoices(students, (s) => normalStudentStatus(s), false),
    bloodGroups: collectChoices(students, (s) => normBlood(s.bloodGroup)),
  };
}

/** True when picking a value in this dropdown can narrow the list at all. */
export function hasChoices(c: FilterChoices): boolean {
  return c.values.length + (c.hasUnset ? 1 : 0) > 1;
}

export type ExportableStudent = SearchableStudent & {
  className: string;
  section: string;
  rollNo: number;
  session?: string;
  dob?: string;
  admissionDate?: string;
  fatherName?: string;
  motherName?: string;
  mobileNo?: string;
  status?: 'A' | 'I';
};

/**
 * Formats a filtered student list as spreadsheet rows (header + one row per
 * student) ready for workbookOf() in xlsx.ts.
 */
export function studentExportRows(
  students: readonly ExportableStudent[],
  opts: {
    subjectName: ReadonlyMap<string, string>;
    attendance?: ReadonlyMap<string, { present: number; marked: number; percent: number | null }>;
    includeAttendance?: boolean;
    fees?: ReadonlyMap<string, { paid: number; due: number }>;
    includeMoney?: boolean;
  },
): Cell[][] {
  const header: Cell[] = [
    'Roll',
    'Name',
    'Bangla Name',
    'Student ID',
    'Reg No',
    'Class',
    'Section',
    'Session',
    'Group',
    'Sex',
    'Religion',
    '4th Subject',
    'Category',
    'Blood Group',
    'Date of Birth',
    'Admission Date',
    "Father's Name",
    "Mother's Name",
    'Mobile No',
    'Status',
  ];
  if (opts.includeAttendance) {
    header.push('Present Days', 'Marked Days', 'Attendance %');
  }
  if (opts.includeMoney) {
    header.push('Paid', 'Due');
  }

  const out: Cell[][] = [header];
  for (const s of students) {
    const sex = normalSex(s.gender);
    const opt = s.optionalSubjectId
      ? (opts.subjectName.get(s.optionalSubjectId) ?? s.optionalSubjectId)
      : '';
    const row: Cell[] = [
      s.rollNo,
      s.fullName ?? '',
      (s.fullNameBn ?? '').trim() || transliterateNameToBn(s.fullName),
      s.studentId,
      s.regNo ?? '',
      s.className,
      s.section,
      (s.session ?? '').trim(),
      normalGroup(s.groupName),
      sex ? sexLabel(sex) : '',
      normalReligion(s.religion),
      opt,
      normalPrivilege(s.privilege),
      (s.bloodGroup ?? '').trim().toUpperCase(),
      s.dob ?? '',
      s.admissionDate ?? '',
      s.fatherName ?? '',
      s.motherName ?? '',
      s.mobileNo ?? '',
      normalStudentStatus(s),
    ];
    if (opts.includeAttendance) {
      const a = opts.attendance?.get(s.studentId);
      const hasAtt = a !== undefined && a.percent !== null;
      row.push(
        hasAtt ? a.present : '',
        hasAtt ? a.marked : '',
        hasAtt ? a.percent : '',
      );
    }
    if (opts.includeMoney) {
      const m = opts.fees?.get(s.studentId);
      row.push(m ? m.paid : '', m ? m.due : '');
    }
    out.push(row);
  }
  return out;
}
