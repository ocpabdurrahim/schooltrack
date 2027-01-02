/**
 * Fees: what is charged, what was collected, what is still owed.
 *
 * Three things here are not negotiable, and the rules enforce all three:
 *
 *   1. A RECEIPT NUMBER IS HANDED OUT BY A COUNTER, IN A TRANSACTION.
 *      Never by counting documents — two cashiers collecting at the same
 *      moment would read the same count and issue the same receipt number.
 *   2. UNPAID CHALLANS MAY BE MARKED PAID, AND AUTHORIZED STAFF MAY DELETE A
 *      RECEIPT WHEN NEEDED. Collected (PAID) receipts remain immutable except
 *      for deletion by Admin/Accounts.
 *   3. EVERY LINE IS A SNAPSHOT. grossAmount and discountAmount are what the
 *      fee was when it was collected, so raising a rate next year cannot
 *      rewrite last year's receipt.
 */
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { SCHOOL_ID, db } from '../firebase';
import { formatClassLabel } from './attendance';
import {
  awaitQueuedWrite,
  currentlyOnline,
  enqueueCollectPayment,
  enqueueMarkReceiptPaid,
  getOfflinePaymentPreview,
  isNetworkError,
  markOfflineChallanPaid,
  offlinePaymentsForStudent,
  pendingMarkPaidFor,
  removeOfflineOp,
} from './offline';
import { todayInDhaka } from './attendance';
import { type Exam, listExams, periodLabelFor } from './exams';
import type { StudentDetail } from './people';
import {
  type ScholarshipPolicy,
  TUITION_HEAD,
  effectivePrivilege,
  netRate,
  waiverOn,
} from './privileges';
import { isFeeEligibleStudent } from './studentstatus';

const school = () => doc(db, 'schools', SCHOOL_ID);
const stamp = <T extends object>(d: T) => ({ ...d, updatedAt: serverTimestamp() });

export type Frequency = 'MONTHLY' | 'ONE_TIME' | 'EXAM' | 'PER_ABSENCE';

export type FeeHead = {
  feeHeadId: string;
  headCode: string;
  headName: string;
  frequency: Frequency;
  /** Number of exam terms billed per session when frequency === 'EXAM'.
   *  2 = 2 terms (Half Yearly & Annual, default), 1 = 1 term, 0 = auto from Exams setup. */
  terms?: number | null;
  active: boolean;
  sortOrder: number;
};

export type StructureRow = {
  id: string;
  feeHeadId: string;
  className: string;
  sessionYear: string;
  amount: number;
};

export type PaymentStatus = 'PAID' | 'UNPAID';

export type PaymentLine = {
  feeHeadId: string;
  headName: string;
  sessionYear: string;
  periodLabel: string;
  grossAmount: number;
  discountAmount: number;
  amountPaid: number;
  /** Stored on UNPAID challans while amountPaid & discountAmount are 0 so
   *  unsettled challans never mark fees paid until collected. */
  billedAmount?: number;
  pendingDiscount?: number;
};

export type Payment = {
  receiptNo: string;
  studentId: string;
  studentName: string;
  classLabel: string;
  rollNo: number;
  paymentDate: string;
  totalAmount: number;
  method: string;
  remarks?: string;
  lines: PaymentLine[];
  createdBy: string;
  status?: PaymentStatus;
  billedTotal?: number;
};

export const isPaymentUnpaid = (p: Pick<Payment, 'status'> | null | undefined): boolean =>
  p?.status === 'UNPAID';

/** Billed total on a receipt: for PAID receipts it equals totalAmount; for
 *  UNPAID challans it is the pending payable sum across all lines. */
export function receiptBilledTotal(p: Pick<Payment, 'status' | 'totalAmount' | 'billedTotal' | 'lines'>): number {
  if (p.status !== 'UNPAID') return Number(p.totalAmount) || 0;
  if (p.billedTotal !== undefined) return Number(p.billedTotal) || 0;
  return Math.round(
    (p.lines ?? []).reduce(
      (t, l) => t + (l.billedAmount !== undefined ? Number(l.billedAmount) || 0 : Number(l.amountPaid) || 0),
      0,
    ) * 100,
  ) / 100;
}

export const MONTHS = [
  'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
  'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC',
];

/** The Oracle period format, kept exactly: JAN-2026, SESSION-2026. */
export const monthPeriod = (monthIndex: number, year: string) =>
  `${MONTHS[monthIndex]}-${year}`;
export const sessionPeriod = (year: string) => `SESSION-${year}`;
export const absencePeriod = (date: string) => `ABS-${date}`;
export const absenceImportPeriod = (year: string) => `ABSENCE-${year}`;

