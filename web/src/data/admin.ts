/**
 * Everything that WRITES people and reference data.
 *
 * Nothing here deletes. A student leaves (status I), a member loses access
 * (active false), a class is retired (active false): the register, the
 * receipts and the attendance history all point at these documents, and a
 * hard delete would leave the history pointing at nothing.
 */
import {
  Timestamp,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { SCHOOL_ID, auth, db } from '../firebase';
import { formatClassLabel } from './attendance';
import type { StudentDetail } from './people';
import { normalPrivilege } from './privileges';
import { legacyStatusFor, normalStudentStatus, parseStudentStatus } from './studentstatus';
import type { ClassUse } from './classuse';
import type { Move, PendingMove } from './promotion';
import { canonicalScale, cleanIndexNo } from './staffscale';
import {
  awaitQueuedWrite,
  currentlyOnline,
  enqueueCreateStudent,
  isNetworkError,
} from './offline';

const school = () => doc(db, 'schools', SCHOOL_ID);

/** The rules require updatedAt == request.time on every write (`stamped()`). */
const stamp = <T extends object>(data: T) => ({ ...data, updatedAt: serverTimestamp() });

/** Drops undefined so a merge never erases a good value with nothing. */
function clean<T extends object>(o: T): T {
  return Object.fromEntries(
    Object.entries(o).filter(([, v]) => v !== undefined && v !== ''),
  ) as T;
}

// ---------------------------------------------------------------------------
// school settings

export type SchoolSettings = {
  instituteName: string;
  instituteNameBn?: string;
  sessionLabel?: string;
  address?: string;
  addressBn?: string;
  eiin?: string;
  headTeacher?: string;
  weekendDays: string[];
  /** When true (default), attendance summaries automatically reset each 1 January. */
  attendanceAutoResetJan1?: boolean;
  /** Optional YYYY-MM-DD cutoff (e.g. "2027-01-01" or manual reset date). */
  attendanceStartDate?: string;
  /** Government policy: waive monthly tuition (Scholarship) for all female students. */
  femaleScholarshipEnabled?: boolean;
  /** First 4-digit session year the female tuition scholarship applies to (blank = all sessions). */
  femaleScholarshipFrom?: string;
};

export const DEFAULT_SETTINGS: SchoolSettings = {
  instituteName: 'My School',
  weekendDays: ['FRI', 'SAT'],
  attendanceAutoResetJan1: true,
  femaleScholarshipEnabled: false,
};

export async function getSettings(): Promise<SchoolSettings | null> {
  try {
    const snap = await getDoc(doc(school(), 'settings', 'school'));
    return snap.exists() ? (snap.data() as SchoolSettings) : null;
  } catch {
    return null;   // a guardian may not read settings; the caller copes
  }
}

export async function saveSettings(s: SchoolSettings) {
  const startDate = (s.attendanceStartDate ?? '').trim();
  const schFrom = (s.femaleScholarshipFrom ?? '').trim();
  await setDoc(
    doc(school(), 'settings', 'school'),
    stamp({
      ...clean(s),
      attendanceAutoResetJan1: s.attendanceAutoResetJan1 !== false,
      attendanceStartDate: /^\d{4}-\d{2}-\d{2}$/.test(startDate) ? startDate : deleteField(),
      femaleScholarshipEnabled: !!s.femaleScholarshipEnabled,
      femaleScholarshipFrom: /^\d{4}$/.test(schFrom) ? schFrom : deleteField(),
    }),
    { merge: true },
  );
}

// ---------------------------------------------------------------------------
// ids
//
// Student and staff numbers come from counters/{name}, in a transaction, so two
// people adding students at once cannot land on the same number. The rules let
// a counter move only forwards and only by one, which is why this reads and
// writes it rather than trusting the client's arithmetic.

async function nextNumber(counter: 'students' | 'staff'): Promise<string> {
  const ref = doc(school(), 'counters', counter);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const next = snap.exists() ? (snap.data().next as number) : 1;
    tx.set(ref, { next: next + 1 }, { merge: true });
    return String(next);
  });
}

