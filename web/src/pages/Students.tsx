import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import {
  type SchoolClass,
  effectiveAttendanceMonthStart,
  effectiveAttendanceStartDate,
  formatClassLabel,
  listClasses,
  todayInDhaka,
} from '../data/attendance';
import { type SchoolSettings, getSettings, saveStudentEdits } from '../data/admin';
import { loadArchiveCohort } from '../data/archive';
import {
  canEditStudentInClass,
  managedClassesFor,
  studentMatchesSession,
} from '../data/classteacher';
import { normalizeSessionYear } from '../data/session';
import { type AttendanceTotal, attendanceTotals, marksBetween } from '../data/attendanceReports';
import { type Subject, listSubjects } from '../data/exams';
import { type Dues, currentYear, duesFor, money } from '../data/fees';
import { normalGroup } from '../data/groups';
import { type StudentDetail, findStudents } from '../data/people';
import { normalPrivilege } from '../data/privileges';
import { normalReligion } from '../data/religions';
import { normalStudentStatus } from '../data/studentstatus';
import {
  EMPTY_FILTERS,
  type StudentFilters,
  UNSET,
  activeFilterCount,
  filterOptionsFor,
  filterStudents,
  hasChoices,
  normalSex,
  sexLabel,
  studentExportRows,
} from '../data/studentsearch';
import { safeFileName, save as saveFile, workbookOf } from '../data/xlsx';
import { bi, fmtNum, transliterateNameToBn, tr, trClassName, useLang } from '../i18n';

/**
 * The student list, with the figures the office is usually about to look up
 * anyway: which stream the child is in, how much of the register they have
 * been present for, and what is still owed.
 *
 * Those two figures are the reason this page is careful about WHEN it fetches
 * them. Attendance is one query per section, so it waits until a section is
 * chosen rather than pulling a year of marks for the whole school; the money
 * is three queries for everybody at once, however many students there are.
 * A list that cost a read per student would be fine at 78 and unusable at 400.
 *
 * Filtering by text or by group, sex, religion, 4th subject, fee privilege and
 * blood group happens in memory over the loaded list so typing or switching
 * filters never triggers extra Firestore reads.
 */
