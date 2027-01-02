import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  type ClassRow, type SchoolSettings, getSettings, listAllClasses, saveStudentEdits,
} from '../data/admin';
import {
  type Choices, type Plan, type RowFilter,
  COLUMNS, COLUMN_KEYS, cellsFor, countOf, describe, fillMissingBanglaCells, isNarrowed, mergePlans, mergeView,
  optionsFor, parseRolls, pickedColumns, planFor, rowsKept, shownColumns, storeColumns,
  valuesIn, viewOf,
} from '../data/bulkedit';
import { type Subject, listSubjects } from '../data/exams';
import type { Cells } from '../data/gridedit';
import { type StudentDetail, findStudents } from '../data/people';
import { normalStudentStatus } from '../data/studentstatus';
import { bi, fmtNum, studentDisplayName, subjectDisplayName, transliterateNameToBn, tr, trClassName, useLang } from '../i18n';
import SheetGrid, { type Column } from '../components/SheetGrid';

const BULK_COL_LABEL_BN: Record<string, string> = {
  roll: 'রোল',
  name: 'নাম',
  'bangla name': 'বাংলা নাম',
  "father's name": 'পিতার নাম',
  "mother's name": 'মাতার নাম',
  mobile: 'মোবাইল',
  'date of birth': 'জন্ম তারিখ',
  'admission date': 'ভর্তির তারিখ',
  'reg no': 'রেজি. নং',
  group: 'বিভাগ',
  religion: 'ধর্ম',
  sex: 'লিঙ্গ',
  blood: 'রক্তের গ্রুপ',
  category: 'ক্যাটাগরি',
  status: 'অবস্থা',
  '4th subject': '৪র্থ বিষয়',
  session: 'শিক্ষাবর্ষ',
};

const BULK_COL_HINT_BN: Record<string, string> = {
  roll: 'শাখার মধ্যে অনন্য রোল নম্বর',
  name: 'ইংরেজিতে পূর্ণ নাম',
  "father's name": 'পিতার পূর্ণ নাম',
  "mother's name": 'মাতার পূর্ণ নাম',
  mobile: 'অভিভাবকের মোবাইল নম্বর',
  'reg no': 'বোর্ড রেজিস্ট্রেশন নম্বর',
  religion: 'ইসলাম, হিন্দু, খ্রিস্টান, বৌদ্ধ বা অন্যান্য',
  sex: 'ছাত্র বা ছাত্রী',
  blood: 'রক্তের গ্রুপ, যেমন B+',
  'bangla name': 'বাংলা বানান — খালি রাখলে ইংরেজি থেকে স্বয়ংক্রিয়ভাবে রূপান্তরিত হবে',
  'date of birth': '০৫/০৩/২০১২ মানে ৫ মার্চ হিসেবে পড়া হয়',
  'admission date': 'ভর্তির মাস থেকে মাসিক বেতন হিসাব হয়',
  group: 'বিজ্ঞান, মানবিক, ব্যবসায় শিক্ষা',
  category: 'সাধারণ, বৃত্তিপ্রাপ্ত, দাতা পরিবার, অর্ধবেতন — খালি মানে সাধারণ',
  status: 'নিয়মিত, অনিয়মিত, অপেক্ষমাণ, টিসি — শুধু নিয়মিত শিক্ষার্থীদের ফি হিসাব হয়',
  '4th subject': 'বিষয় কোড বা নাম — খালি মানে নির্ধারিত নয়',
  session: 'শিক্ষাবর্ষ, যেমন ২০২৬',
};

// Option values PHRASES does not cover yet; tr() would leave them in English.
const VALUE_BN: Record<string, string> = {
  General: 'সাধারণ',
  Christian: 'খ্রিস্টান',
  Buddhist: 'বৌদ্ধ',
};

