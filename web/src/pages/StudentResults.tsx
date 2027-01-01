import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth';
import { type ClassRow, type SchoolSettings, getSettings, listAllClasses } from '../data/admin';
import {
  type SatExam,
  listExams,
  listSubjects,
  resultLines,
  resultsForStudent,
} from '../data/exams';
import { MAX_GPA, gpaText } from '../data/grading';
import { sittingName } from '../data/sitting';
import { type StudentDetail, getStudent } from '../data/people';
import {
  bi,
  fmtMark,
  fmtNum,
  schoolNameFor,
  studentDisplayName,
  subjectDisplayName,
  tr,
  trClassName,
  trExamName,
  useLang,
} from '../i18n';

/**
 * Every exam a child has sat, in one place — the results report a parent opens.
 *
 * A PARENT SEES PUBLISHED EXAMS ONLY, the same rule the student page follows:
 * a result still being entered is a number that is going to move, and a parent
 * reading it has no way of knowing that. Staff see everything, marked as such.
 *
 * Progress runs oldest first, because that is the direction a parent reads it.
 * The per-subject marks are here too, so the common question — "where did she
 * lose it?" — is answered without opening four separate report cards.
 */
export default function StudentResults() {
  const lang = useLang();
  const { studentId = '' } = useParams();
  const { access } = useAuth();
  const guardian = access.kind === 'guardian';
  const mine = !guardian || access.studentIds.includes(studentId);

  const [student, setStudent] = useState<StudentDetail | null>(null);
  const [school, setSchool] = useState<SchoolSettings | null>(null);
  const [results, setResults] = useState<SatExam[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'forbidden' | 'error'>('loading');

  useEffect(() => {
    if (!mine) { setState('forbidden'); return; }
    (async () => {
      try {
        const [s, settings] = await Promise.all([getStudent(studentId), getSettings()]);
        if (!s) { setState('missing'); return; }
        setStudent(s);
        setSchool(settings);

        // listAllClasses, not the active ones: a class that was moved up is
        // archived, and its name is exactly what an older result needs.
        const [exams, subjects, cls] = await Promise.all([
          listExams(), listSubjects(), listAllClasses().catch(() => []),
        ]);
        setClasses(cls);
        const all = await resultsForStudent(s, exams, subjects, cls);
        setResults(guardian ? all.filter((r) => r.exam.published) : all);
        setState('ready');
      } catch {
        setState('error');
      }
    })();
  }, [studentId, mine, guardian]);

  if (state === 'forbidden') {
    return (
      <div className="wrap">
        <div className="card">
          <h1>{bi('Not your student', 'আপনার শিক্ষার্থী নয়', lang)}</h1>
          <p className="panel-note">
            {bi(
              'This account may only see the children listed against it. If that is wrong, the school has to add them.',
              'এই অ্যাকাউন্টে শুধু এর সঙ্গে যুক্ত শিশুদেরই দেখা যাবে। তা ভুল হলে বিদ্যালয়কে তাদের যোগ করতে হবে।',
              lang,
            )}
          </p>
        </div>
      </div>
    );
  }
  if (state === 'loading') return <div className="wrap"><div className="card">{tr('Loading…', lang)}</div></div>;
  if (state === 'missing') return <div className="wrap"><div className="card">{bi('No such student.', 'এমন কোনো শিক্ষার্থী নেই।', lang)}</div></div>;
  if (state === 'error') return <div className="wrap"><div className="card err">{bi('Could not read those results.', 'ফলাফল পড়া যায়নি।', lang)}</div></div>;

  const lines = resultLines(results);
  const byExam = new Map(results.map((r) => [r.exam.examId, r.tabulation]));

  /**
   * Where each exam was sat, named.
   *
   * The student's current class is the fallback and nothing more: it is used
   * only for marks that never recorded a class, which is data stored before
   * the field existed.
   */
  const now = `${student?.className ?? ''} - ${student?.section ?? ''}`;
  const satName = (line: typeof lines[number]) => sittingName(line.sat, classes, now);
  const satRoll = (line: typeof lines[number]) => line.sat?.rollNo ?? student?.rollNo ?? null;

  /**
   * One class for the heading, but only when every exam agrees on it.
   *
   * A report that lists three years cannot have one true class at the top
   * once a student has been moved up, so after that it names none and lets
   * the column do the work.
   */
  const everywhere = new Set(lines.map((l) => `${satName(l)}\u0000${satRoll(l)}`));
  const oneClass = everywhere.size === 1 ? lines[0] : null;

  return (
    <div className="wrap">
      <div className="card no-print">
        <h1>{bi('Results report', 'ফলাফল প্রতিবেদন', lang)}</h1>
        <h2>
          {/* "now in", because the sheet below is headed with the class each
              exam was SAT in, and the two differ once a student is moved up.
              Unlabelled, the difference reads as one of them being wrong. */}
          {studentDisplayName(student, lang)} · {bi('now in', 'বর্তমানে', lang)}{' '}
          {trClassName(student?.className ?? '', lang)} - {student?.section}
          {' · '}{tr('Roll', lang)} {fmtNum(student?.rollNo, lang)}
        </h2>
        <button onClick={() => window.print()}>{tr('Print', lang)}</button>
        <Link to={`/students/${studentId}`} style={{ marginLeft: 14, fontSize: 14 }}>
          {bi('Back to the student', 'শিক্ষার্থীর পেজে ফিরে যান', lang)}
        </Link>
      </div>

      {lines.length === 0 && (
        <div className="card">
          <h2>{bi('Nothing published yet', 'এখনো কিছু প্রকাশিত হয়নি', lang)}</h2>
          <p className="panel-note" style={{ lineHeight: 1.55 }}>
            {guardian
              ? bi(
                  'No exam results have been published for this student yet. They appear here as soon as the school publishes each exam.',
                  'এই শিক্ষার্থীর কোনো পরীক্ষার ফলাফল এখনো প্রকাশিত হয়নি। বিদ্যালয় প্রতিটি পরীক্ষার ফলাফল প্রকাশ করলেই তা এখানে দেখা যাবে।',
                  lang,
                )
              : bi(
                  'This student has no marks entered for any exam yet.',
                  'এই শিক্ষার্থীর এখনো কোনো পরীক্ষায় নম্বর এন্ট্রি করা হয়নি।',
                  lang,
                )}
          </p>
        </div>
      )}

      {lines.length > 0 && (
        <div className="card print-sheet">
          <div style={{ textAlign: 'center', marginBottom: 14 }}>
            <strong style={{ fontSize: 17 }}>
              {schoolNameFor(school?.instituteName ?? 'SchoolTrack', school?.instituteNameBn, lang)}
            </strong>
            <div style={{ fontSize: 14, color: 'var(--muted)' }}>{bi('RESULTS', 'ফলাফল', lang)}</div>
            <div style={{ fontSize: 14, marginTop: 6 }}>
              {studentDisplayName(student, lang)}
              {/* The class is named here ONLY when every exam on the sheet was
                  sat in it. A student who has been moved up has results from
                  two classes, and one heading would have to lie about one of
                  them — the Class column below says it per exam instead. */}
              {oneClass && satName(oneClass) && <> · {trClassName(satName(oneClass), lang)}</>}
              {oneClass && satRoll(oneClass) !== null && <> · {tr('Roll', lang)} {fmtNum(satRoll(oneClass), lang)}</>}
              {school?.sessionLabel && <> · {tr('Session', lang)} {fmtNum(school.sessionLabel, lang)}</>}
            </div>
          </div>

          <table className="sheet">
            <thead>
              <tr>
                <th style={{ textAlign: 'left' }}>{tr('Exam', lang)}</th>
                {!oneClass && <th style={{ textAlign: 'left' }}>{tr('Class', lang)}</th>}
                <th>{bi('Marks', 'প্রাপ্ত নম্বর', lang)}</th>
                <th>%</th>
                <th>{tr('GPA', lang)}</th>
                <th>{tr('Grade', lang)}</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.examId}>
                  <td style={{ textAlign: 'left' }}>
                    {trExamName(`${line.examName} ${line.examYear}`, lang)}
                    {!line.published && <span className="pill none" style={{ marginLeft: 8 }}>{tr('Not Published', lang)}</span>}
                  </td>
                  {!oneClass && (
                    <td style={{ textAlign: 'left' }}>
                      {satName(line) ? trClassName(satName(line), lang) : <span style={{ color: 'var(--muted)' }}>—</span>}
                      {satRoll(line) !== null && (
                        <span style={{ color: 'var(--muted)' }}> · {tr('Roll', lang)} {fmtNum(satRoll(line), lang)}</span>
                      )}
                    </td>
                  )}
                  <td>{line.obtained === null ? '—' : `${fmtMark(line.obtained, lang)} / ${fmtNum(line.outOf, lang)}`}</td>
                  <td>{line.percent === null ? '—' : `${fmtNum(line.percent, lang)}%`}</td>
                  <td><strong>{fmtNum(gpaText(line.gpa), lang)}</strong></td>
                  <td className={line.letter === 'F' ? 'poor' : 'good'}><strong>{line.letter}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>

          {lines.length > 1 && (
            <>
              <h2 style={{ marginTop: 20 }}>
                {lines.every((l) => l.sortOrder > 0) ? bi('Progress', 'অগ্রগতি', lang) : bi('GPA by exam', 'পরীক্ষাভিত্তিক জিপিএ', lang)}
              </h2>
              <div className="bars" style={{ height: 110 }}>
                {lines.map((line) => (
                  <div className="bar-col" key={line.examId} title={`${trExamName(line.examName, lang)} ${fmtNum(line.examYear, lang)}`}>
                    <span className="bar-pct">{fmtNum(gpaText(line.gpa), lang)}</span>
                    <div
                      className={`bar${line.letter === 'F' ? ' none' : ''}`}
                      style={{ height: `${Math.max(4, ((line.gpa ?? 0) / MAX_GPA) * 100)}%` }}
                    />
                    <span className="bar-cap">
                      <b>{trExamName(line.examName, lang).slice(0, 8)}</b>{fmtNum(line.examYear, lang)}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}

          {lines.map((line) => {
            const tabulation = byExam.get(line.examId);
            if (!tabulation) return null;
            return (
              <div key={line.examId} style={{ marginTop: 22 }}>
                <h2>
                  {trExamName(`${line.examName} ${line.examYear}`, lang)}
                  {' · '}
                  <span className={line.letter === 'F' ? 'poor' : 'good'}>
                    {tr('GPA', lang)} {fmtNum(gpaText(line.gpa), lang)} ({line.letter})
                  </span>
                </h2>
                <table className="sheet">
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'left' }}>{tr('Subject', lang)}</th>
                      <th>{bi('Marks', 'প্রাপ্ত নম্বর', lang)}</th>
                      <th>{bi('Out of', 'পূর্ণমান', lang)}</th>
                      <th>{tr('Grade', lang)}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tabulation.subjects.map((s) => (
                      <tr key={s.subjectId}>
                        <td style={{ textAlign: 'left' }}>
                          {subjectDisplayName(s.subjectName, lang)}
                          {s.isOptional && <span className="pill" style={{ marginLeft: 8 }}>{bi('optional', 'ঐচ্ছিক', lang)}</span>}
                        </td>
                        <td>{s.absent ? tr('Absent', lang) : fmtMark(s.marks, lang)}</td>
                        <td>{fmtNum(s.fullMarks, lang)}</td>
                        <td className={s.letter === 'F' ? 'poor' : undefined}>{s.letter}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {line.failed.length > 0 && (
                  <p className="panel-note" style={{ color: 'var(--bad)', marginTop: 8 }}>
                    {tr('Failed', lang)}: {line.failed.map((f) => subjectDisplayName(f, lang)).join(', ')}
                  </p>
                )}
                <p className="panel-note no-print" style={{ marginTop: 8 }}>
                  <Link to={`/report/${line.examId}/${studentId}`}>{bi('Full progress report →', 'পূর্ণাঙ্গ প্রগতিপত্র →', lang)}</Link>
                </p>
              </div>
            );
          })}

          <p className="panel-note" style={{ marginTop: 20, lineHeight: 1.55 }}>
            {bi(
              "How the grade is worked out: one F in a compulsory subject fails the exam whatever the other marks are, and the optional subject only ever helps — points above 2.00 are added, and failing it costs nothing. A total is shown only once every subject's mark is in, so a part-entered exam cannot read as a poor one.",
              'গ্রেড যেভাবে হিসাব করা হয়: আবশ্যিক বিষয়ে একটি F পেলেই অন্য বিষয়ে যত নম্বরই থাকুক, পরীক্ষায় অকৃতকার্য ধরা হয়; আর ঐচ্ছিক বিষয় শুধু উপকারই করে — ২.০০-এর বেশি পয়েন্ট যোগ হয়, আর এতে অকৃতকার্য হলে কোনো ক্ষতি হয় না। সব বিষয়ের নম্বর এন্ট্রি হলেই কেবল মোট নম্বর দেখানো হয়, যাতে আংশিক এন্ট্রি করা পরীক্ষাকে খারাপ ফল বলে মনে না হয়।',
              lang,
            )}
          </p>
        </div>
      )}
    </div>
  );
}
