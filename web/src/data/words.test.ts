import { describe, expect, it } from 'vitest';
import { summarizeChallanLines, takaInWords } from './words';
import type { PaymentLine } from './fees';

describe('takaInWords', () => {
  it('converts common taka amounts to words cleanly', () => {
    expect(takaInWords(0)).toBe('Zero Taka Only');
    expect(takaInWords(4850)).toBe('Four Thousand Eight Hundred Fifty Taka Only');
    expect(takaInWords(125000)).toBe('One Lakh Twenty Five Thousand Taka Only');
    expect(takaInWords(250.5)).toBe('Two Hundred Fifty Taka and Fifty Paisa Only');
  });
});

describe('summarizeChallanLines', () => {
  const line = (feeHeadId: string, headName: string, periodLabel: string, amountPaid: number): PaymentLine => ({
    feeHeadId,
    headName,
    sessionYear: '2026',
    periodLabel,
    grossAmount: amountPaid,
    discountAmount: 0,
    amountPaid,
  });

  it('keeps single-period lines intact and collapses multi-month heads into one compact row', () => {
    const items = summarizeChallanLines([
      line('TUITION', 'Monthly Tuition Fee', 'JAN-2026', 200),
      line('TUITION', 'Monthly Tuition Fee', 'FEB-2026', 200),
      line('TUITION', 'Monthly Tuition Fee', 'MAR-2026', 200),
      line('EXAM', 'Examination Fee', 'HALF_YEARLY-2026', 600),
    ]);
    expect(items).toEqual([
      {
        feeHeadId: 'TUITION',
        headName: 'Monthly Tuition Fee',
        periodSummary: 'JAN-2026 .. MAR-2026 (3)',
        grossAmount: 600,
        discountAmount: 0,
        amountPaid: 600,
        billedAmount: 600,
        pendingDiscount: 0,
      },
      {
        feeHeadId: 'EXAM',
        headName: 'Examination Fee',
        periodSummary: 'HALF_YEARLY-2026',
        grossAmount: 600,
        discountAmount: 0,
        amountPaid: 600,
        billedAmount: 600,
        pendingDiscount: 0,
      },
    ]);
  });

  it('preserves billedAmount and pendingDiscount on UNPAID challan lines', () => {
    const items = summarizeChallanLines([
      {
        feeHeadId: 'TUITION',
        headName: 'Monthly Tuition Fee',
        sessionYear: '2026',
        periodLabel: 'JAN-2026',
        grossAmount: 500,
        discountAmount: 0,
        amountPaid: 0,
        billedAmount: 400,
        pendingDiscount: 100,
      },
    ]);
    expect(items[0]).toMatchObject({
      grossAmount: 500,
      amountPaid: 0,
      billedAmount: 400,
      pendingDiscount: 100,
    });
  });
});
