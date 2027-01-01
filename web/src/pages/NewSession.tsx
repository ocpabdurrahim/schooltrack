import { useEffect, useMemo, useState } from 'react';
import { formatClassLabel } from '../data/attendance';
import { Link } from 'react-router-dom';
import {
  type ClassRow,
  type SchoolSettings,
  carryOutPromotion,
  getSettings,
  listAllClasses,
  saveSettings,
} from '../data/admin';
import {
  type Exam,
  type ResultRow,
  type Subject,
  listExams,
  listSubjects,
  marksForExam,
  saveExam,
  sheetFor,
} from '../data/exams';
import {
  type StructureRow,
  currentYear,
  listStructure,
  saveStructure,
} from '../data/fees';
import { marksTotal } from '../data/grading';
import { type StudentDetail, findStudents } from '../data/people';
import {
  type Candidate,
  type Move,
  nextClassAbove,
  promotionPlan,
  standing,
} from '../data/promotion';
import {
  defaultSessionExams,
  nextSessionYear,
  normalizeSessionYear,
  ratesToCopy,
  topDownPromotionOrder,
} from '../data/session';

type ClassRolloverPreview = {
  cls: ClassRow;
  above: { classId: string; className: string; section: string } | null;
  total: number;
  upCount: number;
  appendedCount: number;
  archivedCount: number;
  staysCount: number;
  moves: Move[];
  problem: string;
};

/**
 * Year-end session rollover in one place, without wiping or overwriting
 * historical data.
 *
 * Old fee receipts, rate cards, exams, attendance logs, and marks stay intact.
 * Classes move up top-down (Class 10 -> Class 9 -> ... -> Class 6) so each
 * promoted cohort moves into an emptied higher class.
 */
