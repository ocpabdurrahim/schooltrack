import { isAdminRole } from './roles';
/**
 * Who may enter which paper's marks.
 *
 * A teacher is given papers, not the whole exam: "Class 9 - A, English 1st
 * Paper". The assignment lives on the member document as a flat list of
 * `classId|subjectId` keys, which is what lets the Firestore rule check it
 * without a second document read -- the rule already fetches that document to
 * learn the role, and a list of strings is something rules can test with `in`.
 *
 * Everything here is pure, so the page and the rule can be read side by side
 * and seen to say the same thing. The RULE is the control; the page only
 * spares a teacher from being offered a paper that would be refused.
 */

/** The key a single paper is remembered by. */
export function teachKey(classId: string, subjectId: string): string {
  return `${classId}|${subjectId}`;
}

/** Back to its parts, for showing an assignment in words. */
export function teachParts(key: string): { classId: string; subjectId: string } {
  const cut = key.indexOf('|');
  return cut < 0
    ? { classId: key, subjectId: '' }
    : { classId: key.slice(0, cut), subjectId: key.slice(cut + 1) };
}

/** Is this paper one of theirs? */
export function teachesPaper(
  teaches: readonly string[] | undefined | null,
  classId: string,
  subjectId: string,
): boolean {
  if (!classId || !subjectId) return false;
  return (teaches ?? []).includes(teachKey(classId, subjectId));
}

export type MarkWriter =
  | { kind: 'staff'; role: string; teaches?: readonly string[] }
  | { kind: string };

/**
 * May this person save marks for this paper?
 *
 * An ADMIN may save any paper's. A TEACHER may save only the papers they
 * were given -- and a teacher given nothing may save nothing, which is the
 * safe way round: a new account should start with no reach rather than all
 * of it. No other role may save marks at all, which is what the rules have
 * always said.
 */
export function canEnterMarks(who: MarkWriter, classId: string, subjectId: string): boolean {
  if (who.kind !== 'staff') return false;
  const staff = who as { role: string; teaches?: readonly string[] };
  if (isAdminRole(staff.role)) return true;
  if (staff.role !== 'TEACHER' && staff.role !== 'CLASS_TEACHER') return false;
  return teachesPaper(staff.teaches, classId, subjectId);
}

/** The classes worth offering this person, out of the ones that exist. */
export function classesFor<T extends { classId: string }>(
  who: MarkWriter,
  classes: readonly T[],
): T[] {
  if (who.kind !== 'staff') return [];
  const staff = who as { role: string; teaches?: readonly string[] };
  if (staff.role !== 'TEACHER' && staff.role !== 'CLASS_TEACHER') return [...classes];
  const mine = new Set((staff.teaches ?? []).map((k) => teachParts(k).classId));
  return classes.filter((c) => mine.has(c.classId));
}

/** The subjects worth offering this person for one class. */
export function subjectsFor<T extends { subjectId: string }>(
  who: MarkWriter,
  classId: string,
  subjects: readonly T[],
): T[] {
  if (who.kind !== 'staff') return [];
  const staff = who as { role: string; teaches?: readonly string[] };
  if (staff.role !== 'TEACHER' && staff.role !== 'CLASS_TEACHER') return [...subjects];
  return subjects.filter((s) => teachesPaper(staff.teaches, classId, s.subjectId));
}