/** First 0-based month index billed in `sessionYear` for `admissionDate` (inclusive). */
export function monthlyStartIndex(
  sessionYear: string,
  admissionDate?: string | null,
): number {
  const clean = (admissionDate ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return 0;
  const admYear = clean.slice(0, 4);
  if (admYear < sessionYear) return 0;
  if (admYear > sessionYear) return 12;
  const mIdx = Number(clean.slice(5, 7)) - 1;
  return Math.max(0, Math.min(11, mIdx));
}

/** Month indices (0..11) counted for MONTHLY fees in `sessionYear` up to today (or Dec for past years). */
export function billableMonthIndices(
  sessionYear: string,
  admissionDate?: string | null,
  lastMonthOverride?: number,
): number[] {
  const last = lastMonthOverride !== undefined
    ? Math.min(11, Math.max(-1, lastMonthOverride))
    : (sessionYear === currentYear() ? currentMonthIndex() : 11);
  const start = monthlyStartIndex(sessionYear, admissionDate);
  if (last < start) return [];
  const out: number[] = [];
  for (let m = start; m <= last; m++) out.push(m);
  return out;
}

export const totalAbsentDaysFor = (
  student: Pick<StudentDetail, 'importedAbsentDays'>,
  sessionYear: string,
  markedAbsentCount = 0,
): number =>
  Math.max(0, Math.floor(Number(student.importedAbsentDays?.[sessionYear]) || 0)) +
  Math.max(0, Math.floor(markedAbsentCount));

export const isTuitionHead = (head: Pick<FeeHead, 'feeHeadId' | 'headCode'>): boolean =>
  head.feeHeadId === TUITION_HEAD || (head.headCode ?? '').trim().toUpperCase() === TUITION_HEAD;

export const isHeadChargedToStudent = (
  head: Pick<FeeHead, 'feeHeadId' | 'headCode'>,
  student?: Pick<StudentDetail, 'newAdmission'>,
): boolean => {
  const isAdm = head.feeHeadId === 'ADMISSION' || (head.headCode ?? '').trim().toUpperCase() === 'ADMISSION';
  return !(isAdm && student?.newAdmission === false);
};

/**
 * True unless the student's explicit session year or admission year is strictly
 * after `sessionYear` (e.g. a 2027-session student queried against 2026 dues).
 */
export function isStudentEnrolledInSession(
  student: Pick<StudentDetail, 'session' | 'admissionDate'>,
  sessionYear: string,
): boolean {
  const targetNum = Number((sessionYear ?? '').trim());
  if (!Number.isFinite(targetNum) || targetNum <= 0) return true;
  const exp = (student.session ?? '').trim();
  if (/^\d{4}$/.test(exp) && Number(exp) > targetNum) return false;
  const admY = (student.admissionDate ?? '').trim().slice(0, 4);
  if (/^\d{4}$/.test(admY) && Number(admY) > targetNum) return false;
  return true;
}

export const currentYear = () => todayInDhaka().slice(0, 4);
export const currentMonthIndex = () => Number(todayInDhaka().slice(5, 7)) - 1;

export const money = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

// ---------------------------------------------------------------------------
// what is charged

export async function listFeeHeads(): Promise<FeeHead[]> {
  const snap = await getDocs(query(collection(school(), 'feeHeads'), orderBy('sortOrder')));
  return snap.docs.map((d) => ({ feeHeadId: d.id, ...(d.data() as Omit<FeeHead, 'feeHeadId'>) }));
}

/** The id is the head code — TUITION, EXAM, ADMISSION — so a receipt line
 *  stays readable years later without another lookup. */
export const feeHeadIdFor = (code: string) =>
  code.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');

export async function saveFeeHead(h: Omit<FeeHead, 'feeHeadId'> & { feeHeadId?: string }) {
  const feeHeadId = h.feeHeadId ?? feeHeadIdFor(h.headCode);
  const terms = h.frequency === 'EXAM'
    ? (typeof h.terms === 'number' && Number.isFinite(h.terms) && h.terms >= 0 ? Math.floor(h.terms) : 2)
    : null;
  await setDoc(
    doc(school(), 'feeHeads', feeHeadId),
    stamp({
      headCode: h.headCode.trim().toUpperCase(),
      headName: h.headName.trim(),
      frequency: h.frequency,
      terms,
      active: h.active,
      sortOrder: h.sortOrder,
    }),
    { merge: true },
  );
  return feeHeadId;
}

/** Deletes a fee head and all its class/session rate-card rows in one batch.
 *  Historical payment lines keep their own headName/amount snapshots intact. */
export async function deleteFeeHead(feeHeadId: string): Promise<number> {
  const rates = await getDocs(query(
    collection(school(), 'feeStructure'),
    where('feeHeadId', '==', feeHeadId),
  ));
  const docs = [doc(school(), 'feeHeads', feeHeadId), ...rates.docs.map((d) => d.ref)];
  for (let i = 0; i < docs.length; i += 400) {
    const batch = writeBatch(db);
    for (const ref of docs.slice(i, i + 400)) batch.delete(ref);
    await batch.commit();
  }
  return rates.size;
}

export async function listStructure(): Promise<StructureRow[]> {
  const snap = await getDocs(collection(school(), 'feeStructure'));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StructureRow, 'id'>) }));
}

/** Keyed by head + class + session, so one rate can exist per combination and
 *  saving the same one twice corrects it rather than adding a second. */
export const structureId = (feeHeadId: string, className: string, sessionYear: string) =>
  `${feeHeadId}_${className}_${sessionYear}`.replace(/\s+/g, '-');

/**
 * Finds the previous 4-digit session year to copy rate-card figures from:
 * prefers the most recent session strictly before `targetYear` that already has
 * rate-card entries, falling back to `targetYear - 1`.
 */
export function previousSessionYear(
  structure: readonly Pick<StructureRow, 'sessionYear'>[],
  targetYear: string,
): string {
  const clean = targetYear.trim();
  const targetNum = /^\d{4}$/.test(clean) ? Number(clean) : NaN;
  const available = [...new Set(structure.map((r) => r.sessionYear.trim()))]
    .filter((y) => /^\d{4}$/.test(y))
    .sort((a, b) => Number(b) - Number(a));
  if (Number.isFinite(targetNum)) {
    const prior = available.find((y) => Number(y) < targetNum);
    return prior ?? String(targetNum - 1);
  }
  return available[0] ?? '';
}

/**
 * Builds editable rate-input strings for `heads` in `(className, sourceYear)`,
 * falling back to empty strings when no rate existed in `sourceYear`.
 */
export function previousSessionAmounts(
  heads: readonly Pick<FeeHead, 'feeHeadId'>[],
  structure: readonly Pick<StructureRow, 'id' | 'amount'>[],
  className: string,
  sourceYear: string,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const h of heads) {
    const row = structure.find((r) => r.id === structureId(h.feeHeadId, className, sourceYear));
    out[h.feeHeadId] = row ? String(row.amount) : '';
  }
  return out;
}

export async function saveStructure(r: Omit<StructureRow, 'id'>) {
  const id = structureId(r.feeHeadId, r.className, r.sessionYear);
  await setDoc(
    doc(school(), 'feeStructure', id),
    stamp({
      feeHeadId: r.feeHeadId,
      className: r.className,
      sessionYear: r.sessionYear,
      amount: Number(r.amount) || 0,
    }),
    { merge: true },
  );
  return id;
}

// ---------------------------------------------------------------------------
// collecting

