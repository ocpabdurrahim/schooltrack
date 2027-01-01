import { useEffect, useMemo, useState } from 'react';
import { type SchoolSettings, getSettings } from '../data/admin';
import { type SchoolClass, listClasses } from '../data/attendance';
import { type Exam, listExams } from '../data/exams';
import {
  type Room,
  type RoutineEntry,
  examDates,
  getRoutine,
  listRooms,
  routineFor,
  seatOf,
  seatPlan,
} from '../data/examops';
import { type StudentDetail, findStudents } from '../data/people';
import {
  bi,
  fmtNum,
  schoolNameFor,
  studentDisplayName,
  subjectDisplayName,
  tr,
  trClassName,
  trDay,
  trExamName,
  useLang,
} from '../i18n';

/**
 * Printable admit cards. APEX p40.
 *
 * Each card carries the student's own routine and, for every exam day, the room
 * and seat the seat plan gives them — the two things a child is turned away at
 * the hall door for not knowing. Both are computed from the same functions the
 * seat plan page prints, so a card can never disagree with the plan on the wall.
 */
export default function AdmitCards() {
  const lang = useLang();
  const [exams, setExams] = useState<Exam[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [school, setSchool] = useState<SchoolSettings | null>(null);

  const [examId, setExamId] = useState('');
  const [classId, setClassId] = useState('');
  const [routine, setRoutine] = useState<RoutineEntry[]>([]);
  const [byClass, setByClass] = useState<Record<string, StudentDetail[]>>({});

  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    Promise.all([listExams(), listClasses(), listRooms(), getSettings()])
      .then(([e, c, r, s]) => {
        setExams(e); setClasses(c); setRooms(r); setSchool(s);
        setExamId(e[0]?.examId ?? '');
        setClassId(c[0]?.classId ?? '');
      })
      .catch(() => setProblem(bi('Could not read the exams.', 'পরীক্ষার তালিকা লোড করা যায়নি।', lang)))
      .finally(() => setBusy(false));
  }, []);

  useEffect(() => {
    if (!examId) return;
    getRoutine(examId).then(setRoutine).catch(() => setProblem(bi('Could not read the routine.', 'পরীক্ষার রুটিন লোড করা যায়নি।', lang)));
  }, [examId]);

  // every class with a paper in this exam, because the seat plan interleaves
  // them — a card cannot be printed from one section alone
  const examClasses = useMemo(
    () => [...new Set(routine.map((r) => r.classId))].sort(),
    [routine],
  );

  useEffect(() => {
    const wanted = [...new Set([...examClasses, classId])].filter(Boolean);
    if (!wanted.length) return;
    let live = true;
    setBusy(true);
    Promise.all(wanted.map(async (id) => [id, await findStudents(id, '')] as const))
      .then((pairs) => { if (live) setByClass(Object.fromEntries(pairs)); })
      .catch(() => { if (live) setProblem(bi('Could not read the students.', 'শিক্ষার্থীদের তালিকা লোড করা যায়নি।', lang)); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [examClasses.join('|'), classId]);

  /** One seat plan per exam day, exactly as the seat plan page builds it. */
  const seatsByDate = useMemo(() => {
    const out: Record<string, ReturnType<typeof seatPlan>['plans']> = {};
    for (const date of examDates(routine)) {
      const sitting = [...new Set(routine.filter((r) => r.date === date).map((r) => r.classId))];
      const students = sitting.flatMap((id) => byClass[id] ?? []);
      out[date] = seatPlan(students, rooms).plans;
    }
    return out;
  }, [routine, byClass, rooms]);

  const exam = exams.find((e) => e.examId === examId);
  const section = classes.find((c) => c.classId === classId);
  const students = byClass[classId] ?? [];
  const mine = routineFor(routine, classId);
  const trClassDisplay = (raw: string) => (raw.includes(' - ')
    ? raw.split(' - ').map((p, i) => (i === 0 ? trClassName(p, lang) : tr(p, lang))).join(' - ')
    : trClassName(raw, lang));

  return (
    <div className="wrap">
      <div className="card no-print">
        <h1>{tr('Admit cards', lang)}</h1>
        <h2>{exam ? trExamName(`${exam.examName} ${exam.examYear}`, lang) : bi('Pick an exam', 'পরীক্ষা নির্বাচন করুন', lang)}</h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="ex">{tr('Exam', lang)}</label>
            <select id="ex" value={examId} onChange={(e) => setExamId(e.target.value)}>
              {exams.map((e) => (
                <option key={e.examId} value={e.examId}>{trExamName(`${e.examName} ${e.examYear}`, lang)}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 180px' }}>
            <label htmlFor="cl">{tr('Section', lang)}</label>
            <select id="cl" value={classId} onChange={(e) => setClassId(e.target.value)}>
              {classes.map((c) => (
                <option key={c.classId} value={c.classId}>{trClassDisplay(c.displayName)}</option>
              ))}
            </select>
          </div>
        </div>

        {!mine.length && (
          <div className="err">
            {bi(
              'This section has no papers in this exam. Set the routine first — a card with no subjects on it is worse than no card.',
              'এই পরীক্ষার জন্য এই শাখায় কোনো বিষয়ের রুটিন সেট করা হয়নি। আগে পরীক্ষার রুটিন সেট করুন।',
              lang,
            )}
          </div>
        )}
        {!rooms.length && mine.length > 0 && (
          <p style={{ color: 'var(--muted)', fontSize: 13 }}>
            {bi(
              'No rooms are set up, so the cards will print without a room and seat.',
              'কোনো কক্ষ সেটআপ করা নেই, তাই প্রবেশপত্রে কক্ষ ও আসন নম্বর ছাড়া প্রিন্ট হবে।',
              lang,
            )}
          </p>
        )}
        {problem && <div className="err">{problem}</div>}
        {busy && <p>{tr('Working…', lang)}</p>}

        <button onClick={() => window.print()} disabled={!students.length || !mine.length}>
          {bi(
            `Print ${students.length} card${students.length === 1 ? '' : 's'}`,
            `${fmtNum(students.length, lang)}টি প্রবেশপত্র প্রিন্ট করুন`,
            lang,
          )}
        </button>
      </div>

      {mine.length > 0 && students.map((s) => (
        <div className="card" key={s.studentId}>
          <div className="print-sheet" style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}>
            <div style={{
              border: '1px solid #000', borderRadius: 6, padding: '6mm',
            }}>
              <div style={{ textAlign: 'center', marginBottom: 10 }}>
                <div style={{ fontSize: 16, fontWeight: 700 }}>
                  {schoolNameFor(school?.instituteName, school?.instituteNameBn, lang) || tr('School', lang)}
                </div>
                {school?.eiin && <div style={{ fontSize: 11 }}>EIIN {fmtNum(school.eiin, lang)}</div>}
                <div style={{ fontWeight: 700, marginTop: 4 }}>
                  {bi('ADMIT CARD', 'প্রবেশপত্র', lang)}
                  {exam ? ` — ${lang === 'bn' ? trExamName(`${exam.examName} ${exam.examYear}`, lang) : `${exam.examName.toUpperCase()} ${exam.examYear}`}` : ''}
                </div>
              </div>

              <table style={{ width: '100%', fontSize: 13, marginBottom: 10 }}>
                <tbody>
                  <tr>
                    <td style={{ width: '18%', color: 'var(--muted)' }}>{tr('Name', lang)}</td>
                    <td style={{ width: '32%', fontWeight: 700 }}>{studentDisplayName(s, lang)}</td>
                    <td style={{ width: '18%', color: 'var(--muted)' }}>{tr('Class', lang)}</td>
                    <td>{trClassName(s.className, lang)} - {tr(s.section, lang)}</td>
                  </tr>
                  <tr>
                    <td style={{ color: 'var(--muted)' }}>{tr('Roll', lang)}</td>
                    <td style={{ fontWeight: 700 }}>{fmtNum(s.rollNo, lang)}</td>
                    <td style={{ color: 'var(--muted)' }}>{tr('Reg No', lang)}</td>
                    <td>{s.regNo ? fmtNum(s.regNo, lang) : '—'}</td>
                  </tr>
                  <tr>
                    <td style={{ color: 'var(--muted)' }}>{tr('Father', lang)}</td>
                    <td>{s.fatherName || '—'}</td>
                    <td style={{ color: 'var(--muted)' }}>{bi('Student no', 'শিক্ষার্থী আইডি', lang)}</td>
                    <td>{fmtNum(s.studentId, lang)}</td>
                  </tr>
                </tbody>
              </table>

              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid #000', textAlign: 'left' }}>
                    <th style={{ padding: '4px 3px' }}>{tr('Date', lang)}</th>
                    <th style={{ padding: '4px 3px' }}>{bi('Day', 'বার', lang)}</th>
                    <th style={{ padding: '4px 3px' }}>{tr('Subject', lang)}</th>
                    <th style={{ padding: '4px 3px' }}>{bi('Time', 'সময়', lang)}</th>
                    <th style={{ padding: '4px 3px' }}>{bi('Room', 'কক্ষ', lang)}</th>
                    <th style={{ padding: '4px 3px' }}>{bi('Seat', 'আসন', lang)}</th>
                  </tr>
                </thead>
                <tbody>
                  {mine.map((r) => {
                    const seat = seatOf(seatsByDate[r.date] ?? [], s.studentId);
                    const weekdayShort = new Date(`${r.date}T00:00:00Z`).toLocaleDateString('en-GB', {
                      weekday: 'short', timeZone: 'UTC',
                    });
                    return (
                      <tr key={r.subjectId} style={{ borderBottom: '1px solid var(--line)' }}>
                        <td style={{ padding: '4px 3px' }}>{fmtNum(r.date, lang)}</td>
                        <td style={{ padding: '4px 3px' }}>
                          {trDay(weekdayShort, lang)}
                        </td>
                        <td style={{ padding: '4px 3px' }}>{subjectDisplayName(r.subjectName, lang)}</td>
                        <td style={{ padding: '4px 3px' }}>{fmtNum(r.startTime, lang)}–{fmtNum(r.endTime, lang)}</td>
                        <td style={{ padding: '4px 3px' }}>{seat?.roomName ?? '—'}</td>
                        <td style={{ padding: '4px 3px' }}>{seat?.seatNo !== undefined ? fmtNum(seat.seatNo, lang) : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div style={{
                display: 'flex', justifyContent: 'space-between',
                alignItems: 'flex-end', marginTop: 34, fontSize: 11,
              }}>
                <div style={{ borderTop: '1px solid #000', paddingTop: 3, minWidth: 140 }}>
                  {bi('Student signature', 'শিক্ষার্থীর স্বাক্ষর', lang)}
                </div>
                <div style={{ borderTop: '1px solid #000', paddingTop: 3, minWidth: 140,
                              textAlign: 'right' }}>
                  {lang === 'bn' ? 'প্রধান শিক্ষক' : (school?.headTeacher ?? 'Head teacher')}
                </div>
              </div>
            </div>
          </div>
        </div>
      ))}

      {!busy && mine.length > 0 && students.length === 0 && (
        <div className="card">
          <p style={{ color: 'var(--muted)', margin: 0 }}>
            {bi(
              `No students in ${section?.displayName ?? 'this section'}.`,
              `${section ? trClassDisplay(section.displayName) : 'এই শাখায়'} এখনো কোনো শিক্ষার্থী নেই।`,
              lang,
            )}
          </p>
        </div>
      )}
    </div>
  );
}
