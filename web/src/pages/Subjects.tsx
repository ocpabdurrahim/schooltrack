import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { type ClassRow, type MemberRow, listAllClasses, listMembers } from '../data/admin';
import { visibleClassesFor } from '../data/classteacher';
import { type Subject, deleteSubject, listSubjects, saveSubject } from '../data/exams';
import type { Component } from '../data/grading';
import { GROUPS } from '../data/groups';
import { RELIGIONS } from '../data/religions';
import {
  EMPTY_SUBJECT_FILTER,
  SUBJECT_PART_PATTERNS,
  type SubjectFilter,
  filterSubjects,
  subjectSummaryCounts,
} from '../data/subjectcatalog';

const blankForm = {
  subjectName: '',
  subjectCode: '',
  classNames: [] as string[],
  fullMarks: 100,
  isOptional: false,
  sortOrder: 0,
  components: [] as Component[],
  combineGroup: '',
  groupNames: [] as string[],
  religions: [] as string[],
};

export default function Subjects() {
  const { access } = useAuth();
  const isAdmin = access.kind === 'staff' && access.role === 'ADMIN';
  const isClassTeacherOnly = access.kind === 'staff' && access.role === 'CLASS_TEACHER';

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [filter, setFilter] = useState<SubjectFilter>(EMPTY_SUBJECT_FILTER);

  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState<typeof blankForm & { subjectId?: string }>({ ...blankForm });
  const [confirmDeleteId, setConfirmDeleteId] = useState('');

  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const [note, setNote] = useState('');

  async function load() {
    setBusy(true);
    try {
      const [subList, clsList, memList] = await Promise.all([
        listSubjects(),
        listAllClasses(),
        listMembers().catch(() => [] as MemberRow[]),
      ]);
      setSubjects(subList);
      const activeClasses = clsList.filter((c) => c.active !== false);
      const scoped = isClassTeacherOnly ? visibleClassesFor(access, activeClasses) : activeClasses;
      setClasses(scoped);
      setMembers(memList);
      if (isClassTeacherOnly) {
        const names = [...new Set(scoped.map((c) => c.className))];
        setFilter((f) => ({
          ...f,
          className: names.includes(f.className) ? f.className : (names[0] ?? ''),
        }));
      }
      setProblem('');
    } catch {
      setProblem('Could not load subjects.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const classNames = useMemo(() => [...new Set(classes.map((c) => c.className))], [classes]);
  const classLabelById = useMemo(
    () => new Map(classes.map((c) => [c.classId, c.displayName])),
    [classes],
  );

  // Map subjectId -> "Teacher Name (Class 9 - A, ...)" from members.teaches
  const teachersBySubject = useMemo(() => {
    const out = new Map<string, string[]>();
    for (const m of members) {
      if (!m.active || (m.role !== 'TEACHER' && m.role !== 'CLASS_TEACHER')) continue;
      const bySubj = new Map<string, string[]>();
      for (const pair of m.teaches ?? []) {
        const [cid, sid] = pair.split('|');
        if (!sid) continue;
        const lbl = classLabelById.get(cid) ?? cid;
        bySubj.set(sid, [...(bySubj.get(sid) ?? []), lbl]);
      }
      for (const [sid, clsLabels] of bySubj) {
        const tag = clsLabels.length ? `${m.name} (${clsLabels.join(', ')})` : m.name;
        out.set(sid, [...(out.get(sid) ?? []), tag]);
      }
    }
    return out;
  }, [members, classLabelById]);

  const filtered = useMemo(() => {
    const base = filterSubjects(subjects, filter);
    if (!isClassTeacherOnly) return base;
    const allowedNames = new Set(classNames);
    return base.filter((s) => (s.classNames ?? []).some((n) => allowedNames.has(n)));
  }, [subjects, filter, isClassTeacherOnly, classNames]);
  const summary = useMemo(() => subjectSummaryCounts(filtered), [filtered]);

  function startNew() {
    setForm({
      ...blankForm,
      classNames: filter.className ? [filter.className] : [],
      sortOrder: (subjects.at(-1)?.sortOrder ?? 0) + 1,
    });
    setEditorOpen(true);
    setProblem('');
    setNote('');
  }

  function startEdit(s: Subject) {
    setForm({
      subjectId: s.subjectId,
      subjectName: s.subjectName,
      subjectCode: s.subjectCode ?? '',
      classNames: [...(s.classNames ?? [])],
      fullMarks: s.fullMarks,
      isOptional: s.isOptional,
      sortOrder: s.sortOrder ?? 0,
      components: [...(s.components ?? [])],
      combineGroup: s.combineGroup ?? '',
      groupNames: [...(s.groupNames ?? [])],
      religions: [...(s.religions ?? [])],
    });
    setEditorOpen(true);
    setProblem('');
    setNote('');
    window.scrollTo?.({ top: 0, behavior: 'smooth' });
  }

  const toggleClass = (name: string) => setForm((f) => ({
    ...f,
    classNames: f.classNames.includes(name)
      ? f.classNames.filter((x) => x !== name)
      : [...f.classNames, name],
  }));
  const toggleGroup = (name: string) => setForm((f) => ({
    ...f,
    groupNames: f.groupNames.includes(name)
      ? f.groupNames.filter((x) => x !== name)
      : [...f.groupNames, name],
  }));
  const toggleReligion = (name: string) => setForm((f) => ({
    ...f,
    religions: f.religions.includes(name)
      ? f.religions.filter((x) => x !== name)
      : [...f.religions, name],
  }));

  async function save() {
    if (!form.subjectName.trim()) { setProblem('A subject needs a name.'); return; }
    if (!form.classNames.length) { setProblem('Tick at least one class that sits this subject.'); return; }
    setSaving(true);
    setProblem('');
    setNote('');
    try {
      const groups = form.groupNames ?? [];
      const religions = form.religions ?? [];
      await saveSubject({
        ...form,
        combineGroup: (form.combineGroup ?? '').trim().toUpperCase() || null,
        groupNames: groups.length === GROUPS.length ? [] : groups,
        religions: religions.length === RELIGIONS.length ? [] : religions,
      });
      setNote(form.subjectId ? `Saved ${form.subjectName.trim()}.` : `Added ${form.subjectName.trim()}.`);
      setEditorOpen(false);
      setForm({ ...blankForm });
      await load();
    } catch (err) {
      const denied = (err as { code?: string })?.code === 'permission-denied';
      setProblem(denied
        ? 'Only an administrator may add or edit subjects.'
        : `Could not save subject: ${err instanceof Error ? err.message : 'unknown error'}`);
    } finally {
      setSaving(false);
    }
  }

  async function removeSubject(s: Subject) {
    setSaving(true);
    setProblem('');
    setNote('');
    try {
      await deleteSubject(s.subjectId);
      setConfirmDeleteId('');
      setNote(`Removed ${s.subjectName}.`);
      await load();
    } catch (err) {
      const denied = (err as { code?: string })?.code === 'permission-denied';
      setProblem(denied
        ? 'Could not remove subject — deploy updated Firestore rules or check admin access.'
        : 'Could not remove subject.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="wrap">
      <div className="card">
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <h1 style={{ marginBottom: 4 }}>Subjects</h1>
            <h2 style={{ margin: 0 }}>
              Curriculum, subject codes, mark distribution, and assigned teachers
              {' · '}<Link to="/routine">Class routine</Link>
              {isAdmin && <>{' · '}<Link to="/exams">Exams setup</Link></>}
            </h2>
          </div>
          {isAdmin && !editorOpen && (
            <button type="button" style={{ marginTop: 0 }} onClick={startNew}>
              + Add subject
            </button>
          )}
        </div>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 14 }}>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="sub-cls">Class</label>
            <select
              id="sub-cls"
              value={filter.className}
              onChange={(e) => setFilter((f) => ({ ...f, className: e.target.value }))}
            >
              {(!isClassTeacherOnly || classNames.length > 1) && (
                <option value="">{isClassTeacherOnly ? 'All my classes' : 'All classes'}</option>
              )}
              {classNames.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="sub-grp">Group</label>
            <select
              id="sub-grp"
              value={filter.groupName}
              onChange={(e) => setFilter((f) => ({ ...f, groupName: e.target.value }))}
            >
              <option value="">All groups</option>
              {GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
          <div style={{ flex: '2 1 220px' }}>
            <label htmlFor="sub-q">Search subject or code</label>
            <input
              id="sub-q"
              placeholder="Bangla, 101, BAN…"
              value={filter.query}
              onChange={(e) => setFilter((f) => ({ ...f, query: e.target.value }))}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 4 }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: 0 }}>
              <input
                type="checkbox"
                style={{ width: 'auto' }}
                checked={filter.optionalOnly}
                onChange={(e) => setFilter((f) => ({ ...f, optionalOnly: e.target.checked }))}
              />
              4th subject only
            </label>
          </div>
        </div>

        <div className="tiles" style={{ marginTop: 12 }}>
          <div className="tile">
            <div className="tile-value">{summary.total}</div>
            <div className="tile-label">subjects shown</div>
          </div>
          <div className="tile">
            <div className="tile-value">{summary.compulsory}</div>
            <div className="tile-label">compulsory</div>
          </div>
          <div className="tile">
            <div className="tile-value">{summary.optional}</div>
            <div className="tile-label">4th / optional</div>
          </div>
          <div className="tile">
            <div className="tile-value">{summary.combined}</div>
            <div className="tile-label">combined papers</div>
          </div>
        </div>

        {note && <div className="good" style={{ marginTop: 12 }}>{note}</div>}
        {problem && <div className="err" style={{ marginTop: 12 }}>{problem}</div>}
      </div>

      {isAdmin && editorOpen && (
        <div className="card">
          <h2>{form.subjectId ? `Edit ${form.subjectName}` : 'Add a new subject'}</h2>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ flex: '2 1 220px' }}>
              <label htmlFor="s-name">Subject name</label>
              <input
                id="s-name"
                placeholder="Mathematics"
                value={form.subjectName}
                onChange={(e) => setForm({ ...form, subjectName: e.target.value })}
              />
            </div>
            <div style={{ flex: '1 1 120px' }}>
              <label htmlFor="s-code">Subject code</label>
              <input
                id="s-code"
                placeholder="109"
                value={form.subjectCode}
                onChange={(e) => setForm({ ...form, subjectCode: e.target.value })}
              />
            </div>
            <div style={{ flex: '1 1 120px' }}>
              <label htmlFor="s-fm">Full marks</label>
              <input
                id="s-fm"
                type="number"
                value={form.fullMarks}
                onChange={(e) => setForm({ ...form, fullMarks: Number(e.target.value) })}
              />
            </div>
          </div>

          <label>Classes that sit it</label>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {classNames.map((n) => (
              <label key={n} style={{ display: 'flex', gap: 6, alignItems: 'center', margin: 0 }}>
                <input
                  type="checkbox"
                  style={{ width: 'auto' }}
                  checked={form.classNames.includes(n)}
                  onChange={() => toggleClass(n)}
                />
                {n}
              </label>
            ))}
          </div>

          <label style={{ marginTop: 12 }}>Groups (tick none for whole class)</label>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {GROUPS.map((g) => (
              <label key={g} style={{ display: 'flex', gap: 6, alignItems: 'center', margin: 0 }}>
                <input
                  type="checkbox"
                  style={{ width: 'auto' }}
                  checked={form.groupNames.includes(g)}
                  onChange={() => toggleGroup(g)}
                />
                {g}
              </label>
            ))}
          </div>

          <label style={{ marginTop: 12 }}>Religions (only for Religion papers)</label>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {RELIGIONS.map((r) => (
              <label key={r} style={{ display: 'flex', gap: 6, alignItems: 'center', margin: 0 }}>
                <input
                  type="checkbox"
                  style={{ width: 'auto' }}
                  checked={form.religions.includes(r)}
                  onChange={() => toggleReligion(r)}
                />
                {r}
              </label>
            ))}
          </div>

          <label htmlFor="s-pat" style={{ marginTop: 12 }}>Marked in parts</label>
          <select
            id="s-pat"
            value={JSON.stringify(form.components ?? [])}
            onChange={(e) => {
              const components = JSON.parse(e.target.value) as Component[];
              setForm({
                ...form,
                components,
                fullMarks: components.length
                  ? components.reduce((t, c) => t + c.max, 0)
                  : form.fullMarks,
              });
            }}
          >
            {SUBJECT_PART_PATTERNS.map((pt) => (
              <option key={pt.label} value={JSON.stringify(pt.components)}>{pt.label}</option>
            ))}
            {!SUBJECT_PART_PATTERNS.some(
              (pt) => JSON.stringify(pt.components) === JSON.stringify(form.components ?? []),
            ) && (
              <option value={JSON.stringify(form.components ?? [])}>
                {(form.components ?? []).map((c) => `${c.name} ${c.max}`).join(' + ')} (as set)
              </option>
            )}
          </select>

          {(form.components ?? []).length > 0 && (
            <div style={{ marginTop: 8 }}>
              {(form.components ?? []).map((c, i) => (
                <div key={c.name} style={{
                  display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6,
                }}>
                  <strong style={{ flex: '0 1 120px' }}>{c.name}</strong>
                  <label htmlFor={`sub-cmax-${i}`} style={{ margin: 0 }}>out of</label>
                  <input
                    id={`sub-cmax-${i}`}
                    type="number"
                    style={{ flex: '0 1 90px' }}
                    value={c.max}
                    onChange={(e) => {
                      const components = (form.components ?? []).map(
                        (x, j) => (j === i ? { ...x, max: Number(e.target.value) } : x),
                      );
                      setForm({
                        ...form,
                        components,
                        fullMarks: components.reduce((t, x) => t + x.max, 0),
                      });
                    }}
                  />
                  <label htmlFor={`sub-cpass-${i}`} style={{ margin: 0 }}>pass at</label>
                  <input
                    id={`sub-cpass-${i}`}
                    type="number"
                    style={{ flex: '0 1 90px' }}
                    value={c.pass}
                    onChange={(e) => setForm({
                      ...form,
                      components: (form.components ?? []).map(
                        (x, j) => (j === i ? { ...x, pass: Number(e.target.value) } : x),
                      ),
                    })}
                  />
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 8 }}>
            <div style={{ flex: '1 1 200px' }}>
              <label htmlFor="s-cg">Combined grade tag (optional)</label>
              <input
                id="s-cg"
                placeholder="e.g. BAN or ENG"
                value={form.combineGroup}
                onChange={(e) => setForm({ ...form, combineGroup: e.target.value })}
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 4 }}>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: 0 }}>
                <input
                  type="checkbox"
                  style={{ width: 'auto' }}
                  checked={form.isOptional}
                  onChange={(e) => setForm({ ...form, isOptional: e.target.checked })}
                />
                Optional (4th subject)
              </label>
            </div>
          </div>

          <div className="btn-row">
            <button type="button" disabled={saving} onClick={() => void save()}>
              {saving ? 'Saving…' : (form.subjectId ? 'Save subject' : 'Add subject')}
            </button>
            <button
              type="button"
              className="ghost"
              onClick={() => { setEditorOpen(false); setForm({ ...blankForm }); }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="card">
        {busy ? (
          <p className="muted" style={{ margin: 0 }}>Loading subjects…</p>
        ) : filtered.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>No subjects match these filters.</p>
        ) : (
          <div className="scroll-x">
            <table className="grid">
              <thead>
                <tr>
                  <th>Subject</th>
                  <th>Code</th>
                  <th>Classes</th>
                  <th>Stream / Religion</th>
                  <th className="num">Marks</th>
                  <th>Parts &amp; Tag</th>
                  <th>Teachers assigned</th>
                  {isAdmin && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((s) => {
                  const teachers = teachersBySubject.get(s.subjectId) ?? [];
                  const partsText = s.components?.length
                    ? s.components.map((c) => `${c.name} ${c.max} (pass ${c.pass})`).join(' + ')
                    : 'Single mark';
                  const streamBits = [
                    s.groupNames?.length && s.groupNames.length < GROUPS.length
                      ? s.groupNames.join(', ')
                      : '',
                    s.religions?.length && s.religions.length < RELIGIONS.length
                      ? s.religions.join(', ')
                      : '',
                  ].filter(Boolean).join(' · ');

                  return (
                    <tr key={s.subjectId}>
                      <td>
                        <strong>{s.subjectName}</strong>
                        {s.isOptional && (
                          <span className="pill warn" style={{ marginLeft: 8 }}>4th subject</span>
                        )}
                      </td>
                      <td>{s.subjectCode || <span className="muted">—</span>}</td>
                      <td>{(s.classNames ?? []).join(', ') || <span className="muted">None</span>}</td>
                      <td>{streamBits || <span className="muted">All students</span>}</td>
                      <td className="num">{s.fullMarks}</td>
                      <td className="small">
                        {partsText}
                        {s.combineGroup && (
                          <span className="chip" style={{ marginLeft: 6 }}>{s.combineGroup}</span>
                        )}
                      </td>
                      <td className="small">
                        {teachers.length
                          ? teachers.join('; ')
                          : <span className="muted">Not assigned yet</span>}
                      </td>
                      {isAdmin && (
                        <td>
                          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                            <button type="button" className="link" onClick={() => startEdit(s)}>
                              edit
                            </button>
                            {confirmDeleteId === s.subjectId ? (
                              <>
                                <button
                                  type="button"
                                  className="link"
                                  style={{ color: 'var(--bad)' }}
                                  disabled={saving}
                                  onClick={() => void removeSubject(s)}
                                >
                                  confirm remove
                                </button>
                                <button
                                  type="button"
                                  className="link"
                                  onClick={() => setConfirmDeleteId('')}
                                >
                                  no
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className="link"
                                style={{ color: 'var(--bad)' }}
                                onClick={() => setConfirmDeleteId(s.subjectId)}
                              >
                                remove
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