export type Collectable = {
  head: FeeHead;
  periodLabel: string;
  /** Session the charge belongs to; lets one collection span two years. */
  sessionYear?: string;
  /**
   * What THIS student is charged for this period: the card rate, less
   * whatever their privilege waives. The receipt line snapshots this figure,
   * so a rate change later never rewrites what was billed.
   */
  grossAmount: number;
  /** Per-unit rate when a single Collectable represents multiple units (e.g., imported absent days). */
  unitRate?: number;
  /**
   * Taken off the card rate by the student's privilege, for the screen to
   * show. It is NOT a discount: it never reaches a receipt as one, because a
   * waiver counted twice is a waiver that leaves nothing owing.
   */
  waived: number;
  paid: number;          // money already taken for this head + period
  discount: number;      // discount already allowed on it
};

/**
 * What is left to pay. A DISCOUNT SETTLES ITS SHARE: 500 billed, 100 allowed
 * and 400 taken leaves nothing owing. Treating the discount as unpaid left
 * every discounted month showing a residue for ever, which is how a dues list
 * turns into a list nobody believes.
 */
export const outstanding = (c: Collectable) =>
  Math.max(0, c.grossAmount - c.paid - c.discount);

/** Exams for one session, oldest/earliest first so fee rows read in year order. */
function sessionExams(exams: readonly Exam[], sessionYear: string): Exam[] {
  return exams
    .filter((e) => e.examYear === sessionYear)
    .sort((a, b) =>
      (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
      a.examId.localeCompare(b.examId));
}

export function resolveExamTerms(head: Pick<FeeHead, 'frequency' | 'terms'>, defaultTerms = 2): number {
  if (head.frequency !== 'EXAM') return 0;
  if (head.terms === 0) return 0;
  if (typeof head.terms === 'number' && Number.isFinite(head.terms) && head.terms > 0) {
    return Math.floor(head.terms);
  }
  return defaultTerms;
}

export function examTermCount(
  head: Pick<FeeHead, 'frequency' | 'terms'>,
  exams: readonly Exam[],
  sessionYear: string,
): number {
  const target = resolveExamTerms(head);
  return target === 0 ? sessionExams(exams, sessionYear).length : target;
}

/** Period labels billed for an EXAM fee head in `sessionYear`. Defaults to 2 terms
 *  (Half Yearly & Annual), preserving matching exam periodLabels when set up. */
export function examPeriodLabels(
  head: Pick<FeeHead, 'frequency' | 'terms'>,
  exams: readonly Exam[],
  sessionYear: string,
): string[] {
  const inSession = sessionExams(exams, sessionYear);
  const labelOf = (ex: Exam) => ex.periodLabel || periodLabelFor(ex.examName, ex.examYear);
  const target = resolveExamTerms(head);
  if (target === 0) return inSession.map(labelOf);

  if (target === 2) {
    const isTest = (e: Exam) => /test|mock|model/i.test(e.examName);
    const halfEx =
      inSession.find((e) => /half|mid|1st|first/i.test(e.examName))
      ?? inSession.find((e) => !isTest(e))
      ?? inSession[0];
    const annualEx =
      inSession.find((e) => e !== halfEx && /annual|final/i.test(e.examName))
      ?? inSession.find((e) => e !== halfEx && !isTest(e))
      ?? inSession.find((e) => e !== halfEx);
    return [
      halfEx ? labelOf(halfEx) : `HALF_YEARLY_EXAM-${sessionYear}`,
      annualEx ? labelOf(annualEx) : `ANNUAL_EXAM-${sessionYear}`,
    ];
  }

  if (target === 1) {
    return [inSession[0] ? labelOf(inSession[0]) : `TERM_1-${sessionYear}`];
  }

  const out = inSession.slice(0, target).map(labelOf);
  while (out.length < target) out.push(`TERM_${out.length + 1}-${sessionYear}`);
  return out;
}

/**
 * What this student could be asked to pay this session, with anything already
 * collected subtracted.
 *
 * MONTHLY heads are expected up to the current month only — billing a parent
 * in March for December is how a dues list loses its credibility. EXAM heads
 * follow the exams set up for the session (using each exam's periodLabel so
 * receipts and dues match); when no exams exist yet for the session, none are
 * predicted, and any extra exam fee can still be collected as an extra line.
 */
/**
 * Sorted unique dates (YYYY-MM-DD) in `sessionYear` where this student was
 * marked Absent ('A'). Uses the (studentId, date DESC) attendanceMarks index.
 */
export async function absentDatesForStudent(
  studentId: string,
  sessionYear: string,
): Promise<string[]> {
  if (!sessionYear) return [];
  const snap = await getDocs(query(
    collection(school(), 'attendanceMarks'),
    where('studentId', '==', studentId),
    where('date', '>=', `${sessionYear}-01-01`),
    where('date', '<=', `${sessionYear}-12-31`),
    orderBy('date', 'desc'),
  ));
  const dates = new Set<string>();
  for (const d of snap.docs) {
    const data = d.data() as { date?: string; status?: string };
    if (data.status === 'A' && data.date) dates.add(data.date);
  }
  return [...dates].sort();
}

/**
 * Counts distinct Absent ('A') days per (sessionYear -> studentId) across one
 * or more session years. Scopes by `classId` when provided so section views
 * use the existing (classId, date) index; otherwise uses a single-field date range.
 */
export async function absentCountsForSessions(
  sessions: readonly string[],
  classId?: string,
): Promise<Map<string, Map<string, number>>> {
  const validYears = [...new Set(sessions.filter((y) => /^\d{4}$/.test(y)))].sort();
  const out = new Map<string, Map<string, number>>();
  if (validYears.length === 0) return out;
  for (const y of validYears) out.set(y, new Map());

  const from = `${validYears[0]}-01-01`;
  const to = `${validYears[validYears.length - 1]}-12-31`;
  const base = collection(school(), 'attendanceMarks');
  const q = classId
    ? query(base, where('classId', '==', classId), where('date', '>=', from), where('date', '<=', to))
    : query(base, where('date', '>=', from), where('date', '<=', to));
  const snap = await getDocs(q);

  const seen = new Set<string>();
  for (const d of snap.docs) {
    const data = d.data() as { studentId?: string; date?: string; status?: string };
    if (data.status !== 'A' || !data.studentId || !data.date) continue;
    const yr = data.date.slice(0, 4);
    const byStudent = out.get(yr);
    if (!byStudent) continue;
    const key = `${data.studentId}|${data.date}`;
    if (seen.has(key)) continue;
    seen.add(key);
    byStudent.set(data.studentId, (byStudent.get(data.studentId) ?? 0) + 1);
  }
  return out;
}

async function readScholarshipPolicy(): Promise<ScholarshipPolicy> {
  try {
    const snap = await getDoc(doc(school(), 'settings', 'school'));
    return snap.exists() ? (snap.data() as ScholarshipPolicy) : null;
  } catch {
    return null;
  }
}

export async function collectablesFor(
  student: StudentDetail,
  sessionYear: string,
): Promise<Collectable[]> {
  const [heads, structure, settled, exams, policy] = await Promise.all([
    listFeeHeads(),
    listStructure(),
    settledByPeriod(student.studentId),
    listExams(),
    readScholarshipPolicy(),
  ]);
  const privilege = effectivePrivilege(student.privilege, student.gender, sessionYear, policy);

  const hasPerAbsence = heads.some(
    (h) =>
      h.active !== false &&
      h.frequency === 'PER_ABSENCE' &&
      structure.some(
        (r) => r.feeHeadId === h.feeHeadId && r.className === student.className && r.sessionYear === sessionYear && r.amount > 0,
      ),
  );
  const absentDates = hasPerAbsence
    ? await absentDatesForStudent(student.studentId, sessionYear)
    : [];

  const eligible = isFeeEligibleStudent(student) && isStudentEnrolledInSession(student, sessionYear);
  const fullMonthIndices = billableMonthIndices(sessionYear);
  const tuitionMonthIndices = billableMonthIndices(sessionYear, student.admissionDate);
  const out: Collectable[] = [];
  const already = (feeHeadId: string, periodLabel: string) =>
    settled.get(`${feeHeadId}|${periodLabel}`) ?? { paid: 0, discount: 0 };

  /**
   * One period of one head, charged at this student's own rate.
   *
   * A period their privilege wipes out entirely is NOT offered: there is
   * nothing to take, and a row of noughts only invites somebody to type into
   * it. It does still appear when money was taken against it before the
   * privilege was granted, so nothing already paid can vanish from the page.
   */
  const add = (head: FeeHead, periodLabel: string, cardRate: number, units = 1) => {
    const effectiveRate = eligible ? cardRate : 0;
    const waivedPerUnit = waiverOn(head.feeHeadId, effectiveRate, privilege);
    const chargePerUnit = Math.max(0, effectiveRate - waivedPerUnit);
    const charge = Math.round(chargePerUnit * units * 100) / 100;
    const waived = Math.round(waivedPerUnit * units * 100) / 100;
    const taken = already(head.feeHeadId, periodLabel);
    if (charge <= 0 && !taken.paid && !taken.discount) return;
    out.push({
      head,
      periodLabel,
      sessionYear,
      grossAmount: charge,
      ...(units !== 1 ? { unitRate: chargePerUnit } : {}),
      waived,
      ...taken,
    });
  };

  for (const head of heads.filter((h) => h.active !== false)) {
    const row = structure.find(
      (r) => r.feeHeadId === head.feeHeadId &&
             r.className === student.className &&
             r.sessionYear === sessionYear,
    );
    if (!row || !row.amount) continue;

    if (head.frequency === 'MONTHLY') {
      const indices = isTuitionHead(head) ? tuitionMonthIndices : fullMonthIndices;
      const billedMonths = new Set<string>();
      for (const m of indices) {
        const pl = monthPeriod(m, sessionYear);
        billedMonths.add(pl);
        add(head, pl, row.amount);
      }
      // Preserve any already-settled pre-admission months so past receipts stay visible.
      for (const [key, taken] of settled) {
        if (!key.startsWith(`${head.feeHeadId}|`)) continue;
        const pl = key.slice(head.feeHeadId.length + 1);
        if (!pl.endsWith(`-${sessionYear}`) || billedMonths.has(pl)) continue;
        if (!taken.paid && !taken.discount) continue;
        out.push({ head, periodLabel: pl, sessionYear, grossAmount: 0, waived: 0, ...taken });
      }
    } else if (head.frequency === 'ONE_TIME') {
      if (isHeadChargedToStudent(head, student)) {
        add(head, sessionPeriod(sessionYear), row.amount);
      } else {
        const pl = sessionPeriod(sessionYear);
        const taken = already(head.feeHeadId, pl);
        if (taken.paid > 0 || taken.discount > 0) {
          out.push({ head, periodLabel: pl, sessionYear, grossAmount: 0, waived: 0, ...taken });
        }
      }
    } else if (head.frequency === 'EXAM') {
      for (const pl of examPeriodLabels(head, exams, sessionYear)) {
        add(head, pl, row.amount);
      }
    } else if (head.frequency === 'PER_ABSENCE') {
      const usedPeriods = new Set<string>();
      const importedDays = Math.max(
        0,
        Math.floor(Number(student.importedAbsentDays?.[sessionYear]) || 0),
      );
      const importPeriod = absenceImportPeriod(sessionYear);
      const importTaken = already(head.feeHeadId, importPeriod);
      if (importedDays > 0 || importTaken.paid > 0 || importTaken.discount > 0) {
        usedPeriods.add(importPeriod);
        add(head, importPeriod, row.amount, importedDays);
      }
      for (const date of absentDates) {
        const pl = absencePeriod(date);
        usedPeriods.add(pl);
        add(head, pl, row.amount);
      }
      for (const [key, taken] of settled) {
        if (!key.startsWith(`${head.feeHeadId}|`)) continue;
        const pl = key.slice(head.feeHeadId.length + 1);
        if (usedPeriods.has(pl) || (!taken.paid && !taken.discount)) continue;
        out.push({ head, periodLabel: pl, sessionYear, grossAmount: 0, waived: 0, ...taken });
      }
    }
  }

  return out;
}

/**
 * What has already been settled for one student, per head+period — money taken
 * and discount allowed kept apart, because only one of them is income.
 */
export async function settledByPeriod(
  studentId: string,
): Promise<Map<string, { paid: number; discount: number }>> {
  const snap = await getDocs(query(
    collection(school(), 'payments'),
    where('studentId', '==', studentId),
  ));

  const sums = new Map<string, { paid: number; discount: number }>();
  for (const d of snap.docs) {
    const data = d.data() as Payment;
    const pendingPaid = pendingMarkPaidFor(d.id);
    if (data.status === 'UNPAID' && !pendingPaid) continue;
    for (const line of (data.lines ?? []) as PaymentLine[]) {
      const key = `${line.feeHeadId}|${line.periodLabel}`;
      const cur = sums.get(key) ?? { paid: 0, discount: 0 };
      if (data.status === 'UNPAID') {
        const disc = line.pendingDiscount !== undefined
          ? Number(line.pendingDiscount) || 0
          : Number(line.discountAmount) || 0;
        const paid = line.billedAmount !== undefined
          ? Number(line.billedAmount) || 0
          : (Number(line.amountPaid) || Math.max(0, (Number(line.grossAmount) || 0) - disc));
        cur.paid += paid;
        cur.discount += disc;
      } else {
        cur.paid += Number(line.amountPaid) || 0;
        cur.discount += Number(line.discountAmount) || 0;
      }
      sums.set(key, cur);
    }
  }
  for (const offline of offlinePaymentsForStudent(studentId)) {
    if (offline.status === 'UNPAID') continue;
    for (const line of offline.lines ?? []) {
      const key = `${line.feeHeadId}|${line.periodLabel}`;
      const cur = sums.get(key) ?? { paid: 0, discount: 0 };
      cur.paid += Number(line.amountPaid) || 0;
      cur.discount += Number(line.discountAmount) || 0;
      sums.set(key, cur);
    }
  }
  return sums;
}

/**
 * Takes the money. The receipt number and the receipt itself are written in
 * ONE transaction: if the counter cannot move, no receipt exists, and no two
 * receipts can ever carry the same number.
 *
 * The document id IS the receipt number, so a retry cannot produce a second
 * copy of the same receipt.
 */
export async function collectPayment(input: {
  student: StudentDetail;
  lines: PaymentLine[];
  method: string;
  paymentDate: string;
  remarks?: string;
  createdBy: string;
  status?: PaymentStatus;
}): Promise<string> {
  if (!input.lines.length) throw new Error('nothing to collect');
  const status: PaymentStatus = input.status === 'UNPAID' ? 'UNPAID' : 'PAID';
  if (!currentlyOnline()) {
    return enqueueCollectPayment({ ...input, status });
  }
  try {
    return await collectPaymentOnServer({ ...input, status });
  } catch (err) {
    if (isNetworkError(err)) {
      return enqueueCollectPayment({ ...input, status });
    }
    throw err;
  }
}

export async function collectPaymentOnServer(input: {
  student: StudentDetail;
  lines: PaymentLine[];
  method: string;
  paymentDate: string;
  remarks?: string;
  createdBy: string;
  status?: PaymentStatus;
}): Promise<string> {
  const billed = Math.round(
    input.lines.reduce((t, l) => t + (Number(l.amountPaid) || 0), 0) * 100,
  ) / 100;
  if (!input.lines.length) throw new Error('nothing to collect');

  const status: PaymentStatus = input.status === 'UNPAID' ? 'UNPAID' : 'PAID';
  const storedLines: PaymentLine[] =
    status === 'UNPAID'
      ? input.lines.map((l) => ({
          feeHeadId: l.feeHeadId,
          headName: l.headName,
          sessionYear: l.sessionYear,
          periodLabel: l.periodLabel,
          grossAmount: Number(l.grossAmount) || 0,
          discountAmount: 0,
          amountPaid: 0,
          billedAmount: Number(l.amountPaid) || 0,
          pendingDiscount: Number(l.discountAmount) || 0,
        }))
      : input.lines;

  const counterRef = doc(school(), 'counters', 'receipts');

  return runTransaction(db, async (tx) => {
    const counter = await tx.get(counterRef);
    const next = counter.exists() ? (counter.data().next as number) : 1;
    const receiptNo = `RCPT-${String(next).padStart(6, '0')}`;

    const payment: Payment = {
      receiptNo,
      studentId: input.student.studentId,
      studentName: input.student.fullName,
      classLabel: formatClassLabel(input.student.className, input.student.section),
      rollNo: input.student.rollNo,
      paymentDate: input.paymentDate,
      totalAmount: status === 'UNPAID' ? 0 : billed,
      method: input.method,
      remarks: input.remarks?.trim() || undefined,
      lines: storedLines,
      createdBy: input.createdBy,
      status,
      ...(status === 'UNPAID' ? { billedTotal: billed } : {}),
    };

    tx.set(doc(school(), 'payments', receiptNo), {
      ...payment,
      ...(payment.remarks ? {} : { remarks: null }),
      // Which sessions this receipt pays for, denormalised so dues can be
      // answered with ONE query. Without it the only handle is paymentDate,
      // and a fee for next session paid in advance in December would be
      // counted against the wrong year.
      sessionYears: [...new Set(input.lines.map((l) => l.sessionYear))],
      createdAt: serverTimestamp(),
    });
    tx.set(counterRef, { next: next + 1 }, { merge: true });

    return receiptNo;
  });
}

function applySettledPayment(
  cur: Payment,
  input: { method: string; paymentDate: string; remarks?: string },
): Payment {
  const settledLines: PaymentLine[] = (cur.lines ?? []).map((l) => {
    const disc = l.pendingDiscount !== undefined
      ? Number(l.pendingDiscount) || 0
      : Number(l.discountAmount) || 0;
    const paid = l.billedAmount !== undefined
      ? Number(l.billedAmount) || 0
      : (Number(l.amountPaid) || Math.max(0, (Number(l.grossAmount) || 0) - disc));
    return {
      feeHeadId: l.feeHeadId,
      headName: l.headName,
      sessionYear: l.sessionYear,
      periodLabel: l.periodLabel,
      grossAmount: Number(l.grossAmount) || 0,
      discountAmount: disc,
      amountPaid: paid,
    };
  });

  const totalAmount = Math.round(
    settledLines.reduce((t, l) => t + l.amountPaid, 0) * 100,
  ) / 100;
  const remarks = input.remarks?.trim() || cur.remarks || undefined;

  return {
    ...cur,
    status: 'PAID',
    totalAmount,
    method: input.method,
    paymentDate: input.paymentDate,
    remarks,
    lines: settledLines,
  };
}

/** Collects / marks an UNPAID challan as PAID in a single transaction. */
export async function markReceiptPaid(input: {
  receiptNo: string;
  method: string;
  paymentDate: string;
  remarks?: string;
  paidBy: string;
}): Promise<Payment> {
  if (input.receiptNo.startsWith('OFFLINE-')) {
    const updated = markOfflineChallanPaid(input);
    if (!updated) throw new Error('Receipt not found');
    return updated;
  }
  if (!currentlyOnline()) {
    const cached = await getPayment(input.receiptNo);
    if (!cached) throw new Error('Receipt not found');
    if (cached.status !== 'UNPAID') throw new Error('Receipt is already paid');
    enqueueMarkReceiptPaid(input);
    return applySettledPayment(cached, input);
  }
  try {
    return await markReceiptPaidOnServer(input);
  } catch (err) {
    if (isNetworkError(err)) {
      const cached = await getPayment(input.receiptNo);
      if (!cached) throw err;
      if (cached.status !== 'UNPAID') throw new Error('Receipt is already paid');
      enqueueMarkReceiptPaid(input);
      return applySettledPayment(cached, input);
    }
    throw err;
  }
}

export async function markReceiptPaidOnServer(input: {
  receiptNo: string;
  method: string;
  paymentDate: string;
  remarks?: string;
  paidBy: string;
}): Promise<Payment> {
  const ref = doc(school(), 'payments', input.receiptNo);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Receipt not found');
    const cur = snap.data() as Payment;
    if (cur.status !== 'UNPAID') throw new Error('Receipt is already paid');

    const settled = applySettledPayment(cur, input);

    tx.update(ref, {
      status: 'PAID',
      totalAmount: settled.totalAmount,
      method: settled.method,
      paymentDate: settled.paymentDate,
      remarks: settled.remarks ?? null,
      lines: settled.lines,
      paidAt: serverTimestamp(),
      paidBy: input.paidBy,
    });

    return settled;
  });
}

