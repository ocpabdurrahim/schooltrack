import { type ClassRow, listAllClasses } from './admin';
import { marksBetween } from './attendanceReports';
import { type Exam, type ResultRow, listExams, marksForExam } from './exams';
import { type Payment, type StructureRow, listAllPayments } from './fees';
import { type StudentDetail, findStudents } from './people';
import { normalizeSessionYear } from './session';
import { satAs } from './sitting';

export type SessionReceiptSummary = {
  receiptNo: string;
  studentId: string;
  studentName: string;
  classLabel: string;
  rollNo: number;
  paymentDate: string;
  method: string;
  status: 'PAID' | 'UNPAID';
  sessionPaid: number;
  sessionDiscount: number;
  sessionBilled: number;
  lineSummary: string;
};

/**
 * All 4-digit academic session years present across school setup, exams,
 * fee rate cards, fee receipts, and the current calendar year — newest first.
 */
export function availableSessionYears(input: {
  sessionLabel?: string | null;
  exams?: readonly Pick<Exam, 'examYear'>[];
  structure?: readonly Pick<StructureRow, 'sessionYear'>[];
  payments?: readonly Pick<Payment, 'lines'>[];
  students?: readonly Pick<StudentDetail, 'session'>[];
  currentYear: string;
}): string[] {
  const years = new Set<string>();
  const add = (raw: string | null | undefined) => {
    const s = (raw ?? '').trim();
    if (/^\d{4}$/.test(s)) years.add(s);
  };

  add(normalizeSessionYear(input.sessionLabel, ''));
  add(input.currentYear);
  for (const e of input.exams ?? []) add(e.examYear);
  for (const r of input.structure ?? []) add(r.sessionYear);
  for (const p of input.payments ?? []) {
    for (const l of p.lines ?? []) add(l.sessionYear);
  }
  for (const s of input.students ?? []) add(s.session);

  return [...years].sort((a, b) => Number(b) - Number(a));
}

/**
 * Defaults the Archive picker to the most recent completed session when one
 * exists before `currentSessionYear`, otherwise uses `currentSessionYear`.
 */
export function defaultArchiveSession(
  years: readonly string[],
  currentSessionYear: string,
): string {
  const sorted = [...years].sort((a, b) => Number(b) - Number(a));
  const curNum = Number(currentSessionYear);
  if (Number.isFinite(curNum) && curNum > 0) {
    const previous = sorted.find((y) => Number(y) < curNum);
    if (previous) return previous;
  }
  return currentSessionYear || sorted[0] || '';
}

/** Previous academic sessions strictly before `currentSessionYear`, newest first. */
export function previousSessionYears(
  years: readonly string[],
  currentSessionYear: string,
): string[] {
  const curNorm = normalizeSessionYear(currentSessionYear, '').trim()
    || /\b(\d{4})\b/.exec(currentSessionYear)?.[1]
    || currentSessionYear.trim();
  const curNum = Number(curNorm);
  const prev = years.filter((y) => {
    const n = Number(y);
    return Number.isFinite(n) && curNorm !== '' && Number.isFinite(curNum)
      ? n < curNum
      : y !== curNorm;
  });
  return (prev.length > 0 ? prev : [...years]).sort((a, b) => Number(b) - Number(a));
}

function matchClassLabel(
  label: string,
  classes: readonly ClassRow[],
): ClassRow | undefined {
  const clean = label.trim().toLowerCase();
  if (!clean) return undefined;
  return classes.find(
    (c) =>
      c.displayName.trim().toLowerCase() === clean
      || `${c.className} - ${c.section}`.trim().toLowerCase() === clean
      || `${c.className} ${c.section}`.trim().toLowerCase() === clean,
  );
}

/**
 * Reconstructs the student cohort belonging exclusively to `sessionYear`,
 * restoring each student's class, section, and roll number from that session's
 * exam marks, attendance logs, and fee receipts (so promoted/graduated/pending
 * students appear under the exact class they sat in during `sessionYear`).
 */
