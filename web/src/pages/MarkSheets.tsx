import { Fragment, useEffect, useState } from 'react';
import { useAuth } from '../auth';
import { type ClassRow, type SchoolSettings, getSettings, listAllClasses } from '../data/admin';
import { visibleClassesFor } from '../data/classteacher';
import { examsForActiveSession, normalizeSessionYear } from '../data/session';
import {
  type Exam,
  type StudentResult,
  type Subject,
  type ResultRow,
  cohortForMarks,
  listExams,
  listSubjects,
  marksForExam,
  sheetFor,
} from '../data/exams';
import { gpaText } from '../data/grading';
import { type UnitLine, markSheet, partColumns, sheetTotal } from '../data/marksheet';
import { type StudentDetail, findStudents } from '../data/people';
import { bi, fmtMark, fmtNum, schoolAddressFor, schoolNameFor, studentDisplayName, subjectDisplayName, tr, trClassName, trExamName, trPart, useLang } from '../i18n';

/**
 * Every student's mark sheet for one exam, ready to print.
 *
 * Two shapes, because a school hands out two. The BRIEF sheet is what goes
 * home in a child's bag: one line per subject, the mark and the grade. The
 * DETAILED sheet is what the office keeps and what a teacher is asked to
 * justify: the same subjects with every part shown, CQ, MCQ and Practical
 * side by side, because that is where a disputed mark lives — and because a
 * part below its own pass mark fails the subject however high the total, which
 * is impossible to argue about if nobody can see the parts.
 *
 * One sheet per page. A section of forty prints in one go.
 */

type Shape = 'detailed' | 'brief';

