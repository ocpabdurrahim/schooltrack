import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { SCHOOL_ID, db } from '../firebase';
import { matchesStudent, searchNeedle } from './studentsearch';
import { type Status, effectiveAttendanceStartDate, todayInDhaka } from './attendance';
import type { SchoolSettings } from './admin';
import type { StudentEnrollmentStatus } from './studentstatus';

export type StudentDetail = {
  studentId: string;
  fullName: string;
  /** Optional explicit Bangla spelling; auto-transliterated when blank. */
  fullNameBn?: string;
  rollNo: number;
  regNo?: string;
  classId: string;
  className: string;
  section: string;
  groupName?: string;
  /**
   * Islam, Hindu or Other, as the school's own table has it. It decides which
   * religion paper the student sits, so it is a marks field, not a detail.
   */
  religion?: string;
  /**
   * The standing fee arrangement: Regular, Scholarship, Donor family or Half
   * fee. It changes the tuition this student is charged every month, so it is
   * a money field, not a detail. Missing means Regular — see privileges.ts.
   */
  privilege?: string;
  /**
   * The optional (4th) paper this student takes — Higher Maths or Agriculture
   * here. It decides which papers they sit, so it belongs beside the group and
   * the religion rather than among the contact details.
   */
  optionalSubjectId?: string;
  gender?: string;
  dob?: string;
  fatherName?: string;
  motherName?: string;
  bloodGroup?: string;
  mobileNo?: string;
  /** YYYY-MM-DD — when present, monthly tuition is counted from this admission month onward. */
  admissionDate?: string;
  /** False for continuing students promoted into a class who do not owe ADMISSION fee again. */
  newAdmission?: boolean;
  /** Historical absent-day counts per session year imported from legacy registers. */
  importedAbsentDays?: Record<string, number>;
  /** Academic session year/label this student record is enrolled in (e.g. "2026"). */
  session?: string;
  /** Running (counted in fees), Irregular (kept on roll, excluded from fees), or Left on TC ('I'). */
  studentStatus?: StudentEnrollmentStatus;
  status: 'A' | 'I';
};

/**
 * Checks whether `rollNo` can be assigned to a student in `sectionStudents`.
 * Rejects non-positive/non-integer rolls and active (`status !== 'I'`) roll
 * collisions within the same section (excluding `excludeStudentId`).
 */
export function validateRollInSection(
  rollNo: number,
  sectionStudents: readonly Pick<StudentDetail, 'studentId' | 'rollNo' | 'fullName' | 'status'>[],
  excludeStudentId = '',
): string {
  if (!Number.isInteger(rollNo) || rollNo < 1) {
    return 'Roll number must be a whole number (1 or greater).';
  }
  const clash = sectionStudents.find(
    (s) => s.status !== 'I' && s.studentId !== excludeStudentId && s.rollNo === rollNo,
  );
  if (clash) {
    return `Roll ${rollNo} is already taken by ${clash.fullName} in this section.`;
  }
  return '';
}

const school = () => doc(db, 'schools', SCHOOL_ID);

export async function getStudent(studentId: string): Promise<StudentDetail | null> {
  const snap = await getDoc(doc(school(), 'students', studentId));
  if (!snap.exists()) return null;
  const raw = snap.data() as Omit<StudentDetail, 'studentId'>;
  return { studentId, ...raw, section: (raw.section ?? '').trim() };
}

/**
 * Students for the browser list.
 *
 * Firestore has no "contains" search, so the name filter is applied in the
 * browser over the section's students. That is fine at this size — a section
 * is tens of rows — and it keeps the query simple and index-free. If the roll
 * grows into the thousands, this is the thing to replace, not the data model.
 *
 * WHAT counts as a match lives in studentsearch.ts, with its reasons and its
 * tests: the name loosely, every identifier exactly.
 */
export async function findStudents(classId: string | null, text: string, includeLeft = false) {
  const base = collection(school(), 'students');
  const q = classId
    ? query(base, where('classId', '==', classId), orderBy('rollNo'))
    : query(base, orderBy('className'), orderBy('rollNo'));

  const snap = await getDocs(q);
  const needle = searchNeedle(text);

  return snap.docs
    .map((d) => {
      const raw = d.data() as Omit<StudentDetail, 'studentId'>;
      return { studentId: d.id, ...raw, section: (raw.section ?? '').trim() };
    })
    .filter((s) => includeLeft || s.status === 'A')
    .filter((s) => matchesStudent(s, needle));
}

