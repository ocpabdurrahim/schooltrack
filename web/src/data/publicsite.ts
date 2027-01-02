/**
 * The public noticeboard: what the school chooses to show the street.
 *
 * Everything here is a DELIBERATE COPY, never a loosened rule. The five
 * public collections hold their own documents, written by an ADMIN out of a
 * few curated fields; students, results, attendance and payments keep exactly
 * the rules they always had. That is the safety: a mistake in a query on this
 * page cannot reach a guardian's phone number or a fee, because those fields
 * were never copied across.
 *
 * It also means the public page is not a live view. A notice appears when it
 * is written and a result appears when it is shared, and withdrawing either
 * is one deliberate act -- which is the right shape for the internet, where
 * "I'll just hide the link" is not a thing that works.
 *
 * Addressing a result without a login is publictoken.ts; read that first.
 */
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { SCHOOL_ID, db } from '../firebase';
import {
  cleanCommittee,
  orderSlides,
  tidyFigures,
  toPublicStaff,
  type CommitteeMember,
  type Figures,
  type PublicStaffFields,
  type PublicStaffMember,
} from './publicfigures';
import { type SchoolClass } from './attendance';
import { listAllClasses } from './admin';
import type { RoutineEntry } from './examops';
import {
  type StudentResult,
  cohortForMarks,
  listSubjects,
  marksForExam,
  sheetFor,
  totalMarks,
} from './exams';
import { normalGroup } from './groups';
import { findStudents } from './people';
import {
  examSummary,
  highestByPaper,
  highestBySubject,
  progressFor,
} from './progress';
import { inputCandidates, resultToken, storedSecrets } from './publictoken';

const school = () => doc(db, 'schools', SCHOOL_ID);
const stamp = <T extends object>(d: T) => ({ ...d, updatedAt: serverTimestamp() });

/** Firestore refuses a batch over 500; this leaves room and still writes a
 *  whole school in three or four round trips. */
const BATCH = 400;

// ---------------------------------------------------------------------------
// the school's own card

export type PublicSchool = {
  schoolName: string;
  /**
   * The school's name in Bangla, which is its real name -- the English one is
   * a transliteration for forms. Optional, and absent from every card written
   * before this field existed, so everything that reads it must cope with
   * undefined rather than assume a string.
   */
  schoolNameBn?: string;
  address: string;
  addressBn?: string;
  /** The school's registration number, printed on the result sheet the way
   *  every other sheet in the app prints it. Public by the user's decision:
   *  it identifies the institution, not a child. */
  eiin: string;
  headTeacher: string;
  sessionLabel: string;
  phone: string;
  email: string;
};

export async function getPublicSchool(): Promise<PublicSchool | null> {
  const snap = await getDoc(doc(school(), 'publicInfo', 'school'));
  return snap.exists() ? (snap.data() as PublicSchool) : null;
}

export async function savePublicSchool(info: PublicSchool) {
  await setDoc(doc(school(), 'publicInfo', 'school'), stamp(info), { merge: true });
}

// ---------------------------------------------------------------------------
// notices

export type Notice = {
  noticeId: string;
  title: string;
  body: string;
  /** Optional Bangla versions, shown when the page is in Bangla. Blank or
   *  absent falls back to title/body (through the phrase translator). */
  titleBn?: string;
  bodyBn?: string;
  /** YYYY-MM-DD, the day the notice is dated -- not when it was typed. */
  date: string;
  /** A pinned notice stays at the top however old it is. */
  pinned: boolean;
};

export async function listNotices(): Promise<Notice[]> {
  const snap = await getDocs(collection(school(), 'publicNotices'));
  const rows = snap.docs.map((d) => ({ noticeId: d.id, ...(d.data() as Omit<Notice, 'noticeId'>) }));
  // Sorted here rather than by the query: ordering on two fields would need
  // a composite index, and a noticeboard is tens of rows, not thousands.
  return rows.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return (b.date ?? '').localeCompare(a.date ?? '');
  });
}

export async function saveNotice(n: Notice) {
  const id = n.noticeId || doc(collection(school(), 'publicNotices')).id;
  const { noticeId: _drop, ...rest } = n;
  await setDoc(doc(school(), 'publicNotices', id), stamp(rest), { merge: true });
  return id;
}

export async function deleteNotice(noticeId: string) {
  await deleteDoc(doc(school(), 'publicNotices', noticeId));
}

