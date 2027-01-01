import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { formatClassLabel } from '../data/attendance';
import { type ClassRow, type SchoolSettings, getSettings, listAllClasses, saveStudentEdits } from '../data/admin';
import { type AttendanceStats, attendanceBreakdown, marksBetween } from '../data/attendanceReports';
import { canEditStudentInClass, managedClassesFor } from '../data/classteacher';
import {
  type Exam,
  type ResultRow,
  type Subject,
  listExams,
  listSubjects,
  marksForExam,
  meritOrder,
  sheetFor,
  totalMarks,
} from '../data/exams';
import {
  type FeeHead,
  type Payment,
  type StructureRow,
  currentYear,
  listAllPayments,
  listFeeHeads,
  listStructure,
  money,
} from '../data/fees';
import { gpaText } from '../data/grading';
import { normalGroup } from '../data/groups';
import { type StudentDetail, findStudents } from '../data/people';
import { normalPrivilege } from '../data/privileges';
import { normalizeSessionYear } from '../data/session';
import { buildStudentFeeReport, type StudentStatusFilter } from '../data/studentfeereport';
import { normalStudentStatus, STUDENT_STATUSES } from '../data/studentstatus';
import { isAbsentFromExam } from '../data/tabsheet';
import {
  archiveStudentsForSession,
  availableSessionYears,
  defaultArchiveSession,
  sessionReceiptsForYear,
} from '../data/archive';
import { safeFileName, save as saveFile, workbookOf } from '../data/xlsx';
import { bi, fmtMark, fmtNum, subjectDisplayName, tr, useLang } from '../i18n';

export type ArchiveTab = 'students' | 'results' | 'attendance' | 'fees';

/**
 * Session-scoped Archive hub: Students info, Results info, Attendance info,
 * and Fee info strictly for the chosen academic session year.
 */