/** Deletes a fee receipt/challan document. */
export async function deletePayment(receiptNo: string): Promise<void> {
  if (receiptNo.startsWith('OFFLINE-')) {
    removeOfflineOp(receiptNo);
    return;
  }
  await awaitQueuedWrite(deleteDoc(doc(school(), 'payments', receiptNo)));
}

// ---------------------------------------------------------------------------
// reading back

export async function getPayment(receiptNo: string): Promise<Payment | null> {
  if (receiptNo.startsWith('OFFLINE-')) {
    return getOfflinePaymentPreview(receiptNo);
  }
  const snap = await getDoc(doc(school(), 'payments', receiptNo));
  if (!snap.exists()) return null;
  const payment = snap.data() as Payment;
  const pendingPaid = pendingMarkPaidFor(receiptNo);
  if (pendingPaid && payment.status === 'UNPAID') {
    return applySettledPayment(payment, pendingPaid);
  }
  return payment;
}

export async function paymentsBetween(from: string, to: string): Promise<Payment[]> {
  const snap = await getDocs(query(
    collection(school(), 'payments'),
    where('paymentDate', '>=', from),
    where('paymentDate', '<=', to),
    orderBy('paymentDate', 'desc'),
  ));
  return snap.docs.map((d) => d.data() as Payment);
}