// ---------------------------------------------------------------------------
// events

export type SchoolEvent = {
  eventId: string;
  title: string;
  /** Optional Bangla versions; see Notice.titleBn. */
  titleBn?: string;
  placeBn?: string;
  detailBn?: string;
  date: string;
  /** Blank for a single day. */
  endDate: string;
  place: string;
  detail: string;
};

export async function listEvents(): Promise<SchoolEvent[]> {
  const snap = await getDocs(collection(school(), 'publicEvents'));
  return snap.docs
    .map((d) => ({ eventId: d.id, ...(d.data() as Omit<SchoolEvent, 'eventId'>) }))
    .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
}

export async function saveEvent(e: SchoolEvent) {
  const id = e.eventId || doc(collection(school(), 'publicEvents')).id;
  const { eventId: _drop, ...rest } = e;
  await setDoc(doc(school(), 'publicEvents', id), stamp(rest), { merge: true });
  return id;
}

export async function deleteEvent(eventId: string) {
  await deleteDoc(doc(school(), 'publicEvents', eventId));
}

// ---------------------------------------------------------------------------
// exams on the public page

export type PublicExam = {
  examId: string;
  examName: string;
  examYear: string;
  routine: RoutineEntry[];
  /** classId -> "Class 9 - A", so the page needs no read of classes. Only
   *  the classes actually on show -- see classesOnShow, which builds it. */
  classNames: Record<string, string>;
  /** The classes that produced a slip. Absent on documents written before
   *  this field existed; classesOnShow falls back to classNames for those. */
  resultClassIds?: string[];
  /** Mirrored from exams/{id}.published. Results show on the public page
   *  only while this is true, so "Unpublish" reaches the street as well as
   *  the app. The routine does NOT depend on it: a routine goes up before
   *  there is any result to publish. */
  published?: boolean;
  /** When the school says the results are due: 'YYYY-MM-DD' and 'HH:MM',
   *  stored the way the routine stores a sitting. An ANNOUNCEMENT, not a
   *  switch -- nothing here publishes itself, and the school still presses
   *  the button on the day. */
  publishDate?: string;
  publishTime?: string;
  routineShared: boolean;
  resultsShared: boolean;
  sortOrder?: number;
};

const examOrderScore = (e: { examName: string; sortOrder?: number }): number => {
  if (typeof e.sortOrder === 'number' && Number.isFinite(e.sortOrder) && e.sortOrder !== 0) {
    return e.sortOrder;
  }
  const n = (e.examName ?? '').toLowerCase();
  if (/half|mid|1st|first|pre/.test(n)) return 10;
  if (/2nd|second/.test(n)) return 20;
  if (/annual|final|year|test/.test(n)) return 30;
  return 25;
};

export const comparePublicExamsAsc = (
  a: Pick<PublicExam, 'examName' | 'sortOrder'>,
  b: Pick<PublicExam, 'examName' | 'sortOrder'>,
): number =>
  examOrderScore(a) - examOrderScore(b) || a.examName.localeCompare(b.examName);

/**
 * Finds an earlier shared+published exam in the same session year so the
 * public result slip can show e.g. Half Yearly Exam alongside Annual Exam.
 */
export function earlierSharedExamFor(
  selected: Pick<PublicExam, 'examId' | 'examName' | 'examYear' | 'sortOrder'>,
  sharedExams: readonly PublicExam[],
): PublicExam | null {
  const candidates = sharedExams.filter(
    (e) =>
      e.examId !== selected.examId &&
      e.examYear === selected.examYear &&
      e.resultsShared &&
      e.published === true &&
      examOrderScore(e) < examOrderScore(selected),
  );
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => examOrderScore(b) - examOrderScore(a));
  return candidates[0];
}

/**
 * Orders two public result slips chronologically (earlier exam first, later
 * exam second) so e.g. Half Yearly Exam always renders before Annual Exam and
 * Change always compares Annual against Half Yearly regardless of which dropdown
 * item was chosen first.
 */
