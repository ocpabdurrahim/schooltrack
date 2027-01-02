import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth';
import { type ClassRow, getSettings, listAllClasses, moveStudentClass } from '../data/admin';
import {
  STATUS_LABEL,
  type SchoolClass,
  type Status,
  effectiveAttendanceMonthStart,
  effectiveAttendanceStartDate,
  formatClassLabel,
  listClasses,
  todayInDhaka,
} from '../data/attendance';
import { canEditStudentInClass } from '../data/classteacher';
import {
  type AttendanceSummary, type StudentDetail,
  attendanceFor, findStudents, getStudent,
} from '../data/people';
import { nextClassBelow, nextFreeRoll } from '../data/promotion';
import { type StudentFees, currentYear, money, studentFees } from '../data/fees';
import { explainPrivilege, normalPrivilege } from '../data/privileges';
import { normalStudentStatus } from '../data/studentstatus';
import { type Exam, listExams, listSubjects, resultsForStudent } from '../data/exams';
import { type IssuedDocument, documentsFor, typeLabel } from '../data/documents';
import { type Tabulation, gpaText } from '../data/grading';
import { bi, fmtNum, studentDisplayName, subjectDisplayName, transliterateNameToBn, tr, trClassName, trExamName, useLang } from '../i18n';
import { isAdminRole } from '../data/roles';

const EXPLAIN_PRIVILEGE_BN: Record<string, string> = {
  General: 'কোনো ছাড় নেই — পূর্ণ হার',
  Scholarship: 'মাসিক বেতন মওকুফ',
  'Donor family': 'মাসিক বেতন মওকুফ',
  'Half fee': 'মাসিক বেতনে ৫০% ছাড়',
};

const STATUS_BN: Record<Status, string> = {
  P: 'উপস্থিত',
  A: 'অনুপস্থিত',
  L: 'বিলম্বে',
  E: 'ছুটি',
};

/**
 * One student, everything SchoolTrack knows.
 *
 * Attendance is here because that module is built. Fees, results and
 * certificates are not yet, and this page says so rather than showing an empty
 * box that looks like "nothing owed" or "no marks".
 */
