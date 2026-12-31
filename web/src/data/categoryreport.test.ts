import { describe, expect, it } from 'vitest';
import { buildCategoryReport, categoryReportCsv } from './categoryreport';
import type { Exam } from './exams';
import type { FeeHead, Payment, StructureRow } from './fees';
import { currentMonthIndex, currentYear } from './fees';
import type { StudentDetail } from './people';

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
  { studentId: 's1', fullName: 'Amina', rollNo: 1, classId: 'c6a', className: 'Class 6', section: 'A', status: 'A' },
  { studentId: 's2', fullName: 'Bilal', rollNo: 2, classId: 'c6a', className: 'Class 6', section: 'A', status: 'A', privilege: 'Half fee' },
];

const payments: Payment[] = [
  {
    receiptNo: 'RCPT-000001',
    studentId: 's1',
    studentName: 'Amina',
    classLabel: 'Class 6 - A',
    rollNo: 1,
    paymentDate: `${YR}-03-10`,
    totalAmount: 1400,
    method: 'Cash',
    createdBy: 'accounts@test.local',
    lines: [
      { feeHeadId: 'TUITION', headName: 'Monthly Tuition Fee', sessionYear: YR, periodLabel: `JAN-${YR}`, grossAmount: 200, discountAmount: 0, amountPaid: 200 },
      { feeHeadId: 'TUITION', headName: 'Monthly Tuition Fee', sessionYear: YR, periodLabel: `FEB-${YR}`, grossAmount: 200, discountAmount: 0, amountPaid: 200 },
      { feeHeadId: 'SESSION', headName: 'Annual Session Fee', sessionYear: YR, periodLabel: `SESSION-${YR}`, grossAmount: 1000, discountAmount: 0, amountPaid: 1000 },
    ],
  },
  {
    receiptNo: 'RCPT-000002',
    studentId: 's2',
    studentName: 'Bilal',
    classLabel: 'Class 6 - A',
    rollNo: 2,
    paymentDate: `${YR}-04-12`,
    totalAmount: 500,
    method: 'bKash',
    createdBy: 'accounts@test.local',
    lines: [
      { feeHeadId: 'EXAM', headName: 'Examination Fee', sessionYear: YR, periodLabel: `HALF-${YR}`, grossAmount: 500, discountAmount: 0, amountPaid: 500 },
    ],
  },
];

