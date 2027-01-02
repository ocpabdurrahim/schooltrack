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
  type ResultRow,
  type Subject,
  listExams,
  listSubjects,
  marksForExam,
  saveMarks,
  subjectMarkFor,
  subjectsForStudent,
} from '../data/exams';
import { type SubjectMark, gpaText, gradeForSubject, tabulate } from '../data/grading';
import {
  type Typed,
  blankTyped,
  examEntryLockReason,
  examLockMessage,
  markFieldError,
  numOrNull,
  overMax,
  partsAndTotal,
  typedFrom,
} from '../data/markentry';
import { cleanMark } from '../data/quickentry';
import {
  bi,
  fmtMark,
  fmtNum,
  studentDisplayName,
  subjectDisplayName,
  tr,
  trClassName,
  trExamName,
  trPart,
  useLang,
} from '../i18n';
import { blockInvalidMoveOnBlur, blockInvalidMoveOnKeyDown } from '../markinput';
import { normalGroup } from '../data/groups';
import { normalReligion } from '../data/religions';
import { type StudentDetail, findStudents } from '../data/people';

/**
 * Quick entry, one student at a time.
 *
 * The other two screens go down a column: one subject, forty students. This
 * one goes across — one student, every subject — which is what the office
 * wants when a child sat an exam late, when a mark is being corrected, or when
 * a single marksheet has to be keyed in from paper.
 *
 * Type a roll, press Enter, fill the boxes, press Save. The GPA at the bottom
 * is the real tabulation — combined papers, component pass marks and all — so
 * a mistake shows up before it is saved rather than on the printed sheet.
 */
