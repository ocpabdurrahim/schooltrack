import {
  type Collectable,
  type FeeHead,
  type Frequency,
  type PaymentLine,
  outstanding,
} from './fees';

const round2 = (n: number) => Math.round(n * 100) / 100;

export type FeeHeadGroup = {
  /** sessionYear + feeHeadId: the same head in two years is two rows. */
  key: string;
  sessionYear: string;
  head: FeeHead;
  periods: Collectable[];
  unpaid: Collectable[];
  cardRate: number;
  baseRate: number;
  waivedPerUnit: number;
  paidAmount: number;
  paidDiscount: number;
  remainingAmount: number;
  remainingQty: number;
  paidPeriodsCount: number;
  isFullyPaid: boolean;
  defaultQty: number;
};

export type BuilderRowState = {
  checked: boolean;
  unitRate: string;
  qty: string;
  discount: string;
};

export type CustomFeeItem = {
  id: string;
  feeHeadId: string;
  periodLabel: string;
  unitRate: string;
  qty: string;
  discount: string;
  checked: boolean;
};

export type AnnualSummary = {
  netAnnualTotal: number;
  totalPaid: number;
  totalDiscount: number;
  remainingDue: number;
};

export type QtyPreset = { label: string; qty: number; primary?: boolean };

export function freqBadgeLabel(freq: Frequency): string {
  if (freq === 'MONTHLY') return 'Monthly';
  if (freq === 'EXAM') return 'Per Exam';
  if (freq === 'PER_ABSENCE') return 'Per Absence';
  return 'Annual';
}

export function qtyUnitLabel(freq: Frequency): string {
  if (freq === 'MONTHLY') return 'Months';
  if (freq === 'EXAM') return 'Terms';
  if (freq === 'PER_ABSENCE') return 'Days';
  return 'Times / Year';
}

/**
 * Groups period-level Collectables by fee head while keeping exact period
 * ordering so expanding any quantity back into PaymentLine[] stays 100%
 * aligned with Dues, StudentFees, and Receipts.
 */
export function groupCollectables(rows: readonly Collectable[]): FeeHeadGroup[] {
  const byHead = new Map<string, Collectable[]>();
  for (const c of rows) {
    const key = `${c.sessionYear ?? ''}|${c.head.feeHeadId}`;
    const list = byHead.get(key);
    if (list) list.push(c);
    else byHead.set(key, [c]);
  }

  const out: FeeHeadGroup[] = [];
  for (const periods of byHead.values()) {
    const head = periods[0].head;
    const unpaid = periods.filter((c) => outstanding(c) > 0);
    const ref = unpaid[0] ?? periods[0];
    const baseRate = ref.unitRate !== undefined && ref.unitRate > 0 ? ref.unitRate : ref.grossAmount;
    const waivedPerUnit = ref.unitRate !== undefined && ref.unitRate > 0 ? 0 : ref.waived;
    const cardRate = round2(baseRate + waivedPerUnit);
    const paidAmount = round2(periods.reduce((t, c) => t + c.paid, 0));
    const paidDiscount = round2(periods.reduce((t, c) => t + c.discount, 0));
    const remainingAmount = round2(periods.reduce((t, c) => t + outstanding(c), 0));
    const isFullyPaid = remainingAmount <= 0 || unpaid.length === 0;
    const remainingQty = isFullyPaid
      ? 0
      : baseRate > 0
        ? round2(remainingAmount / baseRate)
        : unpaid.length;
    const paidPeriodsCount = periods.length - unpaid.length;
    const defaultQty = isFullyPaid
      ? 0
      : head.frequency === 'PER_ABSENCE'
        ? remainingQty
        : remainingQty >= 1
          ? 1
          : remainingQty;

    out.push({
      key: `${periods[0].sessionYear ?? ''}|${head.feeHeadId}`,
      sessionYear: periods[0].sessionYear ?? '',
      head,
      periods,
      unpaid,
      cardRate,
      baseRate,
      waivedPerUnit,
      paidAmount,
      paidDiscount,
      remainingAmount,
      remainingQty,
      paidPeriodsCount,
      isFullyPaid,
      defaultQty,
    });
  }
  return out;
}

export function initialBuilderRows(groups: readonly FeeHeadGroup[]): Record<string, BuilderRowState> {
  return Object.fromEntries(
    groups.map((g) => [
      g.key,
      {
        checked: !g.isFullyPaid,
        unitRate: g.baseRate.toFixed(2),
        qty: String(g.defaultQty),
        discount: '0',
      },
    ]),
  );
}

export function qtyPresetsFor(group: FeeHeadGroup): QtyPreset[] {
  if (group.isFullyPaid || group.remainingQty <= 0) return [];
  const rem = group.remainingQty;

  if (group.head.frequency === 'MONTHLY') {
    const std = [1, 3, 6, 12];
    const presets: QtyPreset[] = std
      .filter((q) => q <= rem)
      .map((q) => ({ label: `${q} mo${q > 1 ? 's' : ''}`, qty: q }));
    if (!std.includes(rem)) {
      presets.push({
        label: `Remaining (${rem} mo${rem === 1 ? '' : 's'})`,
        qty: rem,
        primary: true,
      });
    }
    return presets;
  }

  if (group.head.frequency === 'EXAM') {
    const whole = Math.floor(rem);
    const presets: QtyPreset[] = [];
    for (let t = 1; t <= Math.min(2, whole); t++) {
      presets.push({ label: `${t} Term${t > 1 ? 's' : ''}`, qty: t });
    }
    if (rem > 2 || rem !== whole) {
      presets.push({
        label: `Remaining (${rem})`,
        qty: rem,
        primary: true,
      });
    }
    return presets;
  }

  if (group.head.frequency === 'PER_ABSENCE') {
    const presets: QtyPreset[] = [];
    if (rem > 1) presets.push({ label: '1 day', qty: 1 });
    presets.push({
      label: `All (${rem} day${rem === 1 ? '' : 's'})`,
      qty: rem,
      primary: true,
    });
    return presets;
  }

  if (rem < 1 || group.paidAmount > 0 || group.paidDiscount > 0) {
    return [{
      label: `Remaining (${rem}x)`,
      qty: rem,
      primary: true,
    }];
  }
  return [
    { label: '0.5x (Half)', qty: 0.5 },
    { label: '1x (Full)', qty: 1 },
  ];
}

