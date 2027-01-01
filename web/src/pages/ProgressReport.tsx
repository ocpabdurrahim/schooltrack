import { Fragment, useEffect, useState } from 'react';
import { useAuth } from '../auth';
import { formatClassLabel, todayInDhaka } from '../data/attendance';
import { type AttendanceStats, attendanceBreakdown, marksBetween } from '../data/attendanceReports';
import { type ClassRow, type SchoolSettings, getSettings, listAllClasses } from '../data/admin';
import { visibleClassesFor } from '../data/classteacher';
import { examsForActiveSession } from '../data/session';
import {
  type Exam,
  type StudentResult,
  type Subject,
  cohortForMarkSets,
  listExams,
  listSubjects,
  marksForExam,
  sheetFor,
  totalMarks,
} from '../data/exams';
import { gpaText } from '../data/grading';
import {
  type CombinedRanking, type Progress, type ProgressSort, type Weights,
  combinedRankings, examSummary, filterProgressResults, highestByPaper, highestBySubject, overallPercent,
  pctText, progressFor, shortPart, signed, sortProgressResults, subjectPercent,
} from '../data/progress';
import { findStudents } from '../data/people';
import { bi, fmtNum, schoolAddressFor, schoolNameFor, studentDisplayName, subjectDisplayName, tr, trClassName, trExamName, trPart, useLang } from '../i18n';

/**
 * One student, two exams, side by side — a sheet per student, ready to print.
 *
 * The result sheet answers "how did the class do". A parent at a desk asks
 * the other question: is my child doing better than last time? Two columns of
 * marks and the difference spelled out, so nobody has to subtract eleven
 * pairs of numbers in their head at a counter with a queue behind them.
 *
 * The arithmetic is progress.ts, twinned with the phone. What is here is the
 * sheet: who to compare, and how it prints.
 */
