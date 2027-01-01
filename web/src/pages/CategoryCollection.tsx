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
import {
  bi,
  fmtMoney,
  fmtNum,
  schoolAddressFor,
  schoolNameFor,
  tr,
  trClassName,
  trFeeHead,
  useLang,
} from '../i18n';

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
        if (live) setProblem(bi('Could not load category collection report. Only the head and accounts may.', 'খাতভিত্তিক ফি আদায়ের প্রতিবেদন লোড করা যায়নি। শুধু প্রধান শিক্ষক ও হিসাবরক্ষক এটি দেখতে পারেন।', lang));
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
    sessionYear
      ? bi(`Session ${sessionYear}`, `শিক্ষাবর্ষ ${fmtNum(sessionYear, lang)}`, lang)
      : bi('All Sessions', 'সব শিক্ষাবর্ষ', lang),
    classId
      ? trClassName(classes.find((c) => c.classId === classId)?.displayName ?? className, lang)
      : className
        ? trClassName(className, lang)
        : bi('All Classes', 'সব শ্রেণি', lang),
    method ? tr(method, lang) : bi('All Methods', 'সব মাধ্যম', lang),
  ];
  const periodLabel =
    fromDate && toDate
      ? bi(`${fromDate} to ${toDate}`, `${fmtNum(fromDate, lang)} থেকে ${fmtNum(toDate, lang)}`, lang)
      : fromDate
        ? bi(`From ${fromDate}`, `${fmtNum(fromDate, lang)} থেকে`, lang)
        : toDate
          ? bi(`Up to ${toDate}`, `${fmtNum(toDate, lang)} পর্যন্ত`, lang)
          : bi('All Dates', 'সব তারিখ', lang);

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
    school?.eiin ? `${bi('EIIN', 'ইআইআইএন', lang)}: ${fmtNum(school.eiin, lang)}` : '',
  ].filter(Boolean);

  return (
    <div className="wrap a4-report-sheet">
      {/* Top Screen Action Header */}
      <div className="collect-head no-print">
        <div>
          {!archiveSession && <Link to="/fees/receipts" className="collect-back">← {bi('Back to Receipts', 'রসিদে ফিরুন', lang)}</Link>}
          <h1>{tr('Category-Wise Fee Collection Report', lang)}</h1>
          <p className="collect-head-sub">
            {archiveSession ? `${bi(`Session ${archiveSession}`, `শিক্ষাবর্ষ ${fmtNum(archiveSession, lang)}`, lang)} · ` : ''}{bi('Breakdown of total fees collected, expected, and remaining due per fee category (A4 Print Ready)', 'ফি খাত অনুযায়ী মোট আদায়, প্রত্যাশিত ও অবশিষ্ট বকেয়ার হিসাব (A4 প্রিন্টের জন্য প্রস্তুত)', lang)}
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
            {tr('Export CSV', lang)}
          </button>
          <button
            type="button"
            className="ghost"
            style={{ marginTop: 0, padding: '7px 12px', fontSize: 13 }}
            disabled={busy}
            onClick={() => window.print()}
          >
            {tr('Print A4 Report', lang)}
          </button>
          {!archiveSession && (
            <>
              <Link to="/fees/student-report" className="collect-btn-outline">{bi('Student Report', 'শিক্ষার্থীভিত্তিক প্রতিবেদন', lang)}</Link>
              <Link to="/fees/collect" className="collect-btn-outline">{tr('Collect a fee', lang)}</Link>
            </>
          )}
        </div>
      </div>

      {/* Print-Only A4 Portrait Letterhead */}
      <div className="a4-print-letterhead">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 }}>
          <div>
            <div style={{ fontSize: '14pt', fontWeight: 800, color: '#0f172a' }}>
              {schoolNameFor(school?.instituteName, school?.instituteNameBn, lang) || bi('School', 'বিদ্যালয়', lang)}
            </div>
            {subParts.length > 0 && (
              <div style={{ fontSize: '8pt', color: '#475569' }}>{subParts.join(' · ')}</div>
            )}
            <div style={{ fontSize: '11pt', fontWeight: 800, marginTop: 4, color: '#0f172a' }}>
              {bi('CATEGORY-WISE FEE COLLECTION REPORT', 'খাতভিত্তিক ফি আদায়ের প্রতিবেদন', lang)}
            </div>
          </div>
          <div style={{ textAlign: 'right', fontSize: '8pt', color: '#475569' }}>
            <div><strong>{bi('Printed:', 'মুদ্রণের তারিখ:', lang)}</strong> {fmtNum(todayInDhaka(), lang)}</div>
            <div><strong>{bi('Scope:', 'পরিধি:', lang)}</strong> {scopeParts.join(' · ')}</div>
            <div><strong>{bi('Period:', 'সময়কাল:', lang)}</strong> {periodLabel}</div>
          </div>
        </div>
      </div>

      {/* Filters Card */}
      <div className="card no-print" style={{ padding: 16 }}>
        <div className="catrep-filters">
          <div className="collect-field">
            <label htmlFor="crs">{tr('Session', lang)}</label>
            <select
              id="crs"
              value={sessionYear}
              disabled={Boolean(archiveSession)}
              onChange={(e) => setSessionYear(e.target.value)}
            >
              {!archiveSession && <option value="">{bi('All Sessions', 'সব শিক্ষাবর্ষ', lang)}</option>}
              {sessions.map((y) => <option key={y} value={y}>{fmtNum(y, lang)}</option>)}
            </select>
          </div>
          <div className="collect-field">
            <label htmlFor="crc">{bi('Class / Grade', 'শ্রেণি', lang)}</label>
            <select
              id="crc"
              value={className}
              onChange={(e) => { setClassName(e.target.value); setClassId(''); }}
            >
              <option value="">{bi('All Classes', 'সব শ্রেণি', lang)}</option>
              {classNames.map((n) => <option key={n} value={n}>{trClassName(n, lang)}</option>)}
            </select>
          </div>
          <div className="collect-field">
            <label htmlFor="crsec">{tr('Section', lang)}</label>
            <select id="crsec" value={classId} onChange={(e) => setClassId(e.target.value)}>
              <option value="">{bi('All Sections', 'সব শাখা', lang)}</option>
              {sectionOptions.map((c) => (
                <option key={c.classId} value={c.classId}>
                  {className ? (c.section ? tr(c.section, lang) : trClassName(c.displayName, lang)) : trClassName(c.displayName, lang)}
                </option>
              ))}
            </select>
          </div>
          <div className="collect-field">
            <label htmlFor="crm">{bi('Payment Method', 'পরিশোধের মাধ্যম', lang)}</label>
            <select id="crm" value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="">{bi('All Methods', 'সব মাধ্যম', lang)}</option>
              {methodOptions.map((m) => <option key={m} value={m}>{tr(m, lang)}</option>)}
            </select>
          </div>
          <div className="collect-field">
            <label htmlFor="crf">{bi('From Date', 'শুরুর তারিখ', lang)}</label>
            <input id="crf" type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </div>
          <div className="collect-field">
            <label htmlFor="crt">{bi('To Date', 'শেষের তারিখ', lang)}</label>
            <input id="crt" type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
          <button type="button" className="collect-btn-sm" onClick={resetFilters}>{tr('Reset', lang)}</button>
        </div>
        {problem && <div className="err">{problem}</div>}
      </div>

      {/* Summary Metrics */}
      <div className="a4-metrics-row">
        <div className="catrep-metric">
          <div className="catrep-metric-lbl">{bi('TOTAL COLLECTED', 'মোট আদায়', lang)}</div>
          <div className="catrep-metric-val good">৳{fmtMoney(report.totalCollected, lang)}</div>
          <div className="catrep-metric-sub">
            {bi(
              `${report.totalReceipts} receipt${report.totalReceipts === 1 ? '' : 's'}`,
              `${fmtNum(report.totalReceipts, lang)}টি রসিদ`,
              lang,
            )}
            {report.inactiveCollected > 0
              ? bi(
                  ` · incl. ৳${money(report.inactiveCollected)} Irregular/Pending/Left`,
                  ` · অনিয়মিত/অপেক্ষমাণ/ত্যাগীসহ ৳${fmtMoney(report.inactiveCollected, lang)}`,
                  lang,
                )
              : ''}
          </div>
        </div>
        <div className="catrep-metric">
          <div className="catrep-metric-lbl">{bi('TOTAL EXPECTED', 'মোট প্রত্যাশিত', lang)}</div>
          <div className="catrep-metric-val">৳{fmtMoney(report.totalExpected, lang)}</div>
          <div className="catrep-metric-sub">
            {report.totalDiscount > 0
              ? bi(
                  `৳${money(report.totalDiscount)} discount allowed`,
                  `৳${fmtMoney(report.totalDiscount, lang)} ছাড় দেওয়া হয়েছে`,
                  lang,
                )
              : bi('Net of privilege waivers', 'সুবিধাজনিত মওকুফ বাদে', lang)}
          </div>
        </div>
        <div className="catrep-metric">
          <div className="catrep-metric-lbl">{bi('OUTSTANDING DUE', 'অবশিষ্ট বকেয়া', lang)}</div>
          <div className={`catrep-metric-val ${report.totalDue > 0 ? 'bad' : 'good'}`}>
            ৳{fmtMoney(report.totalDue, lang)}
          </div>
          <div className="catrep-metric-sub">{bi('Unsettled balance', 'অপরিশোধিত ব্যালান্স', lang)}</div>
        </div>
        <div className="catrep-metric">
          <div className="catrep-metric-lbl" style={{ marginBottom: 4 }}>{bi('BY METHOD', 'মাধ্যম অনুযায়ী', lang)}</div>
          {report.byMethod.map((m) => (
            <div key={m.method} className="catrep-method-row">
              <span style={{ color: 'var(--muted)' }}>{tr(m.method, lang)}</span>
              <strong>৳{fmtMoney(m.amount, lang)}</strong>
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
              {bi('Collected Fees by Category', 'খাত অনুযায়ী আদায়কৃত ফি', lang)}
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
                <th>{bi('Fee Category', 'ফি খাত', lang)}</th>
                <th>{bi('Frequency', 'মেয়াদ', lang)}</th>
                <th style={{ textAlign: 'center' }}>{tr('Receipts', lang)}</th>
                <th style={{ textAlign: 'right' }}>{bi('Expected (৳)', 'প্রত্যাশিত (৳)', lang)}</th>
                <th style={{ textAlign: 'right', color: 'var(--accent-ink)' }}>{bi('Collected (৳)', 'আদায়কৃত (৳)', lang)}</th>
                <th style={{ textAlign: 'right', color: 'var(--bad)' }}>{bi('Due (৳)', 'বকেয়া (৳)', lang)}</th>
                <th className="col-share-cell">{bi('Share', 'অংশ', lang)}</th>
              </tr>
            </thead>
            <tbody>
              {busy && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 20, color: 'var(--muted)' }}>
                    {bi('Loading category collection report…', 'খাতভিত্তিক ফি আদায়ের প্রতিবেদন লোড হচ্ছে…', lang)}
                  </td>
                </tr>
              )}
              {!busy && report.rows.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 20, color: 'var(--muted)' }}>
                    {bi('No fee categories or collections found for the selected filters.', 'নির্বাচিত ফিল্টারে কোনো ফি খাত বা আদায় পাওয়া যায়নি।', lang)}
                  </td>
                </tr>
              )}
              {!busy && report.rows.map((r) => (
                <tr key={r.feeHeadId}>
                  <td>
                    <strong style={{ color: 'var(--ink)' }}>{trFeeHead(r.headName, lang)}</strong>
                    {r.isTuition && (
                      <span className="collect-badge info" style={{ marginLeft: 6 }}>{bi('Tuition', 'বেতন', lang)}</span>
                    )}
                  </td>
                  <td>
                    <span className="collect-badge">{tr(r.frequencyLabel, lang)}</span>
                  </td>
                  <td style={{ textAlign: 'center' }}>{fmtNum(r.receiptCount, lang)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>৳{fmtMoney(r.expected, lang)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 700, color: 'var(--accent-ink)' }}>
                    ৳{fmtMoney(r.collected, lang)}
                  </td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: r.due > 0 ? 'var(--bad)' : 'var(--muted)' }}>
                    ৳{fmtMoney(r.due, lang)}
                  </td>
                  <td className="col-share-cell">
                    <div className="catrep-share">
                      <div className="catrep-bar-track">
                        <div className="catrep-bar-fill" style={{ width: `${Math.min(100, r.sharePercent)}%` }} />
                      </div>
                      <span className="catrep-share-pct">{fmtNum(r.sharePercent.toFixed(1), lang)}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            {!busy && report.rows.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={2}>{tr('Grand Total', lang)}</td>
                  <td style={{ textAlign: 'center' }}>{fmtNum(report.totalReceipts, lang)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>৳{fmtMoney(report.totalExpected, lang)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>
                    ৳{fmtMoney(report.totalCollected, lang)}
                  </td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: report.totalDue > 0 ? 'var(--bad)' : 'var(--ink)' }}>
                    ৳{fmtMoney(report.totalDue, lang)}
                  </td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {fmtNum(report.totalCollected > 0 ? '100.0' : '0.0', lang)}%
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Print-Only Formal Signature Strip */}
      <div className="a4-signature-row">
        <div className="a4-sig-box">{bi('Prepared By (Accountant)', 'প্রস্তুতকারী (হিসাবরক্ষক)', lang)}</div>
        <div className="a4-sig-box">{bi('Verified By', 'যাচাইকারী', lang)}</div>
        <div className="a4-sig-box">{school?.headTeacher || bi('Principal / Head of School', 'অধ্যক্ষ / প্রধান শিক্ষক', lang)}</div>
      </div>
    </div>
  );
}
