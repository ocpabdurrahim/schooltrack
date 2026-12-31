import type { Exam } from './exams';
import {
  type FeeHead,
  type Payment,
  type StructureRow,
  currentYear,
  isHeadChargedToStudent,
  isStudentEnrolledInSession,
  isTuitionHead,
  monthsCountedFor,
  totalAbsentDaysFor,
} from './fees';
import type { StudentDetail } from './people';
import { type ScholarshipPolicy, effectivePrivilege, netRate } from './privileges';
import { isFeeEligibleStudent } from './studentstatus';

const round2 = (n: number) => Math.round(n * 100) / 100;

export type CategoryReportFilters = {
  sessionYear: string;
  className: string;
  classId: string;
  method: string;
  fromDate: string;
  toDate: string;
};

export type CategoryRow = {
  feeHeadId: string;
  headName: string;
  frequencyLabel: string;
  isTuition: boolean;
  sortOrder: number;
  receiptCount: number;
  expected: number;
  collected: number;
  discount: number;
  due: number;
  sharePercent: number;
};

export type HeadHighlight = {
  expected: number;
  collected: number;
  discount: number;
  due: number;
};

export type FeeReportHighlights = {
  base: HeadHighlight;
  fine: HeadHighlight;
  exam: HeadHighlight;
  tuition: HeadHighlight;
  collectionPercent: number;
};

export type MethodSummary = { method: string; amount: number };

export type CategoryReport = {
  rows: CategoryRow[];
  totalReceipts: number;
  totalExpected: number;
  totalCollected: number;
  inactiveCollected: number;
  totalDiscount: number;
  totalDue: number;
  highlights: FeeReportHighlights;
  byMethod: MethodSummary[];
};

const METHODS_ORDER = ['Cash', 'bKash', 'Nagad', 'Bank', 'Card'];

export function isFineFeeHead(
  feeHeadId: string,
  head?: Pick<FeeHead, 'headCode' | 'frequency'>,
): boolean {
  if (head?.frequency === 'PER_ABSENCE') return true;
  const id = (feeHeadId || '').toUpperCase();
  const code = (head?.headCode || '').trim().toUpperCase();
  return id === 'ABSENCE_FINE' || id === 'FINE' || code === 'ABSENCE FINE' || code === 'FINE';
}

export function isExamFeeHead(
  feeHeadId: string,
  head?: Pick<FeeHead, 'headCode' | 'frequency'>,
): boolean {
  if (head?.frequency === 'EXAM') return true;
  const id = (feeHeadId || '').toUpperCase();
  const code = (head?.headCode || '').trim().toUpperCase();
  return id === 'EXAM' || code === 'EXAM';
}

export function summarizeHighlights(
  rows: readonly Pick<CategoryRow, 'feeHeadId' | 'isTuition' | 'expected' | 'collected' | 'discount' | 'due'>[],
  heads: readonly FeeHead[],
): FeeReportHighlights {
  const headMap = new Map(heads.map((h) => [h.feeHeadId, h]));
  const sumWhere = (
    pred: (r: Pick<CategoryRow, 'feeHeadId' | 'isTuition'>, h: FeeHead | undefined) => boolean,
  ): HeadHighlight => {
    let expected = 0;
    let collected = 0;
    let discount = 0;
    let due = 0;
    for (const r of rows) {
      if (!pred(r, headMap.get(r.feeHeadId))) continue;
      expected += r.expected;
      collected += r.collected;
      discount += r.discount;
      due += r.due;
    }
    return {
      expected: round2(expected),
      collected: round2(collected),
      discount: round2(discount),
      due: round2(due),
    };
  };

  const base = sumWhere((r, h) => !isFineFeeHead(r.feeHeadId, h));
  const fine = sumWhere((r, h) => isFineFeeHead(r.feeHeadId, h));
  const exam = sumWhere((r, h) => isExamFeeHead(r.feeHeadId, h));
  const tuition = sumWhere((r) => r.isTuition);
  const totalExp = round2(base.expected + fine.expected);
  const totalCol = round2(base.collected + fine.collected);
  const collectionPercent = totalExp > 0 ? Math.round((totalCol / totalExp) * 1000) / 10 : 0;
  return { base, fine, exam, tuition, collectionPercent };
}

