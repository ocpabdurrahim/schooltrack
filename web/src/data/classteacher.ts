import { isAdminRole } from './roles';
/**
 * Who may take which section's register.
 *
 * A section has one CLASS TEACHER: the teacher who takes its first period,
 * and so the person who takes its attendance. The name lives on the class
 * document as a single lowercase email, which only an administrator may
 * write -- a teacher cannot make themselves anybody's class teacher.
 *
 * Everything here is pure, so the page and the rule can be read side by side
 * and seen to say the same thing. The RULE is the control; the page only
 * spares a teacher from being offered a register that would be refused.
 * See `marksAttendanceFor()` in firestore.rules, and the Kotlin twin in
 * android/.../data/ClassTeacher.kt.
 */

/** A class, as far as this question is concerned. */
export type TaughtClass = { classId: string; classTeacher?: string };

export type RegisterTaker =
  | { kind: 'staff'; role: string; email: string }
  | { kind: string };

/** Addresses are compared folded: an admin may have typed Rahim@School.bd. */
function same(a: string | undefined, b: string | undefined): boolean {
  const l = (a ?? '').trim().toLowerCase();
  const r = (b ?? '').trim().toLowerCase();
  return l !== '' && l === r;
}

/** Whether the role is a teaching role (Teacher or Class Teacher). */
export function isTeachingRole(role: string): boolean {
  return role === 'TEACHER' || role === 'CLASS_TEACHER';
}

/** Is this person the named class teacher of this section? */
export function isClassTeacherOf(who: RegisterTaker, c: TaughtClass | undefined): boolean {
  if (!c || who.kind !== 'staff') return false;
  const staff = who as { role: string; email: string };
  return isTeachingRole(staff.role) && same(staff.email, c.classTeacher);
}

/**
 * May this person mark this section's attendance?
 *
 * An ADMIN may mark any section's. A class teacher is away sometimes and the
 * register still has to be taken that morning, so there has to be somebody
 * who can always take it.
 *
 * A TEACHER or CLASS_TEACHER may mark only the sections they are class
 * teacher of -- and one who is nobody's class teacher may mark nothing.
 */
export function canMarkAttendance(who: RegisterTaker, c: TaughtClass | undefined): boolean {
  if (who.kind !== 'staff') return false;
  const staff = who as { role: string; email: string };
  if (isAdminRole(staff.role)) return true;
  if (!isTeachingRole(staff.role)) return false;
  return isClassTeacherOf(who, c);
}

/** The sections worth offering this person a register for. */
export function registersFor<T extends TaughtClass>(
  who: RegisterTaker,
  classes: readonly T[],
): T[] {
  if (who.kind !== 'staff') return [];
  const staff = who as { role: string };
  if (isAdminRole(staff.role)) return [...classes];
  if (!isTeachingRole(staff.role)) return [];
  return classes.filter((c) => isClassTeacherOf(who, c));
}

/**
 * Sections whose students this person may add or edit.
 * ADMIN and OFFICE manage all sections; CLASS_TEACHER manages only the
 * sections where `c.classTeacher` matches their email.
 */
export function managedClassesFor<T extends TaughtClass>(
  who: RegisterTaker,
  classes: readonly T[],
): T[] {
  if (who.kind !== 'staff') return [];
  const staff = who as { role: string; email: string };
  if (isAdminRole(staff.role) || staff.role === 'OFFICE') return [...classes];
  if (staff.role === 'CLASS_TEACHER') return classes.filter((c) => same(staff.email, c.classTeacher));
  return [];
}

/** Whether this person may add or edit a student in `classId`. */
export function canEditStudentInClass(
  who: RegisterTaker,
  classId: string | undefined,
  classes: readonly TaughtClass[],
): boolean {
  if (who.kind !== 'staff') return false;
  const staff = who as { role: string; email: string };
  if (isAdminRole(staff.role) || staff.role === 'OFFICE') return true;
  if (staff.role !== 'CLASS_TEACHER' || !classId) return false;
  const cls = classes.find((c) => c.classId === classId);
  return Boolean(cls && same(staff.email, cls.classTeacher));
}

/**
 * Has this person any register at all? A teacher with none can mark nothing,
 * and the page says so rather than showing empty dropdowns.
 */
export function hasRegisters(who: RegisterTaker, classes: readonly TaughtClass[]): boolean {
  return registersFor(who, classes).length > 0;
}

/**
 * The class teacher's name for showing, given the staff list to look it up in.
 *
 * Falls back to the address, then to "" -- a section whose class teacher has
 * since been removed from the staff list should read as unset rather than
 * print a stranger's email at the top of the register.
 */
export function classTeacherName(
  c: TaughtClass | undefined,
  staff: readonly { email: string; name?: string; role?: string; active?: boolean }[],
): string {
  const addr = (c?.classTeacher ?? '').trim().toLowerCase();
  if (!addr) return '';
  const m = staff.find((p) => p.email.trim().toLowerCase() === addr);
  if (!m || m.active === false) return '';
  return (m.name ?? '').trim() || addr;
}

/** Whether this role may collect fees (ADMIN/ACCOUNTS school-wide, CLASS_TEACHER for their class). */
export function canCollectFeeRole(who: RegisterTaker): boolean {
  if (who.kind !== 'staff') return false;
  const role = (who as { role: string }).role;
  return isAdminRole(role) || role === 'ACCOUNTS' || role === 'CLASS_TEACHER';
}

/** Whether this role may view school-wide finance reports, expenses, and payroll. */
export function canSeeFinanceRole(who: RegisterTaker): boolean {
  if (who.kind !== 'staff') return false;
  const role = (who as { role: string }).role;
  return isAdminRole(role) || role === 'ACCOUNTS';
}

/** Sections this person may collect fees and view dues for. */
export function feeClassesFor<T extends TaughtClass>(
  who: RegisterTaker,
  classes: readonly T[],
): T[] {
  if (who.kind !== 'staff') return [];
  const staff = who as { role: string; email: string };
  if (isAdminRole(staff.role) || staff.role === 'ACCOUNTS') return [...classes];
  if (staff.role === 'CLASS_TEACHER') return classes.filter((c) => same(staff.email, c.classTeacher));
  return [];
}

/**
 * Sections visible in reports, results, routine, archive, and attendance
 * views: CLASS_TEACHER sees strictly their assigned class(es) and never falls
 * back to other classes; all other roles keep existing visibility.
 */
export function visibleClassesFor<T extends TaughtClass>(
  who: RegisterTaker,
  classes: readonly T[],
): T[] {
  if (who.kind !== 'staff') return [];
  const staff = who as { role: string; email: string };
  if (staff.role === 'CLASS_TEACHER') return classes.filter((c) => same(staff.email, c.classTeacher));
  return [...classes];
}

/** True when a student's stamped session matches the active session year (or has no 4-digit year tag). */
export function studentMatchesSession(
  studentSession: string | undefined | null,
  activeSession: string,
): boolean {
  const target = activeSession.trim();
  if (!target) return true;
  const exp = (studentSession ?? '').trim();
  if (/^\d{4}$/.test(exp) && exp !== target) return false;
  return true;
}