describe('buildCategoryReport', () => {
  it('aggregates expected, collected, due, method totals, and share percentages', () => {
    const rep = buildCategoryReport({
      heads,
      structure,
      exams,
      students,
      payments,
      filters: { sessionYear: YR, className: '', classId: '', method: '', fromDate: '', toDate: '' },
    });

    expect(rep.totalReceipts).toBe(2);
    expect(rep.totalCollected).toBe(1900);
    // Expected: Amina tuition (200*MONTHS) + Bilal half tuition (100*MONTHS) + Exam (500*2 terms*2 students) + Session (1000*2)
    expect(rep.totalExpected).toBe(300 * MONTHS + 2000 + 2000);
    expect(rep.totalDue).toBe(rep.totalExpected - 1900);

    // Sorted by collected descending: SESSION (1000), EXAM (500), TUITION (400)
    expect(rep.rows.map((r) => [r.feeHeadId, r.collected, r.receiptCount])).toEqual([
      ['SESSION', 1000, 1],
      ['EXAM', 500, 1],
      ['TUITION', 400, 1],
    ]);

    expect(rep.byMethod.find((m) => m.method === 'Cash')?.amount).toBe(1400);
    expect(rep.byMethod.find((m) => m.method === 'bKash')?.amount).toBe(500);
  });

  it('filters collections by method and date range while preserving CSV output', () => {
    const rep = buildCategoryReport({
      heads,
      structure,
      exams,
      students,
      payments,
      filters: { sessionYear: YR, className: '', classId: '', method: 'bKash', fromDate: `${YR}-04-01`, toDate: '' },
    });
    expect(rep.totalReceipts).toBe(1);
    expect(rep.totalCollected).toBe(500);
    expect(rep.rows[0]).toMatchObject({ feeHeadId: 'EXAM', collected: 500, sharePercent: 100 });

    const csv = categoryReportCsv(rep);
    expect(csv).toContain('Fee Category,Frequency,Receipts');
    expect(csv).toContain('Examination Fee');
    expect(csv).toContain('Grand Total');
  });

  it('excludes UNPAID challans from collected totals and due reductions', () => {
    const unpaidChallan: Payment = {
      receiptNo: 'RCPT-000099',
      studentId: 's1',
      studentName: 'Amina',
      classLabel: 'Class 6 - A',
      rollNo: 1,
      paymentDate: `${YR}-05-01`,
      totalAmount: 0,
      billedTotal: 500,
      status: 'UNPAID',
      method: 'Bank',
      createdBy: 'accounts@test.local',
      lines: [
        {
          feeHeadId: 'EXAM',
          headName: 'Examination Fee',
          sessionYear: YR,
          periodLabel: `HALF-${YR}`,
          grossAmount: 500,
          discountAmount: 0,
          amountPaid: 0,
          billedAmount: 500,
          pendingDiscount: 0,
        },
      ],
    };
    const rep = buildCategoryReport({
      heads,
      structure,
      exams,
      students,
      payments: [...payments, unpaidChallan],
      filters: { sessionYear: YR, className: '', classId: '', method: '', fromDate: '', toDate: '' },
    });
    expect(rep.totalReceipts).toBe(2);
    expect(rep.totalCollected).toBe(1900);
    expect(rep.totalDue).toBe(rep.totalExpected - 1900);
  });

  it('includes PER_ABSENCE expected fine and remaining due from absencesBySession', () => {
    const fineHead: FeeHead = {
      feeHeadId: 'ABSENCE_FINE',
      headCode: 'ABSENCE_FINE',
      headName: 'Absence Fine',
      frequency: 'PER_ABSENCE',
      active: true,
      sortOrder: 4,
    };
    const absBySession = new Map([[YR, new Map([['s1', 3], ['s2', 2]])]]);
    const rep = buildCategoryReport({
      heads: [...heads, fineHead],
      structure: [
        ...structure,
        { id: `ABSENCE_FINE_Class 6_${YR}`, feeHeadId: 'ABSENCE_FINE', className: 'Class 6', sessionYear: YR, amount: 50 },
      ],
      exams,
      students,
      payments,
      absencesBySession: absBySession,
      filters: { sessionYear: YR, className: '', classId: '', method: '', fromDate: '', toDate: '' },
    });
    const fineRow = rep.rows.find((r) => r.feeHeadId === 'ABSENCE_FINE')!;
    expect(fineRow).toMatchObject({
      frequencyLabel: 'Per Absence Day',
      expected: 250,
      collected: 0,
      due: 250,
    });
    expect(rep.highlights.fine).toEqual({ expected: 250, collected: 0, discount: 0, due: 250 });
    expect(rep.highlights.exam).toEqual({ expected: 2000, collected: 500, discount: 0, due: 1500 });
    expect(rep.highlights.base).toEqual({
      expected: 300 * MONTHS + 2000 + 2000,
      collected: 1900,
      discount: 0,
      due: 300 * MONTHS + 2000 + 2000 - 1900,
    });
    expect(rep.highlights.tuition).toEqual({
      expected: 300 * MONTHS,
      collected: 400,
      discount: 0,
      due: 300 * MONTHS - 400,
    });
  });

  it('prorates monthly fees from admissionDate in Category Report', () => {
    const midYear: StudentDetail[] = [
      { ...students[0], admissionDate: `${YR}-07-10` },
    ];
    const expectedJulyOnward = Math.max(0, currentMonthIndex() + 1 - 6);
    const rep = buildCategoryReport({
      heads: [heads[0], { feeHeadId: 'LABFEE', headCode: 'LABFEE', headName: 'Lab Fee', frequency: 'MONTHLY', active: true, sortOrder: 2 }],
      structure: [
        structure[0],
        { id: `LABFEE_Class 6_${YR}`, feeHeadId: 'LABFEE', className: 'Class 6', sessionYear: YR, amount: 20 },
      ],
      exams,
      students: midYear,
      payments: [],
      filters: { sessionYear: YR, className: '', classId: '', method: '', fromDate: '', toDate: '' },
    });
    expect(rep.rows.find((r) => r.feeHeadId === 'TUITION')?.expected).toBe(200 * expectedJulyOnward);
    expect(rep.rows.find((r) => r.feeHeadId === 'LABFEE')?.expected).toBe(20 * MONTHS);
  });

  it('excludes Irregular and Left on TC students from expected charges while showing already-paid fees without offsetting Running dues', () => {
    const mixed: StudentDetail[] = [
      { ...students[0], studentStatus: 'Running' },
      { ...students[1], studentStatus: 'Irregular' },
      { studentId: 's3', fullName: 'Nadia', rollNo: 3, classId: 'c6a', className: 'Class 6', section: 'A', status: 'I', studentStatus: 'Left on TC' },
    ];
    const irregularPay: Payment = {
      receiptNo: 'RCPT-000888',
      studentId: 's2',
      studentName: 'Bilal',
      classLabel: 'Class 6 - A',
      rollNo: 2,
      paymentDate: `${YR}-05-01`,
      totalAmount: 400,
      method: 'Cash',
      createdBy: 'accounts@test.local',
      lines: [
        { feeHeadId: 'SESSION', headName: 'Annual Session Fee', sessionYear: YR, periodLabel: `SESSION-${YR}`, grossAmount: 400, discountAmount: 0, amountPaid: 400 },
      ],
    };
    const rep = buildCategoryReport({
      heads: [heads[2]],
      structure: [structure[2]],
      exams,
      students: mixed,
      payments: [irregularPay],
      filters: { sessionYear: YR, className: '', classId: '', method: '', fromDate: '', toDate: '' },
    });
    expect(rep.totalExpected).toBe(1000);
    expect(rep.totalCollected).toBe(400);
    expect(rep.inactiveCollected).toBe(400);
    expect(rep.totalDue).toBe(1000);
  });

  it('does not charge expected fees in an earlier session for next-session students', () => {
    const nextYr = String(Number(YR) + 1);
    const rep = buildCategoryReport({
      heads: [heads[2]],
      structure: [
        { id: `SESSION_Class 7_${YR}`, feeHeadId: 'SESSION', className: 'Class 7', sessionYear: YR, amount: 1000 },
      ],
      exams,
      students: [
        { studentId: 's7', fullName: 'Tariq', rollNo: 1, classId: 'c7a', className: 'Class 7', section: 'A', status: 'A', session: nextYr },
      ],
      payments: [],
      filters: { sessionYear: YR, className: 'Class 7', classId: '', method: '', fromDate: '', toDate: '' },
    });
    expect(rep.totalExpected).toBe(0);
    expect(rep.totalDue).toBe(0);
  });
});