export default function MarkSheets() {
  const lang = useLang();
  const { access } = useAuth();
  const [exams, setExams] = useState<Exam[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [school, setSchool] = useState<SchoolSettings | null>(null);

  const [examId, setExamId] = useState('');
  const [classId, setClassId] = useState('');
  const [shape, setShape] = useState<Shape>('detailed');
  const [only, setOnly] = useState('');          // a roll, to print one sheet

  const [marks, setMarks] = useState<ResultRow[]>([]);
  const [rows, setRows] = useState<StudentResult[]>([]);
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    Promise.all([listExams(), listSubjects(), listAllClasses(), getSettings()])
      .then(([e, s, c, settings]) => {
        const isCt = access.kind === 'staff' && access.role === 'CLASS_TEACHER';
        const scopedClasses = isCt
          ? visibleClassesFor(access, c.filter((x) => x.active !== false))
          : c;
        const scopedExams = examsForActiveSession(e, settings?.sessionLabel, String(new Date().getFullYear()));
        setExams(scopedExams);
        setSubjects(s);
        setClasses(scopedClasses);
        setSchool(settings);
        setExamId(scopedExams[0]?.examId ?? '');
        setClassId(scopedClasses[0]?.classId ?? '');
        if (isCt && scopedClasses.length === 0) {
          setProblem(bi('No class has been assigned to you yet. Ask an administrator to assign you in Classes.', 'আপনাকে এখনো কোনো শ্রেণি দেওয়া হয়নি। শ্রেণি ও শাখা থেকে অ্যাডমিনকে আপনাকে দায়িত্ব দিতে বলুন।', lang));
        }
      })
      .catch(() => setProblem(bi('Could not read the exams.', 'পরীক্ষার তালিকা লোড করা যায়নি।', lang)))
      .finally(() => setBusy(false));
  }, [access]);

  useEffect(() => {
    if (!examId || !classId) { setRows([]); return; }
    let live = true;
    setBusy(true);
    (async () => {
      try {
        const [roll, got] = await Promise.all([
          findStudents(classId, ''),
          marksForExam(examId, classId),
        ]);
        const classInfo = classes.find((c) => c.classId === classId);
        const cohort = classInfo ? await cohortForMarks(roll, got, classInfo) : roll;
        if (!live) return;
        setMarks(got);
        setRows(sheetFor(cohort, subjects, got, examId));
        setProblem('');
      } catch {
        if (live) setProblem(bi('Could not read that section.', 'ওই শাখার তথ্য লোড করা যায়নি।', lang));
      } finally {
        if (live) setBusy(false);
      }
    })();
    return () => { live = false; };
  }, [examId, classId, subjects, classes]);

  const trClassDisplay = (raw: string) => (raw.includes(' - ')
    ? raw.split(' - ').map((part, i) => (i === 0 ? trClassName(part, lang) : tr(part, lang))).join(' - ')
    : trClassName(raw, lang));

  const exam = exams.find((e) => e.examId === examId);
  const section = classes.find((c) => c.classId === classId);

  const wanted = only.trim()
    ? rows.filter((r) => String(r.student.rollNo) === only.trim())
    : rows;

  return (
    <div className="wrap">
      <div className="card no-print">
        <h1>{tr('Mark sheets', lang)}</h1>
        <h2>
          {bi('One per student, ready to print', 'প্রতি শিক্ষার্থীর জন্য একটি, প্রিন্টের জন্য প্রস্তুত', lang)}
          {exam ? ` · ${trExamName(`${exam.examName} ${exam.examYear}`, lang)}` : ''}
          {section ? ` · ${trClassDisplay(section.displayName)}` : ''}
        </h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="msx">{tr('Exam', lang)}</label>
            <select id="msx" value={examId} onChange={(e) => setExamId(e.target.value)}>
              {exams.map((e) => (
                <option key={e.examId} value={e.examId}>
                  {trExamName(`${e.examName} ${e.examYear}`, lang)}{e.published ? '' : bi(' (not published)', ' (অপ্রকাশিত)', lang)}
                </option>
              ))}
            </select>
          </div>
          {!busy && exams.length === 0 && (
            <div style={{ flex: '1 1 100%', fontSize: 13.5, color: 'var(--muted)' }}>
              {bi(
                `No exams found for session ${normalizeSessionYear(school?.sessionLabel, String(new Date().getFullYear()))}. Previous sessions are in Archive.`,
                `${fmtNum(normalizeSessionYear(school?.sessionLabel, String(new Date().getFullYear())), lang)} শিক্ষাবর্ষের কোনো পরীক্ষা পাওয়া যায়নি। পূর্ববর্তী শিক্ষাবর্ষ আর্কাইভে আছে।`,
                lang,
              )}
            </div>
          )}
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="mscl">{tr('Section', lang)}</label>
            <select id="mscl" value={classId} onChange={(e) => setClassId(e.target.value)}>
              {classes.map((c) => (
                <option key={c.classId} value={c.classId}>{trClassDisplay(c.displayName)}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '2 1 220px' }}>
            <label htmlFor="mssh">{bi('Sheet', 'শিট', lang)}</label>
            <select id="mssh" value={shape}
                    onChange={(e) => setShape(e.target.value as Shape)}>
              <option value="detailed">{bi('Detailed — every part, CQ, MCQ, Practical', 'বিস্তারিত — সব অংশ, সৃজনশীল, বহুনির্বাচনি, ব্যবহারিক', lang)}</option>
              <option value="brief">{bi('Brief — one line per subject', 'সংক্ষিপ্ত — প্রতি বিষয়ে এক লাইন', lang)}</option>
            </select>
          </div>
          <div style={{ flex: '0 1 130px' }}>
            <label htmlFor="msr">{bi('One roll only', 'শুধু একটি রোল', lang)}</label>
            <input id="msr" inputMode="numeric" placeholder={bi('all', 'সব', lang)} value={only}
                   onChange={(e) => setOnly(e.target.value.replace(/[^\d]/g, ''))} />
          </div>
        </div>

        <button onClick={() => window.print()} disabled={busy || !wanted.length}
                style={{ marginTop: 12 }}>
          {bi(
            `Print ${wanted.length} sheet${wanted.length === 1 ? '' : 's'}`,
            `${fmtNum(wanted.length, lang)}টি শিট প্রিন্ট করুন`,
            lang,
          )}
        </button>

        {exam && !exam.published && (
          <p style={{ color: 'var(--warn)', fontSize: 13, marginBottom: 0 }}>
            {bi(
              'This exam is not published, so these marks are not final and parents cannot see them yet.',
              'এই পরীক্ষা এখনো প্রকাশিত হয়নি, তাই এই নম্বর চূড়ান্ত নয় এবং অভিভাবকরা এখনো দেখতে পারবেন না।',
              lang,
            )}
          </p>
        )}
        {problem && <div className="err">{problem}</div>}
        {!busy && !wanted.length && (
          <div className="err">
            {only.trim()
              ? bi(`No roll ${only.trim()} in this section.`, `এই শাখায় ${fmtNum(only.trim(), lang)} রোল নেই।`, lang)
              : bi('No students here yet.', 'এখানে এখনো কোনো শিক্ষার্থী নেই।', lang)}
          </div>
        )}
      </div>

      {wanted.map((r) => (
        <Sheet
          key={r.student.studentId}
          shape={shape}
          student={r.student}
          result={r}
          exam={exam}
          school={school}
          lines={markSheet(subjects, r.student, marks.filter((m) => m.studentId === r.student.studentId))}
          outOf={rows.length}
        />
      ))}
    </div>
  );
}

