import { useEffect, useMemo, useState } from 'react';
import { formatClassLabel } from '../data/attendance';
import { Link } from 'react-router-dom';
import {
  type Exam,
  type Subject,
  listExams,
  listSubjects,
  marksForExam,
  sheetFor,
  subjectsForClass,
} from '../data/exams';
import { type StudentDetail, findStudents } from '../data/people';
import {
  type ClassRow,
  carryOutPromotion,
  getSettings,
  listAllClasses,
  resolvePendingStudents,
} from '../data/admin';
import { normalizeSessionYear } from '../data/session';
import { normalStudentStatus } from '../data/studentstatus';
import { shortGroup } from '../data/groups';
import { gpaText, marksTotal } from '../data/grading';
import { shortName } from '../data/shortnames';
import { subjectRank } from '../data/subjectorder';
import { isAbsentFromExam, layout } from '../data/tabsheet';
import {
  type Candidate,
  type Move,
  type PendingDecision,
  type PromotionSort,
  nextClassAbove,
  pendingResolutionPlan,
  promotionPlan,
  sortMoves,
  standing,
  withCustomRolls,
} from '../data/promotion';
import {
  autoBanglaSubjectName, bi, fmtNum, studentDisplayName, subjectDisplayName,
  tr, trClassName, trExamName, useLang,
} from '../i18n';

/**
 * Moving a class up at the end of the year.
 *
 * The merit list of the final exam decides next year's roll numbers: first in
 * merit becomes roll 1. Class Ten has nowhere above it, so its students are
 * archived instead.
 *
 * Everything on this screen is a PROPOSAL until the button is pressed. It
 * rewrites every child's class and roll number, which is why it is not done
 * as a side effect of publishing a result — and why the whole plan is on
 * screen, named child by child, before anything is written.
 */