/** class ids are readable rather than numeric: class-6-a, class-10-science. */
export const classIdFor = (className: string, section: string) =>
  `${className}-${section}`.toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

// ---------------------------------------------------------------------------
// classes

export type ClassRow = {
  classId: string;
  className: string;
  section: string;
  displayName: string;
  sortOrder: number;
  active: boolean;
  /** The teacher who takes this section's first period, and so its register:
   *  one lowercase address, read by the Firestore rule off this same
   *  document. Empty or absent means nobody is named, and then only an
   *  administrator can take the register. See data/classteacher.ts. */
  classTeacher?: string;
};

export async function listAllClasses(): Promise<ClassRow[]> {
  const snap = await getDocs(query(collection(school(), 'classes'), orderBy('sortOrder')));
  return snap.docs.map((d) => {
    const raw = d.data() as Omit<ClassRow, 'classId'>;
    return {
      classId: d.id,
      ...raw,
      section: (raw.section ?? '').trim(),
    };
  });
}

export async function saveClass(c: Omit<ClassRow, 'displayName'> & { displayName?: string }) {
  const cleanClass = c.className.trim();
  const cleanSection = (c.section ?? '').trim();
  const displayName = c.displayName?.trim() || formatClassLabel(cleanClass, cleanSection);
  await setDoc(
    doc(school(), 'classes', c.classId),
    {
      ...stamp(clean({
        className: cleanClass,
        displayName,
        sortOrder: c.sortOrder,
        active: c.active,
      })),
      section: cleanSection,
      // Written EXPLICITLY rather than through clean(), which drops empty
      // strings: clearing the class teacher has to reach Firestore as '', or
      // merge would leave the old name in place and the register would stay
      // with somebody who no longer takes it. Folded, because the rule
      // compares it against the signed-in address, which is always lower.
      classTeacher: (c.classTeacher ?? '').trim().toLowerCase(),
    },
    { merge: true },
  );

  // Keep existing students in this classId aligned if className or section changed
  // (e.g. clearing a section on an existing class).
  const stuSnap = await getDocs(query(collection(school(), 'students'), where('classId', '==', c.classId)));
  const stale = stuSnap.docs.filter((d) => {
    const data = d.data() as { className?: string; section?: string };
    return (data.className ?? '') !== cleanClass || (data.section ?? '') !== cleanSection;
  });
  for (let i = 0; i < stale.length; i += 400) {
    const batch = writeBatch(db);
    for (const d of stale.slice(i, i + 400)) {
      batch.set(
        d.ref,
        { className: cleanClass, section: cleanSection, updatedAt: serverTimestamp() },
        { merge: true },
      );
    }
    await batch.commit();
  }
}

/**
 * What still points at a class, so the screen can say why it will not go.
 *
 * Counted rather than fetched: a section of eighty would otherwise be read in
 * full to answer a yes-or-no question. Students include those who have LEFT —
 * their record still carries the classId and their results still have to be
 * readable years later.
 */
export async function classUse(classId: string): Promise<ClassUse> {
  const of = async (name: string) =>
    (await getCountFromServer(query(collection(school(), name), where('classId', '==', classId))))
      .data().count;

  const [students, results, attendance] = await Promise.all([
    of('students'), of('results'), of('attendanceMarks'),
  ]);

  // The routine lives on the EXAM document as an array, so it is read rather
  // than counted. There is one per exam and a school has a handful. (It is
  // not a collection of its own: reading one the rules do not name is denied
  // outright by the catch-all, which would fail this whole call.)
  const ops = await getDocs(collection(school(), 'exams'));
  const routine = ops.docs.reduce((n, d) => {
    const entries = (d.data().routine ?? []) as { classId?: string }[];
    return n + entries.filter((e) => e.classId === classId).length;
  }, 0);

  return { students, results, attendance, routine };
}

