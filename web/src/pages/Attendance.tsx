import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import {
  STATUS_LABEL, type RegisterRow, type SchoolClass, type Status,
  listClasses, loadRegister, mark, openSession, resetAttendance, sessionOpened, todayInDhaka,
} from '../data/attendance';
import { type MemberRow, listMembers } from '../data/admin';
import { canMarkAttendance, classTeacherName, registersFor } from '../data/classteacher';
import { fmtNum, studentDisplayName, useLang } from '../i18n';

export default function Attendance() {
  const lang = useLang();
  const { access } = useAuth();
  const email = 'email' in access ? access.email : '';

  const [classes, setClasses] = useState<SchoolClass[]>([]);
  /** Only to put a name to the class teacher. Staff may read the roster. */
  const [staff, setStaff] = useState<MemberRow[]>([]);
  const [classId, setClassId] = useState<string>('');
  const [date, setDate] = useState(todayInDhaka());
  const [rows, setRows] = useState<RegisterRow[]>([]);
  const [opened, setOpened] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetNote, setResetNote] = useState('');
  const isAdmin = access.kind === 'staff' && access.role === 'ADMIN';

  useEffect(() => {
    listClasses()
      .then((c) => {
        setClasses(c);
        // A teacher opens on their OWN section, not on Class 6 - A.
        const mine = registersFor(access, c);
        if (mine.length && !classId) setClassId(mine[0].classId);
      })
      .catch(() => setProblem('Could not read the class list.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Its own effect: a refused roster read must not stop the register loading,
  // and the only thing lost is a name.
  useEffect(() => { listMembers().then(setStaff).catch(() => setStaff([])); }, []);

  /**
   * THE RULE IS THE CONTROL -- `marksAttendanceFor()` in firestore.rules is
   * what refuses a mark. This only spares a class teacher from being offered
   * a register they cannot take, and from being told "refused" after tapping
   * through a section that was never theirs.
   */
  const myClasses = registersFor(access, classes);
  const chosen = classes.find((c) => c.classId === classId);
  const canMark = canMarkAttendance(access, chosen);
  const noRegisters =
    access.kind === 'staff' && access.role === 'TEACHER' && !myClasses.length;

  // The chosen section can leave the list while this page is open: an admin
  // may hand the register to somebody else, and the access record is watched
  // now rather than read once at sign-in. Move off it rather than sit on a
  // section that is no longer offered.
  useEffect(() => {
    if (!myClasses.length) return;
    if (!myClasses.some((c) => c.classId === classId)) {
      setClassId(myClasses[0].classId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myClasses.map((c) => c.classId).join(','), classId]);

  const refresh = useCallback(async () => {
    if (!classId) return;
    setBusy(true);
    setProblem('');
    try {
      const [r, o] = await Promise.all([loadRegister(classId, date), sessionOpened(date)]);
      setRows(r);
      setOpened(o);
    } catch {
      setProblem('Could not load the register.');
    } finally {
      setBusy(false);
    }
  }, [classId, date]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function setStatus(row: RegisterRow, status: Status) {
    if (!canMark) return;
    setRows((rs) => rs.map((r) => (r.studentId === row.studentId ? { ...r, status, via: 'MANUAL' } : r)));
    try {
      if (!opened) { await openSession(date, email); setOpened(true); }
      await mark(row, date, status, 'MANUAL', email);
    } catch {
      setProblem('That change was refused. Your account may not mark attendance.');
      void refresh();
    }
  }

  async function clearDay() {
    if (!isAdmin || !classId || !date || resetting) return;
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setResetting(true);
    setProblem('');
    setResetNote('');
    try {
      const { deletedMarks, deletedSessions } = await resetAttendance({
        classId,
        fromDate: date,
        toDate: date,
      });
      setConfirmReset(false);
      setResetNote(
        deletedMarks > 0 || deletedSessions > 0
          ? `Reset ${deletedMarks} mark(s) for ${date}.`
          : `No attendance marks on ${date}.`,
      );
      await refresh();
    } catch {
      setProblem('Could not reset attendance. Only an administrator can reset marks.');
    } finally {
      setResetting(false);
    }
  }

  const present = rows.filter((r) => r.status === 'P' || r.status === 'L').length;

  return (
    <div className="wrap">
      <div className="card">
        <h1>Attendance</h1>
        <h2>
          {opened ? `${present} of ${rows.length} present` : 'Not taken yet for this day'}
          {' · '}
          <Link to="/scan">scan cards instead</Link>
        </h2>

        {/* Whose register this is, so a stand-in knows whose work they are doing. */}
        {chosen && (
          <p style={{ fontSize: 13, color: 'var(--muted)', margin: '0 0 12px' }}>
            {classTeacherName(chosen, staff)
              ? `Class teacher: ${classTeacherName(chosen, staff)}`
              : 'No class teacher is set for this section — only an administrator can mark it.'}
          </p>
        )}

        {noRegisters && (
          <div className="callout" style={{ marginBottom: 14 }}>
            <strong>You are not the class teacher of any section yet.</strong>{' '}
            The register is taken by whoever takes the section&rsquo;s first period, and an
            administrator sets that on Classes and sections. Marks and student lookup
            work as usual meanwhile.
          </div>
        )}

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 180px' }}>
            <label htmlFor="cls">Section</label>
            <select id="cls" value={classId} onChange={(e) => setClassId(e.target.value)}>
              {myClasses.map((c) => (
                <option key={c.classId} value={c.classId}>{c.displayName}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 180px' }}>
            <label htmlFor="dt">Date</label>
            <input id="dt" type="date" value={date} max={todayInDhaka()}
                   onChange={(e) => { setDate(e.target.value); setConfirmReset(false); setResetNote(''); }} />
          </div>
          {isAdmin && classId && (
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="ghost"
                disabled={resetting}
                onClick={() => void clearDay()}
              >
                {resetting ? 'Resetting…' : confirmReset ? 'Click again to reset day' : 'Reset this day'}
              </button>
              {confirmReset && !resetting && (
                <button type="button" className="ghost" onClick={() => setConfirmReset(false)}>
                  Cancel
                </button>
              )}
            </div>
          )}
        </div>
        {resetNote && <p style={{ fontSize: 13, color: 'var(--accent)', margin: '10px 0 0' }}>{resetNote}</p>}
      </div>

      {problem && <div className="card"><div className="err">{problem}</div></div>}

      <div className="card">
        {busy && <p style={{ color: 'var(--muted)' }}>Loading…</p>}
        {!busy && rows.length === 0 && <p style={{ color: 'var(--muted)' }}>No active students in this section.</p>}

        {rows.map((r) => (
          <div className="row" key={r.studentId} style={{ alignItems: 'center' }}>
            <span style={{ color: 'var(--ink)' }}>
              <strong style={{ display: 'inline-block', width: 38 }}>{fmtNum(r.rollNo, lang)}</strong>
              {studentDisplayName(r.fullName, lang)}
              {r.via === 'SCAN' && <span className="pill" style={{ marginLeft: 8 }}>scanned</span>}
            </span>
            <span style={{ display: 'flex', gap: 6 }}>
              {(['P', 'A', 'L', 'E'] as Status[]).map((s) => (
                <button
                  key={s}
                  onClick={() => void setStatus(r, s)}
                  disabled={!canMark}
                  title={STATUS_LABEL[s]}
                  style={{
                    margin: 0, padding: '5px 11px', fontSize: 14,
                    background: r.status === s ? statusColour(s) : '#eef0f4',
                    color: r.status === s ? '#fff' : 'var(--muted)',
                  }}
                >
                  {s}
                </button>
              ))}
            </span>
          </div>
        ))}
      </div>

      {/*
        Why, not just that. "Refused" with no reason is what sends somebody to
        ask the head whether the app is broken.
      */}
      {!canMark && !noRegisters && (
        <div className="card">
          <p style={{ margin: 0, fontSize: 14, color: 'var(--muted)' }}>
            {access.kind === 'staff' && access.role === 'TEACHER'
              ? 'You can see this register but not change it — it is taken by this section’s'
                + ' class teacher. Yours are the ones offered above.'
              : 'You can see this register but not change it — marking attendance is for a'
                + ' section’s class teacher, or an administrator.'}
          </p>
        </div>
      )}
    </div>
  );
}

function statusColour(s: Status) {
  return s === 'P' ? '#0a730a' : s === 'A' ? '#c00000' : s === 'L' ? '#b45309' : '#1d4ed8';
}