/**
 * Editing a whole section's records at once.
 *
 * The office's own register is a sheet of paper with a row per child, and
 * this is that sheet with the database's values already in it. Pick the
 * class and the section; what comes up is what is stored; typing over a box
 * changes it; Save writes only the rows that actually differ.
 *
 * TWO KINDS OF NARROWING, and they are not the same thing. The class and the
 * section decide what is READ out of the database. Everything else -- the
 * rolls, the group, the religion, the sex, the fee privilege, the search box,
 * and which columns are drawn -- only decides what is SHOWN of what was read.
 * That is why changing a filter costs nothing and keeps whatever has been
 * typed, while changing the class starts again.
 *
 * WHY THE WHOLE SECTION IS HELD. `loaded` and `cells` always hold every
 * student that was read, not the ones on screen. Three things depend on it:
 * the roll check can see a clash with a child the filter is hiding, a filter
 * can be widened again without a trip to the database, and an edit typed into
 * a row does not evaporate when a filter later hides it -- it stays in the
 * change list below, under that child's name.
 *
 * WHY NOT A PASTED LIST. There was a page here once that took a spreadsheet
 * and matched it against the roll (`git show bdd4740`). It worked, and it was
 * useless: the records were already complete, so it could only ever answer
 * "0 students to update". The lesson is in the shape of this page — there is
 * nothing to match, because the records themselves are the form.
 *
 * WHAT IT WILL NOT DO. It does not move a child between sections (that is
 * promotion, which renumbers the whole class on merit) and it does not mark
 * one as left (that is the edit form, where it is one decision with its own
 * wording and a warning). Both are real changes to a child's standing rather
 * than corrections to their details, and neither belongs in a grid where it
 * could be done to forty children by a stray paste.
 */
