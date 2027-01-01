import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import LanguageToggle from '../components/LanguageToggle';
import SingleResultSheet from '../components/SingleResultSheet';
import { bi, fmtNum, normalizeBanglaDigits, trClassName, trExamName, useLang } from '../i18n';
import {
  earlierSharedExamFor,
  findPublicResult,
  getPublicSchool,
  listPublicExams,
  orderPublicResultPair,
  publishDueText,
  resultAwaited,
  type PublicExam,
  type PublicResult,
  type PublicSchool,
} from '../data/publicsite';

/**
 * Find one result, with no account.
 *
 * The form asks for the exam, the class, the roll AND one thing a stranger
 * would not know -- the student's date of birth or registration number. That
 * last box is not decoration: the answer is part of the ADDRESS the result is
 * stored under (publictoken.ts), so a wrong one does not fail a check, it
 * looks in a place where nothing was ever written. There is no query here
 * that could return somebody else's child.
 *
 * Be plain about the limit, since it is the kind of thing that gets assumed
 * away: this stops the school being read as a list, and stops a stranger
 * browsing marks. It is not proof of identity. Someone who knows a child's
 * class, roll and birthday can see that child's marks -- the same reach as
 * the sheet pinned up at the school gate.
 */

/** One message for every miss. Saying "no such roll" would turn the form into
 *  a way to find out who is on the roll. */
const NOT_FOUND =
  'No result found for those details. Check the class, the roll number and ' +
  'the date of birth or registration number, exactly as the school has them.';

