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
import { totalAbsentDaysFor } from './fees';
import type { StudentDetail } from './people';
import { netRate } from './privileges';

const round2 = (n: number) => Math.round(n * 100) / 100;

export type StudentStatusFilter = 'ALL' | 'COLLECTED' | 'DUE' | 'CLEAR';
export type StudentSortOrder = 'roll' | 'collected-desc' | 'due-desc' | 'name';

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
  expected: number;
  collected: number;
  discount: number;
  due: number;
};

export type StudentFeeReport = {
  rows: StudentFeeRow[];
  totalStudents: number;
  paidStudents: number;
  owingStudents: number;
  totalReceipts: number;
  totalExpected: number;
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

/**
 * Computes Student-Wise Fee Collection totals (expected net of privileges,
 * period-filtered collections/discounts, true remaining due, and pending unpaid
 * challans) reconciling directly with Category-Wise Fee Collection totals.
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
  const activeHeads = heads.filter((h) => h.active !== false);

  const sessions = sessionsForExpected(structure, filters.sessionYear);
  const expectedByStudent = new Map<string, number>();

  for (const st of students) {
    if (st.status !== 'A' || !matchesStudentScope(st, filters)) continue;
    let expected = 0;
    for (const sess of sessions) {
      const months = monthsCountedForSession(sess, st.admissionDate);
      const examCount = examCountForSession(exams, sess);
      const absentDays = totalAbsentDaysFor(st, sess, absencesBySession?.get(sess)?.get(st.studentId) ?? 0);
      for (const h of activeHeads) {
        const row = structure.find(
          (r) =>
            r.feeHeadId === h.feeHeadId &&
            r.className === st.className &&
            r.sessionYear === sess,
        );
        if (!row || !row.amount) continue;
        const rate = netRate(h.feeHeadId, row.amount, st.privilege);
        expected += rate * headExpectedMultiplier(h, months, examCount, absentDays);
      }
    }
    expectedByStudent.set(st.studentId, round2(expected));
  }

  const allSettledByStudent = new Map<string, number>();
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

    let settled = 0;
    for (const l of p.lines ?? []) {
      if (filters.sessionYear && l.sessionYear !== filters.sessionYear) continue;
      settled += (Number(l.amountPaid) || 0) + (Number(l.discountAmount) || 0);
    }
    if (settled > 0) {
      allSettledByStudent.set(p.studentId, (allSettledByStudent.get(p.studentId) ?? 0) + settled);
    }
  }

  const collectedByStudent = new Map<string, number>();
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

    let paidForFilter = 0;
    let discForFilter = 0;
    let lineMatched = false;
    for (const l of p.lines ?? []) {
      if (filters.sessionYear && l.sessionYear !== filters.sessionYear) continue;
      lineMatched = true;
      paidForFilter += Number(l.amountPaid) || 0;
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

    collectedByStudent.set(p.studentId, (collectedByStudent.get(p.studentId) ?? 0) + paidForFilter);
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
      mMap.set(p.method, (mMap.get(p.method) ?? 0) + paidForFilter);
      methodAmountsByStudent.set(p.studentId, mMap);
    }
  }

  const includedIds = new Set<string>([
    ...expectedByStudent.keys(),
    ...collectedByStudent.keys(),
    ...unpaidCountByStudent.keys(),
  ]);

  const rawRows: StudentFeeRow[] = [];
  for (const studentId of includedIds) {
    const stu = studentMap.get(studentId);
    const fb = paymentFallbackMeta.get(studentId);
    const classId = stu?.classId ?? '';
    const expected = round2(expectedByStudent.get(studentId) ?? 0);
    const settled = round2(allSettledByStudent.get(studentId) ?? 0);
    const collected = round2(collectedByStudent.get(studentId) ?? 0);
    const discount = round2(discountByStudent.get(studentId) ?? 0);
    const due = round2(Math.max(0, expected - settled));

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
      expected,
      collected,
      discount,
      due,
    });
  }

  const needle = filters.query.trim().toLowerCase();
  const filteredRows = rawRows.filter((r) => {
    if (filters.status === 'COLLECTED' && r.collected <= 0) return false;
    if (filters.status === 'DUE' && r.due <= 0) return false;
    if (filters.status === 'CLEAR' && r.due > 0) return false;
    if (needle) {
      const hay = `${r.rollNo} ${r.fullName} ${r.className} ${r.section} ${r.studentId}`.toLowerCase();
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
    totalExpected: round2(rows.reduce((t, r) => t + r.expected, 0)),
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
    'Class',
    'Section',
    'Privilege',
    'Receipts',
    'Last Paid',
    'Methods',
    'Expected (BDT)',
    'Collected (BDT)',
    'Discount (BDT)',
    'Due (BDT)',
  ];
  const lines = [
    header.map(csvCell).join(','),
    ...report.rows.map((r) =>
      [
        r.rollNo || '',
        r.fullName,
        r.className,
        r.section,
        r.privilege,
        r.receiptCount,
        r.lastPaymentDate,
        r.methods.join(' / '),
        r.expected.toFixed(2),
        r.collected.toFixed(2),
        r.discount.toFixed(2),
        r.due.toFixed(2),
      ].map(csvCell).join(','),
    ),
    [
      '',
      `Grand Total (${report.totalStudents} students)`,
      '',
      '',
      '',
      report.totalReceipts,
      '',
      '',
      report.totalExpected.toFixed(2),
      report.totalCollected.toFixed(2),
      report.totalDiscount.toFixed(2),
      report.totalDue.toFixed(2),
    ].map(csvCell).join(','),
  ];
  return lines.join('\r\n');
}