/**
 * Removes a class outright.
 *
 * The caller establishes that nothing points at it — canRemoveClass() — and
 * the rules permit the delete to an ADMIN. Nothing cascades on purpose: a
 * delete that took records with it is how a mis-click empties a school.
 */
export async function removeClass(classId: string) {
  await deleteDoc(doc(school(), 'classes', classId));
}

// ---------------------------------------------------------------------------
// emptying the school — see reset.ts for what is cleared and why

/** How many documents each collection holds, counted rather than fetched. */
export async function countCollections(names: readonly string[]): Promise<Record<string, number>> {
  const counts = await Promise.all(names.map(async (n) => {
    try {
      return [n, (await getCountFromServer(collection(school(), n))).data().count] as const;
    } catch {
      // A collection this account may not read counts as unknown rather than
      // failing the whole screen. An ADMIN can read all of them.
      return [n, 0] as const;
    }
  }));
  return Object.fromEntries(counts);
}

/**
 * Opens the fifteen-minute window in which the rules allow deletes.
 *
 * Arming is a deliberate, recorded write — that is the point of it. Outside
 * the window nothing in this database can be deleted that could not be
 * deleted before the reset feature existed.
 */
export async function armReset() {
  await setDoc(doc(school(), 'settings', 'reset'), {
    armed: true,
    armedAt: serverTimestamp(),
    armedBy: auth.currentUser?.email ?? '',
    updatedAt: serverTimestamp(),
  });
}

/** Shuts the window again, which the reset does as soon as it is finished. */
export async function disarmReset() {
  await setDoc(doc(school(), 'settings', 'reset'), {
    armed: false,
    armedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

/**
 * Firestore values as JSON, tagged so the types JSON cannot hold survive.
 *
 * THE SAME SHAPE tools/reset-values.mjs writes, so a backup downloaded here
 * can be put back with `node reset-school.mjs --restore=<file>`. A timestamp
 * written straight to JSON comes back as an ordinary map, and a restore would
 * look perfect while every "last changed" was quietly wrong.
 */
function toJson(value: unknown): unknown {
  if (value instanceof Timestamp) {
    return { __type: 'timestamp', iso: value.toDate().toISOString(), nanos: value.nanoseconds };
  }
  if (Array.isArray(value)) return value.map(toJson);
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toJson(v)]));
  }
  return value;
}

/**
 * The whole school as a file, before anything is deleted.
 *
 * EVERY collection, not only the ones going: a backup that restores a school
 * to a state it was never in is not a backup.
 */
export async function backupEverything(
  names: readonly string[],
  // Optional, and the same shape clearCollections already takes: thirty-six
  // collections is long enough that a silent button looks like a hung one.
  onProgress?: (name: string, read: number) => void,
) {
  const collections: Record<string, { id: string; data: unknown }[]> = {};
  for (const name of names) {
    const snap = await getDocs(collection(school(), name));
    collections[name] = snap.docs.map((d) => ({ id: d.id, data: toJson(d.data()) }));
    onProgress?.(name, collections[name].length);
  }
  return {
    school: SCHOOL_ID,
    projectId: db.app.options.projectId ?? '',
    takenAt: new Date().toISOString(),
    collections,
  };
}

/**
 * Deletes every document in the named collections, in batches.
 *
 * Nothing cascades and nothing is clever: it reads what is there and removes
 * it. `onProgress` is called per collection so a reset of four hundred
 * documents does not look like a frozen screen.
 */
export async function clearCollections(
  names: readonly string[],
  onProgress: (name: string, removed: number) => void,
) {
  for (const name of names) {
    let removed = 0;
    for (;;) {
      const snap = await getDocs(query(collection(school(), name), limit(400)));
      if (snap.empty) break;
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      removed += snap.size;
    }
    onProgress(name, removed);
  }
}

