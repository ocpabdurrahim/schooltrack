import { isAdminRole } from '../data/roles';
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
import {
  bi, fmtNum, subjectDisplayName, tr, trClassName, useLang, type Lang,
} from '../i18n';

const DAY_BN: Record<string, string> = {
  SUN: 'রবিবার', MON: 'সোমবার', TUE: 'মঙ্গলবার', WED: 'বুধবার',
  THU: 'বৃহস্পতিবার', FRI: 'শুক্রবার', SAT: 'শনিবার',
};

function dayText(day: WeekDayCode, lang: Lang): string {
  return bi(dayLabel(day), DAY_BN[day] ?? dayLabel(day), lang);
}

/** Period labels are admin-typed ("Period 1", "Tiffin"); translate the
 *  handful of words they are made of, leave anything else as typed. */
function periodText(label: string, lang: Lang): string {
  if (lang === 'en') return label;
  const m = label.trim().match(/^Period\s+(\d+)$/i);
  if (m) return `${fmtNum(m[1], lang)} নং পিরিয়ড`;
  if (/^tiffin$/i.test(label.trim())) return 'টিফিন';
  if (/^(break|recess)$/i.test(label.trim())) return 'বিরতি';
  return fmtNum(label, lang);
}

function roomText(room: string, lang: Lang): string {
  if (lang === 'en') return room;
  return fmtNum(room.replace(/^Room\s+/i, 'কক্ষ '), lang);
}

