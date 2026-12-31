import { describe, expect, it } from 'vitest';
import {
  type FeeHead,
  type Payment,
  type PaymentLine,
  type StructureRow,
  billableMonthIndices,
  breakdown,
  examPeriodLabels,
  examTermCount,
  feeStatement,
  monthlyStartIndex,
  monthsCountedFor,
  receiptBilledTotal,
  totalAbsentDaysFor,
} from './fees';

/** The same cases exist in android/.../FeesTest.kt. */

const head = (id: string, name: string, frequency: FeeHead['frequency']): FeeHead => ({
  feeHeadId: id, headCode: id, headName: name, frequency, active: true, sortOrder: 0,
});

const HEADS = [
  head('TUITION', 'Tuition fee', 'MONTHLY'),
  head('ADMISSION', 'Admission fee', 'ONE_TIME'),
  head('EXAM', 'Exam fee', 'EXAM'),
];

const rate = (feeHeadId: string, amount: number, className = 'Class 6', sessionYear = '2026'): StructureRow => ({
  id: `${feeHeadId}_${className}_${sessionYear}`, feeHeadId, className, sessionYear, amount,
});

const STRUCTURE = [rate('TUITION', 300), rate('ADMISSION', 1000), rate('EXAM', 200)];

const line = (
  feeHeadId: string,
  amountPaid: number,
  discountAmount = 0,
  sessionYear = '2026',
): PaymentLine => ({
  feeHeadId,
  headName: HEADS.find((h) => h.feeHeadId === feeHeadId)?.headName ?? feeHeadId,
  sessionYear,
  periodLabel: 'JAN-2026',
  grossAmount: amountPaid + discountAmount,
  discountAmount,
  amountPaid,
});

const receipt = (receiptNo: string, lines: PaymentLine[]): Payment => ({
  receiptNo, studentId: '76', studentName: 'Ayesha', classLabel: 'Class 6 - A', rollNo: 1,
  paymentDate: '2026-08-08', totalAmount: lines.reduce((t, l) => t + l.amountPaid, 0),
  method: 'Cash', lines, createdBy: 'accounts@test.local',
});

const statement = (receipts: Payment[], months = 8, privilege = 'Regular', examCount = 0) =>
  feeStatement(HEADS, STRUCTURE, receipts, 'Class 6', '2026', months, privilege, examCount);

