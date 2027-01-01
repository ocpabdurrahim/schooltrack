import type { FeeReportHighlights, HeadHighlight } from '../data/categoryreport';
import { bi, fmtMoney, fmtNum, useLang } from '../i18n';

type HighlightCardProps = {
  label: string;
  item: Pick<HeadHighlight, 'expected' | 'collected' | 'due'>;
  footer?: string;
};

function HighlightCard({ label, item, footer }: HighlightCardProps) {
  const lang = useLang();
  return (
    <div className="catrep-metric">
      <div className="catrep-metric-lbl" style={{ marginBottom: 4 }}>{label}</div>
      <div className="catrep-method-row">
        <span style={{ color: 'var(--muted)' }}>{bi('Payable', 'প্রদেয়', lang)}</span>
        <strong>৳{fmtMoney(item.expected, lang)}</strong>
      </div>
      <div className="catrep-method-row">
        <span style={{ color: 'var(--muted)' }}>{bi('Paid', 'আদায়কৃত', lang)}</span>
        <strong style={{ color: 'var(--accent-ink)' }}>৳{fmtMoney(item.collected, lang)}</strong>
      </div>
      <div className="catrep-method-row">
        <span style={{ color: 'var(--muted)' }}>{bi('Due', 'বকেয়া', lang)}</span>
        <strong style={{ color: item.due > 0 ? 'var(--bad)' : 'var(--accent-ink)' }}>
          ৳{fmtMoney(item.due, lang)}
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
  const lang = useLang();
  const fine = fineOverride ?? highlights.fine;
  const pct = fmtNum(highlights.collectionPercent.toFixed(1), lang);
  const statusFooter = studentCounts
    ? bi(
      `${pct}% overall · ${studentCounts.settled} Settled · ${studentCounts.partial} Partial · ${studentCounts.unpaid} Unpaid`,
      `মোট ${pct}% · ${fmtNum(studentCounts.settled, lang)} জন পরিশোধিত · ${fmtNum(studentCounts.partial, lang)} জন আংশিক · ${fmtNum(studentCounts.unpaid, lang)} জন অপরিশোধিত`,
      lang,
    )
    : bi(`${pct}% overall collected`, `মোট ${pct}% আদায় হয়েছে`, lang);

  return (
    <div className="a4-metrics-row">
      <HighlightCard label={bi('BASE FEES (EXCL. FINE)', 'মূল ফি (জরিমানা ব্যতীত)', lang)} item={highlights.base} />
      <HighlightCard label={bi('TOTAL FINE (ABSENCE)', 'মোট জরিমানা (অনুপস্থিতি)', lang)} item={fine} />
      <HighlightCard label={bi('TOTAL EXAM FEE', 'মোট পরীক্ষার ফি', lang)} item={highlights.exam} />
      <HighlightCard label={bi('TUITION & PROGRESS', 'মাসিক বেতন ও অগ্রগতি', lang)} item={highlights.tuition} footer={statusFooter} />
    </div>
  );
}