export async function paymentsFor(studentId: string): Promise<Payment[]> {
  const snap = await getDocs(query(
    collection(school(), 'payments'),
    where('studentId', '==', studentId),
  ));
  const server = snap.docs.map((d) => {
    const p = d.data() as Payment;
    const pendingPaid = pendingMarkPaidFor(p.receiptNo);
    return pendingPaid && p.status === 'UNPAID' ? applySettledPayment(p, pendingPaid) : p;
  });
  return [...offlinePaymentsForStudent(studentId), ...server]
    .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
}

export async function paymentsForSession(sessionYear: string): Promise<Payment[]> {
  const snap = await getDocs(query(
    collection(school(), 'payments'),
    where('sessionYears', 'array-contains', sessionYear),
  ));
  return snap.docs.map((d) => d.data() as Payment);
}

export async function listAllPayments(): Promise<Payment[]> {
  const snap = await getDocs(collection(school(), 'payments'));
  return snap.docs.map((d) => d.data() as Payment);
}

export type Dues = {
  student: StudentDetail;
  expected: number;
  paid: number;        // money taken
  discount: number;    // allowed, and therefore not owed
  due: number;
};

/**
 * Dues for a whole section in THREE queries, not three per student: the rate
 * card and every receipt for the session are fetched once and matched up in
 * memory. A page that costs one read per student is the kind that quietly
 * becomes unusable at 400 students.
 *
 * Expected follows the same rule as the collect screen — monthly heads up to
 * the current month only, exam heads never predicted — so the two screens can
 * never disagree about what a parent owes.
 */
