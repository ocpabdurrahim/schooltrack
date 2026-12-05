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
import type { StudentDetail } from './people';
import { normalPrivilege } from './privileges';
import type { ClassUse } from './classuse';
import type { Move } from './promotion';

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
  sessionLabel?: string;
  address?: string;
  eiin?: string;
  headTeacher?: string;
  weekendDays: string[];
};

export const DEFAULT_SETTINGS: SchoolSettings = {
  instituteName: 'My School',
  weekendDays: ['FRI', 'SAT'],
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
  await setDoc(doc(school(), 'settings', 'school'), stamp(clean(s)), { merge: true });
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
  return snap.docs.map((d) => ({ classId: d.id, ...(d.data() as Omit<ClassRow, 'classId'>) }));
}

export async function saveClass(c: Omit<ClassRow, 'displayName'> & { displayName?: string }) {
  const displayName = c.displayName?.trim() || `${c.className} - ${c.section}`;
  await setDoc(
    doc(school(), 'classes', c.classId),
    {
      ...stamp(clean({
        className: c.className.trim(),
        section: c.section.trim(),
        displayName,
        sortOrder: c.sortOrder,
        active: c.active,
      })),
      // Written EXPLICITLY rather than through clean(), which drops empty
      // strings: clearing the class teacher has to reach Firestore as '', or
      // merge would leave the old name in place and the register would stay
      // with somebody who no longer takes it. Folded, because the rule
      // compares it against the signed-in address, which is always lower.
      classTeacher: (c.classTeacher ?? '').trim().toLowerCase(),
    },
    { merge: true },
  );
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
export async function backupEverything(names: readonly string[]) {
  const collections: Record<string, { id: string; data: unknown }[]> = {};
  for (const name of names) {
    const snap = await getDocs(collection(school(), name));
    collections[name] = snap.docs.map((d) => ({ id: d.id, data: toJson(d.data()) }));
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
  const cls = classes.find((c) => c.classId === input.classId);
  const studentId = input.studentId ?? (await nextNumber('students'));

  await setDoc(
    doc(school(), 'students', studentId),
    stamp(clean({
      fullName: input.fullName.trim(),
      rollNo: Number(input.rollNo) || 0,
      regNo: input.regNo,
      classId: input.classId,
      className: cls?.className ?? input.className,
      section: cls?.section ?? input.section,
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
      status: input.status ?? 'A',
    })),
    { merge: true },
  );

  return studentId;
}

// ---------------------------------------------------------------------------
// staff

export type StaffRow = {
  staffId: string;
  fullName: string;
  designation?: string;
  mobileNo?: string;
  staffStatus: 'ACTIVE' | 'ON_LEAVE' | 'LEFT';
  joinDate?: string;
};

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
): Promise<{ promoted: number; archived: number }> {
  const batch = writeBatch(db);
  let promoted = 0;
  let archived = 0;

  for (const m of moves) {
    const ref = doc(school(), 'students', m.studentId);
    if (m.what === 'ARCHIVED') {
      // 'I' is the status every listing already filters on, so an archived
      // student drops out of registers, mark entry and fee collection without
      // anything else having to know about leaving.
      batch.set(ref, { status: 'I', updatedAt: serverTimestamp() }, { merge: true });
      archived += 1;
    } else if (m.what === 'UP' && m.toClassId && m.toRoll !== null) {
      const into = classes.find((c) => c.classId === m.toClassId);
      if (!into) continue;
      batch.set(ref, {
        classId: into.classId,
        className: into.className,
        section: into.section,
        rollNo: m.toRoll,
        updatedAt: serverTimestamp(),
      }, { merge: true });
      promoted += 1;
    }
  }

  await batch.commit();
  return { promoted, archived };
}

export async function listStaff(): Promise<StaffRow[]> {
  const snap = await getDocs(query(collection(school(), 'staff'), orderBy('fullName')));
  return snap.docs.map((d) => ({ staffId: d.id, ...(d.data() as Omit<StaffRow, 'staffId'>) }));
}

export async function saveStaff(s: Omit<StaffRow, 'staffId'> & { staffId?: string }) {
  const staffId = s.staffId ?? (await nextNumber('staff'));
  await setDoc(
    doc(school(), 'staff', staffId),
    stamp(clean({
      fullName: s.fullName.trim(),
      designation: s.designation,
      mobileNo: s.mobileNo,
      staffStatus: s.staffStatus,
      joinDate: s.joinDate,
    })),
    { merge: true },
  );
  return staffId;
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
  role: 'ADMIN' | 'TEACHER' | 'ACCOUNTS' | 'OFFICE';
  active: boolean;
  /** The papers a TEACHER may enter marks for: `classId|subjectId` keys, read
   *  by the Firestore rule off this same document. Empty or absent means no
   *  paper at all, which is the safe way round for a new account. Ignored for
   *  every other role. */
  teaches?: string[];
};

export type GuardianRow = {
  email: string;
  name: string;
  studentIds: string[];
  active: boolean;
};

export async function listMembers(): Promise<MemberRow[]> {
  const snap = await getDocs(query(collection(school(), 'members'), orderBy('name')));
  return snap.docs.map((d) => ({ email: d.id, ...(d.data() as Omit<MemberRow, 'email'>) }));
}

export async function saveMember(m: MemberRow) {
  const email = m.email.trim().toLowerCase();
  await setDoc(
    doc(school(), 'members', email),
    stamp({
      email, name: m.name.trim(), role: m.role, active: m.active, deleted: false,
      // Only a teacher is given papers; carrying a stale list on a promoted
      // administrator would be confusing to read and pointless to keep.
      teaches: m.role === 'TEACHER' ? (m.teaches ?? []) : [],
    }),
    { merge: true },
  );
}

export async function listGuardians(): Promise<GuardianRow[]> {
  const snap = await getDocs(query(collection(school(), 'guardians'), orderBy('name')));
  return snap.docs.map((d) => ({ email: d.id, ...(d.data() as Omit<GuardianRow, 'email'>) }));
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
    }),
    { merge: true },
  );
}

/**
 * An account that can sign in but holds neither record sees "no access".
 * Nothing here creates the Firebase Auth account itself — that is the person's
 * own sign-up, and granting access is a separate, deliberate act.
 */