export function archiveStudentsForSession(input: {
  sessionYear: string;
  isCurrentSession: boolean;
  allStudents: readonly StudentDetail[];
  classes: readonly ClassRow[];
  sessionMarks?: readonly ResultRow[];
  sessionPayments?: readonly Payment[];
  attendanceClassByStudent?: ReadonlyMap<string, string>;
}): StudentDetail[] {
  const {
    sessionYear,
    isCurrentSession,
    allStudents,
    classes,
    sessionMarks = [],
    sessionPayments = [],
    attendanceClassByStudent = new Map(),
  } = input;

  const byId = new Map(allStudents.map((s) => [s.studentId, s]));
  const classById = new Map(classes.map((c) => [c.classId, c]));
  const marksByStudent = new Map<string, ResultRow[]>();
  for (const m of sessionMarks) {
    // Ignore unmarked blank placeholder docs (marks: null, absent: false)
    // created when a mark-entry screen is opened without entering results.
    if (m.marks === null && !m.absent) continue;
    const list = marksByStudent.get(m.studentId);
    if (list) list.push(m);
    else marksByStudent.set(m.studentId, [m]);
  }

  const paymentByStudent = new Map<string, Payment>();
  for (const p of sessionPayments) {
    if (!(p.lines ?? []).some((l) => l.sessionYear === sessionYear)) continue;
    if (!paymentByStudent.has(p.studentId)) paymentByStudent.set(p.studentId, p);
  }

  const included = new Set<string>([
    ...marksByStudent.keys(),
    ...attendanceClassByStudent.keys(),
    ...paymentByStudent.keys(),
  ]);
  const targetYearNum = Number(sessionYear);
  if (isCurrentSession) {
    for (const s of allStudents) {
      if (s.status !== 'A') continue;
      const exp = (s.session ?? '').trim();
      if (/^\d{4}$/.test(exp) && exp !== sessionYear) continue;
      const admY = (s.admissionDate ?? '').trim().slice(0, 4);
      if (/^\d{4}$/.test(admY) && Number.isFinite(targetYearNum) && Number(admY) > targetYearNum) continue;
      included.add(s.studentId);
    }
  }
  for (const s of allStudents) {
    if ((s.session ?? '').trim() === sessionYear) included.add(s.studentId);
  }

  const result: StudentDetail[] = [];
  for (const studentId of included) {
    const base = byId.get(studentId);
    if (!base) continue;

    const studentMarks = marksByStudent.get(studentId) ?? [];
    const hasScoredMark = studentMarks.some((m) => m.marks !== null);
    const exp = (base.session ?? '').trim();
    const admY = (base.admissionDate ?? '').trim().slice(0, 4);
    if (
      /^\d{4}$/.test(exp) &&
      Number.isFinite(targetYearNum) &&
      Number(exp) > targetYearNum &&
      !hasScoredMark
    ) {
      continue;
    }
    if (
      /^\d{4}$/.test(admY) &&
      Number.isFinite(targetYearNum) &&
      Number(admY) > targetYearNum &&
      !hasScoredMark
    ) {
      continue;
    }
    const sat = studentMarks.length > 0 ? satAs(studentMarks) : null;
    const attClassId = attendanceClassByStudent.get(studentId);
    const pay = paymentByStudent.get(studentId);
    const payClass = pay ? matchClassLabel(pay.classLabel, classes) : undefined;

    let classId = base.classId;
    let className = base.className;
    let section = base.section;
    let rollNo = base.rollNo;

    if (sat) {
      const cls = classById.get(sat.classId);
      classId = sat.classId;
      if (cls) {
        className = cls.className;
        section = cls.section;
      }
      rollNo = sat.rollNo;
    } else if (attClassId) {
      const cls = classById.get(attClassId);
      if (cls) {
        classId = cls.classId;
        className = cls.className;
        section = cls.section;
      }
      if (pay && pay.rollNo > 0) rollNo = pay.rollNo;
    } else if (pay) {
      if (payClass) {
        classId = payClass.classId;
        className = payClass.className;
        section = payClass.section;
      }
      if (pay.rollNo > 0) rollNo = pay.rollNo;
    }

    result.push({
      ...base,
      classId,
      className,
      section,
      rollNo,
      session: sessionYear,
    });
  }

  const orderOf = (cid: string) => classById.get(cid)?.sortOrder ?? 9999;
  return result.sort(
    (a, b) =>
      orderOf(a.classId) - orderOf(b.classId)
      || a.className.localeCompare(b.className)
      || a.section.localeCompare(b.section)
      || a.rollNo - b.rollNo
      || a.fullName.localeCompare(b.fullName),
  );
}

