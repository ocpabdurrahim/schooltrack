import { useEffect, useRef, useState } from 'react';
import { type SchoolClass, listClasses } from '../data/attendance';
import { getSettings } from '../data/admin';
import { useAuth } from '../auth';
import { currentYear } from '../data/fees';
import { normalizeSessionYear } from '../data/session';
import { useErrorSound } from '../errorsound';
import { canEnterMarks, classesFor, subjectsFor } from '../data/teaching';
import {
  type Exam,
  type Subject,
  excludedBy,
  listExams,
  listSubjects,
  marksForExam,
  saveMarks,
  subjectsForClass,
} from '../data/exams';
import {
  type Typed,
  blankTyped,
  examEntryLockReason,
  examLockMessage,
  markFieldError,
} from '../data/markentry';
import { blockInvalidMoveOnBlur, blockInvalidMoveOnKeyDown } from '../markinput';
import {
  type Roster,
  type RosterRow,
  boxNames,
  buildRoster,
  cleanMark,
  enteredLog,
  hasEntry,
  lookupRoll,
  markFor,
  nextBox,
  progress,
  tallyRoster,
  resultRowFor,
} from '../data/quickentry';
import { findStudents } from '../data/people';
import { gradeForSubject, passRate } from '../data/grading';
import { bi, fmtMark, fmtNum, studentDisplayName, subjectDisplayName, tr, trClassName, trExamName, trPart, useLang } from '../i18n';

/**
 * Quick entry, one subject at a time — the APEX "Quick Mark Entry" page as
 * this app does it.
 *
 * The exam, the section and the subject are chosen once. After that the
 * keyboard does everything: type a roll, the student's name appears, type the
 * marks, and the last Enter saves the row and puts the cursor back in the roll
 * box for the next script. Nothing is clicked between one student and the next.
 *
 * The whole section is read once and held in memory, so the roll lookup is
 * instant — that is the difference between keying in forty scripts and waiting
 * forty times.
 */

/** The single box a paper marked as one mark has, as a name Enter can walk. */
const WHOLE = 'total';

