import { Fragment, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../auth';
import { type SchoolSettings, getSettings } from '../data/admin';
import { todayInDhaka } from '../data/attendance';
import {
  type Payment,
  deletePayment,
  getPayment,
  isPaymentUnpaid,
  markReceiptPaid,
  money,
  receiptBilledTotal,
} from '../data/fees';
import { type StudentDetail, getStudent } from '../data/people';
import { normalPrivilege } from '../data/privileges';
import { summarizeChallanLines, takaInWords } from '../data/words';
import { schoolAddressFor, schoolNameFor, useLang } from '../i18n';

type ViewTab = 'challan' | 'detail';

const COPY_DEFS = [
  {
    key: 'bank',
    banner: '[ 1. Bank / Office Copy ]',
    sub: 'To be kept at bank or office upon deposit',
    badgeClass: 'challan-badge-bank',
    note: '• Bank / Office cashier: Receive deposit, seal all 3 copies, retain this copy and return student & school copies.',
  },
  {
    key: 'student',
    banner: '[ 2. Student Copy ]',
    sub: 'To be kept by student / guardian',
    badgeClass: 'challan-badge-student',
    note: '• Student / Guardian: Please preserve this stamped copy carefully as official proof of fee payment.',
  },
  {
    key: 'school',
    banner: '[ 3. School Copy ]',
    sub: 'To be kept in school accounts register',
    badgeClass: 'challan-badge-school',
    note: '• School office: File this copy in the fee accounts ledger against the sequential receipt register.',
  },
] as const;

function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

/** One receipt, rendered as an A4 Landscape 3-part challan and detailed ledger view. */
export default function Receipt() {
  const { receiptNo = '' } = useParams();
  const navigate = useNavigate();
  const { access } = useAuth();
  const lang = useLang();
  const [p, setP] = useState<Payment | null>(null);
  const [school, setSchool] = useState<SchoolSettings | null>(null);
  const [student, setStudent] = useState<StudentDetail | null>(null);
  const [tab, setTab] = useState<ViewTab>('challan');
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');

  // Mark-as-paid and delete controls
  const [showPayBox, setShowPayBox] = useState(false);
  const [payMethod, setPayMethod] = useState('Cash');
  const [payDate, setPayDate] = useState(todayInDhaka());
  const [payRemarks, setPayRemarks] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [actionErr, setActionErr] = useState('');

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [got, s] = await Promise.all([getPayment(receiptNo), getSettings()]);
        if (!live) return;
        setSchool(s);
        if (!got) {
          setState('missing');
          return;
        }
        setP(got);
        setPayMethod(got.method || 'Cash');
        setPayRemarks(got.remarks ?? '');
        setState('ready');
        getStudent(got.studentId)
          .then((st) => { if (live && st) setStudent(st); })
          .catch(() => {});
      } catch {
        if (live) setState('error');
      }
    })();
    return () => { live = false; };
  }, [receiptNo]);

  // Landscape A4 whenever the 3-Part Challan is active; Portrait for Detailed view.
  useEffect(() => {
    if (tab !== 'challan') return undefined;
    const style = document.createElement('style');
    style.textContent = '@page { size: A4 landscape; margin: 5mm 6mm; }';
    document.head.appendChild(style);
    return () => { document.head.removeChild(style); };
  }, [tab]);

  if (state === 'loading') return <div className="wrap"><div className="card">Loading…</div></div>;
  if (state === 'missing') {
    return (
      <div className="wrap"><div className="card">
        <p style={{ margin: 0 }}>No receipt {receiptNo}. <Link to="/fees/receipts">All receipts</Link></p>
      </div></div>
    );
  }
  const unpaid = isPaymentUnpaid(p);
  const canDeleteReceipt = access.kind === 'staff' && (
    access.role === 'ADMIN' ||
    access.role === 'ACCOUNTS' ||
    (unpaid && access.role === 'CLASS_TEACHER')
  );
  if (state === 'error' || !p) {
    return (
      <div className="wrap"><div className="card"><div className="err">
        Could not read that receipt. Only authorized staff or the student&apos;s guardian may.
      </div></div></div>
    );
  }
  const billedTotal = receiptBilledTotal(p);
  const totalGross = Math.round(p.lines.reduce((t, l) => t + (Number(l.grossAmount) || 0), 0) * 100) / 100;
  const discount = Math.round(
    p.lines.reduce(
      (t, l) => t + (unpaid ? (Number(l.pendingDiscount) || 0) : (Number(l.discountAmount) || 0)),
      0,
    ) * 100,
  ) / 100;
  const challanItems = summarizeChallanLines(p.lines);
  const sessions = [...new Set(p.lines.map((l) => l.sessionYear).filter(Boolean))];
  const sessionText = sessions.length ? sessions.join(', ') : (school?.sessionLabel ?? p.paymentDate.slice(0, 4));
  const displaySchoolName = schoolNameFor(school?.instituteName, school?.instituteNameBn, lang) || 'School';
  const displaySchoolAddress = schoolAddressFor(school?.address, school?.addressBn, lang);
  const subParts = [displaySchoolAddress, school?.eiin ? `EIIN: ${school.eiin}` : ''].filter(Boolean);
  const words = takaInWords(unpaid ? billedTotal : p.totalAmount);

  function printChallan() {
    if (tab !== 'challan') {
      setTab('challan');
      setTimeout(() => window.print(), 60);
    } else {
      window.print();
    }
  }

  async function handleMarkPaid() {
    if (!p || !unpaid) return;
    setBusyAction(true);
    setActionErr('');
    try {
      const updated = await markReceiptPaid({
        receiptNo: p.receiptNo,
        method: payMethod,
        paymentDate: payDate,
        remarks: payRemarks,
        paidBy: access.kind === 'staff' ? access.email : '',
      });
      setP(updated);
      setShowPayBox(false);
    } catch {
      setActionErr('Could not mark receipt as paid. Ensure you have permission and rules are deployed.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDelete() {
    if (!p) return;
    setBusyAction(true);
    setActionErr('');
    try {
      await deletePayment(p.receiptNo);
      navigate('/fees/receipts', { replace: true });
    } catch {
      setActionErr('Could not delete receipt. Ensure you have permission and rules are deployed.');
      setBusyAction(false);
    }
  }

  return (
    <div className={`wrap ${tab === 'challan' ? 'challan-wide' : ''}`}>
      {/* Screen Header & View Switcher */}
      <div className="collect-head no-print">
        <div>
          <Link to="/fees/receipts" className="collect-back">← All receipts</Link>
          <h1>Fee Receipt &amp; 3-Part Challan</h1>
          <p className="collect-head-sub">
            Receipt <strong>{p.receiptNo}</strong> ·{' '}
            <Link to={`/students/${p.studentId}`}>{p.studentName}</Link> ({p.classLabel} · Roll {p.rollNo}) ·{' '}
            <span className={`collect-badge ${unpaid ? 'bad' : 'accent'}`}>
              {unpaid ? 'UNPAID CHALLAN' : 'PAID'}
            </span>
          </p>
          {p.receiptNo.startsWith('OFFLINE-') && (
            <p className="hint" style={{ marginTop: 4, color: 'var(--warn-ink, #7a4b00)' }}>
              Saved offline — official receipt number will be assigned automatically once synced online.
            </p>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {unpaid && (
            <button
              type="button"
              style={{ marginTop: 0 }}
              onClick={() => { setConfirmDelete(false); setShowPayBox((v) => !v); }}
              disabled={busyAction}
            >
              Collect / Mark Paid
            </button>
          )}
          <button type="button" style={{ marginTop: 0 }} className={unpaid ? 'ghost' : undefined} onClick={printChallan}>
            Print 3-Part Challan
          </button>
          {tab === 'detail' && (
            <button type="button" className="ghost" style={{ marginTop: 0 }} onClick={() => window.print()}>
              Print Detailed Receipt
            </button>
          )}
          <Link to="/fees/collect" className="collect-btn-outline">Collect Another</Link>
          {canDeleteReceipt && (
            <button
              type="button"
              className="collect-btn-outline danger"
              style={{ marginTop: 0 }}
              onClick={() => { setShowPayBox(false); setConfirmDelete((v) => !v); }}
              disabled={busyAction}
            >
              {unpaid ? 'Delete Unpaid Receipt' : 'Delete'}
            </button>
          )}
        </div>
      </div>

      {actionErr && <div className="err no-print" style={{ marginBottom: 12 }}>{actionErr}</div>}

      {showPayBox && unpaid && (
        <div className="challan-action-panel pay no-print">
          <div style={{ fontWeight: 700, marginBottom: 10, color: 'var(--accent-ink)' }}>
            Collect Payment for Unpaid Challan {p.receiptNo} (Net Payable: ৳{money(billedTotal)})
          </div>
          <div className="collect-grid-pay">
            <div className="collect-field">
              <label htmlFor="rcpt-pm">Payment Method</label>
              <select id="rcpt-pm" value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                {['Cash', 'bKash', 'Nagad', 'Bank', 'Card'].map((x) => (
                  <option key={x} value={x}>{x}</option>
                ))}
              </select>
            </div>
            <div className="collect-field">
              <label htmlFor="rcpt-pd">Payment Date</label>
              <input id="rcpt-pd" type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} />
            </div>
            <div className="collect-field">
              <label htmlFor="rcpt-pr">Remarks / Transaction Ref (Optional)</label>
              <input
                id="rcpt-pr"
                placeholder="e.g. Bank slip or TrxID"
                value={payRemarks}
                onChange={(e) => setPayRemarks(e.target.value)}
              />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 12 }}>
            <button
              type="button"
              className="ghost"
              style={{ marginTop: 0 }}
              onClick={() => setShowPayBox(false)}
              disabled={busyAction}
            >
              Cancel
            </button>
            <button
              type="button"
              style={{ marginTop: 0 }}
              onClick={handleMarkPaid}
              disabled={busyAction}
            >
              {busyAction ? 'Saving Payment…' : `Confirm Paid (৳${money(billedTotal)})`}
            </button>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div className="challan-action-panel danger no-print">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <strong style={{ color: 'var(--bad)' }}>Delete {p.receiptNo}?</strong>
              <div style={{ fontSize: 13, color: 'var(--ink-soft)', marginTop: 2 }}>
                This permanently removes the {unpaid ? 'unpaid challan' : 'paid receipt'} for {p.studentName} from Firestore.
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="ghost"
                style={{ marginTop: 0 }}
                onClick={() => setConfirmDelete(false)}
                disabled={busyAction}
              >
                Cancel
              </button>
              <button
                type="button"
                className="collect-btn-sm danger"
                style={{ padding: '8px 14px', fontSize: 13.5, background: '#fff' }}
                onClick={handleDelete}
                disabled={busyAction}
              >
                {busyAction ? 'Deleting…' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="challan-tabs no-print">
        <button
          type="button"
          className={`challan-tab ${tab === 'challan' ? 'active' : ''}`}
          onClick={() => setTab('challan')}
        >
          3-Part Bank Challan (Print View)
        </button>
        <button
          type="button"
          className={`challan-tab ${tab === 'detail' ? 'active' : ''}`}
          onClick={() => setTab('detail')}
        >
          Detailed Ledger &amp; Line Items
        </button>
      </div>

      {tab === 'challan' && (
        <>
          <div className="challan-info-banner no-print">
            <span>
              <strong>A4 Landscape 3-Column Challan:</strong> Formatted with 3 identical copies for{' '}
              <strong>Bank / Office</strong>, <strong>Student</strong>, and <strong>School</strong>.
            </span>
            <span className="collect-badge">A4 Landscape Layout</span>
          </div>

          <div className="challan-wrapper">
            <div className="challan-row-container">
              {COPY_DEFS.map((copy, idx) => (
                <Fragment key={copy.key}>
                  <div className="challan-copy-column">
                    <div className="challan-col-box">
                      <div>
                        {/* Header */}
                        <div className="challan-header">
                          <div className="challan-school-name">
                            {displaySchoolName}
                          </div>
                          {subParts.length > 0 && (
                            <div className="challan-school-sub">{subParts.join(' · ')}</div>
                          )}
                          <div className="challan-title-bar">
                            <span>FEE DEPOSIT CHALLAN</span>
                            <span className="challan-session-badge">Session: {sessionText}</span>
                          </div>
                        </div>

                        {/* Copy Badge Banner */}
                        <div className={`challan-badge-banner ${copy.badgeClass}`}>
                          <span>{copy.banner}</span>
                          <span className="challan-badge-sub">{copy.sub}</span>
                        </div>

                        {/* Meta Card */}
                        <div className="challan-meta-card">
                          <div className="challan-meta-row">
                            <span>
                              <strong className="challan-meta-label">Receipt:</strong>{' '}
                              <span className="challan-mono">{p.receiptNo}</span>
                            </span>
                            <span>
                              <strong className="challan-meta-label">Date:</strong> {formatDate(p.paymentDate)}
                            </span>
                          </div>
                          <div className="challan-meta-row">
                            <span>
                              <strong className="challan-meta-label">Method:</strong> {p.method}
                            </span>
                            <span>
                              <strong className="challan-meta-label">Status:</strong>{' '}
                              <span className={unpaid ? 'challan-unpaid-pill' : 'challan-paid-pill'}>
                                {unpaid ? 'Unpaid' : 'Paid'}
                              </span>
                            </span>
                          </div>
                          <div className="challan-meta-divider" />
                          <div className="challan-meta-row">
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              <strong>Student:</strong> <strong>{p.studentName}</strong>
                            </span>
                            {student?.regNo && (
                              <span className="challan-reg-pill">{student.regNo}</span>
                            )}
                          </div>
                          <div className="challan-meta-row">
                            <span>
                              <strong>Class:</strong> {p.classLabel} (Roll: <strong>{p.rollNo}</strong>)
                            </span>
                            {student?.groupName && (
                              <span style={{ color: '#475569' }}>{student.groupName}</span>
                            )}
                          </div>
                        </div>

                        {/* Fee Particulars Table */}
                        <table className="challan-items-table">
                          <thead>
                            <tr>
                              <th>Fee Particulars</th>
                              <th style={{ textAlign: 'right', width: '32%' }}>Amount (৳)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {challanItems.map((item, i) => (
                              <tr key={`${item.feeHeadId}-${i}`}>
                                <td>
                                  <strong>{item.headName}</strong>
                                  {item.periodSummary && (
                                    <div className="challan-item-period">{item.periodSummary}</div>
                                  )}
                                </td>
                                <td style={{ textAlign: 'right', fontWeight: 700, verticalAlign: 'middle' }}>
                                  ৳{money(unpaid ? item.billedAmount : item.amountPaid)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>

                        {/* Summary & Amount in Words */}
                        <div className="challan-summary">
                          <div className="challan-sum-row">
                            <span style={{ color: '#64748b' }}>Total Gross:</span>
                            <strong>৳{money(totalGross)}</strong>
                          </div>
                          {discount > 0 && (
                            <div className="challan-sum-row" style={{ color: 'var(--accent-ink)' }}>
                              <span>Discount Allowed:</span>
                              <strong>-৳{money(discount)}</strong>
                            </div>
                          )}
                          {unpaid ? (
                            <>
                              <div className="challan-sum-row">
                                <span style={{ color: '#64748b' }}>Paid to Date:</span>
                                <strong>৳{money(0)}</strong>
                              </div>
                              <div className="challan-sum-row challan-sum-highlight" style={{ color: 'var(--bad)' }}>
                                <span>Net Payable / Due:</span>
                                <span>৳{money(billedTotal)}</span>
                              </div>
                              <div className="challan-words">
                                <strong>In Words (Payable):</strong> {words}
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="challan-sum-row challan-sum-highlight">
                                <span>Total Paid:</span>
                                <span>৳{money(p.totalAmount)}</span>
                              </div>
                              <div className="challan-words">
                                <strong>In Words:</strong> {words}
                              </div>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Bottom Signatures & Instructions */}
                      <div>
                        <div className="challan-signatures">
                          <div className="challan-sig-col">
                            <div className="challan-sig-line">Depositor / Student</div>
                          </div>
                          <div className="challan-sig-col">
                            <div className="challan-sig-line">Bank / Cashier &amp; Seal</div>
                          </div>
                          <div className="challan-sig-col">
                            <div className="challan-sig-line">School Accounts</div>
                          </div>
                        </div>
                        <div className="challan-instruction">{copy.note}</div>
                      </div>
                    </div>
                  </div>

                  {idx < COPY_DEFS.length - 1 && (
                    <div className="challan-divider-col">
                      <span className="challan-scissor">✂</span>
                      <div className="challan-cut-line" />
                      <span className="challan-scissor">✂</span>
                    </div>
                  )}
                </Fragment>
              ))}
            </div>
          </div>
        </>
      )}

      {tab === 'detail' && (
        <div className="card">
          <div className="print-sheet">
            <div style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
              gap: 14, flexWrap: 'wrap', paddingBottom: 14, borderBottom: '1px solid var(--line)',
            }}>
              <div>
                <h2 style={{ fontSize: 20, margin: '0 0 4px', color: 'var(--ink)' }}>
                  {displaySchoolName}
                </h2>
                {subParts.length > 0 && (
                  <div style={{ fontSize: 13, color: 'var(--muted)' }}>{subParts.join(' · ')}</div>
                )}
                <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 2 }}>
                  Official Fee Receipt · Session: <strong>{sessionText}</strong>
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className="challan-mono" style={{ fontSize: 16 }}>{p.receiptNo}</div>
                <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                  Date: <strong>{formatDate(p.paymentDate)}</strong>
                </div>
                <span className={`collect-badge ${unpaid ? 'bad' : 'accent'}`} style={{ marginTop: 6 }}>
                  {unpaid ? 'Unpaid' : 'Paid'}
                </span>
              </div>
            </div>

            <div className="receipt-detail-grid">
              <div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Student</div>
                <strong>{p.studentName}</strong>
                <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                  {p.classLabel} · Roll {p.rollNo}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Registration &amp; Privilege</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                  {student?.regNo && <span className="collect-badge">{student.regNo}</span>}
                  <span className="collect-badge info">
                    {student ? normalPrivilege(student.privilege) : 'Student'}
                  </span>
                </div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Payment Method</div>
                <strong>{p.method}</strong>
                {p.remarks && (
                  <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{p.remarks}</div>
                )}
              </div>
              <div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                  {unpaid ? 'Net Payable (Unpaid)' : 'Amount Paid'}
                </div>
                <div style={{ fontSize: 20, fontWeight: 800, color: unpaid ? 'var(--bad)' : 'var(--accent)' }}>
                  ৳{money(unpaid ? billedTotal : p.totalAmount)}
                </div>
              </div>
            </div>

            <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10 }}>
              <thead>
                <tr style={{ borderBottom: '1.5px solid var(--line)', textAlign: 'left' }}>
                  <th style={{ padding: '7px 4px' }}>Fee Particulars</th>
                  <th style={{ padding: '7px 4px' }}>Period</th>
                  <th style={{ padding: '7px 4px', textAlign: 'right' }}>Gross (৳)</th>
                  <th style={{ padding: '7px 4px', textAlign: 'right' }}>Discount (৳)</th>
                  <th style={{ padding: '7px 4px', textAlign: 'right' }}>
                    {unpaid ? 'Payable (৳)' : 'Paid (৳)'}
                  </th>
                </tr>
              </thead>
              <tbody>
                {p.lines.map((l, i) => {
                  const lineDisc = unpaid ? (Number(l.pendingDiscount) || 0) : (Number(l.discountAmount) || 0);
                  const lineVal = unpaid
                    ? (l.billedAmount !== undefined ? Number(l.billedAmount) || 0 : Number(l.amountPaid) || 0)
                    : Number(l.amountPaid) || 0;
                  return (
                    <tr key={`${l.feeHeadId}-${l.periodLabel}-${i}`}
                        style={{ borderBottom: '1px solid var(--line-soft)' }}>
                      <td style={{ padding: '7px 4px', fontWeight: 600 }}>{l.headName}</td>
                      <td style={{ padding: '7px 4px', color: 'var(--muted)' }}>{l.periodLabel}</td>
                      <td style={{ padding: '7px 4px', textAlign: 'right' }}>৳{money(l.grossAmount)}</td>
                      <td style={{ padding: '7px 4px', textAlign: 'right' }}>
                        {lineDisc ? `৳${money(lineDisc)}` : '—'}
                      </td>
                      <td style={{ padding: '7px 4px', textAlign: 'right', fontWeight: 700 }}>
                        ৳{money(lineVal)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={4} style={{ padding: '10px 4px 4px', textAlign: 'right', color: 'var(--muted)' }}>
                    Total Gross
                  </td>
                  <td style={{ padding: '10px 4px 4px', textAlign: 'right', fontWeight: 600 }}>
                    ৳{money(totalGross)}
                  </td>
                </tr>
                {discount > 0 && (
                  <tr>
                    <td colSpan={4} style={{ padding: '4px', textAlign: 'right', color: 'var(--accent-ink)' }}>
                      Discount Allowed
                    </td>
                    <td style={{ padding: '4px', textAlign: 'right', fontWeight: 600, color: 'var(--accent-ink)' }}>
                      -৳{money(discount)}
                    </td>
                  </tr>
                )}
                <tr>
                  <td colSpan={4} style={{ padding: '8px 4px', textAlign: 'right', fontWeight: 800, fontSize: 15 }}>
                    {unpaid ? 'Net Payable / Due (Paid: ৳0)' : 'Total Paid'}
                  </td>
                  <td style={{
                    padding: '8px 4px', textAlign: 'right', fontWeight: 800, fontSize: 16,
                    color: unpaid ? 'var(--bad)' : undefined,
                  }}>
                    ৳{money(unpaid ? billedTotal : p.totalAmount)}
                  </td>
                </tr>
              </tfoot>
            </table>

            <div style={{ fontSize: 13, color: 'var(--muted)', fontStyle: 'italic', marginTop: 6 }}>
              <strong>{unpaid ? 'In Words (Payable):' : 'In Words:'}</strong> {words}
            </div>

            <div className="row" style={{ marginTop: 14 }}>
              <span>Received by</span>
              <span>{p.createdBy}</span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 44 }}>
              <div style={{ borderTop: '1px solid #000', paddingTop: 4, fontSize: 13 }}>
                Payer&apos;s signature
              </div>
              <div style={{ borderTop: '1px solid #000', paddingTop: 4, fontSize: 13 }}>
                Accountant
              </div>
            </div>
          </div>
        </div>
      )}

      <p className="no-print" style={{ color: 'var(--muted)', fontSize: 12.5, marginTop: 12 }}>
        {unpaid
          ? 'This challan is currently UNPAID and does not reduce dues or appear in collected totals until marked Paid. Authorized staff can mark it Paid or delete it.'
          : 'Paid receipts remain locked against edits to preserve audit integrity. Authorized Admin/Accounts staff may delete a receipt if issued in error.'}
      </p>
    </div>
  );
}