export default function PublicResultPage() {
  const lang = useLang();
  const [exams, setExams] = useState<PublicExam[]>([]);
  const [examId, setExamId] = useState('');
  const [compareExamId, setCompareExamId] = useState('');
  const [classId, setClassId] = useState('');
  const [roll, setRoll] = useState('');
  const [typed, setTyped] = useState('');

  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [slip, setSlip] = useState<PublicResult | null>(null);
  const [earlierSlip, setEarlierSlip] = useState<PublicResult | null>(null);
  const [school, setSchool] = useState<PublicSchool | null>(null);
  const [awaited, setAwaited] = useState<PublicExam[]>([]);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        // The school's card heads the printed sheet, so it is wanted
        // whether or not a result is found. A missing card is not an error
        // here: the sheet simply carries no letterhead.
        const [all, card] = await Promise.all([listPublicExams(), getPublicSchool()]);
        if (!live) return;
        // published === true, not !== false: an exam whose flag never got
        // mirrored is not quietly treated as public.
        const shared = all.filter((e) => e.resultsShared && e.published === true);
        // What a parent most wants when there is nothing to look up yet.
        setAwaited(all.filter(resultAwaited)
          .sort((a, b) => (a.publishDate ?? '').localeCompare(b.publishDate ?? '')));
        setExams(shared);
        setSchool(card);
        if (shared.length === 1) setExamId(shared[0].examId);
      } catch {
        if (live) setProblem(bi('The result list could not be loaded just now.', 'ফলাফলের তালিকা এখন লোড করা যাচ্ছে না।', lang));
      }
    })();
    return () => { live = false; };
  }, []);

  const exam = exams.find((e) => e.examId === examId);
  const otherExamsInYear = exam
    ? exams.filter((e) => e.examId !== exam.examId && e.examYear === exam.examYear)
    : [];
  const classes = Object.entries(exam?.classNames ?? {}).sort((a, b) =>
    a[1].localeCompare(b[1]),
  );

  async function look(e: React.FormEvent) {
    e.preventDefault();
    setProblem(''); setSlip(null); setEarlierSlip(null);
    const rollNo = Number(normalizeBanglaDigits(roll.trim()));
    if (!examId || !classId || !Number.isFinite(rollNo) || rollNo <= 0 || !typed.trim()) {
      setProblem(bi('Fill in every box to look a result up.', 'ফলাফল দেখতে সবগুলো ঘর পূরণ করুন।', lang));
      return;
    }
    setBusy(true);
    try {
      const [found, earlierFound] = await Promise.all([
        findPublicResult({ examId, classId, rollNo, typed }),
        compareExamId
          ? findPublicResult({ examId: compareExamId, classId, rollNo, typed }).catch(() => null)
          : Promise.resolve(null),
      ]);
      if (found) {
        const ordered = orderPublicResultPair(found, earlierFound, exams);
        setSlip(ordered.current);
        setEarlierSlip(ordered.earlier);
      } else setProblem(bi(
          NOT_FOUND,
          'এই তথ্যে কোনো ফলাফল পাওয়া যায়নি। শ্রেণি, রোল নম্বর এবং জন্ম তারিখ বা রেজিস্ট্রেশন নম্বর বিদ্যালয়ে যেভাবে আছে ঠিক সেভাবে মিলিয়ে দেখুন।',
          lang,
        ));
    } catch {
      setProblem(bi('That could not be looked up just now. Try again in a moment.', 'এখন খোঁজা যাচ্ছে না। কিছুক্ষণ পরে আবার চেষ্টা করুন।', lang));
    } finally {
      setBusy(false);
    }
  }

  const muted = { color: 'var(--muted)' } as const;
  const field = { width: '100%', marginBottom: 10 } as const;

  return (
    <div className="wrap">
      <div className="card no-print">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <h1 style={{ margin: 0 }}>{bi('Find my result', 'ফলাফল খুঁজুন', lang)}</h1>
          <LanguageToggle />
        </div>
        {!exams.length && !problem ? (
          <>
            <p style={{ ...muted, marginBottom: awaited.length ? 10 : 0 }}>
              {bi('No results have been put on the public page yet.', 'পাবলিক পেজে এখনো কোনো ফলাফল প্রকাশ করা হয়নি।', lang)}
            </p>
            {awaited.map((e) => (
              <p key={e.examId} style={{ marginBottom: 0 }}>
                <strong>{trExamName(`${e.examName} ${e.examYear}`, lang)}</strong>{' '}
                {bi('results are due on', 'ফলাফল প্রকাশের তারিখ:', lang)} {fmtNum(publishDueText(e), lang)}.
              </p>
            ))}
          </>
        ) : null}

        {exams.length ? (
          <form onSubmit={look}>
            <label>
              {bi('Exam', 'পরীক্ষা', lang)}
              <select style={field} value={examId}
                      onChange={(ev) => {
                        const nextId = ev.target.value;
                        setExamId(nextId);
                        setClassId('');
                        const picked = exams.find((x) => x.examId === nextId);
                        setCompareExamId(picked ? (earlierSharedExamFor(picked, exams)?.examId ?? '') : '');
                      }}>
                <option value="">{bi('Choose…', 'নির্বাচন করুন…', lang)}</option>
                {exams.map((e) => (
                  <option key={e.examId} value={e.examId}>
                    {trExamName(`${e.examName} ${e.examYear}`, lang)}
                  </option>
                ))}
              </select>
            </label>

            {otherExamsInYear.length > 0 ? (
              <label>
                {bi('Compare with (same year)', 'একই বছরের অন্য পরীক্ষার সাথে তুলনা', lang)}
                <select style={field} value={compareExamId}
                        onChange={(ev) => setCompareExamId(ev.target.value)}>
                  <option value="">{bi('This exam only', 'শুধু এই পরীক্ষা', lang)}</option>
                  {otherExamsInYear.map((e) => (
                    <option key={e.examId} value={e.examId}>
                      {trExamName(`${e.examName} ${e.examYear}`, lang)}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            <label>
              {bi('Class', 'শ্রেণি', lang)}
              <select style={field} value={classId}
                      onChange={(ev) => setClassId(ev.target.value)} disabled={!examId}>
                <option value="">{bi('Choose…', 'নির্বাচন করুন…', lang)}</option>
                {classes.map(([id, name]) => (
                  <option key={id} value={id}>{trClassName(name, lang)}</option>
                ))}
              </select>
            </label>

            <label>
              {bi('Roll number', 'রোল নম্বর', lang)}
              <input style={field} value={roll} inputMode="numeric"
                     onChange={(ev) => setRoll(ev.target.value)} />
            </label>

            <label>
              {bi('Date of birth, or registration number', 'জন্ম তারিখ অথবা রেজিস্ট্রেশন নম্বর', lang)}
              <input style={field} value={typed} placeholder={fmtNum('05/03/2012', lang)}
                     onChange={(ev) => setTyped(ev.target.value)} />
            </label>
            <div style={{ ...muted, fontSize: 13, marginTop: -4, marginBottom: 10 }}>
              {bi(
                'Whichever the school holds for this student. A date can be written 05/03/2012 or 2012-03-05.',
                'বিদ্যালয়ে সংরক্ষিত জন্ম তারিখ অথবা রেজিস্ট্রেশন নম্বর দিন। তারিখ ০৫/০৩/২০১২ অথবা ২০১২-০৩-০৫ আকারে লেখা যায়।',
                lang,
              )}
            </div>

            <button type="submit" disabled={busy} style={{ width: '100%' }}>
              {busy ? bi('Looking…', 'খোঁজা হচ্ছে…', lang) : bi('Show my result', 'ফলাফল দেখুন', lang)}
            </button>
          </form>
        ) : null}

        {problem ? (
          <p style={{ color: 'var(--bad)', marginBottom: 0, marginTop: 12 }}>{problem}</p>
        ) : null}

        <p style={{ marginTop: 14, marginBottom: 0 }}>
          <Link to="/p">{bi('Back to the noticeboard', 'নোটিশবোর্ডে ফিরে যান', lang)}</Link>
        </p>
      </div>

      {slip ? (
        <div className="card print-page">
          <SingleResultSheet
            schoolName={school?.schoolName}
            schoolNameBn={school?.schoolNameBn}
            schoolAddress={school?.address}
            schoolAddressBn={school?.addressBn}
            schoolEiin={school?.eiin}
            headTeacher={school?.headTeacher}
            sessionLabel={school?.sessionLabel}
            title="RESULT SHEET"
            examLabel={`${slip.examName} ${slip.examYear}`}
            student={{
              fullName: slip.fullName,
              fullNameBn: slip.fullNameBn,
              rollNo: slip.rollNo,
              classLabel: `${slip.className}${slip.section ? ` - ${slip.section}` : ''}`,
              groupName: slip.groupName,
            }}
            partLabels={slip.partLabels ?? []}
            subjects={slip.subjects}
            summary={{
              total: slip.total,
              fullMarks: slip.fullMarks,
              gpa: slip.gpa,
              letter: slip.letter,
              position: slip.position,
              outOf: slip.outOf,
              resultLabel: slip.resultLabel,
            }}
            incomplete={slip.incomplete}
            failed={slip.failed}
            earlier={earlierSlip}
          />

          <button className="no-print" style={{ width: '100%', marginTop: 14 }}
                  onClick={() => window.print()}>
            {bi('Print Result Sheet', 'ফলাফল শিট প্রিন্ট করুন', lang)}
          </button>
        </div>
      ) : null}
    </div>
  );
}
