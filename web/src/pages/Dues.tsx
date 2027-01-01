import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { getSettings } from '../data/admin';
import { loadArchiveCohort } from '../data/archive';
import { type SchoolClass, listClasses } from '../data/attendance';
import { feeClassesFor } from '../data/classteacher';
import { type Dues as Row, currentYear, duesFor, money } from '../data/fees';
import { type StudentDetail, findStudents } from '../data/people';
import { normalizeSessionYear } from '../data/session';
import { isFeeEligibleStudent, normalStudentStatus } from '../data/studentstatus';

export default function Dues({ archiveSession }: { archiveSession?: string } = {}) {
  const { access } = useAuth();
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [classId, setClassId] = useState('');
  const [year, setYear] = useState(archiveSession ?? currentYear());
  const [archiveCohort, setArchiveCohort] = useState<StudentDetail[] | null>(null);
  const [ready, setReady] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [onlyOwing, setOnlyOwing] = useState(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    if (archiveSession) setYear(archiveSession);
  }, [archiveSession]);

  useEffect(() => {
    setReady(false);
    Promise.all([
      listClasses(),
      getSettings().catch(() => null),
      archiveSession ? loadArchiveCohort(archiveSession, true) : Promise.resolve(null),
    ])
      .then(([c, settings, cohort]) => {
        const activeYear = archiveSession ?? normalizeSessionYear(settings?.sessionLabel, currentYear());
        setYear(activeYear);
        setArchiveCohort(cohort);
        const visible = feeClassesFor(access, c);
        setClasses(visible);
        if (visible.length) {
          setClassId((prev) => (visible.some((x) => x.classId === prev) ? prev : visible[0].classId));
        } else if (access.kind === 'staff' && access.role === 'CLASS_TEACHER') {
          setProblem('No class is assigned to you yet. Ask an administrator to assign your class.');
        }
      })
      .catch(() => setProblem('Could not read the class list.'))
      .finally(() => setReady(true));
  }, [access, archiveSession]);

  useEffect(() => {
    if (!ready || !classId) return;
    if (archiveSession && archiveCohort === null) return;
    let live = true;
    setBusy(true);
    (async () => {
      try {
        const all = archiveSession && archiveCohort
          ? archiveCohort.filter((s) => s.classId === classId)
          : await findStudents(classId, '', true);
        const d = await duesFor(all, year);
        const relevant = d.filter(
          (r) => isFeeEligibleStudent(r.student) || r.paid > 0 || r.discount > 0,
        );
        if (live) { setRows(relevant); setProblem(''); }
      } catch {
        if (live) setProblem('Could not work out the dues. Only the head and accounts may see them.');
      } finally {
        if (live) setBusy(false);
      }
    })();
    return () => { live = false; };
  }, [classId, year, ready, archiveSession, archiveCohort]);

  const shown = onlyOwing ? rows.filter((r) => r.due > 0) : rows;
  const owed = rows.reduce((t, r) => t + r.due, 0);
  const collected = rows.reduce((t, r) => t + r.paid, 0);
  const allowed = rows.reduce((t, r) => t + r.discount, 0);

  return (
    <div className="wrap">
      <div className="card">
        <h1>Dues</h1>
        <h2>{archiveSession ? `Session ${archiveSession} · ` : ''}What is still owed for the session</h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="c">Section</label>
            <select id="c" value={classId} onChange={(e) => setClassId(e.target.value)}>
              {classes.map((c) => (
                <option key={c.classId} value={c.classId}>{c.displayName}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 120px' }}>
            <label htmlFor="y">Session</label>
            <input
              id="y"
              value={year}
              disabled={Boolean(archiveSession)}
              onChange={(e) => setYear(e.target.value)}
            />
          </div>
        </div>

        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={onlyOwing}
                 onChange={(e) => setOnlyOwing(e.target.checked)} />
          Only those who owe
        </label>
        {problem && <div className="err">{problem}</div>}
      </div>

      <div className="card">
        <h2>{busy ? 'Working…' : `${shown.length} of ${rows.length} student${rows.length === 1 ? '' : 's'}`}</h2>
        <div className="tiles">
          <div className="tile">
            <div className="tile-value">{money(owed)}</div>
            <div className="tile-label">outstanding</div>
          </div>
          <div className="tile">
            <div className="tile-value">{money(collected)}</div>
            <div className="tile-label">collected</div>
          </div>
          {allowed > 0 && (
            <div className="tile">
              <div className="tile-value">{money(allowed)}</div>
              <div className="tile-label">discount allowed</div>
            </div>
          )}
        </div>
      </div>

      <div className="card">
        {!busy && shown.length === 0 && (
          <p style={{ color: 'var(--muted)', margin: 0 }}>
            {onlyOwing ? 'Nobody in this section owes anything.' : 'No students here.'}
          </p>
        )}
        {shown
          .sort((a, b) => b.due - a.due || a.student.rollNo - b.student.rollNo)
          .map((r) => {
            const enrollStatus = normalStudentStatus(r.student);
            return (
              <div className="row" key={r.student.studentId}>
                <span style={{ color: 'var(--ink)' }}>
                  <strong style={{ display: 'inline-block', width: 38 }}>{r.student.rollNo}</strong>
                  <Link to={`/students/${r.student.studentId}`}>{r.student.fullName}</Link>
                  {enrollStatus !== 'Running' && (
                    <span
                      className={`pill ${enrollStatus === 'Left on TC' ? 'none' : 'warn'}`}
                      style={{ marginLeft: 8 }}
                    >
                      {enrollStatus}
                    </span>
                  )}
                </span>
                <span>
                  <span style={{ color: 'var(--muted)', marginRight: 12 }}>
                    paid {money(r.paid)} of {money(r.expected)}
                    {r.discount > 0 && ` · ${money(r.discount)} allowed`}
                  </span>
                  <strong style={{ color: r.due > 0 ? 'var(--bad)' : 'var(--accent)' }}>
                    {r.due > 0 ? money(r.due) : 'clear'}
                  </strong>
                </span>
              </div>
            );
          })}

        <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 14, marginBottom: 0 }}>
          Monthly fees are counted up to this month only, so nobody is shown owing
          for months that have not happened. Exam fees follow the exams set up for
          this session.
        </p>
      </div>
    </div>
  );
}
