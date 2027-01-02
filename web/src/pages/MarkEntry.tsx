import { useEffect, useState } from 'react';
import { type SchoolClass, listClasses } from '../data/attendance';
import { getSettings } from '../data/admin';
import { useAuth } from '../auth';
import { currentYear } from '../data/fees';
import { normalizeSessionYear } from '../data/session';
import { useErrorSound } from '../errorsound';
import { canEnterMarks, classesFor, subjectsFor } from '../data/teaching';
import {
  type Exam,
  type ResultRow,
  type Subject,
  listExams,
  listSubjects,
  marksForExam,
  saveMarks,
  sitsSubject,
  subjectsForClass,
} from '../data/exams';
import {
  type PartsSheet,
  MARK_HEADINGS,
  parseMarkParts,
  singleMark,
} from '../data/batch';
import { SHEET_ACCEPT, readSheetGrid } from '../data/sheet';
import {
  type TemplateStudent,
  templateFileName,
  templateRows,
} from '../data/marktemplate';
// `save` here would collide with this page's own save() for marks.
import { safeFileName, save as saveFile, xlsxOf, zip } from '../data/xlsx';
import { gradeForSubject, passRate, tallyPaper } from '../data/grading';
import {
  type Typed,
  blankTyped,
  examEntryLockReason,
  examLockMessage,
  markFieldError,
  numOrNull,
  overMax,
  papersFor,
  partsAndTotal,
  typedFrom,
} from '../data/markentry';
import { cleanMark } from '../data/quickentry';
import { bi, fmtMark, fmtNum, studentDisplayName, subjectDisplayName, tr, trClassName, trExamName, trPart, useLang } from '../i18n';
import { blockInvalidMoveOnBlur, blockInvalidMoveOnKeyDown } from '../markinput';
import { type StudentDetail, findStudents } from '../data/people';

/** One student's boxes for this subject — the shared shape, so the two mark
 * entry screens and both apps agree on what a typed box means. */
type Entry = Typed;

/**
 * Enter moves straight down the column, to the same box for the next student.
 *
 * That is the whole point of a quick entry: a teacher with a bundle of scripts
 * types a number, presses Enter, types the next, and never reaches for the
 * mouse. Tab still moves across the row, for the two or three parts of one
 * student's paper.
 */
function downOnEnter(ev: React.KeyboardEvent, row: number, col: number) {
  if (ev.key !== 'Enter') return;
  ev.preventDefault();
  const next = document.getElementById(`mk-${row + 1}-${col}`) as HTMLInputElement | null;
  if (next) { next.focus(); next.select(); }
}

