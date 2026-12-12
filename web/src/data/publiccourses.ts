/**
 * Courses, their batches, and the people asking to join one.
 *
 * THE FIRST THING ON THE PUBLIC PAGE THAT THE PUBLIC CAN WRITE TO.
 *
 * Everything else out there -- notices, the carousel, the staff list, the
 * exam routine -- is `allow read: if true` and admin-only to change. A signup
 * form has to be the other way round, and an open write on a database that
 * also holds a school's marks and money deserves spelling out. Four things
 * hold it in:
 *
 *   - THE ID IS NOT THE WRITER'S TO CHOOSE. It is the mobile number and the
 *     course, joined, and the rules check that it is. One person can leave
 *     one request per course, and a second press cannot quietly double it:
 *     `allow update: if false` turns the repeat away.
 *   - EVERY FIELD IS PINNED by hasOnly() and sized, so the collection cannot
 *     become somewhere to park arbitrary bytes.
 *   - THE NAMED COURSE MUST EXIST, so nobody can file against a course the
 *     school does not offer.
 *   - NOBODY MAY READ IT BACK. get and list are staff-only. A signup carries
 *     a name and a mobile number, and the form that writes one must not be
 *     able to fetch anybody else's.
 *
 * None of that makes an open endpoint free of abuse. Someone holding a list
 * of real numbers can still file one request per number, and the honest
 * mitigation for that is App Check, not a rule. What the four do is bound the
 * damage to one small document per phone per course, keep junk out of the
 * fields, and keep every number already in there unreadable from outside.
 *
 * Duration and fee are TEXT, not numbers. A coaching centre says "4 months",
 * "ramadan batch", "3 months (2 classes a week)", and a number with a unit
 * beside it cannot say any of those. Nothing sorts or sums them, so words
 * cost nothing and let the school write what it means.
 */
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { SCHOOL_ID, db } from '../firebase';
import { WEEKDAY_CODES } from './attendanceReports';

const school = () => doc(db, 'schools', SCHOOL_ID);
const stamp = <T extends object>(d: T) => ({ ...d, updatedAt: serverTimestamp() });

/** SUN..SAT, the same vocabulary the register and the holiday list use. */
export const DAY_CODES = WEEKDAY_CODES;

/** "SUN" -> "Sun", for a schedule line. */
export function dayShort(code: string): string {
  return code.charAt(0) + code.slice(1).toLowerCase();
}

/**
 * Days as a schedule reads them: "Sun, Tue, Thu", but "Sun to Thu" when they
 * run without a gap. A five-day batch written out in full is five commas the
 * reader has to parse into "most of the week".
 */
export function daysInWords(days: string[]): string {
  const idx = DAY_CODES
    .map((c, i) => (days.includes(c) ? i : -1))
    .filter((i) => i >= 0);
  if (!idx.length) return '';
  if (idx.length === 1) return dayShort(DAY_CODES[idx[0]]);
  const run = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  if (run && idx.length > 2) {
    return `${dayShort(DAY_CODES[idx[0]])} to ${dayShort(DAY_CODES[idx[idx.length - 1]])}`;
  }
  return idx.map((i) => dayShort(DAY_CODES[i])).join(', ');
}

// ---------------------------------------------------------------------------
// courses

export type Course = {
  courseId: string;
  title: string;
  /** Optional, shown under the English title. */
  titleBn: string;
  /** Who it is for, in the school's own words: "Grade 8 to 12". */
  level: string;
  /** "4 months", "12 weeks" -- see the note at the top about text. */
  duration: string;
  /** A sentence or two, above the topics. */
  summary: string;
  /** What is covered. One topic per entry, in teaching order. */
  topics: string[];
  /** Blank when the school would rather talk about money on the phone. */
  fee: string;
  order: number;
  /** A closed course still shows -- marked closed -- so the page does not
   *  look empty between batches. It just cannot be signed up for. */
  open: boolean;
};

