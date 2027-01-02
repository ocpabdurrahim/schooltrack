import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { type SchoolClass, formatClassLabel, listClasses } from '../data/attendance';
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
  saveMarks,
  sitsSubject,
  subjectsForClass,
} from '../data/exams';
import { type StudentDetail, findStudents } from '../data/people';
import {
  examEntryLockReason,
  examLockMessage,
  partsAndTotal,
} from '../data/markentry';
import { getIntegrations, saveIntegrations } from '../data/integrations';
import { listModels, modelsToTry, rankVisionModels, readSheets } from '../data/gemini';
import { type SheetShot, fileToSheetShot, sheetSizeLabel } from '../data/sheetphoto';
import { bi, fmtNum, studentDisplayName, subjectDisplayName, tr, trClassName, trExamName, trPart, useLang } from '../i18n';
import {
  type Chosen,
  type ScanRead,
  checkScan,
  matchComponent,
} from '../data/scanmarks';

/**
 * Reading a photographed mark sheet into the grid.
 *
 * The flow is deliberately four separate steps with a person at the end of
 * each: say what the sheet IS, photograph it, read it, then look at what was
 * read before any of it is saved. Nothing here writes until the Save button,
 * and that button uses the same saveMarks() the typed grid has always used.
 *
 * What is NOT done here: believing the reader. Every row is checked against
 * the subject's own parts and against the total the teacher wrote, and rows
 * that do not survive are shown with their problem and left out of the save.
 * See scanmarks.ts, which is where all of that lives and is tested.
 */
