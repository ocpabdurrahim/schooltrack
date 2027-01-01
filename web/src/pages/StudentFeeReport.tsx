import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import FeeHighlightsRow from '../components/FeeHighlightsRow';
import { type SchoolSettings, getSettings } from '../data/admin';
import { loadArchiveCohort } from '../data/archive';
import { type SchoolClass, listClasses, todayInDhaka } from '../data/attendance';
import { sessionsForExpected } from '../data/categoryreport';
import { type Exam, listExams } from '../data/exams';
import {
  type FeeHead,
  type Payment,
  type StructureRow,
  absentCountsForSessions,
  currentYear,
  listAllPayments,
  listFeeHeads,
  listStructure,
  money,
} from '../data/fees';
import { type StudentDetail, findStudents } from '../data/people';
import { normalizeSessionYear } from '../data/session';
import {
  type StudentSortOrder,
  type StudentStatusFilter,
  buildStudentFeeReport,
  studentFeeReportCsv,
  studentFeeSummaryCsv,
} from '../data/studentfeereport';
import { schoolAddressFor, schoolNameFor, useLang } from '../i18n';

export default function StudentFeeReport({ archiveSession }: { archiveSession?: string } = {}) {
  const lang = useLang();
  const [school, setSchool] = useState<SchoolSettings | null>(null);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [heads, setHeads] = useState<FeeHead[]>([]);
  const [structure, setStructure] = useState<StructureRow[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [students, setStudents] = useState<StudentDetail[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [absencesBySession, setAbsencesBySession] = useState<Map<string, Map<string, number>>>(new Map());

  const [sessionYear, setSessionYear] = useState(archiveSession ?? '');
  const [className, setClassName] = useState('');
  const [classId, setClassId] = useState('');
  const [method, setMethod] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [status, setStatus] = useState<StudentStatusFilter>('ALL');
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<StudentSortOrder>('roll');

  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');
  const [showSummary, setShowSummary] = useState(true);

  useEffect(() => {
    const style = document.createElement('style');
    style.textContent = '@page { size: A4 landscape; margin: 8mm; }';
    document.head.appendChild(style);
    return () => { document.head.removeChild(style); };
  }, []);

  useEffect(() => {
    if (archiveSession) setSessionYear(archiveSession);
  }, [archiveSession]);

  useEffect(() => {
    let live = true;
    setBusy(true);
    Promise.all([
      getSettings(),
      listClasses(),
      listFeeHeads(),
      listStructure(),
      listExams(),
      findStudents(null, '', true),
      listAllPayments(),
    ])
      .then(async ([s, c, h, st, ex, stu, pay]) => {
        if (!live) return;
        const cohort = archiveSession
          ? await loadArchiveCohort(archiveSession, true)
          : stu;
        const abs = h.some((x) => x.active !== false && x.frequency === 'PER_ABSENCE')
          ? await absentCountsForSessions(sessionsForExpected(st, '')).catch(() => new Map())
          : new Map();
        if (!live) return;
        setSchool(s);
        const activeSession = archiveSession || normalizeSessionYear(s?.sessionLabel, '');
        if (activeSession) setSessionYear(archiveSession ?? activeSession);
        setClasses(c);
        setHeads(h);
        setStructure(st);
        setExams(ex);
        setStudents(cohort);
        setPayments(pay);
        setAbsencesBySession(abs);
        setProblem('');
      })
      .catch(() => {
        if (live) setProblem('Could not load student fee collection report. Only the head and accounts may.');
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => { live = false; };
  }, [archiveSession]);

  const defaultSessionYear = useMemo(
    () => normalizeSessionYear(school?.sessionLabel, ''),
    [school],
  );

  const sessions = useMemo(() => {
    const yrs = new Set<string>([
      ...(defaultSessionYear ? [defaultSessionYear] : []),
      String(Number(currentYear()) + 1),
      currentYear(),
      String(Number(currentYear()) - 1),
      ...structure.map((r) => r.sessionYear),
      ...payments.flatMap((p) => (p.lines ?? []).map((l) => l.sessionYear)),
    ]);
    return [...yrs].filter(Boolean).sort().reverse();
  }, [defaultSessionYear, structure, payments]);

  const classNames = useMemo(
    () => [...new Set(classes.map((c) => c.className))],
    [classes],
  );

  const sectionOptions = useMemo(
    () => (className ? classes.filter((c) => c.className === className) : classes),
    [classes, className],
  );

  const methodOptions = useMemo(() => {
    const base = ['Cash', 'bKash', 'Nagad', 'Bank', 'Card'];
    const all = new Set<string>([...base, ...payments.map((p) => p.method).filter(Boolean)]);
    return [...all];
  }, [payments]);

  const report = useMemo(
    () =>
      buildStudentFeeReport({
        classes,
        heads,
        structure,
        exams,
        students,
        payments,
        absencesBySession,
        settings: school,
        filters: { sessionYear, className, classId, method, fromDate, toDate, status, query, sortBy },
      }),
    [classes, heads, structure, exams, students, payments, absencesBySession, school, sessionYear, className, classId, method, fromDate, toDate, status, query, sortBy],
  );

  const statusText =
    status === 'COLLECTED'
      ? 'With Collection'
      : status === 'DUE'
        ? 'With Due'
        : status === 'CLEAR'
          ? 'Fully Paid'
          : status === 'INACTIVE_PAID'
            ? 'Irregular / Pending / Left (Paid)'
            : 'All Students';

  const scopeParts = [
    sessionYear ? `Session ${sessionYear}` : 'All Sessions',
    classId
      ? classes.find((c) => c.classId === classId)?.displayName ?? className
      : className || 'All Classes',
    method || 'All Methods',
    statusText,
  ];
  const periodLabel =
    fromDate && toDate
      ? `${fromDate} to ${toDate}`
      : fromDate
        ? `From ${fromDate}`
        : toDate
          ? `Up to ${toDate}`
          : 'All Dates';

  function resetFilters() {
    setSessionYear(archiveSession ?? defaultSessionYear);
    setClassName('');
    setClassId('');
    setMethod('');
    setFromDate('');
    setToDate('');
    setStatus('ALL');
    setQuery('');
    setSortBy('roll');
  }

  function exportCsv() {
    const csv = `\uFEFF${studentFeeReportCsv(report)}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `student-fee-collection-${sessionYear || 'all'}-${todayInDhaka()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportSummaryCsv() {
    const csv = `\uFEFF${studentFeeSummaryCsv(report)}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fee-collection-summary-${sessionYear || 'all'}-${todayInDhaka()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const subParts = [
    schoolAddressFor(school?.address, school?.addressBn, lang),
    school?.eiin ? `EIIN: ${school.eiin}` : '',
  ].filter(Boolean);

  return (
    <div className="wrap a4-report-sheet a4-report-wide">
      <div className="collect-head no-print">
        <div>
          {!archiveSession && <Link to="/fees/receipts" className="collect-back">← Back to Receipts</Link>}
          <h1>Student-Wise Fee Collection Report</h1>
          <p className="collect-head-sub">
            {archiveSession ? `Session ${archiveSession} · ` : ''}Fee collection, discounts, receipts, and remaining due per student (A4 Print Ready)
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            className="collect-btn-sm"
            style={{ padding: '7px 12px' }}
            onClick={() => setShowSummary((v) => !v)}
          >
            {showSummary ? 'Hide Summary' : 'Show Summary'}
          </button>
          <button
            type="button"
            className="collect-btn-sm"
            style={{ padding: '7px 12px' }}
            disabled={busy}
            onClick={exportSummaryCsv}
          >
            Export Summary CSV
          </button>
          <button
            type="button"
            className="collect-btn-sm primary"
            style={{ padding: '7px 12px' }}
            disabled={busy}
            onClick={exportCsv}
          >
            Export CSV
          </button>
          <button
            type="button"
            className="ghost"
            style={{ marginTop: 0, padding: '7px 12px', fontSize: 13 }}
            disabled={busy}
            onClick={() => window.print()}
          >
            Print A4 Report
          </button>
          {!archiveSession && (
            <>
              <Link to="/fees/category-report" className="collect-btn-outline">Category Report</Link>
              <Link to="/fees/collect" className="collect-btn-outline">Collect Fee</Link>
            </>
          )}
        </div>
      </div>

      <div className="a4-print-letterhead">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 }}>
          <div>
            <div style={{ fontSize: '14pt', fontWeight: 800, color: '#0f172a' }}>
              {schoolNameFor(school?.instituteName, school?.instituteNameBn, lang) || 'School'}
            </div>
            {subParts.length > 0 && (
              <div style={{ fontSize: '8pt', color: '#475569' }}>{subParts.join(' · ')}</div>
            )}
            <div style={{ fontSize: '11pt', fontWeight: 800, marginTop: 4, color: '#0f172a' }}>
              STUDENT-WISE FEE COLLECTION REPORT
            </div>
          </div>
          <div style={{ textAlign: 'right', fontSize: '8pt', color: '#475569' }}>
            <div><strong>Printed:</strong> {todayInDhaka()}</div>
            <div><strong>Scope:</strong> {scopeParts.join(' · ')}</div>
            <div><strong>Period:</strong> {periodLabel}</div>
          </div>
        </div>
      </div>

      <div className="card no-print" style={{ padding: 16 }}>
        <div className="catrep-filters">
          <div className="collect-field">
            <label htmlFor="sfs">Session</label>
            <select
              id="sfs"
              value={sessionYear}
              disabled={Boolean(archiveSession)}
              onChange={(e) => setSessionYear(e.target.value)}
            >
              {!archiveSession && <option value="">All Sessions</option>}
              {sessions.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
          <div className="collect-field">
            <label htmlFor="sfc">Class / Grade</label>
            <select
              id="sfc"
              value={className}
              onChange={(e) => { setClassName(e.target.value); setClassId(''); }}
            >
              <option value="">All Classes</option>
              {classNames.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <div className="collect-field">
            <label htmlFor="sfsec">Section</label>
            <select id="sfsec" value={classId} onChange={(e) => setClassId(e.target.value)}>
              <option value="">All Sections</option>
              {sectionOptions.map((c) => (
                <option key={c.classId} value={c.classId}>
                  {className ? (c.section || c.displayName) : c.displayName}
                </option>
              ))}
            </select>
          </div>
          <div className="collect-field">
            <label htmlFor="sfm">Payment Method</label>
            <select id="sfm" value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="">All Methods</option>
              {methodOptions.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <div className="collect-field">
            <label htmlFor="sff">From Date</label>
            <input id="sff" type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </div>
          <div className="collect-field">
            <label htmlFor="sft">To Date</label>
            <input id="sft" type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </div>
        </div>

        <div className="sturep-filters-row2">
          <div className="collect-field">
            <label htmlFor="sfq">Search Student</label>
            <input
              id="sfq"
              placeholder="Name or roll number…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="collect-field">
            <label htmlFor="sfst">Fee Status</label>
            <select id="sfst" value={status} onChange={(e) => setStatus(e.target.value as StudentStatusFilter)}>
              <option value="ALL">All Students</option>
              <option value="COLLECTED">With Collection</option>
              <option value="DUE">With Remaining Due</option>
              <option value="CLEAR">Fully Paid (Clear)</option>
              <option value="INACTIVE_PAID">Irregular / Pending / Left (Paid)</option>
            </select>
          </div>
          <div className="collect-field">
            <label htmlFor="sfsort">Sort By</label>
            <select id="sfsort" value={sortBy} onChange={(e) => setSortBy(e.target.value as StudentSortOrder)}>
              <option value="roll">Class & Roll</option>
              <option value="collected-desc">Collected (High to Low)</option>
              <option value="due-desc">Due (High to Low)</option>
              <option value="name">Student Name (A–Z)</option>
            </select>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button type="button" className="collect-btn-sm" onClick={resetFilters}>Reset</button>
          </div>
        </div>
        {problem && <div className="err">{problem}</div>}
      </div>

      <div className="a4-metrics-row">
        <div className="catrep-metric">
          <div className="catrep-metric-lbl">TOTAL PAYABLE</div>
          <div className="catrep-metric-val">৳{money(report.totalExpected)}</div>
          <div className="catrep-metric-sub">
            Base ৳{money(report.totalBaseExpected)} + Fine ৳{money(report.totalFineExpected)}
          </div>
        </div>
        <div className="catrep-metric">
          <div className="catrep-metric-lbl">TOTAL PAID</div>
          <div className="catrep-metric-val good">৳{money(report.totalCollected)}</div>
          <div className="catrep-metric-sub">
            Base ৳{money(report.totalBasePaid)} + Fine ৳{money(report.totalFinePaid)} ({report.totalReceipts} receipt{report.totalReceipts === 1 ? '' : 's'})
            {report.inactivePaidAmount > 0 && (
              <div>
                Incl. ৳{money(report.inactivePaidAmount)} from {report.inactivePaidStudents} Irregular/Pending/Left
              </div>
            )}
          </div>
        </div>
        <div className="catrep-metric">
          <div className="catrep-metric-lbl">TOTAL DUE</div>
          <div className={`catrep-metric-val ${report.totalDue > 0 ? 'bad' : 'good'}`}>
            ৳{money(report.totalDue)}
          </div>
          <div className="catrep-metric-sub">
            Base ৳{money(report.totalBaseDue)} + Fine ৳{money(report.totalFineDue)} ({report.owingStudents} owing)
          </div>
        </div>
        <div className="catrep-metric">
          <div className="catrep-metric-lbl" style={{ marginBottom: 4 }}>BY METHOD</div>
          {report.byMethod.map((m) => (
            <div key={m.method} className="catrep-method-row">
              <span style={{ color: 'var(--muted)' }}>{m.method}</span>
              <strong>৳{money(m.amount)}</strong>
            </div>
          ))}
        </div>
      </div>

      <FeeHighlightsRow
        highlights={report.highlights}
        fineOverride={{
          expected: report.totalFineExpected,
          collected: report.totalFinePaid,
          due: report.totalFineDue,
        }}
        studentCounts={{
          total: report.totalStudents,
          settled: report.settledStudents,
          partial: report.partialStudents,
          unpaid: report.unpaidStudents,
        }}
      />

      {showSummary && !busy && (
        <>
          <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: 16 }}>
            <div className="catrep-card-head">
              <div>
                <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--ink)' }}>
                  Fee Collection Summary by Category ({report.feeCategorySummary.length})
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                  Payable, paid, and remaining due across all fee heads · {scopeParts.join(' · ')}
                </div>
              </div>
            </div>
            <div className="table-responsive" style={{ overflowX: 'auto' }}>
              <table className="a4-category-table">
                <thead>
                  <tr>
                    <th>Fee Category</th>
                    <th>Frequency</th>
                    <th style={{ textAlign: 'center' }}>Receipts</th>
                    <th style={{ textAlign: 'right' }}>Payable (৳)</th>
                    <th style={{ textAlign: 'right', color: 'var(--accent-ink)' }}>Paid (৳)</th>
                    <th style={{ textAlign: 'right', color: 'var(--bad)' }}>Due (৳)</th>
                    <th className="col-share-cell">Paid %</th>
                  </tr>
                </thead>
                <tbody>
                  {report.feeCategorySummary.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: 16, color: 'var(--muted)' }}>
                        No fee categories found for the selected filters.
                      </td>
                    </tr>
                  ) : report.feeCategorySummary.map((c) => {
                    const paidPct = c.expected > 0
                      ? Math.round((c.collected / c.expected) * 1000) / 10
                      : (c.collected > 0 ? 100 : 0);
                    return (
                      <tr key={c.feeHeadId}>
                        <td>
                          <strong style={{ color: 'var(--ink)' }}>{c.headName}</strong>
                        </td>
                        <td><span className="collect-badge">{c.frequencyLabel}</span></td>
                        <td style={{ textAlign: 'center' }}>{c.receiptCount}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{money(c.expected)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 700, color: 'var(--accent-ink)' }}>
                          {money(c.collected)}
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: c.due > 0 ? 700 : 400, color: c.due > 0 ? 'var(--bad)' : 'var(--muted)' }}>
                          {money(c.due)}
                        </td>
                        <td className="col-share-cell">
                          <div className="catrep-share">
                            <div className="catrep-bar-track">
                              <div className="catrep-bar-fill" style={{ width: `${Math.min(100, paidPct)}%` }} />
                            </div>
                            <span className="catrep-share-pct">{paidPct.toFixed(1)}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                {report.feeCategorySummary.length > 0 && (
                  <tfoot>
                    <tr>
                      <td colSpan={2}>Total (All Fee Categories)</td>
                      <td style={{ textAlign: 'center' }}>{report.totalReceipts}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{money(report.totalExpected)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>
                        {money(report.totalCollected)}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: report.totalDue > 0 ? 'var(--bad)' : 'var(--ink)' }}>
                        {money(report.totalDue)}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {report.highlights.collectionPercent.toFixed(1)}%
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {report.studentCategorySummary.length > 0 && (
            <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: 16 }}>
              <div className="catrep-card-head">
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--ink)' }}>
                    Summary by Student Category ({report.studentCategorySummary.length})
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                    Base fee, fine, total payable, paid, and due grouped by student privilege category
                  </div>
                </div>
              </div>
              <div className="table-responsive" style={{ overflowX: 'auto' }}>
                <table className="a4-category-table sturep-ledger-table">
                  <thead>
                    <tr>
                      <th>Category</th>
                      <th style={{ textAlign: 'center' }}>Students</th>
                      <th style={{ textAlign: 'right' }}>Base Fee</th>
                      <th style={{ textAlign: 'right' }}>Fine</th>
                      <th style={{ textAlign: 'right' }}>Total Payable</th>
                      <th style={{ textAlign: 'right', color: 'var(--accent-ink)' }}>Base Paid</th>
                      <th style={{ textAlign: 'right', color: 'var(--bad)' }}>Base Due</th>
                      <th style={{ textAlign: 'right', color: 'var(--accent-ink)' }}>Fine Paid</th>
                      <th style={{ textAlign: 'right', color: 'var(--bad)' }}>Fine Due</th>
                      <th style={{ textAlign: 'right', color: 'var(--accent-ink)' }}>Total Paid</th>
                      <th style={{ textAlign: 'right', color: 'var(--bad)' }}>Total Due</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.studentCategorySummary.map((c) => (
                      <tr key={c.category}>
                        <td style={{ fontWeight: 700, color: 'var(--ink)' }}>{c.category}</td>
                        <td style={{ textAlign: 'center' }}>{c.studentCount}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{money(c.baseExpected)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{money(c.fineExpected)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 700 }}>{money(c.expected)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>{money(c.basePaid)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: c.baseDue > 0 ? 'var(--bad)' : 'var(--muted)' }}>{money(c.baseDue)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>{money(c.finePaid)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: c.fineDue > 0 ? 'var(--bad)' : 'var(--muted)' }}>{money(c.fineDue)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 700, color: 'var(--accent-ink)' }}>{money(c.collected)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: c.due > 0 ? 700 : 400, color: c.due > 0 ? 'var(--bad)' : 'var(--muted)' }}>{money(c.due)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>Total</td>
                      <td style={{ textAlign: 'center' }}>{report.totalStudents}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{money(report.totalBaseExpected)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{money(report.totalFineExpected)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{money(report.totalExpected)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>{money(report.totalBasePaid)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: report.totalBaseDue > 0 ? 'var(--bad)' : 'var(--ink)' }}>{money(report.totalBaseDue)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>{money(report.totalFinePaid)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: report.totalFineDue > 0 ? 'var(--bad)' : 'var(--ink)' }}>{money(report.totalFineDue)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>{money(report.totalCollected)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: report.totalDue > 0 ? 'var(--bad)' : 'var(--ink)' }}>{money(report.totalDue)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="catrep-card-head">
          <div>
            <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--ink)' }}>
              Student-Wise Fee &amp; Dues Ledger ({report.totalStudents})
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
              {scopeParts.join(' · ')} · {periodLabel}
            </div>
          </div>
        </div>

        <div className="table-responsive" style={{ overflowX: 'auto' }}>
          <table className="a4-category-table sturep-ledger-table">
            <thead>
              <tr>
                <th style={{ textAlign: 'center', width: 44 }}>Roll</th>
                <th>Student Name</th>
                <th>Category</th>
                <th style={{ textAlign: 'right' }}>Base Fee</th>
                <th style={{ textAlign: 'right' }}>Fine</th>
                <th style={{ textAlign: 'right' }}>Total Payable</th>
                <th style={{ textAlign: 'right', color: 'var(--accent-ink)' }}>Base Paid</th>
                <th style={{ textAlign: 'right', color: 'var(--bad)' }}>Base Due</th>
                <th style={{ textAlign: 'right', color: 'var(--accent-ink)' }}>Fine Paid</th>
                <th style={{ textAlign: 'right', color: 'var(--bad)' }}>Fine Due</th>
                <th style={{ textAlign: 'right', color: 'var(--accent-ink)' }}>Total Paid</th>
                <th style={{ textAlign: 'right', color: 'var(--bad)' }}>Total Due</th>
                <th style={{ textAlign: 'center' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {busy && (
                <tr>
                  <td colSpan={13} style={{ textAlign: 'center', padding: 20, color: 'var(--muted)' }}>
                    Loading student fee collection report…
                  </td>
                </tr>
              )}
              {!busy && report.rows.length === 0 && (
                <tr>
                  <td colSpan={13} style={{ textAlign: 'center', padding: 20, color: 'var(--muted)' }}>
                    No students or collections found for the selected filters.
                  </td>
                </tr>
              )}
              {!busy && report.rows.map((r) => {
                const statusClass =
                  r.feeStatus === 'Settled' ? 'accent'
                    : r.feeStatus === 'Unpaid' ? 'bad'
                      : 'info';
                return (
                  <tr key={r.studentId}>
                    <td style={{ textAlign: 'center', fontWeight: 700 }}>{r.rollNo || '—'}</td>
                    <td>
                      <Link to={`/students/${r.studentId}/fees`} style={{ fontWeight: 700 }}>
                        {r.fullName}
                      </Link>
                      {!classId && r.className && (
                        <span className="sturep-sub-meta">
                          {r.className}{r.section ? ` - ${r.section}` : ''}
                        </span>
                      )}
                      {r.enrollmentStatus !== 'Running' && (
                        <span className="collect-badge info" style={{ marginLeft: 5 }}>
                          {r.enrollmentStatus}
                        </span>
                      )}
                      {r.unpaidCount > 0 && (
                        <span className="collect-badge bad" style={{ marginLeft: 5 }}>
                          {r.unpaidCount} unpaid
                        </span>
                      )}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>{r.privilege}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{money(r.baseExpected)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{money(r.fineExpected)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 700 }}>{money(r.expected)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>{money(r.basePaid)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: r.baseDue > 0 ? 'var(--bad)' : 'var(--muted)' }}>{money(r.baseDue)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>{money(r.finePaid)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: r.fineDue > 0 ? 'var(--bad)' : 'var(--muted)' }}>{money(r.fineDue)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 700, color: 'var(--accent-ink)' }}>{money(r.collected)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: r.due > 0 ? 700 : 400, color: r.due > 0 ? 'var(--bad)' : 'var(--muted)' }}>{money(r.due)}</td>
                    <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                      <span className={`collect-badge ${statusClass}`}>{r.feeStatus}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {!busy && report.rows.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={3}>Total ({report.totalStudents} student{report.totalStudents === 1 ? '' : 's'})</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{money(report.totalBaseExpected)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{money(report.totalFineExpected)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{money(report.totalExpected)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>{money(report.totalBasePaid)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: report.totalBaseDue > 0 ? 'var(--bad)' : 'var(--ink)' }}>{money(report.totalBaseDue)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>{money(report.totalFinePaid)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: report.totalFineDue > 0 ? 'var(--bad)' : 'var(--ink)' }}>{money(report.totalFineDue)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>{money(report.totalCollected)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: report.totalDue > 0 ? 'var(--bad)' : 'var(--ink)' }}>{money(report.totalDue)}</td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      <div className="a4-signature-row">
        <div className="a4-sig-box">Prepared By (Accountant)</div>
        <div className="a4-sig-box">Verified By</div>
        <div className="a4-sig-box">{school?.headTeacher || 'Principal / Head of School'}</div>
      </div>
    </div>
  );
}
