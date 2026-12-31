import { describe, expect, it } from 'vitest';
import type { Exam } from './exams';
import { type FeeHead, type Payment, type StructureRow, currentMonthIndex, currentYear } from './fees';
import type { StudentDetail } from './people';
import {
  type StudentReportFilters,
  buildStudentFeeReport,
  studentFeeReportCsv,
  studentFeeSummaryCsv,
} from './studentfeereport';

const YR = currentYear();
const MONTHS = currentMonthIndex() + 1;

const heads: FeeHead[] = [
  { feeHeadId: 'TUITION', headCode: 'TUITION', headName: 'Monthly Tuition Fee', frequency: 'MONTHLY', active: true, sortOrder: 1 },
  { feeHeadId: 'EXAM', headCode: 'EXAM', headName: 'Examination Fee', frequency: 'EXAM', active: true, sortOrder: 2 },
  { feeHeadId: 'SESSION', headCode: 'SESSION', headName: 'Annual Session Fee', frequency: 'ONE_TIME', active: true, sortOrder: 3 },
];

const structure: StructureRow[] = [
  { id: `TUITION_Class 6_${YR}`, feeHeadId: 'TUITION', className: 'Class 6', sessionYear: YR, amount: 200 },
  { id: `EXAM_Class 6_${YR}`, feeHeadId: 'EXAM', className: 'Class 6', sessionYear: YR, amount: 500 },
  { id: `SESSION_Class 6_${YR}`, feeHeadId: 'SESSION', className: 'Class 6', sessionYear: YR, amount: 1000 },
];

const exams: Exam[] = [
  { examId: `half-${YR}`, examName: 'Half Yearly', examYear: YR, periodLabel: `HALF-${YR}`, published: true, sortOrder: 1 },
];

const students: StudentDetail[] = [
  { studentId: 's1', fullName: 'Amina', rollNo: 1, classId: 'c6a', className: 'Class 6', section: 'A', status: 'A', privilege: 'Regular' },
  { studentId: 's2', fullName: 'Bilal', rollNo: 2, classId: 'c6a', className: 'Class 6', section: 'A', status: 'A', privilege: 'Half fee' },
];

const payments: Payment[] = [
  {
    receiptNo: 'INV-1',
    studentId: 's1',
    studentName: 'Amina',
    classLabel: 'Class 6 - A',
    rollNo: 1,
    paymentDate: `${YR}-03-10`,
    method: 'Cash',
    totalAmount: 1400,
    createdBy: 'admin',
    status: 'PAID',
    lines: [
      { feeHeadId: 'TUITION', headName: 'Monthly Tuition Fee', sessionYear: YR, periodLabel: `JAN-${YR}`, grossAmount: 200, discountAmount: 0, amountPaid: 200 },
      { feeHeadId: 'TUITION', headName: 'Monthly Tuition Fee', sessionYear: YR, periodLabel: `FEB-${YR}`, grossAmount: 200, discountAmount: 0, amountPaid: 200 },
      { feeHeadId: 'SESSION', headName: 'Annual Session Fee', sessionYear: YR, periodLabel: `SESSION-${YR}`, grossAmount: 1000, discountAmount: 0, amountPaid: 1000 },
    ],
  },
  {
    receiptNo: 'INV-2',
    studentId: 's2',
    studentName: 'Bilal',
    classLabel: 'Class 6 - A',
    rollNo: 2,
    paymentDate: `${YR}-06-15`,
    method: 'bKash',
    totalAmount: 500,
    createdBy: 'admin',
    status: 'PAID',
    lines: [
      { feeHeadId: 'EXAM', headName: 'Examination Fee', sessionYear: YR, periodLabel: `HALF-${YR}`, grossAmount: 500, discountAmount: 0, amountPaid: 500 },
    ],
  },
  {
    receiptNo: 'INV-UNPAID',
    studentId: 's2',
    studentName: 'Bilal',
    classLabel: 'Class 6 - A',
    rollNo: 2,
    paymentDate: `${YR}-06-16`,
    method: 'Cash',
    totalAmount: 0,
    billedTotal: 300,
    createdBy: 'admin',
    status: 'UNPAID',
    lines: [
      { feeHeadId: 'TUITION', headName: 'Monthly Tuition Fee', sessionYear: YR, periodLabel: `MAR-${YR}`, grossAmount: 100, discountAmount: 0, amountPaid: 100 },
    ],
  },
];