export default function ScanMarks() {
  const lang = useLang();
  const trClassLabel = (lbl: string) => {
    const idx = lbl.indexOf(' - ');
    return idx > -1 ? `${trClassName(lbl.slice(0, idx), lang)} - ${lbl.slice(idx + 3)}` : trClassName(lbl, lang);
  };
  const { access } = useAuth();
  const [exams, setExams] = useState<Exam[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);

  const [examId, setExamId] = useState('');
  const [activeSession, setActiveSession] = useState(currentYear());
  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');

  const [students, setStudents] = useState<StudentDetail[]>([]);
  const [shots, setShots] = useState<SheetShot[]>([]);
  const [read, setRead] = useState<ScanRead | null>(null);

  const [busy, setBusy] = useState(true);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState('');
  // Say it out loud too: a teacher entering marks is looking at the script,
  // not at the screen, so a red box alone can go unread for several entries.
  useErrorSound(problem);
  const [note, setNote] = useState('');
  const [hasKey, setHasKey] = useState<boolean | null>(null);

  useEffect(() => {
    Promise.all([
      listExams(), listSubjects(), listClasses(), getIntegrations(), getSettings().catch(() => null),
    ])
      .then(([e, s, c, keys, settings]) => {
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
        setHasKey(keys.geminiApiKey !== '');
      })
      .catch(() => setProblem(bi('Could not load the exams and sections.', 'পরীক্ষা ও শাখার তালিকা লোড করা যায়নি।', lang)))
      .finally(() => setBusy(false));
  }, []);

  const exam = exams.find((e) => e.examId === examId);
  const lockReason = examEntryLockReason(exam, activeSession);
  const lockMessage = examLockMessage(exam, activeSession);
  const section = classes.find((c) => c.classId === classId);
  const className = students[0]?.className ?? section?.className ?? '';
  // The RULE is the control (teachesPaper in firestore.rules); these lines
  // only spare a teacher from being offered a paper that would be refused.
  const myClasses = classesFor(access, classes);
  const noPapers = access.kind === 'staff'
    && (access.role === 'TEACHER' || access.role === 'CLASS_TEACHER')
    && !myClasses.length;
  const classSubjects = subjectsFor(
    access,
    classId,
    className ? subjectsForClass(subjects, className) : subjects,
  );
  const subject = classSubjects.find((s) => s.subjectId === subjectId);

  const sitters = useMemo(
    () => (subject ? students.filter((s) => sitsSubject(subject, s)) : students),
    [students, subject],
  );

  useEffect(() => {
    if (!classId) return;
    let live = true;
    setBusy(true);
    findStudents(classId, '')
      .then((roll) => { if (live) { setStudents(roll); setProblem(''); } })
      .catch(() => { if (live) setProblem(bi('Could not read the section.', 'শাখার তালিকা পড়া যায়নি।', lang)); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [classId]);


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

  useEffect(() => {
    if (!classSubjects.length) { setSubjectId(''); return; }
    if (!classSubjects.some((s) => s.subjectId === subjectId)) {
      setSubjectId(classSubjects[0].subjectId);
    }
    // classId matters now: the subjects offered depend on which section it is,
    // because a teacher's papers are per section.
  }, [className, classId, subjects]);

  // A change of what the sheet is supposed to be invalidates the reading of
  // it: the header check is against these three, and a stale pass would be
  // the most dangerous thing on the page.
  useEffect(() => { setRead(null); setNote(''); }, [examId, classId, subjectId]);

  const components = subject?.components ?? [];

  const chosen: Chosen | null = subject && section
    ? {
      sectionName: section.displayName ?? formatClassLabel(section.className, section.section),
      className: section.className,
      subjectName: subject.subjectName,
      examName: exam?.examName ?? '',
      fullMarks: subject.fullMarks,
      components,
    }
    : null;

  const checked = useMemo(
    () => (read && chosen
      ? checkScan(read, sitters.map((s) => ({
        studentId: s.studentId, rollNo: s.rollNo, fullName: s.fullName,
      })), chosen)
      : null),
    [read, sitters, chosen],
  );

  const stopped = checked?.findings.some((f) => f.level === 'STOP') ?? false;

  async function addPhotos(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length) return;
    setProblem(''); setNote('');
    try {
      const added = await Promise.all(files.map(fileToSheetShot));
      setShots((was) => [...was, ...added]);
      setRead(null);
    } catch (err) {
      setProblem(err instanceof Error ? tr(err.message, lang) : bi('That photograph could not be read.', 'ছবিটি পড়া যায়নি।', lang));
    }
  }

  /** Works out which model to spend the key on, once, and remembers it. */
  /**
   * Which models to try, best first.
   *
   * More than one, because the best model on an account is also the busiest:
   * a sheet should step around "experiencing high demand" rather than ask the
   * teacher to come back later.
   */
  async function modelsFor(apiKey: string, stored: string, list: string[]): Promise<string[]> {
    const remembered = modelsToTry(stored, list);
    // One model and no runners-up is what a key saved before fallbacks looks
    // like. Rather than make somebody go and re-save it, the list is filled in
    // here, once — the cost is a single extra call the first time.
    if (remembered.length > 1) return remembered;
    const ranked = rankVisionModels(await listModels(apiKey));
    if (!ranked.length) {
      throw new Error(bi('This key has no model on it that can read a picture.', 'এই কী-তে ছবি পড়তে পারে এমন কোনো মডেল নেই।', lang));
    }
    // A teacher may not write here; that is fine, it is only a cache.
    saveIntegrations({ geminiModel: stored || ranked[0], geminiModels: ranked }).catch(() => {});
    // The model already shown on Setup stays first; the rest are the fallbacks.
    return modelsToTry(stored, ranked);
  }

  async function readIt() {
    if (!chosen || shots.length === 0) return;
    setReading(true); setProblem(''); setNote('');
    try {
      const keys = await getIntegrations();
      if (!keys.geminiApiKey) {
        setHasKey(false);
        throw new Error(bi('No Gemini key is set up yet.', 'এখনো কোনো Gemini কী সেট করা হয়নি।', lang));
      }
      const models = await modelsFor(keys.geminiApiKey, keys.geminiModel, keys.geminiModels);
      const got = await readSheets(
        keys.geminiApiKey, models, shots.map((s) => ({ mimeType: s.mimeType, base64: s.base64 })),
        components.map((c) => c.name),
      );
      setRead(got);
      if (got.rows.length === 0) {
        setProblem(bi('Nothing written was found on that photograph.', 'ছবিটিতে লেখা কিছু পাওয়া যায়নি।', lang));
      }
    } catch (err) {
      setProblem(err instanceof Error ? tr(err.message, lang) : bi('That sheet could not be read.', 'নম্বরপত্রটি পড়া যায়নি।', lang));
    }
    setReading(false);
  }

  /** A correction on screen goes back into what was read, and is re-checked. */
  function setCell(index: number, column: string, text: string) {
    setRead((prev) => {
      if (!prev) return prev;
      const value = text.trim() === '' ? null : Number(text);
      if (value !== null && !Number.isFinite(value)) return prev;
      return {
        ...prev,
        rows: prev.rows.map((r, i) => {
          if (i !== index) return r;
          const values: Record<string, number | null> = {};
          // Whatever column used to stand for this one is dropped, so a "Prac"
          // read off the paper cannot sit beside the PRACTICAL just corrected.
          for (const [k, v] of Object.entries(r.values)) {
            const same = column === 'Total'
              ? k.trim().toUpperCase() === 'TOTAL'
              : matchComponent(k, components)?.name === column;
            if (!same) values[k] = v;
          }
          values[column] = value;
          return { ...r, values };
        }),
      };
    });
  }

  function setRoll(index: number, text: string) {
    setRead((prev) => prev && {
      ...prev,
      rows: prev.rows.map((r, i) => (i === index
        ? { ...r, roll: text.trim() === '' ? null : Number(text) }
        : r)),
    });
  }

  async function save() {
    if (!checked || !subject || !exam) return;
    if (lockMessage) {
      setProblem(lockMessage);
      return;
    }
    if (!canEnterMarks(access, classId, subject.subjectId)) {
      setProblem(bi('That paper is not yours to enter. Ask an administrator to add it to your papers.', 'এই পত্রের নম্বর দেওয়ার দায়িত্ব আপনার নয়। অ্যাডমিনকে আপনার পত্রের তালিকায় এটি যোগ করতে বলুন।', lang));
      return;
    }
    const ready = checked.rows.filter((r) => r.problem === '' && r.studentId !== null);
    if (!ready.length) return;

    setBusy(true); setProblem(''); setNote('');
    try {
      // ONLY the rows that were read and survived. A student who is not on
      // this sheet is not touched at all — their marks may already be in from
      // another sheet, and a blank here does not mean they got nothing.
      const rows: ResultRow[] = ready.map((r) => {
        const s = sitters.find((x) => x.studentId === r.studentId)!;
        const { parts, marks } = partsAndTotal(subject, {
          marks: r.marks, parts: r.parts, absent: false,
        });
        return {
          examId, studentId: s.studentId, subjectId: subject.subjectId,
          subjectName: subject.subjectName,
          marks, parts, absent: false,
          classId, rollNo: s.rollNo,
          fullMarks: subject.fullMarks,
          isOptional: subject.isOptional,
        };
      });
      await saveMarks(rows);
      setNote(bi(`${rows.length} mark${rows.length === 1 ? '' : 's'} saved from the sheet.`, `নম্বরপত্র থেকে ${fmtNum(rows.length, lang)}টি নম্বর সংরক্ষিত হয়েছে।`, lang));
      setRead(null);
      setShots([]);
    } catch {
      setProblem(bi('That save was refused. Only a teacher or the head may enter marks.', 'সংরক্ষণের অনুমতি দেওয়া হয়নি। শুধু শিক্ষক বা প্রধান শিক্ষক নম্বর এন্ট্রি করতে পারেন।', lang));
    }
    setBusy(false);
  }

  const ready = checked?.rows.filter((r) => r.problem === '' && r.studentId !== null).length ?? 0;

  return (
    <div className="wrap">
      <div className="card">
        <h1>{tr('Scan a mark sheet', lang)}</h1>
        {!busy && exams.length === 0 && (
          <p className="callout" style={{ marginTop: 0 }}>
            {bi(
              'Every exam is published, so there is nothing to enter marks for. Published exams no longer appear here; an administrator can unpublish one on the Results page if marks must change.',
              'সব পরীক্ষার ফলাফল প্রকাশিত, তাই নম্বর এন্ট্রির কিছু নেই। প্রকাশিত পরীক্ষা এখানে আর দেখানো হয় না; নম্বর বদলাতে হলে অ্যাডমিন ফলাফল পাতা থেকে প্রকাশনা তুলে নিতে পারেন।',
              lang,
            )}
          </p>
        )}
        <p className="muted">
          {bi('Photograph the filled-in sheet and the marks are read off it. Nothing is saved until you have looked at what was read.', 'পূরণকৃত নম্বরপত্রের ছবি তুলুন, তা থেকে নম্বর পড়া হবে। যা পড়া হয়েছে তা আপনি দেখে নেওয়ার আগে কিছুই সংরক্ষিত হবে না।', lang)}
        </p>

        {hasKey === false && (
          <p className="warn">
            {bi('No Gemini key has been set up yet, so nothing can be read. An admin can paste one in on ', 'এখনো কোনো Gemini কী সেট করা হয়নি, তাই কিছুই পড়া যাবে না। অ্যাডমিন ', lang)}<Link to="/setup">{tr('Setup', lang)}</Link>{bi('.', ' পেজে একটি কী বসাতে পারেন।', lang)}
          </p>
        )}

        {noPapers && (
          <p className="callout bad">
            <strong>{bi('No papers have been given to you yet.', 'আপনাকে এখনো কোনো পত্র দেওয়া হয়নি।', lang)}</strong>{' '}
            {bi('Marks are entered one paper at a time, and an administrator decides which are yours on “Who can sign in”. Attendance and student lookup work as usual meanwhile.', 'নম্বর একবারে একটি পত্র করে এন্ট্রি করা হয়, এবং কোন পত্র আপনার তা অ্যাডমিন “ব্যবহারকারী ও অ্যাক্সেস” থেকে নির্ধারণ করেন। এর মধ্যে হাজিরা ও শিক্ষার্থী খোঁজা যথারীতি চলবে।', lang)}
          </p>
        )}

        <div className="row3">
          <label>
            {tr('Exam', lang)}
            <select value={examId} onChange={(e) => setExamId(e.target.value)}>
              {exams.map((e) => {
                const lock = examEntryLockReason(e, activeSession);
                const suffix = lock === 'published'
                  ? bi(' (published)', ' (প্রকাশিত)', lang)
                  : lock === 'past_session'
                    ? bi(' (past session)', ' (পূর্ববর্তী শিক্ষাবর্ষ)', lang)
                    : '';
                return (
                  <option key={e.examId} value={e.examId}>
                    {trExamName(e.examName, lang)} {fmtNum(e.examYear, lang)}{suffix}
                  </option>
                );
              })}
            </select>
          </label>
          <label>
            {tr('Section', lang)}
            <select value={classId} onChange={(e) => setClassId(e.target.value)}>
              {myClasses.map((c) => (
                <option key={c.classId} value={c.classId}>
                  {trClassLabel(c.displayName ?? formatClassLabel(c.className, c.section))}
                </option>
              ))}
            </select>
          </label>
          <label>
            {tr('Subject', lang)}
            <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
              {classSubjects.map((s) => (
                <option key={s.subjectId} value={s.subjectId}>
                  {subjectDisplayName(s, lang)}{s.isOptional ? bi(' (4th)', ' (৪র্থ)', lang) : ''}
                </option>
              ))}
            </select>
          </label>
        </div>

        <p className="muted small">
          {subject && (components.length
            ? bi(
                `${subject.subjectName} is marked ${components.map((c) => `${c.name} out of ${c.max}`).join(' + ')}.`,
                `${subjectDisplayName(subject, lang)} বিষয়ে ${components.map((c) => `${trPart(c.name, lang)} ${fmtNum(c.max, lang)} নম্বরের`).join(' + ')}।`,
                lang,
              )
            : bi(
                `${subject.subjectName} is marked as one mark out of ${subject.fullMarks}.`,
                `${subjectDisplayName(subject, lang)} বিষয়ে একক নম্বর ${fmtNum(subject.fullMarks, lang)}-এর মধ্যে।`,
                lang,
              ))}
          {' '}{bi(`${sitters.length} student${sitters.length === 1 ? '' : 's'} sit it.`, `${fmtNum(sitters.length, lang)} জন শিক্ষার্থী এতে অংশ নেয়।`, lang)}
        </p>
        {lockMessage && <div className="err">{tr(lockMessage, lang)}</div>}
      </div>

      {!lockReason && (
      <div className="card">
        <h2>{bi('The photograph', 'ছবি', lang)}</h2>
        <p className="muted small">
          {bi('One picture of the whole sheet, taken square on in good light. If the sheet runs to more than one page, add them all before reading — they are read together.', 'ভালো আলোতে সোজাসুজি তোলা পুরো নম্বরপত্রের একটি ছবি। নম্বরপত্র এক পৃষ্ঠার বেশি হলে পড়ার আগে সব পৃষ্ঠা যোগ করুন — সব একসাথে পড়া হবে।', lang)}
        </p>

        {/*
          Two ways in, because one input cannot be both. `capture` sends a
          phone straight to its camera and takes the gallery away with it, so
          on its own it refuses a sheet photographed ten minutes ago. It is
          also ignored on a desktop, where the second button is the only one
          that means anything.
        */}
        <div className="btn-row">
          <label className="btn">
            {bi('Take a photograph', 'ছবি তুলুন', lang)}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={addPhotos}
              style={{ display: 'none' }}
            />
          </label>
          <label className="btn ghost">
            {bi('Choose a photograph', 'ছবি বেছে নিন', lang)}
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={addPhotos}
              style={{ display: 'none' }}
            />
          </label>
        </div>

        {shots.length > 0 && (
          <div className="shots">
            {shots.map((s, i) => (
              <figure key={i} className="shot">
                <img src={s.preview} alt={bi(`Sheet ${i + 1}`, `নম্বরপত্র ${fmtNum(i + 1, lang)}`, lang)} />
                <figcaption>
                  {fmtNum(s.width, lang)}×{fmtNum(s.height, lang)} · {tr(sheetSizeLabel(s.base64), lang)}
                  <button
                    type="button"
                    className="link"
                    onClick={() => { setShots((w) => w.filter((_, j) => j !== i)); setRead(null); }}
                  >
                    {tr('remove', lang)}
                  </button>
                </figcaption>
              </figure>
            ))}
          </div>
        )}

        <div className="actions">
          <button
            type="button"
            onClick={readIt}
            disabled={reading || busy || shots.length === 0 || !chosen || hasKey === false}
          >
            {reading ? bi('Reading…', 'পড়া হচ্ছে…', lang) : bi(`Read ${shots.length || ''} sheet${shots.length === 1 ? '' : 's'}`, `${shots.length ? fmtNum(shots.length, lang) : ''}টি নম্বরপত্র পড়ুন`, lang)}
          </button>
        </div>

        {problem && <p className="bad">{tr(problem, lang)}</p>}
        {note && <p className="good">{tr(note, lang)}</p>}
      </div>
      )}

      {!lockReason && checked && (
        <div className="card">
          <h2>{bi('What was read', 'যা পড়া হয়েছে', lang)}</h2>

          {checked.findings.map((f, i) => (
            <p key={i} className={f.level === 'STOP' ? 'bad' : 'warn'}>
              {f.level === 'STOP' ? bi('Stop: ', 'থামুন: ', lang) : bi('Check: ', 'যাচাই করুন: ', lang)}{tr(f.message, lang)}
            </p>
          ))}

          {read && (
            <p className="muted small">
              {bi(
                `The sheet reads: ${read.header.exam || '—'} ${read.header.year}, class ${read.header.className || '—'}, ${read.header.subject || '—'}.`,
                `নম্বরপত্রে লেখা আছে: ${read.header.exam ? trExamName(read.header.exam, lang) : '—'} ${fmtNum(read.header.year, lang)}, শ্রেণি ${read.header.className ? trClassName(read.header.className, lang) : '—'}, ${read.header.subject ? subjectDisplayName(read.header.subject, lang) : '—'}।`,
                lang,
              )}
            </p>
          )}

          <p className="muted small">
            {bi(
              `${checked.rows.length} row${checked.rows.length === 1 ? '' : 's'} had something written on them. ${ready} will be saved${checked.held > 0 ? `, ${checked.held} held back below` : ''}. A total is only a check — what gets stored is the parts.`,
              `${fmtNum(checked.rows.length, lang)}টি সারিতে কিছু লেখা ছিল। ${fmtNum(ready, lang)}টি সংরক্ষিত হবে${checked.held > 0 ? `, ${fmtNum(checked.held, lang)}টি নিচে আটকে রাখা হয়েছে` : ''}। মোট নম্বর শুধু যাচাইয়ের জন্য — সংরক্ষিত হয় অংশভিত্তিক নম্বর।`,
              lang,
            )}
          </p>

          <div style={{ overflowX: 'auto' }}>
            <table className="scan">
              <thead>
                <tr>
                  <th>{tr('Roll', lang)}</th>
                  <th>{tr('Student', lang)}</th>
                  {components.map((c) => <th key={c.name}>{trPart(c.name, lang)}<span className="of"> /{fmtNum(c.max, lang)}</span></th>)}
                  {components.length === 0 && <th>{tr('Mark', lang)}</th>}
                  <th>{bi('Total written', 'লিখিত মোট', lang)}</th>
                  <th>{bi('Adds up to', 'যোগফল', lang)}</th>
                  <th>{bi('Problem', 'সমস্যা', lang)}</th>
                </tr>
              </thead>
              <tbody>
                {checked.rows.map((r) => (
                  <tr key={r.index} className={r.problem ? 'held' : ''}>
                    <td>
                      <input
                        inputMode="numeric"
                        className="tiny"
                        value={r.rollNo ?? ''}
                        onChange={(e) => setRoll(r.index, e.target.value)}
                      />
                    </td>
                    <td>{r.studentName ? studentDisplayName(r.studentName, lang) : <span className="muted">—</span>}</td>
                    {components.map((c) => (
                      <td key={c.name}>
                        <input
                          inputMode="decimal"
                          className="tiny"
                          value={r.parts[c.name] ?? ''}
                          onChange={(e) => setCell(r.index, c.name, e.target.value)}
                        />
                      </td>
                    ))}
                    {components.length === 0 && (
                      <td>
                        <input
                          inputMode="decimal"
                          className="tiny"
                          value={r.marks}
                          onChange={(e) => setCell(r.index, 'Total', e.target.value)}
                        />
                      </td>
                    )}
                    <td>
                      <input
                        inputMode="decimal"
                        className="tiny"
                        value={r.written ?? ''}
                        onChange={(e) => setCell(r.index, 'Total', e.target.value)}
                      />
                    </td>
                    <td className={r.written !== null && r.computed !== r.written ? 'bad' : ''}>
                      {fmtNum(r.computed, lang)}
                    </td>
                    <td className="small">
                      {r.problem ? <span className="bad">{tr(r.problem, lang)}</span> : null}
                      {!r.problem && r.note ? <span className="muted">{tr(r.note, lang)}</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="actions">
            <button type="button" onClick={save} disabled={busy || stopped || ready === 0}>
              {stopped
                ? bi('Cannot save this sheet', 'এই নম্বরপত্র সংরক্ষণ করা যাবে না', lang)
                : bi(`Save ${ready} mark${ready === 1 ? '' : 's'}`, `${fmtNum(ready, lang)}টি নম্বর সংরক্ষণ করুন`, lang)}
            </button>
            <Link className="btn ghost" to="/marks">{bi('Type them in instead', 'বরং টাইপ করে দিন', lang)}</Link>
          </div>
          {exam?.published && (
            <p className="warn">
              {bi('That exam is published. Unpublish it before a mark can be changed.', 'ওই পরীক্ষার ফলাফল প্রকাশিত। নম্বর বদলানোর আগে প্রকাশনা তুলে নিন।', lang)}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
