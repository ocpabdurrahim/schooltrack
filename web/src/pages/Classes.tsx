﻿import { useEffect, useState } from 'react';
import {
  type ClassRow, type MemberRow,
  classIdFor, classUse, listAllClasses, listMembers, removeClass, saveClass,
} from '../data/admin';
import { classTeacherName } from '../data/classteacher';
import { canRemoveClass } from '../data/classuse';

const blank = { className: '', section: '', sortOrder: 0, active: true, classTeacher: '' };

export default function Classes() {
  const [rows, setRows] = useState<ClassRow[]>([]);
  /**
   * The staff list, only to offer names and show them. An ADMIN may be a
   * class teacher too -- in a school this size the head often takes a first
   * period -- so the list is not narrowed to TEACHER. What the choice MEANS
   * still differs by role: a teacher gets their own register and nothing
   * else, while an admin could always take any of them.
   */
  const [staff, setStaff] = useState<MemberRow[]>([]);
  const [editing, setEditing] = useState<ClassRow | null>(null);
  const [form, setForm] = useState({ ...blank });
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');
  /** The section being removed, once it has been checked and found removable. */
  const [removing, setRemoving] = useState<{ row: ClassRow; warning: string } | null>(null);
  /**
   * Why a section will not go — its own state, not `problem`.
   *
   * `problem` belongs to the form below and is rendered there; sharing it put
   * "this section still has 5 students" under the Save button as well as
   * beside the section it was about.
   */
  const [blocked, setBlocked] = useState('');
  const [checking, setChecking] = useState('');

  const load = () =>
    listAllClasses()
      .then(setRows)
      .catch(() => setProblem('Could not read the classes.'))
      .finally(() => setBusy(false));

  // Separate from load(): a refused staff read must not stop the class list
  // from appearing, and only the picker needs it.
  useEffect(() => { listMembers().then(setStaff).catch(() => setStaff([])); }, []);

  useEffect(() => { load(); }, []);

  // The id is derived from the name while adding, and frozen once saved: the
  // attendance marks and every student point at it by id, and renaming a
  // section must not strand that history.
  const newId = classIdFor(form.className, form.section);

  function startEdit(c: ClassRow) {
    setEditing(c);
    setForm({
      className: c.className,
      section: c.section,
      sortOrder: c.sortOrder ?? 0,
      active: c.active !== false,
      classTeacher: c.classTeacher ?? '',
    });
    setProblem('');
  }

  function startNew() {
    setEditing(null);
    setForm({ ...blank, sortOrder: (rows.at(-1)?.sortOrder ?? 0) + 1 });
    setProblem('');
  }

  /**
   * Asks what still points at the section before offering to remove it.
   *
   * Nothing is deleted here: this only reads. A section that is in use says
   * so and says what to do instead, and one that is free asks to be
   * confirmed — because a class is removed about once, and a mis-click that
   * takes one out is a class the office has to notice is missing.
   */
  async function check(c: ClassRow) {
    setProblem(''); setBlocked(''); setRemoving(null); setChecking(c.classId);
    try {
      const use = await classUse(c.classId);
      const lastOfItsName = !rows.some(
        (r) => r.classId !== c.classId && r.className.trim() === c.className.trim(),
      );
      const verdict = canRemoveClass(use, lastOfItsName);
      if (verdict.ok) setRemoving({ row: c, warning: verdict.warning });
      else setBlocked(verdict.reason);
    } catch {
      setBlocked('Could not check that section. Only an administrator may change the class list.');
    } finally {
      setChecking('');
    }
  }

  async function remove() {
    if (!removing) return;
    setBusy(true); setBlocked('');
    try {
      await removeClass(removing.row.classId);
      setRemoving(null);
      if (editing?.classId === removing.row.classId) {
        setEditing(null);
        setForm({ ...blank });
      }
      await load();
    } catch {
      setBlocked('That removal was refused. Only an administrator may change the class list.');
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!form.className.trim() || !form.section.trim()) {
      setProblem('A class needs both a name and a section.');
      return;
    }
    const classId = editing?.classId ?? newId;
    if (!editing && rows.some((r) => r.classId === classId)) {
      setProblem(`There is already a section with the id ${classId}.`);
      return;
    }

    setBusy(true);
    setProblem('');
    try {
      await saveClass({ classId, ...form });
      setEditing(null);
      setForm({ ...blank });
      await load();
    } catch {
      setProblem(
        'That save was refused. Only an administrator may change the class list.',
      );
      setBusy(false);
    }
  }

  return (
    <div className="wrap">
      <div className="card">
        <h1>Classes and sections</h1>
        <h2>{busy ? 'Working…' : `${rows.length} section${rows.length === 1 ? '' : 's'}`}</h2>

        {rows.map((c) => (
          <div className="row" key={c.classId}>
            <span style={{ color: 'var(--ink)' }}>
              {c.displayName}
              {c.active === false && <span className="pill none" style={{ marginLeft: 8 }}>retired</span>}
              {/*
                Named or not is worth seeing at a glance: an unnamed section
                is one whose register only an administrator can take.
              */}
              <span style={{ display: 'block', fontSize: 13, color: 'var(--muted)' }}>
                {classTeacherName(c, staff)
                  ? `Class teacher: ${classTeacherName(c, staff)}`
                  : 'No class teacher — only an administrator can take this register'}
              </span>
            </span>
            <span>
              <code style={{ color: 'var(--muted)', marginRight: 12 }}>{c.classId}</code>
              <button className="link" onClick={() => startEdit(c)}>edit</button>
              <button className="link" style={{ marginLeft: 10 }} disabled={busy || checking !== ''}
                      onClick={() => check(c)}>
                {checking === c.classId ? 'checking…' : 'remove'}
              </button>
            </span>
          </div>
        ))}

        {!busy && rows.length === 0 && (
          <p style={{ color: 'var(--muted)', margin: 0 }}>
            No sections yet. Add the first one below — students cannot be added until a
            section exists to put them in.
          </p>
        )}

        <button onClick={startNew} disabled={busy}>Add a section</button>

        {/*
          Removal is two steps on purpose. The first reads what points at the
          section and refuses if anything does; this is the second, and it
          names the section in full rather than saying "are you sure", because
          "are you sure" is read as "press yes".
        */}
        {removing && (
          <div className="callout bad" style={{ marginTop: 14 }}>
            <p style={{ marginTop: 0 }}>
              <strong>Remove {removing.row.displayName}?</strong> Nothing points at it —
              no students, no marks, no attendance — so it can go. This cannot be undone,
              and the section would have to be added again by hand.
            </p>
            {removing.warning && (
              <p style={{ fontSize: 13 }}>{removing.warning}</p>
            )}
            <button onClick={remove} disabled={busy}>
              {busy ? 'Removing…' : `Yes, remove ${removing.row.displayName}`}
            </button>
            <button className="link" style={{ marginLeft: 14 }}
                    onClick={() => setRemoving(null)}>
              keep it
            </button>
          </div>
        )}

        {blocked && <div className="err">{blocked}</div>}
      </div>

      <div className="card">
        <h1>{editing ? `Edit ${editing.displayName}` : 'New section'}</h1>
        <h2>{editing ? editing.classId : (newId || 'the id is made from the name')}</h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="cn">Class name</label>
            <input id="cn" placeholder="Class 6" value={form.className}
                   onChange={(e) => setForm({ ...form, className: e.target.value })} />
          </div>
          <div style={{ flex: '1 1 120px' }}>
            <label htmlFor="sec">Section</label>
            <input id="sec" placeholder="A" value={form.section}
                   onChange={(e) => setForm({ ...form, section: e.target.value })} />
          </div>
          <div style={{ flex: '1 1 120px' }}>
            <label htmlFor="ord">Order</label>
            <input id="ord" type="number" value={form.sortOrder}
                   onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })} />
          </div>
        </div>

        <div style={{ marginTop: 12 }}>
          <label htmlFor="ct">Class teacher</label>
          <select id="ct" value={form.classTeacher}
                  onChange={(e) => setForm({ ...form, classTeacher: e.target.value })}>
            <option value="">Nobody yet</option>
            {staff.filter((m) => m.active !== false).map((m) => (
              <option key={m.email} value={m.email}>
                {m.name || m.email}{m.role === 'ADMIN' ? ' (admin)' : ''}
              </option>
            ))}
          </select>
          <p style={{ fontSize: 13, color: 'var(--muted)', margin: '6px 0 0' }}>
            Whoever takes this section&rsquo;s first period, and so its attendance. They
            will be the only teacher who can mark this register &mdash; an administrator
            can always mark it, for the days the class teacher is away.
            {staff.length === 0 && ' Nobody can be chosen until somebody is added on “Who can sign in”.'}
          </p>
        </div>

        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={form.active}
                 onChange={(e) => setForm({ ...form, active: e.target.checked })} />
          In use
        </label>

        <button onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save section'}</button>
        {editing && (
          <button className="link" style={{ marginLeft: 14 }}
                  onClick={() => { setEditing(null); setForm({ ...blank }); }}>
            cancel
          </button>
        )}
        {problem && <div className="err">{problem}</div>}
      </div>
    </div>
  );
}