export default function MarkEntry() {
  const lang = useLang();
  const [exams, setExams] = useState<Exam[]>([]);
  const { access } = useAuth();
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);

  const [examId, setExamId] = useState('');
  const [activeSession, setActiveSession] = useState(currentYear());
  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');

  const [students, setStudents] = useState<StudentDetail[]>([]);
  // Every subject's marks for this exam and class, not only the subject on
  // screen: the sheets below are offered for all of them at once, and the
  // page has already paid for the query.
  const [allMarks, setAllMarks] = useState<ResultRow[]>([]);
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [busy, setBusy] = useState(true);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  // Say it out loud too: a teacher entering marks is looking at the script,
  // not at the screen, so a red box alone can go unread for several entries.
  useErrorSound(problem);


  useEffect(() => {
    Promise.all([listExams(), listSubjects(), listClasses(), getSettings().catch(() => null)])
      .then(([e, s, c, settings]) => {
        const sess = normalizeSessionYear(settings?.sessionLabel, currentYear());
        setActiveSession(sess);
        // Published exams are finished business: they do not appear in
        // mark entry at all. Unpublishing on Results brings one back.
        const open = e.filter((x) => !x.published);
        setExams(open);
        setSubjects(s);
        setClasses(c);
        setExamId(open.find((x) => !examEntryLockReason(x, sess))?.examId ?? open[0]?.examId ?? '');
        // A teacher is offered only the classes they hold a paper in, so the
        // page cannot start on one whose save would be refused.
        setClassId(classesFor(access, c)[0]?.classId ?? '');
      })
      .catch(() => setProblem(bi('Could not read the exams.', 'পরীক্ষার তালিকা লোড করা যায়নি।', lang)))
      .finally(() => setBusy(false));
  }, [access]);

  const exam = exams.find((e) => e.examId === examId);
  const lockReason = examEntryLockReason(exam, activeSession);
  const lockMessage = !exam || !lockReason
    ? null
    : lockReason === 'published'
      ? bi(
          'This exam is published. Mark entry fields are hidden until an administrator unpublishes it.',
          'এই পরীক্ষাটি প্রকাশিত। অ্যাডমিন প্রকাশনা প্রত্যাহার না করা পর্যন্ত নম্বর এন্ট্রি বন্ধ থাকবে।',
          lang,
        )
      : bi(
          examLockMessage(exam, activeSession) ?? '',
          `${trExamName(`${exam.examName} ${exam.examYear}`, lang)} পূর্ববর্তী শিক্ষাবর্ষের (বর্তমান শিক্ষাবর্ষ ${fmtNum(normalizeSessionYear(activeSession, ''), lang)})। পূর্ববর্তী শিক্ষাবর্ষের নম্বর এন্ট্রি বন্ধ।`,
          lang,
        );
  const trClassDisplay = (raw: string) => (raw.includes(' - ')
    ? raw.split(' - ').map((p, i) => (i === 0 ? trClassName(p, lang) : tr(p, lang))).join(' - ')
    : trClassName(raw, lang));
  const section = classes.find((c) => c.classId === classId);
  const className = students[0]?.className ?? '';
  // Two filters, in this order: what this CLASS sits, then what this PERSON
  // may save. The rule refuses the rest anyway; this spares a teacher from
  // typing forty marks into a paper that was never going to be accepted.
  const myClasses = classesFor(access, classes);
  const noPapers = access.kind === 'staff'
    && (access.role === 'TEACHER' || access.role === 'CLASS_TEACHER')
    && myClasses.length === 0;
  const classSubjects = subjectsFor(
    access,
    classId,
    className ? subjectsForClass(subjects, className) : subjects,
  );
  const subject = classSubjects.find((s) => s.subjectId === subjectId);

  /**
   * The students who actually sit this paper.
   *
   * A Science paper is not handed to the Humanities half of the class, and a
   * sheet that listed them would invite a mark for a paper they never sat —
   * which the tabulation would then have to explain away.
   */
  const sitters = subject
    ? students.filter((s) => sitsSubject(subject, s))
    : students;
  const notSitting = students.length - sitters.length;

  const [zipping, setZipping] = useState(false);
  /**
   * Blank form, or the same form with the marks already in it?
   *
   * One switch rather than four buttons. The filled sheet is the blank one
   * with its boxes filled, reads back through the same parser, and is how a
   * teacher corrects a mark in Excel and uploads it — so they belong on the
   * same pair of buttons, not in separate corners of the page.
   */
  const [withMarks, setWithMarks] = useState(false);

  /** One student's row for a sheet: the roll, who they are, what is entered. */
  const rowsFor = (s: Subject, who: StudentDetail[]): TemplateStudent[] =>
    who.map((st) => {
      const got = allMarks.find(
        (m) => m.subjectId === s.subjectId && m.studentId === st.studentId,
      );
      return {
        rollNo: st.rollNo,
        fullName: st.fullName,
        groupName: st.groupName ?? undefined,
        entered: got
          ? { parts: got.parts ?? undefined, total: got.marks, absent: got.absent }
          : undefined,
      };
    });

  /** The form for the subject on screen, with this section's rolls. */
  function downloadForm() {
    if (!subject) return;
    const label = section?.displayName ?? className;
    saveFile(
      safeFileName(templateFileName(label, subject.subjectName, withMarks)),
      xlsxOf(templateRows(subject, rowsFor(subject, sitters), label, withMarks)),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
  }

  /**
   * Where the printable paper form lives, for a LINK rather than a click
   * handler.
   *
   * It opens in a tab of its own, because this page can be holding a column of
   * marks that have been typed and not yet saved and leaving it to look at a
   * printout would throw them away. A real link rather than window.open: a
   * popup blocker cannot eat it, and it can be opened with a middle click like
   * anything else. Leaving `forSubject` out asks for every subject the class
   * sits, one sheet each.
   */
  function formHref(forSubject?: string): string {
    if (!classId || !examId) return '';
    const q = new URLSearchParams({ exam: examId, class: classId });
    if (forSubject) q.set('subject', forSubject);
    return `/marks/form?${q}`;
  }

  /**
   * One sheet per subject this class takes, as a single zip.
   *
   * Each sheet carries only the students who SIT that paper — the same rule
   * the grid below uses — so the Humanities half of a year is not handed a
   * Physics sheet to leave blank.
   */
  function downloadAllForms() {
    const label = section?.displayName ?? className;
    setZipping(true);
    try {
      const files = classSubjects.map((s) => ({
        name: safeFileName(templateFileName(label, s.subjectName, withMarks)),
        data: xlsxOf(templateRows(
          s,
          rowsFor(s, students.filter((st) => sitsSubject(s, st))),
          label,
          withMarks,
        )),
      }));
      saveFile(
        `${safeFileName(label)} — ${withMarks ? 'marks entered' : 'blank mark sheets'}.zip`,
        zip(files),
        'application/zip',
      );
    } finally {
      setZipping(false);
    }
  }

  // the roll, and whatever has already been entered for this exam + subject
  useEffect(() => {
    if (!classId || !examId) return;
    let live = true;
    setBusy(true);
    (async () => {
      try {
        const [roll, marks] = await Promise.all([
          findStudents(classId, ''),
          marksForExam(examId, classId),
        ]);
        if (!live) return;
        setStudents(roll);
        setAllMarks(marks);
        const mine = marks.filter((m) => m.subjectId === subjectId);
        setEntries(Object.fromEntries(roll.map((s) => {
          const got = mine.find((m) => m.studentId === s.studentId);
          return [s.studentId, typedFrom(got?.marks, got?.parts, got?.absent ?? false)];
        })));
        setProblem('');
        setPartsRead(null);
      } catch {
        if (live) setProblem(bi('Could not load the marks.', 'নম্বর লোড করা যায়নি।', lang));
      } finally {
        if (live) setBusy(false);
      }
    })();
    return () => { live = false; };
  }, [classId, examId, subjectId]);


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

  // pick a sensible subject once the class is known
  useEffect(() => {
    if (!classSubjects.length) { setSubjectId(''); return; }
    if (!classSubjects.some((s) => s.subjectId === subjectId)) {
      setSubjectId(classSubjects[0].subjectId);
    }
    // classId matters now: the subjects offered depend on which section it is,
    // because a teacher's papers are per section. Two sections of the same
    // class name would otherwise keep the first one's list.
  }, [className, classId, subjects]);

  /** A chosen file only fills the box; the boxes are still filled by hand. */
  // A spreadsheet of parts, for a subject marked in CQ/MCQ/Prac.
  const [partsRead, setPartsRead] = useState<PartsSheet | null>(null);
  const [partsFilled, setPartsFilled] = useState(0);
  // Rolls the file named that this section has not got.
  const [strangers, setStrangers] = useState<number[]>([]);

  /**
   * A spreadsheet with one column per part, into the boxes below.
   *
   * Filling is not saving: this changes what is on screen, and the ordinary
   * Save marks button is still the only thing that writes anything.
   */
  // The mark columns this paper wants in a spreadsheet.
  const parts = (subject?.components ?? []).map((c) => c.name);

  async function pickPartsFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !subject) return;
    setPartsRead(null); setProblem(''); setNote('');

    // A paper marked in parts wants a column per part; a paper marked out of
    // one number wants whichever word the sheet used for it.
    const comps = (subject.components ?? []).map((c) => c.name);
    const wanted = comps.length ? comps : MARK_HEADINGS;

    let got;
    try {
      got = parseMarkParts(await readSheetGrid(file), wanted);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : bi('That file could not be read.', 'ফাইলটি পড়া যায়নি।', lang));
      return;
    }
    setPartsRead(got);
    if (got.problem) return;

    const byRoll = new Map(sitters.map((s) => [s.rollNo, s.studentId]));
    let filled = 0;
    const strangers: number[] = [];
    const next: Record<string, Typed> = {};
    for (const row of got.rows) {
      const id = row.rollNo === null ? undefined : byRoll.get(row.rollNo);
      // A roll this section has not got is left alone rather than guessed at
      // -- but it is SAID, not silently dropped. A sheet of the wrong class's
      // rolls would otherwise report "4 students filled in" off five rows and
      // leave the teacher to notice the missing one themselves.
      if (!id) {
        if (row.rollNo !== null) strangers.push(row.rollNo);
        continue;
      }
      const was = entries[id] ?? blankTyped();

      if (comps.length) {
        const parts = { ...was.parts };
        for (const [name, v] of Object.entries(row.parts)) parts[name] = String(v);
        next[id] = { ...was, parts, absent: row.absent };
      } else {
        const one = singleMark(row);
        if (one === null && !row.absent) continue;
        next[id] = {
          ...was,
          marks: one === null ? '' : String(one),
          absent: row.absent,
        };
      }
      filled += 1;
    }
    setPartsFilled(filled);
    setStrangers(strangers);
    if (filled > 0) setEntries((was) => ({ ...was, ...next }));
  }

  async function save() {
    if (!exam || !subject) return;
    if (lockMessage) {
      setProblem(lockMessage);
      return;
    }
    if (over > 0) {
      setProblem(bi('Fix the invalid mark fields before saving.', 'সংরক্ষণের আগে ভুল নম্বরগুলো ঠিক করুন।', lang));
      return;
    }
    // Says in words what the rule would otherwise say as a bare refusal.
    if (!canEnterMarks(access, classId, subject.subjectId)) {
      setProblem(bi(
        'That paper is not yours to enter. Ask an administrator to add it to your papers.',
        'এই বিষয়ের নম্বর এন্ট্রির অনুমতি আপনার নেই। অ্যাডমিনকে আপনার বিষয় তালিকায় যোগ করতে বলুন।',
        lang,
      ));
      return;
    }
    setBusy(true); setProblem(''); setNote('');
    try {
      const rows: ResultRow[] = sitters.map((s) => {
        const e = entries[s.studentId] ?? blankTyped();
        const { parts, marks } = partsAndTotal(subject, e);
        return {
          examId, studentId: s.studentId, subjectId: subject.subjectId,
          subjectName: subject.subjectName,
          marks,
          parts,
          absent: e.absent,
          classId, rollNo: s.rollNo,
          fullMarks: subject.fullMarks,
          isOptional: subject.isOptional,
        };
      });
      await saveMarks(rows);
      setNote(bi(
        `${rows.length} mark${rows.length === 1 ? '' : 's'} saved.`,
        `${fmtNum(rows.length, lang)}টি নম্বর সংরক্ষিত হয়েছে।`,
        lang,
      ));
    } catch {
      setProblem(bi(
        'That save was refused. Only a teacher or the head may enter marks.',
        'সংরক্ষণ বাতিল হয়েছে। শুধু শিক্ষক বা প্রধান শিক্ষক নম্বর এন্ট্রি করতে পারেন।',
        lang,
      ));
    }
    setBusy(false);
  }

  const over = subject
    ? sitters.filter((s) => overMax(subject, entries[s.studentId] ?? blankTyped())).length
    : 0;

  // A mark above the paper's full marks never reaches `problem`: it is worked
  // out live as the teacher types and shown in its own box, which is why it
  // needs saying separately. Deliberately "is anything over" and not the
  // count -- correcting one of three bad marks must not sound like a fourth.
  useErrorSound(over > 0 ? bi('a mark is above the full marks', 'একটি নম্বর পূর্ণমানের বেশি', lang) : '');

  /**
   * How this paper is going: who is still to be marked, and how the class did.
   *
   * Counted from what is ON SCREEN, not from what has been saved, so the
   * figures move as the marks are typed and a teacher can see the last few
   * stragglers go. Built the same way each row builds its own grade, so the
   * tally and the grade beside a name can never disagree.
   */
  const tally = subject
    ? tallyPaper(sitters.map((s) => {
      const e = entries[s.studentId] ?? blankTyped();
      const got = partsAndTotal(subject, e);
      return {
        subjectId: subject.subjectId,
        subjectName: subject.subjectName,
        fullMarks: subject.fullMarks,
        marks: got.marks,
        parts: got.parts ?? undefined,
        components: subject.components?.length ? subject.components : undefined,
        absent: e.absent,
      };
    }))
    : null;

  /**
   * How EVERY subject in this section is going, not only the one being typed.
   *
   * The page already fetched every subject's marks for the spreadsheets, so
   * this costs one pass over rows that are already in hand. It reads what has
   * been SAVED -- except for the paper on screen, which reads what is on
   * screen, so this table and the row of figures above the names can never
   * contradict each other while somebody is typing.
   */
  const perSubject = papersFor(classSubjects, students, allMarks)
    .map((p) => ({
      subject: p.subject,
      tally: p.subject.subjectId === subjectId && tally ? tally : tallyPaper(p.marks),
      live: p.subject.subjectId === subjectId && !!tally,
    }));

  return (
    <div className="wrap">
      <div className="card">
        <h1>{tr('Mark entry', lang)}</h1>
        {!busy && exams.length === 0 && (
          <p className="callout" style={{ marginTop: 0 }}>
            {bi(
              'Every exam is published, so there is nothing to enter marks for. Published exams no longer appear here; an administrator can unpublish one on the Results page if marks must change.',
              'সব পরীক্ষার ফলাফল প্রকাশিত, তাই নম্বর এন্ট্রির কিছু নেই। প্রকাশিত পরীক্ষা এখানে আর দেখানো হয় না; নম্বর বদলাতে হলে অ্যাডমিন ফলাফল পাতা থেকে প্রকাশনা তুলে নিতে পারেন।',
              lang,
            )}
          </p>
        )}
        <h2>
          {exam ? trExamName(`${exam.examName} ${exam.examYear}`, lang) : bi('Pick an exam', 'পরীক্ষা নির্বাচন করুন', lang)}
          {section ? ` · ${trClassDisplay(section.displayName)}` : ''}
          {subject ? ` · ${subjectDisplayName(subject, lang)}` : ''}
        </h2>

        {noPapers && (
          <p className="callout bad" style={{ marginTop: 0 }}>
            <strong>{bi('No papers have been given to you yet.', 'আপনাকে এখনো কোনো বিষয়ের দায়িত্ব দেওয়া হয়নি।', lang)}</strong>{' '}
            {bi(
              'Marks are entered one paper at a time, and an administrator decides which are yours on “Who can sign in”. Attendance and student lookup work as usual meanwhile.',
              'নম্বর এন্ট্রি বিষয়ভিত্তিক হয় এবং “ব্যবহারকারী ও অ্যাক্সেস” পাতায় অ্যাডমিন আপনার বিষয় নির্ধারণ করে দেবেন। তবে উপস্থিতি ও শিক্ষার্থী তালিকা স্বাভাবিকভাবে কাজ করবে।',
              lang,
            )}
          </p>
        )}

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="ex">{tr('Exam', lang)}</label>
            <select id="ex" value={examId} onChange={(e) => setExamId(e.target.value)}>
              {exams.map((e) => {
                const lock = examEntryLockReason(e, activeSession);
                const suffix = lock === 'published'
                  ? ` (${tr('Published', lang)})`
                  : lock === 'past_session'
                    ? bi(' (past session)', ' (পূর্ববর্তী সেশন)', lang)
                    : '';
                return (
                  <option key={e.examId} value={e.examId}>
                    {trExamName(`${e.examName} ${e.examYear}`, lang)}{suffix}
                  </option>
                );
              })}
            </select>
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="cl">{tr('Section', lang)}</label>
            <select id="cl" value={classId} onChange={(e) => setClassId(e.target.value)}>
              {myClasses.map((c) => (
                <option key={c.classId} value={c.classId}>{trClassDisplay(c.displayName)}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '2 1 180px' }}>
            <label htmlFor="su">{tr('Subject', lang)}</label>
            <select id="su" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
              {classSubjects.map((s) => (
                <option key={s.subjectId} value={s.subjectId}>
                  {subjectDisplayName(s, lang)}{s.isOptional ? ` (${bi('4th', '৪র্থ', lang)})` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {lockMessage && (
          <div className="err">
            {lockMessage}
          </div>
        )}
        {classSubjects.length === 0 && (
          <div className="err">
            {bi(
              'No subject is assigned to this class yet — set that up under Exams and subjects.',
              'এই শ্রেণির জন্য এখনো কোনো বিষয় নির্ধারিত হয়নি — ‘পরীক্ষা ও বিষয় সেটআপ’ থেকে যোগ করুন।',
              lang,
            )}
          </div>
        )}
        {problem && <div className="err">{problem}</div>}
      </div>

      {/*
        Every subject in this section, counted.

        Deliberately NOT hidden when a subject is empty: which papers have not
        been started is half of what this table is for, and a head asking "is
        Class 9 finished?" is asking exactly that. A dash means nothing has
        been entered, which is a different thing from a zero.
      */}
      {perSubject.length > 0 && (
        <div className="card">
          <h2>
            {bi(
              `Every subject in ${section?.displayName ?? 'this section'}`,
              `${section ? trClassDisplay(section.displayName) : 'এই শাখার'} সকল বিষয়`,
              lang,
            )}
          </h2>
          <p style={{ marginTop: 0, color: 'var(--muted)', fontSize: 14 }}>
            {bi(
              'As saved. The paper you are entering counts what is on screen, so it keeps step with the figures above the names.',
              'সংরক্ষিত তথ্য অনুযায়ী। বর্তমানে এন্ট্রিকৃত বিষয়টি স্ক্রিনের লাইভ হিসাব দেখাচ্ছে।',
              lang,
            )}
          </p>
          <div style={{ overflowX: 'auto' }}>
            <table className="subject-tally">
              <thead>
                <tr>
                  <th>{tr('Subject', lang)}</th>
                  <th>{bi('Sit', 'পরীক্ষার্থী', lang)}</th>
                  <th>{bi('Appeared', 'অংশগ্রহণ', lang)}</th>
                  <th>{tr('Passed', lang)}</th>
                  <th>{tr('Failed', lang)}</th>
                  <th>{tr('Absent', lang)}</th>
                  <th>{bi('To mark', 'বাকি', lang)}</th>
                  <th>{tr('Pass rate', lang)}</th>
                  <th>{tr('Highest', lang)}</th>
                  <th>{tr('Average', lang)}</th>
                </tr>
              </thead>
              <tbody>
                {perSubject.map(({ subject: sub, tally: t, live }) => {
                  const rate = passRate(t);
                  const started = t.appeared > 0 || t.absent > 0;
                  return (
                    <tr key={sub.subjectId}
                        className={sub.subjectId === subjectId ? 'here' : undefined}>
                      <td>
                        {subjectDisplayName(sub, lang)}{sub.isOptional ? ` (${bi('4th', '৪র্থ', lang)})` : ''}
                        {live && <span className="live-tag">{bi('being entered', 'এন্ট্রি হচ্ছে', lang)}</span>}
                      </td>
                      <td>{fmtNum(t.onRoll, lang)}</td>
                      <td>{started ? fmtNum(t.appeared, lang) : '—'}</td>
                      <td className="pass">{started ? fmtNum(t.passed, lang) : '—'}</td>
                      <td className="fail">{started ? fmtNum(t.failed, lang) : '—'}</td>
                      <td>{t.absent ? fmtNum(t.absent, lang) : '—'}</td>
                      <td className={t.waiting ? 'waiting' : undefined}>
                        {t.waiting ? fmtNum(t.waiting, lang) : '—'}
                      </td>
                      <td>{rate === null ? '—' : `${fmtNum(rate.toFixed(0), lang)}%`}</td>
                      <td>{t.highest !== null && t.highest !== undefined ? fmtMark(t.highest, lang) : '—'}</td>
                      <td>{t.average === null ? '—' : fmtMark(t.average.toFixed(1), lang)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/*
        ONE way in, for every paper: a spreadsheet.
      */}
      <div className="card">
        <h2>{bi('A spreadsheet of marks', 'স্প্রেডশিটে নম্বর এন্ট্রি', lang)}</h2>

        <div className="btn-row" style={{ marginBottom: 8 }}>
          <button className="ghost" disabled={!subject || !sitters.length}
                  onClick={downloadForm}>
            {withMarks
              ? bi(`${subject?.subjectName ?? 'this subject'} — with the marks entered`, `${subject ? subjectDisplayName(subject, lang) : 'এই বিষয়'} — প্রদত্ত নম্বরসহ`, lang)
              : bi(`Blank form for ${subject?.subjectName ?? 'this subject'}`, `${subject ? subjectDisplayName(subject, lang) : 'এই বিষয়ের'} খালি ফর্ম`, lang)}
          </button>
          <button className="ghost" disabled={!classSubjects.length || !students.length}
                  onClick={downloadAllForms}>
            {zipping
              ? bi('Building…', 'তৈরি হচ্ছে…', lang)
              : bi(
                  `Every subject in ${section?.displayName ?? 'this class'}${withMarks ? ', with marks' : ''}`,
                  `${section ? trClassDisplay(section.displayName) : 'এই শ্রেণির'} সকল বিষয়${withMarks ? ' (নম্বরসহ)' : ''}`,
                  lang,
                )}
          </button>
        </div>
        <label style={{
          display: 'flex', gap: 8, alignItems: 'baseline',
          margin: '0 0 12px', fontSize: 14, color: 'var(--ink)',
        }}>
          <input
            type="checkbox"
            style={{ width: 'auto', margin: 0 }}
            checked={withMarks}
            onChange={(e) => setWithMarks(e.target.checked)}
          />
          <span>
          {bi('Include the marks already entered', 'ইতোমধ্যে এন্ট্রি করা নম্বরগুলোসহ ডাউনলোড করুন', lang)}{' '}
          <span style={{ color: 'var(--muted)' }}>
            — {bi('correct a box and upload the file back to change that mark', 'ঘরে নম্বর সংশোধন করে ফাইলটি পুনরায় আপলোড করলে নম্বর পরিবর্তন হবে', lang)}
          </span>
          </span>
        </label>

        <div className="btn-row" style={{ marginBottom: 8 }}>
          <FormLink href={formHref(subject?.subjectId)}
                    ready={Boolean(subject) && sitters.length > 0}>
            {bi(
              `Print the paper form — ${subject?.subjectName ?? 'this subject'}`,
              `কাগজের নম্বর ফর্ম প্রিন্ট — ${subject ? subjectDisplayName(subject, lang) : 'এই বিষয়'}`,
              lang,
            )}
          </FormLink>
          <FormLink href={formHref()}
                    ready={classSubjects.length > 0 && students.length > 0}>
            {bi('Paper form for every subject', 'সকল বিষয়ের কাগজের ফর্ম', lang)}
          </FormLink>
        </div>
        <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--muted)' }}>
          {bi(
            "Opens the marks laid out like the school's own pad, ready to print or save as PDF. For filing beside the handwritten sheet — to change a mark, use the spreadsheet above.",
            'বিদ্যালয়ের নিজস্ব প্যাডের আদলে প্রদত্ত নম্বরসহ ফর্ম খুলবে, যা প্রিন্ট বা পিডিএফ করা যাবে। নম্বর পরিবর্তন করতে উপরের স্প্রেডশিট ব্যবহার করুন।',
            lang,
          )}
        </p>
        {!lockReason && (
          <>
            <p style={{ color: 'var(--muted)', fontSize: 14, margin: '0 0 10px' }}>
              {parts.length
                ? bi(
                    `${subject?.subjectName} is marked in ${parts.join(' and ')}, so the sheet needs a column for each.`,
                    `${subject ? subjectDisplayName(subject, lang) : ''} বিষয়ে ${parts.map((p) => trPart(p, lang)).join(' ও ')} অংশ রয়েছে, তাই শিটে প্রতিটির আলাদা কলাম থাকতে হবে।`,
                    lang,
                  )
                : bi('Marks for a whole section at once, off an .xlsx or a CSV.', 'একটি .xlsx বা CSV ফাইল থেকে পুরো শাখার নম্বর একসাথে এন্ট্রি করুন।', lang)}
              {' '}{bi('Nothing is saved until you press Save marks.', '‘নম্বর সংরক্ষণ করুন’ বোতামে চাপ না দেওয়া পর্যন্ত কিছু সংরক্ষিত হবে না।', lang)}
            </p>

            <label htmlFor="pfile">{bi('An Excel file (.xlsx) or a CSV', 'এক্সেল ফাইল (.xlsx) বা CSV', lang)}</label>
            <input id="pfile" type="file" accept={SHEET_ACCEPT} onChange={pickPartsFile} />

            <p style={{ color: 'var(--muted)', fontSize: 13, margin: '10px 0 0' }}>
              {lang === 'bn' ? (
                <>
                  প্রথম সারিতে কলামের শিরোনাম, তারপর প্রতি শিক্ষার্থীর সারি: <strong>Roll</strong>, তারপর{' '}
                  {parts.length
                    ? parts.map((c) => <strong key={c}>{c} </strong>)
                    : <strong>Marks</strong>}
                  {parts.length ? <> এবং চাইলে <strong>Total</strong> কলাম — অংশগুলো থেকেই মোট নম্বর হিসাব হবে।</> : null}
                  {' '}অনুপস্থিতির জন্য <strong>A</strong> লিখুন। নম্বর না থাকলে ০ না লিখে ঘরটি খালি রাখুন।
                </>
              ) : (
                <>
                  One heading row, then a row per student: <strong>Roll</strong>, then{' '}
                  {parts.length
                    ? parts.map((c) => <strong key={c}>{c} </strong>)
                    : <strong>Marks</strong>}
                  {parts.length ? <>and a <strong>Total</strong> if you like — it is ignored
                    here, because it is worked out from the parts.</> : null}
                  {' '}Write <strong>A</strong> for absent. Leave a box empty rather than
                  writing 0 in it: a zero is a mark.
                </>
              )}
            </p>

            {partsRead && (
              <>
                {partsRead.problem && <div className="err">{partsRead.problem}</div>}
                {!partsRead.problem && (
                  <p style={{ margin: '12px 0 0' }} className="good">
                    <strong>
                      {bi(
                        `${partsFilled} student${partsFilled === 1 ? '' : 's'} filled in`,
                        `${fmtNum(partsFilled, lang)} জন শিক্ষার্থীর নম্বর পূরণ হয়েছে`,
                        lang,
                      )}
                    </strong>{' '}
                    <span style={{ color: 'var(--muted)' }}>
                      {bi(
                        `from ${Object.keys(partsRead.columns).join(' and ')}. Check them below, then press Save marks.`,
                        `(${Object.keys(partsRead.columns).join(', ')})। নিচে যাচাই করে ‘নম্বর সংরক্ষণ করুন’ চাপুন।`,
                        lang,
                      )}
                    </span>
                  </p>
                )}
                {strangers.length > 0 && (
                  <p className="warn" style={{ margin: '6px 0 0', fontSize: 13 }}>
                    {bi(
                      `This section has no roll ${strangers.join(', ')} — those rows were left out. Is the file for a different class?`,
                      `এই শাখায় ${strangers.map((n) => fmtNum(n, lang)).join(', ')} রোল নেই — ওই সারিগুলো বাদ দেওয়া হয়েছে। ফাইলটি কি অন্য শ্রেণির?`,
                      lang,
                    )}
                  </p>
                )}
                {partsRead.rows.filter((r) => r.problem).map((r) => (
                  <p key={r.line} className="warn" style={{ margin: '6px 0 0', fontSize: 13 }}>
                    {bi(`Row ${r.line}`, `সারি ${fmtNum(r.line, lang)}`, lang)}: {tr(r.problem, lang)}
                  </p>
                ))}
              </>
            )}
          </>
        )}
      </div>

      {!lockReason && (
      <div className="card">
        <h2>
          {busy
            ? tr('Working…', lang)
            : bi(`${sitters.length} student${sitters.length === 1 ? '' : 's'}`, `${fmtNum(sitters.length, lang)} জন শিক্ষার্থী`, lang)}
          {subject ? ` · ${bi(`out of ${subject.fullMarks}`, `পূর্ণমান ${fmtNum(subject.fullMarks, lang)}`, lang)}` : ''}
          {notSitting > 0 && (subject?.groupNames?.length || subject?.religions?.length)
            ? bi(
                ` · ${notSitting} not shown — only ${[...(subject.groupNames ?? []), ...(subject.religions ?? [])].join(' and ')} students sit this paper`,
                ` · ${fmtNum(notSitting, lang)} জন প্রদর্শিত হয়নি — শুধু ${[...(subject.groupNames ?? []), ...(subject.religions ?? [])].map((x) => tr(x, lang)).join(' ও ')} শিক্ষার্থীরা এই পরীক্ষা দেয়`,
                lang,
              )
            : ''}
        </h2>

        {/* How the paper is going. Hidden until there is something to say:
            an empty sheet showing six zeroes is noise, not information. */}
        {tally && (tally.appeared > 0 || tally.absent > 0) ? (
          <div className="tally">
            <span className="tally-fig"><b>{fmtNum(tally.appeared, lang)}</b> {bi('appeared', 'উপস্থিত', lang)}</span>
            <span className="tally-fig pass"><b>{fmtNum(tally.passed, lang)}</b> {bi('passed', 'উত্তীর্ণ', lang)}</span>
            <span className="tally-fig fail"><b>{fmtNum(tally.failed, lang)}</b> {bi('failed', 'অকৃতকার্য', lang)}</span>
            {tally.absent > 0 && (
              <span
                className="tally-fig"
                title={bi(
                  'Still graded F on the marksheet. Counted apart from failed here because nobody wrote those scripts.',
                  'নম্বরপত্রে তবু F গ্রেড থাকবে। কেউ পরীক্ষা দেয়নি বলে এখানে অকৃতকার্যদের থেকে আলাদা করে গণনা করা হয়েছে।',
                  lang,
                )}
              >
                <b>{fmtNum(tally.absent, lang)}</b> {bi('absent', 'অনুপস্থিত', lang)}
              </span>
            )}
            {tally.waiting > 0 && (
              <span className="tally-fig waiting"><b>{fmtNum(tally.waiting, lang)}</b> {bi('still to mark', 'বাকি', lang)}</span>
            )}
            {passRate(tally) !== null && (
              <span className="tally-fig"><b>{fmtNum((passRate(tally) ?? 0).toFixed(0), lang)}%</b> {tr('Pass rate', lang)}</span>
            )}
            {tally.highest !== null && (
              <span className="tally-fig"><b>{fmtMark(tally.highest, lang)}</b> {tr('Highest', lang)}</span>
            )}
            {tally.average !== null && (
              <span className="tally-fig"><b>{fmtMark(tally.average.toFixed(1), lang)}</b> {tr('Average', lang)}</span>
            )}
          </div>
        ) : null}

        {subject?.components?.length ? (
          <div style={{
            display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap',
            padding: '4px 0', color: 'var(--muted)', fontSize: 13,
          }}>
            <span style={{ width: 34 }}>{tr('Roll', lang)}</span>
            <span style={{ flex: '2 1 180px' }}>{tr('Name', lang)}</span>
            {subject.components.map((c) => (
              <span key={c.name} style={{ flex: '0 1 96px' }}>
                {trPart(c.name, lang)} /{fmtNum(c.max, lang)} · {bi('pass', 'পাস', lang)} {fmtNum(c.pass, lang)}
              </span>
            ))}
            <span style={{ flex: '0 1 76px', textAlign: 'right' }}>{tr('Total', lang)}</span>
          </div>
        ) : null}

        {sitters.map((s, row) => {
          const e = entries[s.studentId] ?? blankTyped();
          const comps = subject?.components ?? [];
          const got = subject ? partsAndTotal(subject, e) : { parts: null, marks: null };
          const grade = subject
            ? gradeForSubject({
              subjectId: subject.subjectId,
              subjectName: subject.subjectName,
              fullMarks: subject.fullMarks,
              marks: got.marks,
              parts: got.parts ?? undefined,
              components: comps.length ? comps : undefined,
              absent: e.absent,
            })
            : null;
          const setPart = (name: string, v: string) => setEntries({
            ...entries, [s.studentId]: { ...e, parts: { ...e.parts, [name]: v } },
          });
          return (
            <div key={s.studentId} style={{
              display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap',
              padding: '6px 0', borderBottom: '1px solid var(--line)',
            }}>
              <strong style={{ width: 34 }}>{fmtNum(s.rollNo, lang)}</strong>
              <span style={{ flex: '2 1 180px' }}>{studentDisplayName(s, lang)}</span>

              {comps.length === 0 ? (() => {
                const fieldErr = e.absent || !subject ? null : markFieldError(subject.fullMarks, e.marks);
                return (
                  <input
                    id={`mk-${row}-0`}
                    data-mark-field="1"
                    style={{
                      flex: '0 1 110px',
                      borderColor: fieldErr ? 'var(--bad)' : undefined,
                    }}
                    inputMode="decimal"
                    aria-label={bi(`marks ${s.fullName}`, `${studentDisplayName(s, lang)}-এর নম্বর`, lang)}
                    title={fieldErr ? tr(fieldErr, lang) : undefined}
                    value={e.marks} disabled={e.absent}
                    onKeyDown={(ev) => {
                      if (blockInvalidMoveOnKeyDown(ev, fieldErr, setProblem)) return;
                      downOnEnter(ev, row, 0);
                    }}
                    onBlur={(ev) => blockInvalidMoveOnBlur(ev, fieldErr, setProblem)}
                    onChange={(ev) => {
                      setProblem('');
                      setEntries({
                        ...entries, [s.studentId]: { ...e, marks: cleanMark(ev.target.value) },
                      });
                    }} />
                );
              })() : comps.map((c, col) => {
                const raw = e.parts[c.name] ?? '';
                const fieldErr = e.absent ? null : markFieldError(c.max, raw);
                const parsedPart = numOrNull(raw);
                const tooHigh = fieldErr !== null;
                const belowPass = !tooHigh && parsedPart !== null && parsedPart < c.pass;
                return (
                  <input
                    key={c.name}
                    id={`mk-${row}-${col}`}
                    data-mark-field="1"
                    style={{
                      flex: '0 1 96px',
                      borderColor: tooHigh || belowPass ? 'var(--bad)' : undefined,
                    }}
                    inputMode="decimal"
                    aria-label={bi(`${c.name} ${s.fullName}`, `${trPart(c.name, lang)} ${studentDisplayName(s, lang)}`, lang)}
                    title={fieldErr ?? (belowPass
                      ? bi(
                          `Below the ${c.name} pass mark of ${c.pass} — this fails the subject`,
                          `${trPart(c.name, lang)} পাস নম্বর ${fmtNum(c.pass, lang)}-এর নিচে — এতে বিষয়ে অকৃতকার্য হবে`,
                          lang,
                        )
                      : undefined)}
                    value={raw} disabled={e.absent}
                    onKeyDown={(ev) => {
                      if (blockInvalidMoveOnKeyDown(ev, fieldErr, setProblem)) return;
                      downOnEnter(ev, row, col);
                    }}
                    onBlur={(ev) => blockInvalidMoveOnBlur(ev, fieldErr, setProblem)}
                    onChange={(ev) => {
                      setProblem('');
                      setPart(c.name, cleanMark(ev.target.value));
                    }} />
                );
              })}

              {comps.length > 0 && (
                <span style={{
                  flex: '0 1 76px', textAlign: 'right', fontVariantNumeric: 'tabular-nums',
                  color: got.marks === null ? 'var(--muted)' : undefined,
                }}>
                  {got.marks === null ? '—' : `${fmtMark(got.marks, lang)}/${fmtNum(subject?.fullMarks ?? 0, lang)}`}
                </span>
              )}

              <label style={{ display: 'flex', gap: 6, alignItems: 'center', margin: 0 }}>
                <input type="checkbox" style={{ width: 'auto' }} checked={e.absent}
                       onChange={(ev) => setEntries({
                         ...entries, [s.studentId]: { ...e, absent: ev.target.checked },
                       })} />
                {tr('Absent', lang)}
              </label>

              <span style={{
                width: 58, textAlign: 'right', fontWeight: 600,
                color: grade?.letter === 'F' ? 'var(--bad)' : 'var(--muted)',
              }}>
                {grade?.letter ?? ''}
                {grade && grade.letter !== '-' && grade.letter !== 'F'
                  ? ` ${fmtNum(grade.point.toFixed(1), lang)}` : ''}
              </span>

              {grade && grade.failedParts.length > 0 && (
                <span style={{ color: 'var(--bad)', fontSize: 13, flexBasis: '100%' }}>
                  {bi(
                    `${grade.failedParts.join(' and ')} below the pass mark — the subject is F at ${got.marks} out of ${subject?.fullMarks}.`,
                    `${grade.failedParts.map((p) => trPart(p, lang)).join(' ও ')} পাস নম্বরের নিচে — ${fmtNum(subject?.fullMarks ?? 0, lang)}-এর মধ্যে ${fmtMark(got.marks, lang)} পেলেও বিষয়টি F।`,
                    lang,
                  )}
                </span>
              )}
            </div>
          );
        })}

        {over > 0 && (
          <div className="err">
            {bi(
              `${over} mark${over === 1 ? ' is' : 's are'} above the full marks for this subject.`,
              `${fmtNum(over, lang)}টি নম্বর এই বিষয়ের পূর্ণমানের চেয়ে বেশি।`,
              lang,
            )}
          </div>
        )}

        <button onClick={save}
                disabled={busy || !subject || !sitters.length || exam?.published || over > 0}>
          {busy ? tr('Saving…', lang) : tr('Save marks', lang)}
        </button>
        {note && <span style={{ marginLeft: 12, color: 'var(--accent)' }}>{note}</span>}

        <p style={{ color: 'var(--muted)', fontSize: 13 }}>
          {bi(
            'A blank box means “not entered yet”, which is not the same as a zero: a student with a blank mark has no GPA at all until it is filled in, rather than a GPA that will change later. Saving the same sheet again corrects it.',
            'খালি ঘর মানে “এখনো নম্বর দেওয়া হয়নি”, শূন্য নয়: কোনো বিষয়ে নম্বর খালি থাকলে তা পূরণ না হওয়া পর্যন্ত জিপিএ নির্ধারিত হবে না। একই শিট পুনরায় সংরক্ষণ করলে নম্বর হালনাগাদ হয়।',
            lang,
          )}
        </p>
      </div>
      )}
    </div>
  );
}

/**
 * A link that looks like the ghost buttons beside it, and a dead button when
 * there is nothing yet to print.
 *
 * An anchor cannot be disabled — a greyed-out one is still followed — so when
 * the class, exam or subject is not chosen there is no anchor at all.
 */
function FormLink(
  { href, ready, children }:
  { href: string; ready: boolean; children: React.ReactNode },
) {
  if (!ready || !href) {
    return <button className="ghost" disabled>{children}</button>;
  }
  return (
    <a className="btn ghost" href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}
