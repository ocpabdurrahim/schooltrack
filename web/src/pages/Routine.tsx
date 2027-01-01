import { useEffect, useState } from 'react';
import { type SchoolSettings, getSettings } from '../data/admin';
import { type SchoolClass, listClasses } from '../data/attendance';
import { type Exam, type Subject, listExams, listSubjects, subjectsForClass } from '../data/exams';
import {
  type Room,
  type RoutineEntry,
  dropPaper,
  getRoutine,
  listRooms,
  roomIdFor,
  saveRoom,
  setPaper,
  sortRoutine,
} from '../data/examops';
import {
  bi,
  fmtNum,
  schoolNameFor,
  subjectDisplayName,
  tr,
  trClassName,
  trDay,
  trExamName,
  useLang,
} from '../i18n';

/** The exam timetable, and the rooms the seat plan will use. APEX p39 and p41. */
export default function Routine() {
  const lang = useLang();
  const [exams, setExams] = useState<Exam[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [school, setSchool] = useState<SchoolSettings | null>(null);

  const [examId, setExamId] = useState('');
  const [routine, setRoutine] = useState<RoutineEntry[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);

  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [date, setDate] = useState('');
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('13:00');

  const [roomName, setRoomName] = useState('');
  const [capacity, setCapacity] = useState(30);
  const [columns, setColumns] = useState(2);

  const [busy, setBusy] = useState(true);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');

  useEffect(() => {
    Promise.all([listExams(), listSubjects(), listClasses(), listRooms(), getSettings()])
      .then(([e, s, c, r, set]) => {
        setExams(e); setSubjects(s); setClasses(c); setRooms(r); setSchool(set);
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

  const exam = exams.find((e) => e.examId === examId);
  const section = classes.find((c) => c.classId === classId);
  const className = section?.displayName.split(' - ')[0] ?? '';
  const classSubjects = className ? subjectsForClass(subjects, className) : subjects;

  useEffect(() => {
    if (classSubjects.length && !classSubjects.some((s) => s.subjectId === subjectId)) {
      setSubjectId(classSubjects[0].subjectId);
    }
  }, [classId, subjects]);

  async function addEntry() {
    const subject = classSubjects.find((s) => s.subjectId === subjectId);
    if (!subject || !date) { setProblem(bi('Pick a subject and a date.', 'একটি বিষয় এবং তারিখ নির্বাচন করুন।', lang)); return; }
    setBusy(true); setProblem(''); setNote('');
    try {
      // the transaction re-reads and merges, so a second quick click cannot
      // overwrite the paper the first one just set
      setRoutine(await setPaper(examId, {
        classId, subjectId, subjectName: subject.subjectName,
        date, startTime, endTime,
      }));
      setNote(bi(`${subject.subjectName} set for ${date}.`, `${subjectDisplayName(subject, lang)} ${fmtNum(date, lang)} তারিখে নির্ধারিত হয়েছে।`, lang));
    } catch {
      setProblem(bi('That was refused. Only an administrator may set the routine.', 'অনুমতি নেই। শুধু অ্যাডমিন পরীক্ষার রুটিন সেট করতে পারেন।', lang));
    }
    setBusy(false);
  }

  async function removeEntry(entry: RoutineEntry) {
    setBusy(true);
    try {
      setRoutine(await dropPaper(examId, entry.classId, entry.subjectId));
    } catch {
      setProblem(bi('That change was refused.', 'পরিবর্তনটি অনুমোদিত হয়নি।', lang));
    }
    setBusy(false);
  }

  async function addRoom() {
    if (!roomName.trim()) { setProblem(bi('A room needs a name.', 'কক্ষের নাম লিখুন।', lang)); return; }
    setBusy(true); setProblem('');
    try {
      setRooms(await saveRoom({
        roomId: roomIdFor(roomName), roomName: roomName.trim(), capacity, columns,
      }));
      setRoomName('');
    } catch {
      setProblem(bi('That was refused. Only an administrator may change the rooms.', 'অনুমতি নেই। শুধু অ্যাডমিন কক্ষ পরিবর্তন করতে পারেন।', lang));
    }
    setBusy(false);
  }

  const forClass = sortRoutine(routine.filter((r) => r.classId === classId));
  const trClassDisplay = (raw: string) => (raw.includes(' - ')
    ? raw.split(' - ').map((p, i) => (i === 0 ? trClassName(p, lang) : tr(p, lang))).join(' - ')
    : trClassName(raw, lang));

  return (
    <div className="wrap">
      <div className="card no-print">
        <h1>{tr('Exam routine', lang)}</h1>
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
        {problem && <div className="err">{problem}</div>}
        {note && <div style={{ color: 'var(--accent)', fontSize: 14 }}>{note}</div>}
      </div>

      <div className="card no-print">
        <h2>{bi('Set a paper', 'বিষয়ের তারিখ ও সময় সেট করুন', lang)}</h2>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 180px' }}>
            <label htmlFor="su">{tr('Subject', lang)}</label>
            <select id="su" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
              {classSubjects.map((s) => (
                <option key={s.subjectId} value={s.subjectId}>{subjectDisplayName(s, lang)}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="dt">{tr('Date', lang)}</label>
            <input id="dt" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div style={{ flex: '1 1 110px' }}>
            <label htmlFor="st">{bi('From', 'শুরু', lang)}</label>
            <input id="st" type="time" value={startTime}
                   onChange={(e) => setStartTime(e.target.value)} />
          </div>
          <div style={{ flex: '1 1 110px' }}>
            <label htmlFor="et">{bi('To', 'শেষ', lang)}</label>
            <input id="et" type="time" value={endTime}
                   onChange={(e) => setEndTime(e.target.value)} />
          </div>
        </div>
        <button onClick={addEntry} disabled={busy || !classSubjects.length}>{bi('Set paper', 'রুটিনে যোগ করুন', lang)}</button>
        {classSubjects.length === 0 ? (
          <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 0 }}>
            {bi(
              `${className || 'This section'} sits no subjects yet. Tick it on the subjects under Exams first — otherwise there is nothing to timetable.`,
              `${className ? trClassName(className, lang) : 'এই শাখায়'} এখনো কোনো বিষয় নির্ধারিত হয়নি। আগে ‘পরীক্ষা ও বিষয় সেটআপ’ থেকে বিষয় যোগ করুন।`,
              lang,
            )}
          </p>
        ) : (
          <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 0 }}>
            {bi(
              'Setting a subject again moves it rather than adding a second sitting.',
              'একই বিষয় পুনরায় সেট করলে নতুন সারি যোগ না হয়ে আগের তারিখ ও সময় হালনাগাদ হবে।',
              lang,
            )}
          </p>
        )}
      </div>

      <div className="card">
        <div className="print-sheet">
          <div style={{ textAlign: 'center', marginBottom: 14 }}>
            <div style={{ fontSize: 18, fontWeight: 700 }}>
              {schoolNameFor(school?.instituteName, school?.instituteNameBn, lang) || tr('School', lang)}
            </div>
            <div style={{ fontWeight: 600 }}>
              {bi('EXAM ROUTINE', 'পরীক্ষার রুটিন', lang)}
              {exam ? ` — ${lang === 'bn' ? trExamName(`${exam.examName} ${exam.examYear}`, lang) : `${exam.examName.toUpperCase()} ${exam.examYear}`}` : ''}
            </div>
            <div style={{ fontSize: 13 }}>{section ? trClassDisplay(section.displayName) : ''}</div>
          </div>

          {forClass.length === 0 && (
            <p style={{ color: 'var(--muted)', margin: 0 }}>
              {bi('No papers set for this section yet.', 'এই শাখার জন্য এখনো কোনো পরীক্ষার রুটিন সেট করা হয়নি।', lang)}
            </p>
          )}

          {forClass.length > 0 && (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
              <thead>
                <tr style={{ borderBottom: '2px solid var(--line)', textAlign: 'left' }}>
                  <th style={{ padding: '6px 4px' }}>{tr('Date', lang)}</th>
                  <th style={{ padding: '6px 4px' }}>{bi('Day', 'বার', lang)}</th>
                  <th style={{ padding: '6px 4px' }}>{tr('Subject', lang)}</th>
                  <th style={{ padding: '6px 4px' }}>{bi('Time', 'সময়', lang)}</th>
                  <th style={{ padding: '6px 4px' }} className="no-print" />
                </tr>
              </thead>
              <tbody>
                {forClass.map((r) => {
                  const weekdayLong = new Date(`${r.date}T00:00:00Z`).toLocaleDateString('en-GB', {
                    weekday: 'long', timeZone: 'UTC',
                  });
                  return (
                    <tr key={r.subjectId} style={{ borderBottom: '1px solid var(--line)' }}>
                      <td style={{ padding: '6px 4px' }}>{fmtNum(r.date, lang)}</td>
                      <td style={{ padding: '6px 4px' }}>
                        {trDay(weekdayLong, lang)}
                      </td>
                      <td style={{ padding: '6px 4px' }}>{subjectDisplayName(r.subjectName, lang)}</td>
                      <td style={{ padding: '6px 4px' }}>{fmtNum(r.startTime, lang)} – {fmtNum(r.endTime, lang)}</td>
                      <td style={{ padding: '6px 4px' }} className="no-print">
                        <button className="link" onClick={() => removeEntry(r)}>{tr('remove', lang)}</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {forClass.length > 0 && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 48 }}>
              <div style={{ borderTop: '1px solid #000', paddingTop: 4, fontSize: 13 }}>
                {lang === 'bn' ? 'প্রধান শিক্ষক' : (school?.headTeacher ?? 'Head teacher')}
              </div>
            </div>
          )}
        </div>
        <button className="no-print" onClick={() => window.print()}
                disabled={!forClass.length}>{bi('Print routine', 'রুটিন প্রিন্ট করুন', lang)}</button>
      </div>

      <div className="card no-print">
        <h2>{bi('Rooms', 'পরীক্ষার কক্ষসমূহ', lang)}</h2>
        {rooms.map((r) => (
          <div className="row" key={r.roomId}>
            <span style={{ color: 'var(--ink)' }}>{r.roomName}</span>
            <span>{fmtNum(r.capacity, lang)} {bi('seats', 'আসন', lang)} · {fmtNum(r.columns, lang)} {bi('across', 'সারি পাশাপাশি', lang)}</span>
          </div>
        ))}
        {rooms.length === 0 && (
          <p style={{ color: 'var(--muted)', margin: 0 }}>
            {bi('No rooms yet — the seat plan needs at least one.', 'এখনো কোনো কক্ষ নেই — আসন বিন্যাসের জন্য কমপক্ষে একটি কক্ষ প্রয়োজন।', lang)}
          </p>
        )}

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 180px' }}>
            <label htmlFor="rn">{bi('Room', 'কক্ষের নাম', lang)}</label>
            <input id="rn" placeholder={bi('Room 101', 'কক্ষ ১০১', lang)} value={roomName}
                   onChange={(e) => setRoomName(e.target.value)} />
          </div>
          <div style={{ flex: '1 1 110px' }}>
            <label htmlFor="cap">{bi('Seats', 'মোট আসন', lang)}</label>
            <input id="cap" type="number" value={capacity}
                   onChange={(e) => setCapacity(Number(e.target.value))} />
          </div>
          <div style={{ flex: '1 1 110px' }}>
            <label htmlFor="col">{bi('Across', 'পাশাপাশি কলাম', lang)}</label>
            <input id="col" type="number" value={columns}
                   onChange={(e) => setColumns(Number(e.target.value))} />
          </div>
        </div>
        <button onClick={addRoom} disabled={busy}>{bi('Save room', 'কক্ষ সংরক্ষণ করুন', lang)}</button>
      </div>
    </div>
  );
}
