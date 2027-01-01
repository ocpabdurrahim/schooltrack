import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { type ClassRow, getSettings, listAllClasses, saveStudent } from '../data/admin';
import { managedClassesFor } from '../data/classteacher';
import { legacyStatusFor } from '../data/studentstatus';
import { normalizeSessionYear } from '../data/session';
import {
  type StudentRow, parseStudentRows, prepareStudentRows, studentColumn,
} from '../data/batch';
import { SHEET_ACCEPT, readSheetFile } from '../data/sheet';
import { type StudentDetail, findStudents } from '../data/people';
import SheetGrid, { type Column } from '../components/SheetGrid';
import {
  type Cells, blankGrid, clipboardCells, gridToList, underColumns, withSpareRows,
} from '../data/gridedit';
import { bi, fmtNum, studentDisplayName, tr, trClassName, useLang } from '../i18n';

/**
 * The form's columns, in the order the office reads them off a register.
 *
 * The keys are the headings the list parser already understands, so the grid
 * is a nicer way to TYPE the list and not a second way to interpret it.
 */
const BASE_COLUMNS: Column[] = [
  { key: 'roll', label: 'Roll', size: 4, hint: 'Left empty, the next free number is given out' },
  { key: 'name', label: 'Name', size: 18 },
  { key: 'bangla name', label: 'Bangla name (বাংলা)', size: 18, hint: 'Optional — auto-transliterated if blank' },
  { key: 'father', label: "Father's name", size: 16 },
  { key: 'mother', label: "Mother's name", size: 16 },
  { key: 'mobile', label: 'Mobile', size: 12 },
  { key: 'dob', label: 'Date of birth', size: 10, hint: '05/03/2012 is read as 5 March' },
  { key: 'admission date', label: 'Admission date', size: 10, hint: 'YYYY-MM-DD or DD/MM/YYYY — counts monthly tuition from this month' },
  { key: 'session', label: 'Session', size: 8, hint: 'Academic session year (defaults to current session)' },
  { key: 'reg no', label: 'Reg no', size: 10 },
  { key: 'group', label: 'Group', size: 10, hint: 'Science, Humanities, Business Studies' },
  { key: 'religion', label: 'Religion', size: 8 },
  { key: 'sex', label: 'Sex', size: 6 },
  { key: 'blood', label: 'Blood', size: 6 },
];

const COL_LABEL_BN: Record<string, string> = {
  roll: 'রোল',
  name: 'নাম',
  'bangla name': 'বাংলা নাম',
  father: 'পিতার নাম',
  mother: 'মাতার নাম',
  mobile: 'মোবাইল',
  dob: 'জন্ম তারিখ',
  'admission date': 'ভর্তির তারিখ',
  session: 'শিক্ষাবর্ষ',
  'reg no': 'রেজি. নং',
  group: 'বিভাগ',
  religion: 'ধর্ম',
  sex: 'লিঙ্গ',
  blood: 'রক্তের গ্রুপ',
};

const COL_HINT_BN: Record<string, string> = {
  roll: 'খালি রাখলে পরবর্তী খালি রোল স্বয়ংক্রিয়ভাবে দেওয়া হবে',
  'bangla name': 'ঐচ্ছিক — খালি রাখলে ইংরেজি থেকে স্বয়ংক্রিয়ভাবে রূপান্তরিত হবে',
  dob: '০৫/০৩/২০১২ মানে ৫ মার্চ হিসেবে গণ্য হবে',
  'admission date': 'YYYY-MM-DD বা DD/MM/YYYY — এই মাস থেকে মাসিক বেতন গণনা শুরু হবে',
  session: 'শিক্ষাবর্ষ (খালি রাখলে চলমান শিক্ষাবর্ষ ধরা হবে)',
  group: 'বিজ্ঞান, মানবিক, ব্যবসায় শিক্ষা',
};

type Shown = StudentRow & { state: 'ready' | 'stopped' | 'saved' | 'failed'; studentId?: string };