export function freqText(head: FeeHead | undefined): string {
  if (!head) return 'Custom / Other';
  if (head.frequency === 'MONTHLY') return 'Monthly (12x/year)';
  if (head.frequency === 'EXAM') {
    if (head.terms === 0) return 'Per Exam (Auto)';
    const n = typeof head.terms === 'number' && head.terms > 0 ? head.terms : 2;
    return `Per Term (${n}x/year)`;
  }
  if (head.frequency === 'PER_ABSENCE') return 'Per Absence Day';
  return 'Annual / One-Time';
}

export function headExpectedMultiplier(
  head: Pick<FeeHead, 'feeHeadId' | 'headCode' | 'frequency' | 'terms'>,
  months: number,
  examCount: number,
  absentDays: number,
  tuitionMonths?: number,
): number {
  if (head.frequency === 'MONTHLY') {
    return isTuitionHead(head) ? (tuitionMonths ?? months) : months;
  }
  if (head.frequency === 'EXAM') {
    if (head.terms === 0) return examCount;
    if (typeof head.terms === 'number' && head.terms > 0) return head.terms;
    return 2;
  }
  if (head.frequency === 'PER_ABSENCE') return absentDays;
  return 1;
}

export function examCountForSession(exams: readonly Exam[], sessionYear: string): number {
  return exams.filter((e) => e.examYear === sessionYear).length;
}

export function monthsCountedForSession(
  sessionYear: string,
  admissionDate?: string | null,
): number {
  return monthsCountedFor(sessionYear, admissionDate);
}

export function sessionsForExpected(structure: readonly StructureRow[], sessionYear: string): string[] {
  return sessionYear
    ? [sessionYear]
    : [...new Set([
        ...structure.map((r) => r.sessionYear),
        currentYear(),
      ])].filter(Boolean);
}

/**
 * Computes the Category-Wise Fee Collection breakdown from fee heads, rate cards,
 * exams, scoped active students, and recorded payments.
 */
