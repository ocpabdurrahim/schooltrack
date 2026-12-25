/**
 * A student's enrollment status: Running, Irregular, Pending, or Left on TC.
 *
 * Legacy records only carry `status: 'A' | 'I'` (Active vs Inactive). Keeping
 * `studentStatus` alongside `status` preserves every existing Firestore query
 * (`where('status', '==', 'A')`) while distinguishing:
 *   - Running    ('A') — attending and counted in fee collection
 *   - Irregular  ('A') — kept on the roll, counted out of fee collection
 *   - Pending    ('I') — archived pending authority decision; off active registers and fees, history kept
 *   - Left on TC ('I') — left the school, counted out of fee collection
 */

export type StudentEnrollmentStatus = 'Running' | 'Irregular' | 'Pending' | 'Left on TC';

export const STUDENT_STATUSES: StudentEnrollmentStatus[] = [
  'Running',
  'Irregular',
  'Pending',
  'Left on TC',
];

const ALIASES: Record<string, StudentEnrollmentStatus> = {
  running: 'Running',
  active: 'Running',
  studying: 'Running',
  a: 'Running',
  irregular: 'Irregular',
  irreg: 'Irregular',
  pending: 'Pending',
  hold: 'Pending',
  onhold: 'Pending',
  undecided: 'Pending',
  archived: 'Pending',
  archive: 'Pending',
  leftontc: 'Left on TC',
  lefttc: 'Left on TC',
  left: 'Left on TC',
  tc: 'Left on TC',
  tcissued: 'Left on TC',
  transfer: 'Left on TC',
  transferred: 'Left on TC',
  inactive: 'Left on TC',
  i: 'Left on TC',
};

/** Parses typed or imported text into a canonical status, or '' if unrecognised. */
export function parseStudentStatus(
  raw: string | null | undefined,
): StudentEnrollmentStatus | '' {
  const key = (raw ?? '').trim().toLowerCase().replace(/[^a-z]/g, '');
  return key ? (ALIASES[key] ?? '') : '';
}

/**
 * Effective status of a student record. Blank or legacy 'A' reads as Running;
 * legacy 'I' reads as Left on TC.
 */
export function normalStudentStatus(
  student: { status?: 'A' | 'I' | string | null; studentStatus?: string | null },
): StudentEnrollmentStatus {
  const explicit = parseStudentStatus(student.studentStatus);
  if (explicit) return explicit;
  return student.status === 'I' ? 'Left on TC' : 'Running';
}

/** Maps enrollment status back onto the legacy Firestore `status` field. */
export const legacyStatusFor = (st: StudentEnrollmentStatus): 'A' | 'I' =>
  st === 'Left on TC' || st === 'Pending' ? 'I' : 'A';

/** True only when the student should be billed / counted in fee collection. */
export const isFeeEligibleStudent = (
  student: { status?: 'A' | 'I' | string | null; studentStatus?: string | null },
): boolean => student.status !== 'I' && normalStudentStatus(student) === 'Running';
