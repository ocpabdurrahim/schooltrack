import type { SchoolClass } from './attendance';
import {
  type MethodSummary,
  buildMethodSummary,
  csvCell,
  examCountForSession,
  headExpectedMultiplier,
  monthsCountedForSession,
  sessionsForExpected,
} from './categoryreport';
import type { Exam } from './exams';
import type { FeeHead, Payment, StructureRow } from './fees';
import { isHeadChargedToStudent, totalAbsentDaysFor } from './fees';
import type { StudentDetail } from './people';
import { netRate } from './privileges';

const round2 = (n: number) => Math.round(n * 100) / 100;

export type StudentStatusFilter = 'ALL' | 'COLLECTED' | 'DUE' | 'CLEAR';
export type StudentSortOrder = 'roll' | 'collected-desc' | 'due-desc' | 'name';
export type StudentLedgerStatus = 'Settled' | 'Partial' | 'Unpaid';

export type StudentReportFilters = {
  sessionYear: string;
  className: string;
  classId: string;
  method: string;
  fromDate: string;
  toDate: string;
  status: StudentStatusFilter;
  query: string;
  sortBy: StudentSortOrder;
};

export type StudentFeeRow = {
  studentId: string;
  rollNo: number;
  fullName: string;
  classId: string;
  className: string;
  section: string;
  classSortOrder: number;
  privilege: string;
  receiptCount: number;
  unpaidCount: number;
  lastPaymentDate: string;
  methods: string[];
  baseExpected: number;
  fineExpected: number;
  expected: number;
  basePaid: number;
  baseDue: number;
  finePaid: number;
  fineDue: number;
  collected: number;
  discount: number;
  due: number;
  feeStatus: StudentLedgerStatus;
};

export type StudentFeeReport = {
  rows: StudentFeeRow[];
  totalStudents: number;
  paidStudents: number;
  owingStudents: number;
  totalReceipts: number;
  totalBaseExpected: number;
  totalFineExpected: number;
  totalExpected: number;
  totalBasePaid: number;
  totalBaseDue: number;
  totalFinePaid: number;
  totalFineDue: number;
  totalCollected: number;
  totalDiscount: number;
  totalDue: number;
  byMethod: MethodSummary[];
};

function matchesStudentScope(
  s: Pick<StudentDetail, 'className' | 'classId'>,
  filters: Pick<StudentReportFilters, 'className' | 'classId'>,
): boolean {
  return (
    (!filters.className || s.className === filters.className) &&
    (!filters.classId || s.classId === filters.classId)
  );
}

function isFineFeeHead(feeHeadId: string, head: FeeHead | undefined): boolean {
  if (head?.frequency === 'PER_ABSENCE') return true;
  const id = (feeHeadId || '').toUpperCase();
  const code = (head?.headCode || '').toUpperCase();
  return id === 'ABSENCE_FINE' || id === 'FINE' || code === 'ABSENCE FINE' || code === 'FINE';
}

/**
 * Computes Student-Wise Fee Collection & Dues ledger (Base vs Fine breakdown,
 * discounts, pending challans, and status) reconciling directly with Category-Wise
 * Fee Collection totals.
 */
