import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../auth';
import { type ClassRow, getSettings, listAllClasses, saveStudent } from '../data/admin';
import { canEditStudentInClass, managedClassesFor } from '../data/classteacher';
import { groupOptions, normalGroup } from '../data/groups';
import { normalReligion, religionOptions } from '../data/religions';
import { explainPrivilege, normalPrivilege, privilegeOptions } from '../data/privileges';
import { STUDENT_STATUSES, type StudentEnrollmentStatus, legacyStatusFor, normalStudentStatus } from '../data/studentstatus';
import { type Subject, listSubjects } from '../data/exams';
import { type StudentDetail, findStudents, getStudent, validateRollInSection } from '../data/people';
import { fileToCardPhoto } from '../data/photoFile';
import { deleteStudentPhoto, getStudentPhoto, saveStudentPhoto } from '../data/photos';
import { attachPendingStudentPhoto } from '../data/offline';
import { normalizeSessionYear } from '../data/session';
import { bi, fmtNum, studentDisplayName, subjectDisplayName, transliterateNameToBn, tr, trClassName, useLang } from '../i18n';

// Option values PHRASES does not cover yet; tr() would leave them in English.
const VALUE_BN: Record<string, string> = {
  General: 'সাধারণ',
  Christian: 'খ্রিস্টান',
  Buddhist: 'বৌদ্ধ',
};

const EXPLAIN_PRIVILEGE_BN: Record<string, string> = {
  General: 'কোনো ছাড় নেই — পূর্ণ নির্ধারিত হার',
  Scholarship: 'মাসিক বেতন মওকুফ',
  'Donor family': 'মাসিক বেতন মওকুফ',
  'Half fee': 'মাসিক বেতনে ৫০% ছাড়',
};

type Form = {
  fullName: string;
  fullNameBn: string;
  rollNo: number;
  classId: string;
  regNo: string;
  groupName: string;
  religion: string;
  privilege: string;
  optionalSubjectId: string;
  gender: string;
  dob: string;
  admissionDate: string;
  session: string;
  newAdmission: boolean;
  fatherName: string;
  motherName: string;
  bloodGroup: string;
  mobileNo: string;
  studentStatus: StudentEnrollmentStatus;
  status: 'A' | 'I';
};

const blank: Form = {
  fullName: '', fullNameBn: '', rollNo: 0, classId: '', regNo: '', groupName: '', religion: '',
  privilege: 'General', optionalSubjectId: '', gender: '',
  dob: '', admissionDate: '', session: '', newAdmission: true, fatherName: '', motherName: '', bloodGroup: '', mobileNo: '',
  studentStatus: 'Running', status: 'A',
};