export default function Student() {
  const lang = useLang();
  const { studentId = '' } = useParams();
  const { access } = useAuth();
  // The rules would refuse this anyway; saying so plainly beats
  // "could not load", which reads like a fault in the app.
  const mine = access.kind !== 'guardian' || access.studentIds.includes(studentId);
  const [student, setStudent] = useState<StudentDetail | null>(null);
  const [year, setYear] = useState<AttendanceSummary | null>(null);
  const [month, setMonth] = useState<AttendanceSummary | null>(null);
  const [schoolClasses, setSchoolClasses] = useState<SchoolClass[]>([]);
  const [fees, setFees] = useState<StudentFees | null>(null);
  const [results, setResults] = useState<{ exam: Exam; tabulation: Tabulation }[] | null>(null);
  const [docs, setDocs] = useState<IssuedDocument[] | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error' | 'forbidden'>('loading');

  // Mid-year demote / class-change drawer state (staff with edit permission only)
  const [demoteOpen, setDemoteOpen] = useState(false);
  const [demoteClasses, setDemoteClasses] = useState<ClassRow[]>([]);
  const [targetClassId, setTargetClassId] = useState('');
  const [targetRoster, setTargetRoster] = useState<StudentDetail[]>([]);
  const [targetRoll, setTargetRoll] = useState('');
  const [demoteBusy, setDemoteBusy] = useState(false);
  const [demoteErr, setDemoteErr] = useState('');
  const [demoteNote, setDemoteNote] = useState('');

  useEffect(() => {
    if (!mine) { setState('forbidden'); return; }
    (async () => {
      try {
        const s = await getStudent(studentId);
        if (!s) { setState('missing'); return; }
        if (access.kind === 'staff' && access.role === 'CLASS_TEACHER') {
          const cs = await listClasses().catch(() => [] as SchoolClass[]);
          setSchoolClasses(cs);
          if (!canEditStudentInClass(access, s.classId, cs)) {
            setState('forbidden');
            return;
          }
        }
        setStudent(s);
        const settings = await getSettings().catch(() => null);
        const today = todayInDhaka();
        const [y, m] = await Promise.all([
          attendanceFor(studentId, effectiveAttendanceStartDate(today, settings)),
          attendanceFor(studentId, effectiveAttendanceMonthStart(today, settings)),
        ]);
        setYear(y); setMonth(m);
        setState('ready');

        // Fees and results are fetched after the page is usable and never
        // allowed to fail it: a teacher may read neither receipts nor the rate
        // card, and a guardian may read receipts but not the rate card.
        setFees(await studentFees(s, currentYear()).catch(() => null));

        // A PARENT SEES PUBLISHED RESULTS ONLY. Staff see everything, so a
        // teacher can check a sheet before it goes out; a parent reading a
        // half-entered result would be reading a number that is going to move.
        const all = await Promise.all([
          listExams(),
          listSubjects(),
          listAllClasses().catch(() => [] as ClassRow[]),
        ])
          .then(([exams, subjects, cls]) => resultsForStudent(s, exams, subjects, cls))
          .catch(() => null);
        setResults(
          all === null ? null
            : access.kind === 'guardian' ? all.filter((r) => r.exam.published)
            : all,
        );

        // The register is the office's, so a teacher's refusal just hides the
        // card rather than failing the page.
        setDocs(await documentsFor(studentId).catch(() => null));
      } catch (e) {
        console.error('student page failed:', e);
        setState('error');
      }
    })();
  }, [studentId, mine]);

  if (state === 'loading') return <div className="wrap"><div className="card">{tr('Loading…', lang)}</div></div>;
  if (state === 'forbidden') return (
    <div className="wrap"><div className="card">
      <h1>{bi('Not your student', 'আপনার শিক্ষার্থী নয়', lang)}</h1>
      <p style={{ margin: 0 }}>
        {access.kind === 'staff' && access.role === 'CLASS_TEACHER'
          ? bi('As a Class Teacher, you only have access to students in your assigned class.', 'শ্রেণি শিক্ষক হিসেবে আপনি কেবল আপনার নির্ধারিত শ্রেণির শিক্ষার্থীদের তথ্য দেখতে পারবেন।', lang)
          : bi('This account is linked only to its own children. If that is wrong, the school office can correct it.', 'এই অ্যাকাউন্টটি কেবল নিজের সন্তানের সাথে যুক্ত। তথ্য ভুল হলে বিদ্যালয় অফিস থেকে সংশোধন করা যাবে।', lang)}{' '}
        <Link to="/students">{tr('Back', lang)}</Link>
      </p>
    </div></div>
  );
  if (state === 'missing') return (
    <div className="wrap"><div className="card">
      <p style={{ margin: 0 }}>
        {bi(`No student with id ${studentId}.`, `${studentId} আইডির কোনো শিক্ষার্থী নেই।`, lang)}{' '}
        <Link to="/students">{bi('Back to the list', 'তালিকায় ফিরে যান', lang)}</Link>
      </p>
    </div></div>
  );
  if (state === 'error' || !student) return (
    <div className="wrap"><div className="card"><div className="err">{bi('Could not load this student.', 'শিক্ষার্থীর তথ্য লোড করা যায়নি।', lang)}</div></div></div>
  );

  const privilege = normalPrivilege(student.privilege);
  const enrollmentStatus = normalStudentStatus(student);
  const canMoveAny = access.kind === 'staff' && (isAdminRole(access.role) || access.role === 'OFFICE');
  const canEdit = canMoveAny || canEditStudentInClass(access, student.classId, schoolClasses);

  async function openDemote() {
    if (!student) return;
    if (demoteOpen) { setDemoteOpen(false); return; }
    setDemoteErr('');
    setDemoteNote('');
    setDemoteOpen(true);
    setDemoteBusy(true);
    try {
      const all = (await listAllClasses()).filter((c) => c.active !== false && c.classId !== student.classId);
      setDemoteClasses(all);
      const below = nextClassBelow(
        { className: student.className, section: student.section },
        all,
      );
      const pickedId = (below ?? all[0])?.classId ?? '';
      setTargetClassId(pickedId);
      if (pickedId) {
        const roster = await findStudents(pickedId, '');
        setTargetRoster(roster);
        setTargetRoll(String(nextFreeRoll(roster)));
      } else {
        setTargetRoster([]);
        setTargetRoll('');
      }
    } catch {
      setDemoteErr(bi('Could not load classes.', 'শ্রেণি তালিকা লোড করা যায়নি।', lang));
    } finally {
      setDemoteBusy(false);
    }
  }

  async function pickTargetClass(nextId: string) {
    setTargetClassId(nextId);
    setDemoteErr('');
    if (!nextId) { setTargetRoster([]); setTargetRoll(''); return; }
    setDemoteBusy(true);
    try {
      const roster = await findStudents(nextId, '');
      setTargetRoster(roster);
      setTargetRoll(String(nextFreeRoll(roster)));
    } catch {
      setDemoteErr(bi('Could not read the destination class.', 'গন্তব্য শ্রেণির তথ্য পড়া যায়নি।', lang));
    } finally {
      setDemoteBusy(false);
    }
  }

  const parsedTargetRoll = /^\d+$/.test(targetRoll.trim()) ? Number(targetRoll.trim()) : 0;
  const rollConflict = parsedTargetRoll >= 1
    ? targetRoster.find((r) => r.rollNo === parsedTargetRoll)
    : undefined;

  async function confirmDemote() {
    if (!student) return;
    const into = demoteClasses.find((c) => c.classId === targetClassId);
    if (!into || parsedTargetRoll < 1 || rollConflict) return;
    setDemoteBusy(true);
    setDemoteErr('');
    try {
      await moveStudentClass(student.studentId, into, parsedTargetRoll);
      const fresh = await getStudent(student.studentId);
      if (fresh) {
        setStudent(fresh);
        setFees(await studentFees(fresh, currentYear()).catch(() => null));
      }
      setDemoteOpen(false);
      setDemoteNote(bi(
        `Moved ${student.fullName} to ${into.displayName}, Roll ${parsedTargetRoll}. Past marks and receipts stay intact.`,
        `${studentDisplayName(student, lang)}-কে ${trClassName(into.displayName, lang)}, রোল ${fmtNum(parsedTargetRoll, lang)}-এ স্থানান্তর করা হয়েছে। পূর্বের নম্বর ও রসিদ অপরিবর্তিত রয়েছে।`,
        lang,
      ));
    } catch {
      setDemoteErr(bi(
        'That move was refused. Only the head or office may change a student’s class.',
        'স্থানান্তর প্রত্যাখ্যাত হয়েছে। শুধু প্রধান শিক্ষক বা অফিস শিক্ষার্থীর শ্রেণি পরিবর্তন করতে পারেন।',
        lang,
      ));
    } finally {
      setDemoteBusy(false);
    }
  }

  const bio: [string, string | undefined][] = [
    [bi('Bangla name', 'বাংলা নাম', lang), student.fullNameBn?.trim() || transliterateNameToBn(student.fullName)],
    [tr('Roll', lang), fmtNum(student.rollNo, lang)],
    [tr('Class', lang), trClassName(formatClassLabel(student.className, student.section), lang)],
    [tr('Session', lang), student.session?.trim() ? fmtNum(student.session.trim(), lang) : ''],
    [bi('Registration', 'রেজিস্ট্রেশন নং', lang), student.regNo],
    [tr('Group', lang), student.groupName ? tr(student.groupName, lang) : undefined],
    [tr('Religion', lang), student.religion ? tr(student.religion, lang) : undefined],
    // Always shown, never filtered out as blank: an office that cannot see
    // the category on the record cannot be expected to keep it right.
    [tr('Category', lang), privilege === 'General'
      ? tr('General', lang)
      : `${tr(privilege, lang)} — ${lang === 'bn' ? (EXPLAIN_PRIVILEGE_BN[privilege] ?? explainPrivilege(privilege)) : explainPrivilege(privilege)}`],
    [tr('Status', lang), tr(enrollmentStatus, lang)],
    [tr('Father', lang), student.fatherName],
    [tr('Mother', lang), student.motherName],
    [bi('Date of birth', 'জন্ম তারিখ', lang), student.dob ? fmtNum(student.dob, lang) : undefined],
    [tr('Blood Group', lang), student.bloodGroup],
    [tr('Mobile', lang), student.mobileNo ? fmtNum(student.mobileNo, lang) : undefined],
    [tr('Card', lang), `SMS-STU-${student.studentId}`],
  ];

  return (
    <div className="wrap">
      <div className="card">
        <h1>{studentDisplayName(student, lang)}</h1>
        <h2>
          {trClassName(formatClassLabel(student.className, student.section), lang)} · {tr('Roll', lang)} {fmtNum(student.rollNo, lang)}
          {enrollmentStatus === 'Left on TC' && <> · <span className="pill none">{tr('Left on TC', lang)}</span></>}
          {enrollmentStatus === 'Pending' && <> · <span className="pill warn">{tr('Pending', lang)}</span></>}
          {enrollmentStatus === 'Irregular' && <> · <span className="pill warn">{tr('Irregular', lang)}</span></>}
          {' · '}<Link to="/students">{bi('all students', 'সকল শিক্ষার্থী', lang)}</Link>
          {canEdit && (
            <>
              {' · '}<Link to={`/students/${student.studentId}/edit`}>{tr('edit', lang)}</Link>
              {' · '}<Link to="/students/new">{bi('add another', 'নতুন যোগ করুন', lang)}</Link>
              {canMoveAny && student.status === 'A' && (
                <>
                  {' · '}
                  <button type="button" className="link" onClick={openDemote}>
                    {demoteOpen
                      ? bi('cancel class change', 'শ্রেণি পরিবর্তন বাতিল', lang)
                      : bi('demote / change class', 'নিচের শ্রেণিতে / শ্রেণি পরিবর্তন', lang)}
                  </button>
                </>
              )}
            </>
          )}
        </h2>
        {demoteNote && <div className="good" style={{ marginBottom: 10 }}>{demoteNote}</div>}
        {bio.filter(([, v]) => v).map(([k, v]) => (
          <div className="row" key={k}><span>{k}</span><span>{v}</span></div>
        ))}
      </div>

      {demoteOpen && canMoveAny && student.status === 'A' && (
        <div className="card">
          <h2>{bi('Demote or change class', 'নিচের শ্রেণিতে স্থানান্তর বা শ্রেণি পরিবর্তন', lang)}</h2>
          <p className="muted small" style={{ marginTop: 0 }}>
            {bi(
              `Move ${student.fullName} back to a lower class (or another section) anytime in the year while keeping past exam marks and fee receipts untouched. Marked as continuing (not new admission).`,
              `বছরের যেকোনো সময় ${studentDisplayName(student, lang)}-কে নিচের শ্রেণিতে (বা অন্য শাখায়) স্থানান্তর করুন — পূর্বের পরীক্ষার নম্বর ও ফি রসিদ অপরিবর্তিত থাকবে। পুরনো শিক্ষার্থী হিসেবে গণ্য হবে।`,
              lang,
            )}
          </p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div style={{ flex: '2 1 200px' }}>
              <label htmlFor="demote-cls">{bi('Move to class', 'কোন শ্রেণিতে যাবে', lang)}</label>
              <select
                id="demote-cls"
                value={targetClassId}
                disabled={demoteBusy}
                onChange={(e) => void pickTargetClass(e.target.value)}
              >
                <option value="">{bi('— pick a class —', '— শ্রেণি নির্বাচন করুন —', lang)}</option>
                {demoteClasses.map((c) => (
                  <option key={c.classId} value={c.classId}>{trClassName(c.displayName, lang)}</option>
                ))}
              </select>
            </div>
            <div style={{ flex: '1 1 120px' }}>
              <label htmlFor="demote-roll">{tr('New Roll', lang)}</label>
              <input
                id="demote-roll"
                type="number"
                min={1}
                disabled={demoteBusy || !targetClassId}
                value={targetRoll}
                onChange={(e) => setTargetRoll(e.target.value)}
              />
            </div>
          </div>
          {targetClassId && !demoteBusy && (
            <p className="muted small" style={{ margin: '8px 0 0' }}>
              {bi(
                `${targetRoster.length} active student(s) in destination class (next free roll: ${nextFreeRoll(targetRoster)}).`,
                `গন্তব্য শ্রেণিতে ${fmtNum(targetRoster.length, lang)} জন সক্রিয় শিক্ষার্থী আছে (পরবর্তী খালি রোল: ${fmtNum(nextFreeRoll(targetRoster), lang)})।`,
                lang,
              )}
            </p>
          )}
          {rollConflict && (
            <p className="err" style={{ marginTop: 8 }}>
              {bi(
                `Roll ${parsedTargetRoll} is already taken by ${rollConflict.fullName} in that class.`,
                `উক্ত শ্রেণিতে রোল ${fmtNum(parsedTargetRoll, lang)} ইতোমধ্যে ${studentDisplayName(rollConflict, lang)}-এর জন্য বরাদ্দ আছে।`,
                lang,
              )}
            </p>
          )}
          {demoteErr && <p className="err" style={{ marginTop: 8 }}>{demoteErr}</p>}
          <div className="btn-row" style={{ marginTop: 12 }}>
            <button
              type="button"
              disabled={demoteBusy || !targetClassId || parsedTargetRoll < 1 || Boolean(rollConflict)}
              onClick={() => void confirmDemote()}
            >
              {demoteBusy ? bi('Moving…', 'স্থানান্তর হচ্ছে…', lang) : bi('Confirm move / demote', 'স্থানান্তর নিশ্চিত করুন', lang)}
            </button>
            <button type="button" className="ghost" onClick={() => setDemoteOpen(false)}>
              {tr('Cancel', lang)}
            </button>
          </div>
        </div>
      )}

      <div className="card">
        <h2>{tr('Attendance', lang)}</h2>
        <div className="row">
          <span>{bi('This month', 'এই মাস', lang)}</span>
          <span>{summarise(month, lang)}</span>
        </div>
        <div className="row">
          <span>{bi('Month by month', 'মাসভিত্তিক হিসাব', lang)}</span>
          <span><Link to={`/students/${studentId}/attendance`}>{bi('Attendance report →', 'উপস্থিতি প্রতিবেদন →', lang)}</Link></span>
        </div>
        <div className="row">
          <span>{bi('This year', 'এই বছর', lang)}</span>
          <span>{summarise(year, lang)}</span>
        </div>
        <p style={{ fontSize: 13, color: 'var(--muted)', margin: '12px 0 0' }}>
          {bi(
            'The percentage is of days actually marked, not of every school day — a section that started marking late would otherwise look like poor attendance rather than a thin register.',
            'শতকরা হার কেবল যেসব দিনে হাজিরা নেওয়া হয়েছে তার ওপর গণনা করা হয়, বছরের সব কার্যদিবসের ওপর নয়।',
            lang,
          )}
        </p>
      </div>

      {year && year.recent.length > 0 && (
        <div className="card">
          <h2>{bi('Recent days', 'সাম্প্রতিক দিনসমূহ', lang)}</h2>
          {year.recent.map((d) => (
            <div className="row" key={d.date}>
              <span>{fmtNum(d.date, lang)}</span>
              <span style={{ color: colour(d.status), fontWeight: 600 }}>
                {lang === 'bn' ? STATUS_BN[d.status] : STATUS_LABEL[d.status]}
                {d.markedVia === 'SCAN' && <span className="pill" style={{ marginLeft: 8 }}>{bi('scanned', 'স্ক্যানকৃত', lang)}</span>}
              </span>
            </div>
          ))}
        </div>
      )}

      {fees && (fees.receipts !== null || fees.expected !== null) && (
        <div className="card">
          <h2>{tr('Fees', lang)} · {fmtNum(currentYear(), lang)}</h2>
          <div className="row">
            <span>{bi('Head by head', 'খাতভিত্তিক হিসাব', lang)}</span>
            <span><Link to={`/students/${studentId}/fees`}>{bi('Fees report →', 'ফি প্রতিবেদন →', lang)}</Link></span>
          </div>
          <div className="tiles">
            {fees.expected !== null && (
              <div className="tile">
                <div className="tile-value">{fmtNum(money(fees.expected), lang)}</div>
                <div className="tile-label">{bi('charged so far', 'এ পর্যন্ত ধার্য', lang)}</div>
              </div>
            )}
            <div className="tile">
              <div className="tile-value">{fmtNum(money(fees.paid), lang)}</div>
              <div className="tile-label">{bi('paid', 'পরিশোধিত', lang)}</div>
            </div>
            {fees.discount > 0 && (
              <div className="tile">
                <div className="tile-value">{fmtNum(money(fees.discount), lang)}</div>
                <div className="tile-label">{bi('discount', 'ছাড়', lang)}</div>
              </div>
            )}
            {fees.due !== null && (
              <div className="tile">
                <div className="tile-value" style={{ color: fees.due > 0 ? 'var(--bad)' : 'var(--accent)' }}>
                  {fees.due > 0 ? fmtNum(money(fees.due), lang) : bi('clear', 'পরিশোধিত', lang)}
                </div>
                <div className="tile-label">{bi('due', 'বকেয়া', lang)}</div>
              </div>
            )}
          </div>

          {(fees.receipts ?? []).length > 0 && (
            <>
              <h2 style={{ marginTop: 18 }}>{tr('Receipts', lang)}</h2>
              {fees.receipts!.map((p) => (
                <div className="row" key={p.receiptNo}>
                  <span style={{ color: 'var(--ink)' }}>
                    {access.kind === 'staff'
                      ? <Link to={`/fees/receipts/${p.receiptNo}`}>{p.receiptNo}</Link>
                      : p.receiptNo}
                    <span style={{ color: 'var(--muted)', marginLeft: 10 }}>{fmtNum(p.paymentDate, lang)}</span>
                  </span>
                  <span>{fmtNum(money(p.totalAmount), lang)}</span>
                </div>
              ))}
            </>
          )}

          {(fees.receipts ?? []).length === 0 && (
            <p style={{ color: 'var(--muted)', margin: 0 }}>{bi('Nothing has been collected yet.', 'এখনো কোনো ফি আদায় হয়নি।', lang)}</p>
          )}
        </div>
      )}

      {results !== null && results.length > 0 && (
        <div className="card">
          <h2>{tr('Results', lang)}</h2>
          <div className="row">
            <span>{bi('Every exam', 'সকল পরীক্ষা', lang)}</span>
            <span><Link to={`/students/${studentId}/results`}>{bi('Results report →', 'ফলাফল প্রতিবেদন →', lang)}</Link></span>
          </div>
          {results.map(({ exam, tabulation }) => (
            <div className="row" key={exam.examId}>
              <span style={{ color: 'var(--ink)' }}>
                <Link to={`/report/${exam.examId}/${studentId}`}>
                  {trExamName(exam.examName, lang)} {fmtNum(exam.examYear, lang)}
                </Link>
                {!exam.published && (
                  <span className="pill none" style={{ marginLeft: 8 }}>{bi('not published', 'অপ্রকাশিত', lang)}</span>
                )}
              </span>
              <span>
                {tabulation.incomplete
                  ? <span style={{ color: 'var(--muted)' }}>{bi('marks not all in', 'সব নম্বর এখনো এন্ট্রি হয়নি', lang)}</span>
                  : <>
                      <strong style={{
                        color: tabulation.letter === 'F' ? 'var(--bad)' : 'var(--accent)',
                      }}>
                        {gpaText(tabulation.gpa)}
                      </strong>
                      <span style={{ color: 'var(--muted)' }}> · {tabulation.letter}</span>
                      {tabulation.failed.length > 0 && (
                        <span style={{ color: 'var(--bad)' }}>
                          {' · '}{bi('failed', 'অকৃতকার্য:', lang)} {tabulation.failed.map((s) => subjectDisplayName(s, lang)).join(', ')}
                        </span>
                      )}
                    </>}
              </span>
            </div>
          ))}
        </div>
      )}

      {docs !== null && (
        <div className="card">
          <h2>{bi('Documents', 'সনদপত্র ও নথিপত্র', lang)}</h2>
          {docs.length === 0 && (
            <p style={{ color: 'var(--muted)', margin: 0 }}>
              {bi('Nothing has been issued to this student.', 'এই শিক্ষার্থীর নামে এখনো কোনো সনদপত্র ইস্যু হয়নি।', lang)}
            </p>
          )}
          {docs.map((d) => (
            <div className="row" key={d.serialNo}>
              <span style={{ color: 'var(--ink)' }}>
                <Link to={`/certificates/${d.serialNo}`}>{d.serialNo}</Link>
                <span style={{ color: 'var(--muted)', marginLeft: 10 }}>{typeLabel(d.type, lang)}</span>
              </span>
              <span>{fmtNum(d.issueDate, lang)}</span>
            </div>
          ))}
          <p style={{ marginTop: 12, marginBottom: 0 }}>
            <Link to="/certificates">{bi('Issue a certificate', 'সনদপত্র ইস্যু করুন', lang)}</Link>
            {' · '}
            <Link to="/id-cards">{bi('ID cards for this section', 'এই শাখার আইডি কার্ড', lang)}</Link>
          </p>
        </div>
      )}
    </div>
  );
}

function summarise(a: AttendanceSummary | null, lang: ReturnType<typeof useLang>) {
  if (!a || a.marked === 0) return <span style={{ color: 'var(--muted)' }}>{bi('no days marked', 'কোনো দিন হাজিরা নেওয়া হয়নি', lang)}</span>;
  const good = (a.percent ?? 0) >= 75;
  return (
    <span>
      <strong style={{ color: good ? 'var(--accent)' : 'var(--bad)' }}>{fmtNum(a.percent, lang)}%</strong>
      {' '}<span style={{ color: 'var(--muted)' }}>
        ({bi(`${a.present} of ${a.marked} days`, `${fmtNum(a.marked, lang)} দিনের মধ্যে ${fmtNum(a.present, lang)} দিন`, lang)})
      </span>
    </span>
  );
}

function colour(s: Status) {
  return s === 'P' ? '#0a730a' : s === 'A' ? '#c00000' : s === 'L' ? '#b45309' : '#1d4ed8';
}