export default function ClassRoutine() {
  const lang = useLang();
  const { access } = useAuth();
  const [params] = useSearchParams();
  const isAdmin = access.kind === 'staff' && isAdminRole(access.role);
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
        if (live) setProblem(bi('Could not load the class routine.', 'ক্লাস রুটিন লোড করা যায়নি।', lang));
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
      (m) => m.active && (m.role === 'TEACHER' || m.role === 'CLASS_TEACHER' || isAdminRole(m.role)),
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
      (cid) => trClassName(classMap.get(cid)?.displayName ?? cid, lang),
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
      setProblem(bi('Pick a subject for this period.', 'এই পিরিয়ডের জন্য একটি বিষয় বেছে নিন।', lang));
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
      setNote(bi(
        `Saved ${subj?.subjectName ?? slotSubjectId} on ${dayLabel(editingSlot.day)}, Period ${editingSlot.periodNo}.`,
        `${dayText(editingSlot.day, lang)} ${fmtNum(editingSlot.periodNo, lang)} নং পিরিয়ডে ${subjectDisplayName(subj?.subjectName ?? slotSubjectId, lang)} সংরক্ষিত হয়েছে।`,
        lang,
      ));
      setEditingSlot(null);
    } catch {
      setProblem(bi('Could not save this period. Only an administrator may edit the class routine.', 'এই পিরিয়ড সংরক্ষণ করা যায়নি। শুধু অ্যাডমিন ক্লাস রুটিন সম্পাদনা করতে পারেন।', lang));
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
      setNote(bi(
        `Cleared Period ${periodNo} on ${dayLabel(day)}.`,
        `${dayText(day, lang)} ${fmtNum(periodNo, lang)} নং পিরিয়ড খালি করা হয়েছে।`,
        lang,
      ));
    } catch {
      setProblem(bi('Could not clear that period.', 'ওই পিরিয়ড খালি করা যায়নি।', lang));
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
      setNote(bi(
        `Cleared all periods for ${selectedClass.displayName}.`,
        `${trClassName(selectedClass.displayName, lang)}-এর সব পিরিয়ড খালি করা হয়েছে।`,
        lang,
      ));
    } catch {
      setProblem(bi('Could not clear this section routine.', 'এই শাখার রুটিন খালি করা যায়নি।', lang));
    } finally {
      setSaving(false);
    }
  }

  async function saveBellSchedule() {
    if (draftPeriods.length === 0) {
      setProblem(bi('Keep at least one period.', 'অন্তত একটি পিরিয়ড রাখুন।', lang));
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
      setNote(bi('Updated period schedule.', 'পিরিয়ডের সময়সূচি হালনাগাদ হয়েছে।', lang));
    } catch {
      setProblem(bi('Could not save bell schedule.', 'ঘণ্টার সময়সূচি সংরক্ষণ করা যায়নি।', lang));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="wrap">
      <div className="card no-print">
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <h1 style={{ marginBottom: 4 }}>{tr('Class routine', lang)}</h1>
            <h2 style={{ margin: 0 }}>
              {bi('Weekly period timetable by section and teacher', 'শাখা ও শিক্ষক অনুযায়ী সাপ্তাহিক পিরিয়ডের সময়সূচি', lang)}
              {isStaff && <>{' · '}<Link to="/subjects">{tr('Subjects', lang)}</Link></>}
            </h2>
          </div>
          <div className="btn-row" style={{ marginTop: 0 }}>
            <button
              type="button"
              className={viewMode === 'section' ? '' : 'ghost'}
              style={{ marginTop: 0 }}
              onClick={() => setViewMode('section')}
            >
              {bi('By section', 'শাখা অনুযায়ী', lang)}
            </button>
            {isStaff && (
              <button
                type="button"
                className={viewMode === 'teacher' ? '' : 'ghost'}
                style={{ marginTop: 0 }}
                onClick={() => setViewMode('teacher')}
              >
                {bi('By teacher', 'শিক্ষক অনুযায়ী', lang)}
              </button>
            )}
            <button
              type="button"
              className="ghost"
              style={{ marginTop: 0 }}
              onClick={() => window.print()}
            >
              {tr('Print', lang)}
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 12, alignItems: 'flex-end' }}>
          {viewMode === 'section' ? (
            <div style={{ flex: '2 1 220px' }}>
              <label htmlFor="cr-cls">{tr('Section', lang)}</label>
              <select
                id="cr-cls"
                value={classId}
                onChange={(e) => { setClassId(e.target.value); setEditingSlot(null); }}
              >
                {classes.map((c) => (
                  <option key={c.classId} value={c.classId}>{trClassName(c.displayName, lang)}</option>
                ))}
              </select>
            </div>
          ) : (
            <div style={{ flex: '2 1 220px' }}>
              <label htmlFor="cr-tch">{tr('Teacher', lang)}</label>
              <select
                id="cr-tch"
                value={teacherEmail}
                onChange={(e) => setTeacherEmail(e.target.value)}
              >
                {selectableTeachers.length === 0 && <option value="">{bi('No teachers listed yet', 'এখনো কোনো শিক্ষক তালিকাভুক্ত নেই', lang)}</option>}
                {selectableTeachers.map((t) => (
                  <option key={t.email} value={t.email}>
                    {t.name}{t.email === myEmail ? bi(' (me)', ' (আমি)', lang) : ''}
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
                {periodsOpen ? bi('Close bell schedule', 'ঘণ্টার সময়সূচি বন্ধ করুন', lang) : bi('Bell schedule / periods', 'ঘণ্টার সময়সূচি / পিরিয়ড', lang)}
              </button>
              {viewMode === 'section' && selectedClass && routine.slots.some((s) => s.classId === classId) && (
                <button
                  type="button"
                  className="ghost"
                  style={{ marginTop: 0, color: 'var(--bad)' }}
                  disabled={saving}
                  onClick={() => void clearSection()}
                >
                  {bi(`Clear ${selectedClass.displayName}`, `${trClassName(selectedClass.displayName, lang)} খালি করুন`, lang)}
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
          <h2>{bi('Bell schedule & periods', 'ঘণ্টার সময়সূচি ও পিরিয়ড', lang)}</h2>
          <p className="muted small">
            {bi('Set the periods and timings for the whole school. Tick', 'পুরো বিদ্যালয়ের পিরিয়ড ও সময় নির্ধারণ করুন। টিফিন / বিরতির পিরিয়ডে', lang)}{' '}
            <strong>{bi('Break', 'বিরতি', lang)}</strong>{' '}
            {bi('on Tiffin / Recess periods.', 'ঘরে টিক দিন।', lang)}
          </p>
          {draftPeriods.map((p, idx) => (
            <div key={idx} style={{
              display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8,
            }}>
              <input
                type="number"
                value={p.periodNo}
                style={{ width: 65, margin: 0 }}
                title={bi('Period number', 'পিরিয়ড নম্বর', lang)}
                onChange={(e) => setDraftPeriods((list) => list.map((x, j) => (
                  j === idx ? { ...x, periodNo: Number(e.target.value) || 1 } : x
                )))}
              />
              <input
                value={p.label}
                placeholder={bi('Period label', 'পিরিয়ডের নাম', lang)}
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
                {bi('Break', 'বিরতি', lang)}
              </label>
              <button
                type="button"
                className="link"
                style={{ color: 'var(--bad)' }}
                onClick={() => setDraftPeriods((list) => list.filter((_, j) => j !== idx))}
              >
                {tr('remove', lang)}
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
              {bi('+ Add period', '+ পিরিয়ড যোগ করুন', lang)}
            </button>
            <button type="button" disabled={saving} onClick={() => void saveBellSchedule()}>
              {saving ? tr('Saving…', lang) : bi('Save bell schedule', 'ঘণ্টার সময়সূচি সংরক্ষণ করুন', lang)}
            </button>
            <button
              type="button"
              className="link"
              onClick={() => setDraftPeriods(DEFAULT_PERIODS)}
            >
              {bi('reset to defaults', 'পূর্বনির্ধারিত অবস্থায় ফেরান', lang)}
            </button>
          </div>
        </div>
      )}

      {isAdmin && editingSlot && viewMode === 'section' && (
        <div className="card no-print">
          <h2>
            {selectedClass ? trClassName(selectedClass.displayName, lang) : ''} · {dayText(editingSlot.day, lang)} ·{' '}
            {bi(`Period ${editingSlot.periodNo}`, `${fmtNum(editingSlot.periodNo, lang)} নং পিরিয়ড`, lang)}
          </h2>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ flex: '2 1 200px' }}>
              <label htmlFor="sl-sub">{tr('Subject', lang)}</label>
              <select
                id="sl-sub"
                value={slotSubjectId}
                onChange={(e) => setSlotSubjectId(e.target.value)}
              >
                <option value="">{bi('— pick subject —', '— বিষয় বেছে নিন —', lang)}</option>
                {classSubjects.map((s) => (
                  <option key={s.subjectId} value={s.subjectId}>
                    {subjectDisplayName(s.subjectName, lang)}{s.isOptional ? bi(' (4th)', ' (৪র্থ)', lang) : ''}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ flex: '2 1 200px' }}>
              <label htmlFor="sl-tch">{bi('Teacher (optional)', 'শিক্ষক (ঐচ্ছিক)', lang)}</label>
              <select
                id="sl-tch"
                value={slotTeacherEmail}
                onChange={(e) => setSlotTeacherEmail(e.target.value)}
              >
                <option value="">{bi('— unassigned —', '— নির্ধারিত নয় —', lang)}</option>
                {selectableTeachers.map((t) => (
                  <option key={t.email} value={t.email}>{t.name}</option>
                ))}
              </select>
            </div>
            <div style={{ flex: '1 1 140px' }}>
              <label htmlFor="sl-rm">{bi('Room (optional)', 'কক্ষ (ঐচ্ছিক)', lang)}</label>
              <input
                id="sl-rm"
                list="cr-rooms"
                placeholder={bi('e.g. Room 101', 'যেমন কক্ষ ১০১', lang)}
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
              {saving ? tr('Saving…', lang) : bi('Save period', 'পিরিয়ড সংরক্ষণ করুন', lang)}
            </button>
            {slotMap.has(`${editingSlot.day}|${editingSlot.periodNo}`) && (
              <button
                type="button"
                className="ghost"
                style={{ color: 'var(--bad)' }}
                disabled={saving}
                onClick={() => void removeSlot(editingSlot.day, editingSlot.periodNo)}
              >
                {bi('Clear period', 'পিরিয়ড খালি করুন', lang)}
              </button>
            )}
            <button type="button" className="link" onClick={() => setEditingSlot(null)}>
              {bi('cancel', 'বাতিল', lang)}
            </button>
          </div>
        </div>
      )}

      {busy ? (
        <div className="card"><p className="muted" style={{ margin: 0 }}>{bi('Loading class routine…', 'ক্লাস রুটিন লোড হচ্ছে…', lang)}</p></div>
      ) : viewMode === 'section' ? (
        <div className="card">
          <div style={{ marginBottom: 10 }}>
            <h2 style={{ margin: 0 }}>
              {selectedClass
                ? bi(`${selectedClass.displayName} — Weekly Class Routine`, `${trClassName(selectedClass.displayName, lang)} — সাপ্তাহিক ক্লাস রুটিন`, lang)
                : bi('Weekly Class Routine', 'সাপ্তাহিক ক্লাস রুটিন', lang)}
            </h2>
            {isAdmin && (
              <p className="muted small no-print" style={{ margin: '4px 0 0' }}>
                {bi('Click any period cell below to assign or change its subject, teacher, and room.', 'বিষয়, শিক্ষক ও কক্ষ নির্ধারণ বা পরিবর্তন করতে নিচের যেকোনো পিরিয়ডের ঘরে ক্লিক করুন।', lang)}
              </p>
            )}
          </div>

          <div className="scroll-x">
            <table className="grid">
              <thead>
                <tr>
                  <th>{bi('Day', 'বার', lang)}</th>
                  {periods.map((p) => (
                    <th key={p.periodNo}>
                      <div>{periodText(p.label, lang)}</div>
                      <div className="small muted" style={{ fontWeight: 'normal' }}>
                        {fmtNum(p.startTime, lang)}–{fmtNum(p.endTime, lang)}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {weekDays.map((day) => (
                  <tr key={day}>
                    <td><strong>{dayText(day, lang)}</strong></td>
                    {periods.map((p) => {
                      if (p.isBreak) {
                        return (
                          <td key={p.periodNo} className="muted small" style={{ textAlign: 'center', fontStyle: 'italic' }}>
                            {periodText(p.label, lang)}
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
                              <strong style={{ display: 'block' }}>{subjectDisplayName(entry.subjectName, lang)}</strong>
                              {entry.teacherName && (
                                <span className="small muted" style={{ display: 'block' }}>
                                  {entry.teacherName}
                                </span>
                              )}
                              {entry.room && (
                                <span className="small muted" style={{ display: 'block' }}>
                                  {roomText(entry.room, lang)}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="muted small">{isAdmin ? bi('+ set', '+ নির্ধারণ করুন', lang) : '—'}</span>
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
              ? bi(
                  `${selectedTeacherName} — Weekly Teaching Schedule (${teacherSlots.length} period${teacherSlots.length === 1 ? '' : 's'})`,
                  `${selectedTeacherName} — সাপ্তাহিক পাঠদানের সময়সূচি (${fmtNum(teacherSlots.length, lang)}টি পিরিয়ড)`,
                  lang,
                )
              : bi('Teacher Routine', 'শিক্ষকের রুটিন', lang)}
          </h2>
          {teacherSlots.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              {bi(
                `No class periods assigned to ${selectedTeacherName || 'this teacher'} yet.`,
                `${selectedTeacherName || 'এই শিক্ষক'}-এর জন্য এখনো কোনো ক্লাস পিরিয়ড নির্ধারিত হয়নি।`,
                lang,
              )}
            </p>
          ) : (
            <div className="scroll-x">
              <table className="grid">
                <thead>
                  <tr>
                    <th>{bi('Day', 'বার', lang)}</th>
                    <th>{bi('Period', 'পিরিয়ড', lang)}</th>
                    <th>{bi('Time', 'সময়', lang)}</th>
                    <th>{tr('Section', lang)}</th>
                    <th>{tr('Subject', lang)}</th>
                    <th>{bi('Room', 'কক্ষ', lang)}</th>
                  </tr>
                </thead>
                <tbody>
                  {teacherSlots.map((s) => {
                    const pInfo = periods.find((p) => p.periodNo === s.periodNo);
                    return (
                      <tr key={`${s.day}-${s.periodNo}-${s.classId}`}>
                        <td><strong>{dayText(s.day, lang)}</strong></td>
                        <td>{periodText(pInfo?.label ?? `Period ${s.periodNo}`, lang)}</td>
                        <td className="small muted">
                          {pInfo ? `${fmtNum(pInfo.startTime, lang)}–${fmtNum(pInfo.endTime, lang)}` : '—'}
                        </td>
                        <td>{trClassName(classMap.get(s.classId)?.displayName ?? s.classId, lang)}</td>
                        <td><strong>{subjectDisplayName(s.subjectName, lang)}</strong></td>
                        <td>{s.room ? roomText(s.room, lang) : <span className="muted">—</span>}</td>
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
