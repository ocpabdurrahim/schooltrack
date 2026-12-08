import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  type ClassRow, type SchoolSettings, getSettings, listAllClasses, saveStudentEdits,
} from '../data/admin';
import {
  type Choices, type Edit,
  COLUMNS, cellsFor, countOf, describe, parseRolls, planFor, wantedRoll,
} from '../data/bulkedit';
import { type Subject, listSubjects } from '../data/exams';
import type { Cells } from '../data/gridedit';
import { type StudentDetail, findStudents } from '../data/people';
import SheetGrid, { type Column } from '../components/SheetGrid';

/**
 * Correcting a whole section's records at once.
 *
 * The office's own register is a sheet of paper with a row per child, and
 * this is that sheet with the database's values already in it. Pick the
 * class, the section, and either a roll or the lot; what comes up is what is
 * stored; typing over a box changes it; Save writes only the rows that
 * actually differ.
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
  const [classId, setClassId] = useState('');
  const [rolls, setRolls] = useState('');

  /** The section as it was READ. Every edit is carried on these records'
   *  studentIds, so what is saved cannot drift onto the wrong child. */
  const [section, setSection] = useState<StudentDetail[]>([]);
  const [shown, setShown] = useState<StudentDetail[]>([]);
  const [cells, setCells] = useState<Cells>([]);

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

  // One section's sections, picked for them when there is only one: a school
  // with a single section per class should not have to answer twice.
  useEffect(() => {
    if (sections.length === 1) setClassId(sections[0].classId);
    else if (!sections.some((c) => c.classId === classId)) setClassId('');
  }, [sections, classId]);

  const { wanted, problem: rollProblem } = parseRolls(rolls);

  /** The optional (4th) papers offered to the class on screen. */
  const choices: Choices = useMemo(() => ({
    // Whole subjects: whether a particular child may take one depends on
    // their group, which only the subject itself knows. See Choices.
    optionals: subjects.filter(
      (s) => s.isOptional && (s.classNames ?? []).includes(className),
    ),
  }), [subjects, className]);

  /** Everything typed is thrown away when the section changes: holding edits
   *  across a section change is how one class's corrections end up looked at
   *  against another class's roll. */
  function freshStart() {
    setSection([]);
    setShown([]);
    setCells([]);
    setNote('');
  }

  useEffect(freshStart, [classId]);

  async function load() {
    if (!classId || rollProblem) return;
    setLoading(true);
    setProblem('');
    setNote('');
    try {
      // The WHOLE section, every time, even when a roll filter is set: the
      // roll check needs the students it is not showing. See planFor.
      const all = await findStudents(classId, '', false);
      const picked = all.filter((s) => wantedRoll(wanted, s.rollNo));
      setSection(all);
      setShown(picked);
      setCells(cellsFor(picked));
      if (picked.length === 0) {
        setProblem(all.length === 0
          ? 'There are no students in this section yet.'
          : `No student in this section has a roll in "${rolls.trim()}".`);
      }
    } catch {
      setProblem('Could not read the students.');
    } finally {
      setLoading(false);
    }
  }

  const plan = shown.length
    ? planFor(shown, cells, section.map((s) => ({
      studentId: s.studentId, rollNo: s.rollNo, fullName: s.fullName,
    })), choices)
    : { edits: [] as Edit[], problems: [] as string[] };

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
      setNote(`${countOf(done)} corrected.`);
    } catch {
      setProblem('Some of the changes were refused. Nothing more was written — '
        + 'load the section again to see where it stopped.');
    } finally {
      setSaving(false);
    }
  }

  const columns: Column[] = COLUMNS.map((c) => ({
    key: c.key,
    label: c.key.replace(/^./, (ch) => ch.toUpperCase()),
    size: c.size,
    hint: c.hint,
  }));

  const here = live.find((c) => c.classId === classId);
  const busy = loading || saving;

  return (
    <div className="wrap">
      <div className="card">
        <h1>Correct many students</h1>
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

          <div style={{ flex: '1 1 120px' }}>
            <label htmlFor="sec">Section</label>
            <select id="sec" value={classId} disabled={busy || !className}
                    onChange={(e) => setClassId(e.target.value)}>
              <option value="">{className ? '— pick a section —' : '—'}</option>
              {sections.map((c) => (
                <option key={c.classId} value={c.classId}>{c.section}</option>
              ))}
            </select>
          </div>

          <div style={{ flex: '1 1 150px' }}>
            <label htmlFor="rolls">Rolls</label>
            <input id="rolls" value={rolls} disabled={busy} placeholder="all"
                   onChange={(e) => setRolls(e.target.value)} />
          </div>
        </div>

        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
          Leave <strong>Rolls</strong> empty for the whole section, or name
          them: <code>12</code>, <code>5-20</code>, <code>1,4,9-11</code>.
        </p>
        {rollProblem && <div className="err">{rollProblem}</div>}

        <button onClick={load} disabled={busy || !classId || !!rollProblem}>
          {loading ? 'Reading…' : 'Bring up the students'}
        </button>

        {problem && <div className="err">{problem}</div>}
        {note && <div className="callout good">{note}</div>}
      </div>

      {shown.length > 0 && (
        <div className="card">
          <h2>
            {countOf(shown.length)}
            {here ? ` · ${here.displayName}` : ''}
            {wanted ? ` · rolls ${rolls.trim()}` : ' · the whole section'}
          </h2>

          <SheetGrid
            columns={columns}
            cells={cells}
            disabled={busy}
            fixedRows
            // Thirteen columns do not fit a screen, so the grid scrolls --
            // and a row number would leave the office typing a fee privilege
            // against "row 7". The gutter says who, and stays put.
            rowLabel={(r) => shown[r]?.fullName ?? ''}
            onChange={(next) => { setCells(next); setNote(''); }}
          />

          <p style={{ color: 'var(--muted)', fontSize: 13, margin: '10px 0 0' }}>
            These are the stored records. <strong>Tab</strong> moves across and
            a pasted block lands from the box you are in. Rows cannot be added
            or removed here — each one belongs to the student it was read with,
            and only the boxes you change are written.
          </p>
          <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
            <strong>Emptying a box clears that detail</strong>, which is how a
            mobile number typed against the wrong child is taken off. The name
            and the roll cannot be emptied, and a date or a sex that cannot be
            read is refused rather than treated as empty.
          </p>
          <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
            <strong>Fee privilege</strong> is Regular, Scholarship, Donor
            family or Half fee. An empty box is Regular — the card rate — and
            only tuition is ever waived.
          </p>
          <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
            <strong>4th subject</strong>{' '}
            {choices.optionals.length > 0 ? (
              <>
                takes a code or the paper's own name:{' '}
                {choices.optionals.map((o, i) => (
                  <span key={o.subjectId}>
                    {i > 0 ? ', ' : ''}
                    <code>{o.subjectId}</code> for {o.subjectName}
                  </span>
                ))}
                . Empty means nobody has recorded one, and the child is then
                left in every optional paper rather than taken out of all of
                them.
              </>
            ) : (
              <>— this class is offered no optional paper, so the column has
                nothing to take.</>
            )}
          </p>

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