/** Human summary of which period labels the selected qty covers. */
export function selectedPeriodSummary(group: FeeHeadGroup, qty: number): string {
  if (group.isFullyPaid) {
    return group.periods.map((p) => p.periodLabel).join(', ');
  }
  if (qty <= 0) return `${group.unpaid.length} unpaid period(s) available`;
  const count = Math.min(group.unpaid.length, Math.max(1, Math.ceil(qty)));
  const slice = group.unpaid.slice(0, count).map((p) => p.periodLabel);
  if (slice.length <= 3) return slice.join(', ');
  return `${slice[0]} .. ${slice[slice.length - 1]} (${slice.length})`;
}

export function calcRowTotals(state: Pick<BuilderRowState, 'unitRate' | 'qty' | 'discount'>) {
  const rate = Math.max(0, Number(state.unitRate) || 0);
  const qty = Math.max(0, Number(state.qty) || 0);
  const gross = round2(rate * qty);
  const discount = Math.min(gross, Math.max(0, round2(Number(state.discount) || 0)));
  const subtotal = Math.max(0, round2(gross - discount));
  return { gross, discount, subtotal };
}

export function annualSummaryFor(groups: readonly FeeHeadGroup[]): AnnualSummary {
  let netAnnualTotal = 0;
  let totalPaid = 0;
  let totalDiscount = 0;
  let remainingDue = 0;
  for (const g of groups) {
    for (const c of g.periods) netAnnualTotal += c.grossAmount;
    totalPaid += g.paidAmount;
    totalDiscount += g.paidDiscount;
    remainingDue += g.remainingAmount;
  }
  return {
    netAnnualTotal: round2(netAnnualTotal),
    totalPaid: round2(totalPaid),
    totalDiscount: round2(totalDiscount),
    remainingDue: round2(remainingDue),
  };
}

/**
 * Expands a checked FeeHeadGroup row into period-level PaymentLines so receipts,
 * Dues, and StudentFees stay 100% consistent.
 */
export function expandGroupToLines(
  group: FeeHeadGroup,
  state: BuilderRowState | undefined,
  sessionYear: string,
): PaymentLine[] {
  if (!state || !state.checked || group.isFullyPaid) return [];
  const rate = Math.max(0, Number(state.unitRate) || 0);
  const qty = Math.max(0, Number(state.qty) || 0);
  if (rate <= 0 || qty <= 0) return [];

  const targetGross = round2(rate * qty);
  const targetDiscount = Math.min(
    targetGross,
    Math.max(0, round2(Number(state.discount) || 0)),
  );
  const rateOverridden = Math.abs(rate - group.baseRate) >= 0.005;
  const scale = group.baseRate > 0 ? rate / group.baseRate : 1;

  const allocs: { c: Collectable; grossShare: number }[] = [];
  let left = targetGross;
  for (let i = 0; i < group.unpaid.length && left > 0.0001; i++) {
    const c = group.unpaid[i];
    const cap = rateOverridden
      ? round2(outstanding(c) * scale)
      : outstanding(c);
    const take = round2(Math.min(cap, left));
    if (take <= 0) continue;
    allocs.push({ c, grossShare: take });
    left = round2(left - take);
  }
  if (left > 0.005 && allocs.length > 0) {
    const last = allocs[allocs.length - 1];
    last.grossShare = round2(last.grossShare + left);
  }
  if (allocs.length === 0) return [];

  const allocSum = round2(allocs.reduce((t, a) => t + a.grossShare, 0));
  let discLeft = targetDiscount;
  const lines: PaymentLine[] = [];
  for (let i = 0; i < allocs.length; i++) {
    const { c, grossShare } = allocs[i];
    const disc = i === allocs.length - 1
      ? Math.min(grossShare, round2(discLeft))
      : Math.min(grossShare, round2((targetDiscount * grossShare) / (allocSum || 1)));
    discLeft = round2(discLeft - disc);
    const paid = round2(Math.max(0, grossShare - disc));
    if (paid <= 0 && disc <= 0) continue;

    lines.push({
      feeHeadId: group.head.feeHeadId,
      headName: group.head.headName,
      sessionYear: group.sessionYear || sessionYear,
      periodLabel: c.periodLabel,
      grossAmount: rateOverridden ? round2(rate) : c.unitRate ? round2(grossShare) : c.grossAmount,
      discountAmount: disc,
      amountPaid: paid,
    });
  }
  return lines;
}

export function buildCustomLine(
  item: CustomFeeItem,
  head: FeeHead | undefined,
  sessionYear: string,
): PaymentLine | null {
  if (!item.checked || !head) return null;
  const period = item.periodLabel.trim().toUpperCase();
  if (!period) return null;
  const { gross, discount, subtotal } = calcRowTotals(item);
  if (gross <= 0 || (subtotal <= 0 && discount <= 0)) return null;
  return {
    feeHeadId: head.feeHeadId,
    headName: head.headName,
    sessionYear,
    periodLabel: period,
    grossAmount: gross,
    discountAmount: discount,
    amountPaid: subtotal,
  };
}