describe('feeStatement', () => {
  it('counts a monthly fee up to the month reached, never to the year end', () => {
    // Nobody owes December in August.
    const s = statement([], 8);
    const tuition = s.lines.find((l) => l.feeHeadId === 'TUITION')!;
    expect(tuition.periods).toBe(8);
    expect(tuition.charged).toBe(2400);
  });

  it('counts a one-time fee once', () => {
    const admission = statement([]).lines.find((l) => l.feeHeadId === 'ADMISSION')!;
    expect(admission.periods).toBe(1);
    expect(admission.charged).toBe(1000);
  });

  it('never predicts an exam fee, but still names its rate', () => {
    // The line is there, because a parent is entitled to know an exam fee
    // exists and what it costs. What it is NOT is a debt: charged stays 0
    // until the exam happens and the office takes the money.
    const exam = statement([]).lines.find((l) => l.feeHeadId === 'EXAM')!;
    expect(exam.rate).toBe(200);
    expect(exam.periods).toBe(0);
    expect(exam.charged).toBe(0);
    expect(exam.balance).toBe(0);
    expect(statement([]).outstanding).toBe(2400 + 1000);   // tuition and admission only
  });

  it('shows an exam fee once something has been paid against it, owing nothing', () => {
    const s = statement([receipt('RCPT-1', [line('EXAM', 200)])]);
    const exam = s.lines.find((l) => l.feeHeadId === 'EXAM')!;
    expect(exam.paid).toBe(200);
    expect(exam.charged).toBe(0);
    expect(exam.balance).toBe(0);
  });

  it('charges an exam fee once per exam in the session and tracks payment', () => {
    const unpaid = statement([], 8, 'Regular', 2);
    expect(unpaid.lines.find((l) => l.feeHeadId === 'EXAM')).toMatchObject({
      rate: 200,
      periods: 2,
      charged: 400,
      paid: 0,
      balance: 400,
    });
    expect(unpaid.outstanding).toBe(2400 + 1000 + 400);

    const onePaid = statement([receipt('RCPT-1', [line('EXAM', 200)])], 8, 'Regular', 2);
    expect(onePaid.lines.find((l) => l.feeHeadId === 'EXAM')).toMatchObject({
      charged: 400,
      paid: 200,
      balance: 200,
    });

    const settled = statement(
      [receipt('RCPT-1', [line('EXAM', 200)]), receipt('RCPT-2', [line('EXAM', 200)])],
      8,
      'Regular',
      2,
    );
    expect(settled.lines.find((l) => l.feeHeadId === 'EXAM')).toMatchObject({
      charged: 400,
      paid: 400,
      balance: 0,
    });
  });

  it('nets payments and discounts off the head they were paid against', () => {
    const s = statement([receipt('RCPT-1', [line('TUITION', 1500, 300)])]);
    const tuition = s.lines.find((l) => l.feeHeadId === 'TUITION')!;
    expect(tuition.paid).toBe(1500);
    expect(tuition.discount).toBe(300);
    expect(tuition.balance).toBe(2400 - 1500 - 300);
  });

  it('never shows a negative balance for an overpayment', () => {
    const s = statement([receipt('RCPT-1', [line('TUITION', 5000)])]);
    expect(s.lines.find((l) => l.feeHeadId === 'TUITION')!.balance).toBe(0);
  });

  it('does not let one head settle another', () => {
    // Two months of tuition paid in advance do not settle the admission fee,
    // and a total that said so would tell a parent they owe nothing.
    const s = statement([receipt('RCPT-1', [line('TUITION', 5000)])]);
    expect(s.outstanding).toBe(1000);        // the admission fee, still owed
    expect(s.charged - s.paid).toBeLessThan(0);
  });

  it('ignores lines from another session', () => {
    const s = statement([receipt('RCPT-1', [line('TUITION', 900, 0, '2025')])]);
    expect(s.paid).toBe(0);
    expect(s.lines.find((l) => l.feeHeadId === 'TUITION')!.balance).toBe(2400);
  });

  it('still accounts for money paid against a head that has left the card', () => {
    const s = feeStatement(
      HEADS, STRUCTURE,
      [receipt('RCPT-1', [{ ...line('LIBRARY', 150), headName: 'Library fee' }])],
      'Class 6', '2026', 8, 'Regular',
    );
    const library = s.lines.find((l) => l.feeHeadId === 'LIBRARY')!;
    expect(library.headName).toBe('Library fee');
    expect(library.paid).toBe(150);
    expect(library.balance).toBe(0);
    expect(s.paid).toBe(150);
  });

  it('leaves out a head this class is not charged for', () => {
    const s = feeStatement(HEADS, [rate('TUITION', 300)], [], 'Class 6', '2026', 8, 'Regular');
    expect(s.lines.map((l) => l.feeHeadId)).toEqual(['TUITION']);
    expect(s.charged).toBe(2400);
  });

  it('adds the totals up from the lines', () => {
    const s = statement([
      receipt('RCPT-1', [line('TUITION', 1200), line('ADMISSION', 1000, 100)]),
    ]);
    expect(s.charged).toBe(2400 + 1000);
    expect(s.paid).toBe(2200);
    expect(s.discount).toBe(100);
    expect(s.outstanding).toBe(1200);        // tuition only; admission is settled
  });

  it('charges a half-fee student half the tuition, and the rest in full', () => {
    const s = statement([], 8, 'Half fee');
    const tuition = s.lines.find((l) => l.feeHeadId === 'TUITION')!;
    expect(tuition.rate).toBe(150);          // the card says 300
    expect(tuition.charged).toBe(1200);      // 150 x 8, not 2400
    expect(tuition.waived).toBe(1200);
    const admission = s.lines.find((l) => l.feeHeadId === 'ADMISSION')!;
    expect(admission.waived).toBe(0);        // only tuition is ever waived
    expect(admission.charged).toBe(1000);
  });

  it('charges a donor family and a scholarship no tuition at all', () => {
    for (const p of ['Donor family', 'Scholarship']) {
      const s = statement([], 8, p);
      const tuition = s.lines.find((l) => l.feeHeadId === 'TUITION')!;
      expect(tuition.charged).toBe(0);
      expect(tuition.waived).toBe(2400);
      expect(s.charged).toBe(1000);          // the admission fee, in full
      expect(s.outstanding).toBe(1000);
    }
  });

  it('reads a blank privilege as the full rate, never as a free place', () => {
    for (const p of ['', null, undefined]) {
      expect(statement([], 8, p as unknown as string).charged).toBe(3400);
    }
  });

  it('settles a privileged month with the smaller payment, leaving nothing owing', () => {
    // A half-fee student hands over 150 for January: that month is done.
    const s = statement([receipt('RCPT-1', [line('TUITION', 150)])], 1, 'Half fee');
    const tuition = s.lines.find((l) => l.feeHeadId === 'TUITION')!;
    expect(tuition.charged).toBe(150);
    expect(tuition.paid).toBe(150);
    expect(tuition.balance).toBe(0);
  });

  it('ignores UNPAID challans in feeStatement and breakdown while preserving billedTotal', () => {
    const unpaid: Payment = {
      receiptNo: 'RCPT-2',
      studentId: '76',
      studentName: 'Ayesha',
      classLabel: 'Class 6 - A',
      rollNo: 1,
      paymentDate: '2026-08-08',
      totalAmount: 0,
      billedTotal: 1000,
      status: 'UNPAID',
      method: 'Bank',
      createdBy: 'accounts@test.local',
      lines: [
        {
          feeHeadId: 'ADMISSION',
          headName: 'Admission fee',
          sessionYear: '2026',
          periodLabel: '2026',
          grossAmount: 1000,
          discountAmount: 0,
          amountPaid: 0,
          billedAmount: 1000,
          pendingDiscount: 0,
        },
      ],
    };
    const paid = receipt('RCPT-1', [line('TUITION', 300)]);
    const s = statement([paid, unpaid], 8, 'Regular');
    expect(s.paid).toBe(300);
    expect(s.lines.find((l) => l.feeHeadId === 'ADMISSION')!.balance).toBe(1000);
    expect(receiptBilledTotal(unpaid)).toBe(1000);

    const bd = breakdown([paid, unpaid]);
    expect(bd.total).toBe(300);
    expect(bd.receipts).toBe(1);
    expect(bd.unpaidCount).toBe(1);
  });

  it('charges PER_ABSENCE fees by absent days without waiver even on Scholarship', () => {
    const absHeads = [...HEADS, head('ABSENCE_FINE', 'Absence Fine', 'PER_ABSENCE')];
    const absStructure = [...STRUCTURE, rate('ABSENCE_FINE', 25)];
    const s = feeStatement(
      absHeads,
      absStructure,
      [],
      'Class 6',
      '2026',
      1,
      'Scholarship',
      0,
      4,
    );
    const fine = s.lines.find((l) => l.feeHeadId === 'ABSENCE_FINE')!;
    expect(fine).toMatchObject({
      frequency: 'PER_ABSENCE',
      rate: 25,
      periods: 4,
      charged: 100,
      waived: 0,
      balance: 100,
    });
  });

  it('defaults EXAM heads to 2 terms (Half Yearly & Annual) even when Exams list has 1 or 3 exams', () => {
    const examHead = head('EXAM', 'Examination Fee', 'EXAM');
    const examOneTerm = { ...head('HALF', 'Half Yearly Exam', 'EXAM'), terms: 1 };
    const oneExam = [{ examId: 'hy', examName: 'Half Yearly Exam', examYear: '2026', periodLabel: 'HALF_YEARLY_EXAM-2026', published: true, sortOrder: 1 }];
    const threeExams = [
      ...oneExam,
      { examId: 'an', examName: 'Annual Exam', examYear: '2026', periodLabel: 'ANNUAL_EXAM-2026', published: true, sortOrder: 2 },
      { examId: 'ts', examName: 'Test Exam', examYear: '2026', periodLabel: 'TEST_EXAM-2026', published: false, sortOrder: 3 },
    ];

    expect(examTermCount(examHead, oneExam, '2026')).toBe(2);
    expect(examPeriodLabels(examHead, oneExam, '2026')).toEqual([
      'HALF_YEARLY_EXAM-2026',
      'ANNUAL_EXAM-2026',
    ]);
    expect(examPeriodLabels(examHead, threeExams, '2026')).toEqual([
      'HALF_YEARLY_EXAM-2026',
      'ANNUAL_EXAM-2026',
    ]);
    expect(examPeriodLabels(examOneTerm, threeExams, '2026')).toEqual(['HALF_YEARLY_EXAM-2026']);
    expect(examTermCount({ ...examHead, terms: 0 }, threeExams, '2026')).toBe(3);
  });

  it('counts monthly tuition from the admission month onward', () => {
    expect(monthlyStartIndex('2026', undefined)).toBe(0);
    expect(monthlyStartIndex('2026', '2025-05-12')).toBe(0);
    expect(monthlyStartIndex('2026', '2026-07-10')).toBe(6);
    expect(monthlyStartIndex('2026', '2027-01-05')).toBe(12);
    expect(billableMonthIndices('2026', '2026-08-13', 11)).toEqual([7, 8, 9, 10, 11]);
    expect(monthsCountedFor('2026', '2026-08-13')).toBe(
      billableMonthIndices('2026', '2026-08-13').length,
    );
    expect(totalAbsentDaysFor({ importedAbsentDays: { '2026': 26 } }, '2026', 2)).toBe(28);

    const labHeads = [...HEADS, head('LABFEE', 'Lab Fee', 'MONTHLY')];
    const labStruct = [...STRUCTURE, rate('LABFEE', 20)];
    const stmt = feeStatement(
      labHeads,
      labStruct,
      [],
      'Class 6',
      '2026',
      12,
      'Regular',
      0,
      0,
      2,
      6,
      false,
    );
    expect(stmt.lines.find((l) => l.feeHeadId === 'TUITION')!.charged).toBe(1800);
    expect(stmt.lines.find((l) => l.feeHeadId === 'LABFEE')!.charged).toBe(240);
    expect(stmt.lines.find((l) => l.feeHeadId === 'ADMISSION')!.charged).toBe(0);

    const ineligible = feeStatement(
      labHeads, labStruct, [], 'Class 6', '2026', 12, 'Regular', 0, 0, 2, 0, true, false,
    );
    expect(ineligible.charged).toBe(0);
    expect(ineligible.outstanding).toBe(0);
  });

  it('excludes future-session and future-admission students from past-session billing', async () => {
    const { isStudentEnrolledInSession } = await import('./fees');
    expect(isStudentEnrolledInSession({ session: '2027' }, '2026')).toBe(false);
    expect(isStudentEnrolledInSession({ admissionDate: '2027-01-05' }, '2026')).toBe(false);
    expect(isStudentEnrolledInSession({ session: '2027', admissionDate: '2027-01-05' }, '2027')).toBe(true);
    expect(isStudentEnrolledInSession({ session: '2026' }, '2026')).toBe(true);
    expect(isStudentEnrolledInSession({}, '2026')).toBe(true);
  });

  it('resolves previous session rate amounts for Fee Setup prefilling', async () => {
    const { previousSessionAmounts, previousSessionYear, structureId } = await import('./fees');
    const struct = [
      { id: structureId('TUITION', 'Class 7', '2026'), feeHeadId: 'TUITION', className: 'Class 7', sessionYear: '2026', amount: 300 },
      { id: structureId('EXAM', 'Class 7', '2025'), feeHeadId: 'EXAM', className: 'Class 7', sessionYear: '2025', amount: 500 },
    ];
    expect(previousSessionYear(struct, '2027')).toBe('2026');
    expect(previousSessionYear([], '2027')).toBe('2026');
    expect(previousSessionAmounts(HEADS, struct, 'Class 7', '2026')).toEqual({
      TUITION: '300',
      ADMISSION: '',
      EXAM: '',
    });
  });
});