export default function QuickByStudent() {
  const lang = useLang();
  const { access } = useAuth();
  const [exams, setExams] = useState<Exam[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);

  const [examId, setExamId] = useState('');
  const [activeSession, setActiveSession] = useState(currentYear());
  const [classId, setClassId] = useState('');
  const [roll, setRoll] = useState('');

  const [students, setStudents] = useState<StudentDetail[]>([]);
  const [student, setStudent] = useState<StudentDetail | null>(null);
  const [typed, setTyped] = useState<Record<string, Typed>>({});

  const [busy, setBusy] = useState(true);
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
        // Their OWN first section, not the school's.
        setClassId(classesFor(access, c)[0]?.classId ?? '');
      })
      .catch(() => setProblem(bi('Could not read the exams.', 'পরীক্ষার তালিকা লোড করা যায়নি।', lang)))
      .finally(() => setBusy(false));
  }, []);

  useEffect(() => {
    if (!classId) return;
    let live = true;
    findStudents(classId, '')
      .then((r) => { if (live) setStudents(r); })
      .catch(() => { if (live) setProblem(bi('Could not read the roll.', 'রোল তালিকা লোড করা যায়নি।', lang)); });
    return () => { live = false; };
  }, [classId]);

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
  const section = classes.find((c) => c.classId === classId);
  const trClassDisplay = (raw: string) => (raw.includes(' - ')
    ? raw.split(' - ').map((p, i) => (i === 0 ? trClassName(p, lang) : tr(p, lang))).join(' - ')
    : trClassName(raw, lang));
  // The RULE is the control (teachesPaper in firestore.rules); these lines
  // only spare a teacher from being offered a paper that would be refused.
  //
  // This form enters EVERY subject for one child at once, so for a teacher it
  // must show only their own papers: the rest would be refused, and saveMarks
  // writes the lot or nothing. An ADMIN still sees them all.
  const myClasses = classesFor(access, classes);
  const noPapers = access.kind === 'staff'
    && (access.role === 'TEACHER' || access.role === 'CLASS_TEACHER')
    && !myClasses.length;
  const mySubjects = subjectsFor(
    access,
    classId,
    student ? subjectsForStudent(subjects, student) : [],
  );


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

  /** Finds the roll in this section and reads whatever it already has. */
  async function open(rollNo: string) {
    const found = students.find((s) => String(s.rollNo) === rollNo.trim());
    if (!found) {
      setStudent(null);
      setProblem(bi(
        `No roll ${rollNo.trim()} in ${section?.displayName ?? 'this section'}.`,
        `${section ? trClassDisplay(section.displayName) : 'এই শাখায়'} ${fmtNum(rollNo.trim(), lang)} রোল নেই।`,
        lang,
      ));
      return;
    }
    setBusy(true); setProblem(''); setNote('');
    try {
      const marks = await marksForExam(examId, classId);
      const mine = marks.filter((m) => m.studentId === found.studentId);
      setStudent(found);
      setTyped(Object.fromEntries(
        subjectsForStudent(subjects, found).map((s) => {
          const got = mine.find((m) => m.subjectId === s.subjectId);
          return [s.subjectId, typedFrom(got?.marks, got?.parts, got?.absent ?? false)];
        }),
      ));
    } catch {
      setProblem(bi('Could not read that student’s marks.', 'শিক্ষার্থীর নম্বর লোড করা যায়নি।', lang));
    }
    setBusy(false);
  }

  /** The live tabulation, exactly as the marksheet will compute it. */
  const liveMarks: SubjectMark[] = mySubjects.map((s) => {
    const t = typed[s.subjectId] ?? blankTyped();
    const { parts, marks } = partsAndTotal(s, t);
    return {
      ...subjectMarkFor(s, null),
      marks,
      parts: parts ?? undefined,
      absent: t.absent,
    };
  });
  const live = tabulate(liveMarks);
  const over = mySubjects.some((s) => overMax(s, typed[s.subjectId] ?? blankTyped()));
  // Worked out live as the teacher types, so it never reaches `problem` and
  // needs saying on its own -- see the same call in MarkEntry.
  useErrorSound(over ? 'a mark is above what that part is out of' : '');

  async function save(thenNext: boolean) {
    if (!student || !exam) return;
    if (lockMessage) {
      setProblem(lockMessage);
      return;
    }
    if (over) {
      setProblem(bi('Fix the invalid mark fields before saving.', 'সংরক্ষণের আগে ভুল নম্বরগুলো ঠিক করুন।', lang));
      return;
    }
    if (mySubjects.some((s) => !canEnterMarks(access, classId, s.subjectId))) {
      setProblem(bi(
        'Those papers are not yours to enter. Ask an administrator to add them to your papers.',
        'এই বিষয়গুলোর নম্বর এন্ট্রির অনুমতি আপনার নেই। অ্যাডমিনকে আপনার বিষয় তালিকায় যোগ করতে বলুন।',
        lang,
      ));
      return;
    }
    setBusy(true); setProblem(''); setNote('');
    try {
      const rows: ResultRow[] = mySubjects.map((s) => {
        const t = typed[s.subjectId] ?? blankTyped();
        const { parts, marks } = partsAndTotal(s, t);
        return {
          examId,
          studentId: student.studentId,
          subjectId: s.subjectId,
          subjectName: s.subjectName,
          marks,
          parts,
          absent: t.absent,
          classId,
          rollNo: student.rollNo,
          fullMarks: s.fullMarks,
          isOptional: s.isOptional,
        };
      });
      await saveMarks(rows);
      setNote(bi(
        `Roll ${student.rollNo} saved — ${rows.length} subjects.`,
        `রোল ${fmtNum(student.rollNo, lang)} সংরক্ষিত — ${fmtNum(rows.length, lang)}টি বিষয়।`,
        lang,
      ));
      if (thenNext) {
        const next = students.find((s) => s.rollNo > student.rollNo);
        setStudent(null);
        setTyped({});
        setRoll(next ? String(next.rollNo) : '');
        rollBox.current?.focus();
        rollBox.current?.select();
        if (next) await open(String(next.rollNo));
      }
    } catch {
      setProblem(bi(
        'That save was refused. Only a teacher or the head may enter marks.',
        'সংরক্ষণ বাতিল হয়েছে। শুধু শিক্ষক বা প্রধান শিক্ষক নম্বর এন্ট্রি করতে পারেন।',
        lang,
      ));
    }
    setBusy(false);
  }

  let box = 0;   // a running number, so Enter can walk down every box on the form

  return (
    <>
      <div className="card">
        {!busy && exams.length === 0 && (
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
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="qex">{tr('Exam', lang)}</label>
            <select id="qex" value={examId} onChange={(e) => {
              setExamId(e.target.value); setStudent(null); setRoll('');
            }}>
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
            <label htmlFor="qcl">{tr('Section', lang)}</label>
            <select id="qcl" value={classId} onChange={(e) => {
              setClassId(e.target.value); setStudent(null);
            }}>
              {myClasses.map((c) => (
                <option key={c.classId} value={c.classId}>{trClassDisplay(c.displayName)}</option>
              ))}
            </select>
          </div>
          {!lockReason && (
            <>
              <div style={{ flex: '1 1 120px' }}>
                <label htmlFor="qroll">{tr('Roll', lang)}</label>
                <input
                  id="qroll" ref={rollBox} inputMode="numeric"
                  placeholder={fmtNum(12, lang)} value={roll}
                  onChange={(e) => setRoll(cleanMark(e.target.value))}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); open(roll); } }} />
              </div>
              <div style={{ flex: '0 1 120px', alignSelf: 'end' }}>
                <button onClick={() => open(roll)} disabled={busy || !roll.trim()}>
                  {bi('Open', 'খুলুন', lang)}
                </button>
              </div>
            </>
          )}
        </div>

        {lockMessage && (
          <div className="err">
            {lockMessage}
          </div>
        )}
        {problem && <div className="err">{problem}</div>}
      </div>

      {student && !lockReason && (
        <div className="card">
          <h2>
            {fmtNum(student.rollNo, lang)} · {studentDisplayName(student, lang)}
            <span style={{ color: 'var(--muted)', fontWeight: 400 }}>
              {' '}· {trClassName(student.className, lang)}{student.groupName ? ` · ${tr(student.groupName, lang)}` : ''}
            </span>
          </h2>

          {student && !normalGroup(student.groupName) &&
           mySubjects.some((s) => s.groupNames?.length) && (
            <div className="err">
              {bi(
                'No group is recorded for this student, so every paper the class sits is listed — including the group papers. Set the group on their record and the list will narrow to the ones they actually sit.',
                'এই শিক্ষার্থীর বিভাগ নির্ধারিত নেই, তাই শ্রেণির সকল বিভাগীয় বিষয়সহ তালিকা দেখাচ্ছে। শিক্ষার্থীর প্রোফাইলে বিভাগ নির্ধারণ করলে শুধু প্রযোজ্য বিষয়গুলো দেখাবে।',
                lang,
              )}
            </div>
          )}

          {student && !normalReligion(student.religion) &&
           mySubjects.some((s) => s.religions?.length) && (
            <div className="err">
              {bi(
                'No religion is recorded for this student, so every religion paper is listed and their result will stay unfinished. Set it on their record — “Other” is a real answer and means neither paper.',
                'এই শিক্ষার্থীর ধর্ম নির্ধারিত নেই, তাই সব ধর্ম বিষয় দেখাচ্ছে এবং ফলাফল অসম্পূর্ণ থাকবে। শিক্ষার্থীর রেকর্ডে ধর্ম নির্ধারণ করুন।',
                lang,
              )}
            </div>
          )}

          {mySubjects.length === 0 && (
            <div className="err">
              {bi(
                `No subject is assigned to ${student.className} yet — set that up under Exams and subjects.`,
                `${trClassName(student.className, lang)} শ্রেণির জন্য এখনো কোনো বিষয় নির্ধারিত হয়নি — ‘পরীক্ষা ও বিষয় সেটআপ’ থেকে যোগ করুন।`,
                lang,
              )}
            </div>
          )}

          {mySubjects.map((s) => {
            const t = typed[s.subjectId] ?? blankTyped();
            const { parts, marks } = partsAndTotal(s, t);
            const grade = gradeForSubject({
              ...subjectMarkFor(s, null),
              marks,
              parts: parts ?? undefined,
              absent: t.absent,
            });
            const set = (next: Typed) => setTyped({ ...typed, [s.subjectId]: next });
            return (
              <div key={s.subjectId} style={{
                display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap',
                padding: '6px 0', borderBottom: '1px solid var(--line)',
              }}>
                <span style={{ flex: '2 1 200px' }}>
                  {subjectDisplayName(s, lang)}
                  {s.isOptional && <span className="pill" style={{ marginLeft: 8 }}>{bi('4th', '৪র্থ', lang)}</span>}
                  {s.combineGroup && (
                    <span style={{ color: 'var(--muted)' }}> · {bi('with', 'যুক্ত:', lang)} {s.combineGroup}</span>
                  )}
                </span>

                {s.components?.length ? s.components.map((c) => {
                  const mine = box;
                  box += 1;
                  const v = t.parts[c.name] ?? '';
                  const fieldErr = t.absent ? null : markFieldError(c.max, v);
                  const n = numOrNull(v);
                  const belowPass = fieldErr === null && n !== null && n < c.pass;
                  return (
                    <span key={c.name} style={{ flex: '0 1 104px' }}>
                      <label htmlFor={`qk-${mine}`} style={{ fontSize: 12, margin: 0 }}>
                        {trPart(c.name, lang)} /{fmtNum(c.max, lang)}
                      </label>
                      <input
                        id={`qk-${mine}`} inputMode="decimal"
                        data-mark-field="1"
                        style={{ borderColor: fieldErr || belowPass ? 'var(--bad)' : undefined }}
                        title={fieldErr ?? undefined}
                        value={v} disabled={t.absent}
                        onBlur={(e) => blockInvalidMoveOnBlur(e, fieldErr, setProblem)}
                        onKeyDown={(e) => {
                          if (blockInvalidMoveOnKeyDown(e, fieldErr, setProblem)) return;
                          if (e.key !== 'Enter') return;
                          e.preventDefault();
                          document.getElementById(`qk-${mine + 1}`)?.focus();
                        }}
                        onChange={(e) => {
                          setProblem('');
                          set({
                            ...t, parts: { ...t.parts, [c.name]: cleanMark(e.target.value) },
                          });
                        }} />
                    </span>
                  );
                }) : (() => {
                  const mine = box;
                  box += 1;
                  const fieldErr = t.absent ? null : markFieldError(s.fullMarks, t.marks);
                  return (
                    <span style={{ flex: '0 1 104px' }}>
                      <label htmlFor={`qk-${mine}`} style={{ fontSize: 12, margin: 0 }}>
                        {bi(`out of ${s.fullMarks}`, `পূর্ণমান ${fmtNum(s.fullMarks, lang)}`, lang)}
                      </label>
                      <input
                        id={`qk-${mine}`} inputMode="decimal"
                        data-mark-field="1"
                        style={{ borderColor: fieldErr ? 'var(--bad)' : undefined }}
                        title={fieldErr ?? undefined}
                        value={t.marks} disabled={t.absent}
                        onBlur={(e) => blockInvalidMoveOnBlur(e, fieldErr, setProblem)}
                        onKeyDown={(e) => {
                          if (blockInvalidMoveOnKeyDown(e, fieldErr, setProblem)) return;
                          if (e.key !== 'Enter') return;
                          e.preventDefault();
                          document.getElementById(`qk-${mine + 1}`)?.focus();
                        }}
                        onChange={(e) => {
                          setProblem('');
                          set({ ...t, marks: cleanMark(e.target.value) });
                        }} />
                    </span>
                  );
                })()}

                <span style={{
                  flex: '0 1 80px', textAlign: 'right', fontVariantNumeric: 'tabular-nums',
                  color: marks === null ? 'var(--muted)' : undefined,
                }}>
                  {marks === null ? '—' : `${fmtMark(marks, lang)}/${fmtNum(s.fullMarks, lang)}`}
                </span>

                <label style={{ display: 'flex', gap: 6, alignItems: 'center', margin: 0 }}>
                  <input type="checkbox" style={{ width: 'auto' }} checked={t.absent}
                         onChange={(e) => set({ ...t, absent: e.target.checked })} />
                  {tr('Absent', lang)}
                </label>

                <span style={{
                  width: 34, textAlign: 'right', fontWeight: 600,
                  color: grade.letter === 'F' ? 'var(--bad)' : 'var(--muted)',
                }}>
                  {grade.letter}
                </span>

                {grade.failedParts.length > 0 && (
                  <span style={{ color: 'var(--bad)', fontSize: 13, flexBasis: '100%' }}>
                    {bi(
                      `${grade.failedParts.join(' and ')} below the pass mark — this subject is F.`,
                      `${grade.failedParts.map((p) => trPart(p, lang)).join(' ও ')} পাস নম্বরের নিচে — বিষয়টি F।`,
                      lang,
                    )}
                  </span>
                )}
              </div>
            );
          })}

          <div style={{ marginTop: 12, display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
            <strong>
              GPA {gpaText(live.gpa)}
              {live.gpa !== null && <span style={{ marginLeft: 8 }}>{live.letter}</span>}
            </strong>
            {live.incomplete && (
              <span style={{ color: 'var(--muted)' }}>
                {bi(
                  'not every subject has a mark yet, so there is no GPA',
                  'সব বিষয়ের নম্বর এখনো এন্ট্রি হয়নি, তাই জিপিএ নির্ধারিত হয়নি',
                  lang,
                )}
              </span>
            )}
            {live.failed.length > 0 && (
              <span style={{ color: 'var(--bad)' }}>
                {tr('Failed', lang)} {live.failed.map((f) => subjectDisplayName(f, lang)).join(', ')}
              </span>
            )}
          </div>

          {over && (
            <div className="err">
              {bi('A mark is above what that part is out of.', 'কোনো একটি নম্বর তার পূর্ণমানের চেয়ে বেশি।', lang)}
            </div>
          )}

          <div style={{ display: 'flex', gap: 12, marginTop: 12, flexWrap: 'wrap' }}>
            <button onClick={() => save(false)}
                    disabled={busy || exam?.published || over || !mySubjects.length}>
              {busy ? tr('Saving…', lang) : tr('Save', lang)}
            </button>
            <button className="ghost" onClick={() => save(true)}
                    disabled={busy || exam?.published || over || !mySubjects.length}>
              {bi('Save and next roll', 'সংরক্ষণ করে পরবর্তী রোল', lang)}
            </button>
            {note && <span style={{ color: 'var(--accent)', alignSelf: 'center' }}>{note}</span>}
          </div>

          <p style={{ color: 'var(--muted)', fontSize: 13 }}>
            {bi(
              'Enter moves to the next box, so a whole marksheet can be keyed in without the mouse. A blank box is “not entered yet”, not a zero.',
              'Enter চাপলে পরের ঘরে চলে যাবে, তাই মাউস ছাড়াই পুরো নম্বরপত্র এন্ট্রি করা যায়। খালি ঘর মানে “এখনো এন্ট্রি হয়নি”, শূন্য নয়।',
              lang,
            )}
          </p>
        </div>
      )}
    </>
  );
}
