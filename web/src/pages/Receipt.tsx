import { Fragment, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { type SchoolSettings, getSettings } from '../data/admin';
import { type Payment, getPayment, money } from '../data/fees';
import { type StudentDetail, getStudent } from '../data/people';
import { normalPrivilege } from '../data/privileges';
import { summarizeChallanLines, takaInWords } from '../data/words';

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
  const [p, setP] = useState<Payment | null>(null);
  const [school, setSchool] = useState<SchoolSettings | null>(null);
  const [student, setStudent] = useState<StudentDetail | null>(null);
  const [tab, setTab] = useState<ViewTab>('challan');
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');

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
  if (state === 'error' || !p) {
    return (
      <div className="wrap"><div className="card"><div className="err">
        Could not read that receipt. Only the head and the accounts user may.
      </div></div></div>
    );
  }

  const totalGross = Math.round(p.lines.reduce((t, l) => t + (Number(l.grossAmount) || 0), 0) * 100) / 100;
  const discount = Math.round(p.lines.reduce((t, l) => t + (Number(l.discountAmount) || 0), 0) * 100) / 100;
  const challanItems = summarizeChallanLines(p.lines);
  const sessions = [...new Set(p.lines.map((l) => l.sessionYear).filter(Boolean))];
  const sessionText = sessions.length ? sessions.join(', ') : (school?.sessionLabel ?? p.paymentDate.slice(0, 4));
  const subParts = [school?.address, school?.eiin ? `EIIN: ${school.eiin}` : ''].filter(Boolean);
  const words = takaInWords(p.totalAmount);

  function printChallan() {
    if (tab !== 'challan') {
      setTab('challan');
      setTimeout(() => window.print(), 60);
    } else {
      window.print();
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
            Receipt <strong>{p.receiptNo}</strong> · <Link to={`/students/${p.studentId}`}>{p.studentName}</Link> ({p.classLabel} · Roll {p.rollNo})
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" style={{ marginTop: 0 }} onClick={printChallan}>
            Print 3-Part Challan
          </button>
          {tab === 'detail' && (
            <button type="button" className="ghost" style={{ marginTop: 0 }} onClick={() => window.print()}>
              Print Detailed Receipt
            </button>
          )}
          <Link to="/fees/collect" className="collect-btn-outline">Collect Another</Link>
        </div>
      </div>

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
                            {school?.instituteName ?? 'School'}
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
                              <span className="challan-paid-pill">Paid</span>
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
                                  ৳{money(item.amountPaid)}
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
                          <div className="challan-sum-row challan-sum-highlight">
                            <span>Total Paid:</span>
                            <span>৳{money(p.totalAmount)}</span>
                          </div>
                          <div className="challan-words">
                            <strong>In Words:</strong> {words}
                          </div>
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
                  {school?.instituteName ?? 'School'}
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
                <span className="collect-badge accent" style={{ marginTop: 6 }}>Paid</span>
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
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Amount Paid</div>
                <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--accent)' }}>
                  ৳{money(p.totalAmount)}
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
                  <th style={{ padding: '7px 4px', textAlign: 'right' }}>Paid (৳)</th>
                </tr>
              </thead>
              <tbody>
                {p.lines.map((l, i) => (
                  <tr key={`${l.feeHeadId}-${l.periodLabel}-${i}`}
                      style={{ borderBottom: '1px solid var(--line-soft)' }}>
                    <td style={{ padding: '7px 4px', fontWeight: 600 }}>{l.headName}</td>
                    <td style={{ padding: '7px 4px', color: 'var(--muted)' }}>{l.periodLabel}</td>
                    <td style={{ padding: '7px 4px', textAlign: 'right' }}>৳{money(l.grossAmount)}</td>
                    <td style={{ padding: '7px 4px', textAlign: 'right' }}>
                      {l.discountAmount ? `৳${money(l.discountAmount)}` : '—'}
                    </td>
                    <td style={{ padding: '7px 4px', textAlign: 'right', fontWeight: 700 }}>
                      ৳{money(l.amountPaid)}
                    </td>
                  </tr>
                ))}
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
                    Total Paid
                  </td>
                  <td style={{ padding: '8px 4px', textAlign: 'right', fontWeight: 800, fontSize: 16 }}>
                    ৳{money(p.totalAmount)}
                  </td>
                </tr>
              </tfoot>
            </table>

            <div style={{ fontSize: 13, color: 'var(--muted)', fontStyle: 'italic', marginTop: 6 }}>
              <strong>In Words:</strong> {words}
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
        A receipt cannot be edited or deleted. If this one is wrong, collect a correcting entry instead — the ledger keeps both, as a paper book would.
      </p>
    </div>
  );
}