// ---------------------------------------------------------------------------
// students

export type StudentInput = Omit<StudentDetail, 'studentId'> & { studentId?: string };

/**
 * Creates or updates one student.
 *
 * className and section are written onto the student as well as classId. That
 * is deliberate duplication: the register, the ID card and every list show the
 * class beside the name, and this saves a second read per row.
 */
export async function saveStudent(input: StudentInput, classes: ClassRow[]): Promise<string> {
  if (!input.studentId && !currentlyOnline()) {
    return enqueueCreateStudent(input, classes);
  }
  try {
    return await saveStudentOnServer(input, classes);
  } catch (err) {
    if (!input.studentId && isNetworkError(err)) {
      return enqueueCreateStudent(input, classes);
    }
    throw err;
  }
}

export async function saveStudentOnServer(input: StudentInput, classes: ClassRow[]): Promise<string> {
  const cls = classes.find((c) => c.classId === input.classId);
  const studentId = input.studentId ?? (await nextNumber('students'));

  await awaitQueuedWrite(setDoc(
    doc(school(), 'students', studentId),
    {
      ...stamp(clean({
      fullName: input.fullName.trim(),
      fullNameBn: input.fullNameBn,
      ...(input.studentId && (input.fullNameBn ?? '').trim() === '' ? { fullNameBn: deleteField() } : {}),
      rollNo: Number(input.rollNo) || 0,
      regNo: input.regNo,
      classId: input.classId,
      className: cls?.className ?? input.className,
      groupName: input.groupName,
      religion: input.religion,
      privilege: normalPrivilege(input.privilege),
      optionalSubjectId: input.optionalSubjectId,
      gender: input.gender,
      dob: input.dob,
      fatherName: input.fatherName,
      motherName: input.motherName,
      bloodGroup: input.bloodGroup,
      mobileNo: input.mobileNo,
      admissionDate: input.admissionDate,
      ...(input.studentId && input.admissionDate === '' ? { admissionDate: deleteField() } : {}),
      session: input.session?.trim() ?? '',
      ...(input.studentId && (input.session ?? '').trim() === '' ? { session: deleteField() } : {}),
      newAdmission: input.newAdmission,
      studentStatus: normalStudentStatus({ status: input.status, studentStatus: input.studentStatus }),
      status: legacyStatusFor(normalStudentStatus({ status: input.status, studentStatus: input.studentStatus })),
    })),
    section: (cls?.section ?? input.section ?? '').trim(),
    },
    { merge: true },
  ));

  return studentId;
}

/**
 * Correct fields on an existing student, including emptying one.
 *
 * saveStudent() is next door and does NOT do this job. It runs every value
 * through clean(), which drops the empty ones so that a merge can never erase
 * a good value with nothing — exactly right when a form posts a whole record
 * and a field it does not carry must survive. On a page whose whole purpose
 * is correcting records it is wrong: emptying a mobile number typed against
 * the wrong child would report success and change nothing.
 *
 * So this writes only the fields it was handed, and writes deleteField() for
 * the ones it was handed empty. It cannot touch a field that is not in
 * `changes`, which is what makes it safe to point at a whole section at once.
 *
 * The caller decides what may be emptied; bulkedit.ts refuses to empty a name
 * or a roll, and refuses an unreadable date rather than treating it as one.
 */
export async function saveStudentEdits(
  studentId: string,
  changes: Record<string, string>,
): Promise<void> {
  const fields = Object.entries(changes);
  if (fields.length === 0) return;

  const entries: [string, unknown][] = [];
  for (const [field, value] of fields) {
    if (field === 'studentStatus') {
      const nextStatus = parseStudentStatus(value) || 'Running';
      entries.push(['studentStatus', nextStatus], ['status', legacyStatusFor(nextStatus)]);
    } else {
      entries.push([
        field,
        // rollNo is the one number among them; stored as a number everywhere
        // else, and a string here would break every lookup that compares it.
        value === '' ? deleteField() : (field === 'rollNo' ? Number(value) : value),
      ]);
    }
  }

  await setDoc(
    doc(school(), 'students', studentId),
    stamp(Object.fromEntries(entries)),
    { merge: true },
  );
}