export function orderPublicResultPair(
  primary: PublicResult,
  secondary: PublicResult | null,
  sharedExams: readonly Pick<PublicExam, 'examId' | 'sortOrder'>[] = [],
): { current: PublicResult; earlier: PublicResult | null } {
  if (!secondary) return { current: primary, earlier: null };
  const sortMap = new Map(sharedExams.map((e) => [e.examId, e.sortOrder]));
  const cmpYear = (primary.examYear ?? '').localeCompare(secondary.examYear ?? '');
  const scorePrimary = examOrderScore({ examName: primary.examName, sortOrder: sortMap.get(primary.examId) });
  const scoreSecondary = examOrderScore({ examName: secondary.examName, sortOrder: sortMap.get(secondary.examId) });
  const cmp = cmpYear || (scorePrimary - scoreSecondary);
  if (cmp < 0) return { earlier: primary, current: secondary };
  return { earlier: secondary, current: primary };
}

/** Is this exam's result still being waited for? True once a date is set and
 *  until the results are actually on the page, which is exactly when telling
 *  a parent "they are due on..." helps rather than contradicts. */
export function resultAwaited(e: {
  publishDate?: string;
  published?: boolean;
  resultsShared: boolean;
}): boolean {
  return !!e.publishDate && !(e.resultsShared && e.published === true);
}

/** "10 December 2026 at 10:00", or '' if no date is set. The time is shown
 *  as the school typed it, the way the routine shows a sitting. */
export function publishDueText(e: { publishDate?: string; publishTime?: string }): string {
  if (!e.publishDate) return '';
  const d = new Date(`${e.publishDate}T00:00:00`);
  const day = Number.isNaN(d.getTime())
    ? e.publishDate
    : d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  return e.publishTime ? `${day} at ${e.publishTime}` : day;
}

/**
 * Which classes a public exam should name -- and nothing else.
 *
 * The class dropdown on /p/result is built from classNames, so a class that
 * cannot answer must never appear there: a parent who picks it gives a
 * correct roll number and birth date and still reads "not found", with no way
 * to tell that the class simply has no results. Naming the whole register is
 * therefore a bug, not a convenience.
 *
 * So the map is the union of what is ACTUALLY on show: the classes that
 * produced a slip, plus the classes the routine mentions (PublicHome labels
 * every routine row from this same map). Each toggle recomputes it, so taking
 * one of the two down removes exactly its own classes and leaves the other's.
 */
export function classesOnShow(e: {
  routine?: RoutineEntry[];
  classNames?: Record<string, string>;
  resultClassIds?: string[];
  routineShared: boolean;
  resultsShared: boolean;
}): string[] {
  const out = new Set<string>();
  if (e.resultsShared) {
    // An exam shared before resultClassIds existed records its result classes
    // only in classNames. Falling back to those keys keeps it from losing
    // them the first time the routine is toggled.
    for (const id of e.resultClassIds ?? Object.keys(e.classNames ?? {})) out.add(id);
  }
  if (e.routineShared) for (const r of e.routine ?? []) out.add(r.classId);
  return [...out].sort();
}

export async function listPublicExams(): Promise<PublicExam[]> {
  const col = collection(school(), 'publicExams');
  const snap = await getDocsFromServer(col).catch(() => getDocs(col));
  return snap.docs
    .map((d) => ({ examId: d.id, ...(d.data() as Omit<PublicExam, 'examId'>) }))
    .sort((a, b) =>
      (b.examYear ?? '').localeCompare(a.examYear ?? '') ||
      comparePublicExamsAsc(a, b));
}

/**
 * Keeps the public copy of an exam's name/year in step when the exam is
 * renamed on the Exams page. The public page reads publicExams, not exams,
 * so without this a rename never reaches Find my result. No-op when the
 * exam was never shared.
 */
export async function syncPublicExamMeta(
  exam: { examId?: string; examName: string; examYear: string; sortOrder?: number },
): Promise<void> {
  if (!exam.examId) return;
  const ref = doc(school(), 'publicExams', exam.examId);
  const snap = await getDoc(ref).catch(() => null);
  if (!snap?.exists()) return;
  const existing = { examId: snap.id, ...(snap.data() as Omit<PublicExam, 'examId'>) };
  if (existing.examName === exam.examName && existing.examYear === exam.examYear) return;
  await savePublicExam({
    ...existing,
    examName: exam.examName,
    examYear: exam.examYear,
    ...(exam.sortOrder !== undefined ? { sortOrder: exam.sortOrder } : {}),
  });
}

