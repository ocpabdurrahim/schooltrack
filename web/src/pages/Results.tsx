import { isAdminRole } from '../data/roles';
import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { type ClassRow, type SchoolSettings, getSettings, listAllClasses } from '../data/admin';
import { visibleClassesFor } from '../data/classteacher';
import { examsForActiveSession, normalizeSessionYear } from '../data/session';
import { shortGroup } from '../data/groups';
import {
  type Exam,
  GRADE_LETTERS,
  type StudentResult,
  type Subject,
  cohortForMarks,
  gradeDistribution,
  listExams,
  listSubjects,
  marksForExam,
  meritOrder,
  publishExam,
  sheetFor,
  subjectStats,
  sheetColumns,
  subjectsForClass,
  totalMarks,
} from '../data/exams';
import {
  type PublicExam,
  listPublicExams,
  mirrorExamPublished,
  refreshSharedExamIfShared,
  syncExamResultsToPublic,
} from '../data/publicsite';
import { type SubjectGrade, type SubjectMark, gpaText } from '../data/grading';
import { cellText, partsTitle } from '../data/cellparts';
import { shortName, shortNames, shortReligionBn } from '../data/shortnames';
import { findStudents } from '../data/people';
import { type TabulationSort, filterAndSortTabulation, groupCellForSlot, isAbsentFromExam, layout, slot } from '../data/tabsheet';
import { subjectRank } from '../data/subjectorder';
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
  type Lang,
} from '../i18n';

type View = 'tabulation' | 'sheet' | 'merit';

/**
 * Two sheets over one set of marks.
 *
 *   TABULATION — the working grid: every subject's mark and grade, the total,
 *   GPA, grade and position, with subject statistics at the foot. Printed
 *   landscape because a section with eight subjects will not fit portrait.
 *
 *   RESULT SHEET — what goes on the noticeboard: merit order, GPA, grade,
 *   passed or failed, with the grade distribution at the foot.
 *
 *   MERIT LIST — the ranked notice, and the one sheet that shows WHY each
 *   position was given: the figures the chain in merit.ts actually used, in
 *   the order it used them, so a tie can be answered for at the counter
 *   rather than taken on trust.
 *
 * Neither stores anything. Correct a mark and both correct themselves.
 */
/**
 * One mark on the tabulation sheet, in two tiers.
 *
 * Upper tier: the parts, small — CQ, MCQ, Practical, in the order the paper is
 * marked in. Lower tier: the subject total and its letter. The split is what
 * makes an F explicable on the sheet itself, because the reason is always a
 * part: 60 in CQ and 8 in MCQ is 68 out of 100 and still F, the MCQ pass mark
 * being 10. The failing part is the one in bold, so the eye lands on it.
 *
 * Four things look alike here and must not: a mark, a mark not entered yet, a
 * subject half entered (the two Bangla papers are one subject out of 200), and
 * a paper this student does not sit at all. See cellparts.ts, which decides
 * all four and is twinned with the phone.
 *
 * The cell does not name its subject. A slot column is headed with the
 * subjects it holds — PHY/CIV — and the stream beside the student's name says
 * which of them this row is.
 */
function Mark({ cell, lang }: { cell?: SubjectMark & SubjectGrade; lang: Lang }) {
  if (!cell) {
    return (
      <td style={{ padding: '5px 4px', textAlign: 'center', color: 'var(--line)' }}>·</td>
    );
  }
  const t = cellText(cell);
  return (
    <td className="tier" style={{ padding: '3px 4px' }} title={localizedPartsTitle(cell, lang)}>
      <div className="tier-parts">
        {t.parts.length === 0 ? '\u00a0' : t.parts.map((p, i) => (
          <span
            key={p.label + i}
            className={`${p.failed ? 'bad' : ''}${p.opensPaper ? ' gap' : ''}`}
          >
            {i > 0 ? ' ' : ''}{fmtNum(p.text, lang)}
          </span>
        ))}
      </div>
      <div
        className={`tier-main${t.parts.length ? ' split' : ''}${t.letter === 'F' ? ' bad' : ''}`}
        style={{ color: t.provisional ? 'var(--muted)' : undefined }}
      >
        {fmtNum(t.main, lang)}
        {t.letter && <span className="letter"> {t.letter}</span>}
      </div>
    </td>
  );
}

/**
 * A column heading that may break after a slash.
 *
 * A slot column is headed with every subject it holds — H.MATH/AGRI, or
 * CHEM/HIST — and the browser treats that as ONE word, so the column is
 * forced as wide as the whole string and seventeen of them run off the right
 * edge of a landscape page. A <wbr> after each slash lets it fall onto a
 * second line instead, which costs a few millimetres of height and saves the
 * column that would otherwise be cropped off the sheet.
 *
 * The names themselves are untouched — they are shortened by shortNames() and
 * stay exactly as they were.
 */
function Head({ text }: { text: string }) {
  const bits = text.split('/');
  return (
    <>
      {bits.map((bit, i) => (
        <Fragment key={i}>
          {bit}
          {i < bits.length - 1 && <>/<wbr /></>}
        </Fragment>
      ))}
    </>
  );
}

/** partsTitle() (cellparts.ts) is English-only; gloss its part names in Bangla. */
function localizedPartsTitle(cell: SubjectMark & SubjectGrade, lang: Lang): string {
  const title = partsTitle(cell);
  if (lang === 'en') return title;
  return fmtNum(
    title
      .replace(/\bMCQ\b/g, 'বহুনির্বাচনি')
      .replace(/\bCQ\b/g, 'সৃজনশীল')
      .replace(/\bPractical\b/gi, 'ব্যবহারিক')
      .replace(/\bWritten\b/gi, 'লিখিত')
      .replace(/not entered/gi, 'এন্ট্রি হয়নি')
      .replace(/\babsent\b/gi, 'অনুপস্থিত'),
    lang,
  );
}

/** shortGroup() abbreviations (SCI/HUM/…) glossed for the Bangla sheet. */
function groupShort(groupName: Parameters<typeof shortGroup>[0], lang: Lang): string {
  const short = shortGroup(groupName);
  if (lang === 'en') return short;
  const bn: Record<string, string> = {
    SCI: 'বিজ্ঞান', SCIENCE: 'বিজ্ঞান',
    HUM: 'মানবিক', HUMANITIES: 'মানবিক', ARTS: 'মানবিক',
    BUS: 'ব্যবসায়', BUSINESS: 'ব্যবসায়', 'BUSINESS STUDIES': 'ব্যবসায়',
    COM: 'ব্যবসায়', COMMERCE: 'ব্যবসায়',
  };
  return bn[short.trim().toUpperCase()] ?? tr(short, lang);
}

