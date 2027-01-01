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
import {
  bi,
  fmtMoney,
  fmtNum,
  schoolAddressFor,
  schoolNameFor,
  studentDisplayName,
  tr,
  trClassName,
  trFeeHead,
  useLang,
} from '../i18n';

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
        if (live) setProblem(bi('Could not load student fee collection report. Only the head and accounts may.', 'শিক্ষার্থীভিত্তিক ফি আদায়ের প্রতিবেদন লোড করা যায়নি। শুধু প্রধান শিক্ষক ও হিসাবরক্ষক এটি দেখতে পারেন।', lang));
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
      ? bi('With Collection', 'আদায়সহ', lang)
      : status === 'DUE'
        ? bi('With Due', 'বকেয়াসহ', lang)
        : status === 'CLEAR'
          ? bi('Fully Paid', 'সম্পূর্ণ পরিশোধিত', lang)
          : status === 'INACTIVE_PAID'
            ? bi('Irregular / Pending / Left (Paid)', 'অনিয়মিত / অপেক্ষমাণ / ত্যাগী (পরিশোধিত)', lang)
            : bi('All Students', 'সব শিক্ষার্থী', lang);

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
    statusText,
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
    school?.eiin ? `${bi('EIIN', 'ইআইআইএন', lang)}: ${fmtNum(school.eiin, lang)}` : '',
  ].filter(Boolean);

  return (
    <div className="wrap a4-report-sheet a4-report-wide">
      <div className="collect-head no-print">
        <div>
          {!archiveSession && <Link to="/fees/receipts" className="collect-back">← {bi('Back to Receipts', 'রসিদে ফিরুন', lang)}</Link>}
          <h1>{tr('Student-Wise Fee Collection Report', lang)}</h1>
          <p className="collect-head-sub">
            {archiveSession ? `${bi(`Session ${archiveSession}`, `শিক্ষাবর্ষ ${fmtNum(archiveSession, lang)}`, lang)} · ` : ''}{bi('Fee collection, discounts, receipts, and remaining due per student (A4 Print Ready)', 'প্রতি শিক্ষার্থীর ফি আদায়, ছাড়, রসিদ ও অবশিষ্ট বকেয়া (A4 প্রিন্টের জন্য প্রস্তুত)', lang)}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            className="collect-btn-sm"
            style={{ padding: '7px 12px' }}
            onClick={() => setShowSummary((v) => !v)}
          >
            {showSummary ? bi('Hide Summary', 'সারসংক্ষেপ লুকান', lang) : bi('Show Summary', 'সারসংক্ষেপ দেখুন', lang)}
          </button>
          <button
            type="button"
            className="collect-btn-sm"
            style={{ padding: '7px 12px' }}
            disabled={busy}
            onClick={exportSummaryCsv}
          >
            {bi('Export Summary CSV', 'সারসংক্ষেপ সিএসভি ডাউনলোড', lang)}
          </button>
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
              <Link to="/fees/category-report" className="collect-btn-outline">{tr('Category report', lang)}</Link>
              <Link to="/fees/collect" className="collect-btn-outline">{tr('Collect a fee', lang)}</Link>
            </>
          )}
        </div>
      </div>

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
              {bi('STUDENT-WISE FEE COLLECTION REPORT', 'শিক্ষার্থীভিত্তিক ফি আদায়ের প্রতিবেদন', lang)}
            </div>
          </div>
          <div style={{ textAlign: 'right', fontSize: '8pt', color: '#475569' }}>
            <div><strong>{bi('Printed:', 'মুদ্রণের তারিখ:', lang)}</strong> {fmtNum(todayInDhaka(), lang)}</div>
            <div><strong>{bi('Scope:', 'পরিধি:', lang)}</strong> {scopeParts.join(' · ')}</div>
            <div><strong>{bi('Period:', 'সময়কাল:', lang)}</strong> {periodLabel}</div>
          </div>
        </div>
      </div>

      <div className="card no-print" style={{ padding: 16 }}>
        <div className="catrep-filters">
          <div className="collect-field">
            <label htmlFor="sfs">{tr('Session', lang)}</label>
            <select
              id="sfs"
              value={sessionYear}
              disabled={Boolean(archiveSession)}
              onChange={(e) => setSessionYear(e.target.value)}
            >
              {!archiveSession && <option value="">{bi('All Sessions', 'সব শিক্ষাবর্ষ', lang)}</option>}
              {sessions.map((y) => <option key={y} value={y}>{fmtNum(y, lang)}</option>)}
            </select>
          </div>
          <div className="collect-field">
            <label htmlFor="sfc">{bi('Class / Grade', 'শ্রেণি', lang)}</label>
            <select
              id="sfc"
              value={className}
              onChange={(e) => { setClassName(e.target.value); setClassId(''); }}
            >
              <option value="">{bi('All Classes', 'সব শ্রেণি', lang)}</option>
              {classNames.map((n) => <option key={n} value={n}>{trClassName(n, lang)}</option>)}
            </select>
          </div>
          <div className="collect-field">
            <label htmlFor="sfsec">{tr('Section', lang)}</label>
            <select id="sfsec" value={classId} onChange={(e) => setClassId(e.target.value)}>
              <option value="">{bi('All Sections', 'সব শাখা', lang)}</option>
              {sectionOptions.map((c) => (
                <option key={c.classId} value={c.classId}>
                  {className ? (c.section ? tr(c.section, lang) : trClassName(c.displayName, lang)) : trClassName(c.displayName, lang)}
                </option>
              ))}
            </select>
          </div>
          <div className="collect-field">
            <label htmlFor="sfm">{bi('Payment Method', 'পরিশোধের মাধ্যম', lang)}</label>
            <select id="sfm" value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="">{bi('All Methods', 'সব মাধ্যম', lang)}</option>
              {methodOptions.map((m) => <option key={m} value={m}>{tr(m, lang)}</option>)}
            </select>
          </div>
          <div className="collect-field">
            <label htmlFor="sff">{bi('From Date', 'শুরুর তারিখ', lang)}</label>
            <input id="sff" type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </div>
          <div className="collect-field">
            <label htmlFor="sft">{bi('To Date', 'শেষের তারিখ', lang)}</label>
            <input id="sft" type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </div>
        </div>

        <div className="sturep-filters-row2">
          <div className="collect-field">
            <label htmlFor="sfq">{bi('Search Student', 'শিক্ষার্থী খুঁজুন', lang)}</label>
            <input
              id="sfq"
              placeholder={bi('Name or roll number…', 'নাম বা রোল নম্বর…', lang)}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="collect-field">
            <label htmlFor="sfst">{bi('Fee Status', 'ফি পরিশোধের অবস্থা', lang)}</label>
            <select id="sfst" value={status} onChange={(e) => setStatus(e.target.value as StudentStatusFilter)}>
              <option value="ALL">{bi('All Students', 'সব শিক্ষার্থী', lang)}</option>
              <option value="COLLECTED">{bi('With Collection', 'আদায়সহ', lang)}</option>
              <option value="DUE">{bi('With Remaining Due', 'বকেয়াসহ', lang)}</option>
              <option value="CLEAR">{bi('Fully Paid (Clear)', 'সম্পূর্ণ পরিশোধিত', lang)}</option>
              <option value="INACTIVE_PAID">{bi('Irregular / Pending / Left (Paid)', 'অনিয়মিত / অপেক্ষমাণ / ত্যাগী (পরিশোধিত)', lang)}</option>
            </select>
          </div>
          <div className="collect-field">
            <label htmlFor="sfsort">{bi('Sort By', 'সাজানোর ক্রম', lang)}</label>
            <select id="sfsort" value={sortBy} onChange={(e) => setSortBy(e.target.value as StudentSortOrder)}>
              <option value="roll">{bi('Class & Roll', 'শ্রেণি ও রোল', lang)}</option>
              <option value="collected-desc">{bi('Collected (High to Low)', 'আদায় (বেশি থেকে কম)', lang)}</option>
              <option value="due-desc">{bi('Due (High to Low)', 'বকেয়া (বেশি থেকে কম)', lang)}</option>
              <option value="name">{bi('Student Name (A–Z)', 'শিক্ষার্থীর নাম (অ–হ)', lang)}</option>
            </select>
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button type="button" className="collect-btn-sm" onClick={resetFilters}>{tr('Reset', lang)}</button>
          </div>
        </div>
        {problem && <div className="err">{problem}</div>}
      </div>

      <div className="a4-metrics-row">
        <div className="catrep-metric">
          <div className="catrep-metric-lbl">{bi('TOTAL PAYABLE', 'মোট প্রদেয়', lang)}</div>
          <div className="catrep-metric-val">৳{fmtMoney(report.totalExpected, lang)}</div>
          <div className="catrep-metric-sub">
            {bi(`Base ৳${fmtMoney(report.totalBaseExpected, 'en')} + Fine ৳${fmtMoney(report.totalFineExpected, 'en')}`, `মূল ফি ৳${fmtMoney(report.totalBaseExpected, lang)} + জরিমানা ৳${fmtMoney(report.totalFineExpected, lang)}`, lang)}
          </div>
        </div>
        <div className="catrep-metric">
          <div className="catrep-metric-lbl">{bi('TOTAL PAID', 'মোট আদায়', lang)}</div>
          <div className="catrep-metric-val good">৳{fmtMoney(report.totalCollected, lang)}</div>
          <div className="catrep-metric-sub">
            {bi(`Base ৳${fmtMoney(report.totalBasePaid, 'en')} + Fine ৳${fmtMoney(report.totalFinePaid, 'en')} (${report.totalReceipts} receipt${report.totalReceipts === 1 ? '' : 's'})`, `মূল ফি ৳${fmtMoney(report.totalBasePaid, lang)} + জরিমানা ৳${fmtMoney(report.totalFinePaid, lang)} (${fmtNum(report.totalReceipts, lang)}টি রসিদ)`, lang)}
            {report.inactivePaidAmount > 0 && (
              <div>
                {bi(`Incl. ৳${fmtMoney(report.inactivePaidAmount, 'en')} from ${report.inactivePaidStudents} Irregular/Pending/Left`, `${fmtNum(report.inactivePaidStudents, lang)} জন অনিয়মিত/অপেক্ষমাণ/ত্যাগীসহ ৳${fmtMoney(report.inactivePaidAmount, lang)}`, lang)}
              </div>
            )}
          </div>
        </div>
        <div className="catrep-metric">
          <div className="catrep-metric-lbl">{bi('TOTAL DUE', 'মোট বকেয়া', lang)}</div>
          <div className={`catrep-metric-val ${report.totalDue > 0 ? 'bad' : 'good'}`}>
            ৳{fmtMoney(report.totalDue, lang)}
          </div>
          <div className="catrep-metric-sub">
            {bi(`Base ৳${fmtMoney(report.totalBaseDue, 'en')} + Fine ৳${fmtMoney(report.totalFineDue, 'en')} (${report.owingStudents} owing)`, `মূল ফি ৳${fmtMoney(report.totalBaseDue, lang)} + জরিমানা ৳${fmtMoney(report.totalFineDue, lang)} (${fmtNum(report.owingStudents, lang)} জনের বকেয়া)`, lang)}
          </div>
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
                  {bi(`Fee Collection Summary by Category (${report.feeCategorySummary.length})`, `খাত অনুযায়ী ফি আদায়ের সারসংক্ষেপ (${fmtNum(report.feeCategorySummary.length, lang)})`, lang)}
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                  {bi('Payable, paid, and remaining due across all fee heads', 'সব ফি খাতের প্রদেয়, আদায়কৃত ও অবশিষ্ট বকেয়া', lang)} · {scopeParts.join(' · ')}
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
                    <th style={{ textAlign: 'right' }}>{bi('Payable (৳)', 'প্রদেয় (৳)', lang)}</th>
                    <th style={{ textAlign: 'right', color: 'var(--accent-ink)' }}>{bi('Paid (৳)', 'আদায়কৃত (৳)', lang)}</th>
                    <th style={{ textAlign: 'right', color: 'var(--bad)' }}>{bi('Due (৳)', 'বকেয়া (৳)', lang)}</th>
                    <th className="col-share-cell">{bi('Paid %', 'আদায়ের হার %', lang)}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.feeCategorySummary.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: 16, color: 'var(--muted)' }}>
                        {bi('No fee categories found for the selected filters.', 'নির্বাচিত ফিল্টারে কোনো ফি খাত পাওয়া যায়নি।', lang)}
                      </td>
                    </tr>
                  ) : report.feeCategorySummary.map((c) => {
                    const paidPct = c.expected > 0
                      ? Math.round((c.collected / c.expected) * 1000) / 10
                      : (c.collected > 0 ? 100 : 0);
                    return (
                      <tr key={c.feeHeadId}>
                        <td>
                          <strong style={{ color: 'var(--ink)' }}>{trFeeHead(c.headName, lang)}</strong>
                        </td>
                        <td><span className="collect-badge">{tr(c.frequencyLabel, lang)}</span></td>
                        <td style={{ textAlign: 'center' }}>{fmtNum(c.receiptCount, lang)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{fmtMoney(c.expected, lang)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 700, color: 'var(--accent-ink)' }}>
                          {fmtMoney(c.collected, lang)}
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: c.due > 0 ? 700 : 400, color: c.due > 0 ? 'var(--bad)' : 'var(--muted)' }}>
                          {fmtMoney(c.due, lang)}
                        </td>
                        <td className="col-share-cell">
                          <div className="catrep-share">
                            <div className="catrep-bar-track">
                              <div className="catrep-bar-fill" style={{ width: `${Math.min(100, paidPct)}%` }} />
                            </div>
                            <span className="catrep-share-pct">{fmtNum(paidPct.toFixed(1), lang)}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                {report.feeCategorySummary.length > 0 && (
                  <tfoot>
                    <tr>
                      <td colSpan={2}>{bi('Total (All Fee Categories)', 'মোট (সব ফি খাত)', lang)}</td>
                      <td style={{ textAlign: 'center' }}>{fmtNum(report.totalReceipts, lang)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{fmtMoney(report.totalExpected, lang)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>
                        {fmtMoney(report.totalCollected, lang)}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: report.totalDue > 0 ? 'var(--bad)' : 'var(--ink)' }}>
                        {fmtMoney(report.totalDue, lang)}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {fmtNum(report.highlights.collectionPercent.toFixed(1), lang)}%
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
                    {bi(`Summary by Student Category (${report.studentCategorySummary.length})`, `শিক্ষার্থীর ক্যাটাগরি অনুযায়ী সারসংক্ষেপ (${fmtNum(report.studentCategorySummary.length, lang)})`, lang)}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                    {bi('Base fee, fine, total payable, paid, and due grouped by student privilege category', 'শিক্ষার্থীর সুবিধা-ক্যাটাগরি অনুযায়ী মূল ফি, জরিমানা, মোট প্রদেয়, আদায় ও বকেয়া', lang)}
                  </div>
                </div>
              </div>
              <div className="table-responsive" style={{ overflowX: 'auto' }}>
                <table className="a4-category-table sturep-ledger-table">
                  <thead>
                    <tr>
                      <th>{bi('Category', 'ক্যাটাগরি', lang)}</th>
                      <th style={{ textAlign: 'center' }}>{tr('Students', lang)}</th>
                      <th style={{ textAlign: 'right' }}>{bi('Base Fee', 'মূল ফি', lang)}</th>
                      <th style={{ textAlign: 'right' }}>{bi('Fine', 'জরিমানা', lang)}</th>
                      <th style={{ textAlign: 'right' }}>{bi('Total Payable', 'মোট প্রদেয়', lang)}</th>
                      <th style={{ textAlign: 'right', color: 'var(--accent-ink)' }}>{bi('Base Paid', 'মূল ফি আদায়', lang)}</th>
                      <th style={{ textAlign: 'right', color: 'var(--bad)' }}>{bi('Base Due', 'মূল ফি বকেয়া', lang)}</th>
                      <th style={{ textAlign: 'right', color: 'var(--accent-ink)' }}>{bi('Fine Paid', 'জরিমানা আদায়', lang)}</th>
                      <th style={{ textAlign: 'right', color: 'var(--bad)' }}>{bi('Fine Due', 'জরিমানা বকেয়া', lang)}</th>
                      <th style={{ textAlign: 'right', color: 'var(--accent-ink)' }}>{bi('Total Paid', 'মোট আদায়', lang)}</th>
                      <th style={{ textAlign: 'right', color: 'var(--bad)' }}>{bi('Total Due', 'মোট বকেয়া', lang)}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.studentCategorySummary.map((c) => (
                      <tr key={c.category}>
                        <td style={{ fontWeight: 700, color: 'var(--ink)' }}>{tr(c.category, lang)}</td>
                        <td style={{ textAlign: 'center' }}>{fmtNum(c.studentCount, lang)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{fmtMoney(c.baseExpected, lang)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{fmtMoney(c.fineExpected, lang)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 700 }}>{fmtMoney(c.expected, lang)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>{fmtMoney(c.basePaid, lang)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: c.baseDue > 0 ? 'var(--bad)' : 'var(--muted)' }}>{fmtMoney(c.baseDue, lang)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>{fmtMoney(c.finePaid, lang)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: c.fineDue > 0 ? 'var(--bad)' : 'var(--muted)' }}>{fmtMoney(c.fineDue, lang)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 700, color: 'var(--accent-ink)' }}>{fmtMoney(c.collected, lang)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: c.due > 0 ? 700 : 400, color: c.due > 0 ? 'var(--bad)' : 'var(--muted)' }}>{fmtMoney(c.due, lang)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>{tr('Total', lang)}</td>
                      <td style={{ textAlign: 'center' }}>{fmtNum(report.totalStudents, lang)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{fmtMoney(report.totalBaseExpected, lang)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{fmtMoney(report.totalFineExpected, lang)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{fmtMoney(report.totalExpected, lang)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>{fmtMoney(report.totalBasePaid, lang)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: report.totalBaseDue > 0 ? 'var(--bad)' : 'var(--ink)' }}>{fmtMoney(report.totalBaseDue, lang)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>{fmtMoney(report.totalFinePaid, lang)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: report.totalFineDue > 0 ? 'var(--bad)' : 'var(--ink)' }}>{fmtMoney(report.totalFineDue, lang)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>{fmtMoney(report.totalCollected, lang)}</td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: report.totalDue > 0 ? 'var(--bad)' : 'var(--ink)' }}>{fmtMoney(report.totalDue, lang)}</td>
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
              {bi(`Student-Wise Fee & Dues Ledger (${report.totalStudents})`, `শিক্ষার্থীভিত্তিক ফি ও বকেয়া খতিয়ান (${fmtNum(report.totalStudents, lang)})`, lang)}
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
                <th style={{ textAlign: 'center', width: 44 }}>{tr('Roll', lang)}</th>
                <th>{bi('Student Name', 'শিক্ষার্থীর নাম', lang)}</th>
                <th>{bi('Category', 'ক্যাটাগরি', lang)}</th>
                <th style={{ textAlign: 'right' }}>{bi('Base Fee', 'মূল ফি', lang)}</th>
                <th style={{ textAlign: 'right' }}>{bi('Fine', 'জরিমানা', lang)}</th>
                <th style={{ textAlign: 'right' }}>{bi('Total Payable', 'মোট প্রদেয়', lang)}</th>
                <th style={{ textAlign: 'right', color: 'var(--accent-ink)' }}>{bi('Base Paid', 'মূল ফি আদায়', lang)}</th>
                <th style={{ textAlign: 'right', color: 'var(--bad)' }}>{bi('Base Due', 'মূল ফি বকেয়া', lang)}</th>
                <th style={{ textAlign: 'right', color: 'var(--accent-ink)' }}>{bi('Fine Paid', 'জরিমানা আদায়', lang)}</th>
                <th style={{ textAlign: 'right', color: 'var(--bad)' }}>{bi('Fine Due', 'জরিমানা বকেয়া', lang)}</th>
                <th style={{ textAlign: 'right', color: 'var(--accent-ink)' }}>{bi('Total Paid', 'মোট আদায়', lang)}</th>
                <th style={{ textAlign: 'right', color: 'var(--bad)' }}>{bi('Total Due', 'মোট বকেয়া', lang)}</th>
                <th style={{ textAlign: 'center' }}>{tr('Status', lang)}</th>
              </tr>
            </thead>
            <tbody>
              {busy && (
                <tr>
                  <td colSpan={13} style={{ textAlign: 'center', padding: 20, color: 'var(--muted)' }}>
                    {bi('Loading student fee collection report…', 'শিক্ষার্থীভিত্তিক ফি আদায়ের প্রতিবেদন লোড হচ্ছে…', lang)}
                  </td>
                </tr>
              )}
              {!busy && report.rows.length === 0 && (
                <tr>
                  <td colSpan={13} style={{ textAlign: 'center', padding: 20, color: 'var(--muted)' }}>
                    {bi('No students or collections found for the selected filters.', 'নির্বাচিত ফিল্টারে কোনো শিক্ষার্থী বা আদায় পাওয়া যায়নি।', lang)}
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
                    <td style={{ textAlign: 'center', fontWeight: 700 }}>{r.rollNo ? fmtNum(r.rollNo, lang) : '—'}</td>
                    <td>
                      <Link to={`/students/${r.studentId}/fees`} style={{ fontWeight: 700 }}>
                        {studentDisplayName({ fullName: r.fullName, fullNameBn: (r as { fullNameBn?: string }).fullNameBn }, lang)}
                      </Link>
                      {!classId && r.className && (
                        <span className="sturep-sub-meta">
                          {trClassName(r.className, lang)}{r.section ? ` - ${tr(r.section, lang)}` : ''}
                        </span>
                      )}
                      {r.enrollmentStatus !== 'Running' && (
                        <span className="collect-badge info" style={{ marginLeft: 5 }}>
                          {tr(r.enrollmentStatus, lang)}
                        </span>
                      )}
                      {r.unpaidCount > 0 && (
                        <span className="collect-badge bad" style={{ marginLeft: 5 }}>
                          {bi(`${r.unpaidCount} unpaid`, `${fmtNum(r.unpaidCount, lang)}টি অপরিশোধিত`, lang)}
                        </span>
                      )}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>{tr(r.privilege, lang)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{fmtMoney(r.baseExpected, lang)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{fmtMoney(r.fineExpected, lang)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 700 }}>{fmtMoney(r.expected, lang)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>{fmtMoney(r.basePaid, lang)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: r.baseDue > 0 ? 'var(--bad)' : 'var(--muted)' }}>{fmtMoney(r.baseDue, lang)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>{fmtMoney(r.finePaid, lang)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: r.fineDue > 0 ? 'var(--bad)' : 'var(--muted)' }}>{fmtMoney(r.fineDue, lang)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 700, color: 'var(--accent-ink)' }}>{fmtMoney(r.collected, lang)}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: r.due > 0 ? 700 : 400, color: r.due > 0 ? 'var(--bad)' : 'var(--muted)' }}>{fmtMoney(r.due, lang)}</td>
                    <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                      <span className={`collect-badge ${statusClass}`}>{tr(r.feeStatus, lang)}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {!busy && report.rows.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={3}>{bi(`Total (${report.totalStudents} student${report.totalStudents === 1 ? '' : 's'})`, `মোট (${fmtNum(report.totalStudents, lang)} জন শিক্ষার্থী)`, lang)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{fmtMoney(report.totalBaseExpected, lang)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{fmtMoney(report.totalFineExpected, lang)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{fmtMoney(report.totalExpected, lang)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>{fmtMoney(report.totalBasePaid, lang)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: report.totalBaseDue > 0 ? 'var(--bad)' : 'var(--ink)' }}>{fmtMoney(report.totalBaseDue, lang)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>{fmtMoney(report.totalFinePaid, lang)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: report.totalFineDue > 0 ? 'var(--bad)' : 'var(--ink)' }}>{fmtMoney(report.totalFineDue, lang)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--accent-ink)' }}>{fmtMoney(report.totalCollected, lang)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: report.totalDue > 0 ? 'var(--bad)' : 'var(--ink)' }}>{fmtMoney(report.totalDue, lang)}</td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      <div className="a4-signature-row">
        <div className="a4-sig-box">{bi('Prepared By (Accountant)', 'প্রস্তুতকারী (হিসাবরক্ষক)', lang)}</div>
        <div className="a4-sig-box">{bi('Verified By', 'যাচাইকারী', lang)}</div>
        <div className="a4-sig-box">{school?.headTeacher || bi('Principal / Head of School', 'অধ্যক্ষ / প্রধান শিক্ষক', lang)}</div>
      </div>
    </div>
  );
}
