import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { bi, fmtNum, schoolNameFor, studentDisplayName, tr, trClassName, useLang } from '../i18n';
import { type SchoolSettings, getSettings } from '../data/admin';
import { loadArchiveCohort } from '../data/archive';
import { type SchoolClass, formatClassLabel, listClasses, todayInDhaka } from '../data/attendance';
import { visibleClassesFor } from '../data/classteacher';
import {
  type MonthlyRow,
  belowThreshold,
  marksForMonth,
  monthlySheet,
} from '../data/attendanceReports';
import { type StudentDetail, findStudents } from '../data/people';

/**
 * Who is falling behind. APEX p37.
 *
 * Worst first, with the guardian's number on the row, because the only point of
 * this list is the telephone call that follows it. A student with nothing marked
 * is left out rather than shown at 0% — unmarked is not absent.
 */
export default function LowAttendance({ archiveSession }: { archiveSession?: string } = {}) {
  const lang = useLang();
  const trClassLabel = (lbl: string) => {
    const idx = lbl.indexOf(' - ');
    return idx > -1 ? `${trClassName(lbl.slice(0, idx), lang)} - ${lbl.slice(idx + 3)}` : trClassName(lbl, lang);
  };
  const { access } = useAuth();
  const isClassTeacherOnly = access.kind === 'staff' && access.role === 'CLASS_TEACHER';
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [school, setSchool] = useState<SchoolSettings | null>(null);
  const [archiveCohort, setArchiveCohort] = useState<StudentDetail[] | null>(null);

  const [classId, setClassId] = useState('');          // '' = every section
  const [month, setMonth] = useState(() => (archiveSession ? `${archiveSession}-12` : todayInDhaka().slice(0, 7)));
  const [threshold, setThreshold] = useState(75);

  const [rows, setRows] = useState<MonthlyRow[]>([]);
  const [detail, setDetail] = useState<Record<string, StudentDetail>>({});
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    if (archiveSession) setMonth(`${archiveSession}-12`);
  }, [archiveSession]);

  useEffect(() => {
    Promise.all([
      listClasses(),
      getSettings(),
      archiveSession ? loadArchiveCohort(archiveSession, false) : Promise.resolve(null),
    ])
      .then(([c, s, cohort]) => {
        const visible = visibleClassesFor(access, c);
        setClasses(visible); setSchool(s);
        setArchiveCohort(cohort);
        if (access.kind === 'staff' && access.role === 'CLASS_TEACHER') {
          setClassId((prev) => (visible.some((x) => x.classId === prev) ? prev : (visible[0]?.classId ?? '')));
          if (visible.length === 0) {
            setProblem(bi('No class has been assigned to you yet. Ask an administrator to assign you in Classes.', 'আপনাকে এখনো কোনো শ্রেণি দেওয়া হয়নি। অ্যাডমিনকে শ্রেণি থেকে আপনাকে নির্ধারণ করতে বলুন।', lang));
          }
        }
      })
      .catch(() => setProblem(bi('Could not read the class list.', 'শ্রেণির তালিকা পড়া যায়নি।', lang)))
      .finally(() => setBusy(false));
  }, [access, archiveSession]);

  useEffect(() => {
    if (!classes.length) return;
    if (archiveSession && archiveCohort === null) return;
    const wanted = classId ? classes.filter((c) => c.classId === classId) : classes;
    let live = true;
    setBusy(true);
    (async () => {
      try {
        const all: MonthlyRow[] = [];
        const seen: Record<string, StudentDetail> = {};
        for (const c of wanted) {
          const [roll, marks] = await Promise.all([
            archiveSession && archiveCohort
              ? Promise.resolve(archiveCohort.filter((s) => s.classId === c.classId))
              : findStudents(c.classId, ''),
            marksForMonth(c.classId, month),
          ]);
          for (const s of roll) seen[s.studentId] = s;
          all.push(...monthlySheet(
            roll.map((s) => ({
              studentId: s.studentId, fullName: s.fullName, fullNameBn: s.fullNameBn, rollNo: s.rollNo,
            })),
            marks,
          ));
        }
        if (!live) return;
        setRows(all);
        setDetail(seen);
        setProblem('');
      } catch {
        if (live) setProblem(bi('Could not read the month.', 'মাসের হাজিরা পড়া যায়নি।', lang));
      } finally {
        if (live) setBusy(false);
      }
    })();
    return () => { live = false; };
  }, [classes, classId, month, archiveSession, archiveCohort]);

  const listed = useMemo(() => belowThreshold(rows, threshold), [rows, threshold]);
  const unmarked = rows.filter((r) => r.marked === 0).length;

  return (
    <div className="wrap">
      <div className="card no-print">
        <h1>{tr('Low attendance', lang)}</h1>
        <h2>{bi(
          `Below ${threshold}% in ${new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}`,
          `${tr(new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }), lang)} মাসে ${fmtNum(threshold, lang)}%-এর নিচে`,
          lang,
        )}</h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="cl">{tr('Section', lang)}</label>
            <select id="cl" value={classId} onChange={(e) => setClassId(e.target.value)}>
              {(!isClassTeacherOnly || classes.length > 1) && (
                <option value="">{isClassTeacherOnly ? bi('All my sections', 'আমার সব শাখা', lang) : bi('Every section', 'সব শাখা', lang)}</option>
              )}
              {classes.map((c) => (
                <option key={c.classId} value={c.classId}>{trClassLabel(c.displayName)}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 150px' }}>
            <label htmlFor="mo">{bi('Month', 'মাস', lang)}</label>
            <input id="mo" type="month" value={month}
                   onChange={(e) => setMonth(e.target.value)} />
          </div>
          <div style={{ flex: '1 1 120px' }}>
            <label htmlFor="th">{bi('Below %', 'সীমা (%)', lang)}</label>
            <input id="th" type="number" min={1} max={100} value={threshold}
                   onChange={(e) => setThreshold(Number(e.target.value))} />
          </div>
        </div>

        {problem && <div className="err">{problem}</div>}
        {busy && <p>{tr('Working…', lang)}</p>}
        {!busy && unmarked > 0 && (
          <p style={{ color: 'var(--muted)', fontSize: 13 }}>
            {bi(
              `${unmarked} student${unmarked === 1 ? ' has' : 's have'} nothing marked this month and so cannot be judged — they are not on this list.`,
              `${fmtNum(unmarked, lang)} জন শিক্ষার্থীর এই মাসে কোনো হাজিরা দেওয়া হয়নি, তাই তাদের বিচার করা যাবে না — তারা এই তালিকায় নেই।`,
              lang,
            )}
          </p>
        )}

        <button onClick={() => window.print()} disabled={!listed.length}>
          {bi(`Print ${listed.length} row${listed.length === 1 ? '' : 's'}`, `${fmtNum(listed.length, lang)}টি সারি প্রিন্ট করুন`, lang)}
        </button>
      </div>

      <div className="card">
        <div className="print-sheet">
          <div style={{ textAlign: 'center', marginBottom: 10 }}>
            <div style={{ fontSize: 16, fontWeight: 700 }}>
              {schoolNameFor(school?.instituteName, school?.instituteNameBn, lang) || tr('School', lang)}
            </div>
            <div style={{ fontWeight: 600 }}>
              {bi(`LOW ATTENDANCE — BELOW ${threshold}%`, `কম উপস্থিতি — ${fmtNum(threshold, lang)}%-এর নিচে`, lang)}
            </div>
            <div style={{ fontSize: 12 }}>
              {tr(new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', {
                month: 'long', year: 'numeric', timeZone: 'UTC',
              }), lang)}
              {classId ? ` · ${trClassLabel(classes.find((c) => c.classId === classId)?.displayName ?? '')}` : ''}
            </div>
          </div>

          {!busy && listed.length === 0 && (
            <p style={{ color: 'var(--muted)', margin: 0 }}>
              {bi(`Nobody is below ${threshold}% this month.`, `এই মাসে কেউ ${fmtNum(threshold, lang)}%-এর নিচে নেই।`, lang)}
            </p>
          )}

          {listed.length > 0 && (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: '2px solid var(--line)', textAlign: 'left' }}>
                  <th style={{ padding: '5px 4px' }}>#</th>
                  <th style={{ padding: '5px 4px' }}>{tr('Name', lang)}</th>
                  <th style={{ padding: '5px 4px' }}>{tr('Class', lang)}</th>
                  <th style={{ padding: '5px 4px' }}>{tr('Roll', lang)}</th>
                  <th style={{ padding: '5px 4px', textAlign: 'right' }}>{tr('Present', lang)}</th>
                  <th style={{ padding: '5px 4px', textAlign: 'right' }}>{tr('Absent', lang)}</th>
                  <th style={{ padding: '5px 4px', textAlign: 'right' }}>%</th>
                  <th style={{ padding: '5px 4px' }}>{tr('Guardian', lang)}</th>
                </tr>
              </thead>
              <tbody>
                {listed.map((r, i) => {
                  const s = detail[r.studentId];
                  return (
                    <tr key={r.studentId} style={{ borderBottom: '1px solid var(--line)' }}>
                      <td style={{ padding: '5px 4px' }}>{fmtNum(i + 1, lang)}</td>
                      <td style={{ padding: '5px 4px' }}>
                        {/* prints as plain text, so the sheet reads the same on paper */}
                        <Link to={`/students/${r.studentId}`}>{studentDisplayName(s ?? r, lang)}</Link>
                      </td>
                      <td style={{ padding: '5px 4px' }}>
                        {s ? trClassLabel(formatClassLabel(s.className, s.section)) : '—'}
                      </td>
                      <td style={{ padding: '5px 4px' }}>{fmtNum(r.rollNo, lang)}</td>
                      <td style={{ padding: '5px 4px', textAlign: 'right' }}>
                        {fmtNum(r.present, lang)}/{fmtNum(r.marked, lang)}
                      </td>
                      <td style={{ padding: '5px 4px', textAlign: 'right' }}>{fmtNum(r.absent, lang)}</td>
                      <td style={{ padding: '5px 4px', textAlign: 'right', fontWeight: 700,
                                   color: '#b00020' }}>
                        {fmtNum(r.percent, lang)}
                      </td>
                      <td style={{ padding: '5px 4px' }}>{fmtNum(s?.mobileNo || '—', lang)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {listed.length > 0 && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 34 }}>
              <div style={{ borderTop: '1px solid #000', paddingTop: 3, fontSize: 11 }}>
                {school?.headTeacher ?? bi('Head teacher', 'প্রধান শিক্ষক', lang)}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