export default function Results({ archiveSession }: { archiveSession?: string } = {}) {
  const lang = useLang();
  const { access } = useAuth();
  const admin = access.kind === 'staff' && isAdminRole(access.role);

  const [view, setView] = useState<View>('tabulation');
  const [exams, setExams] = useState<Exam[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [school, setSchool] = useState<SchoolSettings | null>(null);
  const [examId, setExamId] = useState('');
  const [classId, setClassId] = useState('');
  const [sortBy, setSortBy] = useState<TabulationSort>('roll');
  const [hideUnmarked, setHideUnmarked] = useState(false);
  const [hideAbsent, setHideAbsent] = useState(false);
  const [rows, setRows] = useState<StudentResult[]>([]);
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');
  const [publicNotice, setPublicNotice] = useState('');
  const [publicExams, setPublicExams] = useState<PublicExam[]>([]);

  useEffect(() => {
    setBusy(true);
    Promise.all([listExams(), listSubjects(), listAllClasses(), getSettings()])
      .then(([e, s, c, set]) => {
        const isCt = access.kind === 'staff' && access.role === 'CLASS_TEACHER';
        const fallbackYear = String(new Date().getFullYear());
        const scopedClasses = isCt
          ? visibleClassesFor(access, c.filter((x) => x.active !== false))
          : c;
        const scopedExams = archiveSession
          ? e.filter((ex) => ex.examYear.trim() === archiveSession)
          : examsForActiveSession(e, set?.sessionLabel, fallbackYear);
        setExams(scopedExams);
        setSubjects(s);
        setClasses(scopedClasses);
        setSchool(set);
        setExamId(scopedExams[0]?.examId ?? '');
        setClassId(scopedClasses[0]?.classId ?? '');
        if (isCt && scopedClasses.length === 0) {
          setProblem(bi('No class has been assigned to you yet. Ask an administrator to assign you in Classes.', 'আপনাকে এখনো কোনো শ্রেণি দেওয়া হয়নি। শ্রেণি ও শাখা পেজে আপনাকে দায়িত্ব দিতে অ্যাডমিনকে বলুন।', lang));
        }
      })
      .catch(() => setProblem(bi('Could not read the exams.', 'পরীক্ষার তথ্য পড়া যায়নি।', lang)))
      .finally(() => setBusy(false));
    if (!archiveSession) listPublicExams().then(setPublicExams).catch(() => {});
  }, [access, archiveSession]);

  const exam = exams.find((e) => e.examId === examId);
  const section = classes.find((c) => c.classId === classId);

  useEffect(() => {
    if (!examId || !classId) {
      setRows([]);
      return;
    }
    let live = true;
    setBusy(true);
    (async () => {
      try {
        const [roster, marks] = await Promise.all([
          findStudents(classId, ''),
          marksForExam(examId, classId),
        ]);
        const classInfo = classes.find((c) => c.classId === classId);
        const students = classInfo ? await cohortForMarks(roster, marks, classInfo) : roster;
        if (live) { setRows(sheetFor(students, subjects, marks, examId)); setProblem(''); }
      } catch {
        if (live) setProblem(bi('Could not build the sheet.', 'শিট তৈরি করা যায়নি।', lang));
      } finally {
        if (live) setBusy(false);
      }
    })();
    return () => { live = false; };
  }, [examId, classId, subjects, classes]);

  const className = rows[0]?.student.className ?? section?.className ?? '';
  const columns = className ? sheetColumns(subjects, className) : [];
  /**
   * The paper a tie is broken on: the first of the school's order, which is
   * Bangla 1st Paper here. Named on the merit list so the figure in that
   * column can be checked against the mark sheet.
   *
   * From the PAPERS, not from `columns`: those are the sheet's columns, where
   * Bangla 1st and 2nd have already been combined into one unit out of 200.
   * The tie is broken on the first paper's own mark, so the heading has to
   * name the first paper and not the unit it ends up inside.
   */
  const tiePaper = className
    ? [...subjectsForClass(subjects, className)]
      .sort((a, b) => subjectRank(a) - subjectRank(b))[0] ?? null
    : null;
  // The sheet's shape comes from the students actually on it: as many group
  // columns as the widest of them needs, and none at all for a class that has
  // not been streamed.
  const shape = layout(rows.map((r) => r.tabulation), className);
  // Every heading on the sheet is shortened together, so no two columns can
  // come out with the same name however alike the subjects are.
  const heads = shortNames([
    ...shape.common.map((c) => c.subjectName),
    ...shape.religion,
    ...shape.groupSlots.flat(),
    ...shape.optional,
  ]);
  const short = new Map(
    [...shape.common.map((c) => c.subjectName), ...shape.religion,
      ...shape.groupSlots.flat(), ...shape.optional].map((name, i) => [name, heads[i]]),
  );
  const subjectByName = new Map(subjects.map((s) => [s.subjectName, s]));
  /** A slot's heading: the subjects it holds, shortened and joined. */
  const slotHead = (names: string[]) => (
    lang === 'bn'
      ? names.map((n) => shortReligionBn(n) ?? subjectDisplayName(subjectByName.get(n) ?? n, lang)).join('/')
      : names.map((n) => short.get(n) ?? n).join('/')
  );
  // The religion column is not a column for the end of the sheet: it is the
  // sixth subject of the school's order, so the common columns are split
  // around it. See Layout.religionAt.
  const commonBefore = shape.common.slice(0, shape.religionAt);
  const commonAfter = shape.common.slice(shape.religionAt);
  const commonShort = (c: { subjectName: string }) => short.get(c.subjectName) ?? c.subjectName;
  // The stream column earns its place only when the slots hold more than one
  // subject each — in an unstreamed class it would be an empty column.
  const streamed = shape.groupSlots.some((names) => names.length > 1);
  /**
   * The sheet is told its own column widths, because a printed tabulation
   * that runs off the page has lost a subject and nobody can tell which.
   *
   * Left to itself the browser gives every column the width of its widest
   * content: one long student name, and the marks at the right-hand end are
   * pushed over the edge of the paper. So the widths are shares of the page
   * instead — the fixed ones for roll, name and the four summary columns, and
   * what is left split evenly between however many subject columns this
   * section turns out to need. They are hints on screen, where the table may
   * still scroll sideways on a phone, and law in print, where the table is
   * laid out fixed and so CANNOT exceed the page.
   */
  const markCols = commonBefore.length + (shape.religion.length ? 1 : 0)
    + commonAfter.length + shape.groupSlots.length + (shape.optional.length ? 1 : 0);
  // Each share is the heading plus its padding -- Grade is the longest of
  // them and was breaking into "Grad e" when it was given the same as GPA.
  const FIXED = { roll: 3.8, name: 11.2, grp: 3.6, total: 4.8, gpa: 4.2, grade: 5.2, pos: 4.6 };
  const fixedTotal = FIXED.roll + FIXED.name + (streamed ? FIXED.grp : 0)
    + FIXED.total + FIXED.gpa + FIXED.grade + FIXED.pos;
  const markWidth = markCols > 0 ? (100 - fixedTotal) / markCols : 0;
  /**
   * Students with no group recorded, in a section that has streams.
   *
   * They are excluded by nothing, so they count as sitting EVERY group paper
   * in the school — eleven of them here. The sheet no longer lets one of
   * them set its width (tabsheet.ts), which is what put seven duplicate
   * columns on the Annual Exam, but their group marks have no column to go
   * in either. The cure is one field on one student, so the page says whose.
   */
  const noGroup = streamed
    ? rows.filter((r) => !(r.student.groupName ?? '').trim())
    : [];
  const complete = rows.filter((r) => !r.tabulation.incomplete).length;
  const passed = rows.filter((r) => (r.tabulation.gpa ?? 0) > 0).length;
  const tabulationRows = filterAndSortTabulation(rows, { sortBy, hideUnmarked });
  const stats = subjectStats(rows, columns);
  const distribution = gradeDistribution(rows);
  const merit = meritOrder(rows);
  const shownMerit = hideAbsent ? merit.filter((r) => !isAbsentFromExam(r.tabulation)) : merit;

  /**
   * A tabulation will not fit portrait, so while one is on screen the page
   * ITSELF is landscape — not only when the Print landscape button is used.
   *
   * It used to be injected for the duration of that button's print and taken
   * out again, which left Ctrl+P, the browser's own menu and "Save as PDF"
   * printing portrait. Seventeen columns squeezed into the width of an A4
   * portrait page leaves each mark column about 45px, the two tiers of
   * numbers no longer fit, and they print ON TOP of each other — measured as
   * sixty overlapping runs of text in the PDF, and none at all in landscape.
   *
   * @page cannot be scoped to an element or switched by a class, so a rule
   * for the whole document is the only way to say it; the effect takes it
   * away again when the sheet is not the thing being looked at.
   */
  useEffect(() => {
    if (view !== 'tabulation') return undefined;
    const style = document.createElement('style');
    style.textContent = '@page { size: A4 landscape; margin: 7mm; }';
    document.head.appendChild(style);
    return () => { document.head.removeChild(style); };
  }, [view]);

  function print(_landscape: boolean) {
    window.print();
  }

  async function togglePublish() {
    if (!exam) return;
    setBusy(true);
    setProblem('');
    setPublicNotice('');
    try {
      const nextPublished = !exam.published;
      await publishExam(exam.examId, nextPublished);
      // Unpublishing has to reach the public page too; publishing also
      // refreshes already-shared public slips so marks keyed in later appear.
      await mirrorExamPublished(exam.examId, nextPublished);
      if (nextPublished) {
        const rep = await refreshSharedExamIfShared({ ...exam, published: nextPublished });
        if (rep) {
          setPublicNotice(bi(`Updated ${rep.shared} public result slips on the public page.`, `পাবলিক পেজে ${fmtNum(rep.shared, lang)}টি ফলাফল স্লিপ হালনাগাদ করা হয়েছে।`, lang));
        }
      }
      setExams(examsForActiveSession(await listExams(), school?.sessionLabel, String(new Date().getFullYear())));
      setPublicExams(await listPublicExams().catch(() => publicExams));
    } catch {
      setProblem(bi('That change was refused. Only an administrator may publish a result.', 'পরিবর্তনের অনুমতি দেওয়া হয়নি। শুধু অ্যাডমিন ফলাফল প্রকাশ করতে পারেন।', lang));
    }
    setBusy(false);
  }

  const sharedPublic = exam
    ? publicExams.find((pe) => pe.examId === exam.examId)?.resultsShared === true
    : false;

  async function syncPublicNow() {
    if (!exam) return;
    if (!sharedPublic && !window.confirm(bi(
      `Put the ${exam.examName} ${exam.examYear} results on the public page?\n\n` +
      'Anyone who knows a student’s class, roll number and date of birth ' +
      '(or registration number) will be able to read that student’s marks ' +
      'without signing in.',
      `${trExamName(`${exam.examName} ${exam.examYear}`, lang)}-এর ফলাফল পাবলিক পেজে দেবেন?\n\n` +
      'কোনো শিক্ষার্থীর শ্রেণি, রোল নম্বর ও জন্মতারিখ (বা রেজিস্ট্রেশন নম্বর) জানা থাকলে ' +
      'যে কেউ সাইন-ইন ছাড়াই ওই শিক্ষার্থীর নম্বর দেখতে পারবে।',
      lang,
    ))) return;
    setBusy(true);
    setProblem('');
    setPublicNotice('');
    try {
      const rep = sharedPublic
        ? await refreshSharedExamIfShared(exam)
        : await syncExamResultsToPublic(exam);
      if (rep) {
        const skippedNote = rep.skipped.length
          ? ` (${rep.skipped.length} skipped without DOB or registration no.)`
          : '';
        setPublicNotice(bi(
          `${sharedPublic ? 'Updated' : 'Shared'} ${rep.shared} public result slips on the public page.${skippedNote}`,
          `পাবলিক পেজে ${fmtNum(rep.shared, lang)}টি ফলাফল স্লিপ ${sharedPublic ? 'হালনাগাদ করা' : 'শেয়ার করা'} হয়েছে।${rep.skipped.length ? ` (জন্মতারিখ বা রেজিস্ট্রেশন নম্বর না থাকায় ${fmtNum(rep.skipped.length, lang)}টি বাদ দেওয়া হয়েছে।)` : ''}`,
          lang,
        ));
      } else {
        setPublicNotice(bi('This exam has not been shared on the public page yet.', 'এই পরীক্ষার ফলাফল এখনো পাবলিক পেজে শেয়ার করা হয়নি।', lang));
      }
      setPublicExams(await listPublicExams().catch(() => publicExams));
    } catch {
      setProblem(bi('Could not update the public result slips.', 'পাবলিক ফলাফল স্লিপ হালনাগাদ করা যায়নি।', lang));
    }
    setBusy(false);
  }

  const heading = (
    <div style={{ textAlign: 'center', marginBottom: 12 }}>
      <div style={{ fontSize: 19, fontWeight: 800 }}>
        {schoolNameFor(school?.instituteName, school?.instituteNameBn, lang) || tr('School', lang)}
      </div>
      <div style={{ fontWeight: 700 }}>
        {view === 'tabulation'
          ? bi('TABULATION SHEET', 'ট্যাবুলেশন শিট', lang)
          : view === 'merit'
            ? bi('MERIT LIST', 'মেধাতালিকা', lang)
            : bi('RESULT SHEET', 'ফলাফল শিট', lang)}
        {exam ? ` — ${trExamName(`${exam.examName} ${exam.examYear}`, lang)}` : ''}
      </div>
      <div style={{ fontSize: 14, fontWeight: 700 }}>
        {section ? trClassName(section.displayName, lang) : ''}
      </div>
    </div>
  );

  return (
    <div className="wrap">
      <div className="card no-print">
        <h1>
          {view === 'tabulation' ? tr('Tabulation Sheet', lang)
            : view === 'merit' ? tr('Merit List', lang) : tr('Result sheets', lang)}
        </h1>
        <h2>
          {exam ? trExamName(`${exam.examName} ${exam.examYear}`, lang) : bi('Pick an exam', 'একটি পরীক্ষা বেছে নিন', lang)}
          {section ? ` · ${trClassName(section.displayName, lang)}` : ''}
          {exam?.published && bi(' · published', ' · প্রকাশিত', lang)}
          {!archiveSession && (
            <>
              {/* People look for "upload results" here, where the results are.
                  The marks themselves are entered one subject at a time, and a
                  file is read in on that screen. */}
              {' · '}<Link to="/marks">{bi('enter or upload marks', 'নম্বর এন্ট্রি বা আপলোড করুন', lang)}</Link>
            </>
          )}
        </h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="ex">{tr('Exam', lang)}</label>
            <select id="ex" value={examId} onChange={(e) => setExamId(e.target.value)}>
              {exams.map((e) => (
                <option key={e.examId} value={e.examId}>
                  {trExamName(`${e.examName} ${e.examYear}`, lang)}{e.published ? bi(' (published)', ' (প্রকাশিত)', lang) : ''}
                </option>
              ))}
            </select>
          </div>
          {!busy && exams.length === 0 && (
            <div style={{ flex: '1 1 100%', fontSize: 13.5, color: 'var(--muted)' }}>
              {archiveSession ? (
                <>{bi(`No exams found for Session ${archiveSession}.`, `${fmtNum(archiveSession, lang)} শিক্ষাবর্ষের কোনো পরীক্ষা পাওয়া যায়নি।`, lang)}</>
              ) : (
                <>
                  {bi(
                    `No exams found for the active session (${normalizeSessionYear(school?.sessionLabel, String(new Date().getFullYear()))}).`,
                    `চলতি শিক্ষাবর্ষে (${fmtNum(normalizeSessionYear(school?.sessionLabel, String(new Date().getFullYear())), lang)}) কোনো পরীক্ষা পাওয়া যায়নি।`,
                    lang,
                  )}{' '}
                  <Link to="/archive/results">{bi("View previous sessions' results in Archive →", 'আর্কাইভে পূর্ববর্তী শিক্ষাবর্ষের ফলাফল দেখুন →', lang)}</Link>
                </>
              )}
            </div>
          )}
          <div style={{ flex: '1 1 180px' }}>
            <label htmlFor="cl">{tr('Section', lang)}</label>
            <select id="cl" value={classId} onChange={(e) => setClassId(e.target.value)}>
              {classes.map((c) => (
                <option key={c.classId} value={c.classId}>{trClassName(c.displayName, lang)}</option>
              ))}
            </select>
          </div>
          {!busy && exams.length === 0 && (
            <div style={{ flex: '1 1 100%', fontSize: 13.5, color: 'var(--muted)' }}>
              {archiveSession ? (
                <>{bi(`No exams found for Session ${archiveSession}.`, `${fmtNum(archiveSession, lang)} শিক্ষাবর্ষের কোনো পরীক্ষা পাওয়া যায়নি।`, lang)}</>
              ) : (
                <>
                  {bi(
                    `No exams found for the active session (${normalizeSessionYear(school?.sessionLabel, String(new Date().getFullYear()))}).`,
                    `চলতি শিক্ষাবর্ষে (${fmtNum(normalizeSessionYear(school?.sessionLabel, String(new Date().getFullYear())), lang)}) কোনো পরীক্ষা পাওয়া যায়নি।`,
                    lang,
                  )}{' '}
                  <Link to="/archive/results">{bi("View previous sessions' results in Archive →", 'আর্কাইভে পূর্ববর্তী শিক্ষাবর্ষের ফলাফল দেখুন →', lang)}</Link>
                </>
              )}
            </div>
          )}
          <div style={{ flex: '1 1 180px' }}>
            <label htmlFor="vw">{bi('Sheet', 'শিট', lang)}</label>
            <select id="vw" value={view} onChange={(e) => setView(e.target.value as View)}>
              <option value="tabulation">{bi('Tabulation (marks and grades)', 'ট্যাবুলেশন (নম্বর ও গ্রেড)', lang)}</option>
              <option value="sheet">{bi('Result sheet (merit order)', 'ফলাফল শিট (মেধাক্রম অনুযায়ী)', lang)}</option>
              <option value="merit">{bi('Merit list (ranked, with the tie-breaks)', 'মেধাতালিকা (ক্রম ও টাই-ব্রেকসহ)', lang)}</option>
            </select>
          </div>
          {!busy && exams.length === 0 && (
            <div style={{ flex: '1 1 100%', fontSize: 13.5, color: 'var(--muted)' }}>
              {archiveSession ? (
                <>{bi(`No exams found for Session ${archiveSession}.`, `${fmtNum(archiveSession, lang)} শিক্ষাবর্ষের কোনো পরীক্ষা পাওয়া যায়নি।`, lang)}</>
              ) : (
                <>
                  {bi(
                    `No exams found for the active session (${normalizeSessionYear(school?.sessionLabel, String(new Date().getFullYear()))}).`,
                    `চলতি শিক্ষাবর্ষে (${fmtNum(normalizeSessionYear(school?.sessionLabel, String(new Date().getFullYear())), lang)}) কোনো পরীক্ষা পাওয়া যায়নি।`,
                    lang,
                  )}{' '}
                  <Link to="/archive/results">{bi("View previous sessions' results in Archive →", 'আর্কাইভে পূর্ববর্তী শিক্ষাবর্ষের ফলাফল দেখুন →', lang)}</Link>
                </>
              )}
            </div>
          )}
          {view === 'tabulation' && (
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="tsort">{bi('Sort by', 'সাজান', lang)}</label>
              <select
                id="tsort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as TabulationSort)}
              >
                <option value="roll">{bi('Roll number', 'রোল নম্বর', lang)}</option>
                <option value="merit">{bi('Merit list', 'মেধাতালিকা', lang)}</option>
              </select>
            </div>
          )}
        </div>

        {view === 'tabulation' && (
          <div style={{ marginTop: 10 }}>
            <label style={{
              display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', margin: 0,
            }}>
              <input
                type="checkbox"
                checked={hideUnmarked}
                style={{ width: 'auto', margin: 0 }}
                onChange={(e) => setHideUnmarked(e.target.checked)}
              />
              <span>{bi('Hide students with no marks in any subject', 'কোনো বিষয়ে নম্বর না থাকা শিক্ষার্থীদের লুকান', lang)}</span>
            </label>
          </div>
        )}

        {view === 'merit' && (
          <div style={{ marginTop: 10 }}>
            <label style={{
              display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', margin: 0,
            }}>
              <input
                type="checkbox"
                checked={hideAbsent}
                style={{ width: 'auto', margin: 0 }}
                onChange={(e) => setHideAbsent(e.target.checked)}
              />
              <span>{bi('Hide absent students (no marks in any subject)', 'অনুপস্থিত শিক্ষার্থীদের লুকান (কোনো বিষয়ে নম্বর নেই)', lang)}</span>
            </label>
          </div>
        )}

        <button onClick={() => print(view === 'tabulation')}>
          {bi(
            `Print ${view === 'tabulation' ? 'landscape' : 'portrait'}`,
            view === 'tabulation' ? 'ল্যান্ডস্কেপ প্রিন্ট করুন' : 'পোর্ট্রেট প্রিন্ট করুন',
            lang,
          )}
        </button>
        {admin && exam && !archiveSession && (
          <>
            <button style={{ marginLeft: 12, background: exam.published ? 'var(--muted)' : undefined }}
                    onClick={togglePublish} disabled={busy}>
              {exam.published ? bi('Unpublish', 'প্রকাশনা তুলে নিন', lang) : bi('Publish result', 'ফলাফল প্রকাশ করুন', lang)}
            </button>
            {(sharedPublic || exam.published) && (
              <button
                type="button"
                className="ghost"
                style={{ marginLeft: 8 }}
                onClick={syncPublicNow}
                disabled={busy}
              >
                {sharedPublic ? bi('Update public results', 'পাবলিক ফলাফল হালনাগাদ করুন', lang) : bi('Share on public page', 'পাবলিক পেজে শেয়ার করুন', lang)}
              </button>
            )}
          </>
        )}
        {publicNotice && (
          <p style={{ color: 'var(--accent)', fontSize: 13.5, fontWeight: 600, marginBottom: 0 }}>
            {publicNotice}
          </p>
        )}
        {!archiveSession && (
          <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 0 }}>
            {lang === 'bn' ? (
              <>
                প্রকাশ করলে কোনো সংখ্যা স্থির হয়ে যায় না — সবকিছু নম্বর থেকে হিসাব করা হয়, তাই
                সংশোধন করলে দুটি শিট ও প্রতিটি অগ্রগতি প্রতিবেদনও সংশোধিত হয়। প্রকাশ করলে
                নম্বর এন্ট্রি বন্ধ হয়ে যায় এবং অভিভাবক <strong>সাইন-ইন করলে</strong> ফলাফল
                দেখতে পারেন।
              </>
            ) : (
              <>
                Publishing freezes no figure — everything is computed from the marks, so a
                correction corrects both sheets and every progress report. What it does is
                close mark entry and let a guardian see the result{' '}
                <strong>when they sign in</strong>.
              </>
            )}
          </p>
        )}
        {/* The two were confused on the first day the public page existed:
            "Publish result" sounds like it publishes to everyone, and there
            was nothing on this screen to say otherwise. Putting a result on
            the open internet stays a separate, deliberate act — but it has to
            be FINDABLE from the button people press first. */}
        {admin && (
          <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 0, marginTop: 6 }}>
            {lang === 'bn' ? (
              <>
                এতে ফলাফল পাবলিক পেজে <strong>যায় না</strong>। সেটি আলাদা ধাপ,{' '}
                <Link to="/noticeboard">পাবলিক পেজে</Link> — যেখানে অ্যাকাউন্ট ছাড়াই যে কেউ
                তা পড়তে পারে।
              </>
            ) : (
              <>
                It does <strong>not</strong> put the result on the public page.
                That is a separate step, over on{' '}
                <Link to="/noticeboard">the public page</Link> — where anyone can
                read it with no account at all.
              </>
            )}
          </p>
        )}
        {problem && <div className="err">{problem}</div>}
      </div>

      <div className="card">
        <div className="print-sheet">
          {heading}

          <div className="no-print" style={{ marginBottom: 10 }}>
            <h2 style={{ margin: 0 }}>
              {busy ? tr('Working…', lang)
                : view === 'tabulation' && hideUnmarked
                  ? bi(
                      `${tabulationRows.length} of ${rows.length} student${rows.length === 1 ? '' : 's'} shown · ${complete} complete · ${passed} passed`,
                      `${fmtNum(tabulationRows.length, lang)} / ${fmtNum(rows.length, lang)} জন শিক্ষার্থী দেখানো হচ্ছে · ${fmtNum(complete, lang)} জনের সব নম্বর এসেছে · ${fmtNum(passed, lang)} জন উত্তীর্ণ`,
                      lang,
                    )
                  : view === 'merit' && hideAbsent
                    ? bi(
                        `${shownMerit.length} of ${rows.length} student${rows.length === 1 ? '' : 's'} shown · ${complete} complete · ${passed} passed`,
                        `${fmtNum(shownMerit.length, lang)} / ${fmtNum(rows.length, lang)} জন শিক্ষার্থী দেখানো হচ্ছে · ${fmtNum(complete, lang)} জনের সব নম্বর এসেছে · ${fmtNum(passed, lang)} জন উত্তীর্ণ`,
                        lang,
                      )
                    : bi(
                        `${rows.length} student${rows.length === 1 ? '' : 's'} · ${complete} complete · ${passed} passed`,
                        `${fmtNum(rows.length, lang)} জন শিক্ষার্থী · ${fmtNum(complete, lang)} জনের সব নম্বর এসেছে · ${fmtNum(passed, lang)} জন উত্তীর্ণ`,
                        lang,
                      )}
            </h2>
            {!busy && noGroup.length > 0 && (
              <p style={{ color: 'var(--warn)', fontSize: 14, margin: '8px 0 0' }}>
                {lang === 'bn'
                  ? (noGroup.length === 1 ? 'একজন শিক্ষার্থীর' : `${fmtNum(noGroup.length, lang)} জন শিক্ষার্থীর`)
                  : (noGroup.length === 1 ? 'One student has' : `${noGroup.length} students have`)}
                {' '}{bi('no group recorded —', 'বিভাগ লেখা নেই —', lang)}{' '}
                {noGroup.slice(0, 4).map((r, i) => (
                  <Fragment key={r.student.studentId}>
                    {i > 0 && ', '}
                    <Link to={`/students/${r.student.studentId}`}>{studentDisplayName(r.student, lang)}</Link>
                  </Fragment>
                ))}
                {noGroup.length > 4 && bi(` and ${noGroup.length - 4} more`, ` ও আরও ${fmtNum(noGroup.length - 4, lang)} জন`, lang)}.
                {' '}{lang === 'bn' ? (
                  <>
                    বিভাগ না থাকলে তাঁরা <strong>সব</strong> বিভাগভিত্তিক পত্রে পরীক্ষা দিচ্ছেন
                    বলে গণনা হয়, তাই এই শিটে তাঁদের বিভাগভিত্তিক নম্বরের কোনো কলাম নেই এবং
                    তাঁদের ফলাফল সম্পূর্ণ করা যাবে না। শিক্ষার্থীর পেজে বিভাগ নির্ধারণ করুন।
                  </>
                ) : (
                  <>
                    With no group they count as sitting <strong>every</strong> group paper,
                    so their group marks have no column on this sheet and their result cannot
                    be completed. Set the group on the student&rsquo;s page.
                  </>
                )}
              </p>
            )}
          </div>

          {!busy && rows.length > 0 && view === 'tabulation' && (
            <div className="scroll-x">
              <table className="ruled fit" style={{ borderCollapse: 'collapse' }}>
                <colgroup>
                  <col style={{ width: `${FIXED.roll}%` }} />
                  <col style={{ width: `${FIXED.name}%` }} />
                  {streamed && <col style={{ width: `${FIXED.grp}%` }} />}
                  {Array.from({ length: markCols }, (_, i) => (
                    <col key={i} style={{ width: `${markWidth}%` }} />
                  ))}
                  <col style={{ width: `${FIXED.total}%` }} />
                  <col style={{ width: `${FIXED.gpa}%` }} />
                  <col style={{ width: `${FIXED.grade}%` }} />
                  <col style={{ width: `${FIXED.pos}%` }} />
                </colgroup>
                <thead>
                  <tr style={{ borderBottom: '2px solid var(--line)', textAlign: 'left' }}>
                    <th style={{ padding: '6px 4px' }}>{tr('Roll', lang)}</th>
                    <th style={{ padding: '6px 4px' }}>{tr('Name', lang)}</th>
                    {streamed && <th style={{ padding: '6px 4px' }}>{bi('Grp', 'বিভাগ', lang)}</th>}
                    {commonBefore.map((c) => (
                      <th key={c.subjectId} style={{ padding: '6px 4px', textAlign: 'center' }}>
                        {lang === 'bn' ? subjectDisplayName(c, lang) : commonShort(c)}
                      </th>
                    ))}
                    {shape.religion.length > 0 && (
                      <th style={{ padding: '6px 4px', textAlign: 'center' }}>
                        <Head text={slotHead(shape.religion)} />
                      </th>
                    )}
                    {commonAfter.map((c) => (
                      <th key={c.subjectId} style={{ padding: '6px 4px', textAlign: 'center' }}>
                        {lang === 'bn' ? subjectDisplayName(c, lang) : commonShort(c)}
                      </th>
                    ))}
                    {shape.groupSlots.map((names, i) => (
                      <th key={`grp${i}`} style={{ padding: '6px 4px', textAlign: 'center' }}>
                        <Head text={slotHead(names)} />
                      </th>
                    ))}
                    {shape.optional.length > 0 && (
                      <th style={{ padding: '6px 4px', textAlign: 'center' }}>
                        <Head text={`${slotHead(shape.optional)}*`} />
                      </th>
                    )}
                    <th style={{ padding: '6px 4px', textAlign: 'right' }}>{tr('Total', lang)}</th>
                    <th style={{ padding: '6px 4px', textAlign: 'right' }}>{tr('GPA', lang)}</th>
                    <th style={{ padding: '6px 4px', textAlign: 'center' }}>{tr('Grade', lang)}</th>
                    {/* The merit position, by the chain in merit.ts — the same
                        number the merit list is ordered by. Headed "Merit"
                        rather than "Pos" because that is the question a
                        teacher is reading the column to answer. */}
                    <th style={{ padding: '6px 4px', textAlign: 'right' }}>{bi('Merit', 'মেধাক্রম', lang)}</th>
                  </tr>
                </thead>
                <tbody>
                  {tabulationRows.length === 0 && (
                    <tr>
                      <td
                        colSpan={
                          (streamed ? 3 : 2) + markCols + 4
                        }
                        style={{ padding: '14px 8px', textAlign: 'center', color: 'var(--muted)' }}
                      >
                        {bi('No students have any subject marked yet. Uncheck “Hide students with no marks in any subject” to see all students.', 'এখনো কোনো শিক্ষার্থীর কোনো বিষয়ে নম্বর এন্ট্রি হয়নি। সব শিক্ষার্থীকে দেখতে “কোনো বিষয়ে নম্বর না থাকা শিক্ষার্থীদের লুকান” অপশনটির টিক তুলে দিন।', lang)}
                      </td>
                    </tr>
                  )}
                  {tabulationRows.map((r) => {
                    const mine = slot(r.tabulation, className);
                    return (
                      <tr key={r.student.studentId} style={{ borderBottom: '1px solid var(--line)' }}>
                        <td style={{ padding: '5px 4px' }}>{fmtNum(r.student.rollNo, lang)}</td>
                        <td style={{ padding: '5px 4px' }}>
                          <Link to={`/students/${r.student.studentId}`}>{studentDisplayName(r.student, lang)}</Link>
                        </td>
                        {streamed && (
                          <td style={{ padding: '5px 4px', color: 'var(--ink-soft)' }}>
                            {groupShort(r.student.groupName, lang)}
                          </td>
                        )}

                        {commonBefore.map((c) => (
                          <Mark
                            key={c.subjectId}
                            cell={mine.common.find((x) => x.subjectId === c.subjectId)}
                            lang={lang}
                          />
                        ))}
                        {shape.religion.length > 0 && <Mark cell={mine.religion ?? undefined} lang={lang} />}
                        {commonAfter.map((c) => (
                          <Mark
                            key={c.subjectId}
                            cell={mine.common.find((x) => x.subjectId === c.subjectId)}
                            lang={lang}
                          />
                        ))}
                        {shape.groupSlots.map((names, i) => (
                          <Mark key={`grp${i}`} cell={groupCellForSlot(mine.group, names)} lang={lang} />
                        ))}
                        {shape.optional.length > 0 && <Mark cell={mine.optional ?? undefined} lang={lang} />}

                        <td style={{ padding: '5px 4px', textAlign: 'right' }}>
                          {fmtMark(totalMarks(r.tabulation), lang)}
                        </td>
                        <td style={{ padding: '5px 4px', textAlign: 'right', fontWeight: 700 }}>
                          {fmtNum(gpaText(r.tabulation.gpa), lang)}
                        </td>
                        <td style={{
                          padding: '5px 4px', textAlign: 'center',
                          color: r.tabulation.letter === 'F' ? 'var(--bad)' : undefined,
                        }}>
                          {r.tabulation.letter}
                        </td>
                        <td style={{ padding: '5px 4px', textAlign: 'right' }}>
                          {fmtNum(r.position, lang)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <p style={{ color: 'var(--muted)', fontSize: 12, marginTop: 10 }}>
                {lang === 'bn' ? (
                  <>
                    প্রতিটি ঘর দুই স্তরে সাজানো: উপরের ছোট সংখ্যাগুলো হলো অংশগুলো, যে ক্রমে
                    খাতা দেখা হয় সেই ক্রমে (সৃজনশীল, বহুনির্বাচনি, ব্যবহারিক — কোনটি কোন অংশ
                    জানতে ঘরের উপর মাউস রাখুন), আর নিচে বিষয়ের মোট নম্বর ও লেটার গ্রেড। <strong>গাঢ়</strong> অংশটি নিজের পাস নম্বরের নিচে পেয়েছে — এভাবেই কোনো
                    বিষয়ে মোট ৬৮ পেয়েও F হতে পারে। ছোট সংখ্যাগুলোর মাঝের <strong>রেখা</strong>{' '}
                    এক পত্র থেকে আরেক পত্র আলাদা করে, যেখানে একটি বিষয় দুটি পত্র মিলে একটি
                    হিসেবে গ্রেড হয়: বাংলায় দেখা যায় ৫০ ২২ | ৪৮ ২০, প্রতিটি পত্রের সৃজনশীল ও
                    বহুনির্বাচনি, আর ইংরেজিতে ৭১ | ৫৯, যা ১ম ও ২য় পত্র — সৃজনশীল ও
                    বহুনির্বাচনি নয়। ফাঁকা জায়গা এক পত্রের অংশগুলো আলাদা করে; রেখা পত্রগুলো
                    আলাদা করে।
                    {' '}
                    পদার্থবিজ্ঞান/পৌরনীতি লেখা কলামে বিজ্ঞান বিভাগের সারিতে পদার্থবিজ্ঞান আর
                    মানবিক বিভাগের সারিতে পৌরনীতি থাকে — নামের পাশের <strong>বিভাগ</strong>{' '}
                    কলামটি বলে দেয় কোনটি। * হলো ৪র্থ বিষয়: এটি মোট নম্বরে যোগ হয়, আর
                    জিপিএতে যোগ হয় শুধু ২.০০-এর উপরের অংশ। অংশগুলোর মাঝে ছোট ড্যাশ মানে ওই
                    অংশের নম্বর এন্ট্রি হয়নি; তার নিচে লম্বা ড্যাশ মানে বিষয়টির এখনো মোট
                    হয়নি, এবং ওই শিক্ষার্থীর জিপিএ নেই। তবু তাঁর মেধাক্রম থাকে: শুধু ক্রম
                    নির্ধারণের জন্য প্রতিটি ফাঁকা ঘর শূন্য ধরা হয়, তাই শেষ নম্বরটি এন্ট্রি
                    হওয়ার আগেই মেধাতালিকা ব্যবহার করা যায়, আর বাকি নম্বর এলে তাঁর অবস্থান
                    বদলায়। বিন্দু মানে ওই শিক্ষার্থী ওই পত্রে পরীক্ষা দেন না।
                    {' '}
                    <strong>মেধাক্রম</strong> হলো মেধাতালিকায় অবস্থান: প্রথমে জিপিএ, তারপর কম
                    বিষয়ে অকৃতকার্য, তারপর মোট নম্বর, তারপর{' '}
                    {tiePaper ? subjectDisplayName(tiePaper, lang) : 'ক্রমের প্রথম পত্র'}, তারপর
                    রোল — তাই কোনো দুজন শিক্ষার্থী একই অবস্থান পান না। এর পেছনের সংখ্যাগুলো
                    দেখতে উপরে <strong>মেধাতালিকা</strong> বেছে নিন।
                  </>
                ) : (
                  <>
                    Each cell is in two tiers: the small numbers above are the parts in the
                    order the paper is marked in (CQ, MCQ, Practical — hover a cell to see
                    which is which), and below them the subject total and its letter. A part
                    in <strong>bold</strong> fell below its own pass mark, which is how a
                    subject can total 68 and still be F. A <strong>line</strong> between the
                    small numbers divides one paper from the next, where a subject is two
                    papers graded as one: Bangla reads 50 22 | 48 20, its CQ and MCQ for each
                    paper, and English reads 71 | 59, which is the 1st paper and the 2nd —
                    not a CQ and an MCQ. A space divides the parts of one paper; a line
                    divides the papers.
                    {' '}
                    A column headed PHY/CIV holds Physics for the Science rows and Civics for
                    the Humanities ones — the <strong>Grp</strong> column beside the name says
                    which. * is the 4th subject: it adds to the total, and to the GPA only
                    above 2.00. A short dash among the parts is a part not entered; a long dash
                    below it means the subject has no total yet, and that student has no GPA.
                    They still have a POSITION: each blank counts as a zero for the ranking
                    only, so the merit list is usable before the last mark is keyed in, and
                    their place moves as the rest arrive. A dot is a paper that student does
                    not sit.
                    {' '}
                    <strong>Merit</strong> is the position on the merit list: GPA first, then
                    fewer subjects failed, then total marks, then{' '}
                    {tiePaper ? tiePaper.subjectName : 'the first paper of the order'}, then the
                    roll — so no two students share a position. Pick{' '}
                    <strong>Merit list</strong> above for the figures behind it.
                  </>
                )}
              </p>
            </div>
          )}

          {!busy && rows.length > 0 && view === 'sheet' && (
            <>
              <table
                className="ruled"
                style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}
              >
                <thead>
                  <tr style={{ borderBottom: '2px solid var(--line)', textAlign: 'left' }}>
                    <th style={{ padding: '6px 4px' }}>{tr('Position', lang)}</th>
                    <th style={{ padding: '6px 4px' }}>{tr('Roll', lang)}</th>
                    <th style={{ padding: '6px 4px' }}>{tr('Name', lang)}</th>
                    <th style={{ padding: '6px 4px', textAlign: 'right' }}>{tr('Total', lang)}</th>
                    <th style={{ padding: '6px 4px', textAlign: 'right' }}>{tr('GPA', lang)}</th>
                    <th style={{ padding: '6px 4px', textAlign: 'center' }}>{tr('Grade', lang)}</th>
                    <th style={{ padding: '6px 4px' }}>{tr('Result', lang)}</th>
                  </tr>
                </thead>
                <tbody>
                  {shownMerit.map((r) => (
                    <tr key={r.student.studentId} style={{ borderBottom: '1px solid var(--line)' }}>
                      <td style={{ padding: '6px 4px' }}>{fmtNum(r.position, lang)}</td>
                      <td style={{ padding: '6px 4px' }}>{fmtNum(r.student.rollNo, lang)}</td>
                      <td style={{ padding: '6px 4px' }}>
                        <Link to={`/students/${r.student.studentId}`}>{studentDisplayName(r.student, lang)}</Link>
                      </td>
                      <td style={{ padding: '6px 4px', textAlign: 'right' }}>
                        {fmtMark(totalMarks(r.tabulation), lang)}
                      </td>
                      <td style={{ padding: '6px 4px', textAlign: 'right', fontWeight: 700 }}>
                        {fmtNum(gpaText(r.tabulation.gpa), lang)}
                      </td>
                      <td style={{ padding: '6px 4px', textAlign: 'center' }}>
                        {r.tabulation.letter}
                      </td>
                      <td style={{ padding: '6px 4px' }}>
                        {r.tabulation.incomplete
                          ? <span style={{ color: 'var(--muted)' }}>{bi('marks not all in', 'সব নম্বর এখনো এন্ট্রি হয়নি', lang)}</span>
                          : r.tabulation.letter === 'F'
                            ? <span style={{ color: 'var(--bad)' }}>
                                {tr('Failed', lang)}{r.tabulation.failed.length ? ` — ${r.tabulation.failed.map((f) => subjectDisplayName(f, lang)).join(', ')}` : ''}
                              </span>
                            : <span style={{ color: 'var(--accent)' }}>{tr('Passed', lang)}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div style={{ marginTop: 18 }}>
                <h2>{tr('Summary', lang)}</h2>
                <div className="row">
                  <span>{bi('Appeared', 'অংশগ্রহণকারী', lang)}</span>
                  <span>{fmtNum(rows.length, lang)}</span>
                </div>
                <div className="row">
                  <span>{tr('Passed', lang)}</span>
                  <span>
                    {fmtNum(passed, lang)}
                    {complete > 0 && (
                      <span style={{ color: 'var(--muted)' }}>
                        {' '}{bi(
                          `(${Math.round((passed / complete) * 100)}% of those complete)`,
                          `(সব নম্বর আসা শিক্ষার্থীদের ${fmtNum(Math.round((passed / complete) * 100), lang)}%)`,
                          lang,
                        )}
                      </span>
                    )}
                  </span>
                </div>
                {distribution.map((d) => (
                  <div className="row" key={d.letter}>
                    <span>{d.letter}</span><span>{fmtNum(d.count, lang)}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          {!busy && rows.length > 0 && view === 'merit' && (
            <>
              <table
                className="ruled"
                style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}
              >
                <thead>
                  <tr style={{ borderBottom: '2px solid var(--line)', textAlign: 'left' }}>
                    <th style={{ padding: '6px 4px' }}>{tr('Position', lang)}</th>
                    <th style={{ padding: '6px 4px' }}>{tr('Roll', lang)}</th>
                    <th style={{ padding: '6px 4px' }}>{tr('Name', lang)}</th>
                    {streamed && <th style={{ padding: '6px 4px' }}>{bi('Grp', 'বিভাগ', lang)}</th>}
                    <th style={{ padding: '6px 4px', textAlign: 'right' }}>{tr('GPA', lang)}</th>
                    <th style={{ padding: '6px 4px', textAlign: 'center' }}>{tr('Grade', lang)}</th>
                    <th
                      style={{ padding: '6px 4px', textAlign: 'right' }}
                      title={bi('The marks this position was worked out on. A mark not yet entered counts as zero here.', 'যে নম্বরের ভিত্তিতে এই অবস্থান নির্ধারণ করা হয়েছে। এখনো এন্ট্রি না হওয়া নম্বর এখানে শূন্য ধরা হয়।', lang)}
                    >
                      {tr('Total', lang)}
                    </th>
                    <th
                      style={{ padding: '6px 4px', textAlign: 'right' }}
                      title={bi('Compulsory subjects failed, counting a mark not yet entered as a zero.', 'অকৃতকার্য আবশ্যিক বিষয়ের সংখ্যা, এখনো এন্ট্রি না হওয়া নম্বর শূন্য ধরে।', lang)}
                    >
                      {bi('Failed', 'অকৃতকার্য বিষয়', lang)}
                    </th>
                    {tiePaper && (
                      <th
                        style={{ padding: '6px 4px', textAlign: 'right' }}
                        title={bi(`${tiePaper.subjectName} — the first paper of the school's order`, `${subjectDisplayName(tiePaper, lang)} — বিদ্যালয়ের ক্রমের প্রথম পত্র`, lang)}
                      >
                        {lang === 'bn' ? subjectDisplayName(tiePaper, lang) : shortName(tiePaper.subjectName)}
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {shownMerit.map((r) => (
                    <tr key={r.student.studentId} style={{ borderBottom: '1px solid var(--line)' }}>
                      <td style={{ padding: '6px 4px', fontWeight: 700 }}>
                        {r.position !== null ? fmtNum(r.position, lang) : <span style={{ color: 'var(--muted)' }}>—</span>}
                      </td>
                      <td style={{ padding: '6px 4px' }}>{fmtNum(r.student.rollNo, lang)}</td>
                      <td style={{ padding: '6px 4px' }}>
                        <Link to={`/students/${r.student.studentId}`}>{studentDisplayName(r.student, lang)}</Link>
                        {r.tabulation.incomplete && (
                          <span style={{ color: 'var(--muted)' }}> · {bi('marks not all in', 'সব নম্বর এন্ট্রি হয়নি', lang)}</span>
                        )}
                      </td>
                      {streamed && (
                        <td style={{ padding: '6px 4px', color: 'var(--muted)' }}>
                          {groupShort(r.student.groupName, lang)}
                        </td>
                      )}
                      <td style={{
                        padding: '6px 4px', textAlign: 'right',
                        fontWeight: r.tabulation.incomplete ? 400 : 700,
                        color: r.tabulation.incomplete
                          ? 'var(--muted)'
                          : r.tabulation.letter === 'F' ? 'var(--bad)' : undefined,
                      }}>
                        {r.tabulation.incomplete && r.merit.gpa !== null
                          ? `(${fmtNum(gpaText(r.merit.gpa), lang)})`
                          : fmtNum(gpaText(r.tabulation.gpa), lang)}
                      </td>
                      <td style={{
                        padding: '6px 4px', textAlign: 'center',
                        color: r.tabulation.incomplete
                          ? 'var(--muted)'
                          : r.tabulation.letter === 'F' ? 'var(--bad)' : undefined,
                      }}>
                        {r.tabulation.incomplete ? '·' : r.tabulation.letter}
                      </td>
                      <td style={{ padding: '6px 4px', textAlign: 'right' }}>
                        {fmtMark(r.merit.total, lang)}
                      </td>
                      <td style={{
                        padding: '6px 4px', textAlign: 'right',
                        color: r.merit.failed > 0 ? 'var(--bad)' : 'var(--muted)',
                      }}>
                        {r.merit.failed > 0 ? fmtNum(r.merit.failed, lang) : '—'}
                      </td>
                      {tiePaper && (
                        <td style={{ padding: '6px 4px', textAlign: 'right' }}>
                          {fmtMark(r.merit.firstPaper, lang)}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>

              <p style={{ color: 'var(--muted)', fontSize: 12, marginTop: 10 }}>
                {lang === 'bn' ? (
                  <>
                    অবস্থান এই ক্রমে নির্ধারণ করা হয়, প্রতিটি ধাপ কেবল আগেরটি সমান হলেই
                    ব্যবহৃত হয়: <strong>জিপিএ</strong> বেশি যার, তিনি আগে; তারপর{' '}
                    <strong>কম বিষয়ে অকৃতকার্য</strong>, যা একজন অকৃতকার্য শিক্ষার্থীকে
                    আরেকজন থেকে আলাদা করে, অন্য কাউকে নয়; তারপর <strong>মোট নম্বর</strong>;
                    তারপর{' '}
                    <strong>{tiePaper ? subjectDisplayName(tiePaper, lang) : 'প্রথম পত্র'}</strong>;
                    আর শেষে <strong>রোল</strong>, যা অনন্য, তাই প্রতিটি অবস্থানে একটি মাত্র
                    নাম থাকে, কেউ অবস্থান ভাগ করে না। যাঁর সব নম্বর এখনো আসেনি, তাঁকেও ক্রমে
                    রাখা হয়: প্রতিটি ফাঁকা ঘর শূন্য ধরা হয়, এবং তাঁর জিপিএ{' '}
                    <strong>বন্ধনীতে</strong> দেখানো হয়, কারণ এই তালিকা ওই সংখ্যার ভিত্তিতেই
                    সাজানো হয়েছে, সেটি তাঁর ফলাফল নয় — ফলাফল এখনো নির্ধারিত হয়নি, এবং তাঁর
                    গ্রেডের জায়গায় বিন্দু রাখা হয়। বাকি নম্বর এলে বন্ধনীর জিপিএ বদলাবে।
                    {' '}
                    শূন্য পেলেই সবসময় বিষয়ে অকৃতকার্য হয় না: ইংরেজি ১ম ও ২য় পত্র মিলে ২০০
                    নম্বরের একটি বিষয়, তাই দ্বিতীয় পত্রের অপেক্ষায় থাকা শিক্ষার্থীকে জোড়া
                    পত্রের মধ্যে প্রথমটিতে পাওয়া নম্বর দিয়েই ক্রমে রাখা হয়, এবং তিনি সব
                    পত্রে পরীক্ষা দিয়ে অকৃতকার্য হওয়া শিক্ষার্থীর উপরে থাকতে পারেন।{' '}
                    <strong>অকৃতকার্য</strong> কলামে সেই বিষয়গুলো গণনা করা হয়, যেগুলোতে শূন্য
                    পাওয়ায় অকৃতকার্য হয়েছে।
                  </>
                ) : (
                  <>
                    Position is decided in this order, each step used only when the one
                    before it is level: <strong>GPA</strong> highest first; then{' '}
                    <strong>fewer subjects failed</strong>, which separates one failing
                    student from another and nobody else; then <strong>total marks</strong>;
                    then <strong>{tiePaper ? tiePaper.subjectName : 'the first paper'}</strong>;
                    and last the <strong>roll</strong>, which is unique, so every position is
                    a single name and none is shared. A student whose marks are not all in
                    is still ranked: each blank counts as a zero, and their GPA is shown{' '}
                    <strong>in brackets</strong> because it is the figure this list was
                    ordered on, not their result — the result is not decided, and their
                    grade is left as a dot. A bracketed GPA will move as the remaining marks
                    arrive.
                    {' '}
                    A zero does not always fail a subject: English 1st and 2nd Paper are one
                    subject out of 200, so a student waiting on the second paper is ranked on
                    what the first scored out of the pair, and may still come out above a
                    student who sat everything and failed it. The <strong>failed</strong>{' '}
                    column counts the subjects a zero did fail.
                  </>
                )}
              </p>
            </>
          )}

          {!busy && rows.length === 0 && (
            <p style={{ color: 'var(--muted)', margin: 0 }}>{bi('No students in this section.', 'এই শাখায় কোনো শিক্ষার্থী নেই।', lang)}</p>
          )}

          {rows.length > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 48 }}>
              <div style={{ borderTop: '1px solid #000', paddingTop: 4, fontSize: 13 }}>
                {bi('Class Teacher', 'শ্রেণি শিক্ষক', lang)}
              </div>
              <div style={{ borderTop: '1px solid #000', paddingTop: 4, fontSize: 13 }}>
                {bi('Head Teacher', 'প্রধান শিক্ষক', lang)}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Per-subject statistics, printed on its own page after the tabulation */}
      {!busy && rows.length > 0 && view === 'tabulation' && (
        <div className="card tabulation-subject-page">
          <div className="print-sheet">
            <div className="print-only" style={{ textAlign: 'center', marginBottom: 12 }}>
              <div style={{ fontSize: 19, fontWeight: 800 }}>
                {schoolNameFor(school?.instituteName, school?.instituteNameBn, lang) || tr('School', lang)}
              </div>
              <div style={{ fontWeight: 700 }}>
                {bi('SUBJECT-WISE SUMMARY', 'বিষয়ভিত্তিক সারসংক্ষেপ', lang)}{exam ? ` — ${lang === 'bn' ? trExamName(`${exam.examName} ${exam.examYear}`, lang) : `${exam.examName.toUpperCase()} ${exam.examYear}`}` : ''}
              </div>
              <div style={{ fontSize: 14, fontWeight: 700 }}>{section ? trClassName(section.displayName, lang) : ''}</div>
            </div>

            <h2 style={{ marginTop: 0 }}>{bi('By subject', 'বিষয় অনুযায়ী', lang)}</h2>
            <table
              className="ruled"
              style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}
            >
              <thead>
                <tr style={{ borderBottom: '1px solid var(--line)', textAlign: 'left' }}>
                  <th style={{ padding: '5px 4px' }}>{tr('Subject', lang)}</th>
                  <th style={{ padding: '5px 4px', textAlign: 'right' }}>{bi('Sat', 'অংশগ্রহণ', lang)}</th>
                  <th style={{ padding: '5px 4px', textAlign: 'right' }}>{tr('Highest', lang)}</th>
                  <th style={{ padding: '5px 4px', textAlign: 'right' }}>{bi('Lowest', 'সর্বনিম্ন', lang)}</th>
                  <th style={{ padding: '5px 4px', textAlign: 'right' }}>{tr('Average', lang)}</th>
                  <th style={{ padding: '5px 4px', textAlign: 'right' }}>{tr('Passed', lang)}</th>
                  <th style={{ padding: '5px 4px', textAlign: 'right' }}>{tr('Failed', lang)}</th>
                  <th style={{ padding: '5px 4px', textAlign: 'right' }}>{bi('Pass %', 'পাসের হার', lang)}</th>
                </tr>
              </thead>
              <tbody>
                {stats.map((s) => {
                  const sat = s.passed + s.failed;
                  const passPct = sat > 0
                    ? `${fmtNum(Math.round((s.passed / sat) * 1000) / 10, lang)}%`
                    : '—';
                  return (
                    <tr key={s.subjectId} style={{ borderBottom: '1px solid var(--line-soft)' }}>
                      <td style={{ padding: '4px' }}>{subjectDisplayName(subjectByName.get(s.subjectName) ?? s.subjectName, lang)}</td>
                      <td style={{ padding: '4px', textAlign: 'right' }}>{fmtNum(sat, lang)}</td>
                      <td style={{ padding: '4px', textAlign: 'right' }}>{fmtNum(s.highest, lang)}</td>
                      <td style={{ padding: '4px', textAlign: 'right' }}>{fmtNum(s.lowest, lang)}</td>
                      <td style={{ padding: '4px', textAlign: 'right' }}>{fmtNum(s.average, lang)}</td>
                      <td style={{ padding: '4px', textAlign: 'right' }}>{fmtNum(s.passed, lang)}</td>
                      <td style={{
                        padding: '4px', textAlign: 'right',
                        color: s.failed ? 'var(--bad)' : undefined,
                      }}>
                        {fmtNum(s.failed, lang)}
                      </td>
                      <td style={{ padding: '4px', textAlign: 'right', fontWeight: 700 }}>
                        {passPct}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p style={{ color: 'var(--muted)', fontSize: 12, marginTop: 8, marginBottom: 0 }}>
              {bi(
                'Only the students who sit a subject are counted in its row. A mark not entered is ignored; an absence counts as a fail.',
                'কোনো বিষয়ের সারিতে শুধু ওই বিষয়ে পরীক্ষা দেওয়া শিক্ষার্থীদেরই গণনা করা হয়। এন্ট্রি না হওয়া নম্বর উপেক্ষা করা হয়; অনুপস্থিতি অকৃতকার্য হিসেবে গণনা হয়।',
                lang,
              )}
            </p>
          </div>
        </div>
      )}

      {/* Per-subject grading summary (A+ through F), printed on its own page */}
      {!busy && rows.length > 0 && view === 'tabulation' && (
        <div className="card tabulation-subject-page">
          <div className="print-sheet">
            <div className="print-only" style={{ textAlign: 'center', marginBottom: 12 }}>
              <div style={{ fontSize: 19, fontWeight: 800 }}>
                {schoolNameFor(school?.instituteName, school?.instituteNameBn, lang) || tr('School', lang)}
              </div>
              <div style={{ fontWeight: 700 }}>
                {bi('SUBJECT-WISE GRADING SUMMARY', 'বিষয়ভিত্তিক গ্রেড সারসংক্ষেপ', lang)}{exam ? ` — ${lang === 'bn' ? trExamName(`${exam.examName} ${exam.examYear}`, lang) : `${exam.examName.toUpperCase()} ${exam.examYear}`}` : ''}
              </div>
              <div style={{ fontSize: 14, fontWeight: 700 }}>{section ? trClassName(section.displayName, lang) : ''}</div>
            </div>

            <h2 style={{ marginTop: 0 }}>{bi('Subject grading summary', 'বিষয়ভিত্তিক গ্রেড সারসংক্ষেপ', lang)}</h2>
            <table
              className="ruled"
              style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}
            >
              <thead>
                <tr style={{ borderBottom: '1px solid var(--line)', textAlign: 'left' }}>
                  <th style={{ padding: '5px 4px' }}>{tr('Subject', lang)}</th>
                  <th style={{ padding: '5px 4px', textAlign: 'right' }}>{bi('Sat', 'অংশগ্রহণ', lang)}</th>
                  {GRADE_LETTERS.map((g) => (
                    <th key={g} style={{ padding: '5px 4px', textAlign: 'right' }}>{g}</th>
                  ))}
                  <th style={{ padding: '5px 4px', textAlign: 'right' }}>{bi('Pass %', 'পাসের হার', lang)}</th>
                </tr>
              </thead>
              <tbody>
                {stats.map((s) => {
                  const sat = s.passed + s.failed;
                  const passPct = sat > 0
                    ? `${fmtNum(Math.round((s.passed / sat) * 1000) / 10, lang)}%`
                    : '—';
                  return (
                    <tr key={s.subjectId} style={{ borderBottom: '1px solid var(--line-soft)' }}>
                      <td style={{ padding: '4px' }}>{subjectDisplayName(s.subjectName, lang)}</td>
                      <td style={{ padding: '4px', textAlign: 'right' }}>{fmtNum(sat, lang)}</td>
                      {GRADE_LETTERS.map((g) => {
                        const cnt = s.grades[g] ?? 0;
                        return (
                          <td
                            key={g}
                            style={{
                              padding: '4px',
                              textAlign: 'right',
                              fontWeight: cnt > 0 ? 700 : undefined,
                              color: cnt === 0
                                ? 'var(--muted)'
                                : g === 'F'
                                  ? 'var(--bad)'
                                  : undefined,
                            }}
                          >
                            {fmtNum(cnt, lang)}
                          </td>
                        );
                      })}
                      <td style={{ padding: '4px', textAlign: 'right', fontWeight: 700 }}>
                        {passPct}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p style={{ color: 'var(--muted)', fontSize: 12, marginTop: 8, marginBottom: 0 }}>
              {bi(
                'Counts show how many students earned each grade in every subject. Absences are counted under F; unentered marks are excluded.',
                'সংখ্যাগুলো দেখায় প্রতিটি বিষয়ে কতজন শিক্ষার্থী কোন গ্রেড পেয়েছেন। অনুপস্থিতি F-এর মধ্যে গণনা করা হয়; এন্ট্রি না হওয়া নম্বর বাদ দেওয়া হয়।',
                lang,
              )}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
