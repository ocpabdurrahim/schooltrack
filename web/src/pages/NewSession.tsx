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
import { bi, fmtNum, tr, trClassName, trExamName, useLang } from '../i18n';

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
  const lang = useLang();
  const classLabel = (c: ClassRow) => {
    if (lang === 'en') return c.displayName;
    const base = trClassName(c.className, 'bn');
    return c.section ? `${base} - ${fmtNum(c.section, lang)}` : base;
  };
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
      setProblem(bi('Could not load the school data.', 'বিদ্যালয়ের তথ্য লোড করা যায়নি।', lang));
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
        if (live) setProblem(bi('Could not read exam marks for promotion preview.', 'উত্তীর্ণের পূর্বরূপের জন্য পরীক্ষার নম্বর পড়া যায়নি।', lang));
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
      setProblem(bi('Enter a valid target session year first (e.g. 2027).', 'আগে সঠিক নতুন শিক্ষাবর্ষ লিখুন (যেমন ২০২৭)।', lang));
      return;
    }
    if (doPromote && blocked.length) {
      setProblem(bi('Fix the blocked class promotions shown below before running the rollover.', 'নতুন শিক্ষাবর্ষ শুরু করার আগে নিচে দেখানো আটকে থাকা শ্রেণি-উত্তীর্ণের সমস্যাগুলো ঠিক করুন।', lang));
      return;
    }

    setWorking(true);
    setProblem('');
    const done: string[] = [];
    try {
      if (doUpdateSetup && settings) {
        await saveSettings({ ...settings, sessionLabel: targetSession.trim() });
        done.push(bi(`Updated School setup session to "${targetSession.trim()}".`, `বিদ্যালয় সেটআপের শিক্ষাবর্ষ "${fmtNum(targetSession.trim(), lang)}" করা হয়েছে।`, lang));
      }

      if (doCopyRates) {
        if (plannedRates.length) {
          await Promise.all(plannedRates.map((r) => saveStructure(r)));
          done.push(bi(`Copied ${plannedRates.length} fee rate row(s) from ${sourceYear} to ${targetYear}.`, `${fmtNum(sourceYear, lang)} থেকে ${fmtNum(targetYear, lang)} শিক্ষাবর্ষে ${fmtNum(plannedRates.length, lang)}টি ফি হারের সারি অনুলিপি করা হয়েছে।`, lang));
        } else {
          done.push(bi(`No missing fee rates needed to be copied to ${targetYear}.`, `${fmtNum(targetYear, lang)} শিক্ষাবর্ষে অনুলিপি করার মতো কোনো ফি হার বাকি ছিল না।`, lang));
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
          done.push(bi(`Created ${plannedExams.length} exam(s): ${plannedExams.map((e) => e.examName).join(', ')}.`, `${fmtNum(plannedExams.length, lang)}টি পরীক্ষা তৈরি করা হয়েছে: ${plannedExams.map((e) => trExamName(e.examName, lang)).join(', ')}।`, lang));
        } else {
          done.push(bi(`Default exams for ${targetYear} already exist.`, `${fmtNum(targetYear, lang)} শিক্ষাবর্ষের নির্ধারিত পরীক্ষাগুলো ইতিমধ্যে আছে।`, lang));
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
        done.push(bi(
          `Moved up ${promoted} student(s) (marked continuing, not new admission)`
            + (archived ? ` and archived ${archived} graduating student(s)` : '')
            + '.',
          `${fmtNum(promoted, lang)} জন শিক্ষার্থীকে পরবর্তী শ্রেণিতে তোলা হয়েছে (নতুন ভর্তি নয়, চলমান হিসেবে চিহ্নিত)`
            + (archived ? ` এবং বিদায়ী ${fmtNum(archived, lang)} জনকে আর্কাইভ করা হয়েছে` : '')
            + '।',
          lang,
        ));
      }

      setLog(done);
      await loadSchool(true);
    } catch {
      setProblem(bi('Part of the rollover could not be saved. Review the log and try again.', 'নতুন শিক্ষাবর্ষ শুরুর কিছু অংশ সংরক্ষণ করা যায়নি। বিবরণ দেখে আবার চেষ্টা করুন।', lang));
      if (done.length) setLog(done);
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="page">
      <div className="card">
        <h1>{bi('Start a new session', 'নতুন শিক্ষাবর্ষ শুরু করুন', lang)}</h1>
        <p className="muted small">
          {lang === 'bn' ? (
            <>
              পুরো বিদ্যালয়কে নতুন শিক্ষাবর্ষে নিয়ে যায়,{' '}
              <strong>আগের সব শিক্ষাবর্ষের তথ্য অপরিবর্তিত রেখে</strong>। আগের
              রসিদ, ফির বকেয়া, হাজিরা খাতা, নম্বর ও ট্যাবুলেশন শিট অক্ষত থাকে
              এবং নিজ নিজ শিক্ষাবর্ষ বা পরীক্ষার অধীনে সবসময় খোলা যায়।
            </>
          ) : (
            <>
              Moves the whole school into a new academic year while{' '}
              <strong>keeping all past session data untouched</strong>. Previous
              receipts, fee dues, attendance registers, marks, and tabulation sheets
              remain intact and can always be opened under their session or exam.
            </>
          )}
        </p>

        {busy ? (
          <p className="muted">{bi('Loading school setup…', 'বিদ্যালয়ের সেটআপ লোড হচ্ছে…', lang)}</p>
        ) : (
          <>
            <div className="grid">
              <div>
                <label htmlFor="ns-src">{bi('Copy rates from session', 'যে শিক্ষাবর্ষ থেকে হার অনুলিপি হবে', lang)}</label>
                <input
                  id="ns-src"
                  value={sourceSession}
                  onChange={(e) => setSourceSession(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="ns-dst">{tr('New session', lang)}</label>
                <input
                  id="ns-dst"
                  value={targetSession}
                  onChange={(e) => setTargetSession(e.target.value)}
                />
              </div>
            </div>

            <div style={{ marginTop: 12 }}>
              <label htmlFor="ns-exam">{bi('Exam deciding new roll numbers (merit order)', 'নতুন রোল নির্ধারণকারী পরীক্ষা (মেধাক্রম)', lang)}</label>
              <select
                id="ns-exam"
                value={promoExamId}
                onChange={(e) => setPromoExamId(e.target.value)}
              >
                <option value="">{bi('Keep current roll numbers (no exam merit)', 'বর্তমান রোলই থাকুক (পরীক্ষার মেধাক্রম নয়)', lang)}</option>
                {exams.map((e) => (
                  <option key={e.examId} value={e.examId}>
                    {trExamName(e.examName, lang)} {fmtNum(e.examYear, lang)}
                    {e.isFinal ? bi(' · Final', ' · চূড়ান্ত', lang) : ''}
                    {e.published ? '' : bi(' (unpublished)', ' (অপ্রকাশিত)', lang)}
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
                  {bi('Update School setup session to', 'বিদ্যালয় সেটআপের শিক্ষাবর্ষ করুন', lang)}{' '}
                  <strong>{targetSession ? fmtNum(targetSession, lang) : '—'}</strong>
                </span>
              </label>

              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 500 }}>
                <input
                  type="checkbox"
                  checked={doCopyRates}
                  onChange={(e) => setDoCopyRates(e.target.checked)}
                />
                <span>
                  {bi(
                    `Copy ${plannedRates.length} fee rate(s) from ${sourceYear} to ${targetYear}`,
                    `${fmtNum(sourceYear, lang)} থেকে ${fmtNum(targetYear, lang)} শিক্ষাবর্ষে ${fmtNum(plannedRates.length, lang)}টি ফি হার অনুলিপি করুন`,
                    lang,
                  )}{' '}
                  <span className="muted small">
                    {bi(`(existing ${targetYear} rates kept)`, `(${fmtNum(targetYear, lang)} শিক্ষাবর্ষের বিদ্যমান হার অপরিবর্তিত থাকবে)`, lang)}
                  </span>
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
                    ? bi(
                        `Create exams: ${plannedExams.map((e) => e.examName).join(' & ')}`,
                        `পরীক্ষা তৈরি করুন: ${plannedExams.map((e) => trExamName(e.examName, lang)).join(' ও ')}`,
                        lang,
                      )
                    : bi(
                        `Default exams for ${targetYear} already exist`,
                        `${fmtNum(targetYear, lang)} শিক্ষাবর্ষের নির্ধারিত পরীক্ষাগুলো ইতিমধ্যে আছে`,
                        lang,
                      )}
                </span>
              </label>

              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 500 }}>
                <input
                  type="checkbox"
                  checked={doPromote}
                  onChange={(e) => setDoPromote(e.target.checked)}
                />
                <span>
                  {bi(
                    `Move active classes up top-down: ${totals.up} moving up`
                      + (totals.appended > 0 ? `, ${totals.appended} remaining appended` : '')
                      + `, ${totals.archived} archiving, ${totals.stays} staying down`,
                    `চলমান শ্রেণিগুলো উপর থেকে নিচে উত্তীর্ণ করুন: ${fmtNum(totals.up, lang)} জন উঠবে`
                      + (totals.appended > 0 ? `, অবশিষ্ট ${fmtNum(totals.appended, lang)} জন পরে যোগ হবে` : '')
                      + `, ${fmtNum(totals.archived, lang)} জন আর্কাইভ হবে, ${fmtNum(totals.stays, lang)} জন একই শ্রেণিতে থাকবে`,
                    lang,
                  )}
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
                    {bi('Append remaining (staying) students in a class after the newly promoted students (new merit rolls 1..K first, remaining K+1 onward)', 'শ্রেণিতে থেকে যাওয়া অবশিষ্ট শিক্ষার্থীদের নতুন উত্তীর্ণদের পরে যোগ করুন (আগে নতুন মেধা রোল ১..K, অবশিষ্টরা K+১ থেকে)', lang)}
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
                      {bi('Take non-passing / incomplete students up too (otherwise they stay down unless set to Pending)', 'অকৃতকার্য / অসম্পূর্ণ শিক্ষার্থীদেরও উপরে তুলুন (নইলে পেন্ডিং না করলে তারা একই শ্রেণিতে থেকে যাবে)', lang)}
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
                        {bi('Set non-moving / undecided students to Pending (archived off active registers and fees, keeping past records — unblocks classes below)', 'না-ওঠা / অনির্ধারিত শিক্ষার্থীদের পেন্ডিং করুন (চলমান হাজিরা ও ফি থেকে আর্কাইভ হবে, আগের তথ্য থাকবে — নিচের শ্রেণিগুলোর বাধা দূর হবে)', lang)}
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
            <strong>{bi('Completed', 'সম্পন্ন হয়েছে', lang)}</strong>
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
            {working ? bi('Starting new session…', 'নতুন শিক্ষাবর্ষ শুরু হচ্ছে…', lang) : bi('Start new session & move up', 'নতুন শিক্ষাবর্ষ শুরু করে উত্তীর্ণ করুন', lang)}
          </button>
          <Link to="/promote"><button className="ghost">{bi('Move one class manually…', 'একটি শ্রেণি নিজে উত্তীর্ণ করুন…', lang)}</button></Link>
          <Link to="/fees/setup"><button className="ghost">{tr('Fee setup', lang)}</button></Link>
          <Link to="/exams"><button className="ghost">{tr('Exams', lang)}</button></Link>
        </div>
      </div>

      {doPromote && !busy && (
        <div className="card">
          <h2>
            {bi('Promotion preview (executed top-down)', 'উত্তীর্ণের পূর্বরূপ (উপর থেকে নিচে কার্যকর হবে)', lang)}
            {loadingMarks && <span className="muted small">{bi(' · reading marks…', ' · নম্বর পড়া হচ্ছে…', lang)}</span>}
          </h2>
          {blocked.length > 0 && (
            <p className="warn">
              {lang === 'bn' ? (
                <>
                  {fmtNum(blocked.length, lang)}টি শ্রেণি এখনো স্বয়ংক্রিয়ভাবে উঠতে পারছে না, কারণ গন্তব্য শ্রেণিতে কেউ থেকে যাচ্ছে বা সেখানে ইতিমধ্যে শিক্ষার্থী আছে। হয় উপরে{' '}
                  <strong>অকৃতকার্য / অসম্পূর্ণ শিক্ষার্থীদেরও উপরে তুলুন</strong> টিক দিন, নয়তো{' '}
                  <Link to="/promote">পরবর্তী শ্রেণিতে উত্তীর্ণ</Link> পেজে শ্রেণি ধরে ধরে উত্তীর্ণ করুন।
                </>
              ) : (
                <>
                  {blocked.length} class(es) cannot move automatically yet because someone is staying down in the destination class or it already has students. Either tick{' '}
                  <strong>Take non-passing / incomplete students up too</strong> above, or promote class-by-class on{' '}
                  <Link to="/promote">Move a class up</Link>.
                </>
              )}
            </p>
          )}
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{tr('Class', lang)}</th>
                  <th>{bi('Destination', 'গন্তব্য', lang)}</th>
                  <th>{bi('Active', 'চলমান', lang)}</th>
                  <th>{bi('Moving up', 'উঠবে', lang)}</th>
                  <th>{bi('Appended', 'পরে যোগ হবে', lang)}</th>
                  <th>{bi('Archived', 'আর্কাইভ হবে', lang)}</th>
                  <th>{bi('Staying', 'থেকে যাবে', lang)}</th>
                  <th>{bi('Note', 'মন্তব্য', lang)}</th>
                </tr>
              </thead>
              <tbody>
                {classPlans.map((p) => (
                  <tr key={p.cls.classId}>
                    <td>{classLabel(p.cls)}</td>
                    <td>
                      {p.above
                        ? bi(
                            formatClassLabel(p.above.className, p.above.section),
                            `${trClassName(p.above.className, lang)}${p.above.section ? ` - ${fmtNum(p.above.section, lang)}` : ''}`,
                            lang,
                          )
                        : bi('Archive (leaving)', 'আর্কাইভ (বিদায়ী)', lang)}
                    </td>
                    <td>{fmtNum(p.total, lang)}</td>
                    <td>{fmtNum(p.upCount, lang)}</td>
                    <td>{fmtNum(p.appendedCount, lang)}</td>
                    <td>{fmtNum(p.archivedCount, lang)}</td>
                    <td>{fmtNum(p.staysCount, lang)}</td>
                    <td className="small">
                      {p.problem
                        ? <span style={{ color: '#b42318' }}>{fmtNum(p.problem, lang)}</span>
                        : p.total === 0
                          ? <span className="muted">{bi('Empty — skipped', 'খালি — বাদ দেওয়া হয়েছে', lang)}</span>
                          : <span className="muted">{bi('Ready', 'প্রস্তুত', lang)}</span>}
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
