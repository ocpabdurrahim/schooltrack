import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { type SchoolClass, formatClassLabel, listClasses, todayInDhaka } from '../data/attendance';
import {
  CONDUCTS,
  DOCUMENT_TYPES,
  type DocumentType,
  type IssuedDocument,
  classLabelFor,
  conductLabelFor,
  deleteDocument,
  issueDocument,
  listDocuments,
  typeLabel,
} from '../data/documents';
import { type StudentDetail, findStudents } from '../data/people';
import { matchesStudent, searchNeedle } from '../data/studentsearch';
import { bi, fmtNum, studentDisplayName, tr, trClassName, useLang } from '../i18n';

export default function Certificates() {
  const lang = useLang();
  const trClassDisplay = (raw: string) => (raw.includes(' - ')
    ? raw.split(' - ').map((p, i) => (i === 0 ? trClassName(p, lang) : tr(p, lang))).join(' - ')
    : trClassName(raw, lang));
  const { access } = useAuth();
  const navigate = useNavigate();

  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [students, setStudents] = useState<StudentDetail[]>([]);
  const [loadingRoster, setLoadingRoster] = useState(true);

  // Cascading student pickers + quick search
  const [className, setClassName] = useState('');
  const [classId, setClassId] = useState('');
  const [rollFilter, setRollFilter] = useState('');
  const [search, setSearch] = useState('');
  const [student, setStudent] = useState<StudentDetail | null>(null);

  const [type, setType] = useState<DocumentType>('TESTIMONIAL');
  const [issueDate, setIssueDate] = useState(todayInDhaka());
  const [dateOfLeaving, setDateOfLeaving] = useState('');
  const [reason, setReason] = useState('');
  const [conduct, setConduct] = useState(CONDUCTS[0]);
  const [remarks, setRemarks] = useState('');

  const [register, setRegister] = useState<IssuedDocument[]>([]);
  const [confirmDeleteSerial, setConfirmDeleteSerial] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');

  const loadRegister = () =>
    listDocuments()
      .then(setRegister)
      .catch(() => setProblem(bi('Could not read the register. Only the head and the office may.', 'রেজিস্টার পড়া যায়নি। শুধু প্রধান শিক্ষক ও অফিস এটি দেখতে পারেন।', lang)))
      .finally(() => setBusy(false));

  useEffect(() => {
    loadRegister();
    Promise.all([listClasses(), findStudents(null, '', true)])
      .then(([c, allStudents]) => {
        setClasses(c);
        setStudents(allStudents);
      })
      .catch(() => { /* register error banner already covers auth failures */ })
      .finally(() => setLoadingRoster(false));
  }, []);

  const classNames = useMemo(
    () => [...new Set(classes.map((c) => c.className))],
    [classes],
  );

  const classById = useMemo(
    () => new Map(classes.map((c) => [c.classId, c])),
    [classes],
  );

  const effectiveClass = (s: StudentDetail) => {
    const cls = classById.get(s.classId);
    return {
      className: cls?.className || s.className,
      section: cls ? cls.section : s.section,
    };
  };

  const sectionOptions = useMemo(
    () => (className ? classes.filter((c) => c.className === className) : classes),
    [classes, className],
  );

  const hasAnySection = useMemo(
    () => sectionOptions.some((c) => c.section.trim() !== ''),
    [sectionOptions],
  );

  const scopeByClassSection = useMemo(
    () => students.filter((s) => {
      const eff = effectiveClass(s);
      return (!className || eff.className === className) && (!classId || s.classId === classId);
    }),
    [students, className, classId, classById],
  );

  const rollOptions = useMemo(() => {
    const byRoll = new Map<number, StudentDetail[]>();
    for (const s of scopeByClassSection) {
      const list = byRoll.get(s.rollNo);
      if (list) list.push(s);
      else byRoll.set(s.rollNo, [s]);
    }
    return [...byRoll.entries()].sort((a, b) => a[0] - b[0]);
  }, [scopeByClassSection]);

  const matchingStudents = useMemo(() => {
    const needle = searchNeedle(search);
    return scopeByClassSection.filter((s) => {
      if (rollFilter && String(s.rollNo) !== rollFilter) return false;
      return matchesStudent(s, needle);
    });
  }, [scopeByClassSection, rollFilter, search]);

  function pickClass(nextClassName: string) {
    setClassName(nextClassName);
    const matchingSecs = nextClassName
      ? classes.filter((c) => c.className === nextClassName)
      : [];
    const autoClassId = matchingSecs.length === 1 && !matchingSecs[0].section.trim()
      ? matchingSecs[0].classId
      : '';
    setClassId(autoClassId);
    setRollFilter('');
    if (student && nextClassName && student.className !== nextClassName) {
      setStudent(null);
    }
  }

  function pickSection(nextClassId: string) {
    setClassId(nextClassId);
    setRollFilter('');
    if (student && nextClassId && student.classId !== nextClassId) {
      setStudent(null);
    }
  }

  function pickRoll(nextRoll: string) {
    setRollFilter(nextRoll);
    if (!nextRoll) return;
    const matches = scopeByClassSection.filter((s) => String(s.rollNo) === nextRoll);
    if (matches.length === 1) {
      setStudent(matches[0]);
      setProblem('');
    }
  }

  function chooseStudent(id: string) {
    const picked = students.find((s) => s.studentId === id) ?? null;
    setStudent(picked);
    setProblem('');
    if (picked) {
      setClassName(picked.className);
      setClassId(picked.classId);
    }
  }

  function resetFilters() {
    setClassName('');
    setClassId('');
    setRollFilter('');
    setSearch('');
    setStudent(null);
    setProblem('');
  }

  async function issue() {
    if (!student) { setProblem(bi('Find the student first.', 'প্রথমে শিক্ষার্থী খুঁজুন।', lang)); return; }
    if (type === 'TRANSFER' && !dateOfLeaving) {
      setProblem(bi('A transfer certificate needs the date the student left.', 'ছাড়পত্রের জন্য শিক্ষার্থীর বিদ্যালয় ত্যাগের তারিখ লাগবে।', lang));
      return;
    }
    const eff = effectiveClass(student);
    setBusy(true);
    setProblem('');
    try {
      const serialNo = await issueDocument({
        type,
        student: { ...student, className: eff.className, section: eff.section },
        issueDate,
        issuedBy: access.kind === 'staff' ? access.email : '',
        dateOfLeaving: type === 'TRANSFER' ? dateOfLeaving : undefined,
        reason: type === 'TRANSFER' ? reason : undefined,
        conduct: type === 'TRANSFER' ? undefined : conduct,
        remarks,
      });
      navigate(`/certificates/${serialNo}`);
    } catch {
      setProblem(bi('That was refused. Only the head or the office may issue a certificate.', 'অনুমতি দেওয়া হয়নি। শুধু প্রধান শিক্ষক বা অফিস সনদ ইস্যু করতে পারেন।', lang));
      setBusy(false);
    }
  }

  async function removeTestimonial(serialNo: string) {
    setBusy(true);
    setProblem('');
    try {
      await deleteDocument(serialNo);
      setConfirmDeleteSerial(null);
      await loadRegister();
    } catch {
      setProblem(
        bi(
          'Could not delete that testimonial. Only the head or office may.',
          'প্রশংসাপত্রটি মুছা যায়নি। শুধুমাত্র প্রধান শিক্ষক বা অফিস এটি মুছতে পারবেন।',
          lang,
        ),
      );
      setBusy(false);
    }
  }

  return (
    <div className="wrap">
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <h1 style={{ marginBottom: 4 }}>{tr('Certificates', lang)}</h1>
            <h2 style={{ margin: 0 }}>
              {student
                ? (() => {
                  const eff = effectiveClass(student);
                  return `${studentDisplayName(student, lang)} · ${formatClassLabel(trClassName(eff.className, lang), eff.section)} · ${tr('Roll', lang)} ${fmtNum(student.rollNo, lang)}`;
                })()
                : bi('Find the student first', 'প্রথমে শিক্ষার্থী খুঁজুন', lang)}
            </h2>
          </div>
          <button type="button" className="collect-btn-sm" onClick={resetFilters}>
            {bi('Reset Filters', 'ফিল্টার রিসেট', lang)}
          </button>
        </div>

        <div className="collect-grid-5" style={{ marginTop: 14 }}>
          <div className="collect-field">
            <label htmlFor="cc-cls">{tr('Class', lang)}</label>
            <select id="cc-cls" value={className} onChange={(e) => pickClass(e.target.value)}>
              <option value="">{bi('All Classes', 'সব শ্রেণি', lang)}</option>
              {classNames.map((n) => (
                <option key={n} value={n}>{trClassName(n, lang)}</option>
              ))}
            </select>
          </div>
          {(hasAnySection || sectionOptions.length > 1) && (
            <div className="collect-field">
              <label htmlFor="cc-sec">{tr('Section', lang)}</label>
              <select
                id="cc-sec"
                value={classId}
                onChange={(e) => pickSection(e.target.value)}
              >
                <option value="">{bi('All Sections', 'সব শাখা', lang)}</option>
                {sectionOptions.map((c) => (
                  <option key={c.classId} value={c.classId}>
                    {className ? (c.section || bi('No section', 'শাখা নেই', lang)) : trClassDisplay(c.displayName)}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="collect-field">
            <label htmlFor="cc-rol">{tr('Roll No', lang)}</label>
            <select id="cc-rol" value={rollFilter} onChange={(e) => pickRoll(e.target.value)}>
              <option value="">{bi('All Rolls', 'সব রোল', lang)}</option>
              {rollOptions.map(([roll, list]) => (
                <option key={roll} value={String(roll)}>
                  {list.length === 1
                    ? `${tr('Roll', lang)} #${fmtNum(roll, lang)} — ${studentDisplayName(list[0], lang)}`
                    : `${tr('Roll', lang)} #${fmtNum(roll, lang)} (${fmtNum(list.length, lang)})`}
                </option>
              ))}
            </select>
          </div>
          <div className="collect-field" style={{ gridColumn: 'span 2' }}>
            <label htmlFor="q">{bi('Search', 'খুঁজুন', lang)}</label>
            <input
              id="q"
              autoComplete="off"
              placeholder={bi('Name, Reg#, or Roll...', 'নাম, রেজি নং বা রোল...', lang)}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        <div style={{ marginTop: 10 }}>
          <label htmlFor="cc-stu">
            {tr('Student', lang)}{' '}
            <span className="collect-badge info">
              {fmtNum(matchingStudents.length, lang)} {bi(matchingStudents.length === 1 ? 'student' : 'students', 'জন', lang)}
            </span>
          </label>
          <select
            id="cc-stu"
            value={student?.studentId ?? ''}
            onChange={(e) => chooseStudent(e.target.value)}
            disabled={loadingRoster}
          >
            <option value="">
              {loadingRoster
                ? bi('Loading students…', 'শিক্ষার্থী লোড হচ্ছে…', lang)
                : matchingStudents.length
                  ? bi('--------- Select Student ---------', '--------- শিক্ষার্থী নির্বাচন করুন ---------', lang)
                  : bi('No matching students found', 'কোনো শিক্ষার্থী পাওয়া যায়নি', lang)}
            </option>
            {matchingStudents.map((s) => {
              const eff = effectiveClass(s);
              return (
                <option key={s.studentId} value={s.studentId}>
                  {tr('Roll', lang)} #{fmtNum(s.rollNo, lang)} — {studentDisplayName(s, lang)} ({formatClassLabel(trClassName(eff.className, lang), eff.section)}
                  {s.status === 'I' ? ` · ${bi('left', 'ত্যাগ করেছে', lang)}` : ''})
                </option>
              );
            })}
          </select>
        </div>

        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '8px 0 0' }}>
          {bi(
            'Students who have left are included — a transfer certificate is usually asked for after they have gone.',
            'বিদ্যালয় ত্যাগ করা শিক্ষার্থীরাও তালিকায় রয়েছে — সাধারণত ছাড়পত্র বিদ্যালয় ত্যাগের পরেই চাওয়া হয়।',
            lang,
          )}
        </p>
        {problem && <div className="err">{problem}</div>}
      </div>

      {student && (
        <div className="card">
          <h2>{bi('Issue', 'সনদ ইস্যু করুন', lang)}</h2>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ flex: '2 1 220px' }}>
              <label htmlFor="ty">{bi('Certificate', 'সনদের ধরন', lang)}</label>
              <select id="ty" value={type} onChange={(e) => setType(e.target.value as DocumentType)}>
                {DOCUMENT_TYPES.map((d) => (
                  <option key={d.type} value={d.type}>{typeLabel(d.type, lang)}</option>
                ))}
              </select>
            </div>
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="id">{bi('Issue date', 'ইস্যুর তারিখ', lang)}</label>
              <input id="id" type="date" value={issueDate}
                     onChange={(e) => setIssueDate(e.target.value)} />
            </div>
          </div>

          {type === 'TRANSFER' ? (
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 160px' }}>
                <label htmlFor="dl">{bi('Date of leaving', 'বিদ্যালয় ত্যাগের তারিখ', lang)}</label>
                <input id="dl" type="date" value={dateOfLeaving}
                       onChange={(e) => setDateOfLeaving(e.target.value)} />
              </div>
              <div style={{ flex: '2 1 220px' }}>
                <label htmlFor="rs">{bi('Reason', 'কারণ', lang)}</label>
                <input id="rs" placeholder={bi('guardian transferred', 'অভিভাবকের বদলি', lang)} value={reason}
                       onChange={(e) => setReason(e.target.value)} />
              </div>
            </div>
          ) : (
            <>
              <label htmlFor="cd">{bi('Conduct', 'আচার-আচরণ', lang)}</label>
              <select id="cd" value={conduct} onChange={(e) => setConduct(e.target.value)}>
                {CONDUCTS.map((c) => <option key={c} value={c}>{conductLabelFor(c, lang)}</option>)}
              </select>
            </>
          )}

          <label htmlFor="rm">{bi('Remarks', 'মন্তব্য', lang)}</label>
          <input id="rm" value={remarks} onChange={(e) => setRemarks(e.target.value)} />

          <button onClick={issue} disabled={busy}>
            {busy
              ? bi('Issuing…', 'ইস্যু হচ্ছে…', lang)
              : bi(`Issue ${typeLabel(type).toLowerCase()}`, `${typeLabel(type, 'bn')} ইস্যু করুন`, lang)}
          </button>
          <p style={{ color: 'var(--muted)', fontSize: 13 }}>
            {bi(
              "The certificate is recorded in the register with a serial number before it is printed, and the student's class and parents' names are copied onto it as they are today — a transfer certificate must keep saying Class 8 even after the roll is promoted.",
              'প্রিন্টের আগে সনদটি ক্রমিক নম্বরসহ রেজিস্টারে সংরক্ষণ করা হয় এবং শিক্ষার্থীর আজকের শ্রেণি ও পিতা-মাতার নাম অপরিবর্তনীয়ভাবে নথিতে যুক্ত হয়।',
              lang,
            )}
          </p>
        </div>
      )}

      <div className="card">
        <h2>
          {busy
            ? bi('Working…', 'কাজ চলছে…', lang)
            : bi(`Register · ${register.length} issued`, `রেজিস্টার · ${fmtNum(register.length, lang)}টি ইস্যুকৃত`, lang)}
        </h2>
        {!busy && register.length === 0 && (
          <p style={{ color: 'var(--muted)', margin: 0 }}>{bi('Nothing has been issued yet.', 'এখনও কোনো সনদ ইস্যু করা হয়নি।', lang)}</p>
        )}
        {register.map((d) => (
          <div className="row" key={d.serialNo} style={{ flexWrap: 'wrap', gap: 8 }}>
            <span style={{ color: 'var(--ink)' }}>
              <Link to={`/certificates/${d.serialNo}`}>{d.serialNo}</Link>
              <span style={{ color: 'var(--muted)', marginLeft: 10 }}>
                {studentDisplayName(d.studentName, d.studentNameBn, lang)} · {classLabelFor(d.classLabel, lang, classes, d.type === 'TESTIMONIAL')}
              </span>
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ color: 'var(--muted)' }}>{typeLabel(d.type, lang)}</span>
              <span>{fmtNum(d.issueDate, lang)}</span>
              {d.type === 'TESTIMONIAL' && (
                confirmDeleteSerial === d.serialNo ? (
                  <>
                    <button
                      type="button"
                      className="link"
                      style={{ color: '#b42318', fontWeight: 700 }}
                      disabled={busy}
                      onClick={() => removeTestimonial(d.serialNo)}
                    >
                      {bi('confirm delete', 'মুছুন নিশ্চিত করুন', lang)}
                    </button>
                    <button
                      type="button"
                      className="link"
                      disabled={busy}
                      onClick={() => setConfirmDeleteSerial(null)}
                    >
                      {bi('cancel', 'বাতিল', lang)}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="link"
                    style={{ color: '#b42318' }}
                    disabled={busy}
                    onClick={() => setConfirmDeleteSerial(d.serialNo)}
                  >
                    {bi('delete', 'মুছুন', lang)}
                  </button>
                )
              )}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
