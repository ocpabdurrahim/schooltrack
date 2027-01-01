import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth';
import { bi, fmtNum, schoolNameFor, studentDisplayName, tr, trClassName, useLang } from '../i18n';
import { type SchoolSettings, getSettings } from '../data/admin';
import { loadArchiveCohort } from '../data/archive';
import { type StudentDetail } from '../data/people';
import { visibleClassesFor } from '../data/classteacher';
import {
  STATUS_LABEL,
  type SchoolClass,
  type Status,
  listClasses,
  listStudents,
  todayInDhaka,
} from '../data/attendance';
import {
  type Holiday,
  daysInMonth,
  holidayMap,
  kindOf,
  listHolidays,
  marksForMonth,
  monthlySheet,
  workingDays,
} from '../data/attendanceReports';

/**
 * The monthly attendance register. APEX p36.
 *
 * One row per student, one column per day, printed landscape because thirty-one
 * columns will not fit portrait. Weekends and holidays are shaded rather than
 * left blank, so a reader can tell a day off from a day nobody marked.
 */
export default function AttendanceMonthly({ archiveSession }: { archiveSession?: string } = {}) {
  const lang = useLang();
  const trClassLabel = (lbl: string) => {
    const idx = lbl.indexOf(' - ');
    return idx > -1 ? `${trClassName(lbl.slice(0, idx), lang)} - ${lbl.slice(idx + 3)}` : trClassName(lbl, lang);
  };
  const { access } = useAuth();
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [school, setSchool] = useState<SchoolSettings | null>(null);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [archiveCohort, setArchiveCohort] = useState<StudentDetail[] | null>(null);

  const [classId, setClassId] = useState('');
  const [month, setMonth] = useState(() => (archiveSession ? `${archiveSession}-12` : todayInDhaka().slice(0, 7)));
  const [students, setStudents] = useState<{ studentId: string; fullName: string; fullNameBn?: string; rollNo: number }[]>([]);
  const [marks, setMarks] = useState<{ studentId: string; date: string; status: Status }[]>([]);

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
        setClassId((prev) => (visible.some((x) => x.classId === prev) ? prev : (visible[0]?.classId ?? '')));
        if (access.kind === 'staff' && access.role === 'CLASS_TEACHER' && visible.length === 0) {
          setProblem(bi('No class has been assigned to you yet. Ask an administrator to assign you in Classes.', 'আপনাকে এখনো কোনো শ্রেণি দেওয়া হয়নি। অ্যাডমিনকে শ্রেণি থেকে আপনাকে নির্ধারণ করতে বলুন।', lang));
        }
      })
      .catch(() => setProblem(bi('Could not read the class list.', 'শ্রেণির তালিকা পড়া যায়নি।', lang)))
      .finally(() => setBusy(false));
  }, [access, archiveSession]);

  useEffect(() => {
    const days = daysInMonth(month);
    listHolidays(days[0], days[days.length - 1])
      .then(setHolidays)
      .catch(() => setHolidays([]));
  }, [month]);

  useEffect(() => {
    if (!classId) return;
    if (archiveSession && archiveCohort === null) return;
    let live = true;
    setBusy(true);
    const loadRoster = archiveSession && archiveCohort
      ? Promise.resolve(archiveCohort.filter((s) => s.classId === classId))
      : listStudents(classId);
    Promise.all([loadRoster, marksForMonth(classId, month)])
      .then(([roll, m]) => {
        if (!live) return;
        setStudents(roll.map((s) => ({
          studentId: s.studentId, fullName: s.fullName, fullNameBn: s.fullNameBn, rollNo: s.rollNo,
        })));
        setMarks(m);
        setProblem('');
      })
      .catch(() => { if (live) setProblem(bi('Could not read the month.', 'মাসের হাজিরা পড়া যায়নি।', lang)); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [classId, month, archiveSession, archiveCohort]);

  const days = useMemo(() => daysInMonth(month), [month]);
  const weekend = school?.weekendDays ?? ['FRI', 'SAT'];
  const map = useMemo(() => holidayMap(holidays), [holidays]);
  const working = useMemo(() => workingDays(month, weekend, map), [month, weekend, map]);
  const rows = useMemo(() => monthlySheet(students, marks), [students, marks]);

  const section = classes.find((c) => c.classId === classId);

  /** @page cannot be scoped, so the landscape rule is injected for the print. */
  function print() {
    const style = document.createElement('style');
    style.textContent = '@page { size: A4 landscape; margin: 8mm; }';
    document.head.appendChild(style);
    try {
      window.print();
    } finally {
      document.head.removeChild(style);
    }
  }

  const shade = (date: string) => {
    const kind = kindOf(date, weekend, map);
    if (kind === 'holiday') return '#fde9e9';
    if (kind === 'weekend') return '#f1f1f1';
    return undefined;
  };

  return (
    <div className="wrap">
      <div className="card no-print">
        <h1>{tr('Monthly attendance', lang)}</h1>
        <h2>{archiveSession ? bi(`Session ${archiveSession} · `, `শিক্ষাবর্ষ ${fmtNum(archiveSession, lang)} · `, lang) : ''}{section ? trClassLabel(section.displayName) : bi('Pick a section', 'একটি শাখা বেছে নিন', lang)}</h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="cl">{tr('Section', lang)}</label>
            <select id="cl" value={classId} onChange={(e) => setClassId(e.target.value)}>
              {classes.map((c) => (
                <option key={c.classId} value={c.classId}>{trClassLabel(c.displayName)}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="mo">{bi('Month', 'মাস', lang)}</label>
            <input id="mo" type="month" value={month}
                   onChange={(e) => setMonth(e.target.value)} />
          </div>
        </div>

        <div className="row">
          <span>{bi('Working days this month', 'এই মাসে কর্মদিবস', lang)}</span>
          <span style={{ color: 'var(--ink)', fontWeight: 600 }}>{fmtNum(working.length, lang)}</span>
        </div>
        {holidays.length > 0 && (
          <div className="row">
            <span>{bi('Holidays', 'ছুটির দিনসমূহ', lang)}</span>
            <span>{holidays.map((h) => `${fmtNum(h.date.slice(8), lang)} ${tr(h.name, lang)}`).join(', ')}</span>
          </div>
        )}

        {problem && <div className="err">{problem}</div>}
        {busy && <p>{tr('Working…', lang)}</p>}

        <button onClick={print} disabled={!rows.length}>{bi('Print landscape', 'ল্যান্ডস্কেপ প্রিন্ট', lang)}</button>
        <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 0 }}>
          {bi('P present, L late (counted present), A absent, E leave. The percentage is of the days actually marked, not of the working days — a fortnight nobody marked would otherwise read as a fortnight of truancy.', 'P উপস্থিত, L বিলম্বে (উপস্থিত হিসেবে গণনা), A অনুপস্থিত, E ছুটি। শতকরা হার প্রকৃতপক্ষে হাজিরা দেওয়া দিনের ভিত্তিতে, কর্মদিবসের ভিত্তিতে নয় — নইলে দুই সপ্তাহ হাজিরা না নিলে তা দুই সপ্তাহের অনুপস্থিতি বলে মনে হতো।', lang)}
        </p>
      </div>

      <div className="card">
        <div className="print-sheet">
          <div style={{ textAlign: 'center', marginBottom: 10 }}>
            <div style={{ fontSize: 16, fontWeight: 700 }}>
              {schoolNameFor(school?.instituteName, school?.instituteNameBn, lang) || tr('School', lang)}
            </div>
            <div style={{ fontWeight: 600 }}>
              {bi('MONTHLY ATTENDANCE', 'মাসিক উপস্থিতি', lang)} — {section ? trClassLabel(section.displayName) : ''}
            </div>
            <div style={{ fontSize: 12 }}>
              {tr(new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', {
                month: 'long', year: 'numeric', timeZone: 'UTC',
              }), lang)} · {bi(`${working.length} working days`, `${fmtNum(working.length, lang)} কর্মদিবস`, lang)}
            </div>
          </div>

          {rows.length === 0 && !busy && (
            <p style={{ color: 'var(--muted)', margin: 0 }}>{bi('No students in this section.', 'এই শাখায় কোনো শিক্ষার্থী নেই।', lang)}</p>
          )}

          {rows.length > 0 && (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 9 }}>
              <thead>
                <tr>
                  <th style={{ border: '1px solid var(--line)', padding: '2px 3px' }}>{tr('Roll', lang)}</th>
                  <th style={{ border: '1px solid var(--line)', padding: '2px 4px',
                               textAlign: 'left' }}>{tr('Name', lang)}</th>
                  {days.map((d) => (
                    <th key={d} style={{
                      border: '1px solid var(--line)', padding: '2px 1px',
                      background: shade(d), width: 14,
                    }} title={tr(map.get(d) ?? '', lang)}>
                      {fmtNum(Number(d.slice(8)), lang)}
                    </th>
                  ))}
                  <th style={{ border: '1px solid var(--line)', padding: '2px 3px' }}>P</th>
                  <th style={{ border: '1px solid var(--line)', padding: '2px 3px' }}>A</th>
                  <th style={{ border: '1px solid var(--line)', padding: '2px 3px' }}>E</th>
                  <th style={{ border: '1px solid var(--line)', padding: '2px 3px' }}>%</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.studentId}>
                    <td style={{ border: '1px solid var(--line)', padding: '2px 3px',
                                 textAlign: 'center' }}>{fmtNum(r.rollNo, lang)}</td>
                    <td style={{ border: '1px solid var(--line)', padding: '2px 4px',
                                 whiteSpace: 'nowrap' }}>{studentDisplayName(r, lang)}</td>
                    {days.map((d) => (
                      <td key={d} style={{
                        border: '1px solid var(--line)', padding: '2px 1px',
                        textAlign: 'center', background: shade(d),
                        color: r.byDay[d] === 'A' ? '#b00020' : undefined,
                        fontWeight: r.byDay[d] === 'A' ? 700 : undefined,
                      }} title={r.byDay[d] ? tr(STATUS_LABEL[r.byDay[d]], lang) : ''}>
                        {r.byDay[d] ?? ''}
                      </td>
                    ))}
                    <td style={{ border: '1px solid var(--line)', padding: '2px 3px',
                                 textAlign: 'center' }}>{fmtNum(r.present, lang)}</td>
                    <td style={{ border: '1px solid var(--line)', padding: '2px 3px',
                                 textAlign: 'center' }}>{fmtNum(r.absent, lang)}</td>
                    <td style={{ border: '1px solid var(--line)', padding: '2px 3px',
                                 textAlign: 'center' }}>{fmtNum(r.leave, lang)}</td>
                    <td style={{ border: '1px solid var(--line)', padding: '2px 3px',
                                 textAlign: 'center', fontWeight: 700 }}>
                      {r.percent === null ? '—' : fmtNum(r.percent, lang)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {rows.length > 0 && (
            <div style={{
              display: 'flex', justifyContent: 'space-between', marginTop: 34, fontSize: 11,
            }}>
              <div style={{ borderTop: '1px solid #000', paddingTop: 3, minWidth: 150 }}>
                {bi('Class teacher', 'শ্রেণি শিক্ষক', lang)}
              </div>
              <div style={{ borderTop: '1px solid #000', paddingTop: 3, minWidth: 150,
                            textAlign: 'right' }}>
                {school?.headTeacher ?? bi('Head teacher', 'প্রধান শিক্ষক', lang)}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