export async function duesFor(
  students: StudentDetail[],
  sessionYear: string,
): Promise<Dues[]> {
  const [heads, structure, payments, exams, policy] = await Promise.all([
    listFeeHeads(),
    listStructure(),
    paymentsForSession(sessionYear),
    listExams(),
    readScholarshipPolicy(),
  ]);

  const activeHeads = heads.filter((h) => h.active !== false);
  const classIds = [...new Set(students.map((s) => s.classId).filter(Boolean))];
  const hasPerAbsence = activeHeads.some((h) => h.frequency === 'PER_ABSENCE');
  const absentCounts = hasPerAbsence
    ? (await absentCountsForSessions([sessionYear], classIds.length === 1 ? classIds[0] : undefined))
        .get(sessionYear) ?? new Map<string, number>()
    : new Map<string, number>();

  const perStudent = new Map<string, { paid: number; discount: number }>();
  for (const p of payments) {
    if (p.status === 'UNPAID') continue;
    for (const l of p.lines ?? []) {
      if (l.sessionYear !== sessionYear) continue;
      const cur = perStudent.get(p.studentId) ?? { paid: 0, discount: 0 };
      cur.paid += Number(l.amountPaid) || 0;
      cur.discount += Number(l.discountAmount) || 0;
      perStudent.set(p.studentId, cur);
    }
  }

  const fullMonths = monthsCountedFor(sessionYear);

  return students.map((student) => {
    const { paid, discount } = perStudent.get(student.studentId) ?? { paid: 0, discount: 0 };
    if (!isFeeEligibleStudent(student) || !isStudentEnrolledInSession(student, sessionYear)) {
      return { student, expected: 0, paid, discount, due: 0 };
    }
    const tuitionMonths = monthsCountedFor(sessionYear, student.admissionDate);
    const absentDays = totalAbsentDaysFor(
      student,
      sessionYear,
      absentCounts.get(student.studentId) ?? 0,
    );
    let expected = 0;
    for (const head of activeHeads) {
      if (!isHeadChargedToStudent(head, student)) continue;
      const row = structure.find(
        (r) => r.feeHeadId === head.feeHeadId &&
               r.className === student.className &&
               r.sessionYear === sessionYear,
      );
      if (!row?.amount) continue;
      // The student's OWN rate: a privilege is a standing change to what they
      // are charged, so it belongs in the expectation, not in the allowances.
      const privilege = effectivePrivilege(student.privilege, student.gender, sessionYear, policy);
      const rate = netRate(head.feeHeadId, row.amount, privilege);
      if (head.frequency === 'MONTHLY') {
        expected += rate * (isTuitionHead(head) ? tuitionMonths : fullMonths);
      } else if (head.frequency === 'ONE_TIME') expected += rate;
      else if (head.frequency === 'EXAM') expected += rate * examTermCount(head, exams, sessionYear);
      else if (head.frequency === 'PER_ABSENCE') expected += rate * absentDays;
    }

    // A discount is not a debt: it reduces what is owed, exactly as it does
    // on the collect screen, so the two can never disagree.
    return { student, expected, paid, discount, due: Math.max(0, expected - paid - discount) };
  });
}

