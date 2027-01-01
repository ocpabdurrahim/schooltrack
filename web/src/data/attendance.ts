import {
  type QueryConstraint,
  collection,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  doc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { SCHOOL_ID, db } from '../firebase';
import { awaitQueuedWrite } from './offline';
import { normalizeSessionYear } from './session';

export type Status = 'P' | 'A' | 'L' | 'E';
export const STATUS_LABEL: Record<Status, string> = {
  P: 'Present', A: 'Absent', L: 'Late', E: 'Leave',
};

/** Formats "ClassName - Section" cleanly, omitting the hyphen when section is blank. */
export function formatClassLabel(
  className?: string | null,
  section?: string | null,
): string {
  const c = (className ?? '').trim();
  const s = (section ?? '').trim();
  if (!c) return s;
  return s ? `${c} - ${s}` : c;
}

export type Student = {
  studentId: string;
  fullName: string;
  fullNameBn?: string;
  rollNo: number;
  classId: string;
  className: string;
  section: string;
};

export type Mark = {
  studentId: string;
  status: Status;
  markedVia: 'SCAN' | 'MANUAL';
  markedBy: string;
  classId: string;
  rollNo: number;
};

/** Student plus today's mark, if any. No mark means absent (see below). */
export type RegisterRow = Student & { status: Status; via?: 'SCAN' | 'MANUAL' };

const schoolRef = () => doc(db, 'schools', SCHOOL_ID);
/** Flat, school-scoped: one document per student per day, id `date_studentId`.
 *  See firestore.rules — a nested subcollection would force collection-group
 *  queries, which cannot be scoped to one school in the rules. */
const marksRef = () => collection(schoolRef(), 'attendanceMarks');
const markId = (date: string, studentId: string) => `${date}_${studentId}`;

/** 2026-11-15 in Dhaka, regardless of where the device thinks it is. */
export function todayInDhaka(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

/**
 * Start date (YYYY-MM-DD) for active-session attendance calculations.
 *
 * When `attendanceAutoResetJan1 !== false` (the default), resets automatically
 * every 1 January (`YYYY-01-01`) and also respects the active session year's
 * 1 January (so switching to Session 2027 on Dec 31 cleanly starts at
 * `2027-01-01`) plus any explicit `attendanceStartDate` set by the admin.
 */
export function effectiveAttendanceStartDate(
  today: string,
  settings?: {
    sessionLabel?: string;
    attendanceStartDate?: string;
    attendanceAutoResetJan1?: boolean;
  } | null,
): string {
  const calJan1 = `${today.slice(0, 4)}-01-01`;
  const manual = /^\d{4}-\d{2}-\d{2}$/.test((settings?.attendanceStartDate ?? '').trim())
    ? (settings?.attendanceStartDate ?? '').trim()
    : '';
  if (settings?.attendanceAutoResetJan1 === false) {
    return manual || calJan1;
  }
  const sessYear = normalizeSessionYear(settings?.sessionLabel, '');
  const sessJan1 = /^\d{4}$/.test(sessYear) ? `${sessYear}-01-01` : '';
  return [calJan1, sessJan1, manual].filter(Boolean).sort().at(-1) ?? calJan1;
}

export function effectiveAttendanceMonthStart(
  today: string,
  settings?: {
    sessionLabel?: string;
    attendanceStartDate?: string;
    attendanceAutoResetJan1?: boolean;
  } | null,
): string {
  const monthStart = `${today.slice(0, 7)}-01`;
  const cutoff = effectiveAttendanceStartDate(today, settings);
  return monthStart >= cutoff ? monthStart : cutoff;
}

/**
 * Permanently clears saved `attendanceMarks` (and empty `attendance` day docs)
 * for demo cleanup or manual attendance resets. Admin-only per Firestore rules.
 */
export async function resetAttendance(opts?: {
  classId?: string;
  fromDate?: string;
  toDate?: string;
}): Promise<{ deletedMarks: number; deletedSessions: number }> {
  const classId = opts?.classId?.trim() || '';
  const fromDate = opts?.fromDate?.trim() || '';
  const toDate = opts?.toDate?.trim() || '';

  const constraints: QueryConstraint[] = [];
  if (classId) constraints.push(where('classId', '==', classId));
  if (fromDate) constraints.push(where('date', '>=', fromDate));
  if (toDate) constraints.push(where('date', '<=', toDate));

  const marksSnap = await getDocs(
    constraints.length ? query(marksRef(), ...constraints) : marksRef(),
  );
  const touchedDates = new Set<string>();
  const refs = marksSnap.docs.map((d) => {
    const dt = d.get('date');
    if (typeof dt === 'string' && dt) touchedDates.add(dt);
    return d.ref;
  });

  for (let i = 0; i < refs.length; i += 400) {
    const batch = writeBatch(db);
    for (const ref of refs.slice(i, i + 400)) batch.delete(ref);
    await batch.commit();
  }

  let deletedSessions = 0;
  if (!classId) {
    const sessConstraints: QueryConstraint[] = [];
    if (fromDate) sessConstraints.push(where('date', '>=', fromDate));
    if (toDate) sessConstraints.push(where('date', '<=', toDate));
    const sessSnap = await getDocs(
      sessConstraints.length
        ? query(collection(schoolRef(), 'attendance'), ...sessConstraints)
        : collection(schoolRef(), 'attendance'),
    );
    const sessRefs = sessSnap.docs.map((d) => d.ref);
    for (let i = 0; i < sessRefs.length; i += 400) {
      const batch = writeBatch(db);
      for (const ref of sessRefs.slice(i, i + 400)) batch.delete(ref);
      await batch.commit();
    }
    deletedSessions = sessRefs.length;
  } else {
    const checkDates = new Set(touchedDates);
    if (fromDate && fromDate === toDate) checkDates.add(fromDate);
    for (const dt of checkDates) {
      const remaining = await getDocs(query(marksRef(), where('date', '==', dt), limit(1)));
      if (remaining.empty) {
        const batch = writeBatch(db);
        batch.delete(doc(schoolRef(), 'attendance', dt));
        await batch.commit();
        deletedSessions += 1;
      }
    }
  }

  return { deletedMarks: refs.length, deletedSessions };
}

export type SchoolClass = {
  classId: string;
  className: string;
  section: string;
  displayName: string;
  sortOrder: number;
  /** Who takes this section's first period, and so its register. See
   *  data/classteacher.ts; the rule is `marksAttendanceFor()`. */
  classTeacher?: string;
};

export async function listClasses(): Promise<SchoolClass[]> {
  const snap = await getDocs(query(collection(schoolRef(), 'classes'), orderBy('sortOrder')));
  return snap.docs.map((d) => {
    const raw = d.data() as Omit<SchoolClass, 'classId'>;
    return {
      ...raw,
      section: (raw.section ?? '').trim(),
      classId: d.id,   // the document id wins: it is the Oracle CLASS_ID
    };
  });
}

export async function listStudents(classId: string | null): Promise<Student[]> {
  const base = collection(schoolRef(), 'students');
  const q = classId
    ? query(base, where('status', '==', 'A'), where('classId', '==', classId), orderBy('rollNo'))
    : query(base, where('status', '==', 'A'), orderBy('rollNo'));
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const raw = d.data() as Omit<Student, 'studentId'>;
    return { studentId: d.id, ...raw, section: (raw.section ?? '').trim() };
  });
}

