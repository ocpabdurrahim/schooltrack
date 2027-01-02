import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth';
import { type SchoolSettings, getSettings } from '../data/admin';
import { availableSessionYears, previousSessionYears } from '../data/archive';
import { type Exam, listExams } from '../data/exams';
import {
  type Payment,
  type StructureRow,
  currentYear,
  listAllPayments,
  listStructure,
} from '../data/fees';
import { type StudentDetail, findStudents } from '../data/people';
import { normalizeSessionYear } from '../data/session';
import AttendanceMonthly from './AttendanceMonthly';
import CategoryCollection from './CategoryCollection';
import Dues from './Dues';
import LowAttendance from './LowAttendance';
import ProgressReport from './ProgressReport';
import Receipts from './Receipts';
import Results from './Results';
import StudentFeeReport from './StudentFeeReport';
import Students from './Students';
import { bi, fmtNum, tr, useLang } from '../i18n';
import { isAdminRole } from '../data/roles';

export type ArchiveTab = 'students' | 'results' | 'attendance' | 'fees';
type ResultsSubView = 'sheets' | 'progress';
type AttendanceSubView = 'monthly' | 'low';
type FeesSubView = 'student-report' | 'category-report' | 'receipts' | 'dues';

/**
 * Session-scoped Archive hub: renders the exact same pages and features as
 * the current session (Students, Results/Progress, Monthly/Low Attendance,
 * Student/Category Fee Reports, Receipts & Dues) for any previous session.
 */
