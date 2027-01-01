import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { getSettings } from '../data/admin';
import { loadArchiveCohort } from '../data/archive';
import { type SchoolClass, listClasses } from '../data/attendance';
import { feeClassesFor } from '../data/classteacher';
import { type Dues as Row, currentYear, duesFor } from '../data/fees';
import { type StudentDetail, findStudents } from '../data/people';
import { normalizeSessionYear } from '../data/session';
import { isFeeEligibleStudent, normalStudentStatus } from '../data/studentstatus';
import { bi, fmtMoney, fmtNum, studentDisplayName, tr, trClassName, useLang } from '../i18n';

export default function Dues({ archiveSession }: { archiveSession?: string } = {}) {
  const lang = useLang();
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
          setProblem(bi(
            'No class is assigned to you yet. Ask an administrator to assign your class.',
            'আপনার নামে এখনো কোনো শ্রেণি নির্ধারিত হয়নি। অ্যাডমিনের সাথে যোগাযোগ করুন।',
            lang,
          ));
        }
      })
      .catch(() => setProblem(bi('Could not read the class list.', 'শ্রেণি তালিকা পড়া যায়নি।', lang)))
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
        if (live) {
          setProblem(bi(
            'Could not work out the dues. Only the head and accounts may see them.',
            'বকেয়ার হিসাব তৈরি করা যায়নি। কেবল প্রধান শিক্ষক ও হিসাবরক্ষক এটি দেখতে পারবেন।',
            lang,
          ));
        }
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
        <h1>{tr('Dues', lang)}</h1>
        <h2>
          {archiveSession ? `${tr(`Session ${archiveSession}`, lang)} · ` : ''}
          {tr('What is still owed for the session', lang)}
        </h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="c">{tr('Section', lang)}</label>
            <select id="c" value={classId} onChange={(e) => setClassId(e.target.value)}>
              {classes.map((c) => (
                <option key={c.classId} value={c.classId}>
                  {c.section ? `${trClassName(c.className, lang)} - ${c.section}` : trClassName(c.displayName, lang)}
                </option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 120px' }}>
            <label htmlFor="y">{tr('Session', lang)}</label>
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
          {bi('Only those who owe', 'শুধু যাদের বকেয়া আছে', lang)}
        </label>
        {problem && <div className="err">{problem}</div>}
      </div>

      <div className="card">
        <h2>
          {busy
            ? tr('Working…', lang)
            : bi(
              `${shown.length} of ${rows.length} student${rows.length === 1 ? '' : 's'}`,
              `${fmtNum(rows.length, lang)} জনের মধ্যে ${fmtNum(shown.length, lang)} জন শিক্ষার্থী`,
              lang,
            )}
        </h2>
        <div className="tiles">
          <div className="tile">
            <div className="tile-value">{fmtMoney(owed, lang)}</div>
            <div className="tile-label">{bi('outstanding', 'বকেয়া', lang)}</div>
          </div>
          <div className="tile">
            <div className="tile-value">{fmtMoney(collected, lang)}</div>
            <div className="tile-label">{bi('collected', 'আদায়কৃত', lang)}</div>
          </div>
          {allowed > 0 && (
            <div className="tile">
              <div className="tile-value">{fmtMoney(allowed, lang)}</div>
              <div className="tile-label">{bi('discount allowed', 'ছাড় প্রদত্ত', lang)}</div>
            </div>
          )}
        </div>
      </div>

      <div className="card">
        {!busy && shown.length === 0 && (
          <p style={{ color: 'var(--muted)', margin: 0 }}>
            {onlyOwing
              ? bi('Nobody in this section owes anything.', 'এই শাখায় কারো কোনো বকেয়া নেই।', lang)
              : bi('No students here.', 'এই শাখায় কোনো শিক্ষার্থী নেই।', lang)}
          </p>
        )}
        {shown
          .sort((a, b) => b.due - a.due || a.student.rollNo - b.student.rollNo)
          .map((r) => {
            const enrollStatus = normalStudentStatus(r.student);
            return (
              <div className="row" key={r.student.studentId}>
                <span style={{ color: 'var(--ink)' }}>
                  <strong style={{ display: 'inline-block', width: 38 }}>{fmtNum(r.student.rollNo, lang)}</strong>
                  <Link to={`/students/${r.student.studentId}`}>{studentDisplayName(r.student, lang)}</Link>
                  {enrollStatus !== 'Running' && (
                    <span
                      className={`pill ${enrollStatus === 'Left on TC' ? 'none' : 'warn'}`}
                      style={{ marginLeft: 8 }}
                    >
                      {tr(enrollStatus, lang)}
                    </span>
                  )}
                </span>
                <span>
                  <span style={{ color: 'var(--muted)', marginRight: 12 }}>
                    {bi(
                      `paid ${fmtMoney(r.paid, lang)} of ${fmtMoney(r.expected, lang)}`,
                      `ধার্য ${fmtMoney(r.expected, lang)}-এর মধ্যে পরিশোধিত ${fmtMoney(r.paid, lang)}`,
                      lang,
                    )}
                    {r.discount > 0 && bi(` · ${fmtMoney(r.discount, lang)} allowed`, ` · ছাড় ${fmtMoney(r.discount, lang)}`, lang)}
                  </span>
                  <strong style={{ color: r.due > 0 ? 'var(--bad)' : 'var(--accent)' }}>
                    {r.due > 0 ? fmtMoney(r.due, lang) : bi('clear', 'পরিশোধিত', lang)}
                  </strong>
                </span>
              </div>
            );
          })}

        <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 14, marginBottom: 0 }}>
          {bi(
            'Monthly fees are counted up to this month only, so nobody is shown owing for months that have not happened. Exam fees follow the exams set up for this session.',
            'মাসিক বেতন শুধু চলতি মাস পর্যন্ত হিসাব করা হয়, তাই ভবিষ্যতের কোনো মাসের বকেয়া দেখানো হয় না। পরীক্ষার ফি এই শিক্ষাবর্ষে নির্ধারিত পরীক্ষার সংখ্যা অনুযায়ী হিসাব হয়।',
            lang,
          )}
        </p>
      </div>
    </div>
  );
}
