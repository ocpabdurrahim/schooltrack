import type { SchoolClass } from './attendance';
import {
  type CategoryRow,
  type FeeReportHighlights,
  type MethodSummary,
  buildMethodSummary,
  csvCell,
  examCountForSession,
  freqText,
  headExpectedMultiplier,
  isFineFeeHead,
  monthsCountedForSession,
  sessionsForExpected,
  summarizeHighlights,
} from './categoryreport';
import type { Exam } from './exams';
import type { FeeHead, Payment, StructureRow } from './fees';
import { isHeadChargedToStudent, isStudentEnrolledInSession, totalAbsentDaysFor } from './fees';
import type { StudentDetail } from './people';
import {
  PRIVILEGES,
  type ScholarshipPolicy,
  effectivePrivilege,
  netRate,
} from './privileges';
import { type StudentEnrollmentStatus, isFeeEligibleStudent, normalStudentStatus } from './studentstatus';

const round2 = (n: number) => Math.round(n * 100) / 100;

export type StudentStatusFilter = 'ALL' | 'COLLECTED' | 'DUE' | 'CLEAR' | 'INACTIVE_PAID';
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
  enrollmentStatus: StudentEnrollmentStatus;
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

export type StudentCategorySummaryRow = {
  category: string;
  studentCount: number;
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
};