// ---------------------------------------------------------------------------
// staff

/**
 * A member of staff, as the register holds them.
 *
 * The shape follows the APEX staff table this school already keeps, field for
 * field, so the same record reads the same in both systems: index number, PDS
 * id, Bangla name, scale, grade, increments, subject.
 *
 * Three of these are worth a word.
 *
 *   `email` IS OPTIONAL AND GRANTS NOTHING. Being in the staff register is not
 *   having a login. Access comes only from members/{email}, written on the
 *   Users page, and a staff record with an email nobody granted is simply an
 *   address to reach somebody on. That separation is deliberate -- see the
 *   note on the form -- and it is why this field can be left empty for the
 *   caretaker who has no address at all.
 *
 *   `subjectName` IS DESCRIPTIVE, NOT A PERMISSION. It says what somebody
 *   teaches, for the staff list and a routine. What a teacher may actually
 *   enter MARKS for is the `teaches` list on their member document, keyed by
 *   email and checked by the Firestore rule -- see teaching.ts. Writing
 *   "English" here does not let anybody near an English mark sheet, and it is
 *   not meant to.
 *
 *   `payGrade`, `joinScale`, `payScale` and `increments` are a POSITION ON A
 *   LADDER rather than loose numbers: the scale gives a starting basic, the
 *   increments climb it, and staffscale.ts turns the three into a basic. The
 *   scale is kept as text, the way the office writes it ("16000-38640"),
 *   because a scale is two figures and a pay commission away from changing.
 */
export type StaffRow = {
  staffId: string;
  fullName: string;
  designation?: string;
  mobileNo?: string;
  staffStatus: 'ACTIVE' | 'ON_LEAVE' | 'LEFT';
  joinDate?: string;

  // who they are on paper
  /** The MPO index number, as quoted: "N9000001". */
  indexNo?: string;
  /** The PDS id, where the school has one. */
  pdsId?: string;
  /** The name in Bangla, for a letter or a certificate. */
  fullNameBn?: string;

  // the job
  staffType?: 'TEACHING' | 'NON_TEACHING';
  /** What they teach, in words. NOT what they may enter marks for. */
  subjectName?: string;

  // pay, as a position on a scale -- see staffscale.ts
  /** The national pay grade, 1 to 20, as the number people say. */
  payGrade?: string;
  /** The scale they joined on, e.g. "16000-38640". */
  joinScale?: string;
  /** The scale they are on now, if they have moved. */
  payScale?: string;
  /** How many annual increments have been given. */
  increments?: number;

  // how to reach them
  /** Optional, and it grants no access at all. See the note above. */
  email?: string;
  address?: string;
  homeDistrict?: string;

  // personal
  dob?: string;
  gender?: string;
  bloodGroup?: string;
  nid?: string;
  /** For paying a salary into. Visible to ADMIN, ACCOUNTS and OFFICE only. */
  bankAccount?: string;
};

/** The two kinds of staff, as the record stores them. */
export const STAFF_TYPES = ['TEACHING', 'NON_TEACHING'] as const;

/**
 * Carries out a promotion plan.
 *
 * One batch: forty children change class and roll number together, or none of
 * them do. A promotion half-written would be far worse than one not written
 * at all — a class where some rolls are next year's and some are last year's
 * is not something a teacher could unpick.
 *
 * Only the students who are actually moving are touched. Somebody staying
 * down is left exactly as they are rather than written back unchanged, so
 * their record keeps the date it last really changed.
 */