const baseFilters = (over: Partial<StudentReportFilters> = {}): StudentReportFilters => ({
  sessionYear: YR,
  className: 'Class 6',
  classId: '',
  method: '',
  fromDate: '',
  toDate: '',
  status: 'ALL',
  query: '',
  sortBy: 'roll',
  ...over,
});

describe('buildStudentFeeReport', () => {
  it('computes per-student expected (with Half fee tuition waiver), collected, unpaid count, and due', () => {
    const rep = buildStudentFeeReport({ heads, structure, exams, students, payments, filters: baseFilters() });
    expect(rep.totalStudents).toBe(2);
    expect(rep.totalReceipts).toBe(2);
    expect(rep.totalCollected).toBe(1900);

    const amina = rep.rows.find((r) => r.studentId === 's1')!;
    expect(amina.expected).toBe(200 * MONTHS + 1000 + 1000);
    expect(amina.collected).toBe(1400);
    expect(amina.due).toBe(amina.expected - 1400);
    expect(amina.unpaidCount).toBe(0);

    const bilal = rep.rows.find((r) => r.studentId === 's2')!;
    expect(bilal.expected).toBe(100 * MONTHS + 1000 + 1000);
    expect(bilal.collected).toBe(500);
    expect(bilal.due).toBe(bilal.expected - 500);
    expect(bilal.unpaidCount).toBe(1);
    expect(rep.totalExpected).toBe(amina.expected + bilal.expected);
    expect(rep.totalDue).toBe(amina.due + bilal.due);
  });

  it('filters collected amounts by method/date while keeping true remaining due intact', () => {
    const rep = buildStudentFeeReport({
      heads,
      structure,
      exams,
      students,
      payments,
      filters: baseFilters({ method: 'bKash', status: 'COLLECTED' }),
    });
    expect(rep.rows).toHaveLength(1);
    expect(rep.rows[0].studentId).toBe('s2');
    expect(rep.totalCollected).toBe(500);
    expect(rep.byMethod.find((m) => m.method === 'bKash')?.amount).toBe(500);
    expect(rep.byMethod.find((m) => m.method === 'Cash')?.amount).toBe(0);

    const csv = studentFeeReportCsv(rep);
    expect(csv).toContain('Roll,Student Name,Category,Base Fee,Fine,Total Payable,Base Paid,Base Due,Fine Paid,Fine Due,Total Paid,Total Due,Status');
    expect(csv).toContain('Bilal');
    expect(csv).toContain('Grand Total (1 students)');
  });

  it('supports sorting by collected or due descending and text search', () => {
    const byDue = buildStudentFeeReport({
      heads,
      structure,
      exams,
      students,
      payments,
      filters: baseFilters({ sortBy: 'due-desc', query: 'amina' }),
    });
    expect(byDue.rows.map((r) => r.studentId)).toEqual(['s1']);

    const byCol = buildStudentFeeReport({
      heads,
      structure,
      exams,
      students,
      payments,
      filters: baseFilters({ sortBy: 'collected-desc' }),
    });
    expect(byCol.rows.map((r) => r.studentId)).toEqual(['s1', 's2']);
  });

  it('adds per-day PER_ABSENCE fine automatically to each student expected and due', () => {
    const fineHead: FeeHead = {
      feeHeadId: 'ABSENCE_FINE',
      headCode: 'ABSENCE_FINE',
      headName: 'Absence Fine',
      frequency: 'PER_ABSENCE',
      active: true,
      sortOrder: 4,
    };
    const absBySession = new Map([[YR, new Map([['s1', 3], ['s2', 0]])]]);
    const rep = buildStudentFeeReport({
      heads: [...heads, fineHead],
      structure: [
        ...structure,
        { id: `ABSENCE_FINE_Class 6_${YR}`, feeHeadId: 'ABSENCE_FINE', className: 'Class 6', sessionYear: YR, amount: 25 },
      ],
      exams,
      students,
      payments,
      absencesBySession: absBySession,
      filters: baseFilters(),
    });
    const amina = rep.rows.find((r) => r.studentId === 's1')!;
    const bilal = rep.rows.find((r) => r.studentId === 's2')!;
    expect(amina.expected).toBe(200 * MONTHS + 1000 + 1000 + 75);
    expect(amina.baseExpected).toBe(200 * MONTHS + 1000 + 1000);
    expect(amina.fineExpected).toBe(75);
    expect(amina.basePaid).toBe(1400);
    expect(amina.finePaid).toBe(0);
    expect(amina.fineDue).toBe(75);
    expect(amina.feeStatus).toBe('Partial');
    expect(bilal.expected).toBe(100 * MONTHS + 1000 + 1000);
    expect(bilal.fineExpected).toBe(0);
    expect(rep.totalBaseExpected).toBe(amina.baseExpected + bilal.baseExpected);
    expect(rep.totalFineExpected).toBe(75);
  });

  it('marks settled vs unpaid students accurately across base and fine ledgers', () => {
    const fineHead: FeeHead = {
      feeHeadId: 'ABSENCE_FINE',
      headCode: 'ABSENCE_FINE',
      headName: 'Absence Fine',
      frequency: 'PER_ABSENCE',
      active: true,
      sortOrder: 4,
    };
    const absBySession = new Map([[YR, new Map([['s1', 2], ['s2', 1]])]]);
    const settledPayment: Payment = {
      receiptNo: 'INV-SETTLE',
      studentId: 's1',
      studentName: 'Amina',
      classLabel: 'Class 6 - A',
      rollNo: 1,
      paymentDate: `${YR}-11-01`,
      method: 'Cash',
      totalAmount: 1060,
      createdBy: 'admin',
      status: 'PAID',
      lines: [
        { feeHeadId: 'SESSION', headName: 'Annual Session Fee', sessionYear: YR, periodLabel: `SESSION-${YR}`, grossAmount: 1000, discountAmount: 0, amountPaid: 1000 },
        { feeHeadId: 'ABSENCE_FINE', headName: 'Absence Fine', sessionYear: YR, periodLabel: `ABSENCE-${YR}`, grossAmount: 60, discountAmount: 0, amountPaid: 60 },
      ],
    };
    const rep = buildStudentFeeReport({
      heads: [heads[2], fineHead],
      structure: [
        structure[2],
        { id: `ABSENCE_FINE_Class 6_${YR}`, feeHeadId: 'ABSENCE_FINE', className: 'Class 6', sessionYear: YR, amount: 30 },
      ],
      exams,
      students,
      payments: [settledPayment],
      absencesBySession: absBySession,
      filters: baseFilters(),
    });
    expect(rep.rows[0]).toMatchObject({
      studentId: 's1',
      baseExpected: 1000,
      fineExpected: 60,
      basePaid: 1000,
      baseDue: 0,
      finePaid: 60,
      fineDue: 0,
      due: 0,
      feeStatus: 'Settled',
    });
    expect(rep.rows[1]).toMatchObject({
      studentId: 's2',
      baseExpected: 1000,
      fineExpected: 30,
      collected: 0,
      due: 1030,
      feeStatus: 'Unpaid',
    });
  });

  it('prorates monthly fees from student admissionDate and includes importedAbsentDays', () => {
    const fineHead: FeeHead = {
      feeHeadId: 'ABSENCE_FINE',
      headCode: 'ABSENCE_FINE',
      headName: 'Absence Fine',
      frequency: 'PER_ABSENCE',
      active: true,
      sortOrder: 4,
    };
    const midMonths = Math.max(0, MONTHS - 6);
    const midStudent: StudentDetail[] = [
      { ...students[0], admissionDate: `${YR}-07-05`, newAdmission: false, importedAbsentDays: { [YR]: 4 } },
    ];
    const rep = buildStudentFeeReport({
      heads: [
        heads[0],
        { feeHeadId: 'LABFEE', headCode: 'LABFEE', headName: 'Lab Fee', frequency: 'MONTHLY', active: true, sortOrder: 2 },
        { feeHeadId: 'ADMISSION', headCode: 'ADMISSION', headName: 'Admission Fee', frequency: 'ONE_TIME', active: true, sortOrder: 3 },
        fineHead,
      ],
      structure: [
        structure[0],
        { id: `LABFEE_Class 6_${YR}`, feeHeadId: 'LABFEE', className: 'Class 6', sessionYear: YR, amount: 20 },
        { id: `ADMISSION_Class 6_${YR}`, feeHeadId: 'ADMISSION', className: 'Class 6', sessionYear: YR, amount: 500 },
        { id: `ABSENCE_FINE_Class 6_${YR}`, feeHeadId: 'ABSENCE_FINE', className: 'Class 6', sessionYear: YR, amount: 30 },
      ],
      exams,
      students: midStudent,
      payments: [],
      filters: baseFilters(),
    });
    expect(rep.rows[0].baseExpected).toBe(200 * midMonths + 20 * MONTHS);
    expect(rep.rows[0].fineExpected).toBe(120);
  });

  it('builds highlights, feeCategorySummary, studentCategorySummary, and summary CSV reconciling with ledger totals', () => {
    const fineHead: FeeHead = {
      feeHeadId: 'ABSENCE_FINE',
      headCode: 'ABSENCE_FINE',
      headName: 'Absence Fine',
      frequency: 'PER_ABSENCE',
      active: true,
      sortOrder: 4,
    };
    const absBySession = new Map([[YR, new Map([['s1', 4], ['s2', 2]])]]);
    const extraPayments: Payment[] = [
      ...payments,
      {
        receiptNo: 'INV-FINE',
        studentId: 's1',
        studentName: 'Amina',
        classLabel: 'Class 6 - A',
        rollNo: 1,
        paymentDate: `${YR}-10-01`,
        method: 'Cash',
        totalAmount: 100,
        createdBy: 'admin',
        status: 'PAID',
        lines: [
          { feeHeadId: 'ABSENCE_FINE', headName: 'Absence Fine', sessionYear: YR, periodLabel: `ABSENCE-${YR}`, grossAmount: 100, discountAmount: 0, amountPaid: 100 },
        ],
      },
    ];
    const rep = buildStudentFeeReport({
      heads: [...heads, fineHead],
      structure: [
        ...structure,
        { id: `ABSENCE_FINE_Class 6_${YR}`, feeHeadId: 'ABSENCE_FINE', className: 'Class 6', sessionYear: YR, amount: 50 },
      ],
      exams,
      students,
      payments: extraPayments,
      absencesBySession: absBySession,
      filters: baseFilters(),
    });

    // Fine: s1=200 (paid 100, due 100), s2=100 (paid 0, due 100) => payable 300, paid 100, due 200
    expect(rep.highlights.fine).toEqual({ expected: 300, collected: 100, discount: 0, due: 200 });
    // Exam: 500*2*2=2000 payable, s2 paid 500, due 1500
    expect(rep.highlights.exam).toEqual({ expected: 2000, collected: 500, discount: 0, due: 1500 });
    // All fee categories included
    expect(rep.feeCategorySummary.map((c) => c.feeHeadId)).toEqual([
      'TUITION',
      'EXAM',
      'SESSION',
      'ABSENCE_FINE',
    ]);
    const sumCatExp = rep.feeCategorySummary.reduce((t, c) => t + c.expected, 0);
    const sumCatCol = rep.feeCategorySummary.reduce((t, c) => t + c.collected, 0);
    const sumCatDue = rep.feeCategorySummary.reduce((t, c) => t + c.due, 0);
    expect(sumCatExp).toBe(rep.totalExpected);
    expect(sumCatCol).toBe(rep.totalCollected);
    expect(sumCatDue).toBe(rep.totalDue);

    // Student categories: General (1), Half fee (1)
    expect(rep.studentCategorySummary.map((c) => [c.category, c.studentCount, c.fineExpected, c.finePaid, c.fineDue])).toEqual([
      ['General', 1, 200, 100, 100],
      ['Half fee', 1, 100, 0, 100],
    ]);
    expect(rep.partialStudents).toBe(2);
    expect(rep.settledStudents).toBe(0);
    expect(rep.unpaidStudents).toBe(0);

    const summaryCsv = studentFeeSummaryCsv(rep);
    expect(summaryCsv).toContain('Fee Collection Summary,Payable (BDT),Paid (BDT),Due (BDT)');
    expect(summaryCsv).toContain('Fine (Absence Fine),300.00,100.00,200.00');
    expect(summaryCsv).toContain('Exam Fee,2000.00,500.00,1500.00');
    expect(summaryCsv).toContain('Student Category,Students,Base Fee,Fine');
    expect(summaryCsv).toContain('Half fee,1');
  });

  it('counts Irregular and Left on TC students out of fee collection while showing their already-paid fees without offsetting Running dues', () => {
    const mixed: StudentDetail[] = [
      { ...students[0], studentStatus: 'Running' },
      { ...students[1], studentStatus: 'Irregular' },
      { studentId: 's3', fullName: 'Nadia', rollNo: 3, classId: 'c6a', className: 'Class 6', section: 'A', status: 'I', studentStatus: 'Left on TC' },
    ];
    const leftPay: Payment = {
      receiptNo: 'INV-LEFT',
      studentId: 's3',
      studentName: 'Nadia',
      classLabel: 'Class 6 - A',
      rollNo: 3,
      paymentDate: `${YR}-05-10`,
      method: 'Cash',
      totalAmount: 400,
      createdBy: 'admin',
      status: 'PAID',
      lines: [
        { feeHeadId: 'SESSION', headName: 'Annual Session Fee', sessionYear: YR, periodLabel: `SESSION-${YR}`, grossAmount: 400, discountAmount: 0, amountPaid: 400 },
      ],
    };
    const rep = buildStudentFeeReport({
      heads: [heads[2]],
      structure: [structure[2]],
      exams,
      students: mixed,
      payments: [leftPay],
      filters: baseFilters(),
    });
    expect(rep.rows.map((r) => [r.studentId, r.enrollmentStatus, r.expected, r.collected, r.due])).toEqual([
      ['s1', 'Running', 1000, 0, 1000],
      ['s3', 'Left on TC', 0, 400, 0],
    ]);
    expect(rep.totalStudents).toBe(2);
    expect(rep.totalExpected).toBe(1000);
    expect(rep.totalCollected).toBe(400);
    expect(rep.totalDue).toBe(1000);
    expect(rep.feeCategorySummary[0].due).toBe(1000);
    expect(rep.inactivePaidStudents).toBe(1);
    expect(rep.inactivePaidAmount).toBe(400);

    const onlyInactivePaid = buildStudentFeeReport({
      heads: [heads[2]],
      structure: [structure[2]],
      exams,
      students: mixed,
      payments: [leftPay],
      filters: baseFilters({ status: 'INACTIVE_PAID' }),
    });
    expect(onlyInactivePaid.rows.map((r) => r.studentId)).toEqual(['s3']);
  });

  it('shows 0 expected and 0 due for a future-session student queried on an earlier session', () => {
    const nextYr = String(Number(YR) + 1);
    const rep = buildStudentFeeReport({
      heads: [heads[2]],
      structure: [
        { id: `SESSION_Grade 7_${YR}`, feeHeadId: 'SESSION', className: 'Grade 7', sessionYear: YR, amount: 4880 },
      ],
      exams,
      students: [
        { studentId: 'g7-1', fullName: 'Nadia', rollNo: 1, classId: 'g7a', className: 'Grade 7', section: 'A', status: 'A', session: nextYr },
        { studentId: 'g7-2', fullName: 'Rafi', rollNo: 2, classId: 'g7a', className: 'Grade 7', section: 'A', status: 'A', admissionDate: `${nextYr}-01-02`, newAdmission: false },
      ],
      payments: [],
      filters: baseFilters({ className: 'Grade 7' }),
    });
    expect(rep.totalExpected).toBe(0);
    expect(rep.totalDue).toBe(0);
    expect(rep.rows.every((r) => r.expected === 0 && r.due === 0)).toBe(true);
  });
});
