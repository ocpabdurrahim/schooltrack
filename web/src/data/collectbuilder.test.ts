import { describe, expect, it } from 'vitest';
import type { Collectable, FeeHead } from './fees';
import {
  annualSummaryFor,
  buildCustomLine,
  calcRowTotals,
  expandGroupToLines,
  freqBadgeLabel,
  groupCollectables,
  initialBuilderRows,
  qtyPresetsFor,
  qtyUnitLabel,
  selectedPeriodSummary,
} from './collectbuilder';

const head = (id: string, name: string, frequency: FeeHead['frequency'], sortOrder = 0): FeeHead => ({
  feeHeadId: id,
  headCode: id,
  headName: name,
  frequency,
  active: true,
  sortOrder,
});

const TUITION = head('TUITION', 'Monthly Tuition Fee', 'MONTHLY', 1);
const SESSION = head('SESSION', 'Annual Session Fee', 'ONE_TIME', 2);
const EXAM = head('EXAM', 'Examination Fee', 'EXAM', 3);

const col = (
  h: FeeHead,
  periodLabel: string,
  grossAmount: number,
  paid = 0,
  discount = 0,
  waived = 0,
): Collectable => ({ head: h, periodLabel, grossAmount, waived, paid, discount });

describe('collectbuilder', () => {
  const sampleRows: Collectable[] = [
    col(TUITION, 'JAN-2026', 200, 200, 0),   // paid
    col(TUITION, 'FEB-2026', 200, 100, 0),   // partial (100 left)
    col(TUITION, 'MAR-2026', 200, 0, 0),
    col(TUITION, 'APR-2026', 200, 0, 0),
    col(SESSION, 'SESSION-2026', 1000, 1000, 0), // fully paid
    col(EXAM, 'HALF_YEARLY-2026', 600, 0, 0),
    col(EXAM, 'ANNUAL_EXAM-2026', 600, 0, 0),
  ];

  it('groups collectables by head with paid/remaining counts and quantities', () => {
    const groups = groupCollectables(sampleRows);
    expect(groups.map((g) => g.head.feeHeadId)).toEqual(['TUITION', 'SESSION', 'EXAM']);

    const [tuit, sess, exam] = groups;
    expect(tuit.isFullyPaid).toBe(false);
    expect(tuit.paidAmount).toBe(300);
    expect(tuit.remainingAmount).toBe(500);
    expect(tuit.remainingQty).toBe(2.5);
    expect(tuit.defaultQty).toBe(1);

    expect(sess.isFullyPaid).toBe(true);
    expect(sess.remainingQty).toBe(0);
    expect(sess.defaultQty).toBe(0);

    expect(exam.isFullyPaid).toBe(false);
    expect(exam.remainingAmount).toBe(1200);
    expect(exam.remainingQty).toBe(2);
    expect(exam.defaultQty).toBe(1);
  });

  it('computes annual billing summary across all heads', () => {
    const groups = groupCollectables(sampleRows);
    expect(annualSummaryFor(groups)).toEqual({
      netAnnualTotal: 3000,
      totalPaid: 1300,
      totalDiscount: 0,
      remainingDue: 1700,
    });
  });

  it('generates appropriate qty presets for monthly, exam, and annual fees', () => {
    const groups = groupCollectables(sampleRows);
    expect(qtyPresetsFor(groups[0]).map((p) => p.label)).toEqual(['1 mo', 'Remaining (2.5 mos)']);
    expect(qtyPresetsFor(groups[1])).toEqual([]);
    expect(qtyPresetsFor(groups[2]).map((p) => p.label)).toEqual(['1 Term', '2 Terms']);
  });

  it('expands partial & multi-period selection and discount into exact PaymentLines', () => {
    const groups = groupCollectables(sampleRows);
    const [tuit] = groups;
    const state = {
      checked: true,
      unitRate: '200.00',
      qty: '2',
      discount: '50',
    };
    const lines = expandGroupToLines(tuit, state, '2026');
    expect(lines).toEqual([
      {
        feeHeadId: 'TUITION',
        headName: 'Monthly Tuition Fee',
        sessionYear: '2026',
        periodLabel: 'FEB-2026',
        grossAmount: 200,
        discountAmount: 12.5,
        amountPaid: 87.5,
      },
      {
        feeHeadId: 'TUITION',
        headName: 'Monthly Tuition Fee',
        sessionYear: '2026',
        periodLabel: 'MAR-2026',
        grossAmount: 200,
        discountAmount: 25,
        amountPaid: 175,
      },
      {
        feeHeadId: 'TUITION',
        headName: 'Monthly Tuition Fee',
        sessionYear: '2026',
        periodLabel: 'APR-2026',
        grossAmount: 200,
        discountAmount: 12.5,
        amountPaid: 87.5,
      },
    ]);
    const totalPaid = lines.reduce((s, l) => s + l.amountPaid, 0);
    const totalDisc = lines.reduce((s, l) => s + l.discountAmount, 0);
    expect(totalPaid).toBe(350);
    expect(totalDisc).toBe(50);
  });

  it('keeps initial state unchecked for fully paid heads and checked at defaultQty for unpaid', () => {
    const groups = groupCollectables(sampleRows);
    const init = initialBuilderRows(groups);
    expect(init['|TUITION'].checked).toBe(true);
    expect(init['|TUITION'].qty).toBe('1');
    expect(init['|SESSION'].checked).toBe(false);
    expect(init['|SESSION'].qty).toBe('0');
    expect(init['|EXAM'].checked).toBe(true);
    expect(init['|EXAM'].qty).toBe('1');
    expect(selectedPeriodSummary(groups[2], 1)).toBe('HALF_YEARLY-2026');
    expect(selectedPeriodSummary(groups[2], 2)).toBe('HALF_YEARLY-2026, ANNUAL_EXAM-2026');
  });

  it('keeps the same head in two sessions as separate groups with their own year', () => {
    const rows: Collectable[] = [
      { ...col(TUITION, 'DEC-2026', 500), sessionYear: '2026' },
      { ...col(TUITION, 'JAN-2027', 600), sessionYear: '2027' },
    ];
    const groups = groupCollectables(rows);
    expect(groups.map((g) => g.key)).toEqual(['2026|TUITION', '2027|TUITION']);
    const lines = expandGroupToLines(groups[0], { checked: true, unitRate: '500', qty: '1', discount: '0' }, '2027');
    expect(lines[0].sessionYear).toBe('2026');
  });

  it('calculates row subtotals and builds custom fee lines', () => {
    expect(calcRowTotals({ unitRate: '250', qty: '3', discount: '50' })).toEqual({
      gross: 750,
      discount: 50,
      subtotal: 700,
    });
    const custom = buildCustomLine(
      {
        id: 'c1',
        feeHeadId: 'EXAM',
        periodLabel: 'special-2026',
        unitRate: '300',
        qty: '2',
        discount: '100',
        checked: true,
      },
      EXAM,
      '2026',
    );
    expect(custom).toEqual({
      feeHeadId: 'EXAM',
      headName: 'Examination Fee',
      sessionYear: '2026',
      periodLabel: 'SPECIAL-2026',
      grossAmount: 600,
      discountAmount: 100,
      amountPaid: 500,
    });
  });

  it('groups PER_ABSENCE fines, defaults qty to all unpaid days, and expands into dated lines', () => {
    const FINE = head('ABSENCE_FINE', 'Absence Fine', 'PER_ABSENCE', 4);
    const rows: Collectable[] = [
      { head: FINE, periodLabel: 'ABS-2026-03-10', grossAmount: 20, waived: 0, paid: 20, discount: 0 },
      { head: FINE, periodLabel: 'ABS-2026-03-12', grossAmount: 20, waived: 0, paid: 0, discount: 0 },
      { head: FINE, periodLabel: 'ABS-2026-03-18', grossAmount: 20, waived: 0, paid: 0, discount: 0 },
    ];
    const groups = groupCollectables(rows);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({
      paidAmount: 20,
      remainingAmount: 40,
      remainingQty: 2,
      defaultQty: 2,
      isFullyPaid: false,
    });
    expect(freqBadgeLabel('PER_ABSENCE')).toBe('Per Absence');
    expect(qtyUnitLabel('PER_ABSENCE')).toBe('Days');
    expect(qtyPresetsFor(groups[0]).map((p) => [p.label, p.qty])).toEqual([
      ['1 day', 1],
      ['All (2 days)', 2],
    ]);

    const lines = expandGroupToLines(groups[0], { checked: true, unitRate: '20', qty: '2', discount: '0' }, '2026');
    expect(lines.map((l) => [l.periodLabel, l.amountPaid])).toEqual([
      ['ABS-2026-03-12', 20],
      ['ABS-2026-03-18', 20],
    ]);
  });

  it('supports single-row multi-day imported absence fines with partial collection', () => {
    const FINE = head('ABSENCE_FINE', 'Absence Fine', 'PER_ABSENCE', 4);
    const rows: Collectable[] = [
      { head: FINE, periodLabel: 'ABSENCE-2026', grossAmount: 780, unitRate: 30, waived: 0, paid: 0, discount: 0 },
    ];
    const groups = groupCollectables(rows);
    expect(groups[0]).toMatchObject({
      baseRate: 30,
      remainingAmount: 780,
      remainingQty: 26,
      defaultQty: 26,
    });
    const partial = expandGroupToLines(groups[0], { checked: true, unitRate: '30', qty: '10', discount: '0' }, '2026');
    expect(partial).toEqual([
      {
        feeHeadId: 'ABSENCE_FINE',
        headName: 'Absence Fine',
        sessionYear: '2026',
        periodLabel: 'ABSENCE-2026',
        grossAmount: 300,
        discountAmount: 0,
        amountPaid: 300,
      },
    ]);
  });
});