export async function carryOutPromotion(
  moves: Move[],
  classes: ClassRow[],
  targetSession?: string,
): Promise<{ promoted: number; archived: number }> {
  const batch = writeBatch(db);
  const nextSession = targetSession?.trim();
  let promoted = 0;
  let archived = 0;

  for (const m of moves) {
    const ref = doc(school(), 'students', m.studentId);
    if (m.what === 'ARCHIVED') {
      // 'I' is the status every listing already filters on, so an archived
      // student drops out of registers, mark entry and fee collection without
      // anything else having to know about leaving.
      const patch = m.archiveStatus === 'Pending'
        ? { status: 'I', studentStatus: 'Pending', updatedAt: serverTimestamp() }
        : { status: 'I', updatedAt: serverTimestamp() };
      batch.set(ref, patch, { merge: true });
      archived += 1;
    } else if (m.what === 'UP' && m.toClassId && m.toRoll !== null) {
      const into = classes.find((c) => c.classId === m.toClassId);
      if (!into) continue;
      batch.set(ref, {
        classId: into.classId,
        className: into.className,
        section: into.section,
        rollNo: m.toRoll,
        newAdmission: false,
        ...(nextSession ? { session: nextSession } : {}),
        updatedAt: serverTimestamp(),
      }, { merge: true });
      promoted += 1;
    } else if (m.what === 'APPENDED' && m.toRoll !== null) {
      batch.set(ref, {
        rollNo: m.toRoll,
        newAdmission: false,
        ...(nextSession ? { session: nextSession } : {}),
        updatedAt: serverTimestamp(),
      }, { merge: true });
    }
  }

  await batch.commit();
  return { promoted, archived };
}

/**
 * Resolves Pending students in one atomic batch: either promoting them up to
 * the next class as Regular (`Running`) or setting them Regular (`Running`) in
 * their same class, with the administrator's chosen roll numbers.
 */
