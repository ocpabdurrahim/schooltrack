import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import {
  STATUS_LABEL, type RegisterRow, type SchoolClass, type Status,
  listClasses, loadRegister, mark, openSession, resetAttendance, sessionOpened, todayInDhaka,
} from '../data/attendance';
import { type MemberRow, listMembers } from '../data/admin';
import { canMarkAttendance, classTeacherName, registersFor } from '../data/classteacher';
import { bi, fmtNum, studentDisplayName, tr, trClassName, useLang } from '../i18n';
import { isAdminRole } from '../data/roles';

export default function Attendance() {
  const lang = useLang();
  const trClassLabel = (lbl: string) => {
    const idx = lbl.indexOf(' - ');
    return idx > -1 ? `${trClassName(lbl.slice(0, idx), lang)} - ${lbl.slice(idx + 3)}` : trClassName(lbl, lang);
  };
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
  const isAdmin = access.kind === 'staff' && isAdminRole(access.role);

  useEffect(() => {
    listClasses()
      .then((c) => {
        setClasses(c);
        // A teacher opens on their OWN section, not on Class 6 - A.
        const mine = registersFor(access, c);
        if (mine.length && !classId) setClassId(mine[0].classId);
      })
      .catch(() => setProblem(bi('Could not read the class list.', 'শ্রেণির তালিকা পড়া যায়নি।', lang)));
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
      setProblem(bi('Could not load the register.', 'হাজিরা খাতা লোড করা যায়নি।', lang));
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
      setProblem(bi('That change was refused. Your account may not mark attendance.', 'পরিবর্তনটির অনুমতি দেওয়া হয়নি। আপনার অ্যাকাউন্ট দিয়ে হাজিরা দেওয়া যাবে না।', lang));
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
          ? bi(`Reset ${deletedMarks} mark(s) for ${date}.`, `${fmtNum(date, lang)} তারিখের ${fmtNum(deletedMarks, lang)}টি হাজিরা রিসেট করা হয়েছে।`, lang)
          : bi(`No attendance marks on ${date}.`, `${fmtNum(date, lang)} তারিখে কোনো হাজিরা ছিল না।`, lang),
      );
      await refresh();
    } catch {
      setProblem(bi('Could not reset attendance. Only an administrator can reset marks.', 'হাজিরা রিসেট করা যায়নি। শুধু অ্যাডমিন হাজিরা রিসেট করতে পারেন।', lang));
    } finally {
      setResetting(false);
    }
  }

  const present = rows.filter((r) => r.status === 'P' || r.status === 'L').length;

  return (
    <div className="wrap">
      <div className="card">
        <h1>{tr('Attendance', lang)}</h1>
        <h2>
          {opened ? bi(`${present} of ${rows.length} present`, `${fmtNum(rows.length, lang)} জনের মধ্যে ${fmtNum(present, lang)} জন উপস্থিত`, lang) : bi('Not taken yet for this day', 'এই দিনের হাজিরা এখনো নেওয়া হয়নি', lang)}
          {' · '}
          <Link to="/scan">{bi('scan cards instead', 'কার্ড স্ক্যান করুন', lang)}</Link>
        </h2>

        {/* Whose register this is, so a stand-in knows whose work they are doing. */}
        {chosen && (
          <p style={{ fontSize: 13, color: 'var(--muted)', margin: '0 0 12px' }}>
            {classTeacherName(chosen, staff)
              ? bi(`Class teacher: ${classTeacherName(chosen, staff)}`, `শ্রেণি শিক্ষক: ${studentDisplayName(classTeacherName(chosen, staff), lang)}`, lang)
              : bi('No class teacher is set for this section — only an administrator can mark it.', 'এই শাখার জন্য কোনো শ্রেণি শিক্ষক নির্ধারিত নেই — শুধু অ্যাডমিন হাজিরা দিতে পারবেন।', lang)}
          </p>
        )}

        {noRegisters && (
          <div className="callout" style={{ marginBottom: 14 }}>
            <strong>{bi('You are not the class teacher of any section yet.', 'আপনি এখনো কোনো শাখার শ্রেণি শিক্ষক নন।', lang)}</strong>{' '}
            {bi('The register is taken by whoever takes the section’s first period, and an administrator sets that on Classes and sections. Marks and student lookup work as usual meanwhile.', 'শাখার প্রথম পিরিয়ড যিনি নেন, হাজিরা খাতা তাঁরই দায়িত্বে থাকে এবং অ্যাডমিন শ্রেণি ও শাখা থেকে তা নির্ধারণ করেন। এর মধ্যে নম্বর এন্ট্রি ও শিক্ষার্থী খোঁজা যথারীতি চলবে।', lang)}
          </div>
        )}

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 180px' }}>
            <label htmlFor="cls">{tr('Section', lang)}</label>
            <select id="cls" value={classId} onChange={(e) => setClassId(e.target.value)}>
              {myClasses.map((c) => (
                <option key={c.classId} value={c.classId}>{trClassLabel(c.displayName)}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 180px' }}>
            <label htmlFor="dt">{tr('Date', lang)}</label>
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
                {resetting ? bi('Resetting…', 'রিসেট হচ্ছে…', lang) : confirmReset ? bi('Click again to reset day', 'দিনটি রিসেট করতে আবার চাপুন', lang) : bi('Reset this day', 'এই দিনের হাজিরা রিসেট করুন', lang)}
              </button>
              {confirmReset && !resetting && (
                <button type="button" className="ghost" onClick={() => setConfirmReset(false)}>
                  {tr('Cancel', lang)}
                </button>
              )}
            </div>
          )}
        </div>
        {resetNote && <p style={{ fontSize: 13, color: 'var(--accent)', margin: '10px 0 0' }}>{resetNote}</p>}
      </div>

      {problem && <div className="card"><div className="err">{problem}</div></div>}

      <div className="card">
        {busy && <p style={{ color: 'var(--muted)' }}>{tr('Loading…', lang)}</p>}
        {!busy && rows.length === 0 && <p style={{ color: 'var(--muted)' }}>{bi('No active students in this section.', 'এই শাখায় কোনো সক্রিয় শিক্ষার্থী নেই।', lang)}</p>}

        {rows.map((r) => (
          <div className="row" key={r.studentId} style={{ alignItems: 'center' }}>
            <span style={{ color: 'var(--ink)' }}>
              <strong style={{ display: 'inline-block', width: 38 }}>{fmtNum(r.rollNo, lang)}</strong>
              {studentDisplayName(r, lang)}
              {r.via === 'SCAN' && <span className="pill" style={{ marginLeft: 8 }}>{bi('scanned', 'স্ক্যান করা', lang)}</span>}
            </span>
            <span style={{ display: 'flex', gap: 6 }}>
              {(['P', 'A', 'L', 'E'] as Status[]).map((s) => (
                <button
                  key={s}
                  onClick={() => void setStatus(r, s)}
                  disabled={!canMark}
                  title={tr(STATUS_LABEL[s], lang)}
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
              ? bi('You can see this register but not change it — it is taken by this section’s class teacher. Yours are the ones offered above.', 'আপনি এই হাজিরা খাতা দেখতে পারবেন, কিন্তু বদলাতে পারবেন না — এটি এই শাখার শ্রেণি শিক্ষকের দায়িত্বে। আপনার শাখাগুলো উপরে দেওয়া আছে।', lang)
              : bi('You can see this register but not change it — marking attendance is for a section’s class teacher, or an administrator.', 'আপনি এই হাজিরা খাতা দেখতে পারবেন, কিন্তু বদলাতে পারবেন না — হাজিরা দেওয়ার দায়িত্ব শাখার শ্রেণি শিক্ষক বা অ্যাডমিনের।', lang)}
          </p>
        </div>
      )}
    </div>
  );
}

function statusColour(s: Status) {
  return s === 'P' ? '#0a730a' : s === 'A' ? '#c00000' : s === 'L' ? '#b45309' : '#1d4ed8';
}
