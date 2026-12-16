import { type PaymentLine } from './fees';

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = [
  '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety',
];

function underHundred(n: number): string {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}

function underThousand(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  const head = h ? `${ONES[h]} Hundred` : '';
  const tail = rest ? underHundred(rest) : '';
  return [head, tail].filter(Boolean).join(' ');
}

/** Formats a numeric taka amount in English words (South Asian / international grouping). */
export function takaInWords(amount: number): string {
  if (!Number.isFinite(amount) || amount < 0) return 'Zero Taka Only';
  const whole = Math.floor(amount + 1e-6);
  const paisa = Math.round((amount - whole) * 100);

  const wordsForInt = (n: number): string => {
    if (n === 0) return 'Zero';
    const crore = Math.floor(n / 10_000_000);
    const lakh = Math.floor((n % 10_000_000) / 100_000);
    const thousand = Math.floor((n % 100_000) / 1_000);
    const rem = n % 1_000;
    const parts: string[] = [];
    if (crore) parts.push(`${wordsForInt(crore)} Crore`);
    if (lakh) parts.push(`${underHundred(lakh)} Lakh`);
    if (thousand) parts.push(`${underHundred(thousand)} Thousand`);
    if (rem) parts.push(underThousand(rem));
    return parts.join(' ');
  };

  const main = `${wordsForInt(whole)} Taka`;
  return paisa > 0
    ? `${main} and ${underHundred(paisa)} Paisa Only`
    : `${main} Only`;
}

export type ChallanItem = {
  feeHeadId: string;
  headName: string;
  periodSummary: string;
  grossAmount: number;
  discountAmount: number;
  amountPaid: number;
  billedAmount: number;
  pendingDiscount: number;
};

/**
 * Collapses repeated periods of the same head (e.g. 12 months of tuition) into
 * one compact line for the 3-part A4 landscape challan so all 3 copies fit
 * cleanly on one sheet.
 */
export function summarizeChallanLines(lines: readonly PaymentLine[]): ChallanItem[] {
  const byHead = new Map<string, PaymentLine[]>();
  for (const l of lines) {
    const key = l.feeHeadId || l.headName;
    const list = byHead.get(key);
    if (list) list.push(l);
    else byHead.set(key, [l]);
  }

  const out: ChallanItem[] = [];
  for (const group of byHead.values()) {
    const first = group[0];
    const periods = group.map((g) => g.periodLabel).filter(Boolean);
    const periodSummary =
      periods.length === 0
        ? ''
        : periods.length === 1
          ? periods[0]
          : periods.length <= 2
            ? periods.join(', ')
            : `${periods[0]} .. ${periods[periods.length - 1]} (${periods.length})`;

    out.push({
      feeHeadId: first.feeHeadId,
      headName: first.headName,
      periodSummary,
      grossAmount: Math.round(group.reduce((t, g) => t + (Number(g.grossAmount) || 0), 0) * 100) / 100,
      discountAmount: Math.round(group.reduce((t, g) => t + (Number(g.discountAmount) || 0), 0) * 100) / 100,
      amountPaid: Math.round(group.reduce((t, g) => t + (Number(g.amountPaid) || 0), 0) * 100) / 100,
      billedAmount: Math.round(
        group.reduce(
          (t, g) => t + (g.billedAmount !== undefined ? Number(g.billedAmount) || 0 : Number(g.amountPaid) || 0),
          0,
        ) * 100,
      ) / 100,
      pendingDiscount: Math.round(group.reduce((t, g) => t + (Number(g.pendingDiscount) || 0), 0) * 100) / 100,
    });
  }
  return out;
}