// ---------------------------------------------------------------------------
// attendance history for one student

export type DayMark = { date: string; status: Status; markedVia?: string };

export type AttendanceSummary = {
  marked: number;
  present: number;
  absent: number;
  percent: number | null;
  absentPercent: number | null;
  recent: DayMark[];
};

/**
 * One student's attendance from `from` onwards.
 *
 * The percentage divides by DAYS MARKED, not by the calendar's working days —
 * the same choice as v_attendance_monthly in the APEX app. A class that only
 * started marking in March would otherwise show every student as hopeless.
 */
export async function attendanceFor(studentId: string, from: string): Promise<AttendanceSummary> {
  if (from > todayInDhaka()) {
    return {
      marked: 0,
      present: 0,
      absent: 0,
      percent: null,
      absentPercent: null,
      recent: [],
    };
  }
  const snap = await getDocs(query(
    collection(school(), 'attendanceMarks'),
    where('studentId', '==', studentId),
    where('date', '>=', from),
    orderBy('date', 'desc'),
    limit(400),
  ));

  const days = snap.docs.map((d) => d.data() as DayMark);
  const present = days.filter((d) => d.status === 'P' || d.status === 'L').length;
  const absent = days.filter((d) => d.status === 'A').length;

  return {
    marked: days.length,
    present,
    absent,
    percent: days.length ? Math.round((present / days.length) * 1000) / 10 : null,
    absentPercent: days.length ? Math.round((absent / days.length) * 1000) / 10 : null,
    recent: days.slice(0, 12),
  };
}

export const startOfYear = () => `${todayInDhaka().slice(0, 4)}-01-01`;
export const startOfMonth = () => `${todayInDhaka().slice(0, 7)}-01`;

// ---------------------------------------------------------------------------
// dashboard numbers

export type SchoolStats = {
  students: number | null;
  staff: number | null;
  classes: number | null;
  markedToday: number | null;
  presentToday: number | null;
  takenToday: boolean;
};

/**
 * Counted with aggregation queries, so the dashboard costs a handful of reads
 * rather than one per student. Firestore bills count() far below reading the
 * documents, which is what makes this affordable to leave open all day.
 *
 * EVERY COUNT IS INDEPENDENT AND MAY COME BACK NULL. A teacher is not allowed
 * to read the staff collection, so that one number is denied for them — and a
 * denial must not blank the rest of the dashboard or, worse, be reported as
 * "you have no access". The caller renders whatever came back.
 */
async function count(run: () => Promise<number>): Promise<number | null> {
  try { return await run(); } catch { return null; }
}

export async function schoolStats(): Promise<SchoolStats> {
  const today = todayInDhaka();
  const marks = collection(school(), 'attendanceMarks');

  const [students, staff, classes, settingsSnap] = await Promise.all([
    count(async () =>
      (await getCountFromServer(query(collection(school(), 'students'), where('status', '==', 'A')))).data().count),
    count(async () =>
      (await getCountFromServer(query(collection(school(), 'staff'), where('staffStatus', 'in', ['ACTIVE', 'ON_LEAVE'])))).data().count),
    count(async () =>
      (await getCountFromServer(collection(school(), 'classes'))).data().count),
    getDoc(doc(school(), 'settings', 'school')).catch(() => null),
  ]);

  const settings = settingsSnap?.exists() ? (settingsSnap.data() as SchoolSettings) : null;
  const cutoff = effectiveAttendanceStartDate(today, settings);
  if (today < cutoff) {
    return {
      students, staff, classes,
      markedToday: 0,
      presentToday: 0,
      takenToday: false,
    };
  }

  const [marked, present, session] = await Promise.all([
    count(async () =>
      (await getCountFromServer(query(marks, where('date', '==', today)))).data().count),
    count(async () =>
      (await getCountFromServer(query(marks, where('date', '==', today), where('status', 'in', ['P', 'L'])))).data().count),
    getDoc(doc(school(), 'attendance', today)).catch(() => null),
  ]);

  return {
    students, staff, classes,
    markedToday: marked,
    presentToday: present,
    takenToday: session?.exists() ?? false,
  };
}