export default function StudentsBulk() {
  const lang = useLang();
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [settings, setSettings] = useState<SchoolSettings | null>(null);

  const [className, setClassName] = useState('');
  /** One section, or '' for every section of the class. */
  const [classId, setClassId] = useState('');

  /** Every student READ, in order. Each edit is carried on these records'
   *  studentIds, so what is saved cannot drift onto the wrong child. */
  const [loaded, setLoaded] = useState<StudentDetail[]>([]);
  /** One FULL-WIDTH row per loaded student, in the same order — never only
   *  the columns on screen. See mergeView. */
  const [cells, setCells] = useState<Cells>([]);

  // What is shown of what was loaded. None of this reads the database again.
  const [rolls, setRolls] = useState('');
  const [text, setText] = useState('');
  const [group, setGroup] = useState('');
  const [religion, setReligion] = useState('');
  const [gender, setGender] = useState('');
  const [privilege, setPrivilege] = useState('');
  const [studentStatus, setStudentStatus] = useState('');
  const [includeLeft, setIncludeLeft] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(pickedColumns);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    listAllClasses().then(setClasses).catch(() => setProblem(bi('Could not read the class list.', 'শ্রেণি তালিকা পড়া যায়নি।', lang)));
    // The 4th subject column accepts only papers this class is really
    // offered, so the subject list is not decoration -- see Choices.
    listSubjects().then(setSubjects).catch(() => {});
    getSettings().then(setSettings).catch(() => {});
  }, [lang]);

  const live = useMemo(() => classes.filter((c) => c.active !== false), [classes]);
  const classNames = useMemo(
    () => [...new Set(live.map((c) => c.className))],
    [live],
  );
  const sections = useMemo(
    () => live.filter((c) => c.className === className),
    [live, className],
  );

  // One class's sections, picked for them when there is only one: a school
  // with a single section per class should not have to answer twice.
  useEffect(() => {
    if (sections.length === 1) setClassId(sections[0].classId);
    else if (!sections.some((c) => c.classId === classId)) setClassId('');
  }, [sections, classId]);

  // Memoised, both of them: a fresh Set and a fresh filter object on every
  // render would re-run the row filter on every keystroke anywhere on the
  // page, which with a whole class in hand is the slow kind of correct.
  const { wanted, problem: rollProblem } = useMemo(() => parseRolls(rolls), [rolls]);

  /** The optional (4th) papers offered to the class on screen. */
  const choices: Choices = useMemo(() => ({
    // Whole subjects: whether a particular child may take one depends on
    // their group, which only the subject itself knows. See Choices.
    optionals: subjects.filter(
      (s) => s.isOptional && (s.classNames ?? []).includes(className),
    ),
  }), [subjects, className]);

  /** Everything typed is thrown away when the class or section changes:
   *  holding edits across that is how one class's corrections end up looked
   *  at against another class's roll. Filters do NOT do this. */
  function freshStart() {
    setLoaded([]);
    setCells([]);
    setNote('');
  }

  useEffect(freshStart, [className, classId]);

  async function load() {
    if (!className) return;
    const targets = classId ? sections.filter((c) => c.classId === classId) : sections;
    if (targets.length === 0) return;

    setLoading(true);
    setProblem('');
    setNote('');
    try {
      // THE WHOLE SECTION, every time, whatever the filters say: the roll
      // check needs the students it is not showing. See planFor.
      const lots = await Promise.all(targets.map((c) => findStudents(c.classId, '', includeLeft)));
      const all = lots.flat();
      const { cells: prefilled } = fillMissingBanglaCells(cellsFor(all), all, transliterateNameToBn);
      setLoaded(all);
      setCells(prefilled);
      if (all.length === 0) {
        setProblem(targets.length > 1
          ? bi('There are no students in this class yet.', 'এই শ্রেণিতে এখনো কোনো শিক্ষার্থী নেই।', lang)
          : bi('There are no students in this section yet.', 'এই শাখায় এখনো কোনো শিক্ষার্থী নেই।', lang));
      }
    } catch {
      setProblem(bi('Could not read the students.', 'শিক্ষার্থীদের তথ্য পড়া যায়নি।', lang));
    } finally {
      setLoading(false);
    }
  }

  const filter = useMemo<RowFilter>(
    () => ({ group, religion, gender, privilege, studentStatus, text, rolls: wanted }),
    [group, religion, gender, privilege, studentStatus, text, wanted],
  );
  const rows = useMemo(() => rowsKept(loaded, filter), [loaded, filter]);
  const onScreen = useMemo(() => shownColumns(picked), [picked]);
  const view = useMemo(() => viewOf(cells, onScreen, rows), [cells, onScreen, rows]);

  /**
   * Every loaded row read against its own record, a section at a time.
   *
   * ALL of them, not only the rows on screen: a box typed in and then hidden
   * by a filter is still a change somebody made, and dropping it here would
   * leave it on screen in no list at all and then not be saved.
   */
  const plan: Plan = useMemo(() => {
    if (loaded.length === 0) return { edits: [], problems: [] };
    const ids = [...new Set(loaded.map((s) => s.classId))];
    return mergePlans(ids.map((id) => {
      const mine = loaded.map((_, i) => i).filter((i) => loaded[i].classId === id);
      const students = mine.map((i) => loaded[i]);
      return {
        label: ids.length > 1
          ? live.find((c) => c.classId === id)?.displayName ?? ''
          : undefined,
        plan: planFor(
          students,
          mine.map((i) => cells[i] ?? []),
          students
            .filter((s) => s.status !== 'I')
            .map((s) => ({
              studentId: s.studentId, rollNo: s.rollNo, fullName: s.fullName,
            })),
          choices,
        ),
      };
    }));
  }, [loaded, cells, choices, live]);

  async function save() {
    if (!plan.edits.length) return;
    setSaving(true);
    setProblem('');
    try {
      // One at a time, in roll order, so that a refusal halfway through
      // leaves a report naming exactly who went in and who did not.
      let done = 0;
      for (const edit of plan.edits) {
        await saveStudentEdits(edit.studentId, edit.changes);
        done += 1;
      }
      // Read back rather than assume: what is on screen afterwards is what
      // the database answered, so a rule that refused something shows up here
      // instead of in a report a month later.
      await load();
      // AFTER the reload, not before: load() clears the note, so a line set
      // first is wiped before anybody reads it -- which looked, on screen,
      // exactly like a save that had not happened.
      setNote(bi(`${countOf(done)} saved.`, `${fmtNum(done, lang)} জন শিক্ষার্থীর তথ্য সংরক্ষিত হয়েছে।`, lang));
    } catch {
      setProblem(bi(
        'Some of the changes were refused. Nothing more was written — load the class again to see where it stopped.',
        'কিছু পরিবর্তন প্রত্যাখ্যাত হয়েছে। আর কিছু সংরক্ষণ করা হয়নি — কোথায় থেমেছে দেখতে শ্রেণিটি আবার লোড করুন।',
        lang,
      ));
    } finally {
      setSaving(false);
    }
  }

  /** Only the columns somebody asked for, in the stored order. The four with
   *  a closed set of answers are lists rather than boxes -- see optionsFor. */
  const columns: Column[] = useMemo(() => onScreen.map(({ column }) => ({
    key: column.key,
    label: lang === 'bn'
      ? (BULK_COL_LABEL_BN[column.key] ?? column.key.replace(/^./, (ch) => ch.toUpperCase()))
      : column.key.replace(/^./, (ch) => ch.toUpperCase()),
    size: column.size,
    hint: lang === 'bn' ? (BULK_COL_HINT_BN[column.key] ?? column.hint) : column.hint,
    options: optionsFor(column, choices),
  })), [onScreen, choices, lang]);

  const showing = (key: string) => onScreen.some(({ column }) => column.key === key);

  /** Tick or untick one column, and remember it for next time. */
  function pick(key: string, on: boolean) {
    const next = new Set(picked);
    if (on) next.add(key); else next.delete(key);
    // The last one cannot be unticked: a grid with no columns is a blank
    // rectangle with a Save button under it. See shownColumns.
    if (next.size === 0) return;
    choose(next);
  }

  function choose(next: Set<string>) {
    setPicked(next);
    storeColumns(next);
  }

  function fillEmptyBanglaNames() {
    if (!picked.has('bangla name')) {
      choose(new Set([...picked, 'bangla name']));
    }
    const res = fillMissingBanglaCells(cells, loaded, transliterateNameToBn);
    setCells(res.cells);
    setNote(res.filled > 0
      ? bi(
          `Pre-filled ${res.filled} Bangla name${res.filled === 1 ? '' : 's'} — edit any issues below and press Save.`,
          `${fmtNum(res.filled, lang)}টি বাংলা নাম স্বয়ংক্রিয়ভাবে পূরণ করা হয়েছে — নিচে কোনো ভুল থাকলে ঠিক করে সংরক্ষণ করুন।`,
          lang,
        )
      : bi(
          'All loaded students already have Bangla names in the grid.',
          'লোড করা সকল শিক্ষার্থীর বাংলা নাম ইতোমধ্যেই ঘরে দেওয়া আছে।',
          lang,
        ));
  }

  function clearFilters() {
    setRolls('');
    setText('');
    setGroup('');
    setReligion('');
    setGender('');
    setPrivilege('');
    setStudentStatus('');
  }

  // A filter is only offered where it would do something. One value in a
  // column filters nothing, and an option that can only answer "no students"
  // looks like a fault rather than a choice.
  const groups = useMemo(() => valuesIn(loaded, 'groupName'), [loaded]);
  const religions = useMemo(() => valuesIn(loaded, 'religion'), [loaded]);
  const sexes = useMemo(() => valuesIn(loaded, 'gender'), [loaded]);
  const privileges = useMemo(() => valuesIn(loaded, 'privilege'), [loaded]);
  const statuses = useMemo(
    () => [...new Set(loaded.map(normalStudentStatus))].sort(),
    [loaded],
  );

  const here = live.find((c) => c.classId === classId);
  const manySections = new Set(loaded.map((s) => s.classId)).size > 1;
  const busy = loading || saving;

  return (
    <div className="wrap">
      <div className="card">
        <h1>{tr('Edit multiple students', lang)}</h1>
        <h2>
          {bi('The records themselves, in a form — type over what is wrong', 'ফর্মে থাকা সংরক্ষিত তথ্য — ভুল অংশটি সরাসরি পরিবর্তন করুন', lang)}
          {settings?.sessionLabel ? bi(` · session ${settings.sessionLabel}`, ` · শিক্ষাবর্ষ ${fmtNum(settings.sessionLabel, lang)}`, lang) : ''}
        </h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 150px' }}>
            <label htmlFor="cls">{tr('Class', lang)}</label>
            <select id="cls" value={className} disabled={busy}
                    onChange={(e) => { setClassName(e.target.value); setClassId(''); }}>
              <option value="">{bi('— pick a class —', '— শ্রেণি নির্বাচন করুন —', lang)}</option>
              {classNames.map((n) => <option key={n} value={n}>{trClassName(n, lang)}</option>)}
            </select>
          </div>

          <div style={{ flex: '1 1 150px' }}>
            <label htmlFor="sec">{tr('Section', lang)}</label>
            <select id="sec" value={classId} disabled={busy || !className}
                    onChange={(e) => setClassId(e.target.value)}>
              <option value="">{className ? bi('All sections', 'সকল শাখা', lang) : '—'}</option>
              {sections.map((c) => (
                <option key={c.classId} value={c.classId}>{c.section}</option>
              ))}
            </select>
          </div>
        </div>

        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
          {lang === 'bn' ? (
            <>
              এই দুটি ঘর থেকে কোন তথ্য <strong>লোড করা হবে</strong> তা নির্ধারিত হয়। নিচের বাকি ফিল্টারগুলো কেবল প্রদর্শিত সারি কমিয়ে দেখায়, ফলে টাইপ করা কোনো তথ্য হারায় না।
            </>
          ) : (
            <>
              These two decide what is <strong>read</strong>. Everything else below
              only narrows what is shown, so it costs nothing and keeps whatever
              you have typed.
            </>
          )}
        </p>

        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10 }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={includeLeft} disabled={busy}
                 onChange={(e) => setIncludeLeft(e.target.checked)} />
          {bi('Include Pending / Left on TC students when loading', 'লোড করার সময় অপেক্ষমাণ / টিসি নিয়ে চলে যাওয়া শিক্ষার্থীদেরও অন্তর্ভুক্ত করুন', lang)}
        </label>

        <button onClick={load} disabled={busy || !className}>
          {loading ? bi('Reading…', 'লোড হচ্ছে…', lang) : bi('Bring up the students', 'শিক্ষার্থীদের তালিকা আনুন', lang)}
        </button>

        {problem && <div className="err">{problem}</div>}
        {note && <div className="callout good">{note}</div>}
      </div>

      {loaded.length > 0 && (
        <div className="card">
          <h2>
            {isNarrowed(filter)
              ? bi(`${countOf(rows.length)} of ${loaded.length}`, `${fmtNum(loaded.length, lang)} জনের মধ্যে ${fmtNum(rows.length, lang)} জন`, lang)
              : bi(countOf(rows.length), `${fmtNum(rows.length, lang)} জন শিক্ষার্থী`, lang)}
            {here ? ` · ${trClassName(here.displayName, lang)}` : ''}
            {!here && className ? bi(` · ${className}, every section`, ` · ${trClassName(className, lang)}, সকল শাখা`, lang) : ''}
          </h2>

          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 130px' }}>
              <label htmlFor="rolls">{bi('Rolls', 'রোল নম্বর', lang)}</label>
              <input id="rolls" value={rolls} disabled={busy} placeholder={bi('all', 'সকল', lang)}
                     onChange={(e) => setRolls(e.target.value)} />
            </div>
            <div style={{ flex: '1 1 150px' }}>
              <label htmlFor="who">{bi('Name, roll or reg no', 'নাম, রোল বা রেজি. নং', lang)}</label>
              <input id="who" value={text} disabled={busy} placeholder={bi('anybody', 'যেকোনো শিক্ষার্থী', lang)}
                     onChange={(e) => setText(e.target.value)} />
            </div>
            {groups.length > 1 && (
              <div style={{ flex: '1 1 130px' }}>
                <label htmlFor="grp">{tr('Group', lang)}</label>
                <select id="grp" value={group} disabled={busy}
                        onChange={(e) => setGroup(e.target.value)}>
                  <option value="">{bi('Any group', 'সকল বিভাগ', lang)}</option>
                  {groups.map((g) => <option key={g} value={g}>{tr(g, lang)}</option>)}
                </select>
              </div>
            )}
            {religions.length > 1 && (
              <div style={{ flex: '1 1 120px' }}>
                <label htmlFor="rel">{tr('Religion', lang)}</label>
                <select id="rel" value={religion} disabled={busy}
                        onChange={(e) => setReligion(e.target.value)}>
                  <option value="">{bi('Any religion', 'সকল ধর্ম', lang)}</option>
                  {religions.map((r) => <option key={r} value={r}>{bi(r, VALUE_BN[r] ?? tr(r, 'bn'), lang)}</option>)}
                </select>
              </div>
            )}
            {sexes.length > 1 && (
              <div style={{ flex: '1 1 90px' }}>
                <label htmlFor="sex">{bi('Sex', 'লিঙ্গ', lang)}</label>
                <select id="sex" value={gender} disabled={busy}
                        onChange={(e) => setGender(e.target.value)}>
                  <option value="">{bi('Any', 'সকল', lang)}</option>
                  {sexes.map((s) => <option key={s} value={s}>{tr(s === 'M' ? 'Male' : s === 'F' ? 'Female' : s, lang)}</option>)}
                </select>
              </div>
            )}
            {privileges.length > 1 && (
              <div style={{ flex: '1 1 150px' }}>
                <label htmlFor="priv">{tr('Category', lang)}</label>
                <select id="priv" value={privilege} disabled={busy}
                        onChange={(e) => setPrivilege(e.target.value)}>
                  <option value="">{bi('Any category', 'সকল ক্যাটাগরি', lang)}</option>
                  {privileges.map((p) => <option key={p} value={p}>{bi(p, VALUE_BN[p] ?? tr(p, 'bn'), lang)}</option>)}
                </select>
              </div>
            )}
            {statuses.length > 1 && (
              <div style={{ flex: '1 1 140px' }}>
                <label htmlFor="stf">{tr('Status', lang)}</label>
                <select id="stf" value={studentStatus} disabled={busy}
                        onChange={(e) => setStudentStatus(e.target.value)}>
                  <option value="">{bi('Any status', 'সকল অবস্থা', lang)}</option>
                  {statuses.map((st) => <option key={st} value={st}>{tr(st, lang)}</option>)}
                </select>
              </div>
            )}
          </div>

          <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
            {lang === 'bn' ? (
              <>
                সবার জন্য <strong>রোল নম্বর</strong> খালি রাখুন, অথবা নির্দিষ্ট করুন: <code>12</code>, <code>5-20</code>, <code>1,4,9-11</code>।
              </>
            ) : (
              <>
                Leave <strong>Rolls</strong> empty for everybody, or name
                them: <code>12</code>, <code>5-20</code>, <code>1,4,9-11</code>.
              </>
            )}
            {isNarrowed(filter) && (
              <>
                {' '}
                <button type="button" className="link" onClick={clearFilters}>
                  {bi(`Show all ${loaded.length} again`, `আবার সকল ${fmtNum(loaded.length, lang)} জন দেখুন`, lang)}
                </button>
              </>
            )}
          </p>
          {rollProblem && <div className="err">{tr(rollProblem, lang)}</div>}

          <p className="field-label">{bi('Columns to edit', 'সম্পাদনার কলামসমূহ', lang)}</p>
          <div className="ticks">
            {COLUMNS.map((c) => (
              <label key={c.key} className="tick" title={lang === 'bn' ? (BULK_COL_HINT_BN[c.key] ?? c.hint) : c.hint}>
                <input type="checkbox" checked={picked.has(c.key)} disabled={busy}
                       aria-label={bi(`Edit the ${c.key} column`, `${BULK_COL_LABEL_BN[c.key] ?? c.key} কলাম সম্পাদনা করুন`, lang)}
                       onChange={(e) => pick(c.key, e.target.checked)} />
                {lang === 'bn' ? (BULK_COL_LABEL_BN[c.key] ?? c.key) : c.key}
              </label>
            ))}
            {onScreen.length < COLUMN_KEYS.length && (
              <button type="button" className="link"
                      onClick={() => choose(new Set(COLUMN_KEYS))}>
                {bi(`all ${COLUMN_KEYS.length}`, `সবগুলো (${fmtNum(COLUMN_KEYS.length, lang)})`, lang)}
              </button>
            )}
            <button type="button" className="link" disabled={busy} onClick={fillEmptyBanglaNames}>
              {bi('fill empty bangla names', 'খালি বাংলা নাম স্বয়ংক্রিয়ভাবে পূরণ', lang)}
            </button>
          </div>

          {rows.length === 0 ? (
            <div className="callout">
              {bi(
                `None of the ${loaded.length} students read matches these filters. Nothing has been lost — widen them and the rows come back.`,
                `লোড করা ${fmtNum(loaded.length, lang)} জন শিক্ষার্থীর কেউ এই ফিল্টারের সাথে মেলেনি। কোনো তথ্য হারায়নি — ফিল্টার শিথিল করলে সারিগুলো ফিরে আসবে।`,
                lang,
              )}
            </div>
          ) : (
            <SheetGrid
              columns={columns}
              cells={view}
              disabled={busy}
              fixedRows
              rowLabel={(r) => {
                const s = loaded[rows[r]];
                if (!s) return '';
                const dName = studentDisplayName(s, lang);
                return manySections ? `${dName} · ${s.section}` : dName;
              }}
              onChange={(next) => {
                setCells((now) => mergeView(now, onScreen, rows, next));
                setNote('');
              }}
            />
          )}

          <p style={{ color: 'var(--muted)', fontSize: 13, margin: '10px 0 0' }}>
            {lang === 'bn' ? (
              <>
                এগুলো সংরক্ষিত তথ্য। <strong>Tab</strong> চাপলে ডানের ঘরে যাবে এবং পেস্ট করা ব্লক বর্তমান ঘর থেকে ডানের কলামগুলোতে বসবে। এখানে নতুন সারি যোগ বা বাদ দেওয়া যায় না — শুধু পরিবর্তিত ঘরগুলোই সংরক্ষিত হয়।
              </>
            ) : (
              <>
                These are the stored records. <strong>Tab</strong> moves across and
                a pasted block lands from the box you are in, across the columns on
                screen. Rows cannot be added or removed here — each one belongs to
                the student it was read with, and only the boxes you change are
                written.
              </>
            )}
          </p>
          <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
            {lang === 'bn' ? (
              <>
                <strong>কোনো ঘর খালি করলে সেই তথ্য মুছে যাবে</strong> — যেমন ভুল মোবাইল নম্বর সরাতে ঘরটি খালি করুন; ড্রপডাউনে উপরের ড্যাশ (-) হলো খালি মান। যে কলাম টিক দেওয়া হয়নি তা মোছা হবে না। নাম ও রোল খালি রাখা যাবে না।
              </>
            ) : (
              <>
                <strong>Emptying a box clears that detail</strong>, which is how a
                mobile number typed against the wrong child is taken off; in a
                list, the dash at the top is the empty one. A column you have not
                ticked is not emptied — it is simply not drawn. The name and the
                roll cannot be emptied, and a date or a sex that cannot be read is
                refused rather than treated as empty.
              </>
            )}
          </p>
          {showing('category') && (
            <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
              {lang === 'bn' ? (
                <>
                  <strong>ক্যাটাগরি</strong> তালিকা: সাধারণ, বৃত্তিপ্রাপ্ত, দাতা পরিবার বা অর্ধবেতন। খালি মানে সাধারণ (পূর্ণ হার), এবং শুধু মাসিক বেতনই মওকুফ হয়।
                </>
              ) : (
                <>
                  <strong>Category</strong> is a list: General, Scholarship,
                  Donor family or Half fee. An empty one is General — the card
                  rate — and only tuition is ever waived.
                </>
              )}
            </p>
          )}
          {showing('status') && (
            <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
              {lang === 'bn' ? (
                <>
                  <strong>অবস্থা</strong> তালিকা: নিয়মিত (Running), অনিয়মিত (Irregular), অপেক্ষমাণ (Pending) বা টিসি নিয়ে চলে গেছে (Left on TC)। শুধু নিয়মিত শিক্ষার্থীদের ফি আদায় হিসাবে গণনা করা হয়।
                </>
              ) : (
                <>
                  <strong>Status</strong> is a list: Running, Irregular, Pending or Left on TC.
                  Only Running students are counted in fee collection; Pending and Left on TC are archived off active registers.
                </>
              )}
            </p>
          )}
          {showing('4th subject') && (
            <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
              {lang === 'bn' ? (
                <>
                  <strong>৪র্থ বিষয়</strong>{' '}
                  {choices.optionals.length > 0
                    ? `এই শ্রেণির ঐচ্ছিক বিষয়গুলোর তালিকা (${choices.optionals.map((o) => subjectDisplayName(o, lang)).join(', ')})। খালি থাকলে কোনো নির্দিষ্ট ৪র্থ বিষয় ধরা হয় না।`
                    : '— এই শ্রেণিতে কোনো ঐচ্ছিক বিষয় নির্ধারিত নেই।'}
                </>
              ) : (
                <>
                  <strong>4th subject</strong>{' '}
                  {choices.optionals.length > 0 ? (
                    <>
                      is a list of the papers this class is offered
                      {' ('}
                      {choices.optionals.map((o) => o.subjectName).join(', ')}
                      {'). '}
                      Empty means nobody has recorded one, and the child is then
                      left in every optional paper rather than taken out of all of
                      them. A paper their group does not sit is still refused, by
                      name, when you try to save it.
                    </>
                  ) : (
                    <>— this class is offered no optional paper, so the list has
                      nothing in it.</>
                  )}
                </>
              )}
            </p>
          )}

          {plan.problems.length > 0 && (
            <div className="err">
              <strong>{bi('Nothing has been saved.', 'কোনো তথ্য সংরক্ষিত হয়নি।', lang)}</strong>
              <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                {plan.problems.map((p) => <li key={p}>{tr(p, lang)}</li>)}
              </ul>
            </div>
          )}

          {plan.edits.length > 0 && (
            <div style={{ overflowX: 'auto', marginTop: 14 }}>
              <table className="sheet">
                <thead>
                  <tr>
                    <th style={{ width: 54 }}>{tr('Roll', lang)}</th>
                    <th>{tr('Student', lang)}</th>
                    <th>{bi('What changes', 'যা পরিবর্তিত হচ্ছে', lang)}</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.edits.map((e) => (
                    <tr key={e.studentId}>
                      <td>{fmtNum(e.rollNo, lang)}</td>
                      <td>{studentDisplayName(e, lang)}</td>
                      <td>{describe(e)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <button onClick={save}
                  disabled={busy || plan.edits.length === 0 || plan.problems.length > 0}>
            {saving ? tr('Saving…', lang)
              : plan.problems.length > 0 ? bi('Put the problems above right first', 'প্রথমে উপরের ত্রুটিগুলো ঠিক করুন', lang)
                : plan.edits.length === 0 ? bi('Nothing changed yet', 'এখনো কোনো পরিবর্তন হয়নি', lang)
                  : bi(`Save ${countOf(plan.edits.length)}`, `${fmtNum(plan.edits.length, lang)}টি পরিবর্তন সংরক্ষণ করুন`, lang)}
          </button>
          <Link className="ghost" to="/students" style={{ marginLeft: 10 }}>
            {bi('Back to the student list', 'শিক্ষার্থী তালিকায় ফিরে যান', lang)}
          </Link>
        </div>
      )}
    </div>
  );
}