export function buildStudentFeeReport(input: {
  classes?: readonly Pick<SchoolClass, 'classId' | 'className' | 'section' | 'sortOrder'>[];
  heads: readonly FeeHead[];
  structure: readonly StructureRow[];
  exams: readonly Exam[];
  students: readonly StudentDetail[];
  payments: readonly Payment[];
  absencesBySession?: ReadonlyMap<string, ReadonlyMap<string, number>>;
  filters: StudentReportFilters;
}): StudentFeeReport {
  const { classes = [], heads, structure, exams, students, payments, absencesBySession, filters } = input;
  const classOrderMap = new Map(classes.map((c) => [c.classId, c.sortOrder]));
  const studentMap = new Map(students.map((s) => [s.studentId, s]));
  const headMap = new Map(heads.map((h) => [h.feeHeadId, h]));
  const activeHeads = heads.filter((h) => h.active !== false);

  const sessions = sessionsForExpected(structure, filters.sessionYear);
  const baseExpectedByStudent = new Map<string, number>();
  const fineExpectedByStudent = new Map<string, number>();

  for (const st of students) {
    if (st.status !== 'A' || !matchesStudentScope(st, filters)) continue;
    let baseExpected = 0;
    let fineExpected = 0;
    for (const sess of sessions) {
      const months = monthsCountedForSession(sess);
      const tuitionMonths = monthsCountedForSession(sess, st.admissionDate);
      const examCount = examCountForSession(exams, sess);
      const absentDays = totalAbsentDaysFor(st, sess, absencesBySession?.get(sess)?.get(st.studentId) ?? 0);
      for (const h of activeHeads) {
        if (!isHeadChargedToStudent(h, st)) continue;
        const row = structure.find(
          (r) =>
            r.feeHeadId === h.feeHeadId &&
            r.className === st.className &&
            r.sessionYear === sess,
        );
        if (!row || !row.amount) continue;
        const rate = netRate(h.feeHeadId, row.amount, st.privilege);
        const add = rate * headExpectedMultiplier(h, months, examCount, absentDays, tuitionMonths);
        if (isFineFeeHead(h.feeHeadId, h)) fineExpected += add;
        else baseExpected += add;
      }
    }
    baseExpectedByStudent.set(st.studentId, round2(baseExpected));
    fineExpectedByStudent.set(st.studentId, round2(fineExpected));
  }

  const allSettledBaseByStudent = new Map<string, number>();
  const allSettledFineByStudent = new Map<string, number>();
  const unpaidCountByStudent = new Map<string, number>();
  for (const p of payments) {
    const stu = studentMap.get(p.studentId);
    const matchesScope = stu
      ? matchesStudentScope(stu, filters)
      : (!filters.className && !filters.classId);
    if (!matchesScope) continue;

    if (p.status === 'UNPAID') {
      const hasSess = !filters.sessionYear || (p.lines ?? []).some((l) => l.sessionYear === filters.sessionYear);
      if (hasSess) {
        unpaidCountByStudent.set(p.studentId, (unpaidCountByStudent.get(p.studentId) ?? 0) + 1);
      }
      continue;
    }

    let baseSettled = 0;
    let fineSettled = 0;
    for (const l of p.lines ?? []) {
      if (filters.sessionYear && l.sessionYear !== filters.sessionYear) continue;
      const settled = (Number(l.amountPaid) || 0) + (Number(l.discountAmount) || 0);
      if (isFineFeeHead(l.feeHeadId, headMap.get(l.feeHeadId))) fineSettled += settled;
      else baseSettled += settled;
    }
    if (baseSettled > 0) {
      allSettledBaseByStudent.set(
        p.studentId,
        (allSettledBaseByStudent.get(p.studentId) ?? 0) + baseSettled,
      );
    }
    if (fineSettled > 0) {
      allSettledFineByStudent.set(
        p.studentId,
        (allSettledFineByStudent.get(p.studentId) ?? 0) + fineSettled,
      );
    }
  }

  const basePaidByStudent = new Map<string, number>();
  const finePaidByStudent = new Map<string, number>();
  const discountByStudent = new Map<string, number>();
  const receiptsByStudent = new Map<string, Set<string>>();
  const lastDateByStudent = new Map<string, string>();
  const methodsByStudent = new Map<string, Set<string>>();
  const methodAmountsByStudent = new Map<string, Map<string, number>>();
  const paymentFallbackMeta = new Map<string, { studentId: string; fullName: string; rollNo: number; classLabel: string }>();

  for (const p of payments) {
    if (p.status === 'UNPAID') continue;
    if (filters.method && p.method !== filters.method) continue;
    if (filters.fromDate && p.paymentDate < filters.fromDate) continue;
    if (filters.toDate && p.paymentDate > filters.toDate) continue;

    const stu = studentMap.get(p.studentId);
    const matchesScope = stu
      ? matchesStudentScope(stu, filters)
      : (!filters.className && !filters.classId);
    if (!matchesScope) continue;

    let baseForFilter = 0;
    let fineForFilter = 0;
    let discForFilter = 0;
    let lineMatched = false;
    for (const l of p.lines ?? []) {
      if (filters.sessionYear && l.sessionYear !== filters.sessionYear) continue;
      lineMatched = true;
      const paid = Number(l.amountPaid) || 0;
      if (isFineFeeHead(l.feeHeadId, headMap.get(l.feeHeadId))) fineForFilter += paid;
      else baseForFilter += paid;
      discForFilter += Number(l.discountAmount) || 0;
    }
    if (!lineMatched) continue;

    if (!stu && !paymentFallbackMeta.has(p.studentId)) {
      paymentFallbackMeta.set(p.studentId, {
        studentId: p.studentId,
        fullName: p.studentName || p.studentId,
        rollNo: p.rollNo ?? 0,
        classLabel: p.classLabel || '',
      });
    }

    const totalForFilter = baseForFilter + fineForFilter;
    basePaidByStudent.set(p.studentId, (basePaidByStudent.get(p.studentId) ?? 0) + baseForFilter);
    finePaidByStudent.set(p.studentId, (finePaidByStudent.get(p.studentId) ?? 0) + fineForFilter);
    discountByStudent.set(p.studentId, (discountByStudent.get(p.studentId) ?? 0) + discForFilter);

    const rSet = receiptsByStudent.get(p.studentId) ?? new Set<string>();
    rSet.add(p.receiptNo);
    receiptsByStudent.set(p.studentId, rSet);

    const prevDate = lastDateByStudent.get(p.studentId) ?? '';
    if (p.paymentDate > prevDate) lastDateByStudent.set(p.studentId, p.paymentDate);

    if (p.method) {
      const mSet = methodsByStudent.get(p.studentId) ?? new Set<string>();
      mSet.add(p.method);
      methodsByStudent.set(p.studentId, mSet);

      const mMap = methodAmountsByStudent.get(p.studentId) ?? new Map<string, number>();
      mMap.set(p.method, (mMap.get(p.method) ?? 0) + totalForFilter);
      methodAmountsByStudent.set(p.studentId, mMap);
    }
  }

  const includedIds = new Set<string>([
    ...baseExpectedByStudent.keys(),
    ...fineExpectedByStudent.keys(),
    ...basePaidByStudent.keys(),
    ...finePaidByStudent.keys(),
    ...unpaidCountByStudent.keys(),
  ]);

  const rawRows: StudentFeeRow[] = [];
  for (const studentId of includedIds) {
    const stu = studentMap.get(studentId);
    const fb = paymentFallbackMeta.get(studentId);
    const classId = stu?.classId ?? '';
    const baseExpected = round2(baseExpectedByStudent.get(studentId) ?? 0);
    const fineExpected = round2(fineExpectedByStudent.get(studentId) ?? 0);
    const expected = round2(baseExpected + fineExpected);

    const settledBase = round2(allSettledBaseByStudent.get(studentId) ?? 0);
    const settledFine = round2(allSettledFineByStudent.get(studentId) ?? 0);
    const basePaid = round2(basePaidByStudent.get(studentId) ?? 0);
    const finePaid = round2(finePaidByStudent.get(studentId) ?? 0);
    const collected = round2(basePaid + finePaid);
    const discount = round2(discountByStudent.get(studentId) ?? 0);

    const baseDue = round2(Math.max(0, baseExpected - settledBase));
    const fineDue = round2(Math.max(0, fineExpected - settledFine));
    const due = round2(baseDue + fineDue);
    const feeStatus: StudentLedgerStatus = due <= 0
      ? 'Settled'
      : (settledBase + settledFine > 0 || collected > 0)
        ? 'Partial'
        : 'Unpaid';

    rawRows.push({
      studentId,
      rollNo: stu?.rollNo ?? fb?.rollNo ?? 0,
      fullName: stu?.fullName ?? fb?.fullName ?? studentId,
      classId,
      className: stu?.className ?? fb?.classLabel ?? '',
      section: stu?.section ?? '',
      classSortOrder: classOrderMap.get(classId) ?? 999,
      privilege: stu?.privilege || 'Regular',
      receiptCount: receiptsByStudent.get(studentId)?.size ?? 0,
      unpaidCount: unpaidCountByStudent.get(studentId) ?? 0,
      lastPaymentDate: lastDateByStudent.get(studentId) ?? '',
      methods: [...(methodsByStudent.get(studentId) ?? [])],
      baseExpected,
      fineExpected,
      expected,
      basePaid,
      baseDue,
      finePaid,
      fineDue,
      collected,
      discount,
      due,
      feeStatus,
    });
  }

  const needle = filters.query.trim().toLowerCase();
  const filteredRows = rawRows.filter((r) => {
    if (filters.status === 'COLLECTED' && r.collected <= 0) return false;
    if (filters.status === 'DUE' && r.due <= 0) return false;
    if (filters.status === 'CLEAR' && r.due > 0) return false;
    if (needle) {
      const hay = `${r.rollNo} ${r.fullName} ${r.privilege} ${r.className} ${r.section} ${r.studentId}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });

  const rollCompare = (a: StudentFeeRow, b: StudentFeeRow) =>
    a.classSortOrder - b.classSortOrder ||
    a.className.localeCompare(b.className) ||
    a.section.localeCompare(b.section) ||
    a.rollNo - b.rollNo ||
    a.fullName.localeCompare(b.fullName);

  const rows = [...filteredRows].sort((a, b) => {
    if (filters.sortBy === 'collected-desc') return b.collected - a.collected || rollCompare(a, b);
    if (filters.sortBy === 'due-desc') return b.due - a.due || rollCompare(a, b);
    if (filters.sortBy === 'name') return a.fullName.localeCompare(b.fullName) || rollCompare(a, b);
    return rollCompare(a, b);
  });

  const matchedReceipts = new Set<string>();
  const combinedMethods = new Map<string, number>();
  for (const r of rows) {
    for (const rc of receiptsByStudent.get(r.studentId) ?? []) matchedReceipts.add(rc);
    for (const [m, amt] of methodAmountsByStudent.get(r.studentId) ?? []) {
      combinedMethods.set(m, (combinedMethods.get(m) ?? 0) + amt);
    }
  }

  return {
    rows,
    totalStudents: rows.length,
    paidStudents: rows.filter((r) => r.collected > 0).length,
    owingStudents: rows.filter((r) => r.due > 0).length,
    totalReceipts: matchedReceipts.size,
    totalBaseExpected: round2(rows.reduce((t, r) => t + r.baseExpected, 0)),
    totalFineExpected: round2(rows.reduce((t, r) => t + r.fineExpected, 0)),
    totalExpected: round2(rows.reduce((t, r) => t + r.expected, 0)),
    totalBasePaid: round2(rows.reduce((t, r) => t + r.basePaid, 0)),
    totalBaseDue: round2(rows.reduce((t, r) => t + r.baseDue, 0)),
    totalFinePaid: round2(rows.reduce((t, r) => t + r.finePaid, 0)),
    totalFineDue: round2(rows.reduce((t, r) => t + r.fineDue, 0)),
    totalCollected: round2(rows.reduce((t, r) => t + r.collected, 0)),
    totalDiscount: round2(rows.reduce((t, r) => t + r.discount, 0)),
    totalDue: round2(rows.reduce((t, r) => t + r.due, 0)),
    byMethod: buildMethodSummary(combinedMethods),
  };
}

export function studentFeeReportCsv(report: StudentFeeReport): string {
  const header = [
    'Roll',
    'Student Name',
    'Category',
    'Base Fee',
    'Fine',
    'Total Payable',
    'Base Paid',
    'Base Due',
    'Fine Paid',
    'Fine Due',
    'Total Paid',
    'Total Due',
    'Status',
  ];
  const lines = [
    header.map(csvCell).join(','),
    ...report.rows.map((r) =>
      [
        r.rollNo || '',
        r.fullName,
        r.privilege,
        r.baseExpected.toFixed(2),
        r.fineExpected.toFixed(2),
        r.expected.toFixed(2),
        r.basePaid.toFixed(2),
        r.baseDue.toFixed(2),
        r.finePaid.toFixed(2),
        r.fineDue.toFixed(2),
        r.collected.toFixed(2),
        r.due.toFixed(2),
        r.feeStatus,
      ].map(csvCell).join(','),
    ),
    [
      '',
      `Grand Total (${report.totalStudents} students)`,
      '',
      report.totalBaseExpected.toFixed(2),
      report.totalFineExpected.toFixed(2),
      report.totalExpected.toFixed(2),
      report.totalBasePaid.toFixed(2),
      report.totalBaseDue.toFixed(2),
      report.totalFinePaid.toFixed(2),
      report.totalFineDue.toFixed(2),
      report.totalCollected.toFixed(2),
      report.totalDue.toFixed(2),
      '',
    ].map(csvCell).join(','),
  ];
  return lines.join('\r\n');
}