export default function QuickBySubject() {
  const lang = useLang();
  const { access } = useAuth();
  const [exams, setExams] = useState<Exam[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);

  const [examId, setExamId] = useState('');
  const [activeSession, setActiveSession] = useState(currentYear());
  const [className, setClassName] = useState('');
  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');

  const [roster, setRoster] = useState<Roster>({});
  const [roll, setRoll] = useState('');
  const [open, setOpen] = useState<RosterRow | null>(null);
  const [typed, setTyped] = useState<Typed>(blankTyped());

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  // Say it out loud too: a teacher entering marks is looking at the script,
  // not at the screen, so a red box alone can go unread for several entries.
  useErrorSound(problem);
  const rollBox = useRef<HTMLInputElement>(null);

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
        // Their OWN first section, not the school's: landing a teacher on a
        // class they cannot mark would only produce a refusal at Save.
        const first = classesFor(access, c)[0];
        setClassName(first?.className ?? '');
        setClassId(first?.classId ?? '');
      })
      .catch(() => setProblem(bi('Could not read the exams.', 'পরীক্ষার তালিকা লোড করা যায়নি।', lang)))
      .finally(() => setLoading(false));
  }, []);

  // The RULE is the control (teachesPaper in firestore.rules); these three
  // lines only spare a teacher from being offered a paper that would be
  // refused at Save. An ADMIN sees everything, as they always did.
  const myClasses = classesFor(access, classes);
  const noPapers = access.kind === 'staff'
    && (access.role === 'TEACHER' || access.role === 'CLASS_TEACHER')
    && !myClasses.length;
  const classNames = [...new Set(myClasses.map((c) => c.className))];
  const sections = myClasses.filter((c) => c.className === className);
  const mySubjects = subjectsFor(access, classId, subjectsForClass(subjects, className));
  const exam = exams.find((e) => e.examId === examId);
  const lockReason = examEntryLockReason(exam, activeSession);
  const rawLockMessage = examLockMessage(exam, activeSession);
  const lockMessage = !rawLockMessage
    ? null
    : bi(
        rawLockMessage,
        lockReason === 'published'
          ? 'এই পরীক্ষাটি প্রকাশিত। অ্যাডমিন প্রকাশনা প্রত্যাহার না করা পর্যন্ত নম্বর এন্ট্রি বন্ধ থাকবে।'
          : exam
            ? `${trExamName(`${exam.examName} ${exam.examYear}`, 'bn')} পূর্ববর্তী শিক্ষাবর্ষের (বর্তমান শিক্ষাবর্ষ ${fmtNum(normalizeSessionYear(activeSession, ''), 'bn')})। পূর্ববর্তী শিক্ষাবর্ষের নম্বর এন্ট্রি বন্ধ।`
            : rawLockMessage,
        lang,
      );
  const trClassDisplay = (raw: string) => (raw.includes(' - ')
    ? raw.split(' - ').map((p, i) => (i === 0 ? trClassName(p, lang) : tr(p, lang))).join(' - ')
    : trClassName(raw, lang));
  const section = classes.find((c) => c.classId === classId);
  const subject = mySubjects.find((s) => s.subjectId === subjectId);

  /**
   * Keep the section and the subject inside the chosen class.
   *
   * Deliberately NOT watching classId or subjectId: this effect sets them, and
   * watching what it sets would have it argue with the operator's own choice.
   */
  useEffect(() => {
    if (sections.length && !sections.some((c) => c.classId === classId)) {
      setClassId(sections[0].classId);
    }
    if (!mySubjects.length) setSubjectId('');
    else if (!mySubjects.some((s) => s.subjectId === subjectId)) {
      setSubjectId(mySubjects[0].subjectId);
    }
  }, [className, classId, classes, subjects]);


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
      setClassName(myClasses[0].className);
    }
  }, [myClasses.map((c) => c.classId).join(','), classId]);

  /**
   * The roster and the marks already entered, read once per subject. Every
   * roll typed afterwards is answered from here.
   */
  useEffect(() => {
    if (!examId || !classId || !subjectId) { setRoster({}); return; }
    const want = subjects.find((s) => s.subjectId === subjectId);
    if (!want) return;

    let live = true;
    setBusy(true);
    setOpen(null);
    setRoll('');
    setNote('');
    Promise.all([findStudents(classId, ''), marksForExam(examId, classId)])
      .then(([students, marks]) => {
        if (!live) return;
        setRoster(buildRoster(
          students.map((st) => ({
            studentId: st.studentId,
            rollNo: st.rollNo,
            fullName: st.fullName,
            className: st.className,
            groupName: st.groupName,
            religion: st.religion,
          })),
          want,
          marks,
        ));
        setProblem('');
      })
      .catch(() => { if (live) setProblem(bi('Could not read the roll for that section.', 'ওই শাখার শিক্ষার্থী তালিকা পড়া যায়নি।', lang)); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [examId, classId, subjectId, subjects]);

  const boxes = subject && boxNames(subject).length ? boxNames(subject) : [WHOLE];
  const peek = lookupRoll(roster, roll);
  const done = progress(roster);
  /**
   * How the class DID, not only how far through the typing is.
   *
   * Read off the roster, which is what has been SAVED -- deliberately not the
   * row open on screen. These figures sit beside `done`, which counts the same
   * way, and a strip that counted the half-typed row would stand next to
   * "48 of 49 entered" saying "49 appeared". The mark entry page's strip
   * counts what is on screen instead, because there every row IS on screen.
   */
  const tally = subject ? tallyRoster(roster, subject) : null;

  /**
   * Focus is moved from an effect, not from the handler that asked for it.
   *
   * The first mark box does not exist in the page until the student has been
   * opened, and an effect is the first moment React guarantees it does. Asking
   * for the focus any earlier silently leaves the cursor in the roll box, and
   * the marks typed next land in the roll — which is exactly what happened
   * when this was written the obvious way.
   */
  const [wantBox, setWantBox] = useState('');
  const [wantRoll, setWantRoll] = useState(0);

  const focusBox = (name: string) => setWantBox(name);
  const backToRoll = () => setWantRoll((n) => n + 1);

  useEffect(() => {
    if (!wantBox) return;
    const el = document.getElementById(`qs-${wantBox}`) as HTMLInputElement | null;
    el?.focus();
    el?.select();
    setWantBox('');
  }, [wantBox]);

  useEffect(() => {
    if (!wantRoll) return;
    rollBox.current?.focus();
    rollBox.current?.select();
  }, [wantRoll]);

  /** Enter or Tab out of the roll box: open that student, or say why not. */
  function commitRoll() {
    const got = lookupRoll(roster, roll);
    if (got.kind === 'blank') { setOpen(null); return; }
    if (got.kind === 'notFound') {
      setOpen(null);
      setProblem(bi(`No roll ${got.roll} in ${section?.displayName ?? 'this section'}.`, `${section ? trClassDisplay(section.displayName) : 'এই শাখায়'} ${fmtNum(got.roll, lang)} রোল নেই।`, lang));
      backToRoll();
      return;
    }
    if (got.kind === 'notTaken') {
      setOpen(null);
      const by = subject ? excludedBy(subject, got.row) : null;
      const why = by === 'religion' ? got.row.religion
        : by === 'group' ? got.row.groupName
          : got.row.className;
      setProblem(bi(
        `${got.row.fullName} is ${why}, which does not sit ${subject?.subjectName ?? 'this subject'}.`,
        `${studentDisplayName(got.row.fullName, lang)} ${by === 'religion' || by === 'group' ? tr(why, lang) : trClassName(why, lang)}-এর শিক্ষার্থী, তাই ${subject ? subjectDisplayName(subject, lang) : 'এই বিষয়ে'} পরীক্ষা দেয় না।`,
        lang,
      ));
      backToRoll();
      return;
    }
    setProblem('');
    setNote('');
    setOpen(got.row);
    setTyped(got.row.typed);
    focusBox(boxes[0]);
  }

  const boxError = (name: string): string | null => {
    if (!subject || typed.absent) return null;
    const c = subject.components?.find((x) => x.name === name);
    const raw = name === WHOLE ? typed.marks : typed.parts[name] ?? '';
    return markFieldError(c ? c.max : subject.fullMarks, raw);
  };
  const bad = (name: string): boolean => boxError(name) !== null;
  const anyBad = boxes.some(bad);

  const setBox = (name: string, raw: string) => {
    const v = cleanMark(raw);
    setProblem('');
    setTyped((was) => (name === WHOLE
      ? { ...was, marks: v }
      : { ...was, parts: { ...was.parts, [name]: v } }));
  };

  /** Enter walks the boxes, and saves out of the last one; invalid marks block movement. */
  function boxKey(ev: React.KeyboardEvent<HTMLInputElement>, name: string) {
    const err = boxError(name);
    if (blockInvalidMoveOnKeyDown(ev, err, setProblem)) return;
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    const next = nextBox(boxes, name);
    if (next) focusBox(next); else save();
  }

  const live = subject ? markFor(subject, typed) : null;
  const grade = live ? gradeForSubject(live) : null;

  async function save() {
    if (!open || !subject || !exam) return;
    if (lockMessage) {
      setProblem(lockMessage);
      return;
    }
    if (anyBad) { setProblem(bi('A mark is above what that part is out of.', 'একটি নম্বর ওই অংশের পূর্ণমানের চেয়ে বেশি।', lang)); return; }
    if (!canEnterMarks(access, classId, subject.subjectId)) {
      setProblem(bi('That paper is not yours to enter. Ask an administrator to add it to your papers.', 'এই বিষয়ের নম্বর এন্ট্রির অনুমতি আপনার নেই। অ্যাডমিনকে আপনার বিষয় তালিকায় যোগ করতে বলুন।', lang));
      return;
    }

    setBusy(true);
    setProblem('');
    try {
      const row = resultRowFor(examId, classId, subject, open, typed);
      await saveMarks([row]);
      // The roster is the screen's memory of the section: keeping it in step
      // means the entered list and the count below are right without reading
      // the whole section back after every single row.
      setRoster((was) => ({
        ...was,
        [String(open.rollNo)]: {
          ...was[String(open.rollNo)],
          typed,
          stored: hasEntry(row),
          savedAt: Date.now(),
        },
      }));
      setNote(bi(`Saved roll ${open.rollNo} — ${open.fullName}.`, `রোল ${fmtNum(open.rollNo, lang)} — ${studentDisplayName(open.fullName, lang)} সংরক্ষিত হয়েছে।`, lang));
      setOpen(null);
      setTyped(blankTyped());
      setRoll('');
      backToRoll();
    } catch {
      setProblem(bi('That save was refused. Only a teacher or the head may enter marks.', 'সংরক্ষণ বাতিল হয়েছে। শুধু শিক্ষক বা প্রধান শিক্ষক নম্বর এন্ট্রি করতে পারেন।', lang));
    }
    setBusy(false);
  }

  const log = subject ? enteredLog(roster, subject) : [];
  const time = (ms: number | null) => (ms === null
    ? '—'
    : new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));

  return (
    <>
      <div className="card">
        {!loading && exams.length === 0 && (
          <p className="callout" style={{ marginTop: 0 }}>
            {bi(
              'Every exam is published, so there is nothing to enter marks for. Published exams no longer appear here; an administrator can unpublish one on the Results page if marks must change.',
              'সব পরীক্ষার ফলাফল প্রকাশিত, তাই নম্বর এন্ট্রির কিছু নেই। প্রকাশিত পরীক্ষা এখানে আর দেখানো হয় না; নম্বর বদলাতে হলে অ্যাডমিন ফলাফল পাতা থেকে প্রকাশনা তুলে নিতে পারেন।',
              lang,
            )}
          </p>
        )}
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
          <div style={{ flex: '2 1 190px' }}>
            <label htmlFor="bsx">{tr('Exam', lang)}</label>
            <select id="bsx" value={examId} onChange={(e) => { setExamId(e.target.value); setOpen(null); setRoll(''); }}>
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
          <div style={{ flex: '1 1 130px' }}>
            <label htmlFor="bscl">{tr('Class', lang)}</label>
            <select id="bscl" value={className} onChange={(e) => setClassName(e.target.value)}>
              {classNames.map((n) => <option key={n} value={n}>{trClassName(n, lang)}</option>)}
            </select>
          </div>
          <div style={{ flex: '1 1 130px' }}>
            <label htmlFor="bsse">{tr('Section', lang)}</label>
            <select id="bsse" value={classId} onChange={(e) => setClassId(e.target.value)}>
              {sections.map((c) => (
                <option key={c.classId} value={c.classId}>{c.section || trClassName(c.displayName, lang)}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '2 1 190px' }}>
            <label htmlFor="bssu">{tr('Subject', lang)}</label>
            <select id="bssu" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
              {mySubjects.map((s) => (
                <option key={s.subjectId} value={s.subjectId}>
                  {subjectDisplayName(s, lang)}{s.isOptional ? ` (${bi('4th', '৪র্থ', lang)})` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {!loading && !mySubjects.length && (
          <div className="err">
            {bi(
              `No subject is set up for ${className || 'this class'} yet — add them under Exams and subjects.`,
              `${className ? trClassName(className, lang) : 'এই শ্রেণির'} জন্য এখনো কোনো বিষয় নির্ধারিত হয়নি — ‘পরীক্ষা ও বিষয় সেটআপ’ থেকে যোগ করুন।`,
              lang,
            )}
          </div>
        )}
        {lockMessage && (
          <div className="err">
            {lockMessage}
          </div>
        )}
        {subject && (
          <p style={{ color: 'var(--muted)', fontSize: 13, margin: '10px 0 0' }}>
            {subject.components?.length
              ? subject.components.map((c) => `${trPart(c.name, lang)} ${fmtNum(c.max, lang)} (${bi('pass', 'পাস', lang)} ${fmtNum(c.pass, lang)})`).join(' · ')
              : bi(`one mark out of ${subject.fullMarks}`, `পূর্ণমান ${fmtNum(subject.fullMarks, lang)}-এর মধ্যে একক নম্বর`, lang)}
            {subject.combineGroup ? bi(` · graded with ${subject.combineGroup}`, ` · ${subject.combineGroup}-এর সাথে যুক্ত গ্রেড`, lang) : ''}
            {(subject.groupNames?.length || subject.religions?.length)
              ? bi(
                  ` · ${[...(subject.groupNames ?? []), ...(subject.religions ?? [])].join(' and ')} only`,
                  ` · শুধু ${[...(subject.groupNames ?? []), ...(subject.religions ?? [])].map((x) => tr(x, lang)).join(' ও ')}`,
                  lang,
                )
              : ''}
            {' · '}<strong>{bi(`${done.done} of ${done.takes}`, `${fmtNum(done.takes, lang)}-এর মধ্যে ${fmtNum(done.done, lang)}`, lang)}</strong> {bi('entered', 'এন্ট্রি হয়েছে', lang)}
          </p>
        )}

        {/* How the section did on this paper. This screen shows one student
            at a time, so these figures are its only view of the whole class.
            Hidden until there is something to say. */}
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
              <span className="tally-fig">
                <b>{fmtNum((passRate(tally) ?? 0).toFixed(0), lang)}%</b> {tr('Pass rate', lang)}
              </span>
            )}
            {tally.highest !== null && (
              <span className="tally-fig"><b>{fmtMark(tally.highest, lang)}</b> {tr('Highest', lang)}</span>
            )}
            {tally.average !== null && (
              <span className="tally-fig"><b>{fmtMark(tally.average.toFixed(1), lang)}</b> {tr('Average', lang)}</span>
            )}
          </div>
        ) : null}
      </div>

      {subject && !lockReason && (
        <div className="card">
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div style={{ flex: '0 1 130px' }}>
              <label htmlFor="qs-roll">{tr('Roll', lang)}</label>
              <input
                id="qs-roll" ref={rollBox} className="scan-input" inputMode="numeric"
                value={roll} disabled={busy}
                onChange={(e) => setRoll(cleanMark(e.target.value))}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commitRoll(); } }}
                onBlur={() => { if (roll.trim() && !open) commitRoll(); }} />
            </div>
            <div style={{ flex: '2 1 260px' }}>
              <label>{tr('Student', lang)}</label>
              <div className={
                'scan-msg' +
                (open ? ' scan-ok' : peek.kind === 'notTaken' ? ' scan-late' : '')
              }>
                {open
                  ? `${fmtNum(open.rollNo, lang)} · ${studentDisplayName(open.fullName, lang)}`
                  : peek.kind === 'found' || peek.kind === 'notTaken'
                    ? bi(
                        `${peek.row.rollNo} · ${peek.row.fullName} — press Enter`,
                        `${fmtNum(peek.row.rollNo, lang)} · ${studentDisplayName(peek.row.fullName, lang)} — Enter চাপুন`,
                        lang,
                      )
                    : roll.trim()
                      ? bi('press Enter to look the roll up', 'রোল খুঁজতে Enter চাপুন', lang)
                      : bi('type a roll', 'রোল লিখুন', lang)}
              </div>
            </div>
          </div>

          {open && (
            <>
              <div style={{
                display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end',
                marginTop: 14,
              }}>
                {boxes.map((name) => {
                  const c = subject.components?.find((x) => x.name === name);
                  const raw = name === WHOLE ? typed.marks : typed.parts[name] ?? '';
                  const err = boxError(name);
                  return (
                    <div key={name} style={{ flex: '0 1 130px' }}>
                      <label htmlFor={`qs-${name}`}>
                        {c ? `${trPart(c.name, lang)} /${fmtNum(c.max, lang)}` : `${bi('out of', 'পূর্ণমান', lang)} ${fmtNum(subject.fullMarks, lang)}`}
                        {c ? <span style={{ color: 'var(--muted)' }}> {bi('pass', 'পাস', lang)} {fmtNum(c.pass, lang)}</span> : null}
                      </label>
                      <input
                        id={`qs-${name}`} className="scan-input" inputMode="decimal"
                        data-mark-field="1"
                        value={raw} disabled={typed.absent || busy}
                        style={{ borderColor: err ? 'var(--bad)' : undefined }}
                        onChange={(e) => setBox(name, e.target.value)}
                        onFocus={(e) => e.currentTarget.select()}
                        onBlur={(e) => blockInvalidMoveOnBlur(e, err, setProblem)}
                        onKeyDown={(e) => boxKey(e, name)} />
                      {err && <div style={{ color: 'var(--bad)', fontSize: 12 }}>{tr(err, lang)}</div>}
                    </div>
                  );
                })}

                <div style={{ flex: '0 1 120px' }}>
                  <label>{tr('Total', lang)}</label>
                  <div className="scan-msg" style={{ textAlign: 'center' }}>
                    {live?.marks === null || live?.marks === undefined
                      ? '—'
                      : `${fmtMark(live.marks, lang)}/${fmtNum(subject.fullMarks, lang)}`}
                  </div>
                </div>

                <div style={{ flex: '0 1 92px' }}>
                  <label>{tr('Grade', lang)}</label>
                  <div className={
                    'scan-msg' +
                    (grade?.letter === 'F' ? ' scan-bad' : grade?.letter && grade.letter !== '-'
                      ? ' scan-ok' : '')
                  } style={{ textAlign: 'center' }}>
                    {grade && grade.letter !== '-' ? `${grade.letter} ${fmtNum(grade.point.toFixed(1), lang)}` : '—'}
                  </div>
                </div>

                <label style={{
                  display: 'flex', gap: 7, alignItems: 'center', margin: '0 0 12px',
                  flex: '0 1 110px',
                }}>
                  <input type="checkbox" style={{ width: 'auto' }} checked={typed.absent}
                         onChange={(e) => setTyped({ ...typed, absent: e.target.checked })} />
                  {bi('absent', 'অনুপস্থিত', lang)}
                </label>
              </div>

              {grade && grade.failedParts.length > 0 && (
                <div className="err">
                  {bi(
                    `${grade.failedParts.join(' and ')} below the pass mark — this subject is F however high the total.`,
                    `${grade.failedParts.map((p) => trPart(p, lang)).join(' ও ')} পাস নম্বরের নিচে — মোট নম্বর যতই হোক, বিষয়টি F।`,
                    lang,
                  )}
                </div>
              )}

              <div style={{ display: 'flex', gap: 12, marginTop: 10, flexWrap: 'wrap' }}>
                <button onClick={save} disabled={busy || anyBad || exam?.published}>
                  {busy ? tr('Saving…', lang) : bi('Save and next roll', 'সংরক্ষণ করে পরের রোল', lang)}
                </button>
                <button className="ghost" disabled={busy} onClick={() => {
                  setOpen(null); setTyped(blankTyped()); setRoll(''); backToRoll();
                }}>
                  {tr('Cancel', lang)}
                </button>
              </div>
            </>
          )}

          {problem && <div className="err">{problem}</div>}
          {note && <div style={{ color: 'var(--accent)', marginTop: 10 }}>{note}</div>}

          <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 0 }}>
            {bi(
              'Enter moves to the next box and saves out of the last one, so a bundle of scripts goes in without touching the mouse. A blank box is “not entered yet”, not a zero.',
              'Enter চাপলে পরের ঘরে যাবে এবং শেষ ঘর থেকে সংরক্ষণ হবে, তাই মাউস ছাড়াই একগাদা খাতা এন্ট্রি করা যায়। খালি ঘর মানে “এখনো এন্ট্রি হয়নি”, শূন্য নয়।',
              lang,
            )}
          </p>
        </div>
      )}

      {subject && log.length > 0 && (
        <div className="card">
          <h2>{bi('Entered marks', 'এন্ট্রি করা নম্বর', lang)} · {subjectDisplayName(subject, lang)}{section ? ` · ${trClassDisplay(section.displayName)}` : ''}</h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
              <thead>
                <tr style={{ borderBottom: '2px solid var(--line)', textAlign: 'left' }}>
                  <th style={{ padding: '6px 4px' }}>{tr('Roll', lang)}</th>
                  <th style={{ padding: '6px 4px' }}>{tr('Student', lang)}</th>
                  {(subject.components ?? []).map((c) => (
                    <th key={c.name} style={{ padding: '6px 4px', textAlign: 'right' }}>
                      {trPart(c.name, lang)}
                    </th>
                  ))}
                  <th style={{ padding: '6px 4px', textAlign: 'right' }}>{tr('Total', lang)}</th>
                  <th style={{ padding: '6px 4px', textAlign: 'center' }}>{tr('Grade', lang)}</th>
                  <th style={{ padding: '6px 4px' }}>{bi('Entered', 'এন্ট্রির সময়', lang)}</th>
                </tr>
              </thead>
              <tbody>
                {log.map((r) => (
                  <tr key={r.rollNo} style={{ borderBottom: '1px solid var(--line-soft)' }}>
                    <td style={{ padding: '6px 4px', fontVariantNumeric: 'tabular-nums' }}>
                      {fmtNum(r.rollNo, lang)}
                    </td>
                    <td style={{ padding: '6px 4px' }}>
                      <button className="link" onClick={() => {
                        setRoll(String(r.rollNo));
                        const got = roster[String(r.rollNo)];
                        if (got) {
                          setOpen(got);
                          setTyped(got.typed);
                          setProblem('');
                          focusBox(boxes[0]);
                        }
                      }}>{studentDisplayName(r.fullName, lang)}</button>
                    </td>
                    {(subject.components ?? []).map((c) => (
                      <td key={c.name} style={{
                        padding: '6px 4px', textAlign: 'right',
                        fontVariantNumeric: 'tabular-nums',
                        color: (r.parts[c.name] ?? 0) < c.pass && r.parts[c.name] !== null
                          && r.parts[c.name] !== undefined ? 'var(--bad)' : undefined,
                      }}>
                        {r.parts[c.name] === null || r.parts[c.name] === undefined ? '—' : fmtMark(r.parts[c.name], lang)}
                      </td>
                    ))}
                    <td style={{
                      padding: '6px 4px', textAlign: 'right', fontWeight: 600,
                      fontVariantNumeric: 'tabular-nums',
                    }}>
                      {r.absent ? bi('absent', 'অনুপস্থিত', lang) : r.total === null || r.total === undefined ? '—' : fmtMark(r.total, lang)}
                    </td>
                    <td style={{
                      padding: '6px 4px', textAlign: 'center', fontWeight: 600,
                      color: r.grade.letter === 'F' ? 'var(--bad)' : undefined,
                    }}>
                      {r.grade.letter}
                    </td>
                    <td style={{ padding: '6px 4px', color: 'var(--muted)' }}>
                      {fmtNum(time(r.savedAt), lang)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 0 }}>
            {bi(
              'Newest first, so the row just keyed in is at the top. Click a name to open it again and correct it.',
              'নতুনগুলো আগে, তাই সবশেষে এন্ট্রি করা সারিটি সবার ওপরে থাকবে। সংশোধন করতে নামে ক্লিক করে আবার খুলুন।',
              lang,
            )}
          </p>
        </div>
      )}
    </>
  );
}