/**
 * A whole section typed in at once.
 *
 * The single form is right for one student and wrong for forty, which is what
 * January is. This page reads a pasted list, shows exactly what it understood,
 * and only then saves — through the same saveStudent the single form uses, so
 * the student numbers, the rules and the audit stamp are identical.
 *
 * It shows the reading before it writes anything on purpose. A bulk import that
 * saves first and reports afterwards leaves someone deleting forty records by
 * hand, and this app does not delete students at all.
 */
const HEADINGS = BASE_COLUMNS.map((c) => c.key);

/**
 * A file's rows, lined up under this form's columns.
 *
 * The lining up itself lives in underColumns, which is tested and shared with
 * the Android screen: a file read one way on a computer and another way on a
 * phone is worse than a file that cannot be read at all.
 */
function intoColumns(text: string): Cells {
  const lines = clipboardCells(text);
  if (!lines.length) return blankGrid(8, BASE_COLUMNS.length);
  return underColumns(lines, HEADINGS, studentColumn);
}

export default function StudentsBatch() {
  const lang = useLang();
  const { access } = useAuth();
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [classId, setClassId] = useState('');
  const [cells, setCells] = useState<Cells>(() => blankGrid(8, BASE_COLUMNS.length));
  const columns = useMemo<Column[]>(() => BASE_COLUMNS.map((c) => ({
    ...c,
    label: lang === 'bn' ? (COL_LABEL_BN[c.key] ?? c.label) : c.label,
    hint: lang === 'bn' ? (COL_HINT_BN[c.key] ?? c.hint) : c.hint,
  })), [lang]);
  const [rows, setRows] = useState<Shown[] | null>(null);
  const [taken, setTaken] = useState<number[] | null>(null);
  const [sectionStudents, setSectionStudents] = useState<StudentDetail[]>([]);
  const [activeSession, setActiveSession] = useState(() => String(new Date().getFullYear()));
  const [fromFile, setFromFile] = useState('');
  const [busy, setBusy] = useState(true);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    Promise.all([
      listAllClasses(),
      getSettings().catch(() => null),
    ])
      .then(([cs, settings]) => {
        setActiveSession(normalizeSessionYear(settings?.sessionLabel, String(new Date().getFullYear())));
        const visible = managedClassesFor(access, cs).filter((c) => c.active !== false);
        setClasses(visible);
        if (visible[0]) setClassId(visible[0].classId);
      })
      .catch(() => setProblem(bi('Could not read the sections.', 'শাখা তালিকা পড়া যায়নি।', lang)))
      .finally(() => setBusy(false));
  }, [access]);

  useEffect(() => {
    let live = true;
    if (!classId) {
      setSectionStudents([]);
      return;
    }
    findStudents(classId, '')
      .then((list) => { if (live) setSectionStudents(list); })
      .catch(() => { if (live) setSectionStudents([]); });
    return () => { live = false; };
  }, [classId]);

  const liveRollWarnings = useMemo(() => {
    const byRollExisting = new Map(sectionStudents.map((s) => [s.rollNo, s]));
    const seen = new Map<number, number>();
    const errs: string[] = [];
    cells.forEach((row, idx) => {
      if (row.every((c) => !c.trim())) return;
      const rawRoll = (row[0] ?? '').trim();
      if (!rawRoll) return;
      if (!/^\d+$/.test(rawRoll) || Number(rawRoll) < 1) {
        errs.push(bi(
          `Line ${idx + 1}: "${rawRoll}" is not a valid roll number.`,
          `সারি ${fmtNum(idx + 1, lang)}: "${rawRoll}" সঠিক রোল নম্বর নয়।`,
          lang,
        ));
        return;
      }
      const n = Number(rawRoll);
      const prevLine = seen.get(n);
      if (prevLine !== undefined) {
        errs.push(bi(
          `Line ${idx + 1}: roll ${n} is already entered on line ${prevLine}.`,
          `সারি ${fmtNum(idx + 1, lang)}: রোল ${fmtNum(n, lang)} ইতোমধ্যে সারি ${fmtNum(prevLine, lang)}-এ দেওয়া হয়েছে।`,
          lang,
        ));
      } else {
        seen.set(n, idx + 1);
        const owner = byRollExisting.get(n);
        if (owner) {
          errs.push(bi(
            `Line ${idx + 1}: roll ${n} is already taken by ${owner.fullName} in this section.`,
            `সারি ${fmtNum(idx + 1, lang)}: রোল ${fmtNum(n, lang)} এই শাখায় ${studentDisplayName(owner, lang)}-এর জন্য বরাদ্দ আছে।`,
            lang,
          ));
        }
      }
    });
    return errs;
  }, [cells, sectionStudents, lang]);

  const section = classes.find((c) => c.classId === classId);

  /**
   * A chosen file only fills the box. It is still read, shown and corrected
   * like anything typed in — a file that saves itself is a file nobody checked.
   */
  async function pickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';           // so the same file can be chosen again
    if (!file) return;
    setProblem(''); setRows(null); setDone(false); setFromFile('');
    try {
      const loaded = await readSheetFile(file);
      if (!loaded.trim()) {
        setProblem(bi(`There is nothing in ${file.name}.`, `${file.name} ফাইলে কোনো তথ্য নেই।`, lang));
        return;
      }
      // Into the grid, where it can be looked at and corrected, rather than
      // into a box of text where a wrong column is invisible until it saves.
      setCells(withSpareRows(intoColumns(loaded)));
      setFromFile(file.name);
    } catch (err) {
      setProblem(lang === 'bn' ? 'ফাইলটি পড়া যায়নি।' : err instanceof Error ? err.message : 'That file could not be read.');
    }
  }

  async function read() {
    if (!classId) { setProblem(bi('Pick a section first.', 'প্রথমে একটি শাখা নির্বাচন করুন।', lang)); return; }
    setProblem(''); setReading(true); setDone(false);
    try {
      // The rolls already in use, so a clash can be named before anything is
      // written. Only the students still studying count: a roll left behind by
      // someone who has gone is free to use again.
      const here = await findStudents(classId, '');
      const rolls = here.map((s) => s.rollNo);
      setTaken(rolls);
      // The parser counts lines in the text it was handed, and gridToList
      // puts a heading line at the top of that text — so line 2 is the row
      // the person can see numbered 1. Pointing them at the wrong row is
      // worse than not pointing at all, so the count is put back.
      const parsed = prepareStudentRows(parseStudentRows(gridToList(HEADINGS, cells)), rolls)
        .map((r) => ({ ...r, line: r.line - 1 }));
      if (parsed.length === 0) {
        setProblem(bi('Nothing has been filled in yet.', 'এখনো কোনো তথ্য পূরণ করা হয়নি।', lang));
        setRows(null);
        return;
      }
      setRows(parsed.map((r) => ({ ...r, state: r.problem ? 'stopped' : 'ready' })));
    } catch {
      setProblem(bi(
        'Could not read this section. Only the head or the office may add students.',
        'এই শাখা পড়া যায়নি। শুধু প্রধান শিক্ষক বা অফিস শিক্ষার্থী যোগ করতে পারেন।',
        lang,
      ));
    } finally {
      setReading(false);
    }
  }

  async function save() {
    if (!rows) return;
    setBusy(true); setProblem('');
    const out = [...rows];
    for (let i = 0; i < out.length; i += 1) {
      const r = out[i];
      if (r.state !== 'ready') continue;
      try {
        // One at a time, deliberately: each save takes the next student number
        // from the counter, and a counter read in parallel hands out the same
        // number twice.
        const id = await saveStudent({
          fullName: r.fullName,
          fullNameBn: r.fullNameBn,
          rollNo: r.rollNo ?? 0,
          classId,
          className: '',
          section: '',
          regNo: r.regNo,
          groupName: r.groupName,
          privilege: r.privilege,
          religion: r.religion,
          gender: r.gender,
          dob: r.dob,
          admissionDate: r.admissionDate,
          session: r.session || activeSession,
          fatherName: r.fatherName,
          motherName: r.motherName,
          bloodGroup: r.bloodGroup,
          mobileNo: r.mobileNo,
          studentStatus: r.studentStatus,
          status: legacyStatusFor(r.studentStatus),
        }, classes);
        out[i] = { ...r, state: 'saved', studentId: id };
      } catch {
        // Stop at the first refusal. Carrying on would pile up forty identical
        // failures and bury the one line that says why.
        out[i] = { ...r, state: 'failed' };
        setRows([...out]);
        setProblem(bi(
          'That save was refused, so the rest were left alone. Only the head or the office may add students.',
          'সংরক্ষণটি প্রত্যাখ্যাত হয়েছে, তাই বাকিগুলো অপরিবর্তিত রাখা হয়েছে। শুধু প্রধান শিক্ষক বা অফিস শিক্ষার্থী যোগ করতে পারেন।',
          lang,
        ));
        setBusy(false);
        return;
      }
      setRows([...out]);
    }
    setRows(out);
    setDone(true);
    setBusy(false);
  }

  const ready = rows?.filter((r) => r.state === 'ready').length ?? 0;
  const stopped = rows?.filter((r) => r.state === 'stopped').length ?? 0;
  const saved = rows?.filter((r) => r.state === 'saved').length ?? 0;
  const noted = rows?.filter((r) => r.note && r.state !== 'stopped').length ?? 0;

  return (
    <div className="wrap">
      <div className="card">
        <h1>{tr('Add many students', lang)}</h1>
        <h2>
          {bi('One student a line, pasted out of a list', 'প্রতি সারিতে একজন শিক্ষার্থী, তালিকা থেকে পেস্ট বা টাইপ করুন', lang)}
          {' · '}<Link to="/students/new">{bi('add one at a time instead', 'একজন করে যোগ করুন', lang)}</Link>
          {' · '}<Link to="/students">{bi('all students', 'সকল শিক্ষার্থী', lang)}</Link>
        </h2>

        <label htmlFor="cls">{tr('Section', lang)}</label>
        <select id="cls" value={classId} onChange={(e) => { setClassId(e.target.value); setRows(null); }}>
          <option value="">{bi('— pick a section —', '— শাখা নির্বাচন করুন —', lang)}</option>
          {classes.filter((c) => c.active !== false).map((c) => (
            <option key={c.classId} value={c.classId}>{trClassName(c.displayName, lang)}</option>
          ))}
        </select>

        <label htmlFor="file">{bi('A file, if you have one', 'ফাইল থাকলে নির্বাচন করুন', lang)}</label>
        <input id="file" type="file" accept={SHEET_ACCEPT} onChange={pickFile} />
        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
          {bi(
            'An Excel file (.xlsx) or a CSV. The first sheet is read into the form below, where it can be corrected before anything is saved. A heading row naming the columns is honoured, so a sheet whose columns are in another order still lands in the right boxes. An old .xls has to be saved again as .xlsx or CSV first.',
            'এক্সেল (.xlsx) অথবা সিএসভি (.csv) ফাইল। প্রথম শিটটি নিচের ফর্মে চলে আসবে, যেখানে সংরক্ষণের আগে সংশোধন করা যাবে। কলামের শিরোনাম থাকলে কলামের ক্রম ভিন্ন হলেও সঠিক ঘরে বসবে। পুরনো .xls ফাইল প্রথমে .xlsx বা CSV হিসেবে সেভ করে নিন।',
            lang,
          )}
        </p>

        <label>
          {bi('The students', 'শিক্ষার্থী তালিকা', lang)}
          {fromFile && (
            <span style={{ color: 'var(--accent)' }}>
              {bi(` · read from ${fromFile}`, ` · ${fromFile} থেকে পড়া হয়েছে`, lang)}
            </span>
          )}
        </label>

        <SheetGrid
          columns={columns}
          cells={cells}
          disabled={busy || reading}
          onChange={(next) => { setCells(next); setFromFile(''); setRows(null); setDone(false); }}
        />

        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '10px 0 0' }}>
          {lang === 'bn' ? (
            <>
              সরাসরি ঘরে টাইপ করুন, অথবা <strong>এক্সেল থেকে একটি ব্লক কপি করে পেস্ট করুন</strong> — যে ঘরে আছেন সেখান থেকে বসে যাবে এবং প্রয়োজনমতো সারি বাড়বে। <strong>Enter</strong> নিচে এবং <strong>Tab</strong> ডানে নিয়ে যাবে।
            </>
          ) : (
            <>
              Type straight into the boxes, or <strong>paste a block out of
              Excel</strong> — it lands from the box you are in and the form grows
              to fit. <strong>Enter</strong> moves down, <strong>Tab</strong> across,
              and a spare row appears as you fill the last one.
            </>
          )}
        </p>
        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
          {lang === 'bn' ? (
            <>
              শুধু নাম লিখলেই চলবে। <strong>রোল</strong> খালি রাখলে শাখার সর্বোচ্চ রোলের পরের খালি নম্বর স্বয়ংক্রিয়ভাবে দেওয়া হবে। 05/03/2012 তারিখটি ৫ মার্চ হিসেবে পড়া হয়।
            </>
          ) : (
            <>
              Only the name is needed. Leave <strong>Roll</strong> empty and the next
              free number in the section is given out, after the highest one already
              there. A date like 05/03/2012 is read as 5 March.
            </>
          )}
        </p>

        <button onClick={read} disabled={reading || busy}>
          {reading ? bi('Reading…', 'পড়া হচ্ছে…', lang) : bi('Read the list', 'তালিকা যাচাই করুন', lang)}
        </button>
        {liveRollWarnings.length > 0 && (
          <div className="err" style={{ marginTop: 10 }}>
            {liveRollWarnings.slice(0, 5).map((msg, i) => <div key={i}>{msg}</div>)}
            {liveRollWarnings.length > 5 && (
              <div>
                {bi(
                  `…and ${liveRollWarnings.length - 5} more roll issue(s).`,
                  `…এবং আরও ${fmtNum(liveRollWarnings.length - 5, lang)}টি রোল সমস্যা রয়েছে।`,
                  lang,
                )}
              </div>
            )}
          </div>
        )}
        {problem && <div className="err">{problem}</div>}
      </div>

      {rows && (
        <div className="card">
          <h2>
            {bi(
              `${rows.length} line${rows.length === 1 ? '' : 's'} read`,
              `${fmtNum(rows.length, lang)}টি সারি পড়া হয়েছে`,
              lang,
            )}
            {' · '}{section ? trClassName(section.displayName, lang) : ''}
            {taken !== null && taken.length > 0 && bi(
              ` · ${taken.length} already in this section`,
              ` · এই শাখায় ইতোমধ্যে ${fmtNum(taken.length, lang)} জন আছে`,
              lang,
            )}
          </h2>

          {/* capped, not full width: one lone tile stretched across the card
              reads as a headline rather than a count */}
          <div className="tiles" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 200px))' }}>
            <div className="tile">
              <div className="tile-value">{fmtNum(saved || ready, lang)}</div>
              <div className="tile-label">
                {saved ? bi('saved', 'সংরক্ষিত', lang) : bi('ready to save', 'সংরক্ষণের জন্য প্রস্তুত', lang)}
              </div>
            </div>
            {stopped > 0 && (
              <div className="tile">
                <div className="tile-value" style={{ color: 'var(--bad)' }}>{fmtNum(stopped, lang)}</div>
                <div className="tile-label">{bi('need fixing', 'সংশোধন প্রয়োজন', lang)}</div>
              </div>
            )}
            {noted > 0 && (
              <div className="tile">
                <div className="tile-value">{fmtNum(noted, lang)}</div>
                <div className="tile-label">{bi('worth a look', 'দৃষ্টি আকর্ষণ', lang)}</div>
              </div>
            )}
          </div>

          <div style={{ overflowX: 'auto', marginTop: 14 }}>
            <table className="sheet">
              <thead>
                <tr>
                  <th style={{ width: 40 }}>{bi('Line', 'সারি', lang)}</th>
                  <th style={{ width: 54 }}>{tr('Roll', lang)}</th>
                  <th>{tr('Name', lang)}</th>
                  <th>{tr('Father', lang)}</th>
                  <th>{tr('Mother', lang)}</th>
                  <th>{tr('Mobile', lang)}</th>
                  <th>{bi('Also', 'অন্যান্য', lang)}</th>
                  <th>&nbsp;</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.line} style={r.state === 'stopped' ? { background: 'var(--bad-soft)' } : undefined}>
                    <td style={{ color: 'var(--muted)' }}>{fmtNum(r.line, lang)}</td>
                    <td>{r.rollNo !== undefined && r.rollNo !== null ? fmtNum(r.rollNo, lang) : '—'}</td>
                    <td>{r.fullName ? studentDisplayName(r, lang) : <span style={{ color: 'var(--muted)' }}>—</span>}</td>
                    <td>{r.fatherName}</td>
                    <td>{r.motherName}</td>
                    <td>{r.mobileNo ? fmtNum(r.mobileNo, lang) : r.mobileNo}</td>
                    <td style={{ color: 'var(--muted)', fontSize: 13 }}>
                      {[r.dob ? fmtNum(r.dob, lang) : '', r.gender === 'M' ? tr('Male', lang) : r.gender === 'F' ? tr('Female', lang) : '',
                        r.bloodGroup, r.groupName ? tr(r.groupName, lang) : '', r.religion ? tr(r.religion, lang) : '', r.regNo ? fmtNum(r.regNo, lang) : ''].filter(Boolean).join(' · ')}
                    </td>
                    <td style={{ fontSize: 13 }}>
                      {r.state === 'saved' && (
                        <Link to={`/students/${r.studentId}`}>
                          {bi(`saved as ${r.studentId}`, `সংরক্ষিত (${r.studentId})`, lang)}
                        </Link>
                      )}
                      {r.state === 'failed' && <span style={{ color: 'var(--bad)' }}>{bi('refused', 'প্রত্যাখ্যাত', lang)}</span>}
                      {r.state === 'stopped' && <span style={{ color: 'var(--bad)' }}>{r.problem}</span>}
                      {r.state === 'ready' && r.note && (
                        <span style={{ color: 'var(--muted)' }}>{r.note}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {stopped > 0 && (
            <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 12 }}>
              {bi(
                `The ${stopped === 1 ? 'red line' : `${stopped} red lines`} will be left out. Correct them in the box above and read the list again.`,
                `লাল চিহ্নিত ${fmtNum(stopped, lang)}টি সারি বাদ পড়বে। উপরের ছকে সেগুলো ঠিক করে আবার তালিকা যাচাই করুন।`,
                lang,
              )}
            </p>
          )}

          {!done && (
            <button onClick={save} disabled={busy || ready === 0}>
              {busy
                ? tr('Saving…', lang)
                : bi(
                    `Save ${ready} student${ready === 1 ? '' : 's'}`,
                    `${fmtNum(ready, lang)} জন শিক্ষার্থী সংরক্ষণ করুন`,
                    lang,
                  )}
            </button>
          )}

          {done && (
            <>
              <p style={{ marginTop: 14, marginBottom: 0 }}>
                <strong className="good">
                  {bi(
                    `${saved} student${saved === 1 ? '' : 's'} added to ${section?.displayName}.`,
                    `${section ? trClassName(section.displayName, lang) : ''} শাখায় ${fmtNum(saved, lang)} জন শিক্ষার্থী যোগ করা হয়েছে।`,
                    lang,
                  )}
                </strong>
                {' '}
                {bi(
                  'They are in the register now, so reading this same list again would add them a second time.',
                  'তারা এখন রেজিস্টারে যুক্ত হয়েছে, তাই একই তালিকা আবার সংরক্ষণ করলে দ্বিতীয়বার যুক্ত হবে।',
                  lang,
                )}
              </p>
              <button onClick={() => {
                setCells(blankGrid(8, BASE_COLUMNS.length));
                setRows(null); setDone(false); setFromFile('');
              }}>
                {bi('Start another list', 'আরেকটি তালিকা শুরু করুন', lang)}
              </button>
              <Link to="/students" style={{ marginLeft: 14, fontSize: 14 }}>{bi('all students', 'সকল শিক্ষার্থী', lang)}</Link>
            </>
          )}
        </div>
      )}
    </div>
  );
}