/** One day's takings, broken down by fee head — the Daily Collection report. */
export function breakdown(payments: Payment[]) {
  const byHead = new Map<string, { headName: string; amount: number }>();
  const byMethod = new Map<string, number>();
  let total = 0;
  let paidReceipts = 0;
  let unpaidCount = 0;

  for (const p of payments) {
    if (p.status === 'UNPAID') {
      unpaidCount += 1;
      continue;
    }
    paidReceipts += 1;
    byMethod.set(p.method, (byMethod.get(p.method) ?? 0) + p.totalAmount);
    total += p.totalAmount;
    for (const l of p.lines ?? []) {
      const cur = byHead.get(l.feeHeadId) ?? { headName: l.headName, amount: 0 };
      cur.amount += Number(l.amountPaid) || 0;
      byHead.set(l.feeHeadId, cur);
    }
  }

  return {
    total,
    receipts: paidReceipts,
    unpaidCount,
    byHead: [...byHead.entries()].map(([feeHeadId, v]) => ({ feeHeadId, ...v }))
      .sort((a, b) => b.amount - a.amount),
    byMethod: [...byMethod.entries()].map(([method, amount]) => ({ method, amount })),
  };
}

// ---------------------------------------------------------------------------
// one student's fee position, for the student page

export type StudentFees = {
  receipts: Payment[] | null;   // null = not allowed to see them
  expected: number | null;      // null = the rate card is not readable
  paid: number;
  discount: number;
  due: number | null;
};

/**
 * Deliberately tolerant about denials, because three different people open
 * this: an accounts user sees everything; a teacher may read neither receipts
 * nor the rate card; a GUARDIAN may read their own child's receipts but NOT
 * the fee heads, so they can be shown what was paid but never a computed due.
 * Each part is fetched separately and a refusal just means that part is null.
 */
// ---------------------------------------------------------------------------
// one student's fees, head by head -- what a parent is shown

export type FeeLine = {
  feeHeadId: string;
  headName: string;
  frequency: Frequency | null;   // null = the head is gone from the rate card
  /** Per period for THIS student: the class rate less any privilege waiver.
   *  null = no rate is set for the class. */
  rate: number | null;
  periods: number;               // how many periods are counted so far
  charged: number;
  /** Taken off the class rate across those periods by the privilege. */
  waived: number;
  paid: number;
  discount: number;
  balance: number;
};

export type FeeStatement = {
  sessionYear: string;
  lines: FeeLine[];
  charged: number;
  /** What the privilege took off the bill this session, over every line. */
  waived: number;
  paid: number;
  discount: number;
  outstanding: number;
};

/**
 * What this student owes and has paid, head by head.
 *
 * Three rules carried from the dues screen, because a parent and the office
 * must never be shown different arithmetic:
 *
 *   1. A MONTHLY fee is counted up to the month the school has reached, never
 *      to the end of the year. Nobody owes December in August.
 *   2. A ONE-TIME fee is counted once.
 *   3. An EXAM fee is counted once per exam set up for the session (0 when no
 *      exams are set up yet for that session).
 *
 * A head that has payments but no rate for this class still gets a line — an
 * exam fee, or a head since removed from the card — so every taka a parent has
 * handed over is accounted for somewhere. The balance of such a line is 0:
 * money paid against nothing owed is not a debt.
 *
 * Outstanding is the sum of the line balances, not charged minus paid: paying
 * two months of tuition in advance does not settle an unpaid admission fee,
 * and showing it as though it did would tell a parent they owe nothing.
 */