export default function Archive({ initialTab = 'students' }: { initialTab?: ArchiveTab }) {
  const lang = useLang();
  const { access } = useAuth();
  const maySeeMoney = access.kind === 'staff' && (access.role === 'ADMIN' || access.role === 'ACCOUNTS');
  const isClassTeacherOnly = access.kind === 'staff' && access.role === 'CLASS_TEACHER';

  const [tab, setTab] = useState<ArchiveTab>(
    initialTab === 'fees' && !maySeeMoney ? 'students' : initialTab,
  );
  useEffect(() => {
    setTab(initialTab === 'fees' && !maySeeMoney ? 'students' : initialTab);
  }, [initialTab, maySeeMoney]);

  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [allStudents, setAllStudents] = useState<StudentDetail[]>([]);
  const [heads, setHeads] = useState<FeeHead[]>([]);
  const [structure, setStructure] = useState<StructureRow[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);

  const [sessionYear, setSessionYear] = useState('');
  const [classId, setClassId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');

  // Session-specific loaded records
  const [sessionMarks, setSessionMarks] = useState<ResultRow[]>([]);
  const [attMarksByClass, setAttMarksByClass] = useState<Map<string, Awaited<ReturnType<typeof marksBetween>>>>(new Map());
  const [selectedExamId, setSelectedExamId] = useState('');
  const [resultView, setResultView] = useState<'sheet' | 'merit'>('sheet');
  const [hideAbsent, setHideAbsent] = useState(false);
  const [feeStatusFilter, setFeeStatusFilter] = useState<StudentStatusFilter>('ALL');

  const mayEditStudents = access.kind === 'staff' && (
    access.role === 'ADMIN' || access.role === 'OFFICE' || access.role === 'CLASS_TEACHER'
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [moveSessionTo, setMoveSessionTo] = useState('');
  const [movingSession, setMovingSession] = useState(false);
  const [moveNote, setMoveNote] = useState('');
  const [busy, setBusy] = useState(true);
  const [loadingSession, setLoadingSession] = useState(false);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [set, cls, ex, sub, stus, hds, str, pays] = await Promise.all([
          getSettings(),
          listAllClasses(),
          listExams(),
          listSubjects(),
          findStudents(null, '', true),
          maySeeMoney ? listFeeHeads().catch(() => []) : Promise.resolve([] as FeeHead[]),
          maySeeMoney ? listStructure().catch(() => []) : Promise.resolve([] as StructureRow[]),
          maySeeMoney ? listAllPayments().catch(() => []) : Promise.resolve([] as Payment[]),
        ]);
        if (!live) return;
        setSettings(set);
        setClasses(cls);
        setExams(ex);
        setSubjects(sub);
        setAllStudents(stus);
        setHeads(hds);
        setStructure(str);
        setPayments(pays);

        const curYear = normalizeSessionYear(set?.sessionLabel, currentYear());
        const years = availableSessionYears({
          sessionLabel: set?.sessionLabel,
          exams: ex,
          structure: str,
          payments: pays,
          students: stus,
          currentYear: currentYear(),
        });
        const initialSession = defaultArchiveSession(years, curYear);
        setSessionYear((was) => was || initialSession);
        setMoveSessionTo((was) => {
          if (was) return was;
          if (curYear && curYear !== initialSession) return curYear;
          return String((Number(initialSession) || Number(currentYear())) + 1);
        });
        setProblem('');
      } catch {
        if (live) setProblem('Could not load archive data.');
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

  const years = useMemo(
    () => availableSessionYears({
      sessionLabel: settings?.sessionLabel,
      exams,
      structure,
      payments,
      students: allStudents,
      currentYear: currentYear(),
    }),
    [settings, exams, structure, payments, allStudents],
  );

  const sessionExams = useMemo(
    () => exams.filter((e) => e.examYear.trim() === sessionYear),
    [exams, sessionYear],
  );

  useEffect(() => {
    setSelectedExamId((prev) => (
      sessionExams.some((e) => e.examId === prev) ? prev : (sessionExams[0]?.examId ?? '')
    ));
  }, [sessionExams]);

  useEffect(() => {
    let live = true;
    if (!sessionYear || busy) return () => { live = false; };
    setLoadingSession(true);
    (async () => {
      try {
        const marksList = await Promise.all(
          sessionExams.map((e) => marksForExam(e.examId).catch(() => [] as ResultRow[])),
        );
        const attEntries = await Promise.all(
          classes.map(async (c) => [
            c.classId,
            await marksBetween(c.classId, `${sessionYear}-01-01`, `${sessionYear}-12-31`).catch(() => []),
          ] as const),
        );
        if (!live) return;
        setSessionMarks(marksList.flat());
        setAttMarksByClass(new Map(attEntries));
        setProblem('');
      } catch {
        if (live) setProblem('Could not read records for that session.');
      } finally {
        if (live) setLoadingSession(false);
      }
    })();
    return () => { live = false; };
  }, [sessionYear, sessionExams, classes, busy]);

  const attendanceClassByStudent = useMemo(() => {
    const map = new Map<string, string>();
    for (const [cid, list] of attMarksByClass) {
      for (const m of list) {
        if (!map.has(m.studentId)) map.set(m.studentId, cid);
      }
    }
    return map;
  }, [attMarksByClass]);

  const sessionPayments = useMemo(
    () => payments.filter((p) => (p.lines ?? []).some((l) => l.sessionYear === sessionYear)),
    [payments, sessionYear],
  );

  const visibleClasses = useMemo(
    () => (isClassTeacherOnly ? managedClassesFor(access, classes) : classes),
    [isClassTeacherOnly, access, classes],
  );

  useEffect(() => {
    if (!isClassTeacherOnly) return;
    setClassId((prev) => (
      visibleClasses.some((c) => c.classId === prev)
        ? prev
        : (visibleClasses[0]?.classId ?? '')
    ));
  }, [isClassTeacherOnly, visibleClasses]);

  const sessionStudents = useMemo(() => {
    const list = archiveStudentsForSession({
      sessionYear,
      isCurrentSession: sessionYear === currentSessionYear,
      allStudents,
      classes,
      sessionMarks,
      sessionPayments,
      attendanceClassByStudent,
    });
    if (!isClassTeacherOnly) return list;
    return list.filter((s) => canEditStudentInClass(access, s.classId, classes));
  }, [
    sessionYear, currentSessionYear, allStudents, classes, sessionMarks,
    sessionPayments, attendanceClassByStudent, isClassTeacherOnly, access,
  ]);

  const filteredStudents = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return sessionStudents.filter((s) => {
      if (classId && s.classId !== classId) return false;
      if (statusFilter && normalStudentStatus(s) !== statusFilter) return false;
      if (!needle) return true;
      return (
        s.fullName.toLowerCase().includes(needle)
        || String(s.rollNo).includes(needle)
        || (s.regNo ?? '').toLowerCase().includes(needle)
      );
    });
  }, [sessionStudents, classId, statusFilter, search]);

  const classMap = useMemo(() => new Map(classes.map((c) => [c.classId, c])), [classes]);

  // --- Results tab ---
  const resultClassId = classId || visibleClasses[0]?.classId || '';
  const selectedExam = sessionExams.find((e) => e.examId === selectedExamId);
  const resultStudents = useMemo(
    () => sessionStudents.filter((s) => s.classId === resultClassId),
    [sessionStudents, resultClassId],
  );
  const resultMarks = useMemo(
    () => sessionMarks.filter((m) => m.examId === selectedExamId && m.classId === resultClassId),
    [sessionMarks, selectedExamId, resultClassId],
  );
  const resultRows = useMemo(() => {
    if (!selectedExamId || !resultClassId) return [];
    const byStudentMarks = new Map<string, ResultRow[]>();
    for (const m of resultMarks) {
      const list = byStudentMarks.get(m.studentId);
      if (list) list.push(m);
      else byStudentMarks.set(m.studentId, [m]);
    }
    const cohort = resultStudents.filter((s) => byStudentMarks.has(s.studentId));
    const base = cohort.length ? cohort : resultStudents;
    return sheetFor(base, subjects, resultMarks, selectedExamId);
  }, [selectedExamId, resultClassId, resultMarks, resultStudents, subjects]);

  const shownResults = useMemo(() => {
    const ordered = resultView === 'merit' ? meritOrder(resultRows) : resultRows;
    return hideAbsent ? ordered.filter((r) => !isAbsentFromExam(r.tabulation)) : ordered;
  }, [resultRows, resultView, hideAbsent]);

  // --- Attendance tab ---
  const sessionAttendanceByStudent = useMemo(() => {
    const allMarks = classId
      ? (attMarksByClass.get(classId) ?? [])
      : [...attMarksByClass.values()].flat();
    return attendanceBreakdown(filteredStudents, allMarks);
  }, [attMarksByClass, classId, filteredStudents]);

  // --- Fees tab ---
  const sessionAbsencesMap = useMemo(() => {
    const counts = new Map<string, number>();
    for (const list of attMarksByClass.values()) {
      for (const m of list) {
        if (m.status === 'A') counts.set(m.studentId, (counts.get(m.studentId) ?? 0) + 1);
      }
    }
    return new Map([[sessionYear, counts]]);
  }, [attMarksByClass, sessionYear]);

  const sessionFeeReport = useMemo(() => {
    if (!maySeeMoney || !sessionYear) return null;
    const selectedCls = classMap.get(classId);
    return buildStudentFeeReport({
      classes,
      heads,
      structure: structure.filter((r) => r.sessionYear === sessionYear),
      exams: sessionExams,
      students: sessionStudents,
      payments: sessionPayments,
      absencesBySession: sessionAbsencesMap,
      filters: {
        sessionYear,
        className: '',
        classId: selectedCls?.classId ?? '',
        method: '',
        fromDate: '',
        toDate: '',
        status: feeStatusFilter,
        query: search,
        sortBy: 'roll',
      },
    });
  }, [
    maySeeMoney, sessionYear, classes, classMap, classId, heads, structure,
    sessionExams, sessionStudents, sessionPayments, sessionAbsencesMap, feeStatusFilter, search,
  ]);

  const sessionReceipts = useMemo(() => {
    if (!maySeeMoney || !sessionYear) return [];
    const allowedIds = new Set(filteredStudents.map((s) => s.studentId));
    return sessionReceiptsForYear(sessionPayments, sessionYear).filter((r) =>
      (!classId && !search.trim()) || allowedIds.has(r.studentId),
    );
  }, [maySeeMoney, sessionYear, sessionPayments, filteredStudents, classId, search]);

  const editableVisibleStudents = useMemo(
    () => filteredStudents.filter((s) =>
      mayEditStudents && (!isClassTeacherOnly || canEditStudentInClass(access, s.classId, classes)),
    ),
    [filteredStudents, mayEditStudents, isClassTeacherOnly, access, classes],
  );

  useEffect(() => {
    setSelectedIds(new Set());
    setMoveNote('');
    if (sessionYear) {
      const fallback = String((Number(sessionYear) || Number(currentYear())) + 1);
      setMoveSessionTo(
        currentSessionYear && currentSessionYear !== sessionYear ? currentSessionYear : fallback,
      );
    }
  }, [sessionYear, classId, currentSessionYear]);

  async function applySessionMove() {
    const target = moveSessionTo.trim();
    if (!/^\d{4}$/.test(target) || selectedIds.size === 0) {
      setProblem('Pick at least one student and enter a 4-digit target session (e.g. 2027).');
      return;
    }
    const ids = [...selectedIds];
    setMovingSession(true);
    setProblem('');
    setMoveNote('');
    try {
      for (const id of ids) {
        await saveStudentEdits(id, { session: target });
      }
      setAllStudents((prev) => prev.map((s) => (
        selectedIds.has(s.studentId) ? { ...s, session: target } : s
      )));
      setSelectedIds(new Set());
      setMoveNote(`Updated ${ids.length} student(s) to Session ${target}.`);
    } catch {
      setProblem('Could not update student session. Only the head, office, or assigned class teacher may edit students.');
    } finally {
      setMovingSession(false);
    }
  }

  function exportStudentsExcel() {
    if (!filteredStudents.length) return;
    const rows: (string | number)[][] = [
      ['Roll', 'Student Name', 'Class', 'Session', 'Group', 'Category', 'Status', 'Reg No', 'Mobile'],
      ...filteredStudents.map((s) => [
        s.rollNo,
        s.fullName,
        formatClassLabel(s.className, s.section),
        s.session || sessionYear,
        normalGroup(s.groupName) || '',
        normalPrivilege(s.privilege),
        normalStudentStatus(s),
        s.regNo ?? '',
        s.mobileNo ?? '',
      ]),
    ];
    saveFile(
      safeFileName(`archive-students-${sessionYear}.xlsx`),
      workbookOf([{ name: `Students ${sessionYear}`, rows }]),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
  }

  function exportAttendanceExcel() {
    if (!filteredStudents.length) return;
    const rows: (string | number)[][] = [
      ['Roll', 'Student Name', 'Class', 'Status', 'Marked Days', 'Present (P+L)', 'Absent', 'Leave', 'Present %'],
      ...filteredStudents.map((s) => {
        const st: AttendanceStats | undefined = sessionAttendanceByStudent.get(s.studentId);
        return [
          s.rollNo,
          s.fullName,
          formatClassLabel(s.className, s.section),
          normalStudentStatus(s),
          st?.marked ?? 0,
          st?.present ?? 0,
          st?.absent ?? 0,
          st?.leave ?? 0,
          st?.presentPercent ?? '',
        ];
      }),
    ];
    saveFile(
      safeFileName(`archive-attendance-${sessionYear}.xlsx`),
      workbookOf([{ name: `Attendance ${sessionYear}`, rows }]),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
  }

  function exportFeesExcel() {
    if (!sessionFeeReport || !sessionFeeReport.rows.length) return;
    const rows: (string | number)[][] = [
      ['Roll', 'Student Name', 'Class', 'Category', 'Status', 'Payable', 'Paid', 'Discount', 'Due', 'Ledger Status'],
      ...sessionFeeReport.rows.map((r) => [
        r.rollNo,
        r.fullName,
        formatClassLabel(r.className, r.section),
        r.privilege,
        r.enrollmentStatus,
        r.expected,
        r.collected,
        r.discount,
        r.due,
        r.feeStatus,
      ]),
    ];
    saveFile(
      safeFileName(`archive-fees-${sessionYear}.xlsx`),
      workbookOf([{ name: `Fees ${sessionYear}`, rows }]),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
  }

  return (
    <div className="wrap">
      <div className="card no-print">
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <h1 style={{ marginBottom: 4 }}>Session Archive — {sessionYear || '—'}</h1>
            <p className="muted small" style={{ margin: 0 }}>
              Showing data strictly for <strong>Session {sessionYear || '—'}</strong>
              {currentSessionYear ? ` (current active session: ${currentSessionYear})` : ''}.
            </p>
          </div>
          <div style={{ minWidth: 160 }}>
            <label htmlFor="arch-session" style={{ marginTop: 0 }}>Session year</label>
            <select
              id="arch-session"
              value={sessionYear}
              onChange={(e) => setSessionYear(e.target.value)}
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  Session {y}{y === currentSessionYear ? ' (current)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="btn-row" style={{ marginTop: 12 }}>
          <button type="button" className={tab === 'students' ? '' : 'ghost'} onClick={() => setTab('students')}>
            Students info
          </button>
          <button type="button" className={tab === 'results' ? '' : 'ghost'} onClick={() => setTab('results')}>
            Results info
          </button>
          <button type="button" className={tab === 'attendance' ? '' : 'ghost'} onClick={() => setTab('attendance')}>
            Attendance info
          </button>
          {maySeeMoney && (
            <button type="button" className={tab === 'fees' ? '' : 'ghost'} onClick={() => setTab('fees')}>
              Fee info
            </button>
          )}
          <button type="button" className="ghost" style={{ marginLeft: 'auto' }} onClick={() => window.print()}>
            Print
          </button>
        </div>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 12 }}>
          <div style={{ flex: '1 1 180px' }}>
            <label htmlFor="arch-cls">Section</label>
            <select id="arch-cls" value={classId} onChange={(e) => setClassId(e.target.value)}>
              {tab !== 'results' && (!isClassTeacherOnly || visibleClasses.length > 1) && (
                <option value="">{isClassTeacherOnly ? 'All my sections' : 'All sections'}</option>
              )}
              {visibleClasses.map((c) => (
                <option key={c.classId} value={c.classId}>{c.displayName}</option>
              ))}
            </select>
          </div>
          {tab === 'students' && (
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="arch-st">Status</label>
              <select id="arch-st" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="">Any status</option>
                {STUDENT_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
              </select>
            </div>
          )}
          {tab === 'fees' && (
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="arch-fst">Fee status</label>
              <select id="arch-fst" value={feeStatusFilter} onChange={(e) => setFeeStatusFilter(e.target.value as StudentStatusFilter)}>
                <option value="ALL">All Students</option>
                <option value="COLLECTED">With Collection</option>
                <option value="DUE">With Due</option>
                <option value="CLEAR">Fully Paid</option>
                <option value="INACTIVE_PAID">Irregular / Pending / Left (Paid)</option>
              </select>
            </div>
          )}
          {tab !== 'results' && (
            <div style={{ flex: '2 1 220px' }}>
              <label htmlFor="arch-q">Search</label>
              <input
                id="arch-q"
                placeholder="Name, roll or registration no."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          )}
        </div>
        {problem && <div className="err" style={{ marginTop: 10 }}>{problem}</div>}
      </div>

      {(busy || loadingSession) && (
        <div className="card"><p className="muted" style={{ margin: 0 }}>Loading Session {sessionYear} archive…</p></div>
      )}

      {!busy && !loadingSession && tab === 'students' && (
        <div className="card">
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
            <h2 style={{ margin: 0 }}>Students in Session {sessionYear} ({filteredStudents.length})</h2>
            <button
              type="button"
              className="ghost no-print"
              style={{ marginLeft: 'auto', marginTop: 0 }}
              disabled={filteredStudents.length === 0}
              onClick={exportStudentsExcel}
            >
              Export Excel ({filteredStudents.length})
            </button>
          </div>
          {moveNote && <div className="good" style={{ marginBottom: 10 }}>{moveNote}</div>}
          {mayEditStudents && selectedIds.size > 0 && (
            <div className="no-print" style={{
              display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap',
              padding: '8px 12px', marginBottom: 10, borderRadius: 8,
              border: '1px solid var(--line)', background: 'var(--bg-soft, rgba(0,0,0,0.03))',
            }}>
              <span><strong>{selectedIds.size}</strong> selected</span>
              <label htmlFor="move-sess" style={{ margin: 0 }}>Move to session</label>
              <input
                id="move-sess"
                value={moveSessionTo}
                onChange={(e) => setMoveSessionTo(e.target.value)}
                style={{ width: 90, margin: 0 }}
                placeholder="2027"
              />
              <button
                type="button"
                disabled={movingSession}
                style={{ marginTop: 0 }}
                onClick={() => void applySessionMove()}
              >
                {movingSession ? 'Updating…' : `Set session ${moveSessionTo.trim() || ''}`}
              </button>
              <button
                type="button"
                className="link"
                onClick={() => setSelectedIds(new Set())}
              >
                Clear
              </button>
            </div>
          )}
          {filteredStudents.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>No student records found for Session {sessionYear}.</p>
          ) : (
            <div className="scroll-x">
              <table className="grid">
                <thead>
                  <tr>
                    {mayEditStudents && (
                      <th className="no-print" style={{ width: 28 }}>
                        <input
                          type="checkbox"
                          title="Select all visible"
                          style={{ width: 'auto', margin: 0 }}
                          checked={
                            editableVisibleStudents.length > 0 &&
                            editableVisibleStudents.every((s) => selectedIds.has(s.studentId))
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedIds(new Set(editableVisibleStudents.map((s) => s.studentId)));
                            } else {
                              setSelectedIds(new Set());
                            }
                          }}
                        />
                      </th>
                    )}
                    <th>Roll</th>
                    <th>Name</th>
                    <th>Class (in {sessionYear})</th>
                    <th>Session</th>
                    <th>Group</th>
                    <th>Category</th>
                    <th>Status</th>
                    <th>Mobile</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStudents.map((s) => {
                    const st = normalStudentStatus(s);
                    const clsPill = st === 'Left on TC' ? 'pill none' : (st === 'Pending' || st === 'Irregular' ? 'pill warn' : 'pill');
                    const canSelectRow = mayEditStudents && (
                      !isClassTeacherOnly || canEditStudentInClass(access, s.classId, classes)
                    );
                    return (
                      <tr key={s.studentId}>
                        {mayEditStudents && (
                          <td className="no-print">
                            <input
                              type="checkbox"
                              disabled={!canSelectRow}
                              style={{ width: 'auto', margin: 0 }}
                              checked={selectedIds.has(s.studentId)}
                              onChange={(e) => {
                                setSelectedIds((prev) => {
                                  const next = new Set(prev);
                                  if (e.target.checked) next.add(s.studentId);
                                  else next.delete(s.studentId);
                                  return next;
                                });
                              }}
                            />
                          </td>
                        )}
                        <td>{s.rollNo}</td>
                        <td><Link to={`/students/${s.studentId}`}>{s.fullName}</Link></td>
                        <td>{s.className} - {s.section}</td>
                        <td>{s.session || sessionYear}</td>
                        <td>{normalGroup(s.groupName) || '—'}</td>
                        <td>{normalPrivilege(s.privilege)}</td>
                        <td><span className={clsPill}>{st}</span></td>
                        <td>{s.mobileNo || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {!busy && !loadingSession && tab === 'results' && (
        <div className="card">
          <h2>Results in Session {sessionYear}</h2>
          {sessionExams.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>No exams recorded under Session {sessionYear}.</p>
          ) : (
            <>
              <div className="no-print" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 12 }}>
                <div style={{ flex: '2 1 200px' }}>
                  <label htmlFor="arch-ex">Exam ({sessionYear})</label>
                  <select id="arch-ex" value={selectedExamId} onChange={(e) => setSelectedExamId(e.target.value)}>
                    {sessionExams.map((e) => (
                      <option key={e.examId} value={e.examId}>
                        {e.examName} {e.examYear}{e.published ? '' : ' (unpublished)'}
                      </option>
                    ))}
                  </select>
                </div>
                <div style={{ flex: '1 1 150px' }}>
                  <label htmlFor="arch-rv">View</label>
                  <select id="arch-rv" value={resultView} onChange={(e) => setResultView(e.target.value as 'sheet' | 'merit')}>
                    <option value="sheet">Result sheet</option>
                    <option value="merit">Merit list</option>
                  </select>
                </div>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center', margin: '0 0 8px' }}>
                  <input type="checkbox" style={{ width: 'auto', margin: 0 }} checked={hideAbsent} onChange={(e) => setHideAbsent(e.target.checked)} />
                  <span className="small">Hide absent</span>
                </label>
              </div>

              <p className="muted small" style={{ marginTop: 0 }}>
                {selectedExam?.examName} {selectedExam?.examYear} · {classMap.get(resultClassId)?.displayName ?? resultClassId} ({shownResults.length} students)
              </p>

              {shownResults.length === 0 ? (
                <p className="muted" style={{ margin: 0 }}>No results found for that exam and section in {sessionYear}.</p>
              ) : (
                <div className="scroll-x">
                  <table className="grid">
                    <thead>
                      <tr>
                        <th>{tr('Position', lang)}</th>
                        <th>{tr('Roll', lang)}</th>
                        <th>{tr('Name', lang)}</th>
                        <th>{tr('GPA', lang)}</th>
                        <th>{tr('Grade', lang)}</th>
                        <th style={{ textAlign: 'right' }}>{tr('Total', lang)}</th>
                        <th>{tr('Status', lang)}</th>
                        <th className="no-print">{tr('Report Card', lang)}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shownResults.map((r) => (
                        <tr key={r.student.studentId}>
                          <td><strong>{fmtNum(r.position, lang)}</strong></td>
                          <td>{fmtNum(r.student.rollNo, lang)}</td>
                          <td><Link to={`/students/${r.student.studentId}`}>{r.student.fullName}</Link></td>
                          <td>{gpaText(r.tabulation.gpa)}</td>
                          <td>{r.tabulation.letter}</td>
                          <td style={{ textAlign: 'right' }}>{fmtMark(totalMarks(r.tabulation), lang)}</td>
                          <td className={r.tabulation.failed.length ? 'bad' : ''}>
                            {r.tabulation.incomplete
                              ? bi('Incomplete', 'অসম্পূর্ণ', lang)
                              : r.tabulation.failed.length
                                ? `${tr('Failed', lang)} ${r.tabulation.failed.map((f) => subjectDisplayName(f, lang)).join(', ')}`
                                : tr('Passed', lang)}
                          </td>
                          <td className="no-print">
                            <Link to={`/report/${selectedExamId}/${r.student.studentId}`}>{tr('Report Card', lang)}</Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {!busy && !loadingSession && tab === 'attendance' && (
        <div className="card">
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
            <h2 style={{ margin: 0 }}>Attendance in Session {sessionYear} ({filteredStudents.length})</h2>
            <button
              type="button"
              className="ghost no-print"
              style={{ marginLeft: 'auto', marginTop: 0 }}
              disabled={filteredStudents.length === 0}
              onClick={exportAttendanceExcel}
            >
              Export Excel ({filteredStudents.length})
            </button>
          </div>
          {filteredStudents.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>No attendance records found for Session {sessionYear}.</p>
          ) : (
            <div className="scroll-x">
              <table className="grid">
                <thead>
                  <tr>
                    <th>Roll</th>
                    <th>Name</th>
                    <th>Class (in {sessionYear})</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Marked</th>
                    <th style={{ textAlign: 'right' }}>Present</th>
                    <th style={{ textAlign: 'right' }}>Absent</th>
                    <th style={{ textAlign: 'right' }}>Leave</th>
                    <th style={{ textAlign: 'right' }}>Present %</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStudents.map((s) => {
                    const st = sessionAttendanceByStudent.get(s.studentId);
                    return (
                      <tr key={s.studentId}>
                        <td>{s.rollNo}</td>
                        <td><Link to={`/students/${s.studentId}`}>{s.fullName}</Link></td>
                        <td>{s.className} - {s.section}</td>
                        <td>{normalStudentStatus(s)}</td>
                        <td style={{ textAlign: 'right' }}>{st?.marked ?? 0}</td>
                        <td style={{ textAlign: 'right' }}>{st?.present ?? 0}</td>
                        <td style={{ textAlign: 'right' }}>{st?.absent ?? 0}</td>
                        <td style={{ textAlign: 'right' }}>{st?.leave ?? 0}</td>
                        <td style={{ textAlign: 'right' }}>
                          {st?.presentPercent !== null && st?.presentPercent !== undefined ? `${st.presentPercent}%` : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {!busy && !loadingSession && tab === 'fees' && maySeeMoney && sessionFeeReport && (
        <>
          <div className="card">
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
              <h2 style={{ margin: 0 }}>Fee Summary — Session {sessionYear}</h2>
              <button
                type="button"
                className="ghost no-print"
                style={{ marginLeft: 'auto', marginTop: 0 }}
                disabled={sessionFeeReport.rows.length === 0}
                onClick={exportFeesExcel}
              >
                Export Excel ({sessionFeeReport.rows.length})
              </button>
            </div>
            <div className="tiles">
              <div className="tile">
                <div className="tile-value">৳{money(sessionFeeReport.totalExpected)}</div>
                <div className="tile-label">Session payable</div>
              </div>
              <div className="tile">
                <div className="tile-value">৳{money(sessionFeeReport.totalCollected)}</div>
                <div className="tile-label">Session paid ({sessionFeeReport.totalReceipts} receipts)</div>
              </div>
              <div className="tile">
                <div className="tile-value">৳{money(sessionFeeReport.totalDue)}</div>
                <div className="tile-label">Session due</div>
              </div>
              <div className="tile">
                <div className="tile-value">৳{money(sessionFeeReport.totalDiscount)}</div>
                <div className="tile-label">Discount allowed</div>
              </div>
            </div>

            {sessionFeeReport.rows.length > 0 && (
              <div className="scroll-x" style={{ marginTop: 12 }}>
                <table className="grid">
                  <thead>
                    <tr>
                      <th>Roll</th>
                      <th>Name</th>
                      <th>Class (in {sessionYear})</th>
                      <th>Category</th>
                      <th>Status</th>
                      <th style={{ textAlign: 'right' }}>Payable</th>
                      <th style={{ textAlign: 'right' }}>Paid</th>
                      <th style={{ textAlign: 'right' }}>Due</th>
                      <th>Fee Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sessionFeeReport.rows.map((r) => (
                      <tr key={r.studentId}>
                        <td>{r.rollNo}</td>
                        <td><Link to={`/students/${r.studentId}`}>{r.fullName}</Link></td>
                        <td>{r.className} - {r.section}</td>
                        <td>{r.privilege}</td>
                        <td>{r.enrollmentStatus}</td>
                        <td style={{ textAlign: 'right' }}>৳{money(r.expected)}</td>
                        <td style={{ textAlign: 'right' }}>৳{money(r.collected)}</td>
                        <td style={{ textAlign: 'right', color: r.due > 0 ? 'var(--bad)' : undefined }}>৳{money(r.due)}</td>
                        <td>{r.feeStatus}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <h2>Receipts for Session {sessionYear} ({sessionReceipts.length})</h2>
            {sessionReceipts.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>No fee receipts found for Session {sessionYear}.</p>
            ) : (
              <div className="scroll-x">
                <table className="grid">
                  <thead>
                    <tr>
                      <th>Receipt</th>
                      <th>Date</th>
                      <th>Student</th>
                      <th>Heads / Periods</th>
                      <th>Method</th>
                      <th style={{ textAlign: 'right' }}>Session Paid</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sessionReceipts.map((r) => (
                      <tr key={r.receiptNo}>
                        <td><Link to={`/fees/receipts/${r.receiptNo}`}>{r.receiptNo}</Link></td>
                        <td>{r.paymentDate}</td>
                        <td>{r.studentName} ({r.classLabel}, Roll {r.rollNo})</td>
                        <td>{r.lineSummary}</td>
                        <td>{r.method}</td>
                        <td style={{ textAlign: 'right' }}>৳{money(r.sessionPaid)}</td>
                        <td>{r.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