export default function ProgressReport({ archiveSession }: { archiveSession?: string } = {}) {
  const lang = useLang();
  const { access } = useAuth();
  const [exams, setExams] = useState<Exam[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [school, setSchool] = useState<SchoolSettings | null>(null);

  const [beforeId, setBeforeId] = useState('');
  const [afterId, setAfterId] = useState('');
  const [classId, setClassId] = useState('');
  const [only, setOnly] = useState('');            // a roll, to print one sheet
  const [sortBy, setSortBy] = useState<ProgressSort>('roll');
  const [hideBeforeAbsent, setHideBeforeAbsent] = useState(false);
  const [hideBeforeUnentered, setHideBeforeUnentered] = useState(false);
  const [hideAfterAbsent, setHideAfterAbsent] = useState(false);
  const [hideAfterUnentered, setHideAfterUnentered] = useState(false);

  // The combined percentage is an OPTION, off until it is asked for, so a
  // school that only wants the comparison prints exactly what it printed
  // before. The split is the school's own: many count the half-yearly for 30
  // and the annual for 70, but that is a decision no app should make for them.
  const [combined, setCombined] = useState(false);
  const [earlierShare, setEarlierShare] = useState(30);
  const weights: Weights = { before: earlierShare, after: 100 - earlierShare };

  const [before, setBefore] = useState<StudentResult[]>([]);
  const [after, setAfter] = useState<StudentResult[]>([]);
  const [attendanceByStudent, setAttendanceByStudent] = useState<Map<string, AttendanceStats>>(new Map());
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    setBusy(true);
    Promise.all([listExams(), listSubjects(), listAllClasses(), getSettings()])
      .then(([e, s, c, settings]) => {
        const isCt = access.kind === 'staff' && access.role === 'CLASS_TEACHER';
        const scopedClasses = isCt
          ? visibleClassesFor(access, c.filter((x) => x.active !== false))
          : c;
        const scopedExams = archiveSession
          ? e.filter((ex) => ex.examYear.trim() === archiveSession)
          : examsForActiveSession(e, settings?.sessionLabel, String(new Date().getFullYear()));
        setExams(scopedExams); setSubjects(s); setClasses(scopedClasses); setSchool(settings);
        // listExams is newest first, so the later exam is the first of them
        // and the earlier one the next: the pair a school usually wants.
        setAfterId(scopedExams[0]?.examId ?? '');
        setBeforeId(scopedExams[1]?.examId ?? scopedExams[0]?.examId ?? '');
        setClassId(scopedClasses[0]?.classId ?? '');
        if (isCt && scopedClasses.length === 0) {
          setProblem(bi('No class has been assigned to you yet. Ask an administrator to assign you in Classes.', 'আপনাকে এখনো কোনো শ্রেণির দায়িত্ব দেওয়া হয়নি। শ্রেণি ও শাখা পেজ থেকে দায়িত্ব দিতে অ্যাডমিনকে বলুন।', lang));
        }
      })
      .catch(() => setProblem(bi('Could not read the exams.', 'পরীক্ষার তালিকা পড়া যায়নি।', lang)))
      .finally(() => setBusy(false));
  }, [access, archiveSession]);

  useEffect(() => {
    if (!beforeId || !afterId || !classId) {
      setBefore([]); setAfter([]); setAttendanceByStudent(new Map()); return;
    }
    let live = true;
    setBusy(true);
    (async () => {
      try {
        const year = exams.find((e) => e.examId === afterId)?.examYear
          || exams.find((e) => e.examId === beforeId)?.examYear
          || todayInDhaka().slice(0, 4);
        const [roll, wasMarks, nowMarks, attMarks] = await Promise.all([
          findStudents(classId, ''),
          marksForExam(beforeId, classId),
          marksForExam(afterId, classId),
          marksBetween(classId, `${year}-01-01`, `${year}-12-31`).catch(() => []),
        ]);
        const classInfo = classes.find((c) => c.classId === classId);
        const { cohorts, union } = classInfo
          ? await cohortForMarkSets(roll, [wasMarks, nowMarks], classInfo)
          : { cohorts: [roll, roll], union: roll };
        if (!live) return;
        // Ranked within each exam separately against the historical cohort
        // that sat in this section — promoted/archived students stay included.
        setBefore(sheetFor(cohorts[0] ?? roll, subjects, wasMarks, beforeId));
        setAfter(sheetFor(union, subjects, nowMarks, afterId));
        setAttendanceByStudent(attendanceBreakdown(union, attMarks));
        setProblem('');
      } catch {
        if (live) setProblem(bi('Could not read that section.', 'ওই শাখার তথ্য পড়া যায়নি।', lang));
      } finally {
        if (live) setBusy(false);
      }
    })();
    return () => { live = false; };
  }, [beforeId, afterId, classId, subjects, exams, classes]);

  // LANDSCAPE, for the same reason p43 is: the subject table now carries the
  // component marks of two exams, and portrait clips them. Added while the
  // page is open and taken away after, so it cannot leak into another page's
  // printing the way a stylesheet rule would.
  useEffect(() => {
    const style = document.createElement('style');
    style.textContent = '@page { size: A4 landscape; margin: 8mm; }';
    document.head.appendChild(style);
    return () => { document.head.removeChild(style); };
  }, []);

  const earlier = exams.find((e) => e.examId === beforeId);
  const later = exams.find((e) => e.examId === afterId);
  const section = classes.find((c) => c.classId === classId);
  const same = beforeId === afterId;

  const filtered = hideBeforeAbsent || hideBeforeUnentered || hideAfterAbsent || hideAfterUnentered;
  const base = only.trim()
    ? after.filter((r) => String(r.student.rollNo) === only.trim())
    : after;
  const visible = filterProgressResults(base, before, {
    hideBeforeAbsent,
    hideBeforeUnentered,
    hideAfterAbsent,
    hideAfterUnentered,
  });
  const combinedById = combined ? combinedRankings(after, before, weights) : null;
  const wanted = sortProgressResults(visible, before, sortBy, combined ? weights : null);
  const hiddenCount = base.length - wanted.length;
  const beforeById = new Map(before.map((b) => [b.student.studentId, b]));
  const highestBefore = highestBySubject(before);
  const highestAfter = highestBySubject(after);
  const highestPapersBefore = highestByPaper(before);
  const highestPapersAfter = highestByPaper(after);

  return (
    <div className="wrap">
      <div className="card no-print">
        <h1>{tr('Progress report', lang)}</h1>
        <h2>
          {bi(
            `${archiveSession ? `Session ${archiveSession} · ` : ''}Two exams side by side, one sheet per student${section ? ` · ${section.displayName}` : ''}`,
            `${archiveSession ? `শিক্ষাবর্ষ ${fmtNum(archiveSession, lang)} · ` : ''}পাশাপাশি দুই পরীক্ষা, প্রতি শিক্ষার্থীর জন্য একটি শিট${section ? ` · ${trClassName(section.displayName, lang)}` : ''}`,
            lang,
          )}
        </h2>
        {!busy && exams.length === 0 && archiveSession && (
          <p style={{ color: 'var(--muted)', fontSize: 13.5, marginTop: 4 }}>
            {bi(
              `No exams found for Session ${archiveSession}.`,
              `শিক্ষাবর্ষ ${fmtNum(archiveSession, lang)}-এর কোনো পরীক্ষা পাওয়া যায়নি।`,
              lang,
            )}
          </p>
        )}

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="pgb">{bi('Earlier exam', 'আগের পরীক্ষা', lang)}</label>
            <select id="pgb" value={beforeId} onChange={(e) => setBeforeId(e.target.value)}>
              {exams.map((e) => (
                <option key={e.examId} value={e.examId}>
                  {trExamName(examLabel(e), lang)}
                </option>
              ))}
            </select>
          </div>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="pga">{bi('Later exam', 'পরের পরীক্ষা', lang)}</label>
            <select id="pga" value={afterId} onChange={(e) => setAfterId(e.target.value)}>
              {exams.map((e) => (
                <option key={e.examId} value={e.examId}>
                  {trExamName(examLabel(e), lang)}
                  {e.published ? '' : bi(' (not published)', ' (প্রকাশিত নয়)', lang)}
                </option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="pgc">{tr('Section', lang)}</label>
            <select id="pgc" value={classId} onChange={(e) => setClassId(e.target.value)}>
              {classes.map((c) => (
                <option key={c.classId} value={c.classId}>{trClassName(c.displayName, lang)}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '0 1 130px' }}>
            <label htmlFor="pgr">{bi('One roll only', 'শুধু একটি রোল', lang)}</label>
            <input id="pgr" inputMode="numeric" placeholder={bi('all', 'সবাই', lang)} value={only}
                   onChange={(e) => setOnly(e.target.value.replace(/[^\d]/g, ''))} />
          </div>
          <div style={{ flex: '1 1 190px' }}>
            <label htmlFor="pgs">{bi('Sort by', 'সাজানোর ক্রম', lang)}</label>
            <select id="pgs" value={sortBy} onChange={(e) => setSortBy(e.target.value as ProgressSort)}>
              <option value="roll">{bi('Roll number', 'রোল নম্বর', lang)}</option>
              {combined && <option value="merit-combined">{bi('Merit list (combined)', 'মেধাতালিকা (সম্মিলিত)', lang)}</option>}
              <option value="merit-after">{bi('Merit list (later exam)', 'মেধাতালিকা (পরের পরীক্ষা)', lang)}</option>
              <option value="merit-before">{bi('Merit list (earlier exam)', 'মেধাতালিকা (আগের পরীক্ষা)', lang)}</option>
            </select>
          </div>
        </div>

        <div style={{
          marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--line-soft)',
          display: 'flex', flexDirection: 'column', gap: 8,
        }}>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            <strong style={{ fontSize: 13.5, minWidth: 150 }}>{trExamName(examLabel(earlier), lang)}:</strong>
            <label style={{
              display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', margin: 0,
            }}>
              <input type="checkbox" checked={hideBeforeAbsent} style={{ width: 'auto', margin: 0 }}
                     onChange={(e) => setHideBeforeAbsent(e.target.checked)} />
              <span>{bi('Hide absent', 'অনুপস্থিত শিক্ষার্থী লুকান', lang)}</span>
            </label>
            <label style={{
              display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', margin: 0,
            }}>
              <input type="checkbox" checked={hideBeforeUnentered} style={{ width: 'auto', margin: 0 }}
                     onChange={(e) => setHideBeforeUnentered(e.target.checked)} />
              <span>{tr('Hide marks not entered', lang)}</span>
            </label>
          </div>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            <strong style={{ fontSize: 13.5, minWidth: 150 }}>{trExamName(examLabel(later), lang)}:</strong>
            <label style={{
              display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', margin: 0,
            }}>
              <input type="checkbox" checked={hideAfterAbsent} style={{ width: 'auto', margin: 0 }}
                     onChange={(e) => setHideAfterAbsent(e.target.checked)} />
              <span>{bi('Hide absent', 'অনুপস্থিত শিক্ষার্থী লুকান', lang)}</span>
            </label>
            <label style={{
              display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', margin: 0,
            }}>
              <input type="checkbox" checked={hideAfterUnentered} style={{ width: 'auto', margin: 0 }}
                     onChange={(e) => setHideAfterUnentered(e.target.checked)} />
              <span>{tr('Hide marks not entered', lang)}</span>
            </label>
          </div>
          <div>
            <label style={{
              display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer',
              marginBottom: combined ? 6 : 0,
            }}>
              <input type="checkbox" checked={combined} style={{ width: 'auto', margin: 0 }}
                     onChange={(e) => {
                       const next = e.target.checked;
                       setCombined(next);
                       if (next) {
                         setSortBy((cur) => (cur === 'merit-after' || cur === 'roll' ? 'merit-combined' : cur));
                       } else if (sortBy === 'merit-combined') {
                         setSortBy('merit-after');
                       }
                     }} />
              <span>{bi('Count a percentage from both exams', 'দুই পরীক্ষা মিলিয়ে শতকরা হিসাব করুন', lang)}</span>
            </label>
          </div>

          {combined && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 14 }}>
                {bi(
                  `${examLabel(earlier)} counts`,
                  `${trExamName(examLabel(earlier), lang)}-এর ওজন`,
                  lang,
                )}
              </span>
              <input
                inputMode="numeric"
                value={String(earlierShare)}
                onChange={(e) => {
                  const n = Number(e.target.value.replace(/[^\d]/g, '') || 0);
                  setEarlierShare(Math.max(0, Math.min(100, n)));
                }}
                style={{ width: 64, textAlign: 'right' }}
              />
              <span style={{ fontSize: 14 }}>
                % &nbsp;·&nbsp;{' '}
                {bi(
                  `${examLabel(later)} counts ${100 - earlierShare}%`,
                  `${trExamName(examLabel(later), lang)}-এর ওজন ${fmtNum(100 - earlierShare, lang)}%`,
                  lang,
                )}
              </span>
            </div>
          )}

          {combined && (
            <p style={{ color: 'var(--muted)', fontSize: 13, margin: '8px 0 0' }}>
              {bi(
                'Each exam becomes a percentage first and the two are then weighed, so the split means what it says even when the papers are out of different totals. A subject only one exam marked gets a dash, not a nought.',
                'প্রতিটি পরীক্ষাকে আগে শতকরায় রূপান্তর করে তারপর ওজন দেওয়া হয়, তাই পত্রগুলোর পূর্ণমান আলাদা হলেও বিভাজনের অর্থ ঠিক থাকে। যে বিষয়ে শুধু একটি পরীক্ষায় নম্বর আছে, সেখানে শূন্যের বদলে ড্যাশ (—) বসে।',
                lang,
              )}
            </p>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 12 }}>
          <button onClick={() => window.print()}
                  disabled={busy || same || !wanted.length}
                  style={{ marginTop: 0 }}>
            {bi(
              `Print ${wanted.length} report${wanted.length === 1 ? '' : 's'}`,
              `${fmtNum(wanted.length, lang)}টি প্রগতিপত্র প্রিন্ট করুন`,
              lang,
            )}
          </button>
          {!busy && !same && filtered && base.length > 0 && (
            <span style={{ color: 'var(--muted)', fontSize: 13 }}>
              {bi(
                `Showing ${wanted.length} of ${base.length}${hiddenCount > 0 ? ` (${hiddenCount} filtered out)` : ''}`,
                `${fmtNum(base.length, lang)} জনের মধ্যে ${fmtNum(wanted.length, lang)} জন দেখানো হচ্ছে${hiddenCount > 0 ? ` (${fmtNum(hiddenCount, lang)} জন ফিল্টারে বাদ)` : ''}`,
                lang,
              )}
            </span>
          )}
        </div>

        {same && (
          <p style={{ color: 'var(--warn)', fontSize: 14, marginBottom: 0 }}>
            {lang === 'bn' ? (
              <>
                দুটি <strong>ভিন্ন</strong> পরীক্ষা বেছে নিন। একটি পরীক্ষাকে নিজের সঙ্গে
                তুলনা করলে দেখানোর কিছু থাকে না।
              </>
            ) : (
              <>
                Pick two <strong>different</strong> exams. An exam compared with itself
                has nothing to report.
              </>
            )}
          </p>
        )}
        {problem && <p className="err">{problem}</p>}
        {!busy && !same && wanted.length === 0 && (
          <p style={{ color: 'var(--muted)', marginBottom: 0 }}>
            {only.trim()
              ? bi(
                  `No roll ${only.trim()} in this section${filtered ? ' matching the active filters' : ''}.`,
                  `এই শাখায় ${fmtNum(only.trim(), lang)} রোলের কোনো শিক্ষার্থী নেই${filtered ? ' (সক্রিয় ফিল্টার অনুযায়ী)' : ''}।`,
                  lang,
                )
              : after.length === 0
                ? bi('No students here yet.', 'এখানে এখনো কোনো শিক্ষার্থী নেই।', lang)
                : bi('No students match the active filters.', 'সক্রিয় ফিল্টারের সঙ্গে কোনো শিক্ষার্থী মেলেনি।', lang)}
          </p>
        )}
      </div>

      {!same && wanted.map((r) => {
        const was = beforeById.get(r.student.studentId) ?? null;
        return (
          <Report
            key={r.student.studentId}
            result={r}
            was={was}
            progress={progressFor(
              was?.tabulation ?? null,
              r.tabulation,
              {
                before: was?.position,
                after: r.position,
                highestBefore,
                highestAfter,
                highestPapersBefore,
                highestPapersAfter,
              },
            )}
            earlier={earlier}
            later={later}
            school={school}
            weights={combined ? weights : null}
            combinedRank={combinedById?.get(r.student.studentId) ?? null}
            attendance={attendanceByStudent.get(r.student.studentId) ?? null}
          />
        );
      })}
    </div>
  );
}

