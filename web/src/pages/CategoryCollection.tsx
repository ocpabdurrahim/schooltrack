import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import FeeHighlightsRow from '../components/FeeHighlightsRow';
import { type SchoolSettings, getSettings } from '../data/admin';
import { loadArchiveCohort } from '../data/archive';
import { type SchoolClass, listClasses, todayInDhaka } from '../data/attendance';
import { buildCategoryReport, categoryReportCsv, sessionsForExpected } from '../data/categoryreport';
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
import { schoolAddressFor, schoolNameFor, useLang } from '../i18n';

export default function CategoryCollection({ archiveSession }: { archiveSession?: string } = {}) {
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

  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');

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
        if (live) setProblem('Could not load category collection report. Only the head and accounts may.');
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
      buildCategoryReport({
        heads,
        structure,
        exams,
        students,
        payments,
        absencesBySession,
        settings: school,
        filters: { sessionYear, className, classId, method, fromDate, toDate },
      }),
    [heads, structure, exams, students, payments, absencesBySession, school, sessionYear, className, classId, method, fromDate, toDate],
  );

  const scopeParts = [
    sessionYear ? `Session ${sessionYear}` : 'All Sessions',
    classId
      ? classes.find((c) => c.classId === classId)?.displayName ?? className
      : className || 'All Classes',
    method || 'All Methods',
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
  }

  function exportCsv() {
    const csv = categoryReportCsv(report);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `category-fee-collection-${sessionYear || 'all'}-${todayInDhaka()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const subParts = [
    schoolAddressFor(school?.address, school?.addressBn, lang),
    school?.eiin ? `EIIN: ${school.eiin}` : '',
  ].filter(Boolean);

  return (
    <div className="wrap a4-report-sheet">
      {/* Top Screen Action Header */}
      <div className="collect-head no-print">
        <div>
          {!archiveSession && <Link to="/fees/receipts" className="collect-back">← Back to Receipts</Link>}
          <h1>Category-Wise Fee Collection Report</h1>
          <p className="collect-head-sub">
            {archiveSession ? `Session ${archiveSession} · ` : ''}Breakdown of total fees collected, expected, and remaining due per fee category (A4 Print Ready)
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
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
              <Link to="/fees/student-report" className="collect-btn-outline">Student Report</Link>
              <Link to="/fees/collect" className="collect-btn-outline">Collect Fee</Link>
            </>
          )}
        </div>
      </div>

      {/* Print-Only A4 Portrait Letterhead */}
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
              CATEGORY-WISE FEE COLLECTION REPORT
            </div>
          </div>
          <div style={{ textAlign: 'right', fontSize: '8pt', color: '#475569' }}>
            <div><strong>Printed:</strong> {todayInDhaka()}</div>
            <div><strong>Scope:</strong> {scopeParts.join(' · ')}</div>
            <div><strong>Period:</strong> {periodLabel}</div>
          </div>
        </div>
      </div>

      {/* Filters Card */}
      <div className="card no-print" style={{ padding: 16 }}>
        <div className="catrep-filters">
          <div className="collect-field">
            <label htmlFor="crs">Session</label>
            <select
              id="crs"
              value={sessionYear}
              disabled={Boolean(archiveSession)}
              onChange={(e) => setSessionYear(e.target.value)}
            >
              {!archiveSession && <option value="">All Sessions</option>}
              {sessions.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
          <div className="collect-field">
            <label htmlFor="crc">Class / Grade</label>
            <select
              id="crc"
              value={className}
              onChange={(e) => { setClassName(e.target.value); setClassId(''); }}
            >
              <option value="">All Classes</option>
              {classNames.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <div className="collect-field">
            <label htmlFor="crsec">Section</label>
            <select id="crsec" value={classId} onChange={(e) => setClassId(e.target.value)}>
              <option value="">All Sections</option>
              {sectionOptions.map((c) => (
                <option key={c.classId} value={c.classId}>
                  {className ? (c.section || c.displayName) : c.displayName}
                </option>
              ))}
            </select>
          </div>
          <div className="collect-field">
            <label htmlFor="crm">Payment Method</label>
            <select id="crm" value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="">All Methods</option>
              {methodOptions.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <div className="collect-field">
            <label htmlFor="crf">From Date</label>
            <input id="crf" type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </div>
          <div className="collect-field">
            <label htmlFor="crt">To Date</label>
            <input id="crt" type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
          <button type="button" className="collect-btn-sm" onClick={resetFilters}>Reset</button>
        </div>
        {problem && <div className="err">{problem}</div>}
      </div>

      {/* Summary Metrics */}
      <div className="a4-metrics-row">
        <div className="catrep-metric">
          <div className="catrep-metric-lbl">TOTAL COLLECTED</div>
          <div className="catrep-metric-val good">৳{money(report.totalCollected)}</div>
          <div className="catrep-metric-sub">
            {report.totalReceipts} receipt{report.totalReceipts === 1 ? '' : 's'}
            {report.inactiveCollected > 0
              ? ` · incl. ৳${money(report.inactiveCollected)} Irregular/Pending/Left`
              : ''}
          </div>
        </div>
        <div className="catrep-metric">
          <div className="catrep-metric-lbl">TOTAL EXPECTED</div>
          <div className="catrep-metric-val">৳{money(report.totalExpected)}</div>
          <div className="catrep-metric-sub">
            {report.totalDiscount > 0
              ? `৳${money(report.totalDiscount)} discount allowed`
              : 'Net of privilege waivers'}
          </div>
        </div>
        <div className="catrep-metric">
          <div className="catrep-metric-lbl">OUTSTANDING DUE</div>
          <div className={`catrep-metric-val ${report.totalDue > 0 ? 'bad' : 'good'}`}>
            ৳{money(report.totalDue)}
          </div>
          <div className="catrep-metric-sub">Unsettled balance</div>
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

      <FeeHighlightsRow highlights={report.highlights} />

      {/* Category Breakdown Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="catrep-card-head">
          <div>
            <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--ink)' }}>
              Collected Fees by Category
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
              {scopeParts.join(' · ')} · {periodLabel}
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
                <th style={{ textAlign: 'right' }}>Expected (৳)</th>
                <th style={{ textAlign: 'right', color: 'var(--accent-ink)' }}>Collected (৳)</th>
                <th style={{ textAlign: 'right', color: 'var(--bad)' }}>Due (৳)</th>
                <th className="col-share-cell">Share</th>
              </tr>
            </thead>
            <tbody>
              {busy && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 20, color: 'var(--muted)' }}>
                    Loading category collection report…
                  </td>
                </tr>
              )}
              {!busy && report.rows.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 20, color: 'var(--muted)' }}>
                    No fee categories or collections found for the selected filters.
                  </td>
                </tr>
              )}
              {!busy && report.rows.map((r) => (
                <tr key={r.feeHeadId}>
                  <td>
                    <strong style={{ color: 'var(--ink)' }}>{r.headName}</strong>
                    {r.isTuition && (
                      <span className="collect-badge info" style={{ marginLeft: 6 }}>Tuition</span>
                    )}
                  </td>
                  <td>
                    <span className="collect-badge">{r.frequencyLabel}</span>
                  </td>
                  <td style={{ textAlign: 'center' }}>{r.receiptCount}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>৳{money(r.expected)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 700, color: 'var(--accent-ink)' }}>
                    ৳{money(r.collected)}
                  </td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: r.due > 0 ? 'var(--bad)' : 'var(--muted)' }}>
                    ৳{money(r.due)}
                  </td>
                  <td className="col-share-cell">
                    <div className="catrep-share">
                      <div className="catrep-bar-track">
                        <div className="catrep-bar-fill" style={{ width: `${Math.min(100, r.sharePercent)}%` }} />
                      </div>
                      <span className="catrep-share-pct">{r.sharePercent.toFixed(1)}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            {!busy && report.rows.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={2}>Grand Total</td>
                  <td style={{ textAlign: 'center' }}>{report.totalReceipts}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>৳{money(report.totalExpected)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>
                    ৳{money(report.totalCollected)}
                  </td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: report.totalDue > 0 ? 'var(--bad)' : 'var(--ink)' }}>
                    ৳{money(report.totalDue)}
                  </td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {report.totalCollected > 0 ? '100.0%' : '0.0%'}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Print-Only Formal Signature Strip */}
      <div className="a4-signature-row">
        <div className="a4-sig-box">Prepared By (Accountant)</div>
        <div className="a4-sig-box">Verified By</div>
        <div className="a4-sig-box">{school?.headTeacher || 'Principal / Head of School'}</div>
      </div>
    </div>
  );
}
