import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth';
import {
  type ClassRow,
  type MemberRow,
  type SchoolSettings,
  getSettings,
  listAllClasses,
  listMembers,
} from '../data/admin';
import { visibleClassesFor } from '../data/classteacher';
import {
  type ClassRoutineDoc,
  type ClassRoutineSlot,
  DEFAULT_PERIODS,
  type RoutinePeriod,
  type WeekDayCode,
  activeWeekDays,
  clearClassRoutineForSection,
  dayLabel,
  dropClassRoutineSlot,
  findRoutineConflicts,
  getClassRoutine,
  saveClassRoutinePeriods,
  setClassRoutineSlot,
  sortPeriods,
  teacherTimetable,
} from '../data/classroutine';
import { type Room, listRooms } from '../data/examops';
import { type Subject, listSubjects, subjectsForClass } from '../data/exams';

export default function ClassRoutine() {
  const { access } = useAuth();
  const [params] = useSearchParams();
  const isAdmin = access.kind === 'staff' && access.role === 'ADMIN';
  const isStaff = access.kind === 'staff';
  const myEmail = access.kind === 'staff' ? access.email.trim().toLowerCase() : '';

  const [routine, setRoutine] = useState<ClassRoutineDoc>({ periods: DEFAULT_PERIODS, slots: [] });
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [settings, setSettings] = useState<SchoolSettings | null>(null);

  const [viewMode, setViewMode] = useState<'section' | 'teacher'>('section');
  const [classId, setClassId] = useState(() => params.get('classId') ?? '');
  const [teacherEmail, setTeacherEmail] = useState(myEmail);

  // Slot editor (Admin)
  const [editingSlot, setEditingSlot] = useState<{ day: WeekDayCode; periodNo: number } | null>(null);
  const [slotSubjectId, setSlotSubjectId] = useState('');
  const [slotTeacherEmail, setSlotTeacherEmail] = useState('');
  const [slotRoom, setSlotRoom] = useState('');

  // Periods / bell schedule editor (Admin)
  const [periodsOpen, setPeriodsOpen] = useState(false);
  const [draftPeriods, setDraftPeriods] = useState<RoutinePeriod[]>(DEFAULT_PERIODS);

  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [rt, cls, subs, set, mems, rms] = await Promise.all([
          getClassRoutine(),
          listAllClasses(),
          listSubjects(),
          getSettings().catch(() => null),
          isStaff ? listMembers().catch(() => [] as MemberRow[]) : Promise.resolve([] as MemberRow[]),
          listRooms().catch(() => [] as Room[]),
        ]);
        if (!live) return;
        const activeClasses = cls.filter((c) => c.active !== false);
        const scopedClasses = access.kind === 'staff' && access.role === 'CLASS_TEACHER'
          ? visibleClassesFor(access, activeClasses)
          : activeClasses;
        setRoutine(rt);
        setDraftPeriods(rt.periods);
        setClasses(scopedClasses);
        setSubjects(subs);
        setSettings(set);
        setMembers(mems);
        setRooms(rms);
        setClassId((prev) => (
          prev && scopedClasses.some((c) => c.classId === prev)
            ? prev
            : (scopedClasses[0]?.classId ?? '')
        ));
      } catch {
        if (live) setProblem('Could not load the class routine.');
      } finally {
        if (live) setBusy(false);
      }
    })();
    return () => { live = false; };
  }, [isStaff]);

  const weekDays = useMemo(
    () => activeWeekDays(settings?.weekendDays ?? ['FRI', 'SAT']),
    [settings],
  );
  const periods = useMemo(() => sortPeriods(routine.periods), [routine.periods]);
  const classMap = useMemo(() => new Map(classes.map((c) => [c.classId, c])), [classes]);
  const selectedClass = classMap.get(classId) ?? null;

  const classSubjects = useMemo(() => {
    if (!selectedClass) return subjects;
    const list = subjectsForClass(subjects, selectedClass.className);
    return list.length ? list : subjects;
  }, [subjects, selectedClass]);

  const teachingMembers = useMemo(() => {
    const active = members.filter(
      (m) => m.active && (m.role === 'TEACHER' || m.role === 'CLASS_TEACHER' || m.role === 'ADMIN'),
    );
    return active.sort((a, b) => a.name.localeCompare(b.name));
  }, [members]);

  // Distinct teachers referenced either in members or existing routine slots
  const selectableTeachers = useMemo(() => {
    const byEmail = new Map<string, string>();
    for (const m of teachingMembers) byEmail.set(m.email.toLowerCase(), m.name);
    for (const s of routine.slots) {
      const em = (s.teacherEmail ?? '').trim().toLowerCase();
      if (em && !byEmail.has(em)) byEmail.set(em, s.teacherName?.trim() || em);
    }
    return [...byEmail.entries()]
      .map(([email, name]) => ({ email, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [teachingMembers, routine.slots]);

  useEffect(() => {
    if (!teacherEmail && selectableTeachers.length) {
      setTeacherEmail(
        myEmail && selectableTeachers.some((t) => t.email === myEmail)
          ? myEmail
          : selectableTeachers[0].email,
      );
    }
  }, [selectableTeachers, teacherEmail, myEmail]);

  const slotMap = useMemo(() => {
    const m = new Map<string, ClassRoutineSlot>();
    for (const s of routine.slots) {
      if (s.classId === classId) m.set(`${s.day}|${s.periodNo}`, s);
    }
    return m;
  }, [routine.slots, classId]);

  const teacherSlots = useMemo(
    () => teacherTimetable(routine.slots, teacherEmail),
    [routine.slots, teacherEmail],
  );

  const selectedTeacherName = useMemo(
    () => selectableTeachers.find((t) => t.email === teacherEmail.toLowerCase())?.name ?? teacherEmail,
    [selectableTeachers, teacherEmail],
  );

  const slotConflicts = useMemo(() => {
    if (!editingSlot || !classId || !slotSubjectId) return [];
    const subj = subjects.find((s) => s.subjectId === slotSubjectId);
    const tName = selectableTeachers.find((t) => t.email === slotTeacherEmail.toLowerCase())?.name ?? '';
    return findRoutineConflicts(
      routine.slots,
      {
        day: editingSlot.day,
        periodNo: editingSlot.periodNo,
        classId,
        subjectId: slotSubjectId,
        subjectName: subj?.subjectName ?? slotSubjectId,
        teacherEmail: slotTeacherEmail,
        teacherName: tName,
        room: slotRoom,
      },
      (cid) => classMap.get(cid)?.displayName ?? cid,
    );
  }, [
    editingSlot, classId, slotSubjectId, slotTeacherEmail, slotRoom,
    subjects, selectableTeachers, routine.slots, classMap,
  ]);

  function openCellEditor(day: WeekDayCode, periodNo: number) {
    if (!isAdmin || !classId) return;
    const existing = slotMap.get(`${day}|${periodNo}`);
    setEditingSlot({ day, periodNo });
    setSlotSubjectId(existing?.subjectId ?? classSubjects[0]?.subjectId ?? '');
    setSlotTeacherEmail((existing?.teacherEmail ?? '').toLowerCase());
    setSlotRoom(existing?.room ?? '');
    setProblem('');
    setNote('');
  }

  async function saveSlot() {
    if (!editingSlot || !classId || !slotSubjectId) {
      setProblem('Pick a subject for this period.');
      return;
    }
    if (slotConflicts.length > 0) {
      setProblem(slotConflicts[0]);
      return;
    }
    const subj = subjects.find((s) => s.subjectId === slotSubjectId);
    const tName = selectableTeachers.find((t) => t.email === slotTeacherEmail.toLowerCase())?.name ?? '';
    setSaving(true);
    setProblem('');
    setNote('');
    try {
      const next = await setClassRoutineSlot({
        day: editingSlot.day,
        periodNo: editingSlot.periodNo,
        classId,
        subjectId: slotSubjectId,
        subjectName: subj?.subjectName ?? slotSubjectId,
        teacherEmail: slotTeacherEmail,
        teacherName: tName,
        room: slotRoom.trim(),
      });
      setRoutine(next);
      setNote(`Saved ${subj?.subjectName ?? slotSubjectId} on ${dayLabel(editingSlot.day)}, Period ${editingSlot.periodNo}.`);
      setEditingSlot(null);
    } catch {
      setProblem('Could not save this period. Only an administrator may edit the class routine.');
    } finally {
      setSaving(false);
    }
  }

  async function removeSlot(day: WeekDayCode, periodNo: number) {
    if (!classId) return;
    setSaving(true);
    setProblem('');
    setNote('');
    try {
      const next = await dropClassRoutineSlot(day, periodNo, classId);
      setRoutine(next);
      setEditingSlot(null);
      setNote(`Cleared Period ${periodNo} on ${dayLabel(day)}.`);
    } catch {
      setProblem('Could not clear that period.');
    } finally {
      setSaving(false);
    }
  }

  async function clearSection() {
    if (!selectedClass) return;
    setSaving(true);
    setProblem('');
    setNote('');
    try {
      const next = await clearClassRoutineForSection(selectedClass.classId);
      setRoutine(next);
      setEditingSlot(null);
      setNote(`Cleared all periods for ${selectedClass.displayName}.`);
    } catch {
      setProblem('Could not clear this section routine.');
    } finally {
      setSaving(false);
    }
  }

  async function saveBellSchedule() {
    if (draftPeriods.length === 0) {
      setProblem('Keep at least one period.');
      return;
    }
    setSaving(true);
    setProblem('');
    setNote('');
    try {
      const next = await saveClassRoutinePeriods(draftPeriods);
      setRoutine(next);
      setDraftPeriods(next.periods);
      setPeriodsOpen(false);
      setNote('Updated period schedule.');
    } catch {
      setProblem('Could not save bell schedule.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="wrap">
      <div className="card no-print">
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <h1 style={{ marginBottom: 4 }}>Class routine</h1>
            <h2 style={{ margin: 0 }}>
              Weekly period timetable by section and teacher
              {isStaff && <>{' · '}<Link to="/subjects">Subjects</Link></>}
            </h2>
          </div>
          <div className="btn-row" style={{ marginTop: 0 }}>
            <button
              type="button"
              className={viewMode === 'section' ? '' : 'ghost'}
              style={{ marginTop: 0 }}
              onClick={() => setViewMode('section')}
            >
              By section
            </button>
            {isStaff && (
              <button
                type="button"
                className={viewMode === 'teacher' ? '' : 'ghost'}
                style={{ marginTop: 0 }}
                onClick={() => setViewMode('teacher')}
              >
                By teacher
              </button>
            )}
            <button
              type="button"
              className="ghost"
              style={{ marginTop: 0 }}
              onClick={() => window.print()}
            >
              Print
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 12, alignItems: 'flex-end' }}>
          {viewMode === 'section' ? (
            <div style={{ flex: '2 1 220px' }}>
              <label htmlFor="cr-cls">Section</label>
              <select
                id="cr-cls"
                value={classId}
                onChange={(e) => { setClassId(e.target.value); setEditingSlot(null); }}
              >
                {classes.map((c) => (
                  <option key={c.classId} value={c.classId}>{c.displayName}</option>
                ))}
              </select>
            </div>
          ) : (
            <div style={{ flex: '2 1 220px' }}>
              <label htmlFor="cr-tch">Teacher</label>
              <select
                id="cr-tch"
                value={teacherEmail}
                onChange={(e) => setTeacherEmail(e.target.value)}
              >
                {selectableTeachers.length === 0 && <option value="">No teachers listed yet</option>}
                {selectableTeachers.map((t) => (
                  <option key={t.email} value={t.email}>
                    {t.name}{t.email === myEmail ? ' (me)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {isAdmin && (
            <div className="btn-row" style={{ marginTop: 0 }}>
              <button
                type="button"
                className="ghost"
                style={{ marginTop: 0 }}
                onClick={() => { setDraftPeriods(periods); setPeriodsOpen((o) => !o); }}
              >
                {periodsOpen ? 'Close bell schedule' : 'Bell schedule / periods'}
              </button>
              {viewMode === 'section' && selectedClass && routine.slots.some((s) => s.classId === classId) && (
                <button
                  type="button"
                  className="ghost"
                  style={{ marginTop: 0, color: 'var(--bad)' }}
                  disabled={saving}
                  onClick={() => void clearSection()}
                >
                  Clear {selectedClass.displayName}
                </button>
              )}
            </div>
          )}
        </div>

        {note && <div className="good" style={{ marginTop: 10 }}>{note}</div>}
        {problem && <div className="err" style={{ marginTop: 10 }}>{problem}</div>}
      </div>

      {isAdmin && periodsOpen && (
        <div className="card no-print">
          <h2>Bell schedule &amp; periods</h2>
          <p className="muted small">
            Set the periods and timings for the whole school. Tick <strong>Break</strong> on Tiffin / Recess periods.
          </p>
          {draftPeriods.map((p, idx) => (
            <div key={idx} style={{
              display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8,
            }}>
              <input
                type="number"
                value={p.periodNo}
                style={{ width: 65, margin: 0 }}
                title="Period number"
                onChange={(e) => setDraftPeriods((list) => list.map((x, j) => (
                  j === idx ? { ...x, periodNo: Number(e.target.value) || 1 } : x
                )))}
              />
              <input
                value={p.label}
                placeholder="Period label"
                style={{ flex: '2 1 150px', margin: 0 }}
                onChange={(e) => setDraftPeriods((list) => list.map((x, j) => (
                  j === idx ? { ...x, label: e.target.value } : x
                )))}
              />
              <input
                type="time"
                value={p.startTime}
                style={{ width: 115, margin: 0 }}
                onChange={(e) => setDraftPeriods((list) => list.map((x, j) => (
                  j === idx ? { ...x, startTime: e.target.value } : x
                )))}
              />
              <input
                type="time"
                value={p.endTime}
                style={{ width: 115, margin: 0 }}
                onChange={(e) => setDraftPeriods((list) => list.map((x, j) => (
                  j === idx ? { ...x, endTime: e.target.value } : x
                )))}
              />
              <label style={{ display: 'flex', gap: 6, alignItems: 'center', margin: 0 }}>
                <input
                  type="checkbox"
                  style={{ width: 'auto' }}
                  checked={p.isBreak === true}
                  onChange={(e) => setDraftPeriods((list) => list.map((x, j) => (
                    j === idx ? { ...x, isBreak: e.target.checked } : x
                  )))}
                />
                Break
              </label>
              <button
                type="button"
                className="link"
                style={{ color: 'var(--bad)' }}
                onClick={() => setDraftPeriods((list) => list.filter((_, j) => j !== idx))}
              >
                remove
              </button>
            </div>
          ))}
          <div className="btn-row">
            <button
              type="button"
              className="ghost"
              onClick={() => {
                const nextNo = (draftPeriods.reduce((m, p) => Math.max(m, p.periodNo), 0)) + 1;
                setDraftPeriods((list) => [
                  ...list,
                  { periodNo: nextNo, label: `Period ${nextNo}`, startTime: '15:00', endTime: '15:45', isBreak: false },
                ]);
              }}
            >
              + Add period
            </button>
            <button type="button" disabled={saving} onClick={() => void saveBellSchedule()}>
              {saving ? 'Saving…' : 'Save bell schedule'}
            </button>
            <button
              type="button"
              className="link"
              onClick={() => setDraftPeriods(DEFAULT_PERIODS)}
            >
              reset to defaults
            </button>
          </div>
        </div>
      )}

      {isAdmin && editingSlot && viewMode === 'section' && (
        <div className="card no-print">
          <h2>
            {selectedClass?.displayName} · {dayLabel(editingSlot.day)} · Period {editingSlot.periodNo}
          </h2>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ flex: '2 1 200px' }}>
              <label htmlFor="sl-sub">Subject</label>
              <select
                id="sl-sub"
                value={slotSubjectId}
                onChange={(e) => setSlotSubjectId(e.target.value)}
              >
                <option value="">— pick subject —</option>
                {classSubjects.map((s) => (
                  <option key={s.subjectId} value={s.subjectId}>
                    {s.subjectName}{s.isOptional ? ' (4th)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ flex: '2 1 200px' }}>
              <label htmlFor="sl-tch">Teacher (optional)</label>
              <select
                id="sl-tch"
                value={slotTeacherEmail}
                onChange={(e) => setSlotTeacherEmail(e.target.value)}
              >
                <option value="">— unassigned —</option>
                {selectableTeachers.map((t) => (
                  <option key={t.email} value={t.email}>{t.name}</option>
                ))}
              </select>
            </div>
            <div style={{ flex: '1 1 140px' }}>
              <label htmlFor="sl-rm">Room (optional)</label>
              <input
                id="sl-rm"
                list="cr-rooms"
                placeholder="e.g. Room 101"
                value={slotRoom}
                onChange={(e) => setSlotRoom(e.target.value)}
              />
              <datalist id="cr-rooms">
                {rooms.map((r) => <option key={r.roomId} value={r.roomName} />)}
              </datalist>
            </div>
          </div>

          {slotConflicts.length > 0 && (
            <div className="err" style={{ marginTop: 10 }}>
              {slotConflicts.map((msg, i) => <div key={i}>{msg}</div>)}
            </div>
          )}

          <div className="btn-row">
            <button
              type="button"
              disabled={saving || slotConflicts.length > 0}
              onClick={() => void saveSlot()}
            >
              {saving ? 'Saving…' : 'Save period'}
            </button>
            {slotMap.has(`${editingSlot.day}|${editingSlot.periodNo}`) && (
              <button
                type="button"
                className="ghost"
                style={{ color: 'var(--bad)' }}
                disabled={saving}
                onClick={() => void removeSlot(editingSlot.day, editingSlot.periodNo)}
              >
                Clear period
              </button>
            )}
            <button type="button" className="link" onClick={() => setEditingSlot(null)}>
              cancel
            </button>
          </div>
        </div>
      )}

      {busy ? (
        <div className="card"><p className="muted" style={{ margin: 0 }}>Loading class routine…</p></div>
      ) : viewMode === 'section' ? (
        <div className="card">
          <div style={{ marginBottom: 10 }}>
            <h2 style={{ margin: 0 }}>
              {selectedClass ? `${selectedClass.displayName} — Weekly Class Routine` : 'Weekly Class Routine'}
            </h2>
            {isAdmin && (
              <p className="muted small no-print" style={{ margin: '4px 0 0' }}>
                Click any period cell below to assign or change its subject, teacher, and room.
              </p>
            )}
          </div>

          <div className="scroll-x">
            <table className="grid">
              <thead>
                <tr>
                  <th>Day</th>
                  {periods.map((p) => (
                    <th key={p.periodNo}>
                      <div>{p.label}</div>
                      <div className="small muted" style={{ fontWeight: 'normal' }}>
                        {p.startTime}–{p.endTime}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {weekDays.map((day) => (
                  <tr key={day}>
                    <td><strong>{dayLabel(day)}</strong></td>
                    {periods.map((p) => {
                      if (p.isBreak) {
                        return (
                          <td key={p.periodNo} className="muted small" style={{ textAlign: 'center', fontStyle: 'italic' }}>
                            {p.label}
                          </td>
                        );
                      }
                      const entry = slotMap.get(`${day}|${p.periodNo}`);
                      const isEditing = editingSlot?.day === day && editingSlot.periodNo === p.periodNo;
                      return (
                        <td
                          key={p.periodNo}
                          onClick={isAdmin ? () => openCellEditor(day, p.periodNo) : undefined}
                          style={{
                            cursor: isAdmin ? 'pointer' : undefined,
                            outline: isEditing ? '2px solid var(--accent)' : undefined,
                            verticalAlign: 'top',
                          }}
                        >
                          {entry ? (
                            <div>
                              <strong style={{ display: 'block' }}>{entry.subjectName}</strong>
                              {entry.teacherName && (
                                <span className="small muted" style={{ display: 'block' }}>
                                  {entry.teacherName}
                                </span>
                              )}
                              {entry.room && (
                                <span className="small muted" style={{ display: 'block' }}>
                                  {entry.room}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="muted small">{isAdmin ? '+ set' : '—'}</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="card">
          <h2>
            {selectedTeacherName
              ? `${selectedTeacherName} — Weekly Teaching Schedule (${teacherSlots.length} period${teacherSlots.length === 1 ? '' : 's'})`
              : 'Teacher Routine'}
          </h2>
          {teacherSlots.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              No class periods assigned to {selectedTeacherName || 'this teacher'} yet.
            </p>
          ) : (
            <div className="scroll-x">
              <table className="grid">
                <thead>
                  <tr>
                    <th>Day</th>
                    <th>Period</th>
                    <th>Time</th>
                    <th>Section</th>
                    <th>Subject</th>
                    <th>Room</th>
                  </tr>
                </thead>
                <tbody>
                  {teacherSlots.map((s) => {
                    const pInfo = periods.find((p) => p.periodNo === s.periodNo);
                    return (
                      <tr key={`${s.day}-${s.periodNo}-${s.classId}`}>
                        <td><strong>{dayLabel(s.day)}</strong></td>
                        <td>{pInfo?.label ?? `Period ${s.periodNo}`}</td>
                        <td className="small muted">
                          {pInfo ? `${pInfo.startTime}–${pInfo.endTime}` : '—'}
                        </td>
                        <td>{classMap.get(s.classId)?.displayName ?? s.classId}</td>
                        <td><strong>{s.subjectName}</strong></td>
                        <td>{s.room || <span className="muted">—</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