/** "Half Yearly 2026" — short enough for a column heading. */
const examLabel = (e?: Exam) => (e ? `${e.examName} ${e.examYear}` : '—');


/**
 * One student's sheet, laid out like the APEX app's page 43.
 *
 * Three blocks, in this order, because that is the document a school here
 * already knows how to read:
 *
 *   1. who it is - name, roll, class, registration, group, father
 *   2. the subjects, with each exam's COMPONENT marks (MCQ, CQ, Practical,
 *      Written) as well as its total and grade, and the move in the total
 *   3. each exam's own bottom line - total, GPA, grade, position, result
 *
 * The component columns are worked out per student: only the parts they are
 * actually marked in are printed, so a humanities sheet is not padded with
 * empty Practical cells. That is why this prints LANDSCAPE - with the parts
 * of two exams side by side, portrait clips it, which is the same thing that
 * drove p43 to landscape.
 *
 * Nothing in block 3 is recomputed here: every figure is the one that exam's
 * own result sheet printed, so the two documents cannot disagree.
 */
function Report({
  result, was, progress, earlier, later, school, weights, combinedRank, attendance,
}: {
  result: StudentResult;
  /** The same student in the earlier exam, or null if they did not sit it. */
  was: StudentResult | null;
  progress: Progress;
  earlier?: Exam;
  later?: Exam;
  school: SchoolSettings | null;
  /** Null when the combined percentage is switched off. */
  weights: Weights | null;
  combinedRank: CombinedRanking | null;
  attendance: AttendanceStats | null;
}) {
  const { student } = result;
  const p = progress;
  const labels = p.partLabels;

  // the components, plus Total, Grade, and Highest under each exam's heading
  const span = labels.length + 3;

  // The total comes from the TABULATION, not from the merit key. The key's
  // total reads a missing mark as a zero so the student can be placed on the
  // merit list; this sheet goes home to a parent, where a total that quietly
  // left a subject out at nought would be read as the real one. Withheld
  // until the marks are in, exactly as the GPA beside it is.
  const sumWas = examSummary(
    was?.tabulation ?? null,
    was ? totalMarks(was.tabulation) : null,
    p.positionBefore,
  );
  const sumNow = examSummary(
    result.tabulation, totalMarks(result.tabulation), p.positionAfter,
  );

  const bd = { border: '1px solid #000', padding: '3px 4px' } as const;
  const bdC = { ...bd, textAlign: 'center' } as const;
  const bdExamL = { ...bdC, borderLeft: '2.5px solid #000' } as const;
  const bdExamR = { ...bdC, borderRight: '2.5px solid #000' } as const;

  /** A figure as the sheet prints it. A dash is "not sat", never a nought. */
  const lang = useLang();
  const num = (n: number | null | undefined) =>
    (n === null || n === undefined || !Number.isFinite(n) ? '—' : fmtNum(n, lang));

  /** p43's arrows: the direction reads before the number does. */
  const changeCell = (n: number | null) => {
    if (n === null) return <span style={{ color: 'var(--muted)' }}>&#8212;</span>;
    if (n > 0) return <span style={{ color: '#0a730a', fontWeight: 700 }}>&#9650; +{fmtNum(n, lang)}</span>;
    if (n < 0) return <span style={{ color: '#c00000', fontWeight: 700 }}>&#9660; {fmtNum(n, lang)}</span>;
    return <span style={{ color: '#666' }}>{fmtNum(0, lang)}</span>;
  };

  const bio = (label: string, value: string | number | null | undefined) => (
    <td style={{ padding: '2px 4px' }}>
      <strong>{label}:</strong>{' '}
      {value === null || value === undefined || value === '' ? '—' : value}
    </td>
  );

  const earlierTitle = trExamName(examLabel(earlier), lang);
  const laterTitle = trExamName(examLabel(later), lang);
  const rows = [
    { name: earlierTitle, s: sumWas },
    { name: laterTitle, s: sumNow },
  ];

  return (
    <div className="card print-page">
      <div className="print-sheet prog-box">
        <div className="pr-head" style={{
          textAlign: 'center', borderBottom: '1px solid #000', paddingBottom: 8,
        }}>
          <div style={{ fontSize: 21, fontWeight: 700, lineHeight: 1.25 }}>
            {schoolNameFor(school?.instituteName, school?.instituteNameBn, lang) || tr('School', lang)}
          </div>
          {(school?.address || school?.addressBn) && (
            <div style={{ fontSize: 12.5, marginTop: 2 }}>
              {schoolAddressFor(school?.address, school?.addressBn, lang)}
            </div>
          )}
          {school?.sessionLabel && (
            <div style={{ fontSize: 12.5, marginTop: 2 }}>
              {tr(`Session ${school.sessionLabel}`, lang)}
            </div>
          )}
          <div style={{
            fontSize: 16, fontWeight: 700, letterSpacing: 1, marginTop: 6,
          }}>
            {bi('PROGRESS REPORT', 'প্রগতিপত্র', lang)}
          </div>
          <div style={{ fontSize: 12.5, marginTop: 2 }}>
            {earlierTitle} &nbsp;{bi('vs', 'বনাম', lang)}&nbsp; {laterTitle}
          </div>
          {weights && (
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
              {bi(
                `Combined percentage counts ${examLabel(earlier)} ${weights.before}% and ${examLabel(later)} ${weights.after}%`,
                `সম্মিলিত শতকরা হিসাবে ${earlierTitle} ${fmtNum(weights.before, lang)}% এবং ${laterTitle} ${fmtNum(weights.after, lang)}%`,
                lang,
              )}
            </div>
          )}
        </div>

        <table className="pr-bio" style={{ width: '100%', marginTop: 10, fontSize: 13.5, fontWeight: 700 }}>
          <tbody>
            <tr>{bio(tr('Name', lang), studentDisplayName(student, lang))}{bio(tr('Roll', lang), fmtNum(student.rollNo, lang))}</tr>
            <tr>
              {bio(tr('Class', lang), formatClassLabel(trClassName(student.className, lang), student.section))}
              {bio(tr('Reg No', lang), fmtNum(student.regNo, lang))}
            </tr>
            <tr>{bio(tr('Group', lang), student.groupName ? tr(student.groupName, lang) : student.groupName)}{bio(tr('Father', lang), student.fatherName)}</tr>
          </tbody>
        </table>

        <table className="pr-subj" style={{
          width: '100%', marginTop: 10, borderCollapse: 'collapse', fontSize: 12.5, fontWeight: 700,
        }}>
          <thead>
            <tr>
              <th rowSpan={2} style={bd}>{tr('Subject', lang)}</th>
              <th rowSpan={2} style={bdC}>{bi('Full', 'পূর্ণমান', lang)}</th>
              <th colSpan={span} style={bdExamR}>{earlierTitle}</th>
              <th colSpan={span} style={bdExamL}>{laterTitle}</th>
              <th rowSpan={2} style={bdC}>{tr('Change', lang)}</th>
              {weights && <th rowSpan={2} style={bdC}>{bi('Combined', 'সম্মিলিত', lang)}</th>}
            </tr>
            <tr>
              {[0, 1].map((side) => (
                <Fragment key={side}>
                  <th style={side === 1 ? bdExamL : bdC} title={bi('Highest marks in section', 'শাখায় সর্বোচ্চ নম্বর', lang)}>{tr('Highest', lang)}</th>
                  {labels.map((l) => (
                    <th key={side + '-' + l} style={bdC}>{lang === 'bn' ? trPart(l, lang) : shortPart(l)}</th>
                  ))}
                  <th style={bdC}>{tr('Total', lang)}</th>
                  <th style={side === 0 ? bdExamR : bdC}>{tr('Grade', lang)}</th>
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {p.subjects.map((s) => (
              s.papers.length >= 2 ? (
                s.papers.map((paper, idx) => {
                  const rowSpan = s.papers.length;
                  return (
                    <tr key={`${s.subjectId}-${paper.paperName}`}>
                      <td style={bd}>{subjectDisplayName(paper.paperName, lang)}</td>
                      <td style={bdC}>{fmtNum(paper.fullMarks, lang)}</td>

                      <td style={bdC}>{num(paper.highestBefore)}</td>
                      {labels.length > 0 && (
                        paper.hasParts ? (
                          labels.map((l) => (
                            <td key={'b-' + l} style={bdC}>{num(paper.partsBefore[l])}</td>
                          ))
                        ) : (
                          <td colSpan={labels.length} style={bdC}>{num(paper.before)}</td>
                        )
                      )}
                      {idx === 0 && (
                        <>
                          <td rowSpan={rowSpan} style={bdC}>
                            {labels.length === 0 && s.papersBefore.length > 1 && (
                              <div style={{ fontSize: '0.82em', color: '#333', lineHeight: 1.15 }}>
                                {s.papersBefore.map((m) => (m === null ? '—' : fmtNum(m, lang))).join(' + ')}
                              </div>
                            )}
                            <div>{num(s.before)}</div>
                          </td>
                          <td rowSpan={rowSpan} style={bdExamR}>{s.beforeLetter || '—'}</td>
                        </>
                      )}

                      <td style={bdExamL}>{num(paper.highestAfter)}</td>
                      {labels.length > 0 && (
                        paper.hasParts ? (
                          labels.map((l) => (
                            <td key={'a-' + l} style={bdC}>{num(paper.partsAfter[l])}</td>
                          ))
                        ) : (
                          <td colSpan={labels.length} style={bdC}>{num(paper.after)}</td>
                        )
                      )}
                      {idx === 0 && (
                        <>
                          <td rowSpan={rowSpan} style={bdC}>
                            {labels.length === 0 && s.papersAfter.length > 1 && (
                              <div style={{ fontSize: '0.82em', color: '#333', lineHeight: 1.15 }}>
                                {s.papersAfter.map((m) => (m === null ? '—' : fmtNum(m, lang))).join(' + ')}
                              </div>
                            )}
                            <div>{num(s.after)}</div>
                          </td>
                          <td rowSpan={rowSpan} style={bdC}>{s.afterLetter || '—'}</td>
                          <td rowSpan={rowSpan} style={bdC}>{changeCell(s.change)}</td>
                          {weights && (
                            <td rowSpan={rowSpan} style={bdC}>{fmtNum(pctText(subjectPercent(s, weights)), lang)}</td>
                          )}
                        </>
                      )}
                    </tr>
                  );
                })
              ) : (
                <tr key={s.subjectId}>
                  <td style={bd}>{subjectDisplayName(s.subjectName, lang)}</td>
                  <td style={bdC}>{fmtNum(s.fullMarks, lang)}</td>

                  <td style={bdC}>{num(s.highestBefore)}</td>
                  {labels.map((l) => (
                    <td key={'b-' + l} style={bdC}>{num(s.partsBefore[l])}</td>
                  ))}
                  <td style={bdC}>
                    {s.papersBefore.length > 1 && (
                      <div style={{ fontSize: '0.82em', color: '#333', lineHeight: 1.15 }}>
                        {s.papersBefore.map((m) => (m === null ? '—' : fmtNum(m, lang))).join(' + ')}
                      </div>
                    )}
                    <div>{num(s.before)}</div>
                  </td>
                  <td style={bdExamR}>{s.beforeLetter || '—'}</td>

                  <td style={bdExamL}>{num(s.highestAfter)}</td>
                  {labels.map((l) => (
                    <td key={'a-' + l} style={bdC}>{num(s.partsAfter[l])}</td>
                  ))}
                  <td style={bdC}>
                    {s.papersAfter.length > 1 && (
                      <div style={{ fontSize: '0.82em', color: '#333', lineHeight: 1.15 }}>
                        {s.papersAfter.map((m) => (m === null ? '—' : fmtNum(m, lang))).join(' + ')}
                      </div>
                    )}
                    <div>{num(s.after)}</div>
                  </td>
                  <td style={bdC}>{s.afterLetter || '—'}</td>

                  <td style={bdC}>{changeCell(s.change)}</td>
                  {weights && (
                    <td style={bdC}>{fmtNum(pctText(subjectPercent(s, weights)), lang)}</td>
                  )}
                </tr>
              )
            ))}
            {p.subjects.length === 0 && (
              <tr>
                <td
                  colSpan={span * 2 + 3 + (weights ? 1 : 0)}
                  style={{ ...bdC, color: 'var(--bad)', padding: 8 }}
                >
                  {bi('No results for this student in either exam.', 'এই শিক্ষার্থীর কোনো পরীক্ষার ফলাফল নেই।', lang)}
                </td>
              </tr>
            )}
          </tbody>
        </table>

        <table className="pr-sum" style={{
          width: '100%', marginTop: 12, borderCollapse: 'collapse', fontSize: 13, fontWeight: 700,
        }}>
          <thead>
            <tr>
              <th style={bd}>{tr('Exam', lang)}</th>
              <th style={bdC}>{tr('Total Marks', lang)}</th>
              <th style={bdC}>{tr('GPA', lang)}</th>
              <th style={bdC}>{tr('Grade', lang)}</th>
              <th style={bdC}>{tr('Position', lang)}</th>
              <th style={bdC}>{tr('Result', lang)}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name}>
                <td style={bd}>{row.name}</td>
                <td style={bdC}>{num(row.s.total)}</td>
                <td style={bdC}>{fmtNum(gpaText(row.s.gpa), lang, '')}</td>
                <td style={bdC}>{row.s.letter}</td>
                <td style={bdC}>{num(row.s.position)}</td>
                <td style={bdC}>{tr(row.s.result, lang)}</td>
              </tr>
            ))}
            {weights && combinedRank && (
              <tr>
                <td style={bd}>
                  {bi(
                    `Combined (${weights.before}% + ${weights.after}%)`,
                    `সম্মিলিত (${fmtNum(weights.before, lang)}% + ${fmtNum(weights.after, lang)}%)`,
                    lang,
                  )}
                </td>
                <td style={bdC}>
                  {fmtNum(combinedRank.combinedMarks.toFixed(1).replace(/\.0$/, ''), lang)} ({fmtNum(pctText(combinedRank.combinedPercent), lang)})
                </td>
                <td style={bdC}>—</td>
                <td style={bdC}>—</td>
                <td style={bdC}>{fmtNum(combinedRank.position, lang)}</td>
                <td style={bdC}>{tr(combinedRank.failedAfter === 0 ? 'Passed' : 'Failed', lang)}</td>
              </tr>
            )}
          </tbody>
        </table>

        <table className="pr-att" style={{
          width: '100%', marginTop: 8, borderCollapse: 'collapse', fontSize: 12.5, fontWeight: 700,
        }}>
          <thead>
            <tr>
              <th style={bdC}>{tr('Total Days', lang)}</th>
              <th style={bdC}>{tr('Present', lang)}</th>
              <th style={bdC}>{tr('Presence %', lang)}</th>
              <th style={bdC}>{tr('Absent', lang)}</th>
              <th style={bdC}>{tr('Absence %', lang)}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style={bdC}>{attendance && attendance.marked > 0 ? fmtNum(attendance.marked, lang) : '—'}</td>
              <td style={{ ...bdC, color: attendance && attendance.marked > 0 ? '#0a730a' : undefined }}>
                {attendance && attendance.marked > 0 ? fmtNum(attendance.present, lang) : '—'}
              </td>
              <td style={{ ...bdC, color: attendance && attendance.marked > 0 ? '#0a730a' : undefined }}>
                {attendance?.presentPercent !== null && attendance?.presentPercent !== undefined
                  ? `${fmtNum(attendance.presentPercent, lang)}%`
                  : '—'}
              </td>
              <td style={{ ...bdC, color: attendance && attendance.absent > 0 ? '#c00000' : undefined }}>
                {attendance && attendance.marked > 0 ? fmtNum(attendance.absent, lang) : '—'}
              </td>
              <td style={{ ...bdC, color: attendance && attendance.absent > 0 ? '#c00000' : undefined }}>
                {attendance?.absentPercent !== null && attendance?.absentPercent !== undefined
                  ? `${fmtNum(attendance.absentPercent, lang)}%`
                  : '—'}
              </td>
            </tr>
          </tbody>
        </table>

        <div className="pr-foot" style={{
          display: 'flex', justifyContent: 'space-between', gap: 12,
          marginTop: 10, fontSize: 13, fontWeight: 700, flexWrap: 'wrap',
        }}>
          <span>
            {tr('GPA', lang)} {fmtNum(gpaText(p.gpaBefore), lang, '')} &rarr;{' '}
            {fmtNum(gpaText(p.gpaAfter), lang, '')}
            {p.gpaChange !== null && (
              <strong style={{
                marginLeft: 6,
                color: p.gpaChange > 0 ? '#0a730a'
                  : p.gpaChange < 0 ? '#c00000' : '#666',
              }}>
                {fmtNum(signed(p.gpaChange, 2), lang)}
              </strong>
            )}
            {weights && (
              <strong style={{ marginLeft: 14 }}>
                {bi('Combined:', 'সম্মিলিত:', lang)}{' '}
                {fmtNum(
                  pctText(combinedRank ? combinedRank.combinedPercent : overallPercent(p, weights)),
                  lang,
                )}
                {combinedRank && (
                  <>
                    {' · '}
                    {bi('Combined Position:', 'সম্মিলিত মেধাক্রম:', lang)}{' '}
                    {fmtNum(combinedRank.position, lang)}
                  </>
                )}
              </strong>
            )}
          </span>
          <span style={{ color: 'var(--muted)', fontWeight: 600 }}>
            {bi(
              'A dash means the subject was not sat in both exams, so there is nothing to compare.',
              'ড্যাশ (—) অর্থ শিক্ষার্থী উভয় পরীক্ষায় বিষয়টি দেয়নি, তাই তুলনা প্রযোজ্য নয়।',
              lang,
            )}
          </span>
        </div>

        <div className="pr-sign" style={{
          display: 'flex', justifyContent: 'space-between', marginTop: 32, fontSize: 13, fontWeight: 700,
        }}>
          {[tr('Guardian', lang), tr('Class Teacher', lang), bi('Head Teacher', 'প্রধান শিক্ষক', lang)].map((who) => (
            <div key={who} style={{
              borderTop: '1px solid #000', paddingTop: 4, width: 180, textAlign: 'center',
            }}>
              {who}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
