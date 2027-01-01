import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth';
import { type ClassRow, getSettings, listAllClasses, moveStudentClass } from '../data/admin';
import {
  STATUS_LABEL,
  type SchoolClass,
  type Status,
  effectiveAttendanceMonthStart,
  effectiveAttendanceStartDate,
  formatClassLabel,
  listClasses,
  todayInDhaka,
} from '../data/attendance';
import { canEditStudentInClass } from '../data/classteacher';
import {
  type AttendanceSummary, type StudentDetail,
  attendanceFor, findStudents, getStudent,
} from '../data/people';
import { nextClassBelow, nextFreeRoll } from '../data/promotion';
import { type StudentFees, currentYear, money, studentFees } from '../data/fees';
import { explainPrivilege, normalPrivilege } from '../data/privileges';
import { normalStudentStatus } from '../data/studentstatus';
import { type Exam, listExams, listSubjects, resultsForStudent } from '../data/exams';
import { type IssuedDocument, documentsFor, typeLabel } from '../data/documents';
import { type Tabulation, gpaText } from '../data/grading';
import { bi, studentDisplayName, transliterateNameToBn, useLang } from '../i18n';

/**
 * One student, everything SchoolTrack knows.
 *
 * Attendance is here because that module is built. Fees, results and
 * certificates are not yet, and this page says so rather than showing an empty
 * box that looks like "nothing owed" or "no marks".
 */