function Sheet({
  shape, student, result, exam, school, lines, outOf,
}: {
  shape: Shape;
  student: StudentDetail;
  result: StudentResult;
  exam?: Exam;
  school: SchoolSettings | null;
  lines: UnitLine[];
  outOf: number;
}) {
  const lang = useLang();
  const columns = shape === 'detailed' ? partColumns(lines) : [];
  const total = sheetTotal(lines);
  const t = result.tabulation;

  const mark = (v: number | null, absent: boolean) =>
    (absent ? tr('Absent', lang) : fmtMark(v, lang));

  return (
    <div className="card print-page">
      <div className="print-sheet">
        <div style={{ textAlign: 'center', marginBottom: 12 }}>
          <div style={{ fontSize: 19, fontWeight: 700 }}>
            {schoolNameFor(school?.instituteName, school?.instituteNameBn, lang) || tr('School', lang)}
          </div>
          {(school?.address || school?.addressBn) && (
            <div style={{ fontSize: 12.5 }}>{schoolAddressFor(school?.address, school?.addressBn, lang)}</div>
          )}
          <div style={{ marginTop: 6, fontWeight: 600 }}>
            {bi('MARK SHEET', 'নম্বরপত্র', lang)} — {exam ? trExamName(`${exam.examName} ${exam.examYear}`, lang) : ''}
          </div>
        </div>

        <div style={{
          display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 14,
          borderTop: '1px solid var(--line)', borderBottom: '1px solid var(--line)',
          padding: '8px 0', marginBottom: 10,
        }}>
          <span><strong>{studentDisplayName(student, lang)}</strong></span>
          <span>{tr('Roll', lang)} {fmtNum(student.rollNo, lang)}</span>
          <span>{trClassName(student.className, lang)} - {tr(student.section, lang)}</span>
          {student.groupName && <span>{tr(student.groupName, lang)}</span>}
          {student.regNo && <span>{tr('Reg No', lang)} {fmtNum(student.regNo, lang)}</span>}
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
          <thead>
            <tr style={{ borderBottom: '1.5px solid var(--line)', textAlign: 'left' }}>
              <th style={{ padding: '5px 4px' }}>{tr('Subject', lang)}</th>
              {columns.map((c) => (
                <th key={c} style={{ padding: '5px 4px', textAlign: 'right' }}>
                  {lang === 'bn' ? trPart(c, lang) : (c === 'PRACTICAL' ? 'Prac.' : c === 'WRITTEN' ? 'Written' : c)}
                </th>
              ))}
              <th style={{ padding: '5px 4px', textAlign: 'right' }}>{bi('Marks', 'প্রাপ্ত নম্বর', lang)}</th>
              <th style={{ padding: '5px 4px', textAlign: 'right' }}>{bi('Out of', 'পূর্ণমান', lang)}</th>
              <th style={{ padding: '5px 4px', textAlign: 'right' }}>{bi('Point', 'পয়েন্ট', lang)}</th>
              <th style={{ padding: '5px 4px', textAlign: 'center' }}>{tr('Grade', lang)}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((u) => {
              const split = shape === 'detailed' && u.papers.length > 1;
              const notSat = u.isOptional && u.marks === null && !u.absent;
              return (
                <Fragment key={u.unitId}>
                  {shape === 'detailed' && u.papers.map((p) => (
                    <tr key={p.subjectId} style={{ borderBottom: '1px solid var(--line-soft)' }}>
                      <td style={{
                        padding: '5px 4px', paddingLeft: split ? 14 : 4,
                        color: notSat ? 'var(--muted)' : undefined,
                      }}>
                        {subjectDisplayName(p.subjectName, lang)}{notSat ? ` — ${bi('4th subject, not sat', '৪র্থ বিষয় (নেয়নি)', lang)}` : ''}
                      </td>
                      {columns.map((c) => (
                        <td key={c} style={{
                          padding: '5px 4px', textAlign: 'right',
                          fontVariantNumeric: 'tabular-nums',
                          color: u.failedParts.includes(c) ? 'var(--bad)' : undefined,
                        }}>
                          {c in p.parts ? mark(p.parts[c], p.absent) : ''}
                        </td>
                      ))}
                      <td style={{ padding: '5px 4px', textAlign: 'right' }}>
                        {mark(p.marks, p.absent)}
                      </td>
                      <td style={{ padding: '5px 4px', textAlign: 'right', color: 'var(--muted)' }}>
                        {notSat ? '—' : fmtNum(p.fullMarks, lang)}
                      </td>
                      {!split && (
                        <>
                          <td style={{ padding: '5px 4px', textAlign: 'right' }}>
                            {u.letter === '-' ? '—' : fmtNum(u.point.toFixed(2), lang)}
                          </td>
                          <td style={{
                            padding: '5px 4px', textAlign: 'center', fontWeight: 700,
                            color: u.letter === 'F' ? 'var(--bad)' : undefined,
                          }}>
                            {u.letter}
                          </td>
                        </>
                      )}
                      {split && <><td /><td /></>}
                    </tr>
                  ))}

                  {(shape === 'brief' || split) && (
                    <tr key={`${u.unitId}-unit`} style={{
                      borderBottom: '1px solid var(--line)',
                      fontWeight: split ? 600 : undefined,
                    }}>
                      <td style={{ padding: '5px 4px', color: notSat ? 'var(--muted)' : undefined }}>
                        {subjectDisplayName(u.unitName, lang)}
                        {notSat ? ` — ${bi('4th subject, not sat', '৪র্থ বিষয় (নেয়নি)', lang)}` : u.isOptional ? ` (${bi('optional', 'ঐচ্ছিক', lang)})` : ''}
                      </td>
                      {columns.map((c) => <td key={c} />)}
                      <td style={{
                        padding: '5px 4px', textAlign: 'right',
                        fontVariantNumeric: 'tabular-nums',
                        color: u.marks === null && u.soFar !== null ? 'var(--muted)' : undefined,
                      }}>
                        {u.absent ? tr('Absent', lang)
                          : u.marks !== null ? fmtMark(u.marks, lang)
                            : u.soFar !== null ? `(${fmtMark(u.soFar, lang)})` : '—'}
                      </td>
                      <td style={{ padding: '5px 4px', textAlign: 'right', color: 'var(--muted)' }}>
                        {notSat ? '—' : fmtNum(u.fullMarks, lang)}
                      </td>
                      <td style={{ padding: '5px 4px', textAlign: 'right' }}>
                        {u.letter === '-' ? '—' : fmtNum(u.point.toFixed(2), lang)}
                      </td>
                      <td style={{
                        padding: '5px 4px', textAlign: 'center', fontWeight: 700,
                        color: u.letter === 'F' ? 'var(--bad)' : undefined,
                      }}>
                        {u.letter}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr style={{ borderTop: '1.5px solid var(--line)', fontWeight: 700 }}>
              <td style={{ padding: '6px 4px' }}>{tr('Total', lang)}</td>
              {columns.map((c) => <td key={c} />)}
              <td style={{ padding: '6px 4px', textAlign: 'right' }}>
                {fmtMark(total.obtained, lang)}
              </td>
              <td style={{ padding: '6px 4px', textAlign: 'right' }}>{fmtNum(total.outOf, lang)}</td>
              <td style={{ padding: '6px 4px', textAlign: 'right' }}>{fmtNum(gpaText(t.gpa), lang, '')}</td>
              <td style={{ padding: '6px 4px', textAlign: 'center' }}>{t.letter}</td>
            </tr>
          </tfoot>
        </table>

        <div style={{ display: 'flex', gap: 22, flexWrap: 'wrap', marginTop: 10, fontSize: 13.5 }}>
          <span>{tr('GPA', lang)} <strong>{fmtNum(gpaText(t.gpa), lang, '')}</strong></span>
          <span>{tr('Grade', lang)} <strong>{t.letter}</strong></span>
          {result.position !== null && (
            <span>
              {tr('Position', lang)} <strong>{fmtNum(result.position, lang)}</strong>{' '}
              {bi(`of ${outOf}`, `(${fmtNum(outOf, lang)} জনের মধ্যে)`, lang)}
            </span>
          )}
          {t.failed.length > 0 && (
            <span style={{ color: 'var(--bad)' }}>
              {tr('Failed', lang)} {t.failed.map((f) => subjectDisplayName(f, lang)).join(', ')}
            </span>
          )}
          {t.incomplete && (
            <span style={{ color: 'var(--muted)' }}>
              {bi('marks not all in — no GPA until they are', 'সব নম্বর এখনো আসেনি — সব না এলে জিপিএ হবে না', lang)}
            </span>
          )}
        </div>

        {lines.some((u) => u.failedParts.length > 0) && (
          <p style={{ color: 'var(--bad)', fontSize: 12.5, margin: '8px 0 0' }}>
            {bi(
              `${lines.filter((u) => u.failedParts.length)
                .map((u) => `${u.unitName}: ${u.failedParts.join(' and ')} below the pass mark`)
                .join(' · ')} — the subject is F however high the total.`,
              `${lines.filter((u) => u.failedParts.length)
                .map((u) => `${subjectDisplayName(u.unitName, lang)}: ${u.failedParts.map((part) => trPart(part, lang)).join(' ও ')} পাস নম্বরের নিচে`)
                .join(' · ')} — মোট নম্বর যতই হোক, বিষয়টিতে F।`,
              lang,
            )}
          </p>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 38 }}>
          <div style={{ borderTop: '1px solid #000', paddingTop: 4, fontSize: 12.5 }}>
            {bi('Class Teacher', 'শ্রেণি শিক্ষক', lang)}
          </div>
          <div style={{ borderTop: '1px solid #000', paddingTop: 4, fontSize: 12.5 }}>
            {bi('Head Teacher', 'প্রধান শিক্ষক', lang)}
          </div>
        </div>
      </div>
    </div>
  );
}
