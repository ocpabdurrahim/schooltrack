import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { formatClassLabel, listClasses, todayInDhaka } from '../data/attendance';
import { feeClassesFor } from '../data/classteacher';
import { type Payment, breakdown, deletePayment, isPaymentUnpaid, paymentsBetween, receiptBilledTotal } from '../data/fees';
import { bi, fmtMoney, fmtNum, studentDisplayName, tr, trClassName, trFeeHead, useLang } from '../i18n';
import { isAdminRole } from '../data/roles';

/**
 * Receipts and the day's collection on one page: the same question asked two
 * ways — what came in, and which receipts make it up. Defaults to today.
 */
export default function Receipts({ archiveSession }: { archiveSession?: string } = {}) {
  const lang = useLang();
  const { access } = useAuth();
  const isClassTeacher = access.kind === 'staff' && access.role === 'CLASS_TEACHER';
  const canDeleteUnpaid = access.kind === 'staff'
    && (isAdminRole(access.role) || access.role === 'ACCOUNTS' || access.role === 'CLASS_TEACHER');
  const myEmail = access.kind === 'staff' ? access.email.trim().toLowerCase() : '';
  const [from, setFrom] = useState(() => (archiveSession ? `${archiveSession}-01-01` : todayInDhaka()));
  const [to, setTo] = useState(() => (archiveSession ? `${archiveSession}-12-31` : todayInDhaka()));
  const [rows, setRows] = useState<Payment[]>([]);
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');
  const [confirmReceiptNo, setConfirmReceiptNo] = useState<string | null>(null);
  const [deletingNo, setDeletingNo] = useState<string | null>(null);

  const trClassLabel = (lbl: string) => {
    const idx = lbl.indexOf(' - ');
    return idx > -1 ? `${trClassName(lbl.slice(0, idx), lang)} - ${lbl.slice(idx + 3)}` : trClassName(lbl, lang);
  };
  const trMethod = (m: string) => (m === 'Cheque' ? bi('Cheque', 'চেক', lang) : tr(m, lang));

  useEffect(() => {
    if (archiveSession) {
      setFrom(`${archiveSession}-01-01`);
      setTo(`${archiveSession}-12-31`);
    }
  }, [archiveSession]);

  async function handleDeleteUnpaid(receiptNo: string) {
    setDeletingNo(receiptNo);
    setProblem('');
    try {
      await deletePayment(receiptNo);
      setRows((prev) => prev.filter((item) => item.receiptNo !== receiptNo));
      setConfirmReceiptNo(null);
    } catch {
      setProblem(bi(
        `Could not delete unpaid receipt ${receiptNo}. Ensure you have permission and rules are deployed.`,
        `অপরিশোধিত রসিদ ${fmtNum(receiptNo, lang)} মুছে ফেলা যায়নি। আপনার অনুমতি রয়েছে কিনা এবং নিয়মাবলি সক্রিয় আছে কিনা দেখুন।`,
        lang,
      ));
    } finally {
      setDeletingNo(null);
    }
  }

  useEffect(() => {
    let live = true;
    setBusy(true);
    Promise.all([
      paymentsBetween(from, to),
      isClassTeacher ? listClasses().catch(() => []) : Promise.resolve([]),
    ])
      .then(([r, cls]) => {
        if (!live) return;
        const sessionFiltered = archiveSession
          ? r.filter((p) => ((p.lines ?? []).length > 0
            ? p.lines.some((l) => l.sessionYear === archiveSession)
            : p.paymentDate.startsWith(archiveSession)))
          : r;
        if (isClassTeacher) {
          const mine = feeClassesFor(access, cls);
          const labels = new Set(mine.map((c) => formatClassLabel(c.className, c.section)));
          setRows(sessionFiltered.filter((p) => labels.has(p.classLabel) || p.createdBy.trim().toLowerCase() === myEmail));
        } else {
          setRows(sessionFiltered);
        }
        setProblem('');
      })
      .catch(() => {
        if (live) {
          setProblem(bi(
            'Could not read the receipts. Only authorized staff may.',
            'রসিদগুলো পড়া যায়নি। কেবল অনুমোদিত কর্মচারীরাই এটি দেখতে পারবেন।',
            lang,
          ));
        }
      })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [from, to, isClassTeacher, access, myEmail, archiveSession]);

  const sum = breakdown(rows);
  const sameDay = from === to;

  return (
    <div className="wrap">
      <div className="card no-print">
        <h1>{tr('Receipts', lang)}</h1>
        <h2>
          {archiveSession ? `${tr(`Session ${archiveSession}`, lang)} · ` : ''}
          {sameDay ? tr(`Collection on ${from}`, lang) : tr(`Collection from ${from} to ${to}`, lang)}
        </h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="f">{bi('From', 'হতে', lang)}</label>
            <input id="f" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="t">{bi('To', 'পর্যন্ত', lang)}</label>
            <input id="t" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>
        {problem && <div className="err">{problem}</div>}
      </div>

      <div className="card">
        <h2>
          {busy
            ? tr('Working…', lang)
            : bi(
              `${sum.receipts} paid receipt${sum.receipts === 1 ? '' : 's'}${
                sum.unpaidCount > 0 ? ` · ${sum.unpaidCount} unpaid challan${sum.unpaidCount === 1 ? '' : 's'}` : ''
              }`,
              `${fmtNum(sum.receipts, lang)}টি পরিশোধিত রসিদ${
                sum.unpaidCount > 0 ? ` · ${fmtNum(sum.unpaidCount, lang)}টি অপরিশোধিত চালান` : ''
              }`,
              lang,
            )}
        </h2>
        <div className="tiles">
          <div className="tile">
            <div className="tile-value">{fmtMoney(sum.total, lang)}</div>
            <div className="tile-label">{bi('collected', 'আদায়কৃত', lang)}</div>
          </div>
          {sum.byMethod.map((m) => (
            <div className="tile" key={m.method}>
              <div className="tile-value">{fmtMoney(m.amount, lang)}</div>
              <div className="tile-label">{trMethod(m.method)}</div>
            </div>
          ))}
        </div>

        {sum.byHead.length > 0 && (
          <>
            <h2 style={{ marginTop: 18 }}>{bi('By fee head', 'খাত অনুযায়ী আদায়', lang)}</h2>
            {sum.byHead.map((h) => (
              <div className="row" key={h.feeHeadId}>
                <span>{trFeeHead(h.headName, lang)}</span>
                <span>{fmtMoney(h.amount, lang)}</span>
              </div>
            ))}
          </>
        )}
      </div>

      <div className="card">
        <h2>{tr('Receipts', lang)}</h2>
        {!busy && rows.length === 0 && (
          <p style={{ color: 'var(--muted)', margin: 0 }}>
            {bi('Nothing was collected in this period.', 'এই সময়ে কোনো ফি আদায় হয়নি।', lang)}
          </p>
        )}
        {rows.map((p) => {
          const unpaid = isPaymentUnpaid(p);
          const displayAmount = unpaid ? receiptBilledTotal(p) : p.totalAmount;
          const confirming = confirmReceiptNo === p.receiptNo;
          const deleting = deletingNo === p.receiptNo;
          return (
            <div className="row" key={p.receiptNo} style={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ color: 'var(--ink)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Link to={`/fees/receipts/${p.receiptNo}`}>{fmtNum(p.receiptNo, lang)}</Link>
                {unpaid && <span className="collect-badge bad">{tr('UNPAID', lang)}</span>}
                <span style={{ color: 'var(--muted)' }}>
                  {studentDisplayName(p.studentName, lang)} · {trClassLabel(p.classLabel)}
                </span>
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ color: 'var(--muted)' }}>
                  {fmtNum(p.paymentDate, lang)} · {trMethod(p.method)}
                </span>
                <strong style={{ color: unpaid ? 'var(--bad)' : undefined }}>
                  {unpaid
                    ? bi(`৳${fmtMoney(displayAmount, lang)} due`, `৳${fmtMoney(displayAmount, lang)} বকেয়া`, lang)
                    : fmtMoney(displayAmount, lang)}
                </strong>
                {unpaid && canDeleteUnpaid && !confirming && (
                  <button
                    type="button"
                    className="collect-btn-sm danger"
                    style={{ marginTop: 0 }}
                    disabled={deletingNo !== null}
                    onClick={() => setConfirmReceiptNo(p.receiptNo)}
                  >
                    {tr('Delete', lang)}
                  </button>
                )}
                {unpaid && canDeleteUnpaid && confirming && (
                  <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                    <button
                      type="button"
                      className="collect-btn-sm danger"
                      style={{ marginTop: 0 }}
                      disabled={deleting}
                      onClick={() => void handleDeleteUnpaid(p.receiptNo)}
                    >
                      {deleting ? bi('Deleting…', 'মুছে ফেলা হচ্ছে…', lang) : tr('Confirm', lang)}
                    </button>
                    <button
                      type="button"
                      className="ghost"
                      style={{ marginTop: 0, padding: '4px 10px', fontSize: 12 }}
                      disabled={deleting}
                      onClick={() => setConfirmReceiptNo(null)}
                    >
                      {tr('Cancel', lang)}
                    </button>
                  </span>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