export async function resolvePendingStudents(
  moves: readonly PendingMove[],
  classes: readonly ClassRow[],
  targetSession?: string,
): Promise<{ promoted: number; restored: number }> {
  const activeMoves = moves.filter((m) => m.action !== 'KEEP' && m.toClassId && m.toRoll !== null);
  if (!activeMoves.length) return { promoted: 0, restored: 0 };

  const batch = writeBatch(db);
  const nextSession = targetSession?.trim();
  let promoted = 0;
  let restored = 0;

  for (const m of activeMoves) {
    const into = classes.find((c) => c.classId === m.toClassId);
    if (!into || m.toRoll === null) continue;
    batch.set(
      doc(school(), 'students', m.studentId),
      {
        classId: into.classId,
        className: into.className,
        section: into.section,
        rollNo: m.toRoll,
        status: 'A',
        studentStatus: 'Running',
        newAdmission: false,
        ...(nextSession ? { session: nextSession } : {}),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    if (m.action === 'PROMOTE') promoted += 1;
    else restored += 1;
  }

  await batch.commit();
  return { promoted, restored };
}

/**
 * Moves or demotes one student into a chosen class and roll number mid-year,
 * marking them as continuing (`newAdmission: false`) without altering past
 * exam marks or fee receipts.
 */
export async function moveStudentClass(
  studentId: string,
  into: ClassRow,
  rollNo: number,
): Promise<void> {
  await setDoc(
    doc(school(), 'students', studentId),
    stamp({
      classId: into.classId,
      className: into.className,
      section: into.section,
      rollNo,
      newAdmission: false,
    }),
    { merge: true },
  );
}

export async function listStaff(): Promise<StaffRow[]> {
  const snap = await getDocs(query(collection(school(), 'staff'), orderBy('fullName')));
  return snap.docs.map((d) => ({ staffId: d.id, ...(d.data() as Omit<StaffRow, 'staffId'>) }));
}

/**
 * Writes a staff record.
 *
 * BLANKING A FIELD CLEARS IT, which sounds obvious and was not true before.
 * The shared clean() helper drops empty strings so that a merge cannot erase a
 * good value with nothing -- right for a half-filled import, wrong for a form
 * somebody is correcting. With twenty fields on the record, "I took out the
 * wrong index number and it came back" is a bug the office would hit in the
 * first week. So here an empty box is an instruction: deleteField() takes the
 * field off the document, rather than writing a null and leaving the record
 * full of them. A field left `undefined` still means "not my business", so a
 * caller that does not know about a field cannot wipe it.
 */
export async function saveStaff(s: Omit<StaffRow, 'staffId'> & { staffId?: string }) {
  const staffId = s.staffId ?? (await nextNumber('staff'));

  /** '' clears the field; undefined leaves whatever is there. */
  const t = (v: string | undefined) =>
    v === undefined ? undefined : v.trim() === '' ? deleteField() : v.trim();

  /** The same, for a count: 0 and a blank box both mean "no increments yet". */
  const num = (v: number | string | undefined) => {
    if (v === undefined) return undefined;
    const n = Number(String(v).trim());
    if (!String(v).trim() || !Number.isFinite(n) || n <= 0) return deleteField();
    return Math.floor(n);
  };

  await setDoc(
    doc(school(), 'staff', staffId),
    stamp(clean({
      fullName: s.fullName.trim(),
      staffStatus: s.staffStatus,

      designation: t(s.designation),
      mobileNo: t(s.mobileNo),
      joinDate: t(s.joinDate),

      indexNo: t(s.indexNo === undefined ? undefined : cleanIndexNo(s.indexNo)),
      pdsId: t(s.pdsId),
      fullNameBn: t(s.fullNameBn),

      staffType: t(s.staffType),
      subjectName: t(s.subjectName),

      payGrade: t(s.payGrade),
      joinScale: t(s.joinScale === undefined ? undefined : canonicalScale(s.joinScale)),
      payScale: t(s.payScale === undefined ? undefined : canonicalScale(s.payScale)),
      increments: num(s.increments),

      email: t(s.email === undefined ? undefined : s.email.trim().toLowerCase()),
      address: t(s.address),
      homeDistrict: t(s.homeDistrict),

      dob: t(s.dob),
      gender: t(s.gender),
      bloodGroup: t(s.bloodGroup),
      nid: t(s.nid),
      bankAccount: t(s.bankAccount),
    })),
    { merge: true },
  );
  return staffId;
}

export type StaffSelfProfileUpdate = Pick<
  StaffRow,
  | 'fullName'
  | 'fullNameBn'
  | 'mobileNo'
  | 'address'
  | 'homeDistrict'
  | 'dob'
  | 'gender'
  | 'bloodGroup'
  | 'nid'
  | 'bankAccount'
  | 'subjectName'
>;

export async function getMyStaffProfile(email: string): Promise<StaffRow | null> {
  const addr = email.trim().toLowerCase();
  if (!addr) return null;
  const snap = await getDocs(query(collection(school(), 'staff'), where('email', '==', addr), limit(1)));
  if (snap.empty) return null;
  const d = snap.docs[0];
  return { staffId: d.id, ...(d.data() as Omit<StaffRow, 'staffId'>) };
}

/** Allows any signed-in staff member to update personal fields on their own linked staff record. */
export async function saveMyStaffProfile(staffId: string, s: StaffSelfProfileUpdate): Promise<void> {
  const t = (v: string | undefined) =>
    v === undefined ? undefined : v.trim() === '' ? deleteField() : v.trim();
  await setDoc(
    doc(school(), 'staff', staffId),
    stamp(clean({
      fullName: s.fullName.trim(),
      fullNameBn: t(s.fullNameBn),
      mobileNo: t(s.mobileNo),
      address: t(s.address),
      homeDistrict: t(s.homeDistrict),
      dob: t(s.dob),
      gender: t(s.gender),
      bloodGroup: t(s.bloodGroup),
      nid: t(s.nid),
      bankAccount: t(s.bankAccount),
      subjectName: t(s.subjectName),
    })),
    { merge: true },
  );
}

/** Allows any signed-in staff member to update their own display name in `members/{email}`. */
export async function saveMyMemberName(email: string, name: string): Promise<void> {
  const addr = email.trim().toLowerCase();
  await setDoc(
    doc(school(), 'members', addr),
    stamp({ name: name.trim() }),
    { merge: true },
  );
}

// ---------------------------------------------------------------------------
// who may sign in
//
// members/{email} and guardians/{email} are the app's own access control and
// are never mirrored from anywhere. The email IS the document id, lower case,
// because that is what the rules compare against request.auth.token.email.

export type MemberRow = {
  email: string;
  name: string;
  role: 'ADMIN' | 'HEAD_TEACHER' | 'TEACHER' | 'CLASS_TEACHER' | 'ACCOUNTS' | 'OFFICE';
  active: boolean;
  /** The papers a TEACHER or CLASS_TEACHER may enter marks for: `classId|subjectId`
   *  keys, read by the Firestore rule off this same document. */
  teaches?: string[];
  deleted?: boolean;
};

export type GuardianRow = {
  email: string;
  name: string;
  studentIds: string[];
  active: boolean;
  deleted?: boolean;
};

export async function listMembers(): Promise<MemberRow[]> {
  const snap = await getDocs(query(collection(school(), 'members'), orderBy('name')));
  return snap.docs
    .map((d) => ({ email: d.id, ...(d.data() as Omit<MemberRow, 'email'>) }))
    .filter((m) => m.deleted !== true);
}

export async function saveMember(m: MemberRow) {
  const email = m.email.trim().toLowerCase();
  await setDoc(
    doc(school(), 'members', email),
    stamp({
      email, name: m.name.trim(), role: m.role, active: m.active, deleted: false,
      // Teachers and Class Teachers may hold mark-entry papers; other roles stay empty.
      teaches: (m.role === 'TEACHER' || m.role === 'CLASS_TEACHER') ? (m.teaches ?? []) : [],
    }),
    { merge: true },
  );
}

/**
 * Removes a staff member from sign-in access while keeping their name on past
 * attendance/audit history (`deleted: true`, `active: false`, `teaches: []`).
 */
export async function removeMember(email: string) {
  const addr = email.trim().toLowerCase();
  await setDoc(
    doc(school(), 'members', addr),
    stamp({ email: addr, active: false, deleted: true, teaches: [] }),
    { merge: true },
  );
}

export async function listGuardians(): Promise<GuardianRow[]> {
  const snap = await getDocs(query(collection(school(), 'guardians'), orderBy('name')));
  return snap.docs
    .map((d) => ({ email: d.id, ...(d.data() as Omit<GuardianRow, 'email'>) }))
    .filter((g) => g.deleted !== true);
}

export async function saveGuardian(g: GuardianRow) {
  const email = g.email.trim().toLowerCase();
  await setDoc(
    doc(school(), 'guardians', email),
    stamp({
      email,
      name: g.name.trim(),
      studentIds: g.studentIds,
      active: g.active,
      deleted: false,
    }),
    { merge: true },
  );
}

/**
 * Removes a parent/guardian from sign-in access (`active: false`,
 * `deleted: true`, `studentIds: []`).
 */
export async function removeGuardian(email: string) {
  const addr = email.trim().toLowerCase();
  await setDoc(
    doc(school(), 'guardians', addr),
    stamp({ email: addr, active: false, deleted: true, studentIds: [] }),
    { merge: true },
  );
}

/**
 * An account that can sign in but holds neither record sees "no access".
 * Nothing here creates the Firebase Auth account itself — that is the person's
 * own sign-up, and granting access is a separate, deliberate act.
 */