export async function savePublicExam(e: PublicExam) {
  const { examId, ...rest } = e;
  // A due date is a reason to keep the document: the whole point of
  // announcing one is to do it BEFORE anything is shared.
  if (!rest.routineShared && !rest.resultsShared && !rest.publishDate) {
    // Nothing left to show. The document goes rather than lingering empty,
    // so the public page has no "exam with nothing in it" case to handle.
    await deleteDoc(doc(school(), 'publicExams', examId));
    return;
  }
  await setDoc(doc(school(), 'publicExams', examId), stamp(rest), { merge: true });
}

/**
 * Keep the public page in step with "Publish result".
 *
 * Publishing an exam still must NOT put results on the open internet by
 * itself -- that stays a separate, deliberate act on /noticeboard. But
 * UNpublishing has to reach everywhere, or the school believes a result is
 * withdrawn while the street can still read it. So the flag is mirrored
 * here, the result page hides an unpublished exam, and the rules refuse its
 * slips outright -- hiding a dropdown would only be decoration.
 *
 * Only onto a document that already exists: an exam nobody has shared has no
 * business appearing in publicExams at all.
 */
export async function mirrorExamPublished(examId: string, published: boolean) {
  const ref = doc(school(), 'publicExams', examId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  await setDoc(ref, stamp({ published }), { merge: true });
}

// ---------------------------------------------------------------------------
// results

/**
 * One child's slip, and nothing more.
 *
 * What is NOT here is the point: no studentId, no parents' names, no phone
 * number, no address, no photo, no fees. This is what the school would pin to
 * a wall. Adding a field here puts it on the open internet, so add one only
 * on purpose.
 */
export type PublicPaper = {
  paperName: string;
  fullMarks: number;
  highest: number | null;
  parts: Record<string, number>;
  marks: number | null;
  hasParts: boolean;
};

export type PublicSubject = {
  subjectId?: string;
  name: string;
  marks: number | null;
  letter: string;
  fullMarks?: number;
  highest?: number | null;
  parts?: Record<string, number>;
  papers?: PublicPaper[];
  paperMarks?: (number | null)[];
  absent?: boolean;
  isOptional?: boolean;
};

export type PublicResult = {
  examId: string;
  examName: string;
  examYear: string;
  className: string;
  section: string;
  rollNo: number;
  fullName: string;
  fullNameBn?: string;
  groupName?: string;
  partLabels?: string[];
  fullMarks?: number | null;
  resultLabel?: string;
  subjects: PublicSubject[];
  total: number | null;
  gpa: number | null;
  letter: string;
  failed: string[];
  incomplete: boolean;
  position: number | null;
  outOf: number;
};

export function buildPublicResult(
  exam: { examId: string; examName: string; examYear: string },
  row: StudentResult,
  outOf: number,
  highest: Record<string, number> = {},
  highestPapers: Record<string, number> = {},
): PublicResult {
  const prog = progressFor(null, row.tabulation, {
    after: row.position,
    highestAfter: highest,
    highestPapersAfter: highestPapers,
  });
  const byId = new Map(row.tabulation.subjects.map((s) => [s.subjectId, s]));
  const total = totalMarks(row.tabulation);
  const summary = examSummary(row.tabulation, total, row.position);
  const fullTotal = prog.subjects.reduce((t, s) => t + (s.fullAfter ?? s.fullMarks ?? 0), 0);
  const groupName = normalGroup(row.student.groupName);

  return {
    examId: exam.examId,
    examName: exam.examName ?? '',
    examYear: exam.examYear ?? '',
    className: row.student.className ?? '',
    section: row.student.section ?? '',
    rollNo: Number(row.student.rollNo) || 0,
    fullName: row.student.fullName ?? '',
    ...(row.student.fullNameBn?.trim() ? { fullNameBn: row.student.fullNameBn.trim() } : {}),
    ...(groupName ? { groupName } : {}),
    partLabels: prog.partLabels,
    fullMarks: fullTotal > 0 ? fullTotal : null,
    resultLabel: summary.result,
    subjects: prog.subjects.map((s) => {
      const sub = byId.get(s.subjectId);
      const absent = Boolean(sub?.absent);
      return {
        subjectId: s.subjectId,
        name: s.subjectName ?? '',
        marks: absent ? null : (sub?.total ?? sub?.marks ?? null),
        letter: s.afterLetter || '-',
        fullMarks: s.fullAfter ?? s.fullMarks,
        highest: s.highestAfter ?? null,
        parts: s.partsAfter,
        papers: s.papers.map((pp) => ({
          paperName: pp.paperName,
          fullMarks: pp.fullMarks,
          highest: pp.highestAfter ?? null,
          parts: pp.partsAfter,
          marks: pp.after ?? null,
          hasParts: pp.hasParts,
        })),
        paperMarks: s.papersAfter,
        absent,
        isOptional: Boolean(sub?.isOptional),
      };
    }),
    total: total ?? null,
    gpa: row.tabulation.gpa ?? null,
    letter: row.tabulation.letter ?? '-',
    failed: row.tabulation.failed ?? [],
    incomplete: Boolean(row.tabulation.incomplete),
    position: row.position ?? null,
    outOf,
  };
}

export type ShareReport = {
  /** Students whose slip went up (not addresses: one student may have two). */
  shared: number;
  /** Named, not counted: a student nobody can look up is a thing to fix. */
  skipped: { fullName: string; className: string; rollNo: number }[];
  /** Classes that produced at least one slip. A class whose every student
   *  lacks a birth date and a registration number is NOT here, because it
   *  cannot answer a single lookup. */
  classIds: string[];
};

/**
 * Put an exam's results on the public page.
 *
 * A student is written once per secret they have, so a family can use either
 * the birth date or the registration number, and both addresses hold the same
 * slip. A student with neither is SKIPPED AND NAMED -- silently leaving them
 * off would look, from the school gate, exactly like a lost result.
 */
export async function shareExamResults(
  exam: { examId: string; examName: string; examYear: string },
  sections: { classId: string; rows: StudentResult[] }[],
): Promise<ShareReport> {
  const report: ShareReport = { shared: 0, skipped: [], classIds: [] };
  const answered = new Set<string>();
  let batch = writeBatch(db);
  let pending = 0;

  for (const section of sections) {
    const highest = highestBySubject(section.rows);
    const highestPapers = highestByPaper(section.rows);
    for (const row of section.rows) {
      const secrets = storedSecrets({
        dob: row.student.dob,
        regNo: row.student.regNo,
      });
      if (secrets.length === 0) {
        report.skipped.push({
          fullName: row.student.fullName,
          className: `${row.student.className}${row.student.section ? ` - ${row.student.section}` : ''}`,
          rollNo: row.student.rollNo,
        });
        continue;
      }
      const slip = buildPublicResult(exam, row, section.rows.length, highest, highestPapers);
      for (const secret of secrets) {
        const token = await resultToken({
          schoolId: SCHOOL_ID,
          examId: exam.examId,
          classId: section.classId,
          rollNo: row.student.rollNo,
          secret,
        });
        batch.set(doc(school(), 'publicResults', token), stamp(slip), { merge: true });
        pending += 1;
        if (pending >= BATCH) {
          await batch.commit();
          batch = writeBatch(db);
          pending = 0;
        }
      }
      report.shared += 1;
      answered.add(section.classId);
    }
  }
  if (pending > 0) await batch.commit();
  report.classIds = [...answered].sort();
  return report;
}

/**
 * Rebuilds and writes every section's public result slips for an exam, and
 * keeps publicExams/{examId} metadata in sync.
 */
export async function syncExamResultsToPublic(
  exam: { examId: string; examName: string; examYear: string; published: boolean; sortOrder?: number },
  classesInput?: Pick<SchoolClass, 'classId' | 'displayName'>[],
  now?: PublicExam,
): Promise<ShareReport> {
  const allClasses = await listAllClasses().catch(() => []);
  const classes = classesInput ?? allClasses;
  const subjects = await listSubjects();
  const sections: { classId: string; rows: StudentResult[] }[] = [];
  for (const c of classes) {
    const [roster, marks] = await Promise.all([
      findStudents(c.classId, ''),
      marksForExam(exam.examId, c.classId),
    ]);
    const classInfo = allClasses.find((x) => x.classId === c.classId);
    const students = classInfo ? await cohortForMarks(roster, marks, classInfo) : roster;
    if (!students.length) continue;
    sections.push({
      classId: c.classId,
      rows: sheetFor(students, subjects, marks, exam.examId),
    });
  }
  const report = await shareExamResults(exam, sections);
  const existing = now ?? await (async () => {
    const snap = await getDoc(doc(school(), 'publicExams', exam.examId));
    return snap.exists()
      ? ({ examId: snap.id, ...(snap.data() as Omit<PublicExam, 'examId'>) })
      : undefined;
  })();
  const classNameMap = new Map(classes.map((c) => [c.classId, c.displayName]));
  const next: Omit<PublicExam, 'classNames'> = {
    examId: exam.examId,
    examName: exam.examName,
    examYear: exam.examYear,
    routine: existing?.routine ?? [],
    resultClassIds: report.classIds,
    published: exam.published,
    routineShared: existing?.routineShared ?? false,
    resultsShared: true,
    ...(exam.sortOrder !== undefined ? { sortOrder: exam.sortOrder } : {}),
    ...(existing?.publishDate !== undefined ? { publishDate: existing.publishDate } : {}),
    ...(existing?.publishTime !== undefined ? { publishTime: existing.publishTime } : {}),
  };
  const classNames: Record<string, string> = {};
  for (const id of classesOnShow(next)) {
    const label = classNameMap.get(id) ?? existing?.classNames?.[id];
    if (label) classNames[id] = label;
  }
  await savePublicExam({ ...next, classNames });
  return report;
}

/**
 * Re-syncs public result slips when an already-shared exam is published,
 * so marks added between initial sharing and publishing appear on /p/result.
 */
export async function refreshSharedExamIfShared(
  exam: { examId: string; examName: string; examYear: string; published: boolean; sortOrder?: number },
): Promise<ShareReport | null> {
  const ref = doc(school(), 'publicExams', exam.examId);
  const snap = await getDocFromServer(ref).catch(() => getDoc(ref));
  if (!snap.exists()) return null;
  const existing = { examId: snap.id, ...(snap.data() as Omit<PublicExam, 'examId'>) };
  if (!existing.resultsShared) return null;
  return syncExamResultsToPublic(exam, undefined, existing);
}

/**
 * Take an exam's results back off the public page.
 *
 * It finds the documents rather than recomputing their addresses: a student
 * whose birth date was corrected after sharing would hash somewhere else now,
 * and that slip is exactly the one that must not be left behind.
 */
export async function withdrawExamResults(examId: string): Promise<number> {
  const snap = await getDocs(
    query(collection(school(), 'publicResults'), where('examId', '==', examId)),
  );
  let batch = writeBatch(db);
  let pending = 0;
  for (const d of snap.docs) {
    batch.delete(d.ref);
    pending += 1;
    if (pending >= BATCH) {
      await batch.commit();
      batch = writeBatch(db);
      pending = 0;
    }
  }
  if (pending > 0) await batch.commit();
  return snap.size;
}

/**
 * Look a result up from the public page.
 *
 * At most two reads, and neither can be turned into a list: an address that
 * does not exist simply is not there, which reads the same as a wrong birth
 * date. There is nothing here to tell an outsider whether a roll exists.
 */
export async function findPublicResult(p: {
  examId: string;
  classId: string;
  rollNo: number;
  typed: string;
}): Promise<PublicResult | null> {
  for (const secret of inputCandidates(p.typed)) {
    const token = await resultToken({
      schoolId: SCHOOL_ID,
      examId: p.examId,
      classId: p.classId,
      rollNo: p.rollNo,
      secret,
    });
    const ref = doc(school(), 'publicResults', token);
    const snap = await getDocFromServer(ref).catch(() => getDoc(ref));
    if (snap.exists()) return snap.data() as PublicResult;
  }
  return null;
}

// ---------------------------------------------------------------------------
// the figures, the committee, the place and the carousel
//
// All four are DELIBERATE COPIES, exactly like a notice. The counts in
// particular are copied and not read: see the long note at the top of
// publicfigures.ts for why the public page must never be able to count the
// children itself.
//
// The first three are plain documents inside publicInfo, which the rules
// already open for reading and close for writing to an ADMIN -- so none of
// them needed a rule of their own. The slides DID, because they carry an
// image and an image needs a size cap.

export async function getFigures(): Promise<Figures> {
  const snap = await getDoc(doc(school(), 'publicInfo', 'figures'));
  return tidyFigures(snap.exists() ? (snap.data() as Partial<Figures>) : null);
}

export async function saveFigures(f: Figures) {
  await setDoc(doc(school(), 'publicInfo', 'figures'), stamp(tidyFigures(f)));
}

export async function getCommittee(): Promise<CommitteeMember[]> {
  const snap = await getDoc(doc(school(), 'publicInfo', 'committee'));
  const members = snap.exists() ? (snap.data().members as CommitteeMember[]) : [];
  return cleanCommittee(members);
}

export async function saveCommittee(members: CommitteeMember[]) {
  await setDoc(doc(school(), 'publicInfo', 'committee'),
    stamp({ members: cleanCommittee(members) }));
}

/** Where the school is, as a link rather than an embedded map -- see mapLink. */
export type PublicPlace = {
  /** A maps link the school pasted. HTTPS only; see safeLink. */
  mapUrl: string;
  /** "Beside the union parishad office" -- how people actually give directions. */
  landmark: string;
};

export const BLANK_PLACE: PublicPlace = { mapUrl: '', landmark: '' };

export async function getPlace(): Promise<PublicPlace> {
  const snap = await getDoc(doc(school(), 'publicInfo', 'place'));
  if (!snap.exists()) return { ...BLANK_PLACE };
  const d = snap.data() as Partial<PublicPlace>;
  return { mapUrl: (d.mapUrl ?? '').trim(), landmark: (d.landmark ?? '').trim() };
}

export async function savePlace(place: PublicPlace) {
  // Stored as typed, checked again on the way out by safeLink. Storing the
  // cleaned value only would be one guard; doing it on render as well means a
  // document written by some other route still cannot put a script on the page.
  await setDoc(doc(school(), 'publicInfo', 'place'), stamp({
    mapUrl: place.mapUrl.trim(),
    landmark: place.landmark.trim(),
  }));
}

// ---- the carousel ---------------------------------------------------------

export type Slide = {
  slideId: string;
  /** A JPEG data URL, capped by the rules at 200 KB. */
  jpeg: string;
  caption: string;
  order: number;
};

export async function listSlides(): Promise<Slide[]> {
  const snap = await getDocs(collection(school(), 'publicSlides'));
  const rows = snap.docs.map((d) => ({
    slideId: d.id, ...(d.data() as Omit<Slide, 'slideId'>),
  }));
  return orderSlides(rows);
}

export async function saveSlide(s: Slide): Promise<string> {
  const id = s.slideId || doc(collection(school(), 'publicSlides')).id;
  await setDoc(doc(school(), 'publicSlides', id), stamp({
    jpeg: s.jpeg,
    caption: s.caption.trim(),
    order: Math.max(0, Math.floor(s.order || 0)),
  }));
  return id;
}

export async function deleteSlide(slideId: string) {
  await deleteDoc(doc(school(), 'publicSlides', slideId));
}

// ---- the staff list -------------------------------------------------------
//
// Another deliberate copy, and the most careful one on this page: the records
// it is copied FROM carry a national ID number and a bank account. Nothing
// here passes a staff row through. toPublicStaff() builds a new object out of
// named fields, and firestore.rules refuses anything outside that list even if
// this file one day gets it wrong.
//
// The document id is the staffId, so publishing twice updates the same person
// rather than making a second card for them.

export async function listPublicStaff(): Promise<PublicStaffMember[]> {
  const snap = await getDocs(collection(school(), 'publicStaff'));
  return snap.docs.map((d) => ({
    staffId: d.id, ...(d.data() as PublicStaffFields),
  }));
}

/**
 * Put exactly these people on the page, and take everybody else off.
 *
 * `chosen` is the whole published list, not an addition to it: anybody absent
 * is deleted. That is what makes the admin screen's tick boxes mean what they
 * look like -- unticking somebody removes them, rather than leaving them up
 * because nothing explicitly said to delete them.
 */
export async function savePublicStaffList(
  chosen: { staffId: string; row: Parameters<typeof toPublicStaff>[0]; jpeg?: string }[],
): Promise<{ published: number; removed: number }> {
  const existing = await getDocs(collection(school(), 'publicStaff'));
  const keep = new Set(chosen.map((c) => c.staffId));

  const batch = writeBatch(db);
  chosen.forEach((c, i) => {
    batch.set(
      doc(school(), 'publicStaff', c.staffId),
      stamp(toPublicStaff(c.row, { order: i, jpeg: c.jpeg })),
    );
  });

  let removed = 0;
  for (const d of existing.docs) {
    if (keep.has(d.id)) continue;
    batch.delete(d.ref);
    removed += 1;
  }

  await batch.commit();
  return { published: chosen.length, removed };
}
