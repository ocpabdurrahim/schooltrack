import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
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
import { bi, fmtNum, subjectDisplayName, transliterateNameToBn, tr, trClassName, useLang } from '../i18n';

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
  // Arriving from a dashboard class card: ?grade=Class 9 shows that grade
  // across all its sections. Picking a section clears it.
  const [searchParams, setSearchParams] = useSearchParams();
  const grade = searchParams.get('grade') ?? '';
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
  const trPriv = (p: string) => (p === 'General' ? bi('General', 'সাধারণ', lang) : tr(p, lang));
  const trReligion = (r: string) => (r === 'Christian'
    ? bi('Christian', 'খ্রিষ্টান', lang)
    : r === 'Buddhist'
      ? bi('Buddhist', 'বৌদ্ধ', lang)
      : tr(r, lang));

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
      setProblem(bi('Could not save some Bangla names.', 'কিছু বাংলা নাম সংরক্ষণ করা যায়নি।', lang));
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
      .catch(() => { if (live) setProblem(bi('Could not read the student list.', 'শিক্ষার্থী তালিকা পড়া যায়নি।', lang)); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [classId, includeLeft, isClassTeacherOnly, classesLoaded, classes, activeSession, archiveSession, maySeeMoney]);

  const options = useMemo(() => filterOptionsFor(allRows), [allRows]);
  const rows = useMemo(
    () => filterStudents(grade ? allRows.filter((s) => s.className === grade) : allRows, filters),
    [allRows, filters, grade],
  );
  const filterCount = activeFilterCount(filters);
  const narrowed = filterCount > 0 || filters.text.trim() !== '';

  const subjectMap = useMemo(() => {
    const map = new Map<string, Subject>();
    for (const s of subjects) map.set(s.subjectId, s);
    return map;
  }, [subjects]);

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
      .catch(() => { if (live) setProblem(bi('The list is here, but attendance could not be read.', 'তালিকা পাওয়া গেছে, কিন্তু উপস্থিতি পড়া যায়নি।', lang)); })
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
      .catch(() => { if (live) setProblem(bi('The list is here, but the fees could not be read.', 'তালিকা পাওয়া গেছে, কিন্তু ফি-এর তথ্য পড়া যায়নি।', lang)); });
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

  const gradeRows = grade ? allRows.filter((s) => s.className === grade) : allRows;
  const headingCount = (narrowed || grade) && !busy
    ? bi(
        `${rows.length} of ${gradeRows.length} student${gradeRows.length === 1 ? '' : 's'}`,
        `${fmtNum(gradeRows.length, lang)} জনের মধ্যে ${fmtNum(rows.length, lang)} জন শিক্ষার্থী`,
        lang,
      )
    : bi(
        `${rows.length} student${rows.length === 1 ? '' : 's'}`,
        `${fmtNum(rows.length, lang)} জন শিক্ষার্থী`,
        lang,
      );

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
        <h1>{tr('Students', lang)}</h1>
        <h2>
          {archiveSession ? bi(`Session ${archiveSession} · `, `শিক্ষাবর্ষ ${fmtNum(archiveSession, lang)} · `, lang) : ''}
          {busy ? tr('Searching…', lang) : headingCount}
        </h2>
        {grade ? (
          <p style={{ marginTop: 0 }}>
            <span className="pill">
              {trClassName(grade, lang)}{' '}
              <button type="button" aria-label={bi('Show all classes', 'সকল শ্রেণি দেখুন', lang)}
                      onClick={() => setSearchParams({}, { replace: true })}
                      style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0 }}>✕</button>
            </span>
          </p>
        ) : null}

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 240px' }}>
            <label htmlFor="q">{bi('Name, roll or registration number', 'নাম, রোল বা রেজিস্ট্রেশন নম্বর', lang)}</label>
            <input id="q" value={filters.text} onChange={(e) => setFilter('text', e.target.value)}
                   placeholder={bi('Ayesha, or 3, or R-1001', 'আয়েশা, অথবা ৩, অথবা R-1001', lang)} autoComplete="off" />
          </div>
          <div style={{ flex: '1 1 180px' }}>
            <label htmlFor="cls">{tr('Section', lang)}</label>
            <select id="cls" value={classId} onChange={(e) => { setClassId(e.target.value); if (grade) setSearchParams({}, { replace: true }); }}>
              {(!isClassTeacherOnly || visibleClasses.length > 1) && (
                <option value="">
                  {isClassTeacherOnly
                    ? bi('All my sections', 'আমার সকল শাখা', lang)
                    : bi('All sections', 'সকল শাখা', lang)}
                </option>
              )}
              {visibleClasses.map((c) => (
                <option key={c.classId} value={c.classId}>{trClassName(c.displayName, lang)}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="since">{tr('Attendance', lang)}</label>
            <select id="since" value={since}
                    onChange={(e) => setSince(e.target.value as 'month' | 'year')}>
              <option value="month">
                {archiveSession
                  ? bi(`Dec ${archiveSession}`, `ডিসেম্বর ${fmtNum(archiveSession, lang)}`, lang)
                  : bi('This month', 'এই মাস', lang)}
              </option>
              <option value="year">
                {archiveSession
                  ? bi(`Full ${archiveSession}`, `সম্পূর্ণ ${fmtNum(archiveSession, lang)}`, lang)
                  : bi('This year', 'এই বছর', lang)}
              </option>
            </select>
          </div>
        </div>

        {showAttrRow && (
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 4 }}>
            {showSession && (
              <div style={{ flex: '1 1 130px' }}>
                <label htmlFor="f-sess">{tr('Session', lang)}</label>
                <select id="f-sess" value={filters.session ?? ''}
                        onChange={(e) => setFilter('session', e.target.value)}>
                  <option value="">{bi('Any session', 'সকল শিক্ষাবর্ষ', lang)}</option>
                  {withSelected(options.sessions.values, filters.session ?? '').map((y) => (
                    <option key={y} value={y}>{fmtNum(y, lang)}</option>
                  ))}
                  {(options.sessions.hasUnset || filters.session === UNSET) && (
                    <option value={UNSET}>{tr('Not set', lang)}</option>
                  )}
                </select>
              </div>
            )}
            {showGroup && (
              <div style={{ flex: '1 1 140px' }}>
                <label htmlFor="f-grp">{tr('Group', lang)}</label>
                <select id="f-grp" value={filters.group}
                        onChange={(e) => setFilter('group', e.target.value)}>
                  <option value="">{bi('Any group', 'সকল বিভাগ', lang)}</option>
                  {withSelected(options.groups.values, filters.group).map((g) => (
                    <option key={g} value={g}>{tr(g, lang)}</option>
                  ))}
                  {(options.groups.hasUnset || filters.group === UNSET) && (
                    <option value={UNSET}>{tr('Not set', lang)}</option>
                  )}
                </select>
              </div>
            )}
            {showGender && (
              <div style={{ flex: '1 1 120px' }}>
                <label htmlFor="f-sex">{bi('Sex', 'লিঙ্গ', lang)}</label>
                <select id="f-sex" value={filters.gender}
                        onChange={(e) => setFilter('gender', e.target.value)}>
                  <option value="">{bi('Any', 'সকল', lang)}</option>
                  {withSelected(options.genders.values, filters.gender).map((g) => (
                    <option key={g} value={g}>{tr(sexLabel(g), lang)}</option>
                  ))}
                  {(options.genders.hasUnset || filters.gender === UNSET) && (
                    <option value={UNSET}>{tr('Not set', lang)}</option>
                  )}
                </select>
              </div>
            )}
            {showReligion && (
              <div style={{ flex: '1 1 130px' }}>
                <label htmlFor="f-rel">{tr('Religion', lang)}</label>
                <select id="f-rel" value={filters.religion}
                        onChange={(e) => setFilter('religion', e.target.value)}>
                  <option value="">{bi('Any religion', 'সকল ধর্ম', lang)}</option>
                  {withSelected(options.religions.values, filters.religion).map((r) => (
                    <option key={r} value={r}>{trReligion(r)}</option>
                  ))}
                  {(options.religions.hasUnset || filters.religion === UNSET) && (
                    <option value={UNSET}>{tr('Not set', lang)}</option>
                  )}
                </select>
              </div>
            )}
            {showOptional && (
              <div style={{ flex: '1 1 170px' }}>
                <label htmlFor="f-opt">{tr('4th subject', lang)}</label>
                <select id="f-opt" value={filters.optionalSubjectId}
                        onChange={(e) => setFilter('optionalSubjectId', e.target.value)}>
                  <option value="">{bi('Any 4th subject', 'সকল ৪র্থ বিষয়', lang)}</option>
                  {withSelected(options.optionals.values, filters.optionalSubjectId).map((id) => {
                    const sub = subjectMap.get(id);
                    return (
                      <option key={id} value={id}>
                        {sub ? subjectDisplayName(sub, lang) : id}
                      </option>
                    );
                  })}
                  {(options.optionals.hasUnset || filters.optionalSubjectId === UNSET) && (
                    <option value={UNSET}>{tr('Not set', lang)}</option>
                  )}
                </select>
              </div>
            )}
            {showPrivilege && (
              <div style={{ flex: '1 1 150px' }}>
                <label htmlFor="f-priv">{tr('Category', lang)}</label>
                <select id="f-priv" value={filters.privilege}
                        onChange={(e) => setFilter('privilege', e.target.value)}>
                  <option value="">{bi('Any category', 'সকল ক্যাটাগরি', lang)}</option>
                  {withSelected(options.privileges.values, filters.privilege).map((p) => (
                    <option key={p} value={p}>{trPriv(p)}</option>
                  ))}
                </select>
              </div>
            )}
            {showStatus && (
              <div style={{ flex: '1 1 140px' }}>
                <label htmlFor="f-st">{tr('Status', lang)}</label>
                <select id="f-st" value={filters.studentStatus ?? ''}
                        onChange={(e) => setFilter('studentStatus', e.target.value)}>
                  <option value="">{bi('Any status', 'সকল অবস্থা', lang)}</option>
                  {withSelected(options.studentStatuses.values, filters.studentStatus ?? '').map((st) => (
                    <option key={st} value={st}>{tr(st, lang)}</option>
                  ))}
                </select>
              </div>
            )}
            {showBlood && (
              <div style={{ flex: '1 1 110px' }}>
                <label htmlFor="f-bg">{tr('Blood Group', lang)}</label>
                <select id="f-bg" value={filters.bloodGroup}
                        onChange={(e) => setFilter('bloodGroup', e.target.value)}>
                  <option value="">{bi('Any blood', 'সকল গ্রুপ', lang)}</option>
                  {withSelected(options.bloodGroups.values, filters.bloodGroup).map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                  {(options.bloodGroups.hasUnset || filters.bloodGroup === UNSET) && (
                    <option value={UNSET}>{tr('Not set', lang)}</option>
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
            {bi('Include Pending / Left on TC students', 'অপেক্ষমাণ / টিসি নিয়ে চলে যাওয়া শিক্ষার্থীসহ দেখুন', lang)}
          </label>
          {narrowed && (
            <button type="button" className="link"
                    onClick={() => setFilters(EMPTY_FILTERS)}>
              {bi('Clear search & filters', 'খোঁজা ও ফিল্টার মুছুন', lang)}
            </button>
          )}
          <button
            type="button"
            className="ghost"
            style={{ marginTop: 0, marginLeft: 'auto' }}
            disabled={busy || rows.length === 0}
            onClick={exportExcel}
          >
            {bi(`Export Excel (${rows.length})`, `এক্সেল ডাউনলোড (${fmtNum(rows.length, lang)})`, lang)}
          </button>
        </div>

        {access.kind === 'staff' && access.role === 'CLASS_TEACHER' && (
          <p className="muted small" style={{ marginTop: 12, marginBottom: 0 }}>
            {myManagedClasses.length > 0 ? (
              lang === 'bn' ? (
                <>
                  আপনি <strong>{myManagedClasses.map((c) => trClassName(c.displayName, lang)).join(', ')}</strong>-এর শ্রেণি শিক্ষক — আপনার নির্ধারিত শ্রেণিতে নতুন শিক্ষার্থী যোগ ও সম্পাদনা করতে পারবেন।
                </>
              ) : (
                <>
                  Class teacher for <strong>{myManagedClasses.map((c) => c.displayName).join(', ')}</strong>
                  {' — '}you can add students and edit anyone in your assigned class.
                </>
              )
            ) : (
              lang === 'bn' ? (
                <>
                  আপনার ভূমিকা <strong>শ্রেণি শিক্ষক</strong>, তবে আপনার ইমেইলে এখনো কোনো শ্রেণি নির্ধারিত হয়নি। অ্যাডমিনকে <em>ব্যবহারকারী ও অ্যাক্সেস</em> অথবা <em>শ্রেণি ও শাখা</em> থেকে শ্রেণি নির্ধারণ করতে বলুন।
                </>
              ) : (
                <>
                  You have the <strong>Class Teacher</strong> role, but no class is assigned to your
                  email yet. Ask an administrator to assign your class on <em>Who can sign in</em> or{' '}
                  <em>Classes and sections</em>.
                </>
              )
            )}
          </p>
        )}

        {!archiveSession && (mayEdit || mayAddScoped) && (
          <p style={{ marginTop: 14, marginBottom: 0 }}>
            <Link to="/students/new">{tr('Add a student', lang)}</Link>
            {' · '}
            <Link to="/students/batch">{bi('Add many at once', 'একসাথে অনেক শিক্ষার্থী যোগ', lang)}</Link>
            {mayEdit && (
              <>
                {' · '}
                <Link to="/students/bulk">{tr('Edit multiple students', lang)}</Link>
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
            {bi('Nobody matches that.', 'কোনো শিক্ষার্থী খুঁজে পাওয়া যায়নি।', lang)}
            {narrowed && (
              <>
                {' '}
                <button type="button" className="link"
                        onClick={() => setFilters(EMPTY_FILTERS)}>
                  {bi(`Show all ${allRows.length}`, `সকল ${fmtNum(allRows.length, lang)} জন দেখুন`, lang)}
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
                const optSub = s.optionalSubjectId ? subjectMap.get(s.optionalSubjectId) : undefined;
                const opt = s.optionalSubjectId
                  ? (optSub ? subjectDisplayName(optSub, lang) : s.optionalSubjectId)
                  : '';
                const bg = (s.bloodGroup ?? '').trim().toUpperCase();
                const details = [
                  sex ? tr(sexLabel(sex), lang) : '',
                  rel ? trReligion(rel) : '',
                  opt ? `${bi('4th', '৪র্থ', lang)}: ${opt}` : '',
                  bg,
                ].filter(Boolean);
                const autoBn = !s.fullNameBn?.trim();
                const banglaName = s.fullNameBn?.trim() || transliterateNameToBn(s.fullName);
                return (
                  <tr key={s.studentId}>
                    <td data-label={tr('Roll', lang)} className="num stu-roll">{fmtNum(s.rollNo, lang)}</td>
                    <td data-label={tr('Name', lang)} className="stu-head">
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
                      data-label={bi('Bangla Name', 'বাংলা নাম', lang)}
                      lang="bn"
                      title={autoBn
                        ? bi('Auto-transliterated from English — edit or save to customize', 'ইংরেজি থেকে স্বয়ংক্রিয়ভাবে বাংলায় রূপান্তরিত — প্রয়োজন হলে সম্পাদনা করে সংরক্ষণ করুন', lang)
                        : bi('Saved Bangla name', 'সংরক্ষিত বাংলা নাম', lang)}
                    >
                      {editingBn && canEditRow(s) ? (
                        <input
                          lang="bn"
                          type="text"
                          value={bnDrafts[s.studentId] ?? ''}
                          disabled={bnSaving}
                          aria-label={bi(`Bangla name for ${s.fullName}`, `${banglaName || s.fullName}-এর বাংলা নাম`, lang)}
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
                    <td data-label={tr('Class', lang)} className="muted">{trClassName(formatClassLabel(s.className, s.section), lang)}</td>
                    <td data-label={tr('Session', lang)}>{s.session?.trim() ? fmtNum(s.session.trim(), lang) : <span className="muted">—</span>}</td>
                    <td data-label={tr('Group', lang)}>
                      {grp
                        ? <span className="chip">{tr(grp, lang)}</span>
                        : <span className="muted">—</span>}
                    </td>
                    <td data-label={tr('Category', lang)}>{trPriv(priv)}</td>
                    <td data-label={tr('Status', lang)}>
                      <span className={statusClass}>{tr(enrollStatus, lang)}</span>
                    </td>
                    <td data-label={bi('Days present', 'উপস্থিত দিন', lang)} className={`num${thin ? ' bad' : ''}`}>
                      {!classId
                        ? <span className="muted">{bi('pick a section', 'শাখা নির্বাচন করুন', lang)}</span>
                        : a === undefined || a.percent === null
                          ? <span className="muted">
                              {extras ? '…' : bi('register not taken', 'হাজিরা নেওয়া হয়নি', lang)}
                            </span>
                          : (
                            <span title={bi(
                              `Present on ${a.present} of the ${a.marked} day${a.marked === 1 ? '' : 's'} the register was taken (late counts as present)`,
                              `মোট ${fmtNum(a.marked, lang)} দিনের হাজিরার মধ্যে ${fmtNum(a.present, lang)} দিন উপস্থিত (বিলম্ব উপস্থিত হিসেবে গণ্য)`,
                              lang,
                            )}>
                              {fmtNum(a.percent, lang)}%
                              <span className="of">
                                {bi(
                                  `${a.present} of ${a.marked} day${a.marked === 1 ? '' : 's'}`,
                                  `${fmtNum(a.marked, lang)} দিনের মধ্যে ${fmtNum(a.present, lang)} দিন`,
                                  lang,
                                )}
                              </span>
                            </span>
                          )}
                    </td>
                    {maySeeMoney && (
                      <td data-label={bi('Paid', 'পরিশোধিত', lang)} className="num">
                        {m ? fmtNum(money(m.paid), lang) : <span className="muted">—</span>}
                      </td>
                    )}
                    {maySeeMoney && (
                      <td data-label={tr('Due', lang)} className={`num${m && m.due > 0 ? ' bad' : ''}`}>
                        {m ? fmtNum(money(m.due), lang) : <span className="muted">—</span>}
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
              ? bi(
                  '“2 of 25 days” counts only the days the register was actually taken, not every working day — a week nobody marked is not a week of truancy. Late counts as present. Money is this year’s: what has been taken, and what is still owed up to this month.',
                  '“২৫ দিনের মধ্যে ২ দিন” হিসাবটি কেবল যেসব দিনে হাজিরা নেওয়া হয়েছে তার ওপর ভিত্তি করে — যে সপ্তাহে হাজিরা নেওয়া হয়নি তা অনুপস্থিতি হিসেবে ধরা হয় না। বিলম্ব উপস্থিত হিসেবে গণ্য। অর্থের হিসাবটি চলতি শিক্ষাবর্ষের: এই মাস পর্যন্ত কত আদায় হয়েছে এবং কত বকেয়া আছে।',
                  lang,
                )
              : bi(
                  'Pick a section above to see how many days each child was present: that is one query for the whole section, and a year of marks for the whole school is not worth fetching to show a list.',
                  'প্রতিটি শিক্ষার্থীর উপস্থিতির দিন দেখতে উপরে একটি শাখা নির্বাচন করুন — তালিকা দেখানোর জন্য পুরো বিদ্যালয়ের এক বছরের হাজিরা একবারে লোড করা হয় না।',
                  lang,
                )}
          </p>
        )}
      </div>
    </div>
  );
}