export function feeStatement(
  heads: FeeHead[],
  structure: StructureRow[],
  receipts: Payment[],
  className: string,
  sessionYear: string,
  monthsCounted: number,
  /** The student's standing arrangement. Required, not defaulted: a caller
   *  that forgets it would bill a free place the full rate. */
  privilege: string | null | undefined,
  /** Number of exams set up in `sessionYear`. */
  examCount = 0,
  /** Number of absent days marked 'A' for this student in `sessionYear`. */
  absenceCount = 0,
  /** Default terms for EXAM heads whose `terms` is unset (used by live pages). */
  defaultExamTerms?: number,
  /** Tuition months counted from admissionDate (when different from full session months). */
  tuitionMonths?: number,
  /** False skips ADMISSION charge for continuing students. */
  newAdmission?: boolean,
  /** False marks Irregular / Left on TC students with ৳0 expected charges. */
  feeEligible = true,
): FeeStatement {
  const paidByHead = new Map<string, { headName: string; paid: number; discount: number }>();
  for (const p of receipts) {
    if (p.status === 'UNPAID') continue;
    for (const l of p.lines ?? []) {
      if (l.sessionYear !== sessionYear) continue;
      const at = paidByHead.get(l.feeHeadId) ?? { headName: l.headName, paid: 0, discount: 0 };
      at.paid += Number(l.amountPaid) || 0;
      at.discount += Number(l.discountAmount) || 0;
      paidByHead.set(l.feeHeadId, at);
    }
  }

  const lines: FeeLine[] = [];

  for (const head of heads.filter((h) => h.active !== false)) {
    const row = structure.find(
      (r) => r.feeHeadId === head.feeHeadId &&
             r.className === className &&
             r.sessionYear === sessionYear,
    );
    const money = paidByHead.get(head.feeHeadId);
    paidByHead.delete(head.feeHeadId);
    if (!row?.amount && !money) continue;   // not charged to this class, nothing paid

    const cardRate = feeEligible && isHeadChargedToStudent(head, { newAdmission })
      ? (row?.amount ?? null)
      : null;
    const rate = cardRate === null ? null : netRate(head.feeHeadId, cardRate, privilege);
    const examTerms = head.terms === 0
      ? examCount
      : typeof head.terms === 'number' && head.terms > 0
        ? head.terms
        : (defaultExamTerms ?? examCount);
    const monthlyPeriods = isTuitionHead(head)
      ? (tuitionMonths ?? monthsCounted)
      : monthsCounted;
    const periods = rate === null ? 0
      : head.frequency === 'MONTHLY' ? monthlyPeriods
      : head.frequency === 'ONE_TIME' ? 1
      : head.frequency === 'EXAM' ? examTerms
      : absenceCount;
    const charged = rate === null ? 0 : rate * periods;
    const waived = cardRate === null ? 0 : (cardRate - (rate ?? 0)) * periods;
    const paid = money?.paid ?? 0;
    const discount = money?.discount ?? 0;

    lines.push({
      feeHeadId: head.feeHeadId,
      headName: head.headName,
      frequency: head.frequency,
      rate,
      periods,
      charged,
      waived,
      paid,
      discount,
      balance: Math.max(0, charged - paid - discount),
    });
  }

  // whatever was paid against a head that is no longer on the card
  for (const [feeHeadId, money] of paidByHead) {
    lines.push({
      feeHeadId,
      headName: money.headName || feeHeadId,
      frequency: null,
      rate: null,
      periods: 0,
      charged: 0,
      waived: 0,
      paid: money.paid,
      discount: money.discount,
      balance: 0,
    });
  }

  return {
    sessionYear,
    lines,
    charged: lines.reduce((t, l) => t + l.charged, 0),
    waived: lines.reduce((t, l) => t + l.waived, 0),
    paid: lines.reduce((t, l) => t + l.paid, 0),
    discount: lines.reduce((t, l) => t + l.discount, 0),
    outstanding: lines.reduce((t, l) => t + l.balance, 0),
  };
}

/** The months of the session counted so far (from admission month if admitted this year). */
export const monthsCountedFor = (
  sessionYear: string,
  admissionDate?: string | null,
) => billableMonthIndices(sessionYear, admissionDate).length;

/** The rate card and the receipts a fees report is built from. */
export async function feeReport(
  student: StudentDetail,
  sessionYear: string,
): Promise<{ statement: FeeStatement; receipts: Payment[] } | null> {
  try {
    const [heads, structure, receipts, exams, policy] = await Promise.all([
      listFeeHeads(),
      listStructure(),
      paymentsFor(student.studentId),
      listExams(),
      readScholarshipPolicy(),
    ]);
    const markedAbs = heads.some((h) => h.active !== false && h.frequency === 'PER_ABSENCE')
      ? (await absentDatesForStudent(student.studentId, sessionYear)).length
      : 0;
    const absenceCount = totalAbsentDaysFor(student, sessionYear, markedAbs);
    const privilege = effectivePrivilege(student.privilege, student.gender, sessionYear, policy);
    return {
      statement: feeStatement(
        heads, structure, receipts, student.className, sessionYear,
        monthsCountedFor(sessionYear), privilege,
        sessionExams(exams, sessionYear).length,
        absenceCount,
        2,
        monthsCountedFor(sessionYear, student.admissionDate),
        student.newAdmission,
        isFeeEligibleStudent(student),
      ),
      receipts,
    };
  } catch {
    return null;   // a teacher may read none of this; the page says so
  }
}

export async function studentFees(
  student: StudentDetail,
  sessionYear: string,
): Promise<StudentFees> {
  const receipts = await paymentsFor(student.studentId).catch(() => null);

  // The same arithmetic as the fees report, from the same function: the
  // student page and a parent's statement must never disagree.
  let expected: number | null = null;
  try {
    const [heads, structure, exams, policy] = await Promise.all([
      listFeeHeads(), listStructure(), listExams(), readScholarshipPolicy(),
    ]);
    const markedAbs = heads.some((h) => h.active !== false && h.frequency === 'PER_ABSENCE')
      ? (await absentDatesForStudent(student.studentId, sessionYear).catch(() => [])).length
      : 0;
    const absenceCount = totalAbsentDaysFor(student, sessionYear, markedAbs);
    const privilege = effectivePrivilege(student.privilege, student.gender, sessionYear, policy);
    expected = feeStatement(
      heads, structure, receipts ?? [], student.className, sessionYear,
      monthsCountedFor(sessionYear), privilege,
      sessionExams(exams, sessionYear).length,
      absenceCount,
      2,
      monthsCountedFor(sessionYear, student.admissionDate),
      student.newAdmission,
      isFeeEligibleStudent(student),
    ).charged;
  } catch {
    expected = null;
  }

  let paid = 0;
  let discount = 0;
  for (const p of receipts ?? []) {
    if (p.status === 'UNPAID') continue;
    for (const l of p.lines ?? []) {
      if (l.sessionYear !== sessionYear) continue;
      paid += Number(l.amountPaid) || 0;
      discount += Number(l.discountAmount) || 0;
    }
  }

  return {
    receipts,
    expected,
    paid,
    discount,
    due: expected === null ? null : Math.max(0, expected - paid - discount),
  };
}
