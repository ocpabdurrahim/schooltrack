import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { type SchoolClass, listClasses } from '../data/attendance';
import { useAuth } from '../auth';
import { classesFor, subjectsFor } from '../data/teaching';
import { type SchoolSettings, getSettings } from '../data/admin';
import {
  type Exam,
  type ResultRow,
  type Subject,
  listExams,
  listSubjects,
  marksForExam,
  sitsSubject,
  subjectsForClass,
} from '../data/exams';
import {
  type FormColumn,
  type FormPage,
  formColumns,
  formEntered,
  markFormPages,
} from '../data/markform';
import type { TemplateStudent } from '../data/marktemplate';
import { type StudentDetail, findStudents } from '../data/people';
import {
  bi,
  fmtMark,
  fmtNum,
  schoolNameFor,
  subjectDisplayName,
  tr,
  trClassName,
  trExamName,
  trPart,
  useLang,
} from '../i18n';

/**
 * The school's own paper mark form, filled in and ready to print.
 *
 * The office writes marks on a pre-printed pad — three blocks of thirty-three
 * rolls across one sheet — and then someone types them in. This prints the
 * same sheet back out with the typed marks in it, so the two can be filed
 * together or read side by side when a mark is questioned.
 *
 * It PRINTS and is never read back. Correcting a mark is still the job of the
 * spreadsheet on the Enter marks page, which the app's own reader understands.
 * markform.ts says why, and has the test that proves what this layout would
 * cost if anyone ever uploaded it.
 *
 * Opened with ?exam=&class=&subject= from the Enter marks page, or on its own
 * from the menu, where the three pickers start empty and the exam and class
 * fall back to the first of each.
 */