export default function NewSession() {
  const [settings, setSettings] = useState<SchoolSettings | null>(null);
  const [allClasses, setAllClasses] = useState<ClassRow[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [structure, setStructure] = useState<StructureRow[]>([]);
  const [students, setStudents] = useState<StudentDetail[]>([]);
  const [marksByClass, setMarksByClass] = useState<Record<string, ResultRow[]>>({});

  const [sourceSession, setSourceSession] = useState(currentYear());
  const [targetSession, setTargetSession] = useState(String(Number(currentYear()) + 1));
  const [promoExamId, setPromoExamId] = useState('');

  const [doUpdateSetup, setDoUpdateSetup] = useState(true);
  const [doCopyRates, setDoCopyRates] = useState(true);
  const [doCreateExams, setDoCreateExams] = useState(true);
  const [doPromote, setDoPromote] = useState(true);
  const [appendRemaining, setAppendRemaining] = useState(true);
  const [takeNonPassing, setTakeNonPassing] = useState(false);
  const [archivePending, setArchivePending] = useState(false);

  const [busy, setBusy] = useState(true);
  const [loadingMarks, setLoadingMarks] = useState(false);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState('');
  const [log, setLog] = useState<string[]>([]);

  async function loadSchool(preserveInputs = false) {
    setBusy(true);
    try {
      const [s, c, e, sub, st, activeStudents] = await Promise.all([
        getSettings(),
        listAllClasses(),
        listExams(),
        listSubjects(),
        listStructure(),
        findStudents(null, ''),
      ]);
      setSettings(s);
      setAllClasses(c);
      setExams(e);
      setSubjects(sub);
      setStructure(st);
      setStudents(activeStudents);

      if (!preserveInputs) {
        const curLabel = s?.sessionLabel?.trim() || currentYear();
        const curYr = normalizeSessionYear(curLabel, currentYear());
        setSourceSession(curLabel);
        setTargetSession(
          nextSessionYear(curLabel, String(Number(curYr) + 1)),
        );
        const preferredExam =
          e.find((x) => x.isFinal && x.published && x.examYear === curYr)
          ?? e.find((x) => x.isFinal && x.published)
          ?? e.find((x) => x.isFinal && x.examYear === curYr)
          ?? e.find((x) => x.examYear === curYr)
          ?? null;
        setPromoExamId(preferredExam?.examId ?? '');
      }
      setProblem('');
    } catch {
      setProblem('Could not load the school data.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void loadSchool(false);
  }, []);

  const activeClasses = useMemo(
    () => topDownPromotionOrder(allClasses.filter((c) => c.active)),
    [allClasses],
  );

  useEffect(() => {
    let live = true;
    if (!promoExamId || !activeClasses.length) {
      setMarksByClass({});
      return () => { live = false; };
    }
    setLoadingMarks(true);
    Promise.all(
      activeClasses.map(async (c) => [c.classId, await marksForExam(promoExamId, c.classId)] as const),
    )
      .then((entries) => {
        if (!live) return;
        setMarksByClass(Object.fromEntries(entries));
      })
      .catch(() => {
        if (live) setProblem('Could not read exam marks for promotion preview.');
      })
      .finally(() => {
        if (live) setLoadingMarks(false);
      });
    return () => { live = false; };
  }, [promoExamId, activeClasses]);

  const sourceYear = useMemo(
    () => normalizeSessionYear(sourceSession, currentYear()),
    [sourceSession],
  );
  const targetYear = useMemo(
    () => normalizeSessionYear(targetSession, targetSession.trim()),
    [targetSession],
  );

  const plannedRates = useMemo(
    () => ratesToCopy(structure, sourceYear, targetYear),
    [structure, sourceYear, targetYear],
  );

  const plannedExams = useMemo(
    () => defaultSessionExams(targetYear, exams),
    [targetYear, exams],
  );

  const studentsByClass = useMemo(() => {
    const map = new Map<string, StudentDetail[]>();
    for (const s of students) {
      const list = map.get(s.classId);
      if (list) list.push(s);
      else map.set(s.classId, [s]);
    }
    return map;
  }, [students]);

  const classPlans: ClassRolloverPreview[] = useMemo(() => {
    const classList = activeClasses.map((c) => ({
      classId: c.classId,
      className: c.className,
      section: c.section,
    }));
    const remaining = new Map<string, StudentDetail[]>();
    for (const c of activeClasses) {
      remaining.set(c.classId, [...(studentsByClass.get(c.classId) ?? [])]);
    }

    return activeClasses.map((cls) => {
      const above = nextClassAbove(
        { classId: cls.classId, className: cls.className, section: cls.section },
        classList,
      );
      const roster = studentsByClass.get(cls.classId) ?? [];
      if (!roster.length) {
        return {
          cls,
          above,
          total: 0,
          upCount: 0,
          appendedCount: 0,
          archivedCount: 0,
          staysCount: 0,
          moves: [],
          problem: '',
        };
      }

      const candidates: Candidate[] = promoExamId
        ? sheetFor(roster, subjects, marksByClass[cls.classId] ?? [], promoExamId).map((r) => {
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
          };
        })
        : [...roster]
          .sort((a, b) => a.rollNo - b.rollNo)
          .map((s) => ({
            studentId: s.studentId,
            fullName: s.fullName,
            rollNo: s.rollNo,
            gpa: 5,
            total: null,
            failed: [],
            incomplete: false,
          }));

      const takeAnyway = takeNonPassing || !promoExamId
        ? candidates.filter((c) => standing(c) !== 'PASSED').map((c) => c.studentId)
        : [];
      const setPending = archivePending && !takeNonPassing && promoExamId
        ? candidates.filter((c) => standing(c) !== 'PASSED').map((c) => c.studentId)
        : [];

      const alreadyThere = above ? (remaining.get(above.classId) ?? []) : [];
      const plan = promotionPlan({
        fromClassId: cls.classId,
        toClassId: above?.classId ?? null,
        candidates,
        alreadyThere: alreadyThere.map((s) => ({
          studentId: s.studentId,
          rollNo: s.rollNo,
          fullName: s.fullName,
        })),
        appendRemaining,
        takeAnyway,
        setPending,
      });

      if (!plan.problem) {
        const stayingIds = new Set(
          plan.moves.filter((m) => m.what === 'STAYS').map((m) => m.studentId),
        );
        remaining.set(cls.classId, roster.filter((s) => stayingIds.has(s.studentId)));
      }

      return {
        cls,
        above,
        total: roster.length,
        upCount: plan.moves.filter((m) => m.what === 'UP').length,
        appendedCount: plan.moves.filter((m) => m.what === 'APPENDED').length,
        archivedCount: plan.moves.filter((m) => m.what === 'ARCHIVED').length,
        staysCount: plan.moves.filter((m) => m.what === 'STAYS').length,
        moves: plan.moves,
        problem: plan.problem,
      };
    });
  }, [activeClasses, studentsByClass, promoExamId, subjects, marksByClass, appendRemaining, takeNonPassing, archivePending]);

  const blocked = classPlans.filter((p) => p.problem);
  const totals = useMemo(() => ({
    up: classPlans.reduce((n, p) => n + p.upCount, 0),
    appended: classPlans.reduce((n, p) => n + p.appendedCount, 0),
    archived: classPlans.reduce((n, p) => n + p.archivedCount, 0),
    stays: classPlans.reduce((n, p) => n + p.staysCount, 0),
  }), [classPlans]);

  const anythingSelected = doUpdateSetup || doCopyRates || doCreateExams || doPromote;

  async function runRollover() {
    if (!anythingSelected) return;
    if (!targetSession.trim() || !targetYear) {
      setProblem('Enter a valid target session year first (e.g. 2027).');
      return;
    }
    if (doPromote && blocked.length) {
      setProblem('Fix the blocked class promotions shown below before running the rollover.');
      return;
    }

    setWorking(true);
    setProblem('');
    const done: string[] = [];
    try {
      if (doUpdateSetup && settings) {
        await saveSettings({ ...settings, sessionLabel: targetSession.trim() });
        done.push(`Updated School setup session to "${targetSession.trim()}".`);
      }

      if (doCopyRates) {
        if (plannedRates.length) {
          await Promise.all(plannedRates.map((r) => saveStructure(r)));
          done.push(`Copied ${plannedRates.length} fee rate row(s) from ${sourceYear} to ${targetYear}.`);
        } else {
          done.push(`No missing fee rates needed to be copied to ${targetYear}.`);
        }
      }

      if (doCreateExams) {
        if (plannedExams.length) {
          for (const ex of plannedExams) {
            await saveExam({
              examName: ex.examName,
              examYear: ex.examYear,
              sortOrder: ex.sortOrder,
              isFinal: ex.isFinal,
              published: false,
            });
          }
          done.push(`Created ${plannedExams.length} exam(s): ${plannedExams.map((e) => e.examName).join(', ')}.`);
        } else {
          done.push(`Default exams for ${targetYear} already exist.`);
        }
      }

      if (doPromote) {
        let promoted = 0;
        let archived = 0;
        for (const p of classPlans) {
          if (!p.moves.length) continue;
          const res = await carryOutPromotion(p.moves, allClasses, targetYear);
          promoted += res.promoted;
          archived += res.archived;
        }
        done.push(
          `Moved up ${promoted} student(s) (marked continuing, not new admission)`
          + (archived ? ` and archived ${archived} graduating student(s)` : '')
          + '.',
        );
      }

      setLog(done);
      await loadSchool(true);
    } catch {
      setProblem('Part of the rollover could not be saved. Review the log and try again.');
      if (done.length) setLog(done);
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="page">
      <div className="card">
        <h1>Start a new session</h1>
        <p className="muted small">
          Moves the whole school into a new academic year while{' '}
          <strong>keeping all past session data untouched</strong>. Previous
          receipts, fee dues, attendance registers, marks, and tabulation sheets
          remain intact and can always be opened under their session or exam.
        </p>

        {busy ? (
          <p className="muted">Loading school setup…</p>
        ) : (
          <>
            <div className="grid">
              <div>
                <label htmlFor="ns-src">Copy rates from session</label>
                <input
                  id="ns-src"
                  value={sourceSession}
                  onChange={(e) => setSourceSession(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="ns-dst">New session</label>
                <input
                  id="ns-dst"
                  value={targetSession}
                  onChange={(e) => setTargetSession(e.target.value)}
                />
              </div>
            </div>

            <div style={{ marginTop: 12 }}>
              <label htmlFor="ns-exam">Exam deciding new roll numbers (merit order)</label>
              <select
                id="ns-exam"
                value={promoExamId}
                onChange={(e) => setPromoExamId(e.target.value)}
              >
                <option value="">Keep current roll numbers (no exam merit)</option>
                {exams.map((e) => (
                  <option key={e.examId} value={e.examId}>
                    {e.examName} {e.examYear}
                    {e.isFinal ? ' · Final' : ''}
                    {e.published ? '' : ' (unpublished)'}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ marginTop: 14, display: 'grid', gap: 8 }}>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 500 }}>
                <input
                  type="checkbox"
                  checked={doUpdateSetup}
                  onChange={(e) => setDoUpdateSetup(e.target.checked)}
                />
                <span>
                  Update School setup session to <strong>{targetSession || '—'}</strong>
                </span>
              </label>

              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 500 }}>
                <input
                  type="checkbox"
                  checked={doCopyRates}
                  onChange={(e) => setDoCopyRates(e.target.checked)}
                />
                <span>
                  Copy {plannedRates.length} fee rate(s) from {sourceYear} to {targetYear}{' '}
                  <span className="muted small">(existing {targetYear} rates kept)</span>
                </span>
              </label>

              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 500 }}>
                <input
                  type="checkbox"
                  checked={doCreateExams}
                  onChange={(e) => setDoCreateExams(e.target.checked)}
                />
                <span>
                  {plannedExams.length
                    ? `Create exams: ${plannedExams.map((e) => e.examName).join(' & ')}`
                    : `Default exams for ${targetYear} already exist`}
                </span>
              </label>

              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 500 }}>
                <input
                  type="checkbox"
                  checked={doPromote}
                  onChange={(e) => setDoPromote(e.target.checked)}
                />
                <span>
                  Move active classes up top-down: {totals.up} moving up
                  {totals.appended > 0 ? `, ${totals.appended} remaining appended` : ''},{' '}
                  {totals.archived} archiving, {totals.stays} staying down
                </span>
              </label>

              {doPromote && (
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginLeft: 24 }}>
                  <input
                    type="checkbox"
                    checked={appendRemaining}
                    onChange={(e) => setAppendRemaining(e.target.checked)}
                  />
                  <span className="small">
                    Append remaining (staying) students in a class after the newly promoted students (new merit rolls 1..K first, remaining K+1 onward)
                  </span>
                </label>
              )}

              {doPromote && promoExamId && (
                <>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginLeft: 24 }}>
                    <input
                      type="checkbox"
                      checked={takeNonPassing}
                      onChange={(e) => {
                        setTakeNonPassing(e.target.checked);
                        if (e.target.checked) setArchivePending(false);
                      }}
                    />
                    <span className="small">
                      Take non-passing / incomplete students up too (otherwise they stay down unless set to Pending)
                    </span>
                  </label>
                  {!takeNonPassing && (
                    <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginLeft: 24 }}>
                      <input
                        type="checkbox"
                        checked={archivePending}
                        onChange={(e) => setArchivePending(e.target.checked)}
                      />
                      <span className="small">
                        Set non-moving / undecided students to Pending (archived off active registers and fees, keeping past records — unblocks classes below)
                      </span>
                    </label>
                  )}
                </>
              )}
            </div>
          </>
        )}

        {problem && <p className="err" style={{ marginTop: 12 }}>{problem}</p>}

        {log.length > 0 && (
          <div
            style={{
              marginTop: 12,
              padding: 12,
              borderRadius: 8,
              background: '#eef7f1',
              border: '1px solid #b7dec4',
            }}
          >
            <strong>Completed</strong>
            <ul style={{ margin: '6px 0 0 18px' }}>
              {log.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="btn-row" style={{ marginTop: 14 }}>
          <button
            onClick={runRollover}
            disabled={
              busy
              || working
              || loadingMarks
              || !anythingSelected
              || (doPromote && blocked.length > 0)
            }
          >
            {working ? 'Starting new session…' : 'Start new session & move up'}
          </button>
          <Link to="/promote"><button className="ghost">Move one class manually…</button></Link>
          <Link to="/fees/setup"><button className="ghost">Fee setup</button></Link>
          <Link to="/exams"><button className="ghost">Exams</button></Link>
        </div>
      </div>

      {doPromote && !busy && (
        <div className="card">
          <h2>
            Promotion preview (executed top-down)
            {loadingMarks && <span className="muted small"> · reading marks…</span>}
          </h2>
          {blocked.length > 0 && (
            <p className="warn">
              {blocked.length} class(es) cannot move automatically yet because someone is staying down in the destination class or it already has students. Either tick{' '}
              <strong>Take non-passing / incomplete students up too</strong> above, or promote class-by-class on{' '}
              <Link to="/promote">Move a class up</Link>.
            </p>
          )}
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Class</th>
                  <th>Destination</th>
                  <th>Active</th>
                  <th>Moving up</th>
                  <th>Appended</th>
                  <th>Archived</th>
                  <th>Staying</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {classPlans.map((p) => (
                  <tr key={p.cls.classId}>
                    <td>{p.cls.displayName}</td>
                    <td>
                      {p.above
                        ? formatClassLabel(p.above.className, p.above.section)
                        : 'Archive (leaving)'}
                    </td>
                    <td>{p.total}</td>
                    <td>{p.upCount}</td>
                    <td>{p.appendedCount}</td>
                    <td>{p.archivedCount}</td>
                    <td>{p.staysCount}</td>
                    <td className="small">
                      {p.problem
                        ? <span style={{ color: '#b42318' }}>{p.problem}</span>
                        : p.total === 0
                          ? <span className="muted">Empty — skipped</span>
                          : <span className="muted">Ready</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