export default function Students({ archiveSession }: { archiveSession?: string } = {}) {
  const lang = useLang();
  const { access } = useAuth();
  const mayEdit = access.kind === 'staff' && (access.role === 'ADMIN' || access.role === 'OFFICE');
  // ADMIN and ACCOUNTS only, exactly as the rules have it: /payments is closed
  // to OFFICE, so offering them the columns would only earn a refusal.
  const maySeeMoney = access.kind === 'staff'
    && (access.role === 'ADMIN' || access.role === 'ACCOUNTS' || access.role === 'CLASS_TEACHER');

  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [classesLoaded, setClassesLoaded] = useState(false);
  const [activeSession, setActiveSession] = useState('');
  const [schoolSettings, setSchoolSettings] = useState<SchoolSettings | null>(null);
  const isClassTeacherOnly = access.kind === 'staff' && access.role === 'CLASS_TEACHER';
  const myManagedClasses = isClassTeacherOnly ? managedClassesFor(access, classes) : [];
  const visibleClasses = isClassTeacherOnly ? myManagedClasses : classes;
  const mayAddScoped = mayEdit
    || (isClassTeacherOnly && myManagedClasses.length > 0);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classId, setClassId] = useState('');
  const [filters, setFilters] = useState<StudentFilters>(EMPTY_FILTERS);
  const [includeLeft, setIncludeLeft] = useState(false);
  const [since, setSince] = useState<'month' | 'year'>('month');
  const [allRows, setAllRows] = useState<StudentDetail[]>([]);
  const [attendance, setAttendance] = useState<Map<string, AttendanceTotal>>(new Map());
  const [fees, setFees] = useState<Map<string, Dues>>(new Map());
  const [busy, setBusy] = useState(true);
  const [extras, setExtras] = useState(false);
  const [problem, setProblem] = useState('');
  const [editingBn, setEditingBn] = useState(false);
  const [bnDrafts, setBnDrafts] = useState<Record<string, string>>({});
  const [bnSaving, setBnSaving] = useState(false);
  const [bnNote, setBnNote] = useState('');

  const canEditRow = (s: StudentDetail) => mayEdit || canEditStudentInClass(access, s.classId, classes);

  function startEditBanglaNames() {
    const next: Record<string, string> = {};
    for (const s of allRows) {
      if (!canEditRow(s)) continue;
      next[s.studentId] = s.fullNameBn?.trim() || transliterateNameToBn(s.fullName);
    }
    setBnDrafts(next);
    setBnNote('');
    setEditingBn(true);
  }

  function refillEmptyBanglaDrafts() {
    setBnDrafts((prev) => {
      const next = { ...prev };
      for (const s of allRows) {
        if (!canEditRow(s)) continue;
        if (!(next[s.studentId] ?? '').trim()) {
          next[s.studentId] = transliterateNameToBn(s.fullName);
        }
      }
      return next;
    });
  }

  async function saveBanglaNames() {
    const updates: { id: string; value: string }[] = [];
    for (const s of allRows) {
      if (!canEditRow(s)) continue;
      if (!(s.studentId in bnDrafts)) continue;
      const nextVal = bnDrafts[s.studentId].trim();
      const prevVal = (s.fullNameBn ?? '').trim();
      if (nextVal !== prevVal) {
        updates.push({ id: s.studentId, value: nextVal });
      }
    }
    if (updates.length === 0) {
      setEditingBn(false);
      setBnNote(bi('No Bangla name changes to save.', 'সংরক্ষণের মতো কোনো পরিবর্তন নেই।', lang));
      return;
    }
    setBnSaving(true);
    setProblem('');
    setBnNote('');
    try {
      for (const u of updates) {
        await saveStudentEdits(u.id, { fullNameBn: u.value });
      }
      const byId = new Map(updates.map((u) => [u.id, u.value]));
      setAllRows((prev) => prev.map((s) => (
        byId.has(s.studentId)
          ? { ...s, fullNameBn: byId.get(s.studentId) || undefined }
          : s
      )));
      setEditingBn(false);
      setBnNote(bi(
        `Saved ${updates.length} Bangla name${updates.length === 1 ? '' : 's'}.`,
        `${fmtNum(updates.length, lang)}টি বাংলা নাম সংরক্ষিত হয়েছে।`,
        lang,
      ));
    } catch {
      setProblem('Could not save some Bangla names.');
    } finally {
      setBnSaving(false);
    }
  }

  useEffect(() => {
    Promise.all([listClasses(), getSettings().catch(() => null)])
      .then(([cs, settings]) => {
        setClasses(cs);
        setSchoolSettings(settings);
        setActiveSession(archiveSession ?? normalizeSessionYear(settings?.sessionLabel, ''));
        if (access.kind === 'staff' && access.role === 'CLASS_TEACHER') {
          const mine = managedClassesFor(access, cs);
          setClassId((prev) => (mine.some((c) => c.classId === prev) ? prev : (mine[0]?.classId ?? '')));
        }
      })
      .catch(() => {})
      .finally(() => setClassesLoaded(true));
    listSubjects().then(setSubjects).catch(() => {});
  }, [access, archiveSession]);

  useEffect(() => {
    if ((isClassTeacherOnly || Boolean(archiveSession)) && !classesLoaded) return;
    let live = true;
    setBusy(true);
    const loadStudents = archiveSession
      ? loadArchiveCohort(archiveSession, maySeeMoney).then((cohort) => {
          const myIds = new Set(myManagedClasses.map((c) => c.classId));
          return cohort.filter((s) => {
            if (isClassTeacherOnly && !myIds.has(s.classId)) return false;
            if (classId && s.classId !== classId) return false;
            if (!includeLeft) {
              const st = normalStudentStatus(s);
              if (st === 'Pending' || st === 'Left on TC') return false;
            }
            return true;
          });
        })
      : isClassTeacherOnly
        ? (classId
          ? findStudents(classId, '', includeLeft)
          : myManagedClasses.length > 0
            ? Promise.all(myManagedClasses.map((c) => findStudents(c.classId, '', includeLeft))).then((lots) => lots.flat())
            : Promise.resolve([] as StudentDetail[]))
        : findStudents(classId || null, '', includeLeft);
    loadStudents
      .then((r) => {
        if (!live) return;
        const scoped = !archiveSession && isClassTeacherOnly
          ? r.filter((s) => studentMatchesSession(s.session, activeSession))
          : r;
        setAllRows(scoped);
        setProblem('');
      })
      .catch(() => { if (live) setProblem('Could not read the student list.'); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [classId, includeLeft, isClassTeacherOnly, classesLoaded, classes, activeSession, archiveSession, maySeeMoney]);

  const options = useMemo(() => filterOptionsFor(allRows), [allRows]);
  const rows = useMemo(() => filterStudents(allRows, filters), [allRows, filters]);
  const filterCount = activeFilterCount(filters);
  const narrowed = filterCount > 0 || filters.text.trim() !== '';

  const subjectName = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of subjects) map.set(s.subjectId, s.subjectName);
    return map;
  }, [subjects]);

  // Attendance, once there is a section to fetch it for: it is one query per
  // section, and a year of marks for the whole school is not worth pulling to
  // decorate a list. Separate from the filters so typing a name or picking a
  // group never waits on Firestore.
  useEffect(() => {
    if (!classId || allRows.length === 0) { setAttendance(new Map()); return; }
    let live = true;
    setExtras(true);
    const today = todayInDhaka();
    const to = archiveSession ? `${archiveSession}-12-31` : today;
    const from = archiveSession
      ? (since === 'year' ? `${archiveSession}-01-01` : `${archiveSession}-12-01`)
      : (since === 'year'
        ? effectiveAttendanceStartDate(today, schoolSettings)
        : effectiveAttendanceMonthStart(today, schoolSettings));
    marksBetween(classId, from, to)
      .then((m) => { if (live) setAttendance(attendanceTotals(allRows, m)); })
      .catch(() => { if (live) setProblem('The list is here, but attendance could not be read.'); })
      .finally(() => { if (live) setExtras(false); });
    return () => { live = false; };
  }, [classId, allRows, since, schoolSettings, archiveSession]);

  // The money, for anybody allowed to see it. Three queries however many
  // students are listed, so this one does not need a section first.
  useEffect(() => {
    if (!maySeeMoney || !classesLoaded || allRows.length === 0) {
      setFees(new Map());
      return;
    }
    let live = true;
    duesFor(allRows, activeSession || currentYear())
      .then((d) => { if (live) setFees(new Map(d.map((x) => [x.student.studentId, x]))); })
      .catch(() => { if (live) setProblem('The list is here, but the fees could not be read.'); });
    return () => { live = false; };
  }, [allRows, maySeeMoney, classesLoaded, activeSession]);

  const setFilter = <K extends keyof StudentFilters>(key: K, value: StudentFilters[K]) =>
    setFilters((prev) => ({ ...prev, [key]: value }));

  const showSession = hasChoices(options.sessions) || (filters.session ?? '') !== '';
  const showGroup = hasChoices(options.groups) || filters.group !== '';
  const showGender = hasChoices(options.genders) || filters.gender !== '';
  const showReligion = hasChoices(options.religions) || filters.religion !== '';
  const showOptional = hasChoices(options.optionals) || filters.optionalSubjectId !== '';
  const showPrivilege = hasChoices(options.privileges) || filters.privilege !== '';
  const showStatus = hasChoices(options.studentStatuses) || (filters.studentStatus ?? '') !== '';
  const showBlood = hasChoices(options.bloodGroups) || filters.bloodGroup !== '';
  const showAttrRow = showSession || showGroup || showGender || showReligion || showOptional || showPrivilege || showStatus || showBlood;

  const withSelected = (values: string[], selected: string) =>
    selected && selected !== UNSET && !values.includes(selected) ? [...values, selected] : values;

  const headingCount = narrowed && !busy
    ? `${rows.length} of ${allRows.length} student${allRows.length === 1 ? '' : 's'}`
    : `${rows.length} student${rows.length === 1 ? '' : 's'}`;

  function exportExcel() {
    if (rows.length === 0) return;
    const sheetRows = studentExportRows(rows, {
      subjectName,
      attendance,
      includeAttendance: Boolean(classId),
      fees,
      includeMoney: maySeeMoney,
    });
    const sectionLabel = classId
      ? (classes.find((c) => c.classId === classId)?.displayName ?? classId)
      : 'All sections';
    const fileName = `${safeFileName(
      `students ${sectionLabel}${narrowed ? ' filtered' : ''} ${todayInDhaka()}`,
    )}.xlsx`;
    saveFile(
      fileName,
      workbookOf([{ name: 'Students', rows: sheetRows }]),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
  }

  return (
    <div className="wrap">
      <div className="card">
        <h1>Students</h1>
        <h2>{archiveSession ? `Session ${archiveSession} · ` : ''}{busy ? 'Searching…' : headingCount}</h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 240px' }}>
            <label htmlFor="q">Name, roll or registration number</label>
            <input id="q" value={filters.text} onChange={(e) => setFilter('text', e.target.value)}
                   placeholder="Ayesha, or 3, or R-1001" autoComplete="off" />
          </div>
          <div style={{ flex: '1 1 180px' }}>
            <label htmlFor="cls">Section</label>
            <select id="cls" value={classId} onChange={(e) => setClassId(e.target.value)}>
              {(!isClassTeacherOnly || visibleClasses.length > 1) && (
                <option value="">{isClassTeacherOnly ? 'All my sections' : 'All sections'}</option>
              )}
              {visibleClasses.map((c) => (
                <option key={c.classId} value={c.classId}>{c.displayName}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="since">Attendance</label>
            <select id="since" value={since}
                    onChange={(e) => setSince(e.target.value as 'month' | 'year')}>
              <option value="month">{archiveSession ? `Dec ${archiveSession}` : 'This month'}</option>
              <option value="year">{archiveSession ? `Full ${archiveSession}` : 'This year'}</option>
            </select>
          </div>
        </div>

        {showAttrRow && (
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 4 }}>
            {showSession && (
              <div style={{ flex: '1 1 130px' }}>
                <label htmlFor="f-sess">Session</label>
                <select id="f-sess" value={filters.session ?? ''}
                        onChange={(e) => setFilter('session', e.target.value)}>
                  <option value="">Any session</option>
                  {withSelected(options.sessions.values, filters.session ?? '').map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                  {(options.sessions.hasUnset || filters.session === UNSET) && (
                    <option value={UNSET}>Not set</option>
                  )}
                </select>
              </div>
            )}
            {showGroup && (
              <div style={{ flex: '1 1 140px' }}>
                <label htmlFor="f-grp">Group</label>
                <select id="f-grp" value={filters.group}
                        onChange={(e) => setFilter('group', e.target.value)}>
                  <option value="">Any group</option>
                  {withSelected(options.groups.values, filters.group).map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                  {(options.groups.hasUnset || filters.group === UNSET) && (
                    <option value={UNSET}>Not set</option>
                  )}
                </select>
              </div>
            )}
            {showGender && (
              <div style={{ flex: '1 1 120px' }}>
                <label htmlFor="f-sex">Sex</label>
                <select id="f-sex" value={filters.gender}
                        onChange={(e) => setFilter('gender', e.target.value)}>
                  <option value="">Any</option>
                  {withSelected(options.genders.values, filters.gender).map((g) => (
                    <option key={g} value={g}>{sexLabel(g)}</option>
                  ))}
                  {(options.genders.hasUnset || filters.gender === UNSET) && (
                    <option value={UNSET}>Not set</option>
                  )}
                </select>
              </div>
            )}
            {showReligion && (
              <div style={{ flex: '1 1 130px' }}>
                <label htmlFor="f-rel">Religion</label>
                <select id="f-rel" value={filters.religion}
                        onChange={(e) => setFilter('religion', e.target.value)}>
                  <option value="">Any religion</option>
                  {withSelected(options.religions.values, filters.religion).map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                  {(options.religions.hasUnset || filters.religion === UNSET) && (
                    <option value={UNSET}>Not set</option>
                  )}
                </select>
              </div>
            )}
            {showOptional && (
              <div style={{ flex: '1 1 170px' }}>
                <label htmlFor="f-opt">4th subject</label>
                <select id="f-opt" value={filters.optionalSubjectId}
                        onChange={(e) => setFilter('optionalSubjectId', e.target.value)}>
                  <option value="">Any 4th subject</option>
                  {withSelected(options.optionals.values, filters.optionalSubjectId).map((id) => (
                    <option key={id} value={id}>{subjectName.get(id) ?? id}</option>
                  ))}
                  {(options.optionals.hasUnset || filters.optionalSubjectId === UNSET) && (
                    <option value={UNSET}>Not set</option>
                  )}
                </select>
              </div>
            )}
            {showPrivilege && (
              <div style={{ flex: '1 1 150px' }}>
                <label htmlFor="f-priv">Category</label>
                <select id="f-priv" value={filters.privilege}
                        onChange={(e) => setFilter('privilege', e.target.value)}>
                  <option value="">Any category</option>
                  {withSelected(options.privileges.values, filters.privilege).map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
            )}
            {showStatus && (
              <div style={{ flex: '1 1 140px' }}>
                <label htmlFor="f-st">Status</label>
                <select id="f-st" value={filters.studentStatus ?? ''}
                        onChange={(e) => setFilter('studentStatus', e.target.value)}>
                  <option value="">Any status</option>
                  {withSelected(options.studentStatuses.values, filters.studentStatus ?? '').map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </div>
            )}
            {showBlood && (
              <div style={{ flex: '1 1 110px' }}>
                <label htmlFor="f-bg">Blood group</label>
                <select id="f-bg" value={filters.bloodGroup}
                        onChange={(e) => setFilter('bloodGroup', e.target.value)}>
                  <option value="">Any blood</option>
                  {withSelected(options.bloodGroups.values, filters.bloodGroup).map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                  {(options.bloodGroups.hasUnset || filters.bloodGroup === UNSET) && (
                    <option value={UNSET}>Not set</option>
                  )}
                </select>
              </div>
            )}
          </div>
        )}

        <div style={{
          display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', marginTop: 12,
        }}>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: 0 }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={includeLeft}
                   onChange={(e) => setIncludeLeft(e.target.checked)} />
            Include Pending / Left on TC students
          </label>
          {narrowed && (
            <button type="button" className="link"
                    onClick={() => setFilters(EMPTY_FILTERS)}>
              Clear search &amp; filters
            </button>
          )}
          <button
            type="button"
            className="ghost"
            style={{ marginTop: 0, marginLeft: 'auto' }}
            disabled={busy || rows.length === 0}
            onClick={exportExcel}
          >
            Export Excel ({rows.length})
          </button>
        </div>

        {access.kind === 'staff' && access.role === 'CLASS_TEACHER' && (
          <p className="muted small" style={{ marginTop: 12, marginBottom: 0 }}>
            {myManagedClasses.length > 0 ? (
              <>
                Class teacher for <strong>{myManagedClasses.map((c) => c.displayName).join(', ')}</strong>
                {' — '}you can add students and edit anyone in your assigned class.
              </>
            ) : (
              <>
                You have the <strong>Class Teacher</strong> role, but no class is assigned to your
                email yet. Ask an administrator to assign your class on <em>Who can sign in</em> or{' '}
                <em>Classes and sections</em>.
              </>
            )}
          </p>
        )}

        {!archiveSession && (mayEdit || mayAddScoped) && (
          <p style={{ marginTop: 14, marginBottom: 0 }}>
            <Link to="/students/new">Add a student</Link>
            {' · '}
            <Link to="/students/batch">Add many at once</Link>
            {mayEdit && (
              <>
                {' · '}
                <Link to="/students/bulk">Edit multiple students</Link>
              </>
            )}
          </p>
        )}
      </div>

      {problem && <div className="card"><div className="err">{problem}</div></div>}

      <div className="card">
        {!busy && rows.some(canEditRow) && (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
            {!editingBn ? (
              <button type="button" className="ghost" style={{ marginTop: 0 }} onClick={startEditBanglaNames}>
                {bi('Fill & Edit Bangla names', 'বাংলা নাম পূরণ ও সম্পাদনা', lang)}
              </button>
            ) : (
              <>
                <button type="button" style={{ marginTop: 0 }} disabled={bnSaving} onClick={() => void saveBanglaNames()}>
                  {bnSaving
                    ? bi('Saving…', 'সংরক্ষণ হচ্ছে…', lang)
                    : bi('Save Bangla names', 'বাংলা নাম সংরক্ষণ', lang)}
                </button>
                <button type="button" className="ghost" style={{ marginTop: 0 }} disabled={bnSaving} onClick={refillEmptyBanglaDrafts}>
                  {bi('Fill blank with transliteration', 'খালি ঘর স্বয়ংক্রিয়ভাবে পূরণ', lang)}
                </button>
                <button type="button" className="ghost" style={{ marginTop: 0 }} disabled={bnSaving} onClick={() => setEditingBn(false)}>
                  {bi('Cancel', 'বাতিল', lang)}
                </button>
              </>
            )}
            {bnNote && <span style={{ color: 'var(--accent)', fontSize: 13.5, fontWeight: 600 }}>{bnNote}</span>}
          </div>
        )}

        {!busy && rows.length === 0 && (
          <p style={{ color: 'var(--muted)', margin: 0 }}>
            Nobody matches that.
            {narrowed && (
              <>
                {' '}
                <button type="button" className="link"
                        onClick={() => setFilters(EMPTY_FILTERS)}>
                  Show all {allRows.length}
                </button>
              </>
            )}
          </p>
        )}

        {rows.length > 0 && (
          <table className="stu">
            <thead>
              <tr>
                <th>{tr('Roll', lang)}</th>
                <th>{tr('Name', lang)}</th>
                <th>{bi('Bangla Name', 'বাংলা নাম', lang)}</th>
                <th>{tr('Class', lang)}</th>
                <th>{tr('Session', lang)}</th>
                <th>{tr('Group', lang)}</th>
                <th>{tr('Category', lang)}</th>
                <th>{tr('Status', lang)}</th>
                <th className="num">
                  {bi('Days present', 'উপস্থিত দিন', lang)}
                  <small>{since === 'year' ? bi('this year', 'এই বছর', lang) : bi('this month', 'এই মাস', lang)}</small>
                </th>
                {maySeeMoney && <th className="num">{bi('Paid', 'পরিশোধিত', lang)}</th>}
                {maySeeMoney && <th className="num">{tr('Due', lang)}</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => {
                const a = attendance.get(s.studentId);
                const m = fees.get(s.studentId);
                // Below 70% is the figure the school chases, so it is the one
                // worth seeing from across the room.
                const thin = a?.percent !== null && a !== undefined && a.percent < 70;
                const grp = normalGroup(s.groupName);
                const sex = normalSex(s.gender);
                const rel = normalReligion(s.religion);
                const priv = normalPrivilege(s.privilege);
                const enrollStatus = normalStudentStatus(s);
                const statusClass = enrollStatus === 'Left on TC'
                  ? 'pill none'
                  : enrollStatus === 'Irregular' || enrollStatus === 'Pending'
                    ? 'pill warn'
                    : 'pill';
                const opt = s.optionalSubjectId
                  ? (subjectName.get(s.optionalSubjectId) ?? s.optionalSubjectId)
                  : '';
                const bg = (s.bloodGroup ?? '').trim().toUpperCase();
                const details = [
                  sex ? sexLabel(sex) : '',
                  rel,
                  opt ? `4th: ${opt}` : '',
                  bg,
                ].filter(Boolean);
                const autoBn = !s.fullNameBn?.trim();
                const banglaName = s.fullNameBn?.trim() || transliterateNameToBn(s.fullName);
                return (
                  <tr key={s.studentId}>
                    <td data-label="Roll" className="num stu-roll">{fmtNum(s.rollNo, lang)}</td>
                    <td data-label="Name" className="stu-head">
                      <Link to={`/students/${s.studentId}`}>{s.fullName}</Link>
                      {(mayEdit || canEditStudentInClass(access, s.classId, classes)) && (
                        <Link
                          to={`/students/${s.studentId}/edit`}
                          className="muted"
                          style={{ marginLeft: 8, fontSize: 12 }}
                        >
                          {tr('Edit', lang)}
                        </Link>
                      )}
                      {details.length > 0 && (
                        <span className="of">{details.join(' · ')}</span>
                      )}
                    </td>
                    <td
                      data-label="Bangla Name"
                      lang="bn"
                      title={autoBn ? 'Auto-transliterated from English — edit or save to customize' : 'Saved Bangla name'}
                    >
                      {editingBn && canEditRow(s) ? (
                        <input
                          lang="bn"
                          type="text"
                          value={bnDrafts[s.studentId] ?? ''}
                          disabled={bnSaving}
                          aria-label={`Bangla name for ${s.fullName}`}
                          placeholder={transliterateNameToBn(s.fullName) || 'বাংলা নাম'}
                          style={{ width: '100%', minWidth: 150, margin: 0 }}
                          onChange={(e) => {
                            const val = e.target.value;
                            setBnDrafts((prev) => ({ ...prev, [s.studentId]: val }));
                          }}
                        />
                      ) : (
                        <Link to={`/students/${s.studentId}`}>{banglaName || '—'}</Link>
                      )}
                    </td>
                    <td data-label="Class" className="muted">{trClassName(formatClassLabel(s.className, s.section), lang)}</td>
                    <td data-label="Session">{s.session?.trim() || <span className="muted">—</span>}</td>
                    <td data-label="Group">
                      {grp
                        ? <span className="chip">{grp}</span>
                        : <span className="muted">—</span>}
                    </td>
                    <td data-label="Category">{priv}</td>
                    <td data-label="Status">
                      <span className={statusClass}>{enrollStatus}</span>
                    </td>
                    <td data-label="Days present" className={`num${thin ? ' bad' : ''}`}>
                      {!classId
                        ? <span className="muted">pick a section</span>
                        : a === undefined || a.percent === null
                          ? <span className="muted">
                              {extras ? '…' : 'register not taken'}
                            </span>
                          : (
                            <span title={`Present on ${a.present} of the ${a.marked} day`
                              + `${a.marked === 1 ? '' : 's'} the register was taken`
                              + ' (late counts as present)'}>
                              {a.percent}%
                              <span className="of">
                                {a.present} of {a.marked} day{a.marked === 1 ? '' : 's'}
                              </span>
                            </span>
                          )}
                    </td>
                    {maySeeMoney && (
                      <td data-label="Paid" className="num">
                        {m ? money(m.paid) : <span className="muted">—</span>}
                      </td>
                    )}
                    {maySeeMoney && (
                      <td data-label="Due" className={`num${m && m.due > 0 ? ' bad' : ''}`}>
                        {m ? money(m.due) : <span className="muted">—</span>}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {rows.length > 0 && (
          <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 0 }}>
            {classId
              ? '“2 of 25 days” counts only the days the register was actually taken, not '
                + 'every working day — a week nobody marked is not a week of truancy. Late '
                + 'counts as present. Money is this year’s: what has been taken, and what is '
                + 'still owed up to this month.'
              : 'Pick a section above to see how many days each child was present: that is '
                + 'one query for the whole section, and a year of marks for the whole school '
                + 'is not worth fetching to show a list.'}
          </p>
        )}
      </div>
    </div>
  );
}