/**
 * Extracts receipts that contain line items for `sessionYear`, summing only
 * that session's paid/discount/billed figures.
 */
export function sessionReceiptsForYear(
  payments: readonly Payment[],
  sessionYear: string,
): SessionReceiptSummary[] {
  const out: SessionReceiptSummary[] = [];
  for (const p of payments) {
    const lines = (p.lines ?? []).filter((l) => l.sessionYear === sessionYear);
    if (!lines.length) continue;

    const unpaid = p.status === 'UNPAID';
    let sessionPaid = 0;
    let sessionDiscount = 0;
    let sessionBilled = 0;
    for (const l of lines) {
      if (unpaid) {
        sessionBilled += Number(l.billedAmount ?? l.grossAmount) || 0;
        sessionDiscount += Number(l.pendingDiscount ?? l.discountAmount) || 0;
      } else {
        sessionPaid += Number(l.amountPaid) || 0;
        sessionDiscount += Number(l.discountAmount) || 0;
        sessionBilled += (Number(l.amountPaid) || 0) + (Number(l.discountAmount) || 0);
      }
    }

    out.push({
      receiptNo: p.receiptNo,
      studentId: p.studentId,
      studentName: p.studentName,
      classLabel: p.classLabel,
      rollNo: p.rollNo,
      paymentDate: p.paymentDate,
      method: p.method,
      status: unpaid ? 'UNPAID' : 'PAID',
      sessionPaid: Math.round(sessionPaid * 100) / 100,
      sessionDiscount: Math.round(sessionDiscount * 100) / 100,
      sessionBilled: Math.round(sessionBilled * 100) / 100,
      lineSummary: lines.map((l) => l.periodLabel || l.headName).join(', '),
    });
  }
  return out.sort((a, b) => b.paymentDate.localeCompare(a.paymentDate) || b.receiptNo.localeCompare(a.receiptNo));
}

/**
 * Loads and reconstructs the student cohort for `sessionYear` across exams,
 * attendance, and optional fee receipts so current-session screens can render
 * historical sessions with accurate class, section, and roll snapshots.
 */
export async function loadArchiveCohort(
  sessionYear: string,
  includePayments: boolean,
  classesInput?: readonly ClassRow[],
): Promise<StudentDetail[]> {
  if (!sessionYear) return [];
  const [classes, allExams, allStudents, pays] = await Promise.all([
    classesInput ? Promise.resolve([...classesInput]) : listAllClasses(),
    listExams().catch(() => [] as Exam[]),
    findStudents(null, '', true),
    includePayments ? listAllPayments().catch(() => [] as Payment[]) : Promise.resolve([] as Payment[]),
  ]);
  const sessionExams = allExams.filter((e) => e.examYear.trim() === sessionYear);
  const [marksList, attEntries] = await Promise.all([
    Promise.all(sessionExams.map((e) => marksForExam(e.examId).catch(() => [] as ResultRow[]))),
    Promise.all(
      classes.map(async (c) => [
        c.classId,
        await marksBetween(c.classId, `${sessionYear}-01-01`, `${sessionYear}-12-31`).catch(() => []),
      ] as const),
    ),
  ]);
  const attendanceClassByStudent = new Map<string, string>();
  for (const [cid, list] of attEntries) {
    for (const m of list) {
      if (!attendanceClassByStudent.has(m.studentId)) attendanceClassByStudent.set(m.studentId, cid);
    }
  }
  return archiveStudentsForSession({
    sessionYear,
    isCurrentSession: false,
    allStudents,
    classes,
    sessionMarks: marksList.flat(),
    sessionPayments: pays.filter((p) => (p.lines ?? []).some((l) => l.sessionYear === sessionYear)),
    attendanceClassByStudent,
  });
}