export function buildCategoryReport(input: {
  heads: readonly FeeHead[];
  structure: readonly StructureRow[];
  exams: readonly Exam[];
  students: readonly StudentDetail[];
  payments: readonly Payment[];
  absencesBySession?: ReadonlyMap<string, ReadonlyMap<string, number>>;
  settings?: ScholarshipPolicy;
  filters: CategoryReportFilters;
}): CategoryReport {
  const { heads, structure, exams, students, payments, absencesBySession, settings, filters } = input;
  const activeStudents = students.filter(isFeeEligibleStudent);
  const scopedStudents = activeStudents.filter(
    (s) =>
      (!filters.className || s.className === filters.className) &&
      (!filters.classId || s.classId === filters.classId),
  );
  const scopedAllIds = new Set(
    students
      .filter(
        (s) =>
          (!filters.className || s.className === filters.className) &&
          (!filters.classId || s.classId === filters.classId),
      )
      .map((s) => s.studentId),
  );

  const scopedEligibleIds = new Set(scopedStudents.map((s) => s.studentId));
  const eligibleAllIds = new Set(activeStudents.map((s) => s.studentId));

  // Target session(s) for expected charges
  const sessions = sessionsForExpected(structure, filters.sessionYear);

  const expectedByHead = new Map<string, number>();
  for (const sess of sessions) {
    const months = monthsCountedForSession(sess);
    const examCount = examCountForSession(exams, sess);
    const absForSess = absencesBySession?.get(sess);
    for (const st of scopedStudents) {
      if (!isStudentEnrolledInSession(st, sess)) continue;
      const tuitionMonths = monthsCountedForSession(sess, st.admissionDate);
      const absentDays = totalAbsentDaysFor(st, sess, absForSess?.get(st.studentId) ?? 0);
      for (const h of heads.filter((x) => x.active !== false)) {
        if (!isHeadChargedToStudent(h, st)) continue;
        const row = structure.find(
          (r) =>
            r.feeHeadId === h.feeHeadId &&
            r.className === st.className &&
            r.sessionYear === sess,
        );
        if (!row || !row.amount) continue;
        const priv = effectivePrivilege(st.privilege, st.gender, sess, settings);
        const rate = netRate(h.feeHeadId, row.amount, priv);
        const add = rate * headExpectedMultiplier(h, months, examCount, absentDays, tuitionMonths);
        expectedByHead.set(
          h.feeHeadId,
          (expectedByHead.get(h.feeHeadId) ?? 0) + add,
        );
      }
    }
  }

  // Track settled amounts ONLY for fee-eligible (Running) students so historical
  // payments by Irregular / Left on TC students never offset Running students' dues.
  const allSettledByHead = new Map<string, number>();
  for (const p of payments) {
    if (p.status === 'UNPAID') continue;
    const inScope = (filters.className || filters.classId)
      ? scopedEligibleIds.has(p.studentId)
      : eligibleAllIds.has(p.studentId);
    if (!inScope) continue;
    for (const l of p.lines ?? []) {
      if (filters.sessionYear && l.sessionYear !== filters.sessionYear) continue;
      const settled = (Number(l.amountPaid) || 0) + (Number(l.discountAmount) || 0);
      allSettledByHead.set(l.feeHeadId, (allSettledByHead.get(l.feeHeadId) ?? 0) + settled);
    }
  }

  // Filter payments for collected metrics (includes Irregular / Left historical payments)
  const filteredPayments = payments.filter((p) => {
    if (p.status === 'UNPAID') return false;
    if ((filters.className || filters.classId) && !scopedAllIds.has(p.studentId)) {
      return false;
    }
    if (filters.method && p.method !== filters.method) return false;
    if (filters.fromDate && p.paymentDate < filters.fromDate) return false;
    if (filters.toDate && p.paymentDate > filters.toDate) return false;
    return true;
  });

  const collectedByHead = new Map<string, number>();
  const discountByHead = new Map<string, number>();
  const receiptsByHead = new Map<string, Set<string>>();
  const headNamesFromLines = new Map<string, string>();
  const byMethodMap = new Map<string, number>();
  const matchedReceiptIds = new Set<string>();
  const studentMap = new Map(students.map((s) => [s.studentId, s]));
  let inactiveCollected = 0;

  for (const p of filteredPayments) {
    let receiptMatched = false;
    const stu = studentMap.get(p.studentId);
    const isInactive = stu !== undefined && !isFeeEligibleStudent(stu);
    for (const l of p.lines ?? []) {
      if (filters.sessionYear && l.sessionYear !== filters.sessionYear) continue;
      receiptMatched = true;
      const paid = Number(l.amountPaid) || 0;
      const disc = Number(l.discountAmount) || 0;
      if (isInactive) inactiveCollected += paid;
      collectedByHead.set(l.feeHeadId, (collectedByHead.get(l.feeHeadId) ?? 0) + paid);
      discountByHead.set(l.feeHeadId, (discountByHead.get(l.feeHeadId) ?? 0) + disc);
      headNamesFromLines.set(l.feeHeadId, l.headName);

      const rSet = receiptsByHead.get(l.feeHeadId) ?? new Set<string>();
      rSet.add(p.receiptNo);
      receiptsByHead.set(l.feeHeadId, rSet);

      byMethodMap.set(p.method, (byMethodMap.get(p.method) ?? 0) + paid);
    }
    if (receiptMatched) matchedReceiptIds.add(p.receiptNo);
  }

  const headMap = new Map(heads.map((h) => [h.feeHeadId, h]));
  const allHeadIds = new Set<string>([
    ...heads.filter((h) => h.active !== false).map((h) => h.feeHeadId),
    ...collectedByHead.keys(),
    ...expectedByHead.keys(),
  ]);

  const rawRows: Omit<CategoryRow, 'sharePercent'>[] = [];
  for (const id of allHeadIds) {
    const head = headMap.get(id);
    const expected = round2(expectedByHead.get(id) ?? 0);
    const collected = round2(collectedByHead.get(id) ?? 0);
    const discount = round2(discountByHead.get(id) ?? 0);
    const settled = round2(allSettledByHead.get(id) ?? 0);
    const due = round2(Math.max(0, expected - settled));
    const receiptCount = receiptsByHead.get(id)?.size ?? 0;

    rawRows.push({
      feeHeadId: id,
      headName: head?.headName ?? headNamesFromLines.get(id) ?? id,
      frequencyLabel: freqText(head),
      isTuition: id === 'TUITION' || (head?.headCode ?? '').toUpperCase() === 'TUITION',
      sortOrder: head?.sortOrder ?? 999,
      receiptCount,
      expected,
      collected,
      discount,
      due,
    });
  }

  const totalCollected = round2(rawRows.reduce((t, r) => t + r.collected, 0));
  const totalExpected = round2(rawRows.reduce((t, r) => t + r.expected, 0));
  const totalDiscount = round2(rawRows.reduce((t, r) => t + r.discount, 0));
  const totalDue = round2(rawRows.reduce((t, r) => t + r.due, 0));

  const rows: CategoryRow[] = rawRows
    .map((r) => ({
      ...r,
      sharePercent: totalCollected > 0
        ? Math.round((r.collected / totalCollected) * 1000) / 10
        : 0,
    }))
    .sort((a, b) =>
      b.collected - a.collected ||
      a.sortOrder - b.sortOrder ||
      a.headName.localeCompare(b.headName));

  return {
    rows,
    totalReceipts: matchedReceiptIds.size,
    totalExpected,
    totalCollected,
    inactiveCollected: round2(inactiveCollected),
    totalDiscount,
    totalDue,
    highlights: summarizeHighlights(rows, heads),
    byMethod: buildMethodSummary(byMethodMap),
  };
}