export const COURSE_TITLE_MAX = 90;
export const COURSE_TEXT_MAX = 400;
export const TOPIC_MAX = 90;
export const TOPICS_MAX = 40;

export async function listCourses(): Promise<Course[]> {
  const snap = await getDocs(collection(school(), 'publicCourses'));
  return snap.docs
    .map((d) => ({ courseId: d.id, ...(d.data() as Omit<Course, 'courseId'>) }))
    .map((c) => ({ ...c, topics: Array.isArray(c.topics) ? c.topics : [] }))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.title.localeCompare(b.title));
}

export async function saveCourse(c: Course): Promise<string> {
  const id = c.courseId || doc(collection(school(), 'publicCourses')).id;
  await setDoc(doc(school(), 'publicCourses', id), stamp({
    title: c.title.trim(),
    titleBn: c.titleBn.trim(),
    level: c.level.trim(),
    duration: c.duration.trim(),
    summary: c.summary.trim(),
    topics: c.topics.map((t) => t.trim()).filter(Boolean).slice(0, TOPICS_MAX),
    fee: c.fee.trim(),
    order: Math.max(0, Math.floor(c.order || 0)),
    open: c.open !== false,
  }));
  return id;
}

export async function deleteCourse(courseId: string) {
  await deleteDoc(doc(school(), 'publicCourses', courseId));
}

// ---------------------------------------------------------------------------
// batches

export type Batch = {
  batchId: string;
  courseId: string;
  /** "Morning batch", "Friday only" -- how the school refers to it. */
  name: string;
  /** SUN..SAT. */
  days: string[];
  /** "7:00 am - 8:30 am", as written. A time range typed by hand beats two
   *  pickers for a thing that is read far more often than it is set. */
  time: string;
  /** YYYY-MM-DD, or blank when it runs rolling. */
  startDate: string;
  /** 0 means the school did not say. */
  seats: number;
  order: number;
  open: boolean;
};

export async function listBatches(): Promise<Batch[]> {
  const snap = await getDocs(collection(school(), 'publicBatches'));
  return snap.docs
    .map((d) => ({ batchId: d.id, ...(d.data() as Omit<Batch, 'batchId'>) }))
    .map((b) => ({ ...b, days: Array.isArray(b.days) ? b.days : [] }))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name));
}

export async function saveBatch(b: Batch): Promise<string> {
  const id = b.batchId || doc(collection(school(), 'publicBatches')).id;
  await setDoc(doc(school(), 'publicBatches', id), stamp({
    courseId: b.courseId,
    name: b.name.trim(),
    days: DAY_CODES.filter((c) => b.days.includes(c)),
    time: b.time.trim(),
    startDate: b.startDate,
    seats: Math.max(0, Math.floor(b.seats || 0)),
    order: Math.max(0, Math.floor(b.order || 0)),
    open: b.open !== false,
  }));
  return id;
}

export async function deleteBatch(batchId: string) {
  await deleteDoc(doc(school(), 'publicBatches', batchId));
}

/** The batches of one course, in the order the page should print them. */
export function batchesOf(all: Batch[], courseId: string): Batch[] {
  return all.filter((b) => b.courseId === courseId);
}

// ---------------------------------------------------------------------------
// signing up

export type SignupStatus = 'NEW' | 'CONTACTED' | 'ENROLLED' | 'DECLINED';

export type Signup = {
  signupId: string;
  name: string;
  /** Normalised to 01XXXXXXXXX before it is written. */
  phone: string;
  email: string;
  courseId: string;
  /** Blank when they had no preference. */
  batchId: string;
  /** "Grade 9", or blank. */
  grade: string;
  note: string;
  status: SignupStatus;
};

export const SIGNUP_NAME_MAX = 80;
export const SIGNUP_NOTE_MAX = 300;