/**
 * The register for one day.
 *
 * A student with NO mark document is Absent. That is deliberate: it keeps a
 * half-finished register honest (exactly why the APEX version seeded everyone
 * Absent first) without writing a document per student per day. The session
 * doc below is what distinguishes "nobody marked yet" from "everyone absent".
 */
export async function loadRegister(classId: string | null, date: string): Promise<RegisterRow[]> {
  const [students, markSnap] = await Promise.all([
    listStudents(classId),
    getDocs(classId
      ? query(marksRef(), where('date', '==', date), where('classId', '==', classId))
      : query(marksRef(), where('date', '==', date))),
  ]);

  const marks = new Map<string, Mark>();
  markSnap.docs.forEach((d) => { const m = d.data() as Mark; marks.set(m.studentId, m); });

  return students.map((s) => {
    const m = marks.get(s.studentId);
    return { ...s, status: m?.status ?? 'A', via: m?.markedVia };
  });
}

/** Was attendance opened for this day at all? */
export async function sessionOpened(date: string): Promise<boolean> {
  const d = await getDoc(doc(schoolRef(), 'attendance', date));
  return d.exists();
}

export async function openSession(date: string, email: string) {
  await awaitQueuedWrite(setDoc(
    doc(schoolRef(), 'attendance', date),
    { date, openedBy: email, openedAt: serverTimestamp(), updatedAt: serverTimestamp() },
    { merge: true },
  ));
}