export default function Archive({ initialTab = 'students' }: { initialTab?: ArchiveTab }) {
  const lang = useLang();
  const { access } = useAuth();
  const maySeeMoney = access.kind === 'staff' && (isAdminRole(access.role) || access.role === 'ACCOUNTS');

  const [tab, setTab] = useState<ArchiveTab>(
    initialTab === 'fees' && !maySeeMoney ? 'students' : initialTab,
  );
  useEffect(() => {
    setTab(initialTab === 'fees' && !maySeeMoney ? 'students' : initialTab);
  }, [initialTab, maySeeMoney]);

  const [resultsView, setResultsView] = useState<ResultsSubView>('sheets');
  const [attendanceView, setAttendanceView] = useState<AttendanceSubView>('monthly');
  const [feesView, setFeesView] = useState<FeesSubView>('student-report');

  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [exams, setExams] = useState<Exam[]>([]);
  const [students, setStudents] = useState<StudentDetail[]>([]);
  const [structure, setStructure] = useState<StructureRow[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);

  const [sessionYear, setSessionYear] = useState('');
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [set, ex, stus, str, pays] = await Promise.all([
          getSettings().catch(() => null),
          listExams().catch(() => [] as Exam[]),
          findStudents(null, '', true).catch(() => [] as StudentDetail[]),
          maySeeMoney ? listStructure().catch(() => [] as StructureRow[]) : Promise.resolve([] as StructureRow[]),
          maySeeMoney ? listAllPayments().catch(() => [] as Payment[]) : Promise.resolve([] as Payment[]),
        ]);
        if (!live) return;
        setSettings(set);
        setExams(ex);
        setStudents(stus);
        setStructure(str);
        setPayments(pays);

        const curYear = normalizeSessionYear(set?.sessionLabel, currentYear());
        const allYears = availableSessionYears({
          sessionLabel: set?.sessionLabel,
          exams: ex,
          structure: str,
          payments: pays,
          students: stus,
          currentYear: currentYear(),
        });
        const prev = previousSessionYears(allYears, curYear);
        const initial = prev[0] ?? String((Number(curYear) || Number(currentYear())) - 1);
        setSessionYear((was) => (was && prev.includes(was) ? was : initial));
        setProblem('');
      } catch {
        if (live) setProblem(bi('Could not load archived sessions.', 'আর্কাইভ করা শিক্ষাবর্ষ লোড করা যায়নি।', lang));
      } finally {
        if (live) setBusy(false);
      }
    })();
    return () => { live = false; };
  }, [maySeeMoney]);

  const currentSessionYear = useMemo(
    () => normalizeSessionYear(settings?.sessionLabel, currentYear()),
    [settings],
  );

  const prevYears = useMemo(() => {
    const all = availableSessionYears({
      sessionLabel: settings?.sessionLabel,
      exams,
      structure,
      payments,
      students,
      currentYear: currentYear(),
    });
    const prev = previousSessionYears(all, currentSessionYear);
    if (prev.length > 0) return prev;
    const fallbackPrev = String((Number(currentSessionYear) || Number(currentYear())) - 1);
    return fallbackPrev ? [fallbackPrev] : [];
  }, [settings, exams, structure, payments, students, currentSessionYear]);

  const pillStyle = (active: boolean) => ({
    marginTop: 0,
    ...(active ? {} : { opacity: 0.85 }),
  });

  return (
    <>
      <div className="wrap no-print" style={{ paddingBottom: 0 }}>
        <div className="card" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between' }}>
            <div style={{ flex: '0 1 220px' }}>
              <label htmlFor="arch-session">{tr('Archive · Previous session', lang)}</label>
              <select
                id="arch-session"
                value={sessionYear}
                disabled={busy || prevYears.length === 0}
                onChange={(e) => setSessionYear(e.target.value)}
              >
                {prevYears.map((y) => (
                  <option key={y} value={y}>{bi(`Session ${y}`, `শিক্ষাবর্ষ ${fmtNum(y, lang)}`, lang)}</option>
                ))}
              </select>
            </div>

            {tab === 'results' && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={resultsView === 'sheets' ? '' : 'ghost'}
                  style={pillStyle(resultsView === 'sheets')}
                  onClick={() => setResultsView('sheets')}
                >
                  {tr('Result / Tabulation / Merit', lang)}
                </button>
                <button
                  type="button"
                  className={resultsView === 'progress' ? '' : 'ghost'}
                  style={pillStyle(resultsView === 'progress')}
                  onClick={() => setResultsView('progress')}
                >
                  {tr('Progress report', lang)}
                </button>
              </div>
            )}

            {tab === 'attendance' && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={attendanceView === 'monthly' ? '' : 'ghost'}
                  style={pillStyle(attendanceView === 'monthly')}
                  onClick={() => setAttendanceView('monthly')}
                >
                  {tr('Monthly sheet', lang)}
                </button>
                <button
                  type="button"
                  className={attendanceView === 'low' ? '' : 'ghost'}
                  style={pillStyle(attendanceView === 'low')}
                  onClick={() => setAttendanceView('low')}
                >
                  {tr('Low attendance', lang)}
                </button>
              </div>
            )}

            {tab === 'fees' && maySeeMoney && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={feesView === 'student-report' ? '' : 'ghost'}
                  style={pillStyle(feesView === 'student-report')}
                  onClick={() => setFeesView('student-report')}
                >
                  {tr('Student report', lang)}
                </button>
                <button
                  type="button"
                  className={feesView === 'category-report' ? '' : 'ghost'}
                  style={pillStyle(feesView === 'category-report')}
                  onClick={() => setFeesView('category-report')}
                >
                  {tr('Category report', lang)}
                </button>
                <button
                  type="button"
                  className={feesView === 'receipts' ? '' : 'ghost'}
                  style={pillStyle(feesView === 'receipts')}
                  onClick={() => setFeesView('receipts')}
                >
                  {tr('Receipts', lang)}
                </button>
                <button
                  type="button"
                  className={feesView === 'dues' ? '' : 'ghost'}
                  style={pillStyle(feesView === 'dues')}
                  onClick={() => setFeesView('dues')}
                >
                  {tr('Dues', lang)}
                </button>
              </div>
            )}
          </div>
          {problem && <div className="err" style={{ marginTop: 10 }}>{problem}</div>}
        </div>
      </div>

      {sessionYear && tab === 'students' && (
        <Students key={`arch-stu-${sessionYear}`} archiveSession={sessionYear} />
      )}
      {sessionYear && tab === 'results' && resultsView === 'sheets' && (
        <Results key={`arch-res-${sessionYear}`} archiveSession={sessionYear} />
      )}
      {sessionYear && tab === 'results' && resultsView === 'progress' && (
        <ProgressReport key={`arch-prog-${sessionYear}`} archiveSession={sessionYear} />
      )}
      {sessionYear && tab === 'attendance' && attendanceView === 'monthly' && (
        <AttendanceMonthly key={`arch-attm-${sessionYear}`} archiveSession={sessionYear} />
      )}
      {sessionYear && tab === 'attendance' && attendanceView === 'low' && (
        <LowAttendance key={`arch-attl-${sessionYear}`} archiveSession={sessionYear} />
      )}
      {sessionYear && tab === 'fees' && maySeeMoney && feesView === 'student-report' && (
        <StudentFeeReport key={`arch-fsr-${sessionYear}`} archiveSession={sessionYear} />
      )}
      {sessionYear && tab === 'fees' && maySeeMoney && feesView === 'category-report' && (
        <CategoryCollection key={`arch-fcr-${sessionYear}`} archiveSession={sessionYear} />
      )}
      {sessionYear && tab === 'fees' && maySeeMoney && feesView === 'receipts' && (
        <Receipts key={`arch-frec-${sessionYear}`} archiveSession={sessionYear} />
      )}
      {sessionYear && tab === 'fees' && maySeeMoney && feesView === 'dues' && (
        <Dues key={`arch-fdues-${sessionYear}`} archiveSession={sessionYear} />
      )}
    </>
  );
}