export default function Student() {
  const lang = useLang();
  const { studentId = '' } = useParams();
  const { access } = useAuth();
  // The rules would refuse this anyway; saying so plainly beats
  // "could not load", which reads like a fault in the app.
  const mine = access.kind !== 'guardian' || access.studentIds.includes(studentId);
  const [student, setStudent] = useState<StudentDetail | null>(null);
  const [year, setYear] = useState<AttendanceSummary | null>(null);
  const [month, setMonth] = useState<AttendanceSummary | null>(null);
  const [schoolClasses, setSchoolClasses] = useState<SchoolClass[]>([]);
  const [fees, setFees] = useState<StudentFees | null>(null);
  const [results, setResults] = useState<{ exam: Exam; tabulation: Tabulation }[] | null>(null);
  const [docs, setDocs] = useState<IssuedDocument[] | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error' | 'forbidden'>('loading');

  // Mid-year demote / class-change drawer state (staff with edit permission only)
  const [demoteOpen, setDemoteOpen] = useState(false);
  const [demoteClasses, setDemoteClasses] = useState<ClassRow[]>([]);
  const [targetClassId, setTargetClassId] = useState('');
  const [targetRoster, setTargetRoster] = useState<StudentDetail[]>([]);
  const [targetRoll, setTargetRoll] = useState('');
  const [demoteBusy, setDemoteBusy] = useState(false);
  const [demoteErr, setDemoteErr] = useState('');
  const [demoteNote, setDemoteNote] = useState('');

  useEffect(() => {
    if (!mine) { setState('forbidden'); return; }
    (async () => {
      try {
        const s = await getStudent(studentId);
        if (!s) { setState('missing'); return; }
        if (access.kind === 'staff' && access.role === 'CLASS_TEACHER') {
          const cs = await listClasses().catch(() => [] as SchoolClass[]);
          setSchoolClasses(cs);
          if (!canEditStudentInClass(access, s.classId, cs)) {
            setState('forbidden');
            return;
          }
        }
        setStudent(s);
        const settings = await getSettings().catch(() => null);
        const today = todayInDhaka();
        const [y, m] = await Promise.all([
          attendanceFor(studentId, effectiveAttendanceStartDate(today, settings)),
          attendanceFor(studentId, effectiveAttendanceMonthStart(today, settings)),
        ]);
        setYear(y); setMonth(m);
        setState('ready');

        // Fees and results are fetched after the page is usable and never
        // allowed to fail it: a teacher may read neither receipts nor the rate
        // card, and a guardian may read receipts but not the rate card.
        setFees(await studentFees(s, currentYear()).catch(() => null));

        // A PARENT SEES PUBLISHED RESULTS ONLY. Staff see everything, so a
        // teacher can check a sheet before it goes out; a parent reading a
        // half-entered result would be reading a number that is going to move.
        const all = await Promise.all([
          listExams(),
          listSubjects(),
          listAllClasses().catch(() => [] as ClassRow[]),
        ])
          .then(([exams, subjects, cls]) => resultsForStudent(s, exams, subjects, cls))
          .catch(() => null);
        setResults(
          all === null ? null
            : access.kind === 'guardian' ? all.filter((r) => r.exam.published)
            : all,
        );

        // The register is the office's, so a teacher's refusal just hides the
        // card rather than failing the page.
        setDocs(await documentsFor(studentId).catch(() => null));
      } catch (e) {
        console.error('student page failed:', e);
        setState('error');
      }
    })();
  }, [studentId, mine]);

  if (state === 'loading') return <div className="wrap"><div className="card">Loading…</div></div>;
  if (state === 'forbidden') return (
    <div className="wrap"><div className="card">
      <h1>Not your student</h1>
      <p style={{ margin: 0 }}>
        {access.kind === 'staff' && access.role === 'CLASS_TEACHER'
          ? 'As a Class Teacher, you only have access to students in your assigned class.'
          : 'This account is linked only to its own children. If that is wrong, the school office can correct it.'}{' '}
        <Link to="/students">Back</Link>
      </p>
    </div></div>
  );
  if (state === 'missing') return (
    <div className="wrap"><div className="card">
      <p style={{ margin: 0 }}>No student with id {studentId}. <Link to="/students">Back to the list</Link></p>
    </div></div>
  );
  if (state === 'error' || !student) return (
    <div className="wrap"><div className="card"><div className="err">Could not load this student.</div></div></div>
  );

  const privilege = normalPrivilege(student.privilege);
  const enrollmentStatus = normalStudentStatus(student);
  const canMoveAny = access.kind === 'staff' && (access.role === 'ADMIN' || access.role === 'OFFICE');
  const canEdit = canMoveAny || canEditStudentInClass(access, student.classId, schoolClasses);

  async function openDemote() {
    if (!student) return;
    if (demoteOpen) { setDemoteOpen(false); return; }
    setDemoteErr('');
    setDemoteNote('');
    setDemoteOpen(true);
    setDemoteBusy(true);
    try {
      const all = (await listAllClasses()).filter((c) => c.active !== false && c.classId !== student.classId);
      setDemoteClasses(all);
      const below = nextClassBelow(
        { className: student.className, section: student.section },
        all,
      );
      const pickedId = (below ?? all[0])?.classId ?? '';
      setTargetClassId(pickedId);
      if (pickedId) {
        const roster = await findStudents(pickedId, '');
        setTargetRoster(roster);
        setTargetRoll(String(nextFreeRoll(roster)));
      } else {
        setTargetRoster([]);
        setTargetRoll('');
      }
    } catch {
      setDemoteErr('Could not load classes.');
    } finally {
      setDemoteBusy(false);
    }
  }

  async function pickTargetClass(nextId: string) {
    setTargetClassId(nextId);
    setDemoteErr('');
    if (!nextId) { setTargetRoster([]); setTargetRoll(''); return; }
    setDemoteBusy(true);
    try {
      const roster = await findStudents(nextId, '');
      setTargetRoster(roster);
      setTargetRoll(String(nextFreeRoll(roster)));
    } catch {
      setDemoteErr('Could not read the destination class.');
    } finally {
      setDemoteBusy(false);
    }
  }

  const parsedTargetRoll = /^\d+$/.test(targetRoll.trim()) ? Number(targetRoll.trim()) : 0;
  const rollConflict = parsedTargetRoll >= 1
    ? targetRoster.find((r) => r.rollNo === parsedTargetRoll)
    : undefined;

  async function confirmDemote() {
    if (!student) return;
    const into = demoteClasses.find((c) => c.classId === targetClassId);
    if (!into || parsedTargetRoll < 1 || rollConflict) return;
    setDemoteBusy(true);
    setDemoteErr('');
    try {
      await moveStudentClass(student.studentId, into, parsedTargetRoll);
      const fresh = await getStudent(student.studentId);
      if (fresh) {
        setStudent(fresh);
        setFees(await studentFees(fresh, currentYear()).catch(() => null));
      }
      setDemoteOpen(false);
      setDemoteNote(
        `Moved ${student.fullName} to ${into.displayName}, Roll ${parsedTargetRoll}. Past marks and receipts stay intact.`,
      );
    } catch {
      setDemoteErr('That move was refused. Only the head or office may change a student’s class.');
    } finally {
      setDemoteBusy(false);
    }
  }

  const bio: [string, string | undefined][] = [
    [bi('Bangla name', 'বাংলা নাম', lang), student.fullNameBn?.trim() || transliterateNameToBn(student.fullName)],
    ['Roll', String(student.rollNo)],
    ['Class', formatClassLabel(student.className, student.section)],
    ['Session', student.session?.trim() ?? ''],
    ['Registration', student.regNo],
    ['Group', student.groupName],
    ['Religion', student.religion],
    // Always shown, never filtered out as blank: an office that cannot see
    // the category on the record cannot be expected to keep it right.
    ['Category', privilege === 'General'
      ? 'General'
      : `${privilege} — ${explainPrivilege(privilege)}`],
    ['Status', enrollmentStatus],
    ['Father', student.fatherName],
    ['Mother', student.motherName],
    ['Date of birth', student.dob],
    ['Blood group', student.bloodGroup],
    ['Mobile', student.mobileNo],
    ['Card', `SMS-STU-${student.studentId}`],
  ];

  return (
    <div className="wrap">
      <div className="card">
        <h1>{studentDisplayName(student, lang)}</h1>
        <h2>
          {student.className} - {student.section} · Roll {student.rollNo}
          {enrollmentStatus === 'Left on TC' && <> · <span className="pill none">Left on TC</span></>}
          {enrollmentStatus === 'Pending' && <> · <span className="pill warn">Pending</span></>}
          {enrollmentStatus === 'Irregular' && <> · <span className="pill warn">Irregular</span></>}
          {' · '}<Link to="/students">all students</Link>
          {canEdit && (
            <>
              {' · '}<Link to={`/students/${student.studentId}/edit`}>edit</Link>
              {' · '}<Link to="/students/new">add another</Link>
              {canMoveAny && student.status === 'A' && (
                <>
                  {' · '}
                  <button type="button" className="link" onClick={openDemote}>
                    {demoteOpen ? 'cancel class change' : 'demote / change class'}
                  </button>
                </>
              )}
            </>
          )}
        </h2>
        {demoteNote && <div className="good" style={{ marginBottom: 10 }}>{demoteNote}</div>}
        {bio.filter(([, v]) => v).map(([k, v]) => (
          <div className="row" key={k}><span>{k}</span><span>{v}</span></div>
        ))}
      </div>

      {demoteOpen && canMoveAny && student.status === 'A' && (
        <div className="card">
          <h2>Demote or change class</h2>
          <p className="muted small" style={{ marginTop: 0 }}>
            Move {student.fullName} back to a lower class (or another section) anytime in the year
            while keeping past exam marks and fee receipts untouched. Marked as continuing (not new admission).
          </p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div style={{ flex: '2 1 200px' }}>
              <label htmlFor="demote-cls">Move to class</label>
              <select
                id="demote-cls"
                value={targetClassId}
                disabled={demoteBusy}
                onChange={(e) => void pickTargetClass(e.target.value)}
              >
                <option value="">— pick a class —</option>
                {demoteClasses.map((c) => (
                  <option key={c.classId} value={c.classId}>{c.displayName}</option>
                ))}
              </select>
            </div>
            <div style={{ flex: '1 1 120px' }}>
              <label htmlFor="demote-roll">New roll</label>
              <input
                id="demote-roll"
                type="number"
                min={1}
                disabled={demoteBusy || !targetClassId}
                value={targetRoll}
                onChange={(e) => setTargetRoll(e.target.value)}
              />
            </div>
          </div>
          {targetClassId && !demoteBusy && (
            <p className="muted small" style={{ margin: '8px 0 0' }}>
              {targetRoster.length} active student(s) in destination class (next free roll: {nextFreeRoll(targetRoster)}).
            </p>
          )}
          {rollConflict && (
            <p className="err" style={{ marginTop: 8 }}>
              Roll {parsedTargetRoll} is already taken by {rollConflict.fullName} in that class.
            </p>
          )}
          {demoteErr && <p className="err" style={{ marginTop: 8 }}>{demoteErr}</p>}
          <div className="btn-row" style={{ marginTop: 12 }}>
            <button
              type="button"
              disabled={demoteBusy || !targetClassId || parsedTargetRoll < 1 || Boolean(rollConflict)}
              onClick={() => void confirmDemote()}
            >
              {demoteBusy ? 'Moving…' : 'Confirm move / demote'}
            </button>
            <button type="button" className="ghost" onClick={() => setDemoteOpen(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="card">
        <h2>Attendance</h2>
        <div className="row">
          <span>This month</span>
          <span>{summarise(month)}</span>
        </div>
        <div className="row">
          <span>Month by month</span>
          <span><Link to={`/students/${studentId}/attendance`}>Attendance report →</Link></span>
        </div>
        <div className="row">
          <span>This year</span>
          <span>{summarise(year)}</span>
        </div>
        <p style={{ fontSize: 13, color: 'var(--muted)', margin: '12px 0 0' }}>
          The percentage is of days actually marked, not of every school day —
          a section that started marking late would otherwise look like poor
          attendance rather than a thin register.
        </p>
      </div>

      {year && year.recent.length > 0 && (
        <div className="card">
          <h2>Recent days</h2>
          {year.recent.map((d) => (
            <div className="row" key={d.date}>
              <span>{d.date}</span>
              <span style={{ color: colour(d.status), fontWeight: 600 }}>
                {STATUS_LABEL[d.status]}
                {d.markedVia === 'SCAN' && <span className="pill" style={{ marginLeft: 8 }}>scanned</span>}
              </span>
            </div>
          ))}
        </div>
      )}

      {fees && (fees.receipts !== null || fees.expected !== null) && (
        <div className="card">
          <h2>Fees · {currentYear()}</h2>
          <div className="row">
            <span>Head by head</span>
            <span><Link to={`/students/${studentId}/fees`}>Fees report →</Link></span>
          </div>
          <div className="tiles">
            {fees.expected !== null && (
              <div className="tile">
                <div className="tile-value">{money(fees.expected)}</div>
                <div className="tile-label">charged so far</div>
              </div>
            )}
            <div className="tile">
              <div className="tile-value">{money(fees.paid)}</div>
              <div className="tile-label">paid</div>
            </div>
            {fees.discount > 0 && (
              <div className="tile">
                <div className="tile-value">{money(fees.discount)}</div>
                <div className="tile-label">discount</div>
              </div>
            )}
            {fees.due !== null && (
              <div className="tile">
                <div className="tile-value" style={{ color: fees.due > 0 ? 'var(--bad)' : 'var(--accent)' }}>
                  {fees.due > 0 ? money(fees.due) : 'clear'}
                </div>
                <div className="tile-label">due</div>
              </div>
            )}
          </div>

          {(fees.receipts ?? []).length > 0 && (
            <>
              <h2 style={{ marginTop: 18 }}>Receipts</h2>
              {fees.receipts!.map((p) => (
                <div className="row" key={p.receiptNo}>
                  <span style={{ color: 'var(--ink)' }}>
                    {access.kind === 'staff'
                      ? <Link to={`/fees/receipts/${p.receiptNo}`}>{p.receiptNo}</Link>
                      : p.receiptNo}
                    <span style={{ color: 'var(--muted)', marginLeft: 10 }}>{p.paymentDate}</span>
                  </span>
                  <span>{money(p.totalAmount)}</span>
                </div>
              ))}
            </>
          )}

          {(fees.receipts ?? []).length === 0 && (
            <p style={{ color: 'var(--muted)', margin: 0 }}>Nothing has been collected yet.</p>
          )}
        </div>
      )}

      {results !== null && results.length > 0 && (
        <div className="card">
          <h2>Results</h2>
          <div className="row">
            <span>Every exam</span>
            <span><Link to={`/students/${studentId}/results`}>Results report →</Link></span>
          </div>
          {results.map(({ exam, tabulation }) => (
            <div className="row" key={exam.examId}>
              <span style={{ color: 'var(--ink)' }}>
                <Link to={`/report/${exam.examId}/${studentId}`}>{exam.examName} {exam.examYear}</Link>
                {!exam.published && (
                  <span className="pill none" style={{ marginLeft: 8 }}>not published</span>
                )}
              </span>
              <span>
                {tabulation.incomplete
                  ? <span style={{ color: 'var(--muted)' }}>marks not all in</span>
                  : <>
                      <strong style={{
                        color: tabulation.letter === 'F' ? 'var(--bad)' : 'var(--accent)',
                      }}>
                        {gpaText(tabulation.gpa)}
                      </strong>
                      <span style={{ color: 'var(--muted)' }}> · {tabulation.letter}</span>
                      {tabulation.failed.length > 0 && (
                        <span style={{ color: 'var(--bad)' }}> · failed {tabulation.failed.join(', ')}</span>
                      )}
                    </>}
              </span>
            </div>
          ))}
        </div>
      )}

      {docs !== null && (
        <div className="card">
          <h2>Documents</h2>
          {docs.length === 0 && (
            <p style={{ color: 'var(--muted)', margin: 0 }}>
              Nothing has been issued to this student.
            </p>
          )}
          {docs.map((d) => (
            <div className="row" key={d.serialNo}>
              <span style={{ color: 'var(--ink)' }}>
                <Link to={`/certificates/${d.serialNo}`}>{d.serialNo}</Link>
                <span style={{ color: 'var(--muted)', marginLeft: 10 }}>{typeLabel(d.type)}</span>
              </span>
              <span>{d.issueDate}</span>
            </div>
          ))}
          <p style={{ marginTop: 12, marginBottom: 0 }}>
            <Link to="/certificates">Issue a certificate</Link>
            {' · '}
            <Link to="/id-cards">ID cards for this section</Link>
          </p>
        </div>
      )}
    </div>
  );
}

function summarise(a: AttendanceSummary | null) {
  if (!a || a.marked === 0) return <span style={{ color: 'var(--muted)' }}>no days marked</span>;
  const good = (a.percent ?? 0) >= 75;
  return (
    <span>
      <strong style={{ color: good ? 'var(--accent)' : 'var(--bad)' }}>{a.percent}%</strong>
      {' '}<span style={{ color: 'var(--muted)' }}>({a.present} of {a.marked} days)</span>
    </span>
  );
}

function colour(s: Status) {
  return s === 'P' ? '#0a730a' : s === 'A' ? '#c00000' : s === 'L' ? '#b45309' : '#1d4ed8';
}