/**
 * Writes one mark. Every field the rules insist on is set here — class,
 * section, roll, who and when — because they are a SNAPSHOT of the moment
 * (data-model.md §4). Reading them back off the student later would re-label
 * the whole register the day a promotion runs.
 */
export async function mark(student: Student, date: string, status: Status,
                           via: 'SCAN' | 'MANUAL', email: string) {
  await awaitQueuedWrite(setDoc(doc(marksRef(), markId(date, student.studentId)), {
    studentId: student.studentId,
    classId: student.classId,
    className: student.className,
    section: student.section,
    rollNo: student.rollNo,
    date,
    status,
    markedVia: via,
    markedBy: email,
    markedAt: serverTimestamp(),
  }));
}

// ---------------------------------------------------------------------------
// scanning

export type ScanResult =
  | { ok: true; status: Status; message: string; student: Student; already: boolean }
  | { ok: false; message: string };

/** 'SMS-STU-76' from a printed card, or a bare '76' typed by hand. */
export function parseCode(raw: string): string | null {
  const code = raw.trim().toUpperCase();
  const m = /^SMS-STU-(\d+)$/.exec(code);
  if (m) return m[1];
  return /^\d+$/.test(code) ? code : null;
}

/**
 * The Firestore counterpart of fn_scan_mark. Same refusals, same wording, so
 * whoever is on the gate sees what they are used to:
 *   not a card · unknown or left · wrong section · already marked.
 *
 * classId null = gate mode: any active student is accepted and recorded
 * against their OWN class.
 */
export async function scan(raw: string, classId: string | null, date: string,
                           email: string, lateAfter?: string): Promise<ScanResult> {
  const studentId = parseCode(raw);
  if (!studentId) return { ok: false, message: 'That is not a student card.' };

  const snap = await getDoc(doc(schoolRef(), 'students', studentId));
  if (!snap.exists() || snap.data().status !== 'A') {
    return { ok: false, message: `No active student has card number ${studentId}.` };
  }
  const student = { studentId, ...(snap.data() as Omit<Student, 'studentId'>) };

  if (classId && student.classId !== classId) {
    return {
      ok: false,
      message: `${student.fullName} is in ${formatClassLabel(student.className, student.section)}, not this section.`,
    };
  }

  const existing = await getDoc(doc(marksRef(), markId(date, studentId)));
  const who = `${student.fullName} (${classId ? '' : `${formatClassLabel(student.className, student.section)}, `}Roll ${student.rollNo})`;

  if (existing.exists() && ['P', 'L'].includes(existing.data().status)) {
    return {
      ok: true, already: true, student,
      status: existing.data().status as Status,
      message: `${who} was already marked.`,
    };
  }

  const status: Status =
    lateAfter && date === todayInDhaka() && nowHHMM() > lateAfter ? 'L' : 'P';

  await mark(student, date, status, 'SCAN', email);
  return {
    ok: true, already: false, student, status,
    message: `${who} — ${status === 'L' ? 'LATE' : 'Present'}`,
  };
}

function nowHHMM(): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date());
}