export type StudentFeeReport = {
  rows: StudentFeeRow[];
  totalStudents: number;
  paidStudents: number;
  owingStudents: number;
  settledStudents: number;
  partialStudents: number;
  unpaidStudents: number;
  inactivePaidStudents: number;
  inactivePaidAmount: number;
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
  highlights: FeeReportHighlights;
  feeCategorySummary: CategoryRow[];
  studentCategorySummary: StudentCategorySummaryRow[];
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

function addNestedAmount(
  outer: Map<string, Map<string, number>>,
  outerKey: string,
  innerKey: string,
  delta: number,
) {
  if (!delta) return;
  let inner = outer.get(outerKey);
  if (!inner) {
    inner = new Map<string, number>();
    outer.set(outerKey, inner);
  }
  inner.set(innerKey, (inner.get(innerKey) ?? 0) + delta);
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
  settings?: (ScholarshipPolicy & { sessionLabel?: string }) | null;
  filters: StudentReportFilters;
}): StudentFeeReport {
  const { classes = [], heads, structure, exams, students, payments, absencesBySession, settings, filters } = input;
  const classOrderMap = new Map(classes.map((c) => [c.classId, c.sortOrder]));
  const studentMap = new Map(students.map((s) => [s.studentId, s]));
  const headMap = new Map(heads.map((h) => [h.feeHeadId, h]));
  const activeHeads = heads.filter((h) => h.active !== false);

  const sessions = sessionsForExpected(structure, filters.sessionYear);
  const baseExpectedByStudent = new Map<string, number>();
  const fineExpectedByStudent = new Map<string, number>();
  const expectedByStudentHead = new Map<string, Map<string, number>>();

  for (const st of students) {
    if (!isFeeEligibleStudent(st) || !matchesStudentScope(st, filters)) continue;
    let baseExpected = 0;
    let fineExpected = 0;
    for (const sess of sessions) {
      if (!isStudentEnrolledInSession(st, sess)) continue;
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
        const priv = effectivePrivilege(st.privilege, st.gender, sess, settings);
        const rate = netRate(h.feeHeadId, row.amount, priv);
        const add = rate * headExpectedMultiplier(h, months, examCount, absentDays, tuitionMonths);
        addNestedAmount(expectedByStudentHead, st.studentId, h.feeHeadId, add);
        if (isFineFeeHead(h.feeHeadId, h)) fineExpected += add;
        else baseExpected += add;
      }
    }
    baseExpectedByStudent.set(st.studentId, round2(baseExpected));
    fineExpectedByStudent.set(st.studentId, round2(fineExpected));
  }

  const allSettledBaseByStudent = new Map<string, number>();
  const allSettledFineByStudent = new Map<string, number>();
  const allSettledByStudentHead = new Map<string, Map<string, number>>();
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
      addNestedAmount(allSettledByStudentHead, p.studentId, l.feeHeadId, settled);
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
  const paidByStudentHead = new Map<string, Map<string, number>>();
  const discByStudentHead = new Map<string, Map<string, number>>();
  const receiptsByStudentHead = new Map<string, Map<string, Set<string>>>();
  const headNamesFromLines = new Map<string, string>();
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
      const disc = Number(l.discountAmount) || 0;
      addNestedAmount(paidByStudentHead, p.studentId, l.feeHeadId, paid);
      addNestedAmount(discByStudentHead, p.studentId, l.feeHeadId, disc);
      if (l.headName) headNamesFromLines.set(l.feeHeadId, l.headName);

      let stuHeadRc = receiptsByStudentHead.get(p.studentId);
      if (!stuHeadRc) {
        stuHeadRc = new Map<string, Set<string>>();
        receiptsByStudentHead.set(p.studentId, stuHeadRc);
      }
      let rcSet = stuHeadRc.get(l.feeHeadId);
      if (!rcSet) {
        rcSet = new Set<string>();
        stuHeadRc.set(l.feeHeadId, rcSet);
      }
      rcSet.add(p.receiptNo);

      if (isFineFeeHead(l.feeHeadId, headMap.get(l.feeHeadId))) fineForFilter += paid;
      else baseForFilter += paid;
      discForFilter += disc;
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
      privilege: effectivePrivilege(
        stu?.privilege,
        stu?.gender,
        filters.sessionYear || settings?.sessionLabel || '',
        settings,
      ),
      enrollmentStatus: stu ? normalStudentStatus(stu) : 'Running',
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
    if (filters.status === 'INACTIVE_PAID' && !(r.enrollmentStatus !== 'Running' && r.collected > 0)) return false;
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
  const expByHead = new Map<string, number>();
  const dueByHead = new Map<string, number>();
  const paidByHead = new Map<string, number>();
  const discByHead = new Map<string, number>();
  const rcByHead = new Map<string, Set<string>>();
  const byStudentCategory = new Map<string, StudentCategorySummaryRow>();

  for (const r of rows) {
    for (const rc of receiptsByStudent.get(r.studentId) ?? []) matchedReceipts.add(rc);
    for (const [m, amt] of methodAmountsByStudent.get(r.studentId) ?? []) {
      combinedMethods.set(m, (combinedMethods.get(m) ?? 0) + amt);
    }
    const stuExpMap = expectedByStudentHead.get(r.studentId);
    const stuSettledMap = allSettledByStudentHead.get(r.studentId);
    if (stuExpMap) {
      for (const [hid, v] of stuExpMap) {
        expByHead.set(hid, (expByHead.get(hid) ?? 0) + v);
        const sDue = Math.max(0, v - (stuSettledMap?.get(hid) ?? 0));
        dueByHead.set(hid, (dueByHead.get(hid) ?? 0) + sDue);
      }
    }
    for (const [hid, v] of paidByStudentHead.get(r.studentId) ?? []) {
      paidByHead.set(hid, (paidByHead.get(hid) ?? 0) + v);
    }
    for (const [hid, v] of discByStudentHead.get(r.studentId) ?? []) {
      discByHead.set(hid, (discByHead.get(hid) ?? 0) + v);
    }
    for (const [hid, rSet] of receiptsByStudentHead.get(r.studentId) ?? []) {
      let target = rcByHead.get(hid);
      if (!target) {
        target = new Set<string>();
        rcByHead.set(hid, target);
      }
      for (const rc of rSet) target.add(rc);
    }

    const cat = byStudentCategory.get(r.privilege) ?? {
      category: r.privilege,
      studentCount: 0,
      baseExpected: 0,
      fineExpected: 0,
      expected: 0,
      basePaid: 0,
      baseDue: 0,
      finePaid: 0,
      fineDue: 0,
      collected: 0,
      discount: 0,
      due: 0,
    };
    cat.studentCount += 1;
    cat.baseExpected = round2(cat.baseExpected + r.baseExpected);
    cat.fineExpected = round2(cat.fineExpected + r.fineExpected);
    cat.expected = round2(cat.expected + r.expected);
    cat.basePaid = round2(cat.basePaid + r.basePaid);
    cat.baseDue = round2(cat.baseDue + r.baseDue);
    cat.finePaid = round2(cat.finePaid + r.finePaid);
    cat.fineDue = round2(cat.fineDue + r.fineDue);
    cat.collected = round2(cat.collected + r.collected);
    cat.discount = round2(cat.discount + r.discount);
    cat.due = round2(cat.due + r.due);
    byStudentCategory.set(r.privilege, cat);
  }

  const allHeadIds = new Set<string>([
    ...activeHeads.map((h) => h.feeHeadId),
    ...expByHead.keys(),
    ...paidByHead.keys(),
  ]);
  const totalCollected = round2(rows.reduce((t, r) => t + r.collected, 0));
  const rawFeeCategoryRows: CategoryRow[] = [];
  for (const id of allHeadIds) {
    const head = headMap.get(id);
    const expected = round2(expByHead.get(id) ?? 0);
    const collected = round2(paidByHead.get(id) ?? 0);
    const discount = round2(discByHead.get(id) ?? 0);
    const due = round2(dueByHead.get(id) ?? 0);
    const receiptCount = rcByHead.get(id)?.size ?? 0;
    if (expected === 0 && collected === 0 && due === 0 && receiptCount === 0) continue;
    rawFeeCategoryRows.push({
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
      sharePercent: totalCollected > 0
        ? Math.round((collected / totalCollected) * 1000) / 10
        : 0,
    });
  }
  const feeCategorySummary = rawFeeCategoryRows.sort((a, b) =>
    a.sortOrder - b.sortOrder ||
    b.expected - a.expected ||
    a.headName.localeCompare(b.headName));

  const studentCategorySummary = [...byStudentCategory.values()].sort((a, b) => {
    const ai = PRIVILEGES.indexOf(a.category);
    const bi = PRIVILEGES.indexOf(b.category);
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1;
    if (bi !== -1) return 1;
    return a.category.localeCompare(b.category);
  });

  const highlights = summarizeHighlights(feeCategorySummary, heads);

  const inactivePaidRows = rows.filter((r) => r.enrollmentStatus !== 'Running' && r.collected > 0);

  return {
    rows,
    totalStudents: rows.length,
    paidStudents: rows.filter((r) => r.collected > 0).length,
    owingStudents: rows.filter((r) => r.due > 0).length,
    settledStudents: rows.filter((r) => r.feeStatus === 'Settled').length,
    partialStudents: rows.filter((r) => r.feeStatus === 'Partial').length,
    unpaidStudents: rows.filter((r) => r.feeStatus === 'Unpaid').length,
    inactivePaidStudents: inactivePaidRows.length,
    inactivePaidAmount: round2(inactivePaidRows.reduce((t, r) => t + r.collected, 0)),
    totalReceipts: matchedReceipts.size,
    totalBaseExpected: round2(rows.reduce((t, r) => t + r.baseExpected, 0)),
    totalFineExpected: round2(rows.reduce((t, r) => t + r.fineExpected, 0)),
    totalExpected: round2(rows.reduce((t, r) => t + r.expected, 0)),
    totalBasePaid: round2(rows.reduce((t, r) => t + r.basePaid, 0)),
    totalBaseDue: round2(rows.reduce((t, r) => t + r.baseDue, 0)),
    totalFinePaid: round2(rows.reduce((t, r) => t + r.finePaid, 0)),
    totalFineDue: round2(rows.reduce((t, r) => t + r.fineDue, 0)),
    totalCollected,
    totalDiscount: round2(rows.reduce((t, r) => t + r.discount, 0)),
    totalDue: round2(rows.reduce((t, r) => t + r.due, 0)),
    highlights,
    feeCategorySummary,
    studentCategorySummary,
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

export function studentFeeSummaryCsv(report: StudentFeeReport): string {
  const lines: string[] = [];
  lines.push(['Fee Collection Summary', 'Payable (BDT)', 'Paid (BDT)', 'Due (BDT)'].map(csvCell).join(','));
  lines.push(['All Fees (Total)', report.totalExpected.toFixed(2), report.totalCollected.toFixed(2), report.totalDue.toFixed(2)].map(csvCell).join(','));
  lines.push(['Base Fees (Excl. Fine)', report.totalBaseExpected.toFixed(2), report.totalBasePaid.toFixed(2), report.totalBaseDue.toFixed(2)].map(csvCell).join(','));
  lines.push(['Fine (Absence Fine)', report.totalFineExpected.toFixed(2), report.totalFinePaid.toFixed(2), report.totalFineDue.toFixed(2)].map(csvCell).join(','));
  lines.push(['Exam Fee', report.highlights.exam.expected.toFixed(2), report.highlights.exam.collected.toFixed(2), report.highlights.exam.due.toFixed(2)].map(csvCell).join(','));
  lines.push('');

  lines.push(['Fee Category', 'Frequency', 'Receipts', 'Payable (BDT)', 'Paid (BDT)', 'Due (BDT)', 'Paid (%)'].map(csvCell).join(','));
  for (const r of report.feeCategorySummary) {
    const pct = r.expected > 0 ? Math.round((r.collected / r.expected) * 1000) / 10 : 0;
    lines.push([
      r.headName,
      r.frequencyLabel,
      r.receiptCount,
      r.expected.toFixed(2),
      r.collected.toFixed(2),
      r.due.toFixed(2),
      `${pct.toFixed(1)}%`,
    ].map(csvCell).join(','));
  }
  lines.push([
    'Total (All Fee Categories)',
    '',
    report.totalReceipts,
    report.totalExpected.toFixed(2),
    report.totalCollected.toFixed(2),
    report.totalDue.toFixed(2),
    `${report.highlights.collectionPercent.toFixed(1)}%`,
  ].map(csvCell).join(','));
  lines.push('');

  lines.push([
    'Student Category', 'Students', 'Base Fee', 'Fine', 'Total Payable',
    'Base Paid', 'Base Due', 'Fine Paid', 'Fine Due', 'Total Paid', 'Total Due',
  ].map(csvCell).join(','));
  for (const c of report.studentCategorySummary) {
    lines.push([
      c.category,
      c.studentCount,
      c.baseExpected.toFixed(2),
      c.fineExpected.toFixed(2),
      c.expected.toFixed(2),
      c.basePaid.toFixed(2),
      c.baseDue.toFixed(2),
      c.finePaid.toFixed(2),
      c.fineDue.toFixed(2),
      c.collected.toFixed(2),
      c.due.toFixed(2),
    ].map(csvCell).join(','));
  }
  lines.push([
    'Total',
    report.totalStudents,
    report.totalBaseExpected.toFixed(2),
    report.totalFineExpected.toFixed(2),
    report.totalExpected.toFixed(2),
    report.totalBasePaid.toFixed(2),
    report.totalBaseDue.toFixed(2),
    report.totalFinePaid.toFixed(2),
    report.totalFineDue.toFixed(2),
    report.totalCollected.toFixed(2),
    report.totalDue.toFixed(2),
  ].map(csvCell).join(','));

  return lines.join('\r\n');
}
