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
      .catch(() => setProblem('Could not load the exams.'))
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
        if (live) setProblem('Could not load that class.');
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
      setPendingNote(
        [
          done.promoted > 0 ? `${done.promoted} promoted to ${above?.className ?? 'next class'} as Running` : '',
          done.restored > 0 ? `${done.restored} set Regular (Running) in ${here?.displayName ?? 'same class'}` : '',
        ].filter(Boolean).join(', ') + '.',
      );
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
      setPendingProblem('Could not update pending students. Nothing was changed.');
    } finally {
      setPendingWorking(false);
    }
  }

  async function go() {
    if (!plan.moves.length || plan.problem || rollProblem) return;
    setWorking(true); setProblem(''); setNote('');
    try {
      const done = await carryOutPromotion(plan.moves, classes, activeSession);
      setNote(
        `${done.promoted} student(s) moved up`
        + (appending ? `, ${appending} remaining appended after them` : '')
        + (pendingArchived ? `, ${pendingArchived} set to Pending (archived)` : '')
        + (done.archived > pendingArchived
          ? ` and ${done.archived - pendingArchived} graduated & archived`
          : '')
        + '. Their results stay exactly where they were.',
      );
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
      setProblem('That could not be saved. Nothing was changed.');
    }
    setWorking(false);
  }

  const finals = exams.filter((e) => e.isFinal);

  return (
    <div className="page">
      <div className="card">
        <h1>Move a class up</h1>
        <p className="muted small">
          The merit list of the final exam decides next year&rsquo;s roll
          numbers: first in merit becomes roll 1. Nothing is written until you
          press the button at the bottom, and a student&rsquo;s past results
          are not touched — a result remembers the class and roll it was
          entered under. Moving the whole school up for a new year?{' '}
          <Link to="/setup/new-session">Start a new session</Link> handles
          every class top-down at once.
        </p>

        {!finals.length && !noExam && (
          <p className="warn">
            No exam is marked as the final exam of the year. Tick{' '}
            <strong>the final exam of the year</strong> on one, in{' '}
            <Link to="/exams">Exams and subjects</Link>.
          </p>
        )}

        <div className="row3">
          <label>
            Exam (or Without exam)
            <select value={examId} onChange={(e) => setExamId(e.target.value)}>
              <option value="">Without exam (move all &amp; decide rolls)</option>
              {finals.map((e) => (
                <option key={e.examId} value={e.examId}>
                  {e.examName} {e.examYear}{e.published ? '' : ' (not published)'}
                </option>
              ))}
            </select>
          </label>
          <label>
            Class
            <select value={classId} onChange={(e) => setClassId(e.target.value)}>
              <option value="">—</option>
              {classes.map((c) => (
                <option key={c.classId} value={c.classId}>{c.displayName}</option>
              ))}
            </select>
          </label>
          <label>
            Moving to
            <input readOnly value={above ? above.className : (here ? 'nowhere — archived' : '—')} />
          </label>
        </div>

        {exam && !exam.published && (
          <p className="warn">
            That exam is not published yet. Publish the result before moving the
            class up, so the merit list everyone can see is the one that decided
            the roll numbers.
          </p>
        )}
        {here && !above && (
          <p className="muted small">
            There is no class above {here.displayName}, so these students have
            finished with the school. They will be archived: kept with all their
            results, and off every register, mark sheet and fee list.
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
              Append the {into.length} remaining student(s) in {above.className} - {above.section}{' '}
              after the newly promoted students (new merit rolls 1–{goingUp}, remaining appended at {goingUp + 1}+)
            </span>
          </label>
        )}
        {problem && <div className="err">{problem}</div>}
        {note && <div className="good">{note}</div>}
        {Object.keys(allPendingByClass).length > 0 && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}>
            <span className="muted small">Pending students waiting decision:</span>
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
                  {c.displayName} ({allPendingByClass[c.classId]})
                </button>
              ))}
          </div>
        )}
      </div>

      {/* Not an error on the back of a success, or when only Pending students remain in the class. */}
      {plan.problem && !note && !(students.length === 0 && pendingList.length > 0) && (
        <div className="card"><div className="err">{plan.problem}</div></div>
      )}

      {!busy && !plan.problem && plan.moves.length > 0 && (
        <div className="card">
          {/* Joined rather than concatenated, so a count of nought cannot
              leave a dangling separator at the front. */}
          <h2>
            {[
              goingUp > 0 ? `${goingUp} going up` : '',
              appending > 0 ? `${appending} remaining appended` : '',
              pendingArchived > 0 ? `${pendingArchived} pending (archived)` : '',
              graduated > 0 ? `${graduated} archived` : '',
              staying > 0 ? `${staying} staying down` : '',
            ].filter(Boolean).join(' · ') || 'Nothing to do'}
            {hideAbsent && absentHiddenCount > 0 ? ` · ${absentHiddenCount} absent hidden` : ''}
          </h2>
          {plan.warnings.map((w) => (
            <p key={w} className="warn" style={{ fontSize: 13 }}>{w}</p>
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
                <span>Hide absent students (no marks in any subject)</span>
              </label>
            )}
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, margin: 0 }}>
              <span>Sort by</span>
              <select
                aria-label="Sort by"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as PromotionSort)}
                style={{ width: 'auto', margin: 0 }}
              >
                <option value="new-roll">New roll</option>
                <option value="roll">Current roll</option>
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
                  Keep current rolls
                </button>
                {Object.keys(customRolls).length > 0 && (
                  <button
                    type="button"
                    className="ghost"
                    style={{ margin: 0 }}
                    onClick={() => setCustomRolls({})}
                  >
                    Auto 1–{goingUp}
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
                  ? `Untick all Take up anyway (${eligibleIds.length})`
                  : `Tick all Take up anyway (${eligibleIds.length})`}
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
                  ? `Clear Pending (${nonMovingIds.length})`
                  : `Set non-moving Pending (${nonMovingIds.length})`}
              </button>
            )}
          </div>

          <div className="scroll-x">
            <table className="grid">
              <thead>
                <tr>
                  {!noExam && <th>Position</th>}
                  <th>Roll</th>
                  <th>Name</th>
                  {streamed && <th>Grp</th>}
                  {!noExam && (
                    <>
                      <th style={{ textAlign: 'right' }}>GPA</th>
                      <th style={{ textAlign: 'center' }}>Grade</th>
                      <th style={{ textAlign: 'right' }} title="The marks the merit position was worked out on.">
                        Total
                      </th>
                      <th style={{ textAlign: 'right' }} title="Compulsory subjects failed, counting a blank as zero.">
                        Failed
                      </th>
                      {tiePaper && (
                        <th
                          style={{ textAlign: 'right' }}
                          title={`${tiePaper.subjectName} — the first paper of the school's order`}
                        >
                          {shortName(tiePaper.subjectName)}
                        </th>
                      )}
                      <th>Result</th>
                    </>
                  )}
                  <th>New roll</th>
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
                          aria-label="Tick or untick all students to move up"
                        />
                        <span>Move up</span>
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
                          aria-label="Tick or untick all non-passing students for Take up anyway"
                        />
                        <span>Move up</span>
                      </label>
                    )}
                  </th>
                  <th>Pending</th>
                </tr>
              </thead>
              <tbody>
                {visibleMoves.length === 0 && (
                  <tr>
                    <td
                      colSpan={(noExam ? 5 : 10) + (streamed ? 1 : 0) + (tiePaper ? 1 : 0)}
                      style={{ textAlign: 'center', color: 'var(--muted)', padding: '14px 8px' }}
                    >
                      All students in this section are absent (no marks entered yet). Uncheck &ldquo;Hide absent students&rdquo; to view them.
                    </td>
                  </tr>
                )}
                {visibleMoves.map((m: Move) => {
                  if (m.what === 'APPENDED') {
                    return (
                      <tr key={m.studentId} className="dim">
                        {!noExam && <td>—</td>}
                        <td>{m.fromRoll}</td>
                        <td>
                          <Link to={`/students/${m.studentId}`}>{m.fullName}</Link>
                          <span style={{ color: 'var(--muted)' }}>
                            {' '}· remaining in {above?.className ?? 'next class'}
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
                            <td style={{ color: 'var(--muted)' }}>Remaining — appended</td>
                          </>
                        )}
                        <td>
                          <input
                            type="number"
                            min={1}
                            value={customRolls[m.studentId] ?? (m.toRoll !== null ? String(m.toRoll) : '')}
                            onChange={(e) => setRollOverride(m.studentId, e.target.value)}
                            aria-label={`New roll for ${m.fullName}`}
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
                      {!noExam && <td><strong>{c?.meritPosition ?? '—'}</strong></td>}
                      <td>{m.fromRoll}</td>
                      <td>
                        <Link to={`/students/${m.studentId}`}>{m.fullName}</Link>
                        {!noExam && c?.incomplete && (
                          <span style={{ color: 'var(--muted)' }}>
                            {c.absentFromExam ? ' · absent / no marks' : ' · marks not all in'}
                          </span>
                        )}
                      </td>
                      {streamed && (
                        <td style={{ color: 'var(--muted)' }}>{shortGroup(c?.groupName)}</td>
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
                            {showBracketedGpa ? `(${gpaText(c?.meritGpa ?? null)})` : gpaText(c?.gpa ?? null)}
                          </td>
                          <td style={{
                            textAlign: 'center',
                            color: c?.incomplete
                              ? 'var(--muted)'
                              : c?.letter === 'F' ? 'var(--bad)' : undefined,
                          }}>
                            {c?.incomplete ? '·' : (c?.letter || '—')}
                          </td>
                          <td style={{ textAlign: 'right' }}>{meritTotal ?? '—'}</td>
                          <td style={{
                            textAlign: 'right',
                            color: failedCount > 0 ? 'var(--bad)' : 'var(--muted)',
                          }}>
                            {failedCount > 0 ? failedCount : '—'}
                          </td>
                          {tiePaper && (
                            <td style={{ textAlign: 'right' }}>{c?.firstPaper ?? '—'}</td>
                          )}
                          <td className={how === 'PASSED' ? '' : 'bad'}>
                            {how === 'PASSED' ? 'Passed'
                              : how === 'FAILED' ? `Failed ${c?.failed.join(', ')}`
                                : c?.absentFromExam ? 'Absent (no marks)' : 'Marks not all in'}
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
                            aria-label={`New roll for ${m.fullName}`}
                            style={{ width: 68, padding: '4px 6px', margin: 0 }}
                          />
                        ) : (
                          <strong>
                            {m.what === 'ARCHIVED'
                              ? (m.archiveStatus === 'Pending' ? 'pending (archived)' : 'archived')
                              : 'stays'}
                          </strong>
                        )}
                      </td>
                      <td>
                        {noExam || how === 'PASSED' ? (
                          <input
                            type="checkbox"
                            checked={!holdBack.includes(m.studentId) && !pendingIds.includes(m.studentId)}
                            onChange={(e) => toggleHold(m.studentId, e.target.checked)}
                            aria-label={`Move ${m.fullName} up`}
                          />
                        ) : (
                          <input
                            type="checkbox"
                            checked={takeAnyway.includes(m.studentId) && !pendingIds.includes(m.studentId)}
                            onChange={(e) => tick(m.studentId, e.target.checked)}
                            aria-label={`Take ${m.fullName} up anyway`}
                          />
                        )}
                      </td>
                      <td>
                        <input
                          type="checkbox"
                          checked={pendingIds.includes(m.studentId)}
                          onChange={(e) => togglePending(m.studentId, e.target.checked)}
                          aria-label={`Set ${m.fullName} Pending (archive)`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {rollProblem && <div className="err" style={{ marginTop: 10 }}>{rollProblem}</div>}

          <p className="muted small" style={{ marginTop: 10 }}>
            {noExam ? (
              <>
                No exam is selected, so every student appears in current roll order.
                Untick anyone staying down and edit any student&rsquo;s <strong>New roll</strong>{' '}
                number directly before moving up.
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
              {working ? 'Working…'
                : archiving > 0 && goingUp === 0
                  ? (pendingArchived === archiving
                    ? `Set ${pendingArchived} student${pendingArchived === 1 ? '' : 's'} Pending (archive)`
                    : `Archive ${archiving} student${archiving === 1 ? '' : 's'}`)
                  : `Move ${goingUp} student${goingUp === 1 ? '' : 's'} up`}
            </button>
            <Link className="btn ghost" to="/results">See the result sheet first</Link>
          </div>
        </div>
      )}

      {!busy && classId && (pendingList.length > 0 || pendingNote) && (
        <div className="card">
          <h2>Pending students in {here?.displayName ?? 'this class'} ({pendingList.length})</h2>
          <p className="muted small" style={{ marginTop: 0 }}>
            Decide whether each <strong>Pending</strong> student is promoted to{' '}
            <strong>{above ? formatClassLabel(above.className, above.section) : 'next class (none)'}</strong>{' '}
            or restored as <strong>Regular (Running)</strong> in{' '}
            <strong>{here?.displayName}</strong>, and enter their <strong>New roll</strong> number
            (auto-filled with the next free roll if left blank).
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
                    Promote all to {above.className}
                  </button>
                )}
                <button
                  type="button"
                  className="ghost"
                  style={{ margin: 0 }}
                  onClick={() => setAllPendingDecision('SAME_CLASS')}
                >
                  Set all Regular in {here?.className ?? 'same class'}
                </button>
                <button
                  type="button"
                  className="ghost"
                  style={{ margin: 0 }}
                  onClick={() => setAllPendingDecision('KEEP')}
                >
                  Keep all Pending
                </button>
                {pendingApplyingCount > 0 && (
                  <>
                    <button
                      type="button"
                      className="ghost"
                      style={{ margin: 0 }}
                      onClick={keepOldRollsForPending}
                    >
                      Keep old rolls
                    </button>
                    {Object.keys(pendingCustomRolls).length > 0 && (
                      <button
                        type="button"
                        className="ghost"
                        style={{ margin: 0 }}
                        onClick={() => setPendingCustomRolls({})}
                      >
                        Auto free rolls
                      </button>
                    )}
                  </>
                )}
              </div>

              <div className="scroll-x">
                <table className="grid">
                  <thead>
                    <tr>
                      <th>Old roll</th>
                      <th>Name</th>
                      <th>Decision</th>
                      <th>New roll</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pendingPlan.moves.map((m) => (
                      <tr key={m.studentId} className={m.action === 'KEEP' ? 'dim' : ''}>
                        <td>{m.fromRoll}</td>
                        <td>
                          <Link to={`/students/${m.studentId}`}>{m.fullName}</Link>
                        </td>
                        <td>
                          <select
                            aria-label={`Decision for ${m.fullName}`}
                            value={m.action}
                            onChange={(e) => setPendingActions((prev) => ({
                              ...prev,
                              [m.studentId]: e.target.value as PendingDecision,
                            }))}
                            style={{ width: 'auto', minWidth: 220, margin: 0 }}
                          >
                            <option value="KEEP">Keep Pending</option>
                            {above && (
                              <option value="PROMOTE">
                                Promote to {above.className} - {above.section} (Regular)
                              </option>
                            )}
                            <option value="SAME_CLASS">
                              Set Regular in {here?.displayName ?? 'same class'}
                            </option>
                          </select>
                        </td>
                        <td>
                          {m.action === 'KEEP' ? (
                            <span className="muted">pending</span>
                          ) : (
                            <input
                              type="number"
                              min={1}
                              value={pendingCustomRolls[m.studentId] ?? (m.toRoll !== null ? String(m.toRoll) : '')}
                              onChange={(e) => setPendingCustomRolls((prev) => ({
                                ...prev,
                                [m.studentId]: e.target.value,
                              }))}
                              aria-label={`New roll for ${m.fullName}`}
                              style={{ width: 76, padding: '4px 6px', margin: 0 }}
                            />
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {pendingPlan.problem && <div className="err" style={{ marginTop: 10 }}>{pendingPlan.problem}</div>}
              {pendingProblem && <div className="err" style={{ marginTop: 10 }}>{pendingProblem}</div>}

              <div className="actions" style={{ marginTop: 12 }}>
                <button
                  type="button"
                  onClick={applyPending}
                  disabled={pendingWorking || pendingApplyingCount === 0 || !!pendingPlan.problem}
                >
                  {pendingWorking
                    ? 'Saving…'
                    : `Apply to ${pendingApplyingCount} pending student${pendingApplyingCount === 1 ? '' : 's'}`}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
