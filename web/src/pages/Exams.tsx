import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { type ClassRow, listAllClasses } from '../data/admin';
import {
  type Exam,
  type Subject,
  listExams,
  listSubjects,
  periodLabelFor,
  saveExam,
  saveSubject,
} from '../data/exams';
import { currentYear } from '../data/fees';
import { syncPublicExamMeta } from '../data/publicsite';
import { GROUPS } from '../data/groups';
import { RELIGIONS } from '../data/religions';
import type { Component } from '../data/grading';
import { SUBJECT_PART_PATTERNS } from '../data/subjectcatalog';
import {
  bi,
  fmtNum,
  subjectDisplayName,
  tr,
  trClassName,
  trExamName,
  trPart,
  useLang,
} from '../i18n';

const blankExam = {
  examName: '', examYear: currentYear(), published: false, sortOrder: 0, isFinal: false,
};
const blankSubject = {
  subjectName: '', subjectCode: '', classNames: [] as string[],
  fullMarks: 100, isOptional: false, sortOrder: 0,
  components: [] as Component[], combineGroup: '', groupNames: [] as string[],
  religions: [] as string[],
};

export default function Exams() {
  const lang = useLang();
  const [exams, setExams] = useState<Exam[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [exam, setExam] = useState<typeof blankExam & { examId?: string }>({ ...blankExam });
  const [subject, setSubject] = useState<typeof blankSubject & { subjectId?: string }>({ ...blankSubject });
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');

  const load = async () => {
    const [e, s, c] = await Promise.all([listExams(), listSubjects(), listAllClasses()]);
    // Heal stale public copies: if an exam was renamed before renames synced
    // to the public page, opening this page now pushes the current name out.
    e.forEach((x) => {
      const fixed = x.examName.replace(/\bHalf Year\b(?!ly)/i, 'Half Yearly');
      if (fixed !== x.examName) {
        // Correct the stored name itself, then push it to the public copy.
        saveExam({ ...x, examName: fixed })
          .then(() => syncPublicExamMeta({ ...x, examName: fixed }))
          .catch(() => {});
      } else {
        syncPublicExamMeta(x).catch(() => {});
      }
    });
    setExams(e);
    setSubjects(s);
    setClasses(c.filter((x) => x.active !== false));
    setBusy(false);
  };

  useEffect(() => {
    load().catch(() => { setProblem(bi('Could not read the exams.', 'পরীক্ষার তালিকা লোড করা যায়নি।', lang)); setBusy(false); });
  }, []);

  const classNames = [...new Set(classes.map((c) => c.className))];

  async function doSaveExam() {
    if (!exam.examName.trim()) { setProblem(bi('An exam needs a name.', 'পরীক্ষার নাম লিখুন।', lang)); return; }
    setBusy(true); setProblem('');
    try {
      // "Half Year Exam" is a typo that keeps resurfacing on the public page;
      // store the proper name so English mode reads correctly too.
      exam.examName = exam.examName.replace(/\bHalf Year\b(?!ly)/i, 'Half Yearly');
      await saveExam(exam);
      // The public page keeps its own copy of the exam name; a rename here
      // must reach it or Find my result keeps showing the old name.
      await syncPublicExamMeta(exam).catch(() => {});
      setExam({ ...blankExam });
      await load();
    } catch {
      setProblem(bi('That save was refused. Only an administrator may set up exams.', 'সংরক্ষণ বাতিল হয়েছে। শুধু অ্যাডমিন পরীক্ষা সেটআপ করতে পারেন।', lang));
      setBusy(false);
    }
  }

  async function doSaveSubject() {
    if (!subject.subjectName.trim()) { setProblem(tr('A subject needs a name.', lang)); return; }
    if (!subject.classNames.length) { setProblem(bi('Tick at least one class that sits this subject.', 'কমপক্ষে একটি শ্রেণি নির্বাচন করুন।', lang)); return; }
    setBusy(true); setProblem('');
    try {
      // The ?? matters: a stored subject arrives here with combineGroup null
      // and, before groups existed, no groupNames at all. Reading .trim() off
      // that null threw, and the catch below called it a permission problem —
      // so editing any subject with no combine tag looked like the admin had
      // lost their rights.
      const groups = subject.groupNames ?? [];
      const religions = subject.religions ?? [];
      await saveSubject({
        ...subject,
        combineGroup: (subject.combineGroup ?? '').trim().toUpperCase() || null,
        // Every group ticked says the same thing as none ticked — the whole
        // class sits it — so it is stored the shorter way, and a group added
        // later is covered without anyone having to come back here.
        groupNames: groups.length === GROUPS.length ? [] : groups,
        religions: religions.length === RELIGIONS.length ? [] : religions,
      });
      setSubject({ ...blankSubject, sortOrder: (subjects.at(-1)?.sortOrder ?? 0) + 1 });
      await load();
    } catch (err) {
      const denied = (err as { code?: string })?.code === 'permission-denied';
      setProblem(denied
        ? bi('That save was refused. Only an administrator may set up subjects.', 'সংরক্ষণ বাতিল হয়েছে। শুধু অ্যাডমিন বিষয় সেটআপ করতে পারেন।', lang)
        : bi(
            `That subject could not be saved: ${err instanceof Error ? err.message : 'unknown error'}`,
            'বিষয়টি সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।',
            lang,
          ));
      setBusy(false);
    }
  }

  const toggleReligion = (name: string) =>
    setSubject({
      ...subject,
      religions: subject.religions.includes(name)
        ? subject.religions.filter((n) => n !== name)
        : [...subject.religions, name],
    });

  const toggleGroup = (name: string) =>
    setSubject({
      ...subject,
      groupNames: subject.groupNames.includes(name)
        ? subject.groupNames.filter((n) => n !== name)
        : [...subject.groupNames, name],
    });

  const toggleClass = (name: string) =>
    setSubject({
      ...subject,
      classNames: subject.classNames.includes(name)
        ? subject.classNames.filter((n) => n !== name)
        : [...subject.classNames, name],
    });

  const religionLabel = (n: string) => (lang === 'bn'
    ? ({ Christian: 'খ্রিস্টান', Buddhist: 'বৌদ্ধ' } as Record<string, string>)[n] ?? tr(n, lang)
    : n);

  const patternLabel = (label: string) => {
    if (lang === 'en') return label;
    if (label === 'One mark, no parts') return 'একক নম্বর, অংশ নেই';
    if (label === 'CQ 70 + MCQ 30') return 'সৃজনশীল ৭০ + বহুনির্বাচনি ৩০';
    if (label === 'CQ 50 + MCQ 25 + Practical 25') return 'সৃজনশীল ৫০ + বহুনির্বাচনি ২৫ + ব্যবহারিক ২৫';
    if (label === 'CQ 25 + MCQ 25 (out of 50)') return 'সৃজনশীল ২৫ + বহুনির্বাচনি ২৫ (মোট ৫০)';
    if (label === 'Written 100') return 'লিখিত ১০০';
    return label;
  };

  return (
    <div className="wrap">
      <div className="card">
        <h1>{tr('Exams and subjects', lang)}</h1>
        <h2>{bi('What is examined, and who sits what', 'কী পরীক্ষা হবে এবং কোন শ্রেণি কোন বিষয় দেবে', lang)}</h2>
        {problem && <div className="err">{problem}</div>}
      </div>

      <div className="card">
        <h2>{tr('Exams', lang)}</h2>
        {exams.map((e) => (
          <div className="row" key={e.examId}>
            <span style={{ color: 'var(--ink)' }}>
              {trExamName(e.examName, lang)} {fmtNum(e.examYear, lang)}
              {e.isFinal && (
                <span className="pill" style={{ marginLeft: 8 }}>{bi('final', 'চূড়ান্ত', lang)}</span>
              )}
              {e.sortOrder > 0 && (
                <span style={{ color: 'var(--muted)', marginLeft: 8, fontSize: 13 }}>#{fmtNum(e.sortOrder, lang)}</span>
              )}
              {e.published && <span className="pill" style={{ marginLeft: 8 }}>{bi('published', 'প্রকাশিত', lang)}</span>}
            </span>
            <span>
              <code style={{ color: 'var(--muted)', marginRight: 12 }}>{e.periodLabel}</code>
              <button className="link" onClick={() => { setExam({ ...e, isFinal: e.isFinal === true }); setProblem(''); }}>{tr('edit', lang)}</button>
            </span>
          </div>
        ))}
        {!busy && exams.length === 0 && (
          <p style={{ color: 'var(--muted)', margin: 0 }}>
            {bi(
              'No exams yet. Add one — marks cannot be entered until an exam exists.',
              'এখনো কোনো পরীক্ষা নেই। একটি যোগ করুন — পরীক্ষা ছাড়া নম্বর এন্ট্রি করা যাবে না।',
              lang,
            )}
          </p>
        )}

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="en">{bi('Exam name', 'পরীক্ষার নাম', lang)}</label>
            <input id="en" placeholder={bi('Half Yearly Exam', 'যেমন: অর্ধবার্ষিক পরীক্ষা', lang)} value={exam.examName}
                   onChange={(e) => setExam({ ...exam, examName: e.target.value })} />
          </div>
          <div style={{ flex: '1 1 120px' }}>
            <label htmlFor="ey">{bi('Year', 'সাল', lang)}</label>
            <input id="ey" value={exam.examYear}
                   onChange={(e) => setExam({ ...exam, examYear: e.target.value })} />
          </div>
          <div style={{ flex: '1 1 110px' }}>
            <label htmlFor="eo">{bi('Order in the year', 'বছরের ক্রম', lang)}</label>
            <input id="eo" type="number" min={0} value={exam.sortOrder}
                   onChange={(e) => setExam({ ...exam, sortOrder: Number(e.target.value) || 0 })} />
          </div>
        </div>
        <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 8, marginBottom: 0 }}>
          {bi(
            'The order decides how the exams line up on a parent\'s results report: 1 for the first exam of the year, 2 for the next. The name cannot do it — "Annual" sorts before "Half yearly" alphabetically but comes after it in the year. Left at 0, the report falls back to that alphabetical order and does not call it progress.',
            'এই ক্রম অনুযায়ী অভিভাবকের প্রগতিপত্রে পরীক্ষাগুলো সাজানো হয়: বছরের প্রথম পরীক্ষার জন্য ১, পরেরটির জন্য ২। ০ রাখলে বর্ণানুক্রমে সাজানো হয়।',
            lang,
          )}
        </p>
        <label className="choice" style={{ marginTop: 10 }}>
          <input
            type="checkbox"
            checked={exam.isFinal === true}
            onChange={(e) => setExam({ ...exam, isFinal: e.target.checked })}
          />
          <span>
            <strong>{bi('The final exam of the year', 'বছরের চূড়ান্ত (বার্ষিক) পরীক্ষা', lang)}</strong>
            <br />
            <span style={{ color: 'var(--muted)', fontSize: 13 }}>
              {bi(
                'Annual for most classes, Test for Class Ten. Once it is published, its merit list can move a class up: first in merit becomes roll 1 of the next class. A tick rather than a guess from the name, because an exam named slightly differently next year would otherwise silently stop promoting the school.',
                'অধিকাংশ শ্রেণির জন্য বার্ষিক, দশম শ্রেণির জন্য নির্বাচনী। প্রকাশিত হলে এর মেধাতালিকা অনুযায়ী শিক্ষার্থীরা পরবর্তী শ্রেণিতে উত্তীর্ণ হতে পারে।',
                lang,
              )}
            </span>
          </span>
        </label>

        <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 8, marginBottom: 0 }}>
          {bi('Period label:', 'পিরিয়ড লেবেল:', lang)} <code>{periodLabelFor(exam.examName || 'EXAM', exam.examYear)}</code> —
          {' '}{bi('the same text the fee module uses, so an exam fee and its exam match.', 'ফি মডিউলে একই লেবেল ব্যবহৃত হয়, যাতে পরীক্ষার ফি ও পরীক্ষা মিলে যায়।', lang)}
        </p>
        <button onClick={doSaveExam} disabled={busy}>
          {exam.examId ? bi('Save exam', 'পরীক্ষা সংরক্ষণ করুন', lang) : bi('Add exam', 'পরীক্ষা যোগ করুন', lang)}
        </button>
        {exam.examId && (
          <button className="link" style={{ marginLeft: 14 }}
                  onClick={() => setExam({ ...blankExam })}>{tr('Cancel', lang)}</button>
        )}
      </div>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <h2 style={{ margin: 0 }}>{tr('Subjects', lang)}</h2>
          <Link to="/subjects" style={{ fontSize: 13 }}>{bi('Open Subjects Module →', 'বিষয়সমূহ মডিউল খুলুন →', lang)}</Link>
        </div>
        {subjects.map((s) => (
          <div className="row" key={s.subjectId}>
            <span style={{ color: 'var(--ink)' }}>
              {subjectDisplayName(s, lang)}
              {s.isOptional && <span className="pill" style={{ marginLeft: 8 }}>{tr('4th subject', lang)}</span>}
            </span>
            <span>
              <span style={{ color: 'var(--muted)', marginRight: 12 }}>
                {(s.classNames ?? []).map((cn) => trClassName(cn, lang)).join(', ') || bi('no class', 'কোনো শ্রেণি নেই', lang)} · {fmtNum(s.fullMarks, lang)} {bi('marks', 'নম্বর', lang)}
                {s.components?.length
                  ? ` · ${s.components.map((c) => `${trPart(c.name, lang)} ${fmtNum(c.max, lang)}`).join(' + ')}`
                  : ''}
                {s.combineGroup ? ` · ${bi('with', 'যুক্ত:', lang)} ${s.combineGroup}` : ''}
                {s.groupNames?.length && s.groupNames.length < GROUPS.length
                  ? ` · ${s.groupNames.map((g) => tr(g, lang)).join(bi(' and ', ' ও ', lang))} ${bi('only', 'শুধু', lang)}`
                  : ''}
                {s.religions?.length && s.religions.length < RELIGIONS.length
                  ? ` · ${s.religions.map((r) => religionLabel(r)).join(bi(' and ', ' ও ', lang))} ${bi('only', 'শুধু', lang)}`
                  : ''}
              </span>
              <button className="link" onClick={() => { setSubject(s as never); setProblem(''); }}>{tr('edit', lang)}</button>
            </span>
          </div>
        ))}

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="sn">{tr('Subject', lang)}</label>
            <input id="sn" placeholder={bi('Mathematics', 'যেমন: গণিত', lang)} value={subject.subjectName}
                   onChange={(e) => setSubject({ ...subject, subjectName: e.target.value })} />
          </div>
          <div style={{ flex: '1 1 120px' }}>
            <label htmlFor="sc">{tr('Code', lang)}</label>
            <input id="sc" placeholder={fmtNum(109, lang)} value={subject.subjectCode}
                   onChange={(e) => setSubject({ ...subject, subjectCode: e.target.value })} />
          </div>
          <div style={{ flex: '1 1 120px' }}>
            <label htmlFor="fm">{tr('Full marks', lang)}</label>
            <input id="fm" type="number" value={subject.fullMarks}
                   onChange={(e) => setSubject({ ...subject, fullMarks: Number(e.target.value) })} />
          </div>
        </div>

        <label>{tr('Classes that sit it', lang)}</label>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          {classNames.map((n) => (
            <label key={n} style={{ display: 'flex', gap: 6, alignItems: 'center', margin: 0 }}>
              <input type="checkbox" style={{ width: 'auto' }}
                     checked={subject.classNames.includes(n)}
                     onChange={() => toggleClass(n)} />
              {trClassName(n, lang)}
            </label>
          ))}
        </div>

        <label style={{ marginTop: 12 }}>{bi('Groups that sit it', 'যে বিভাগগুলো পরীক্ষা দেবে', lang)}</label>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          {GROUPS.map((n) => (
            <label key={n} style={{ display: 'flex', gap: 6, alignItems: 'center', margin: 0 }}>
              <input type="checkbox" style={{ width: 'auto' }}
                     checked={subject.groupNames.includes(n)}
                     onChange={() => toggleGroup(n)} />
              {tr(n, lang)}
            </label>
          ))}
        </div>
        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
          {subject.groupNames.length === 0 || subject.groupNames.length === GROUPS.length
            ? bi(
                'Tick none and the whole class sits it — Bangla, English, Mathematics. Tick some and it becomes a group paper: Physics for Science, Accounting for Business Studies.',
                'কোনোটি টিক না দিলে পুরো শ্রেণি পরীক্ষা দেবে — বাংলা, ইংরেজি, গণিত। নির্দিষ্ট বিভাগ টিক দিলে তা বিভাগভিত্তিক বিষয় হবে: বিজ্ঞানের জন্য পদার্থবিজ্ঞান, ব্যবসায় শিক্ষার জন্য হিসাববিজ্ঞান।',
                lang,
              )
            : bi(
                `Only ${subject.groupNames.join(' and ')} students will be asked for this mark, and only their results will wait for it.`,
                `শুধু ${subject.groupNames.map((g) => tr(g, lang)).join(' ও ')} বিভাগের শিক্ষার্থীদের জন্য এই নম্বর এন্ট্রি করতে হবে।`,
                lang,
              )}
        </p>

        <label style={{ marginTop: 12 }}>{bi('Religions that sit it', 'যে ধর্মের শিক্ষার্থীরা পরীক্ষা দেবে', lang)}</label>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          {RELIGIONS.map((n) => (
            <label key={n} style={{ display: 'flex', gap: 6, alignItems: 'center', margin: 0 }}>
              <input type="checkbox" style={{ width: 'auto' }}
                     checked={subject.religions.includes(n)}
                     onChange={() => toggleReligion(n)} />
              {religionLabel(n)}
            </label>
          ))}
        </div>
        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
          {subject.religions.length === 0 || subject.religions.length === RELIGIONS.length
            ? bi(
                'Only the two religion papers need this. Tick Islam on Islam & Moral Education and Hindu on Hindu Religion; everything else is left alone.',
                'শুধু ধর্ম বিষয়গুলোর জন্য এটি প্রয়োজন। ইসলাম ও নৈতিক শিক্ষায় ‘ইসলাম’ এবং হিন্দুধর্ম শিক্ষায় ‘হিন্দু’ টিক দিন; বাকি বিষয়গুলো খালি রাখুন।',
                lang,
              )
            : bi(
                `Only ${subject.religions.join(' and ')} students will be asked for this mark.`,
                `শুধু ${subject.religions.map((r) => religionLabel(r)).join(' ও ')} ধর্মের শিক্ষার্থীদের জন্য এই নম্বর চাওয়া হবে।`,
                lang,
              )}
        </p>

        <label htmlFor="pat" style={{ marginTop: 12 }}>{bi('Marked in parts', 'নম্বর বিভাজন (অংশ)', lang)}</label>
        <select
          id="pat"
          value={JSON.stringify(subject.components ?? [])}
          onChange={(e) => {
            const components = JSON.parse(e.target.value) as Component[];
            setSubject({
              ...subject,
              components,
              fullMarks: components.length
                ? components.reduce((t, c) => t + c.max, 0)
                : subject.fullMarks,
            });
          }}
        >
          {SUBJECT_PART_PATTERNS.map((pt) => (
            <option key={pt.label} value={JSON.stringify(pt.components)}>{patternLabel(pt.label)}</option>
          ))}
          {!SUBJECT_PART_PATTERNS.some(
            (pt) => JSON.stringify(pt.components) === JSON.stringify(subject.components ?? []),
          ) && (
            <option value={JSON.stringify(subject.components ?? [])}>
              {(subject.components ?? []).map((c) => `${trPart(c.name, lang)} ${fmtNum(c.max, lang)}`).join(' + ')} ({bi('as set', 'নির্ধারিত', lang)})
            </option>
          )}
        </select>

        {(subject.components ?? []).length > 0 && (
          <div style={{ marginTop: 8 }}>
            {(subject.components ?? []).map((c, i) => (
              <div key={c.name} style={{
                display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6,
              }}>
                <strong style={{ flex: '0 1 120px' }}>{trPart(c.name, lang)}</strong>
                <label htmlFor={`cmax-${i}`} style={{ margin: 0 }}>{bi('out of', 'পূর্ণমান', lang)}</label>
                <input
                  id={`cmax-${i}`} type="number" style={{ flex: '0 1 90px' }} value={c.max}
                  onChange={(e) => {
                    const components = (subject.components ?? []).map(
                      (x, j) => (j === i ? { ...x, max: Number(e.target.value) } : x),
                    );
                    setSubject({
                      ...subject,
                      components,
                      fullMarks: components.reduce((t, x) => t + x.max, 0),
                    });
                  }} />
                <label htmlFor={`cpass-${i}`} style={{ margin: 0 }}>{bi('pass at', 'পাস নম্বর', lang)}</label>
                <input
                  id={`cpass-${i}`} type="number" style={{ flex: '0 1 90px' }} value={c.pass}
                  onChange={(e) => setSubject({
                    ...subject,
                    components: (subject.components ?? []).map(
                      (x, j) => (j === i ? { ...x, pass: Number(e.target.value) } : x),
                    ),
                  })} />
              </div>
            ))}
            <p style={{ color: 'var(--muted)', fontSize: 13, margin: '4px 0 0' }}>
              {bi(
                `Full marks follow the parts: ${subject.fullMarks} in total. A part below its own pass mark fails the whole subject, however high the total comes to.`,
                `অংশগুলোর যোগফল অনুযায়ী মোট পূর্ণমান: ${fmtNum(subject.fullMarks, lang)}। কোনো একটি অংশে পাস নম্বরের নিচে পেলে মোট নম্বর যতই হোক পুরো বিষয়ে অকৃতকার্য হবে।`,
                lang,
              )}
            </p>
          </div>
        )}

        <label htmlFor="cg" style={{ marginTop: 12 }}>{bi('Graded together with', 'যুক্ত গ্রেড ট্যাগ', lang)}</label>
        <input
          id="cg" placeholder="BAN" value={subject.combineGroup ?? ''}
          onChange={(e) => setSubject({ ...subject, combineGroup: e.target.value })} />
        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
          {bi(
            'Papers given the same tag become ONE subject on the marksheet — put BAN on both Bangla papers and they are graded as a single subject out of 200, the way the board counts them. Leave it empty for a paper that stands on its own.',
            'একই ট্যাগ দিলে দুটি পত্র মিলে নম্বরপত্রে একটি বিষয় হিসেবে গণ্য হয় — যেমন বাংলার উভয় পত্রে BAN দিলে বোর্ডের নিয়মে ২০০ নম্বরে একত্রে গ্রেড হবে। আলাদা বিষয়ের জন্য খালি রাখুন।',
            lang,
          )}
        </p>

        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={subject.isOptional}
                 onChange={(e) => setSubject({ ...subject, isOptional: e.target.checked })} />
          {tr('Optional (4th subject)', lang)}
        </label>
        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
          {bi(
            'An optional subject only ever helps: points above 2.00 are added to the total, it is not counted in the average, and failing it does not fail the student.',
            'ঐচ্ছিক (৪র্থ) বিষয় শুধু ফলাফল বাড়াতে সাহায্য করে: ২.০০-এর উপরের পয়েন্ট মোট পয়েন্টে যোগ হয়, গড়ে ধরা হয় না এবং এতে ফেল করলেও শিক্ষার্থী ফেল করে না।',
            lang,
          )}
        </p>

        <button onClick={doSaveSubject} disabled={busy}>
          {subject.subjectId ? tr('Save subject', lang) : tr('Add subject', lang)}
        </button>
        {subject.subjectId && (
          <button className="link" style={{ marginLeft: 14 }}
                  onClick={() => setSubject({ ...blankSubject })}>{tr('Cancel', lang)}</button>
        )}
      </div>
    </div>
  );
}