export default function MarkForms() {
  const lang = useLang();
  const { access } = useAuth();
  const [params] = useSearchParams();

  const [exams, setExams] = useState<Exam[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [school, setSchool] = useState<SchoolSettings | null>(null);

  const [examId, setExamId] = useState(params.get('exam') ?? '');
  const [classId, setClassId] = useState(params.get('class') ?? '');
  /** '' means every subject this class sits, one sheet each. */
  const [subjectId, setSubjectId] = useState(params.get('subject') ?? '');

  const [students, setStudents] = useState<StudentDetail[]>([]);
  const [marks, setMarks] = useState<ResultRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    (async () => {
      const [e, s, c, set] = await Promise.all([
        listExams(), listSubjects(), listClasses(), getSettings(),
      ]);
      setExams(e);
      setSubjects(s);
      setClasses(c);
      setSchool(set);
      // Only fall back when the link did not say; a link that names a class
      // must not be overruled by whichever class happens to sort first.
      setExamId((was) => was || e[0]?.examId || '');
      // Their OWN first section, not the school's.
      setClassId((was) => was || classesFor(access, c)[0]?.classId || '');
    })().catch((err) => setProblem(bi(String(err?.message ?? err), 'তথ্য লোড করা যায়নি। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।', lang)));
  }, []);

  useEffect(() => {
    if (!classId || !examId) return;
    setBusy(true);
    setProblem('');
    (async () => {
      const [who, got] = await Promise.all([
        findStudents(classId, ''),
        marksForExam(examId, classId),
      ]);
      setStudents(who);
      setMarks(got);
    })()
      .catch((err) => setProblem(bi(String(err?.message ?? err), 'শিক্ষার্থী ও নম্বর লোড করা যায়নি। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।', lang)))
      .finally(() => setBusy(false));
  }, [classId, examId]);

  const exam = exams.find((e) => e.examId === examId);
  const section = classes.find((c) => c.classId === classId);
  const className = students[0]?.className ?? '';
  const classLabel = section?.displayName ?? className;
  // A form is for filling in, so offering a teacher a paper they cannot
  // enter is a trap: they would write the marks out and be refused at Save.
  const myClasses = classesFor(access, classes);
  const noPapers = access.kind === 'staff'
    && (access.role === 'TEACHER' || access.role === 'CLASS_TEACHER')
    && !myClasses.length;
  const classSubjects = subjectsFor(
    access,
    classId,
    className ? subjectsForClass(subjects, className) : [],
  );
  const wanted = subjectId
    ? classSubjects.filter((s) => s.subjectId === subjectId)
    : classSubjects;

  /**
   * Keep the chosen section one of theirs.
   *
   * Access is live now, so an administrator taking a paper away mid-session
   * can leave this form pointing at a class that has just left the list —
   * a selection the operator can see but no longer choose.
   */
  useEffect(() => {
    if (!myClasses.length) return;
    if (!myClasses.some((c) => c.classId === classId)) {
      setClassId(myClasses[0].classId);
    }
  }, [myClasses.map((c) => c.classId).join(','), classId]);

  /** What has been entered for one subject, by roll. */
  const rowsFor = (s: Subject): TemplateStudent[] =>
    students
      .filter((st) => sitsSubject(s, st))
      .map((st) => {
        const got = marks.find(
          (m) => m.subjectId === s.subjectId && m.studentId === st.studentId,
        );
        return {
          rollNo: st.rollNo,
          fullName: st.fullName,
          entered: got
            ? { parts: got.parts ?? undefined, total: got.marks, absent: got.absent }
            : undefined,
        };
      });

  const sheets = wanted
    .map((s) => {
      const rows = rowsFor(s);
      const pages = markFormPages(rows, s);
      const vacant = pages.some((pg) => pg.blocks.some((b) => b.some((r) => r.vacant)));
      return { subject: s, rows, pages, vacant, count: formEntered(rows) };
    })
    .filter((x) => x.pages.length);

  const pageCount = sheets.reduce((n, s) => n + s.pages.length, 0);
  const trClassDisplay = (raw: string) => (raw.includes(' - ')
    ? raw.split(' - ').map((p, i) => (i === 0 ? trClassName(p, lang) : tr(p, lang))).join(' - ')
    : trClassName(raw, lang));

  return (
    <>
      <div className="card no-print">
        <h2>{tr('Mark form', lang)}</h2>
        <p className="muted" style={{ marginTop: -4 }}>
          {lang === 'bn' ? (
            <>
              বিদ্যালয়ের কাগজের নম্বর ফর্মের আদলে প্রদত্ত নম্বরসহ প্রিন্টযোগ্য শিট — ৩টি ব্লকে ৩৩টি করে রোল,
              হাতে লেখা প্যাডের মতোই বিন্যাস। ফাইল ও যাচাই করার জন্য; কোনো নম্বর <em>সংশোধন</em> করতে হলে
              ‘নম্বর এন্ট্রি’ পাতার স্প্রেডশিট ব্যবহার করুন।
            </>
          ) : (
            <>
              The school&rsquo;s paper form with the marks already entered printed into it —
              three blocks of 33 rolls, the same shape as the pad. For filing and checking;
              to <em>correct</em> a mark, use the spreadsheet on Enter marks instead.
            </>
          )}
        </p>

        {noPapers && (
          <p className="callout bad">
            <strong>{bi('No papers have been given to you yet.', 'আপনাকে এখনো কোনো বিষয়ের দায়িত্ব দেওয়া হয়নি।', lang)}</strong>{' '}
            {bi(
              'An administrator decides which are yours on “Who can sign in”.',
              '“ব্যবহারকারী ও অ্যাক্সেস” পাতা থেকে অ্যাডমিন আপনার বিষয় নির্ধারণ করে দেবেন।',
              lang,
            )}
          </p>
        )}

        <div className="row">
          <div style={{ flex: '1 1 190px' }}>
            <label htmlFor="mfe">{tr('Exam', lang)}</label>
            <select id="mfe" value={examId} onChange={(e) => setExamId(e.target.value)}>
              {exams.map((e) => (
                <option key={e.examId} value={e.examId}>{trExamName(e.examName, lang)}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 150px' }}>
            <label htmlFor="mfc">{tr('Class', lang)}</label>
            <select id="mfc" value={classId} onChange={(e) => setClassId(e.target.value)}>
              {myClasses.map((c) => (
                <option key={c.classId} value={c.classId}>{trClassDisplay(c.displayName)}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 220px' }}>
            <label htmlFor="mfs">{tr('Subject', lang)}</label>
            <select id="mfs" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
              <option value="">{bi('Every subject — one sheet each', 'সকল বিষয় — প্রতি বিষয়ের আলাদা শিট', lang)}</option>
              {classSubjects.map((s) => (
                <option key={s.subjectId} value={s.subjectId}>{subjectDisplayName(s, lang)}</option>
              ))}
            </select>
          </div>
        </div>

        <button onClick={() => window.print()} disabled={busy || !pageCount}
                style={{ marginTop: 12 }}>
          {bi(
            `Print ${pageCount} sheet${pageCount === 1 ? '' : 's'}`,
            `${fmtNum(pageCount, lang)}টি শিট প্রিন্ট করুন`,
            lang,
          )}
        </button>
        <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>
          {bi(
            'Choose “Save as PDF” in the print dialog to keep a copy.',
            'কপি সংরক্ষণ করতে প্রিন্ট ডায়ালগে “Save as PDF” নির্বাচন করুন।',
            lang,
          )}
        </p>

        {problem && <div className="err">{problem}</div>}
        {!busy && !pageCount && (
          <div className="err">
            {students.length
              ? bi('Nothing to print — this class has no subjects set up.', 'প্রিন্ট করার কিছু নেই — এই শ্রেণিতে এখনো কোনো বিষয় নির্ধারিত হয়নি।', lang)
              : bi('No students in this class yet.', 'এই শ্রেণিতে এখনো কোনো শিক্ষার্থী নেই।', lang)}
          </div>
        )}
      </div>

      {sheets.map(({ subject, pages, vacant, count }) =>
        pages.map((page, i) => (
          <FormSheet
            key={subject.subjectId + '-' + i}
            page={page}
            columns={formColumns(subject)}
            schoolName={school?.instituteName ?? ''}
            schoolNameBn={school?.instituteNameBn ?? ''}
            examName={exam?.examName ?? ''}
            year={exam?.examYear ?? ''}
            classLabel={classLabel}
            subjectName={subject.subjectName}
            fullMarks={subject.fullMarks}
            pageIndex={i + 1}
            pageTotal={pages.length}
            footer={i === pages.length - 1 ? count : null}
            vacant={vacant}
          />
        )),
      )}
    </>
  );
}

function FormSheet({
  page, columns, schoolName, schoolNameBn, examName, year, classLabel, subjectName,
  fullMarks, pageIndex, pageTotal, footer, vacant,
}: {
  page: FormPage;
  columns: FormColumn[];
  schoolName: string;
  schoolNameBn: string;
  examName: string;
  year: string | number;
  classLabel: string;
  subjectName: string;
  fullMarks?: number;
  pageIndex: number;
  pageTotal: number;
  footer: { entered: number; absent: number; blank: number } | null;
  /** Only then is the legend about shaded rows worth the line it costs. */
  vacant: boolean;
}) {
  const lang = useLang();
  const trClassDisplay = (raw: string) => (raw.includes(' - ')
    ? raw.split(' - ').map((p, i) => (i === 0 ? trClassName(p, lang) : tr(p, lang))).join(' - ')
    : trClassName(raw, lang));

  return (
    <div className="print-page mf-sheet">
      <div className="mf-head">
        <h3>{schoolNameFor(schoolName, schoolNameBn, lang) || tr('Mark form', lang)}</h3>
        <div className="mf-line">
          <span><b>{tr('Exam', lang)}:</b> {examName ? trExamName(examName, lang) : '—'}</span>
          <span><b>{bi('Year', 'সাল', lang)}:</b> {year ? fmtNum(year, lang) : '—'}</span>
        </div>
        <div className="mf-line">
          <span><b>{bi('Class Name', 'শ্রেণি', lang)}:</b> {classLabel ? trClassDisplay(classLabel) : '—'}</span>
          <span>
            <b>{bi('Subject Name', 'বিষয়', lang)}:</b> {subjectDisplayName(subjectName, lang)}
            {typeof fullMarks === 'number' ? ` (${fmtNum(fullMarks, lang)})` : ''}
          </span>
        </div>
        {pageTotal > 1 && (
          <div className="mf-part">
            {bi(`Sheet ${pageIndex} of ${pageTotal}`, `পৃষ্ঠা ${fmtNum(pageIndex, lang)} / ${fmtNum(pageTotal, lang)}`, lang)}
          </div>
        )}
      </div>

      <div className="mf-blocks">
        {page.blocks.map((rows, b) => (
          <table className="mf-grid" key={b}>
            <thead>
              <tr>
                <th className="mf-roll">{tr('Roll', lang)}</th>
                {columns.map((c) => (
                  <th key={c.name}>
                    {c.name === '__total__'
                      ? tr('Total', lang)
                      : (lang === 'bn' ? trPart(c.name, lang) : c.label)}
                    {c.max !== null && <small>{fmtNum(c.max, lang)}</small>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.roll} className={r.vacant ? 'mf-vacant' : undefined}>
                  <td className="mf-roll">{fmtNum(String(r.roll).padStart(2, '0'), lang)}</td>
                  {r.absent ? (
                    <td className="mf-abs" colSpan={columns.length}>{tr('Absent', lang)}</td>
                  ) : (
                    columns.map((c, i) => (
                      <td key={c.name} className={c.name === '__total__' ? 'mf-total' : undefined}>
                        {r.values[i] === null ? '' : fmtMark(r.values[i], lang)}
                      </td>
                    ))
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>

      {footer && (
        <div className="mf-foot">
          <span>
            {fmtNum(footer.entered, lang)} {bi('entered', 'এন্ট্রি হয়েছে', lang)}
            {footer.absent ? `, ${fmtNum(footer.absent, lang)} ${bi('absent', 'অনুপস্থিত', lang)}` : ''}
            {footer.blank ? `, ${fmtNum(footer.blank, lang)} ${bi('still blank', 'খালি আছে', lang)}` : ''}
          </span>
          {vacant && (
            <span className="mf-key">
              {bi(
                'A shaded row is a roll with nobody on this paper — unused, or that student sits a different one.',
                'ছায়াযুক্ত সারি মানে এই বিষয়ের তালিকায় রোলটি নেই — অব্যবহৃত অথবা শিক্ষার্থী অন্য বিষয়ে পরীক্ষা দিচ্ছে।',
                lang,
              )}
            </span>
          )}
          <span className="mf-sign"><i /> {bi('Signature', 'স্বাক্ষর', lang)}</span>
        </div>
      )}
    </div>
  );
}