export function buildMethodSummary(byMethodMap: ReadonlyMap<string, number>): MethodSummary[] {
  const seenMethods = new Set<string>([...METHODS_ORDER, ...byMethodMap.keys()]);
  return [...seenMethods]
    .filter((m) => METHODS_ORDER.includes(m) || (byMethodMap.get(m) ?? 0) > 0)
    .map((method) => ({
      method,
      amount: round2(byMethodMap.get(method) ?? 0),
    }));
}

export function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function categoryReportCsv(report: CategoryReport): string {
  const header = ['Fee Category', 'Frequency', 'Receipts', 'Expected (BDT)', 'Collected (BDT)', 'Discount (BDT)', 'Due (BDT)', 'Share (%)'];
  const lines = [
    header.map(csvCell).join(','),
    ...report.rows.map((r) =>
      [
        r.headName,
        r.frequencyLabel,
        r.receiptCount,
        r.expected.toFixed(2),
        r.collected.toFixed(2),
        r.discount.toFixed(2),
        r.due.toFixed(2),
        `${r.sharePercent.toFixed(1)}%`,
      ].map(csvCell).join(','),
    ),
    [
      'Grand Total',
      '',
      report.totalReceipts,
      report.totalExpected.toFixed(2),
      report.totalCollected.toFixed(2),
      report.totalDiscount.toFixed(2),
      report.totalDue.toFixed(2),
      report.totalCollected > 0 ? '100.0%' : '0.0%',
    ].map(csvCell).join(','),
  ];
  return lines.join('\r\n');
}