export default function Promote() {
  const lang = useLang();
  const classLabel = (c: ClassRow) => {
    if (lang === 'en') return c.displayName;
    const base = trClassName(c.className, 'bn');
    return c.section ? `${base} - ${fmtNum(c.section, lang)}` : base;
  };
  const aboveLabel = (a: { className: string; section: string }) => bi(
    formatClassLabel(a.className, a.section),
    `${trClassName(a.className, lang)}${a.section ? ` - ${fmtNum(a.section, lang)}` : ''}`,
    lang,
  );
  const [exams, setExams] = useState<Exam[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [activeSession, setActiveSession] = useState('');
  const [students, setStudents] = useState<StudentDetail[]>([]);
  const [pendingList, setPendingList] = useState<StudentDetail[]>([]);
  const [allPendingByClass, setAllPendingByClass] = useState<Record<string, number>>({});
  const [into, setInto] = useState<StudentDetail[]>([]);
  const [marks, setMarks] = useState<Awaited<ReturnType<typeof marksForExam>>>([]);

  const [examId, setExamId] = useState('');
  const [classId, setClassId] = useState('');
  const [takeAnyway, setTakeAnyway] = useState<string[]>([]);
  const [holdBack, setHoldBack] = useState<string[]>([]);
  const [pendingIds, setPendingIds] = useState<string[]>([]);
  const [customRolls, setCustomRolls] = useState<Record<string, string>>({});
  const [pendingActions, setPendingActions] = useState<Record<string, PendingDecision>>({});
  const [pendingCustomRolls, setPendingCustomRolls] = useState<Record<string, string>>({});
  const [pendingWorking, setPendingWorking] = useState(false);
  const [pendingProblem, setPendingProblem] = useState('');
  const [pendingNote, setPendingNote] = useState('');
  const [appendRemaining, setAppendRemaining] = useState(false);
  const [hideAbsent, setHideAbsent] = useState(false);
  const [sortBy, setSortBy] = useState<PromotionSort>('new-roll');

  const [busy, setBusy] = useState(true);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState('');
  const [note, setNote] = useState('');

  async function refreshPendingCounts() {
    try {
      const all = await findStudents(null, '', true);
      const counts: Record<string, number> = {};
      for (const s of all) {
        if (normalStudentStatus(s) !== 'Pending') continue;
        counts[s.classId] = (counts[s.classId] ?? 0) + 1;
      }
      setAllPendingByClass(counts);
    } catch { /* ignore */ }
  }

  useEffect(() => {
    Promise.all([listExams(), listAllClasses(), listSubjects(), getSettings().catch(() => null)])
      .then(([e, c, s, settings]) => {
        setExams(e);
        setClasses(c);
        setSubjects(s);
        setActiveSession(normalizeSessionYear(settings?.sessionLabel, ''));
        // Only a final exam can move a class up, and only once published.
        const usable = e.find((x) => x.isFinal && x.published);
        setExamId(usable?.examId ?? '');
      })
      .catch(() => setProblem(bi('Could not load the exams.', 'পরীক্ষার তালিকা লোড করা যায়নি।', lang)))
      .finally(() => setBusy(false));
    void refreshPendingCounts();
  }, []);

  const exam = exams.find((e) => e.examId === examId);
  const here = classes.find((c) => c.classId === classId) ?? null;
  const above = useMemo(
    () => (here ? nextClassAbove(
      { classId: here.classId, className: here.className, section: here.section },
      classes.map((c) => ({ classId: c.classId, className: c.className, section: c.section })),
    ) : null),
    [here, classes],
  );

  useEffect(() => {
    let live = true;
    if (!classId) {
      setStudents([]); setPendingList([]); setInto([]); setMarks([]);
      setPendingActions({}); setPendingCustomRolls({}); setPendingProblem(''); setPendingNote('');
      return () => { live = false; };
    }
    setBusy(true);
    (async () => {
      try {
        const [allInClass, examMarks, nextRoll] = await Promise.all([
          findStudents(classId, '', true),
          examId ? marksForExam(examId, classId) : Promise.resolve([] as Awaited<ReturnType<typeof marksForExam>>),
          // Who is already sitting in the class above: promoting into an
          // occupied class would hand out roll numbers somebody already has.
          above ? findStudents(above.classId, '') : Promise.resolve([] as StudentDetail[]),
        ]);
        if (!live) return;
        setStudents(allInClass.filter((s) => s.status === 'A'));
        setPendingList(allInClass.filter((s) => normalStudentStatus(s) === 'Pending'));
        setInto(nextRoll);
        setMarks(examMarks);
        setTakeAnyway([]);
        setHoldBack([]);
        setPendingIds([]);
        setCustomRolls({});
        setPendingActions({});
        setPendingCustomRolls({});
        setPendingProblem('');
        setPendingNote('');
        setAppendRemaining(false);
        setNote('');
        setProblem('');
      } catch {
        if (live) setProblem(bi('Could not load that class.', 'ওই শ্রেণি লোড করা যায়নি।', lang));
      } finally {
        if (live) setBusy(false);
      }
    })();
    return () => { live = false; };
  }, [classId, examId, above]);

  const noExam = examId === '';
  const sheet = useMemo(
    () => (students.length && !noExam ? sheetFor(students, subjects, marks, examId) : []),
    [students, subjects, marks, examId, noExam],
  );

  const candidates: Candidate[] = useMemo(() => {
    if (noExam) {
      return [...students]
        .sort((a, b) => a.rollNo - b.rollNo || a.fullName.localeCompare(b.fullName))
        .map((s) => ({
          studentId: s.studentId,
          fullName: s.fullName,
          rollNo: s.rollNo,
          gpa: 5,
          total: null,
          failed: [],
          incomplete: false,
          groupName: s.groupName,
          absentFromExam: false,
        }));
    }
    return sheet.map((r) => {
      const { obtained } = marksTotal(r.tabulation.subjects);
      return {
        studentId: r.student.studentId,
        fullName: r.student.fullName,
        rollNo: r.student.rollNo,
        gpa: r.tabulation.gpa,
        total: obtained,
        failed: r.tabulation.failed,
        incomplete: r.tabulation.incomplete,
        groupName: r.student.groupName,
        letter: r.tabulation.letter,
        meritGpa: r.merit.gpa,
        meritTotal: r.merit.total,
        failedCount: r.merit.failed,
        firstPaper: r.merit.firstPaper,
        meritPosition: r.position,
        absentFromExam: isAbsentFromExam(r.tabulation),
      };
    });
  }, [noExam, students, sheet]);

  const className = here?.className ?? students[0]?.className ?? '';
  const tiePaper = useMemo(
    () => (className && !noExam
      ? [...subjectsForClass(subjects, className)].sort((a, b) => subjectRank(a) - subjectRank(b))[0] ?? null
      : null),
    [className, subjects, noExam],
  );
  const streamed = useMemo(
    () => (noExam
      ? candidates.some((c) => Boolean(c.groupName))
      : layout(sheet.map((r) => r.tabulation), className).groupSlots.some((names) => names.length > 1)),
    [noExam, candidates, sheet, className],
  );

  const basePlan = useMemo(() => promotionPlan({
    fromClassId: classId,
    toClassId: above?.classId ?? null,
    candidates,
    alreadyThere: into.map((s) => ({
      studentId: s.studentId,
      rollNo: s.rollNo,
      fullName: s.fullName,
    })),
    appendRemaining,
    takeAnyway,
    holdBack,
    setPending: pendingIds,
  }), [classId, above, candidates, into, appendRemaining, takeAnyway, holdBack, pendingIds]);

  const rollOverrides = useMemo(() => {
    const out: Record<string, number | null> = {};
    for (const [id, raw] of Object.entries(customRolls)) {
      const trimmed = raw.trim();
      out[id] = /^\d+$/.test(trimmed) ? Number(trimmed) : null;
    }
    return out;
  }, [customRolls]);

  const rollChecked = useMemo(
    () => (basePlan.problem ? { moves: basePlan.moves, problem: '' } : withCustomRolls(basePlan.moves, rollOverrides)),
    [basePlan, rollOverrides],
  );
  const plan = useMemo(
    () => ({ ...basePlan, moves: rollChecked.moves }),
    [basePlan, rollChecked],
  );
  const rollProblem = rollChecked.problem;

  const byId = useMemo(
    () => new Map(candidates.map((c) => [c.studentId, c])),
    [candidates],
  );
  const absentHiddenCount = useMemo(
    () => (noExam ? 0 : plan.moves.filter((m) => m.what !== 'APPENDED' && byId.get(m.studentId)?.absentFromExam && !takeAnyway.includes(m.studentId)).length),
    [noExam, plan.moves, byId, takeAnyway],
  );
  const visibleMoves = useMemo(() => {
    const base = hideAbsent && !noExam
      ? plan.moves.filter((m) => m.what === 'APPENDED' || !byId.get(m.studentId)?.absentFromExam || takeAnyway.includes(m.studentId))
      : plan.moves;
    return sortMoves(base, sortBy);
  }, [hideAbsent, noExam, plan.moves, byId, takeAnyway, sortBy]);

  const incomingIds = useMemo(
    () => visibleMoves.filter((m) => m.what !== 'APPENDED').map((m) => m.studentId),
    [visibleMoves],
  );
  const allManualMoving = incomingIds.length > 0 && incomingIds.every((id) => !holdBack.includes(id));

  const eligibleIds = useMemo(
    () => visibleMoves
      .filter((m) => {
        if (m.what === 'APPENDED') return false;
        const c = byId.get(m.studentId);
        return c ? standing(c) !== 'PASSED' : true;
      })
      .map((m) => m.studentId),
    [visibleMoves, byId],
  );
  const allEligibleTicked = eligibleIds.length > 0 && eligibleIds.every((id) => takeAnyway.includes(id));

  const goingUp = plan.moves.filter((m) => m.what === 'UP').length;
  const appending = plan.moves.filter((m) => m.what === 'APPENDED').length;
  const pendingArchived = plan.moves.filter(
    (m) => m.what === 'ARCHIVED' && m.archiveStatus === 'Pending',
  ).length;
  const archiving = plan.moves.filter((m) => m.what === 'ARCHIVED').length;
  const graduated = archiving - pendingArchived;
  const staying = plan.moves.filter((m) => m.what === 'STAYS').length;

  const nonMovingIds = useMemo(
    () => visibleMoves
      .filter((m) => m.what === 'STAYS' || (m.what === 'ARCHIVED' && m.archiveStatus === 'Pending'))
      .map((m) => m.studentId),
    [visibleMoves],
  );
  const allNonMovingPending = nonMovingIds.length > 0
    && nonMovingIds.every((id) => pendingIds.includes(id));

  function tick(studentId: string, on: boolean) {
    if (on) setPendingIds((was) => was.filter((id) => id !== studentId));
    setTakeAnyway((was) => (on ? (was.includes(studentId) ? was : [...was, studentId]) : was.filter((id) => id !== studentId)));
  }

  function tickAllEligible(on: boolean) {
    const set = new Set(eligibleIds);
    if (on) setPendingIds((was) => was.filter((id) => !set.has(id)));
    setTakeAnyway((was) => (
      on
        ? [...was.filter((id) => !set.has(id)), ...eligibleIds]
        : was.filter((id) => !set.has(id))
    ));
  }

  function togglePending(studentId: string, on: boolean) {
    if (on) {
      setTakeAnyway((was) => was.filter((id) => id !== studentId));
      setPendingIds((was) => (was.includes(studentId) ? was : [...was, studentId]));
    } else {
      setPendingIds((was) => was.filter((id) => id !== studentId));
    }
  }

  function toggleAllNonMovingPending(on: boolean) {
    const set = new Set(nonMovingIds);
    if (on) {
      setTakeAnyway((was) => was.filter((id) => !set.has(id)));
      setPendingIds((was) => [...was.filter((id) => !set.has(id)), ...nonMovingIds]);
    } else {
      setPendingIds((was) => was.filter((id) => !set.has(id)));
    }
  }

  function setRollOverride(studentId: string, val: string) {
    setCustomRolls((prev) => ({ ...prev, [studentId]: val }));
  }

  function keepCurrentRolls() {
    const next: Record<string, string> = {};
    for (const m of basePlan.moves) {
      if (m.what === 'UP') next[m.studentId] = String(m.fromRoll);
    }
    setCustomRolls(next);
  }

  function toggleHold(studentId: string, moveUp: boolean) {
    if (moveUp) setPendingIds((was) => was.filter((id) => id !== studentId));
    setHoldBack((was) => (
      moveUp ? was.filter((id) => id !== studentId)
        : (was.includes(studentId) ? was : [...was, studentId])
    ));
  }

  function toggleAllManual(moveAllUp: boolean) {
    if (moveAllUp) {
      setHoldBack([]);
      const set = new Set(incomingIds);
      setPendingIds((was) => was.filter((id) => !set.has(id)));
    } else {
      setHoldBack(incomingIds);
    }
  }

  const pendingRollOverrides = useMemo(() => {
    const out: Record<string, number | null> = {};
    for (const [id, raw] of Object.entries(pendingCustomRolls)) {
      const trimmed = raw.trim();
      if (trimmed === '') continue;
      out[id] = /^\d+$/.test(trimmed) ? Number(trimmed) : null;
    }
    return out;
  }, [pendingCustomRolls]);

  const pendingPlan = useMemo(() => pendingResolutionPlan({
    fromClassId: classId,
    toClassId: above?.classId ?? null,
    pendingStudents: pendingList,
    sameClassOccupants: students.map((s) => ({
      studentId: s.studentId,
      rollNo: s.rollNo,
      fullName: s.fullName,
    })),
    nextClassOccupants: into.map((s) => ({
      studentId: s.studentId,
      rollNo: s.rollNo,
      fullName: s.fullName,
    })),
    actions: pendingActions,
    customRolls: pendingRollOverrides,
  }), [classId, above, pendingList, students, into, pendingActions, pendingRollOverrides]);

  const pendingApplyingCount = pendingPlan.moves.filter((m) => m.action !== 'KEEP').length;

  function setAllPendingDecision(decision: PendingDecision) {
    const next: Record<string, PendingDecision> = {};
    for (const s of pendingList) next[s.studentId] = decision;
    setPendingActions(next);
  }

  function keepOldRollsForPending() {
    const next: Record<string, string> = {};
    for (const s of pendingList) {
      if ((pendingActions[s.studentId] ?? 'KEEP') !== 'KEEP') {
        next[s.studentId] = String(s.rollNo);
      }
    }
    setPendingCustomRolls(next);
  }

  async function applyPending() {
    if (!pendingApplyingCount || pendingPlan.problem) return;
    setPendingWorking(true);
    setPendingProblem('');
    setPendingNote('');
    try {
      const done = await resolvePendingStudents(pendingPlan.moves, classes, activeSession);
      setPendingNote(bi(
        [
          done.promoted > 0 ? `${done.promoted} promoted to ${above?.className ?? 'next class'} as Running` : '',
          done.restored > 0 ? `${done.restored} set Regular (Running) in ${here?.displayName ?? 'same class'}` : '',
        ].filter(Boolean).join(', ') + '.',
        [
          done.promoted > 0 ? `${fmtNum(done.promoted, lang)} জনকে ${above ? trClassName(above.className, lang) : 'পরবর্তী শ্রেণি'}-তে নিয়মিত হিসেবে উত্তীর্ণ করা হয়েছে` : '',
          done.restored > 0 ? `${fmtNum(done.restored, lang)} জনকে ${here ? classLabel(here) : 'একই শ্রেণি'}-তে নিয়মিত (চলমান) করা হয়েছে` : '',
        ].filter(Boolean).join(', ') + '।',
        lang,
      ));
      const [allInClass, nextRoll] = await Promise.all([
        findStudents(classId, '', true),
        above ? findStudents(above.classId, '') : Promise.resolve([] as StudentDetail[]),
      ]);
      setStudents(allInClass.filter((s) => s.status === 'A'));
      setPendingList(allInClass.filter((s) => normalStudentStatus(s) === 'Pending'));
      setInto(nextRoll);
      setPendingActions({});
      setPendingCustomRolls({});
      void refreshPendingCounts();
    } catch {
      setPendingProblem(bi('Could not update pending students. Nothing was changed.', 'পেন্ডিং শিক্ষার্থীদের হালনাগাদ করা যায়নি। কিছুই বদলানো হয়নি।', lang));
    } finally {
      setPendingWorking(false);
    }
  }

  async function go() {
    if (!plan.moves.length || plan.problem || rollProblem) return;
    setWorking(true); setProblem(''); setNote('');
    try {
      const done = await carryOutPromotion(plan.moves, classes, activeSession);
      setNote(bi(
        `${done.promoted} student(s) moved up`
          + (appending ? `, ${appending} remaining appended after them` : '')
          + (pendingArchived ? `, ${pendingArchived} set to Pending (archived)` : '')
          + (done.archived > pendingArchived
            ? ` and ${done.archived - pendingArchived} graduated & archived`
            : '')
          + '. Their results stay exactly where they were.',
        `${fmtNum(done.promoted, lang)} জন শিক্ষার্থী পরবর্তী শ্রেণিতে উঠেছে`
          + (appending ? `, অবশিষ্ট ${fmtNum(appending, lang)} জন তাদের পরে যোগ হয়েছে` : '')
          + (pendingArchived ? `, ${fmtNum(pendingArchived, lang)} জনকে পেন্ডিং (আর্কাইভ) করা হয়েছে` : '')
          + (done.archived > pendingArchived
            ? ` এবং ${fmtNum(done.archived - pendingArchived, lang)} জন বিদায়ী হিসেবে আর্কাইভ হয়েছে`
            : '')
          + '। তাদের ফলাফল ঠিক আগের জায়গাতেই আছে।',
        lang,
      ));
      // Reload: the class we were looking at (and target class) just changed.
      const [allInClass, nextRoll] = await Promise.all([
        findStudents(classId, '', true),
        above ? findStudents(above.classId, '') : Promise.resolve([] as StudentDetail[]),
      ]);
      setStudents(allInClass.filter((s) => s.status === 'A'));
      setPendingList(allInClass.filter((s) => normalStudentStatus(s) === 'Pending'));
      setInto(nextRoll);
      setTakeAnyway([]);
      setHoldBack([]);
      setPendingIds([]);
      setCustomRolls({});
      setAppendRemaining(false);
      void refreshPendingCounts();
    } catch {
      setProblem(bi('That could not be saved. Nothing was changed.', 'সংরক্ষণ করা যায়নি। কিছুই বদলানো হয়নি।', lang));
    }
    setWorking(false);
  }

  const finals = exams.filter((e) => e.isFinal);

  return (
    <div className="page">
      <div className="card">
        <h1>{tr('Move a class up', lang)}</h1>
        <p className="muted small">
          {lang === 'bn' ? (
            <>
              চূড়ান্ত পরীক্ষার মেধাতালিকা পরের বছরের রোল নম্বর নির্ধারণ করে:
              মেধায় প্রথম জন রোল ১ পায়। নিচের বোতাম না চাপা পর্যন্ত কিছুই
              লেখা হয় না, আর শিক্ষার্থীর আগের ফলাফলে হাত দেওয়া হয় না —
              ফলাফল মনে রাখে কোন শ্রেণি ও রোলে তা দেওয়া হয়েছিল। নতুন বছরের
              জন্য পুরো বিদ্যালয়কে উত্তীর্ণ করছেন?{' '}
              <Link to="/setup/new-session">নতুন শিক্ষাবর্ষ শুরু করুন</Link> সব
              শ্রেণিকে একসাথে উপর থেকে নিচে সামলায়।
            </>
          ) : (
            <>
              The merit list of the final exam decides next year&rsquo;s roll
              numbers: first in merit becomes roll 1. Nothing is written until you
              press the button at the bottom, and a student&rsquo;s past results
              are not touched — a result remembers the class and roll it was
              entered under. Moving the whole school up for a new year?{' '}
              <Link to="/setup/new-session">Start a new session</Link> handles
              every class top-down at once.
            </>
          )}
        </p>

        {!finals.length && !noExam && (
          <p className="warn">
            {lang === 'bn' ? (
              <>
                কোনো পরীক্ষাকেই বছরের চূড়ান্ত পরীক্ষা হিসেবে চিহ্নিত করা হয়নি।{' '}
                <Link to="/exams">পরীক্ষা ও বিষয় সেটআপ</Link>-এ গিয়ে একটিতে{' '}
                <strong>বছরের চূড়ান্ত পরীক্ষা</strong> টিক দিন।
              </>
            ) : (
              <>
                No exam is marked as the final exam of the year. Tick{' '}
                <strong>the final exam of the year</strong> on one, in{' '}
                <Link to="/exams">Exams and subjects</Link>.
              </>
            )}
          </p>
        )}

        <div className="row3">
          <label>
            {bi('Exam (or Without exam)', 'পরীক্ষা (বা পরীক্ষা ছাড়া)', lang)}
            <select value={examId} onChange={(e) => setExamId(e.target.value)}>
              <option value="">{bi('Without exam (move all & decide rolls)', 'পরীক্ষা ছাড়া (সবাইকে তুলুন ও রোল ঠিক করুন)', lang)}</option>
              {finals.map((e) => (
                <option key={e.examId} value={e.examId}>
                  {trExamName(e.examName, lang)} {fmtNum(e.examYear, lang)}{e.published ? '' : bi(' (not published)', ' (প্রকাশিত নয়)', lang)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {tr('Class', lang)}
            <select value={classId} onChange={(e) => setClassId(e.target.value)}>
              <option value="">—</option>
              {classes.map((c) => (
                <option key={c.classId} value={c.classId}>{classLabel(c)}</option>
              ))}
            </select>
          </label>
          <label>
            {bi('Moving to', 'যে শ্রেণিতে উঠবে', lang)}
            <input readOnly value={above ? trClassName(above.className, lang) : (here ? bi('nowhere — archived', 'কোথাও নয় — আর্কাইভ হবে', lang) : '—')} />
          </label>
        </div>

        {exam && !exam.published && (
          <p className="warn">
            {bi('That exam is not published yet. Publish the result before moving the class up, so the merit list everyone can see is the one that decided the roll numbers.', 'ওই পরীক্ষা এখনো প্রকাশিত হয়নি। শ্রেণিকে উত্তীর্ণ করার আগে ফলাফল প্রকাশ করুন, যাতে সবাই যে মেধাতালিকা দেখে সেটিই রোল নম্বর নির্ধারণ করে।', lang)}
          </p>
        )}
        {here && !above && (
          <p className="muted small">
            {bi(
              `There is no class above ${here.displayName}, so these students have finished with the school. They will be archived: kept with all their results, and off every register, mark sheet and fee list.`,
              `${classLabel(here)}-এর উপরে কোনো শ্রেণি নেই, তাই এই শিক্ষার্থীদের বিদ্যালয়ের পাঠ শেষ। তাদের আর্কাইভ করা হবে: সব ফলাফলসহ সংরক্ষিত থাকবে, কিন্তু হাজিরা খাতা, নম্বরপত্র ও ফির তালিকা থেকে সরে যাবে।`,
              lang,
            )}
          </p>
        )}
        {above && into.length > 0 && (
          <label style={{
            display: 'flex', gap: 8, alignItems: 'center', marginTop: 10, cursor: 'pointer',
          }}>
            <input
              type="checkbox"
              checked={appendRemaining}
              style={{ width: 'auto', margin: 0 }}
              onChange={(e) => setAppendRemaining(e.target.checked)}
            />
            <span>
              {bi(
                `Append the ${into.length} remaining student(s) in ${above.className} - ${above.section} after the newly promoted students (new merit rolls 1–${goingUp}, remaining appended at ${goingUp + 1}+)`,
                `${aboveLabel(above)}-তে থেকে যাওয়া ${fmtNum(into.length, lang)} জন শিক্ষার্থীকে নতুন উত্তীর্ণদের পরে যোগ করুন (নতুন মেধা রোল ১–${fmtNum(goingUp, lang)}, অবশিষ্টরা ${fmtNum(goingUp + 1, lang)} থেকে)`,
                lang,
              )}
            </span>
          </label>
        )}
        {problem && <div className="err">{problem}</div>}
        {note && <div className="good">{note}</div>}
        {Object.keys(allPendingByClass).length > 0 && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}>
            <span className="muted small">{bi('Pending students waiting decision:', 'সিদ্ধান্তের অপেক্ষায় পেন্ডিং শিক্ষার্থী:', lang)}</span>
            {classes
              .filter((c) => (allPendingByClass[c.classId] ?? 0) > 0)
              .map((c) => (
                <button
                  key={c.classId}
                  type="button"
                  className={c.classId === classId ? '' : 'ghost'}
                  style={{ margin: 0, padding: '4px 10px', fontSize: 12 }}
                  onClick={() => setClassId(c.classId)}
                >
                  {classLabel(c)} ({fmtNum(allPendingByClass[c.classId], lang)})
                </button>
              ))}
          </div>
        )}
      </div>

      {/* Not an error on the back of a success, or when only Pending students remain in the class. */}
      {plan.problem && !note && !(students.length === 0 && pendingList.length > 0) && (
        <div className="card"><div className="err">{fmtNum(tr(plan.problem, lang), lang)}</div></div>
      )}

      {!busy && !plan.problem && plan.moves.length > 0 && (
        <div className="card">
          {/* Joined rather than concatenated, so a count of nought cannot
              leave a dangling separator at the front. */}
          <h2>
            {bi(
              [
                goingUp > 0 ? `${goingUp} going up` : '',
                appending > 0 ? `${appending} remaining appended` : '',
                pendingArchived > 0 ? `${pendingArchived} pending (archived)` : '',
                graduated > 0 ? `${graduated} archived` : '',
                staying > 0 ? `${staying} staying down` : '',
              ].filter(Boolean).join(' · ') || 'Nothing to do',
              [
                goingUp > 0 ? `${fmtNum(goingUp, lang)} জন উঠবে` : '',
                appending > 0 ? `অবশিষ্ট ${fmtNum(appending, lang)} জন পরে যোগ হবে` : '',
                pendingArchived > 0 ? `${fmtNum(pendingArchived, lang)} জন পেন্ডিং (আর্কাইভ)` : '',
                graduated > 0 ? `${fmtNum(graduated, lang)} জন আর্কাইভ হবে` : '',
                staying > 0 ? `${fmtNum(staying, lang)} জন থেকে যাবে` : '',
              ].filter(Boolean).join(' · ') || 'কিছু করার নেই',
              lang,
            )}
            {hideAbsent && absentHiddenCount > 0
              ? bi(` · ${absentHiddenCount} absent hidden`, ` · অনুপস্থিত ${fmtNum(absentHiddenCount, lang)} জন লুকানো`, lang)
              : ''}
          </h2>
          {plan.warnings.map((w) => (
            <p key={w} className="warn" style={{ fontSize: 13 }}>{fmtNum(w, lang)}</p>
          ))}

          <div style={{
            display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', margin: '10px 0',
          }}>
            {!noExam && (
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
            )}
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, margin: 0 }}>
              <span>{bi('Sort by', 'সাজানোর ক্রম', lang)}</span>
              <select
                aria-label={bi('Sort by', 'সাজানোর ক্রম', lang)}
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as PromotionSort)}
                style={{ width: 'auto', margin: 0 }}
              >
                <option value="new-roll">{tr('New roll', lang)}</option>
                <option value="roll">{bi('Current roll', 'বর্তমান রোল', lang)}</option>
              </select>
            </label>
            {above && (goingUp + appending) > 0 && (
              <>
                <button
                  type="button"
                  className="ghost"
                  style={{ margin: 0 }}
                  onClick={keepCurrentRolls}
                >
                  {bi('Keep current rolls', 'বর্তমান রোলই রাখুন', lang)}
                </button>
                {Object.keys(customRolls).length > 0 && (
                  <button
                    type="button"
                    className="ghost"
                    style={{ margin: 0 }}
                    onClick={() => setCustomRolls({})}
                  >
                    {bi(`Auto 1–${goingUp}`, `স্বয়ংক্রিয় ১–${fmtNum(goingUp, lang)}`, lang)}
                  </button>
                )}
              </>
            )}
            {!noExam && eligibleIds.length > 0 && (
              <button
                type="button"
                className="ghost"
                style={{ margin: 0 }}
                onClick={() => tickAllEligible(!allEligibleTicked)}
              >
                {allEligibleTicked
                  ? bi(`Untick all Take up anyway (${eligibleIds.length})`, `সবার "তবুও উপরে তুলুন" টিক তুলে দিন (${fmtNum(eligibleIds.length, lang)})`, lang)
                  : bi(`Tick all Take up anyway (${eligibleIds.length})`, `সবাইকে "তবুও উপরে তুলুন" টিক দিন (${fmtNum(eligibleIds.length, lang)})`, lang)}
              </button>
            )}
            {nonMovingIds.length > 0 && (
              <button
                type="button"
                className="ghost"
                style={{ margin: 0 }}
                onClick={() => toggleAllNonMovingPending(!allNonMovingPending)}
              >
                {allNonMovingPending
                  ? bi(`Clear Pending (${nonMovingIds.length})`, `পেন্ডিং বাতিল করুন (${fmtNum(nonMovingIds.length, lang)})`, lang)
                  : bi(`Set non-moving Pending (${nonMovingIds.length})`, `না-ওঠাদের পেন্ডিং করুন (${fmtNum(nonMovingIds.length, lang)})`, lang)}
              </button>
            )}
          </div>

          <div className="scroll-x">
            <table className="grid">
              <thead>
                <tr>
                  {!noExam && <th>{tr('Position', lang)}</th>}
                  <th>{tr('Roll', lang)}</th>
                  <th>{tr('Name', lang)}</th>
                  {streamed && <th>{bi('Grp', 'বিভাগ', lang)}</th>}
                  {!noExam && (
                    <>
                      <th style={{ textAlign: 'right' }}>{tr('GPA', lang)}</th>
                      <th style={{ textAlign: 'center' }}>{tr('Grade', lang)}</th>
                      <th style={{ textAlign: 'right' }} title={bi('The marks the merit position was worked out on.', 'যে নম্বরের ভিত্তিতে মেধাক্রম নির্ধারণ করা হয়েছে।', lang)}>
                        {tr('Total', lang)}
                      </th>
                      <th style={{ textAlign: 'right' }} title={bi('Compulsory subjects failed, counting a blank as zero.', 'আবশ্যিক বিষয়ে অকৃতকার্য, খালি থাকলে শূন্য ধরা হয়েছে।', lang)}>
                        {tr('Failed', lang)}
                      </th>
                      {tiePaper && (
                        <th
                          style={{ textAlign: 'right' }}
                          title={bi(`${tiePaper.subjectName} — the first paper of the school's order`, `${subjectDisplayName(tiePaper, lang)} — বিদ্যালয়ের ক্রমে প্রথম পত্র`, lang)}
                        >
                          {lang === 'bn' ? subjectDisplayName(tiePaper, lang) : shortName(tiePaper.subjectName)}
                        </th>
                      )}
                      <th>{tr('Result', lang)}</th>
                    </>
                  )}
                  <th>{tr('New roll', lang)}</th>
                  <th>
                    {noExam ? (
                      <label style={{
                        display: 'inline-flex', alignItems: 'center', gap: 6, cursor: incomingIds.length ? 'pointer' : 'default', margin: 0,
                      }}>
                        <input
                          type="checkbox"
                          checked={allManualMoving}
                          disabled={incomingIds.length === 0}
                          onChange={(e) => toggleAllManual(e.target.checked)}
                          style={{ width: 'auto', margin: 0 }}
                          aria-label={bi('Tick or untick all students to move up', 'উপরে তোলার জন্য সব শিক্ষার্থীকে টিক দিন বা তুলে দিন', lang)}
                        />
                        <span>{bi('Move up', 'উপরে তুলুন', lang)}</span>
                      </label>
                    ) : (
                      <label style={{
                        display: 'inline-flex', alignItems: 'center', gap: 6, cursor: eligibleIds.length ? 'pointer' : 'default', margin: 0,
                      }}>
                        <input
                          type="checkbox"
                          checked={allEligibleTicked}
                          disabled={eligibleIds.length === 0}
                          onChange={(e) => tickAllEligible(e.target.checked)}
                          style={{ width: 'auto', margin: 0 }}
                          aria-label={bi('Tick or untick all non-passing students for Take up anyway', 'অকৃতকার্য সব শিক্ষার্থীকে তবুও উপরে তোলার টিক দিন বা তুলে দিন', lang)}
                        />
                        <span>{bi('Move up', 'উপরে তুলুন', lang)}</span>
                      </label>
                    )}
                  </th>
                  <th>{bi('Pending', 'পেন্ডিং', lang)}</th>
                </tr>
              </thead>
              <tbody>
                {visibleMoves.length === 0 && (
                  <tr>
                    <td
                      colSpan={(noExam ? 5 : 10) + (streamed ? 1 : 0) + (tiePaper ? 1 : 0)}
                      style={{ textAlign: 'center', color: 'var(--muted)', padding: '14px 8px' }}
                    >
                      {bi('All students in this section are absent (no marks entered yet). Uncheck “Hide absent students” to view them.', 'এই শাখার সব শিক্ষার্থী অনুপস্থিত (এখনো কোনো নম্বর দেওয়া হয়নি)। দেখতে “অনুপস্থিত শিক্ষার্থীদের লুকান” টিকটি তুলে দিন।', lang)}
                    </td>
                  </tr>
                )}
                {visibleMoves.map((m: Move) => {
                  if (m.what === 'APPENDED') {
                    return (
                      <tr key={m.studentId} className="dim">
                        {!noExam && <td>—</td>}
                        <td>{fmtNum(m.fromRoll, lang)}</td>
                        <td>
                          <Link to={`/students/${m.studentId}`}>{studentDisplayName(m.fullName, lang)}</Link>
                          <span style={{ color: 'var(--muted)' }}>
                            {bi(
                              ` · remaining in ${above?.className ?? 'next class'}`,
                              ` · ${above ? trClassName(above.className, lang) : 'পরবর্তী শ্রেণি'}-তে থেকে যাওয়া`,
                              lang,
                            )}
                          </span>
                        </td>
                        {streamed && <td style={{ color: 'var(--muted)' }}>—</td>}
                        {!noExam && (
                          <>
                            <td style={{ textAlign: 'right', color: 'var(--muted)' }}>—</td>
                            <td style={{ textAlign: 'center', color: 'var(--muted)' }}>·</td>
                            <td style={{ textAlign: 'right', color: 'var(--muted)' }}>—</td>
                            <td style={{ textAlign: 'right', color: 'var(--muted)' }}>—</td>
                            {tiePaper && <td style={{ textAlign: 'right', color: 'var(--muted)' }}>—</td>}
                            <td style={{ color: 'var(--muted)' }}>{bi('Remaining — appended', 'অবশিষ্ট — পরে যোগ হবে', lang)}</td>
                          </>
                        )}
                        <td>
                          <input
                            type="number"
                            min={1}
                            value={customRolls[m.studentId] ?? (m.toRoll !== null ? String(m.toRoll) : '')}
                            onChange={(e) => setRollOverride(m.studentId, e.target.value)}
                            aria-label={bi(`New roll for ${m.fullName}`, `${studentDisplayName(m.fullName, lang)}-এর নতুন রোল`, lang)}
                            style={{ width: 68, padding: '4px 6px', margin: 0 }}
                          />
                        </td>
                        <td />
                        <td />
                      </tr>
                    );
                  }
                  const c = byId.get(m.studentId);
                  const how = standing(c ?? ({} as Candidate));
                  const failedCount = c?.failedCount ?? c?.failed.length ?? 0;
                  const meritTotal = c?.meritTotal ?? c?.total ?? null;
                  const showBracketedGpa = Boolean(c?.incomplete && c?.meritGpa !== null && c?.meritGpa !== undefined);
                  const editableRoll = m.what === 'UP' && above !== null;
                  return (
                    <tr key={m.studentId} className={m.what === 'STAYS' ? 'dim' : ''}>
                      {!noExam && <td><strong>{c?.meritPosition != null ? fmtNum(c.meritPosition, lang) : '—'}</strong></td>}
                      <td>{fmtNum(m.fromRoll, lang)}</td>
                      <td>
                        <Link to={`/students/${m.studentId}`}>{studentDisplayName(m.fullName, lang)}</Link>
                        {!noExam && c?.incomplete && (
                          <span style={{ color: 'var(--muted)' }}>
                            {c.absentFromExam ? bi(' · absent / no marks', ' · অনুপস্থিত / নম্বর নেই', lang) : bi(' · marks not all in', ' · সব নম্বর আসেনি', lang)}
                          </span>
                        )}
                      </td>
                      {streamed && (
                        <td style={{ color: 'var(--muted)' }}>{tr(shortGroup(c?.groupName), lang)}</td>
                      )}
                      {!noExam && (
                        <>
                          <td style={{
                            textAlign: 'right',
                            fontWeight: c?.incomplete ? 400 : 700,
                            color: c?.incomplete
                              ? 'var(--muted)'
                              : c?.letter === 'F' ? 'var(--bad)' : undefined,
                          }}>
                            {fmtNum(showBracketedGpa ? `(${gpaText(c?.meritGpa ?? null)})` : gpaText(c?.gpa ?? null), lang)}
                          </td>
                          <td style={{
                            textAlign: 'center',
                            color: c?.incomplete
                              ? 'var(--muted)'
                              : c?.letter === 'F' ? 'var(--bad)' : undefined,
                          }}>
                            {c?.incomplete ? '·' : (c?.letter || '—')}
                          </td>
                          <td style={{ textAlign: 'right' }}>{meritTotal != null ? fmtNum(meritTotal, lang) : '—'}</td>
                          <td style={{
                            textAlign: 'right',
                            color: failedCount > 0 ? 'var(--bad)' : 'var(--muted)',
                          }}>
                            {failedCount > 0 ? fmtNum(failedCount, lang) : '—'}
                          </td>
                          {tiePaper && (
                            <td style={{ textAlign: 'right' }}>{c?.firstPaper != null ? fmtNum(c.firstPaper, lang) : '—'}</td>
                          )}
                          <td className={how === 'PASSED' ? '' : 'bad'}>
                            {how === 'PASSED' ? tr('Passed', lang)
                              : how === 'FAILED'
                                ? bi(
                                    `Failed ${c?.failed.join(', ')}`,
                                    `অকৃতকার্য: ${c?.failed.map((n) => autoBanglaSubjectName(n) || n).join(', ')}`,
                                    lang,
                                  )
                                : c?.absentFromExam ? bi('Absent (no marks)', 'অনুপস্থিত (নম্বর নেই)', lang) : bi('Marks not all in', 'সব নম্বর আসেনি', lang)}
                          </td>
                        </>
                      )}
                      <td>
                        {editableRoll ? (
                          <input
                            type="number"
                            min={1}
                            value={customRolls[m.studentId] ?? (m.toRoll !== null ? String(m.toRoll) : '')}
                            onChange={(e) => setRollOverride(m.studentId, e.target.value)}
                            aria-label={bi(`New roll for ${m.fullName}`, `${studentDisplayName(m.fullName, lang)}-এর নতুন রোল`, lang)}
                            style={{ width: 68, padding: '4px 6px', margin: 0 }}
                          />
                        ) : (
                          <strong>
                            {m.what === 'ARCHIVED'
                              ? (m.archiveStatus === 'Pending' ? bi('pending (archived)', 'পেন্ডিং (আর্কাইভ)', lang) : bi('archived', 'আর্কাইভ', lang))
                              : bi('stays', 'থেকে যাবে', lang)}
                          </strong>
                        )}
                      </td>
                      <td>
                        {noExam || how === 'PASSED' ? (
                          <input
                            type="checkbox"
                            checked={!holdBack.includes(m.studentId) && !pendingIds.includes(m.studentId)}
                            onChange={(e) => toggleHold(m.studentId, e.target.checked)}
                            aria-label={bi(`Move ${m.fullName} up`, `${studentDisplayName(m.fullName, lang)}-কে উপরে তুলুন`, lang)}
                          />
                        ) : (
                          <input
                            type="checkbox"
                            checked={takeAnyway.includes(m.studentId) && !pendingIds.includes(m.studentId)}
                            onChange={(e) => tick(m.studentId, e.target.checked)}
                            aria-label={bi(`Take ${m.fullName} up anyway`, `${studentDisplayName(m.fullName, lang)}-কে তবুও উপরে তুলুন`, lang)}
                          />
                        )}
                      </td>
                      <td>
                        <input
                          type="checkbox"
                          checked={pendingIds.includes(m.studentId)}
                          onChange={(e) => togglePending(m.studentId, e.target.checked)}
                          aria-label={bi(`Set ${m.fullName} Pending (archive)`, `${studentDisplayName(m.fullName, lang)}-কে পেন্ডিং (আর্কাইভ) করুন`, lang)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {rollProblem && <div className="err" style={{ marginTop: 10 }}>{fmtNum(tr(rollProblem, lang), lang)}</div>}

          <p className="muted small" style={{ marginTop: 10 }}>
            {noExam ? (
              lang === 'bn' ? (
                <>
                  কোনো পরীক্ষা বেছে নেওয়া হয়নি, তাই সব শিক্ষার্থী বর্তমান রোলের ক্রমে আছে।
                  যারা থেকে যাবে তাদের টিক তুলে দিন এবং উপরে তোলার আগে যেকোনো শিক্ষার্থীর{' '}
                  <strong>নতুন রোল</strong> সরাসরি সম্পাদনা করুন।
                </>
              ) : (
                <>
                  No exam is selected, so every student appears in current roll order.
                  Untick anyone staying down and edit any student&rsquo;s <strong>New roll</strong>{' '}
                  number directly before moving up.
                </>
              )
            ) : lang === 'bn' ? (
              <>
                মেধাতালিকার ক্রম অনুসরণ করে (জিপিএ &rarr; কম বিষয়ে অকৃতকার্য &rarr; মোট নম্বর &rarr;{' '}
                {tiePaper ? subjectDisplayName(tiePaper, lang) : 'প্রথম পত্র'} &rarr; রোল)। কৃতকার্য কোনো
                শিক্ষার্থীকে একই শ্রেণিতে রাখতে টিক তুলে দিন, অকৃতকার্যদের তবুও উপরে তুলতে টিক দিন,
                অথবা <strong>নতুন রোল</strong> সরাসরি সম্পাদনা করুন।
              </>
            ) : (
              <>
                Follows the Merit list order (GPA &rarr; fewer subjects failed &rarr; total marks &rarr;{' '}
                {tiePaper ? tiePaper.subjectName : 'first paper'} &rarr; roll). Untick any passing student
                to keep them in the same class, tick non-passing students to move them up anyway, or edit{' '}
                <strong>New roll</strong> directly.
              </>
            )}
          </p>

          <div className="actions">
            <button
              type="button"
              onClick={go}
              disabled={working || !!plan.problem || !!rollProblem || (goingUp + archiving) === 0
                || (!noExam && exam ? !exam.published : false)}
            >
              {working ? tr('Working…', lang)
                : archiving > 0 && goingUp === 0
                  ? (pendingArchived === archiving
                    ? bi(`Set ${pendingArchived} student${pendingArchived === 1 ? '' : 's'} Pending (archive)`, `${fmtNum(pendingArchived, lang)} জন শিক্ষার্থীকে পেন্ডিং (আর্কাইভ) করুন`, lang)
                    : bi(`Archive ${archiving} student${archiving === 1 ? '' : 's'}`, `${fmtNum(archiving, lang)} জন শিক্ষার্থীকে আর্কাইভ করুন`, lang))
                  : bi(`Move ${goingUp} student${goingUp === 1 ? '' : 's'} up`, `${fmtNum(goingUp, lang)} জন শিক্ষার্থীকে উপরে তুলুন`, lang)}
            </button>
            <Link className="btn ghost" to="/results">{bi('See the result sheet first', 'আগে ফলাফল শিট দেখুন', lang)}</Link>
          </div>
        </div>
      )}

      {!busy && classId && (pendingList.length > 0 || pendingNote) && (
        <div className="card">
          <h2>{bi(`Pending students in ${here?.displayName ?? 'this class'} (${pendingList.length})`, `${here ? classLabel(here) : 'এই শ্রেণি'}-তে পেন্ডিং শিক্ষার্থী (${fmtNum(pendingList.length, lang)})`, lang)}</h2>
          <p className="muted small" style={{ marginTop: 0 }}>
            {lang === 'bn' ? (
              <>
                প্রতিটি <strong>পেন্ডিং</strong> শিক্ষার্থীকে{' '}
                <strong>{above ? aboveLabel(above) : 'পরবর্তী শ্রেণি (নেই)'}</strong>-তে
                উত্তীর্ণ করা হবে, নাকি <strong>{here ? classLabel(here) : ''}</strong>-তে{' '}
                <strong>নিয়মিত (চলমান)</strong> হিসেবে ফিরিয়ে আনা হবে তা ঠিক করুন, এবং তাদের{' '}
                <strong>নতুন রোল</strong> লিখুন (খালি রাখলে পরের খালি রোলটি স্বয়ংক্রিয়ভাবে বসবে)।
              </>
            ) : (
              <>
                Decide whether each <strong>Pending</strong> student is promoted to{' '}
                <strong>{above ? formatClassLabel(above.className, above.section) : 'next class (none)'}</strong>{' '}
                or restored as <strong>Regular (Running)</strong> in{' '}
                <strong>{here?.displayName}</strong>, and enter their <strong>New roll</strong> number
                (auto-filled with the next free roll if left blank).
              </>
            )}
          </p>

          {pendingNote && <div className="good" style={{ marginBottom: 10 }}>{pendingNote}</div>}

          {pendingList.length > 0 && (
            <>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                {above && (
                  <button
                    type="button"
                    className="ghost"
                    style={{ margin: 0 }}
                    onClick={() => setAllPendingDecision('PROMOTE')}
                  >
                    {bi(`Promote all to ${above.className}`, `সবাইকে ${trClassName(above.className, lang)}-তে উত্তীর্ণ করুন`, lang)}
                  </button>
                )}
                <button
                  type="button"
                  className="ghost"
                  style={{ margin: 0 }}
                  onClick={() => setAllPendingDecision('SAME_CLASS')}
                >
                  {bi(`Set all Regular in ${here?.className ?? 'same class'}`, `সবাইকে ${here ? trClassName(here.className, lang) : 'একই শ্রেণি'}-তে নিয়মিত করুন`, lang)}
                </button>
                <button
                  type="button"
                  className="ghost"
                  style={{ margin: 0 }}
                  onClick={() => setAllPendingDecision('KEEP')}
                >
                  {bi('Keep all Pending', 'সবাইকে পেন্ডিং রাখুন', lang)}
                </button>
                {pendingApplyingCount > 0 && (
                  <>
                    <button
                      type="button"
                      className="ghost"
                      style={{ margin: 0 }}
                      onClick={keepOldRollsForPending}
                    >
                      {bi('Keep old rolls', 'পুরোনো রোলই রাখুন', lang)}
                    </button>
                    {Object.keys(pendingCustomRolls).length > 0 && (
                      <button
                        type="button"
                        className="ghost"
                        style={{ margin: 0 }}
                        onClick={() => setPendingCustomRolls({})}
                      >
                        {bi('Auto free rolls', 'স্বয়ংক্রিয় খালি রোল', lang)}
                      </button>
                    )}
                  </>
                )}
              </div>

              <div className="scroll-x">
                <table className="grid">
                  <thead>
                    <tr>
                      <th>{bi('Old roll', 'পুরোনো রোল', lang)}</th>
                      <th>{tr('Name', lang)}</th>
                      <th>{bi('Decision', 'সিদ্ধান্ত', lang)}</th>
                      <th>{tr('New roll', lang)}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pendingPlan.moves.map((m) => (
                      <tr key={m.studentId} className={m.action === 'KEEP' ? 'dim' : ''}>
                        <td>{fmtNum(m.fromRoll, lang)}</td>
                        <td>
                          <Link to={`/students/${m.studentId}`}>{studentDisplayName(m.fullName, lang)}</Link>
                        </td>
                        <td>
                          <select
                            aria-label={bi(`Decision for ${m.fullName}`, `${studentDisplayName(m.fullName, lang)}-এর সিদ্ধান্ত`, lang)}
                            value={m.action}
                            onChange={(e) => setPendingActions((prev) => ({
                              ...prev,
                              [m.studentId]: e.target.value as PendingDecision,
                            }))}
                            style={{ width: 'auto', minWidth: 220, margin: 0 }}
                          >
                            <option value="KEEP">{bi('Keep Pending', 'পেন্ডিং রাখুন', lang)}</option>
                            {above && (
                              <option value="PROMOTE">
                                {bi(`Promote to ${above.className} - ${above.section} (Regular)`, `${aboveLabel(above)}-তে উত্তীর্ণ করুন (নিয়মিত)`, lang)}
                              </option>
                            )}
                            <option value="SAME_CLASS">
                              {bi(`Set Regular in ${here?.displayName ?? 'same class'}`, `${here ? classLabel(here) : 'একই শ্রেণি'}-তে নিয়মিত করুন`, lang)}
                            </option>
                          </select>
                        </td>
                        <td>
                          {m.action === 'KEEP' ? (
                            <span className="muted">{bi('pending', 'পেন্ডিং', lang)}</span>
                          ) : (
                            <input
                              type="number"
                              min={1}
                              value={pendingCustomRolls[m.studentId] ?? (m.toRoll !== null ? String(m.toRoll) : '')}
                              onChange={(e) => setPendingCustomRolls((prev) => ({
                                ...prev,
                                [m.studentId]: e.target.value,
                              }))}
                              aria-label={bi(`New roll for ${m.fullName}`, `${studentDisplayName(m.fullName, lang)}-এর নতুন রোল`, lang)}
                              style={{ width: 76, padding: '4px 6px', margin: 0 }}
                            />
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {pendingPlan.problem && <div className="err" style={{ marginTop: 10 }}>{fmtNum(tr(pendingPlan.problem, lang), lang)}</div>}
              {pendingProblem && <div className="err" style={{ marginTop: 10 }}>{pendingProblem}</div>}

              <div className="actions" style={{ marginTop: 12 }}>
                <button
                  type="button"
                  onClick={applyPending}
                  disabled={pendingWorking || pendingApplyingCount === 0 || !!pendingPlan.problem}
                >
                  {pendingWorking
                    ? tr('Saving…', lang)
                    : bi(`Apply to ${pendingApplyingCount} pending student${pendingApplyingCount === 1 ? '' : 's'}`, `${fmtNum(pendingApplyingCount, lang)} জন পেন্ডিং শিক্ষার্থীর ক্ষেত্রে প্রয়োগ করুন`, lang)}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
