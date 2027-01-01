import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  type ClassRow, type SchoolSettings, getSettings, listAllClasses, saveStudentEdits,
} from '../data/admin';
import {
  type Choices, type Plan, type RowFilter,
  COLUMNS, COLUMN_KEYS, cellsFor, countOf, describe, isNarrowed, mergePlans, mergeView,
  optionsFor, parseRolls, pickedColumns, planFor, rowsKept, shownColumns, storeColumns,
  valuesIn, viewOf,
} from '../data/bulkedit';
import { type Subject, listSubjects } from '../data/exams';
import type { Cells } from '../data/gridedit';
import { type StudentDetail, findStudents } from '../data/people';
import { normalStudentStatus } from '../data/studentstatus';
import { transliterateNameToBn } from '../i18n';
import SheetGrid, { type Column } from '../components/SheetGrid';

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
    listAllClasses().then(setClasses).catch(() => setProblem('Could not read the class list.'));
    // The 4th subject column accepts only papers this class is really
    // offered, so the subject list is not decoration -- see Choices.
    listSubjects().then(setSubjects).catch(() => {});
    getSettings().then(setSettings).catch(() => {});
  }, []);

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
      setLoaded(all);
      setCells(cellsFor(all));
      if (all.length === 0) {
        setProblem(targets.length > 1
          ? 'There are no students in this class yet.'
          : 'There are no students in this section yet.');
      }
    } catch {
      setProblem('Could not read the students.');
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
      setNote(`${countOf(done)} saved.`);
    } catch {
      setProblem('Some of the changes were refused. Nothing more was written — '
        + 'load the class again to see where it stopped.');
    } finally {
      setSaving(false);
    }
  }

  /** Only the columns somebody asked for, in the stored order. The four with
   *  a closed set of answers are lists rather than boxes -- see optionsFor. */
  const columns: Column[] = useMemo(() => onScreen.map(({ column }) => ({
    key: column.key,
    label: column.key.replace(/^./, (ch) => ch.toUpperCase()),
    size: column.size,
    hint: column.hint,
    options: optionsFor(column, choices),
  })), [onScreen, choices]);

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
    const bnAt = COLUMNS.findIndex((c) => c.field === 'fullNameBn');
    if (bnAt < 0) return;
    if (!picked.has('bangla name')) {
      choose(new Set([...picked, 'bangla name']));
    }
    let filled = 0;
    setCells((now) => now.map((row, idx) => {
      if ((row[bnAt] ?? '').trim() !== '') return row;
      const auto = transliterateNameToBn(loaded[idx]?.fullName);
      if (!auto) return row;
      filled += 1;
      const copy = [...row];
      copy[bnAt] = auto;
      return copy;
    }));
    setNote(filled > 0
      ? `Pre-filled ${filled} Bangla name${filled === 1 ? '' : 's'} — edit any issues below and press Save.`
      : 'All loaded students already have Bangla names in the grid.');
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
        <h1>Edit multiple students</h1>
        <h2>
          The records themselves, in a form — type over what is wrong
          {settings?.sessionLabel ? ` · session ${settings.sessionLabel}` : ''}
        </h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 150px' }}>
            <label htmlFor="cls">Class</label>
            <select id="cls" value={className} disabled={busy}
                    onChange={(e) => { setClassName(e.target.value); setClassId(''); }}>
              <option value="">— pick a class —</option>
              {classNames.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>

          <div style={{ flex: '1 1 150px' }}>
            <label htmlFor="sec">Section</label>
            <select id="sec" value={classId} disabled={busy || !className}
                    onChange={(e) => setClassId(e.target.value)}>
              <option value="">{className ? 'All sections' : '—'}</option>
              {sections.map((c) => (
                <option key={c.classId} value={c.classId}>{c.section}</option>
              ))}
            </select>
          </div>
        </div>

        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
          These two decide what is <strong>read</strong>. Everything else below
          only narrows what is shown, so it costs nothing and keeps whatever
          you have typed.
        </p>

        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10 }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={includeLeft} disabled={busy}
                 onChange={(e) => setIncludeLeft(e.target.checked)} />
          Include Pending / Left on TC students when loading
        </label>

        <button onClick={load} disabled={busy || !className}>
          {loading ? 'Reading…' : 'Bring up the students'}
        </button>

        {problem && <div className="err">{problem}</div>}
        {note && <div className="callout good">{note}</div>}
      </div>

      {loaded.length > 0 && (
        <div className="card">
          <h2>
            {isNarrowed(filter)
              ? `${countOf(rows.length)} of ${loaded.length}`
              : countOf(rows.length)}
            {here ? ` · ${here.displayName}` : ''}
            {!here && className ? ` · ${className}, every section` : ''}
          </h2>

          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 130px' }}>
              <label htmlFor="rolls">Rolls</label>
              <input id="rolls" value={rolls} disabled={busy} placeholder="all"
                     onChange={(e) => setRolls(e.target.value)} />
            </div>
            <div style={{ flex: '1 1 150px' }}>
              <label htmlFor="who">Name, roll or reg no</label>
              <input id="who" value={text} disabled={busy} placeholder="anybody"
                     onChange={(e) => setText(e.target.value)} />
            </div>
            {groups.length > 1 && (
              <div style={{ flex: '1 1 130px' }}>
                <label htmlFor="grp">Group</label>
                <select id="grp" value={group} disabled={busy}
                        onChange={(e) => setGroup(e.target.value)}>
                  <option value="">Any group</option>
                  {groups.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </div>
            )}
            {religions.length > 1 && (
              <div style={{ flex: '1 1 120px' }}>
                <label htmlFor="rel">Religion</label>
                <select id="rel" value={religion} disabled={busy}
                        onChange={(e) => setReligion(e.target.value)}>
                  <option value="">Any religion</option>
                  {religions.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
            )}
            {sexes.length > 1 && (
              <div style={{ flex: '1 1 90px' }}>
                <label htmlFor="sex">Sex</label>
                <select id="sex" value={gender} disabled={busy}
                        onChange={(e) => setGender(e.target.value)}>
                  <option value="">Any</option>
                  {sexes.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            )}
            {privileges.length > 1 && (
              <div style={{ flex: '1 1 150px' }}>
                <label htmlFor="priv">Category</label>
                <select id="priv" value={privilege} disabled={busy}
                        onChange={(e) => setPrivilege(e.target.value)}>
                  <option value="">Any category</option>
                  {privileges.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
            )}
            {statuses.length > 1 && (
              <div style={{ flex: '1 1 140px' }}>
                <label htmlFor="stf">Status</label>
                <select id="stf" value={studentStatus} disabled={busy}
                        onChange={(e) => setStudentStatus(e.target.value)}>
                  <option value="">Any status</option>
                  {statuses.map((st) => <option key={st} value={st}>{st}</option>)}
                </select>
              </div>
            )}
          </div>

          <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
            Leave <strong>Rolls</strong> empty for everybody, or name
            them: <code>12</code>, <code>5-20</code>, <code>1,4,9-11</code>.
            {isNarrowed(filter) && (
              <>
                {' '}
                <button type="button" className="link" onClick={clearFilters}>
                  Show all {loaded.length} again
                </button>
              </>
            )}
          </p>
          {rollProblem && <div className="err">{rollProblem}</div>}

          {/*
            The columns are a choice because thirteen of them do not fit a
            screen, and the grid then scrolls sideways under somebody typing
            one column of it. Unticking the twelve they are not correcting is
            the difference between a register and a horizontal scrollbar.
          */}
          <p className="field-label">Columns to edit</p>
          <div className="ticks">
            {COLUMNS.map((c) => (
              <label key={c.key} className="tick" title={c.hint}>
                {/* Named outright. The word beside the box IS the label, but a
                    tick box reached by keyboard should say what it does rather
                    than read out the column's hint, which is what the title on
                    the pill would otherwise give it. */}
                <input type="checkbox" checked={picked.has(c.key)} disabled={busy}
                       aria-label={`Edit the ${c.key} column`}
                       onChange={(e) => pick(c.key, e.target.checked)} />
                {c.key}
              </label>
            ))}
            {onScreen.length < COLUMN_KEYS.length && (
              <button type="button" className="link"
                      onClick={() => choose(new Set(COLUMN_KEYS))}>
                all {COLUMN_KEYS.length}
              </button>
            )}
            <button type="button" className="link" disabled={busy} onClick={fillEmptyBanglaNames}>
              fill empty bangla names
            </button>
          </div>

          {rows.length === 0 ? (
            <div className="callout">
              None of the {loaded.length} students read matches these filters.
              Nothing has been lost — widen them and the rows come back.
            </div>
          ) : (
            <SheetGrid
              columns={columns}
              cells={view}
              disabled={busy}
              fixedRows
              // A narrowed grid still scrolls when the columns are wide, and a
              // row number would leave the office typing a fee privilege
              // against "row 7". The gutter says who, and stays put. With more
              // than one section up it says which section too, because two
              // children of a class can share a roll and nearly share a name.
              rowLabel={(r) => {
                const s = loaded[rows[r]];
                if (!s) return '';
                return manySections ? `${s.fullName} · ${s.section}` : s.fullName;
              }}
              onChange={(next) => {
                setCells((now) => mergeView(now, onScreen, rows, next));
                setNote('');
              }}
            />
          )}

          <p style={{ color: 'var(--muted)', fontSize: 13, margin: '10px 0 0' }}>
            These are the stored records. <strong>Tab</strong> moves across and
            a pasted block lands from the box you are in, across the columns on
            screen. Rows cannot be added or removed here — each one belongs to
            the student it was read with, and only the boxes you change are
            written.
          </p>
          <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
            <strong>Emptying a box clears that detail</strong>, which is how a
            mobile number typed against the wrong child is taken off; in a
            list, the dash at the top is the empty one. A column you have not
            ticked is not emptied — it is simply not drawn. The name and the
            roll cannot be emptied, and a date or a sex that cannot be read is
            refused rather than treated as empty.
          </p>
          {showing('category') && (
            <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
              <strong>Category</strong> is a list: General, Scholarship,
              Donor family or Half fee. An empty one is General — the card
              rate — and only tuition is ever waived.
            </p>
          )}
          {showing('status') && (
            <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
              <strong>Status</strong> is a list: Running, Irregular, Pending or Left on TC.
              Only Running students are counted in fee collection; Pending and Left on TC are archived off active registers.
            </p>
          )}
          {showing('4th subject') && (
            <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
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
            </p>
          )}

          {plan.problems.length > 0 && (
            <div className="err">
              <strong>Nothing has been saved.</strong>
              <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                {plan.problems.map((p) => <li key={p}>{p}</li>)}
              </ul>
            </div>
          )}

          {plan.edits.length > 0 && (
            <div style={{ overflowX: 'auto', marginTop: 14 }}>
              {/* Every change, including one in a row a filter is hiding and
                  one in a column nobody has ticked. This list is the whole of
                  what Save is about to write. */}
              <table className="sheet">
                <thead>
                  <tr><th style={{ width: 54 }}>Roll</th><th>Student</th><th>What changes</th></tr>
                </thead>
                <tbody>
                  {plan.edits.map((e) => (
                    <tr key={e.studentId}>
                      <td>{e.rollNo}</td>
                      <td>{e.fullName}</td>
                      <td>{describe(e)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <button onClick={save}
                  disabled={busy || plan.edits.length === 0 || plan.problems.length > 0}>
            {/* "Nothing changed yet" would be a lie while a row is refused:
                something WAS changed, and the button is the place the office
                looks to find out why it cannot go in. */}
            {saving ? 'Saving…'
              : plan.problems.length > 0 ? 'Put the problems above right first'
                : plan.edits.length === 0 ? 'Nothing changed yet'
                  : `Save ${countOf(plan.edits.length)}`}
          </button>
          <Link className="ghost" to="/students" style={{ marginLeft: 10 }}>
            Back to the student list
          </Link>
        </div>
      )}
    </div>
  );
}