/**
 * A Bangladeshi mobile number, which is what every student here will type:
 * eleven digits, 01, then an operator digit 3-9.
 *
 * This is deliberately narrow, and it is narrow in the RULES too, not only
 * here. The pattern is doing two jobs: telling a student they mistyped their
 * number, and bounding the space of document ids an open endpoint can create.
 * A loose pattern would do the first and give up the second. If the school
 * ever enrols someone on a foreign number, this is the line to widen -- in
 * both places, and knowingly.
 */
export const PHONE_RE = /^01[3-9][0-9]{8}$/;

/** 01712-345678, +8801712345678, 8801712345678 -> 01712345678. */
export function normalisePhone(raw: string): string {
  const digits = (raw || '').replace(/[^0-9]/g, '');
  if (digits.startsWith('880')) return `0${digits.slice(3)}`;
  if (digits.length === 10 && digits.startsWith('1')) return `0${digits}`;
  return digits;
}

/**
 * The address of a request: the number and the course, joined.
 *
 * Derived, not random, and the rules check the derivation -- that is what
 * makes one request per course per number a fact rather than a hope.
 */
export function signupId(phone: string, courseId: string): string {
  return `${normalisePhone(phone)}_${courseId}`;
}

/**
 * What is wrong with this request, or '' if nothing is.
 *
 * The same limits the rules enforce, said in words rather than as a refusal,
 * so the form can turn a mistake away itself and explain it.
 */
export function faultInSignup(s: {
  name: string; phone: string; email: string; courseId: string; note: string;
}): string {
  if (!s.name.trim()) return 'Please give your name.';
  if (s.name.trim().length > SIGNUP_NAME_MAX) {
    return `That name is too long — ${SIGNUP_NAME_MAX} letters at most.`;
  }
  if (!PHONE_RE.test(normalisePhone(s.phone))) {
    return 'Please check the mobile number — eleven digits, starting 01.';
  }
  if (s.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.email.trim())) {
    return 'Please check the email address, or leave it blank.';
  }
  if (!s.courseId) return 'Please choose a course.';
  if (s.note.trim().length > SIGNUP_NOTE_MAX) {
    return `Please keep the note under ${SIGNUP_NOTE_MAX} letters.`;
  }
  return '';
}

/**
 * Leave a request to join a course. Written by someone with no account.
 *
 * A repeat for the same number and course is REFUSED by the rules rather than
 * overwritten, so a second press cannot rewrite the name on a request the
 * school has already acted on. The caller turns that refusal into words.
 */
export async function askToJoin(s: {
  name: string; phone: string; email: string;
  courseId: string; batchId: string; grade: string; note: string;
}): Promise<void> {
  const phone = normalisePhone(s.phone);
  await setDoc(doc(school(), 'courseSignups', signupId(phone, s.courseId)), stamp({
    name: s.name.trim(),
    phone,
    email: s.email.trim().toLowerCase(),
    courseId: s.courseId,
    batchId: s.batchId,
    grade: s.grade.trim(),
    note: s.note.trim(),
    status: 'NEW' as SignupStatus,
  }));
}

/** The office's list. Staff only -- the rules see to that, not this function. */
export async function listSignups(): Promise<Signup[]> {
  const snap = await getDocs(collection(school(), 'courseSignups'));
  return snap.docs
    .map((d) => ({ signupId: d.id, ...(d.data() as Omit<Signup, 'signupId'>) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function setSignupStatus(id: string, status: SignupStatus) {
  await setDoc(doc(school(), 'courseSignups', id), stamp({ status }), { merge: true });
}

/**
 * Throw a request away. ADMIN only, by the rules.
 *
 * It is also the only way to let somebody send a second one: the address is
 * their number and the course, and a create on an address that already
 * exists is refused. So deleting is not merely tidying -- it is the undo for
 * a request filed by mistake.
 */
export async function deleteSignup(id: string) {
  await deleteDoc(doc(school(), 'courseSignups', id));
}