export default function StudentEdit() {
  const lang = useLang();
  const { studentId } = useParams();
  const navigate = useNavigate();
  const isNew = !studentId;

  const { access } = useAuth();
  const [form, setForm] = useState<Form>(blank);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [sectionStudents, setSectionStudents] = useState<StudentDetail[]>([]);
  const [activeSession, setActiveSession] = useState(() => String(new Date().getFullYear()));
  const [rollTouched, setRollTouched] = useState(false);
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');
  const [savedBanner, setSavedBanner] = useState<{ id: string; name: string; nameBn: string; rollNo: number } | null>(null);

  // The photo is held here until the record is saved, so that backing out of
  // a half-finished form leaves nothing behind -- and so that a NEW student
  // gets their picture written under the number the save hands back.
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoChanged, setPhotoChanged] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const isClassTeacherOnly = access.kind === 'staff' && access.role === 'CLASS_TEACHER';

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        // ALL classes, not only the ones in use: a student may sit in a section
        // that has since been retired, and filtering it out here would silently
        // blank their section the next time anyone saved the record.
        const [cs, settings] = await Promise.all([
          listAllClasses(),
          getSettings().catch(() => null),
        ]);
        if (!live) return;
        const resolvedSession = normalizeSessionYear(settings?.sessionLabel, String(new Date().getFullYear()));
        setActiveSession(resolvedSession);
        setClasses(cs);
        listSubjects().then((ss) => { if (live) setSubjects(ss); }).catch(() => {});

        if (studentId) {
          const s = await getStudent(studentId);
          if (!live) return;
          if (!s) { setProblem(bi('No student with that number.', 'এই নম্বরের কোনো শিক্ষার্থী নেই।', lang)); return; }
          if (isClassTeacherOnly && !canEditStudentInClass(access, s.classId, cs)) {
            setProblem(bi(
              'As a Class Teacher you may add or edit students only in your assigned class.',
              'শ্রেণি শিক্ষক হিসেবে আপনি কেবল আপনার নির্ধারিত শ্রেণিতে শিক্ষার্থী যোগ বা সম্পাদনা করতে পারবেন।',
              lang,
            ));
          }
          getStudentPhoto(studentId).then((j) => { if (live) setPhoto(j); }).catch(() => {});
          setForm({
            fullName: s.fullName ?? '',
            fullNameBn: (s.fullNameBn ?? '').trim() || transliterateNameToBn(s.fullName ?? ''),
            rollNo: s.rollNo ?? 0,
            classId: s.classId ?? '',
            regNo: s.regNo ?? '',
            // Through normalGroup, so a record written "commerce" by hand or by
            // an older import arrives as one of the picker's own options. Left
            // raw it would match none of them, the picker would read as "none",
            // and the next save would quietly wipe the group.
            groupName: normalGroup(s.groupName),
            religion: normalReligion(s.religion),
            // Blank reads as Regular, which is what every record written
            // before this field existed means: the full rate.
            privilege: normalPrivilege(s.privilege),
            optionalSubjectId: s.optionalSubjectId ?? '',
            gender: s.gender ?? '',
            dob: s.dob ?? '',
            admissionDate: s.admissionDate ?? '',
            session: s.session ?? '',
            newAdmission: s.newAdmission !== false,
            fatherName: s.fatherName ?? '',
            motherName: s.motherName ?? '',
            bloodGroup: s.bloodGroup ?? '',
            mobileNo: s.mobileNo ?? '',
            studentStatus: normalStudentStatus(s),
            status: s.status ?? 'A',
          });
        } else {
          const allowed = managedClassesFor(access, cs).filter((c) => c.active !== false);
          if (allowed[0]) setForm((f) => ({ ...f, classId: allowed[0].classId, session: resolvedSession }));
          else {
            setForm((f) => ({ ...f, session: resolvedSession }));
            if (isClassTeacherOnly) {
              setProblem(bi(
                'No class is assigned to you yet. Ask an administrator to assign your class.',
                'আপনার জন্য এখনো কোনো শ্রেণি নির্ধারণ করা হয়নি। অ্যাডমিনকে আপনার শ্রেণি নির্ধারণ করতে বলুন।',
                lang,
              ));
            }
          }
        }
      } catch {
        if (live) setProblem(bi('Could not load this page.', 'পৃষ্ঠাটি লোড করা যায়নি।', lang));
      } finally {
        if (live) setBusy(false);
      }
    })();
    return () => { live = false; };
  }, [studentId]);

  useEffect(() => {
    let live = true;
    if (!form.classId) {
      setSectionStudents([]);
      return;
    }
    findStudents(form.classId, '')
      .then((list) => { if (live) setSectionStudents(list); })
      .catch(() => { if (live) setSectionStudents([]); });
    return () => { live = false; };
  }, [form.classId]);

  const liveRollError = useMemo(() => {
    if (form.status === 'I') return '';
    if (!form.rollNo && !rollTouched) return '';
    return validateRollInSection(form.rollNo, sectionStudents, studentId ?? '');
  }, [form.status, form.rollNo, rollTouched, sectionStudents, studentId]);

  const text = (k: keyof Form) => ({
    value: String(form[k] ?? ''),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm({ ...form, [k]: e.target.value }),
  });

  async function choose(file: File | undefined) {
    if (!file) return;
    setPhotoBusy(true);
    setProblem('');
    try {
      setPhoto(await fileToCardPhoto(file));
      setPhotoChanged(true);
    } catch (e) {
      setProblem(lang === 'bn' ? 'ছবিটি পড়া যায়নি।' : e instanceof Error ? e.message : 'That photo could not be read.');
    } finally {
      setPhotoBusy(false);
      // so that picking the SAME file again after a failure still fires
      if (pick.current) pick.current.value = '';
    }
  }

  async function save(addAnother = false) {
    const trimmedName = form.fullName.trim();
    if (!trimmedName) { setProblem(bi('A student needs a name.', 'শিক্ষার্থীর নাম প্রয়োজন।', lang)); return; }
    if (!form.classId) { setProblem(bi('Pick a section. If there are none, add one first.', 'একটি শাখা নির্বাচন করুন। শাখা না থাকলে প্রথমে যোগ করুন।', lang)); return; }
    if (isClassTeacherOnly && !canEditStudentInClass(access, form.classId, classes)) {
      setProblem(bi('You may add or edit students only in your assigned class.', 'আপনি কেবল আপনার নির্ধারিত শ্রেণিতে শিক্ষার্থী যোগ বা সম্পাদনা করতে পারবেন।', lang));
      return;
    }

    setBusy(true);
    setProblem('');
    setSavedBanner(null);
    try {
      const liveSection = await findStudents(form.classId, '');
      setSectionStudents(liveSection);
      if (form.status !== 'I') {
        const rollIssue = validateRollInSection(form.rollNo, liveSection, studentId ?? '');
        if (rollIssue) {
          setRollTouched(true);
          setProblem(rollIssue);
          setBusy(false);
          return;
        }
      }

      const id = await saveStudent({ ...form, studentId, className: '', section: '' }, classes);

      // After the record, never before: a new student has no number to file a
      // photo under until the save has handed one back.
      if (photoChanged) {
        const who = access.kind === 'staff' ? access.email : '';
        if (id.startsWith('OFFLINE-')) {
          if (photo) attachPendingStudentPhoto(id, photo, who);
        } else if (photo) {
          await saveStudentPhoto(id, photo, who);
        } else {
          await deleteStudentPhoto(id);
        }
      }

      if (addAnother && isNew) {
        if (form.status !== 'I') {
          setSectionStudents((prev) => [
            ...prev.filter((s) => s.studentId !== id),
            { ...form, studentId: id, className: '', section: '' },
          ]);
        }
        setSavedBanner({ id, name: trimmedName, nameBn: form.fullNameBn, rollNo: form.rollNo });
        setForm({
          ...blank,
          classId: form.classId,
          admissionDate: form.admissionDate,
          session: form.session || activeSession,
        });
        setRollTouched(false);
        setPhoto(null);
        setPhotoChanged(false);
        if (pick.current) pick.current.value = '';
        setBusy(false);
        window.scrollTo?.({ top: 0, behavior: 'smooth' });
        setTimeout(() => nameRef.current?.focus(), 0);
        return;
      }

      navigate(`/students/${id}`);
    } catch {
      setProblem(bi(
        'That save was refused. Only the head, the office, or the assigned class teacher may save this student.',
        'সংরক্ষণটি প্রত্যাখ্যাত হয়েছে। শুধু প্রধান শিক্ষক, অফিস বা নির্ধারিত শ্রেণি শিক্ষক এই শিক্ষার্থী সংরক্ষণ করতে পারেন।',
        lang,
      ));
      setBusy(false);
    }
  }

  /**
   * The optional papers this student's class offers.
   *
   * Left blank, the student sits EVERY optional their stream offers, which is
   * how a Science student came to show both Higher Maths and Agriculture.
   * Recording it is what keeps one 4th subject on the sheet.
   */
  const myClass = classes.find((c) => c.classId === form.classId);
  const optionalSubjects = subjects.filter(
    (s) => s.isOptional && (!myClass || (s.classNames ?? []).includes(myClass.className)),
  );

  return (
    <div className="wrap">
      <div className="card">
        <h1>{isNew ? bi('New student', 'নতুন শিক্ষার্থী', lang) : bi(`Edit student ${studentId}`, `শিক্ষার্থী ${fmtNum(studentId, lang)} সম্পাদনা`, lang)}</h1>
        <h2>
          {isNew
            ? bi(
                'The student number is given automatically, and becomes the QR code on the ID card',
                'শিক্ষার্থী নম্বর স্বয়ংক্রিয়ভাবে দেওয়া হবে এবং এটি আইডি কার্ডের কিউআর কোড হিসেবে ব্যবহৃত হবে',
                lang,
              )
            : bi(`Card code SMS-STU-${studentId}`, `কার্ড কোড SMS-STU-${studentId}`, lang)}
        </h2>
        {savedBanner && (
          <div className="good" style={{ marginBottom: 12 }}>
            {bi('Saved', 'সংরক্ষিত হয়েছে:', lang)} <strong>{studentDisplayName(savedBanner.name, savedBanner.nameBn, lang)}</strong>
            {savedBanner.rollNo > 0 ? bi(` (Roll ${savedBanner.rollNo})`, ` (রোল ${fmtNum(savedBanner.rollNo, lang)})`, lang) : ''} — {bi(`Student #${savedBanner.id}`, `শিক্ষার্থী #${fmtNum(savedBanner.id, lang)}`, lang)}.{' '}
            <Link to={`/students/${savedBanner.id}`}>{bi('View student', 'শিক্ষার্থীর প্রোফাইল দেখুন', lang)}</Link>
          </div>
        )}

        <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div>
            <label htmlFor="photo">{bi('Photo', 'ছবি', lang)}</label>
            <div style={{
              width: 92, height: 115, borderRadius: 8,
              border: '1px dashed var(--line)', overflow: 'hidden',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--muted)', fontSize: 12, background: 'var(--bg-soft, transparent)',
            }}>
              {photo
                ? <img src={photo} alt="" style={{
                    width: '100%', height: '100%', objectFit: 'cover',
                  }} />
                : <span>{photoBusy ? '…' : bi('none', 'নেই', lang)}</span>}
            </div>
            <input ref={pick} id="photo" type="file" accept="image/*"
                   style={{ display: 'none' }}
                   onChange={(e) => choose(e.target.files?.[0])} />
            <div style={{ display: 'flex', gap: 10, marginTop: 6, fontSize: 13 }}>
              <button type="button" className="link" onClick={() => pick.current?.click()}
                      disabled={photoBusy}>
                {photo ? bi('change', 'পরিবর্তন', lang) : bi('choose', 'নির্বাচন', lang)}
              </button>
              {photo && (
                <button type="button" className="link"
                        onClick={() => { setPhoto(null); setPhotoChanged(true); }}>
                  {tr('remove', lang)}
                </button>
              )}
            </div>
          </div>

          <div style={{ flex: '2 1 220px' }}>
            <label htmlFor="fn">{bi('Full name', 'পূর্ণ নাম (ইংরেজি)', lang)}</label>
            <input id="fn" ref={nameRef} {...text('fullName')} />
          </div>
          <div style={{ flex: '2 1 220px' }}>
            <label htmlFor="fnbn">{bi('Full name (Bangla / বাংলা)', 'পূর্ণ নাম (বাংলা)', lang)}</label>
            <input
              id="fnbn"
              lang="bn"
              placeholder={transliterateNameToBn(form.fullName) || 'মোঃ আবদুর রহিম'}
              {...text('fullNameBn')}
            />
            {!(form.fullNameBn ?? '').trim() && form.fullName.trim() && (
              <button
                type="button"
                className="link"
                style={{ fontSize: 12, marginTop: 4 }}
                onClick={() => setForm((f) => ({ ...f, fullNameBn: transliterateNameToBn(f.fullName) }))}
              >
                {bi('Fill from English name', 'ইংরেজি নাম থেকে পূরণ করুন', lang)}
              </button>
            )}
          </div>
          <div style={{ flex: '1 1 120px' }}>
            <label htmlFor="roll">{tr('Roll', lang)}</label>
            <input
              id="roll"
              type="number"
              min={1}
              aria-invalid={Boolean(liveRollError)}
              value={form.rollNo || ''}
              onChange={(e) => {
                setRollTouched(true);
                setForm({ ...form, rollNo: Number(e.target.value) });
              }}
            />
            {liveRollError && (
              <div style={{ color: 'var(--bad)', fontSize: 13, marginTop: 4 }}>
                {liveRollError}
              </div>
            )}
          </div>
        </div>

        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '2px 0 10px' }}>
          {bi(
            'The photo goes on the ID card, and is shrunk to card size as it is picked — pick the original from the camera, there is no need to resize it first. It is kept with the record, not in the student list, so it costs nothing to the pages that do not show it.',
            'এই ছবিটি আইডি কার্ডে ব্যবহৃত হবে এবং নির্বাচনের সাথে সাথেই কার্ডের মাপে ছোট হয়ে যাবে — ক্যামেরা থেকে তোলা মূল ছবিটিই নির্বাচন করুন।',
            lang,
          )}
        </p>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="cls">{tr('Section', lang)}</label>
            <select id="cls" value={form.classId}
                    disabled={isClassTeacherOnly && !isNew}
                    onChange={(e) => setForm({ ...form, classId: e.target.value })}>
              <option value="">{bi('— pick a section —', '— শাখা নির্বাচন করুন —', lang)}</option>
              {(isClassTeacherOnly
                ? managedClassesFor(access, classes).filter((c) => c.active !== false || c.classId === form.classId)
                : classes.filter((c) => c.active !== false || c.classId === form.classId)
              ).map((c) => (
                <option key={c.classId} value={c.classId}>
                  {trClassName(c.displayName, lang)}{c.active === false ? bi(' (retired)', ' (বন্ধ)', lang) : ''}
                </option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 120px' }}>
            <label htmlFor="sess">{tr('Session', lang)}</label>
            <input id="sess" placeholder={fmtNum(activeSession, lang)} {...text('session')} />
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="reg">{bi('Registration no.', 'রেজিস্ট্রেশন নং', lang)}</label>
            <input id="reg" {...text('regNo')} />
          </div>
          <div style={{ flex: '1 1 140px' }}>
            <label htmlFor="grp">{tr('Group', lang)}</label>
            <select id="grp" value={form.groupName}
                    onChange={(e) => setForm({ ...form, groupName: e.target.value })}>
              <option value="">{bi('— none —', '— নেই —', lang)}</option>
              {groupOptions(form.groupName).map((g) => (
                <option key={g} value={g}>{tr(g, lang)}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 140px' }}>
            <label htmlFor="rel">{tr('Religion', lang)}</label>
            <select id="rel" value={form.religion}
                    onChange={(e) => setForm({ ...form, religion: e.target.value })}>
              <option value="">{bi('— none —', '— নেই —', lang)}</option>
              {religionOptions(form.religion).map((r) => (
                <option key={r} value={r}>{bi(r, VALUE_BN[r] ?? tr(r, 'bn'), lang)}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 180px' }}>
            <label htmlFor="opt">{tr('Optional (4th subject)', lang)}</label>
            <select id="opt" value={form.optionalSubjectId}
                    onChange={(e) => setForm({ ...form, optionalSubjectId: e.target.value })}>
              <option value="">{bi('— not recorded —', '— নির্ধারিত নয় —', lang)}</option>
              {optionalSubjects.map((s) => (
                <option key={s.subjectId} value={s.subjectId}>{subjectDisplayName(s, lang)}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="priv">{tr('Category', lang)}</label>
            <select id="priv" value={form.privilege}
                    onChange={(e) => setForm({ ...form, privilege: e.target.value })}>
              {privilegeOptions(form.privilege).map((p) => (
                <option key={p} value={p}>{bi(p, VALUE_BN[p] ?? tr(p, 'bn'), lang)}</option>
              ))}
            </select>
          </div>
        </div>
        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
          <strong>{bi(form.privilege || 'General', VALUE_BN[form.privilege || 'General'] ?? tr(form.privilege || 'General', 'bn'), lang)}</strong>:{' '}
          {lang === 'bn'
            ? (EXPLAIN_PRIVILEGE_BN[form.privilege || 'General'] ?? 'মাসিক বেতনের ক্ষেত্রে প্রযোজ্য')
            : explainPrivilege(form.privilege)}.
          {' '}
          {bi(
            'Category changes the monthly tuition this student is charged from now on — it is not a discount on one receipt, and it never touches session, exam or other fees. Receipts already written are left as they were.',
            'ক্যাটাগরি অনুযায়ী এই শিক্ষার্থীর এখন থেকে মাসিক বেতন নির্ধারিত হবে — সেশন, পরীক্ষা বা অন্যান্য ফি এতে পরিবর্তিত হয় না এবং পূর্বের রসিদ অপরিবর্তিত থাকে।',
            lang,
          )}
        </p>
        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
          {bi(
            'The religion decides which religion paper this student sits. “Other” is a real answer — it means neither paper. Left blank, the student is expected to sit both, and their result will say it is not finished until this is filled in.',
            'ধর্ম অনুযায়ী শিক্ষার্থী কোন ধর্ম বিষয়ে পরীক্ষা দেবে তা নির্ধারিত হয়। “অন্যান্য” দিলে কোনো ধর্ম পত্র থাকে না। খালি রাখলে ফলাফল অসম্পূর্ণ দেখাতে পারে।',
            lang,
          )}
        </p>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 140px' }}>
            <label htmlFor="g">{tr('Gender', lang)}</label>
            <select id="g" value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value })}>
              <option value="">—</option>
              <option value="M">{tr('Male', lang)}</option>
              <option value="F">{tr('Female', lang)}</option>
            </select>
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="dob">{bi('Date of birth', 'জন্ম তারিখ', lang)}</label>
            <input id="dob" type="date" {...text('dob')} />
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="adm">{bi('Admission date', 'ভর্তির তারিখ', lang)}</label>
            <input id="adm" type="date" {...text('admissionDate')} />
          </div>
          <div style={{ flex: '1 1 120px' }}>
            <label htmlFor="bg">{tr('Blood Group', lang)}</label>
            <input id="bg" placeholder="B+" {...text('bloodGroup')} />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 220px' }}>
            <label htmlFor="fa">{tr("Father's Name", lang)}</label>
            <input id="fa" {...text('fatherName')} />
          </div>
          <div style={{ flex: '1 1 220px' }}>
            <label htmlFor="mo">{tr("Mother's Name", lang)}</label>
            <input id="mo" {...text('motherName')} />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 200px' }}>
            <label htmlFor="mob">{bi("Guardian's mobile", 'অভিভাবকের মোবাইল', lang)}</label>
            <input id="mob" {...text('mobileNo')} />
          </div>
          <div style={{ flex: '1 1 200px' }}>
            <label htmlFor="st">{tr('Status', lang)}</label>
            <select
              id="st"
              value={form.studentStatus}
              onChange={(e) => {
                const nextStatus = e.target.value as StudentEnrollmentStatus;
                setForm({ ...form, studentStatus: nextStatus, status: legacyStatusFor(nextStatus) });
              }}
            >
              {STUDENT_STATUSES.map((st) => (
                <option key={st} value={st}>{tr(st, lang)}</option>
              ))}
            </select>
          </div>
        </div>

        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
          <input
            type="checkbox"
            style={{ width: 'auto' }}
            checked={form.newAdmission}
            onChange={(e) => setForm({ ...form, newAdmission: e.target.checked })}
          />
          {bi('New admission (charges Admission fee; uncheck for continuing students)', 'নতুন ভর্তি (ভর্তি ফি প্রযোজ্য হবে; পুরনো শিক্ষার্থীর ক্ষেত্রে টিক তুলে দিন)', lang)}
        </label>

        <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 14 }}>
          {lang === 'bn' ? (
            <>
              <strong>নিয়মিত (Running)</strong> শিক্ষার্থীরা ফি আদায়ের হিসাবে থাকে।{' '}
              <strong>অনিয়মিত (Irregular)</strong> শিক্ষার্থীরা তালিকায় থাকলেও ফি আদায়ে গণনা হয় না।{' '}
              <strong>অপেক্ষমাণ (Pending)</strong> শিক্ষার্থীরা সক্রিয় তালিকা থেকে আর্কাইভে থাকে।{' '}
              <strong>টিসি নিয়ে চলে গেছে (Left on TC)</strong> শিক্ষার্থীরা ফি ও দৈনিক হাজিরার বাইরে থাকে।
            </>
          ) : (
            <>
              <strong>Running</strong> students are counted in fee collection.{' '}
              <strong>Irregular</strong> students stay on the roll but are counted out of fee collection.{' '}
              <strong>Pending</strong> archives undecided students off active lists, registers, and fees while keeping past records.{' '}
              <strong>Left on TC</strong> marks the student as left and counts them out of fee collection and daily registers.
            </>
          )}
        </p>

        <div className="btn-row" style={{ alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => void save(false)}
            disabled={busy || Boolean(liveRollError) || (isClassTeacherOnly && (!form.classId || !canEditStudentInClass(access, form.classId, classes)))}
          >
            {busy ? tr('Saving…', lang) : bi('Save student', 'শিক্ষার্থী সংরক্ষণ করুন', lang)}
          </button>
          {isNew && (
            <button
              type="button"
              className="ghost"
              onClick={() => void save(true)}
              disabled={busy || Boolean(liveRollError) || (isClassTeacherOnly && (!form.classId || !canEditStudentInClass(access, form.classId, classes)))}
            >
              {busy ? tr('Saving…', lang) : bi('Save & add another', 'সংরক্ষণ ও আরেকজন যোগ করুন', lang)}
            </button>
          )}
          <Link to={studentId ? `/students/${studentId}` : '/students'}
                style={{ fontSize: 14 }}>
            {tr('Cancel', lang)}
          </Link>
        </div>
        {problem && <div className="err">{problem}</div>}
      </div>
    </div>
  );
}
