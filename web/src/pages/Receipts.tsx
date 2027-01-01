import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { formatClassLabel, listClasses, todayInDhaka } from '../data/attendance';
import { feeClassesFor } from '../data/classteacher';
import { type Payment, breakdown, deletePayment, isPaymentUnpaid, money, paymentsBetween, receiptBilledTotal } from '../data/fees';

/**
 * Receipts and the day's collection on one page: the same question asked two
 * ways — what came in, and which receipts make it up. Defaults to today.
 */
export default function Receipts({ archiveSession }: { archiveSession?: string } = {}) {
  const { access } = useAuth();
  const isClassTeacher = access.kind === 'staff' && access.role === 'CLASS_TEACHER';
  const canDeleteUnpaid = access.kind === 'staff'
    && (access.role === 'ADMIN' || access.role === 'ACCOUNTS' || access.role === 'CLASS_TEACHER');
  const myEmail = access.kind === 'staff' ? access.email.trim().toLowerCase() : '';
  const [from, setFrom] = useState(() => (archiveSession ? `${archiveSession}-01-01` : todayInDhaka()));
  const [to, setTo] = useState(() => (archiveSession ? `${archiveSession}-12-31` : todayInDhaka()));
  const [rows, setRows] = useState<Payment[]>([]);
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');
  const [confirmReceiptNo, setConfirmReceiptNo] = useState<string | null>(null);
  const [deletingNo, setDeletingNo] = useState<string | null>(null);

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
      setProblem(`Could not delete unpaid receipt ${receiptNo}. Ensure you have permission and rules are deployed.`);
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
        if (live) setProblem('Could not read the receipts. Only authorized staff may.');
      })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [from, to, isClassTeacher, access, myEmail, archiveSession]);

  const sum = breakdown(rows);
  const sameDay = from === to;

  return (
    <div className="wrap">
      <div className="card no-print">
        <h1>Receipts</h1>
        <h2>{archiveSession ? `Session ${archiveSession} · ` : ''}{sameDay ? `Collection on ${from}` : `Collection from ${from} to ${to}`}</h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="f">From</label>
            <input id="f" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="t">To</label>
            <input id="t" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>
        {problem && <div className="err">{problem}</div>}
      </div>

      <div className="card">
        <h2>
          {busy
            ? 'Working…'
            : `${sum.receipts} paid receipt${sum.receipts === 1 ? '' : 's'}${
                sum.unpaidCount > 0 ? ` · ${sum.unpaidCount} unpaid challan${sum.unpaidCount === 1 ? '' : 's'}` : ''
              }`}
        </h2>
        <div className="tiles">
          <div className="tile">
            <div className="tile-value">{money(sum.total)}</div>
            <div className="tile-label">collected</div>
          </div>
          {sum.byMethod.map((m) => (
            <div className="tile" key={m.method}>
              <div className="tile-value">{money(m.amount)}</div>
              <div className="tile-label">{m.method}</div>
            </div>
          ))}
        </div>

        {sum.byHead.length > 0 && (
          <>
            <h2 style={{ marginTop: 18 }}>By fee head</h2>
            {sum.byHead.map((h) => (
              <div className="row" key={h.feeHeadId}>
                <span>{h.headName}</span>
                <span>{money(h.amount)}</span>
              </div>
            ))}
          </>
        )}
      </div>

      <div className="card">
        <h2>Receipts</h2>
        {!busy && rows.length === 0 && (
          <p style={{ color: 'var(--muted)', margin: 0 }}>Nothing was collected in this period.</p>
        )}
        {rows.map((p) => {
          const unpaid = isPaymentUnpaid(p);
          const displayAmount = unpaid ? receiptBilledTotal(p) : p.totalAmount;
          const confirming = confirmReceiptNo === p.receiptNo;
          const deleting = deletingNo === p.receiptNo;
          return (
            <div className="row" key={p.receiptNo} style={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ color: 'var(--ink)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Link to={`/fees/receipts/${p.receiptNo}`}>{p.receiptNo}</Link>
                {unpaid && <span className="collect-badge bad">UNPAID</span>}
                <span style={{ color: 'var(--muted)' }}>
                  {p.studentName} · {p.classLabel}
                </span>
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ color: 'var(--muted)' }}>
                  {p.paymentDate} · {p.method}
                </span>
                <strong style={{ color: unpaid ? 'var(--bad)' : undefined }}>
                  {unpaid ? `৳${money(displayAmount)} due` : money(displayAmount)}
                </strong>
                {unpaid && canDeleteUnpaid && !confirming && (
                  <button
                    type="button"
                    className="collect-btn-sm danger"
                    style={{ marginTop: 0 }}
                    disabled={deletingNo !== null}
                    onClick={() => setConfirmReceiptNo(p.receiptNo)}
                  >
                    Delete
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
                      {deleting ? 'Deleting…' : 'Confirm'}
                    </button>
                    <button
                      type="button"
                      className="ghost"
                      style={{ marginTop: 0, padding: '4px 10px', fontSize: 12 }}
                      disabled={deleting}
                      onClick={() => setConfirmReceiptNo(null)}
                    >
                      Cancel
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
