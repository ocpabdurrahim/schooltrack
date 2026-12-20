import type { FeeReportHighlights, HeadHighlight } from '../data/categoryreport';
import { money } from '../data/fees';

type HighlightCardProps = {
  label: string;
  item: Pick<HeadHighlight, 'expected' | 'collected' | 'due'>;
  footer?: string;
};

function HighlightCard({ label, item, footer }: HighlightCardProps) {
  return (
    <div className="catrep-metric">
      <div className="catrep-metric-lbl" style={{ marginBottom: 4 }}>{label}</div>
      <div className="catrep-method-row">
        <span style={{ color: 'var(--muted)' }}>Payable</span>
        <strong>৳{money(item.expected)}</strong>
      </div>
      <div className="catrep-method-row">
        <span style={{ color: 'var(--muted)' }}>Paid</span>
        <strong style={{ color: 'var(--accent-ink)' }}>৳{money(item.collected)}</strong>
      </div>
      <div className="catrep-method-row">
        <span style={{ color: 'var(--muted)' }}>Due</span>
        <strong style={{ color: item.due > 0 ? 'var(--bad)' : 'var(--accent-ink)' }}>
          ৳{money(item.due)}
        </strong>
      </div>
      {footer && <div className="catrep-metric-sub" style={{ marginTop: 4 }}>{footer}</div>}
    </div>
  );
}

/**
 * Shared 4-card breakdown row for Fee Collection Reports:
 * Base Fees, Absence Fine, Exam Fee, and Tuition / Collection progress.
 */
export default function FeeHighlightsRow({
  highlights,
  fineOverride,
  studentCounts,
}: {
  highlights: FeeReportHighlights;
  fineOverride?: Pick<HeadHighlight, 'expected' | 'collected' | 'due'>;
  studentCounts?: { total: number; settled: number; partial: number; unpaid: number };
}) {
  const fine = fineOverride ?? highlights.fine;
  const statusFooter = studentCounts
    ? `${highlights.collectionPercent.toFixed(1)}% overall · ${studentCounts.settled} Settled · ${studentCounts.partial} Partial · ${studentCounts.unpaid} Unpaid`
    : `${highlights.collectionPercent.toFixed(1)}% overall collected`;

  return (
    <div className="a4-metrics-row">
      <HighlightCard label="BASE FEES (EXCL. FINE)" item={highlights.base} />
      <HighlightCard label="TOTAL FINE (ABSENCE)" item={fine} />
      <HighlightCard label="TOTAL EXAM FEE" item={highlights.exam} />
      <HighlightCard label="TUITION & PROGRESS" item={highlights.tuition} footer={statusFooter} />
    </div>
  );
}
