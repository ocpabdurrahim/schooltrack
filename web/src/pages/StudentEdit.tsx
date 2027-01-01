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
import { transliterateNameToBn } from '../i18n';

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
  const [savedBanner, setSavedBanner] = useState<{ id: string; name: string; rollNo: number } | null>(null);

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
          if (!s) { setProblem('No student with that number.'); return; }
          if (isClassTeacherOnly && !canEditStudentInClass(access, s.classId, cs)) {
            setProblem('As a Class Teacher you may add or edit students only in your assigned class.');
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
              setProblem('No class is assigned to you yet. Ask an administrator to assign your class.');
            }
          }
        }
      } catch {
        if (live) setProblem('Could not load this page.');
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
      setProblem(e instanceof Error ? e.message : 'That photo could not be read.');
    } finally {
      setPhotoBusy(false);
      // so that picking the SAME file again after a failure still fires
      if (pick.current) pick.current.value = '';
    }
  }

  async function save(addAnother = false) {
    const trimmedName = form.fullName.trim();
    if (!trimmedName) { setProblem('A student needs a name.'); return; }
    if (!form.classId) { setProblem('Pick a section. If there are none, add one first.'); return; }
    if (isClassTeacherOnly && !canEditStudentInClass(access, form.classId, classes)) {
      setProblem('You may add or edit students only in your assigned class.');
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
        setSavedBanner({ id, name: trimmedName, rollNo: form.rollNo });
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
      setProblem(
        'That save was refused. Only the head, the office, or the assigned class teacher may save this student.',
      );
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
        <h1>{isNew ? 'New student' : `Edit student ${studentId}`}</h1>
        <h2>
          {isNew
            ? 'The student number is given automatically, and becomes the QR code on the ID card'
            : `Card code SMS-STU-${studentId}`}
        </h2>
        {savedBanner && (
          <div className="good" style={{ marginBottom: 12 }}>
            Saved <strong>{savedBanner.name}</strong>
            {savedBanner.rollNo > 0 ? ` (Roll ${savedBanner.rollNo})` : ''} — Student #{savedBanner.id}.{' '}
            <Link to={`/students/${savedBanner.id}`}>View student</Link>
          </div>
        )}

        <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div>
            <label htmlFor="photo">Photo</label>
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
                : <span>{photoBusy ? '…' : 'none'}</span>}
            </div>
            <input ref={pick} id="photo" type="file" accept="image/*"
                   style={{ display: 'none' }}
                   onChange={(e) => choose(e.target.files?.[0])} />
            <div style={{ display: 'flex', gap: 10, marginTop: 6, fontSize: 13 }}>
              <button type="button" className="link" onClick={() => pick.current?.click()}
                      disabled={photoBusy}>
                {photo ? 'change' : 'choose'}
              </button>
              {photo && (
                <button type="button" className="link"
                        onClick={() => { setPhoto(null); setPhotoChanged(true); }}>
                  remove
                </button>
              )}
            </div>
          </div>

          <div style={{ flex: '2 1 220px' }}>
            <label htmlFor="fn">Full name</label>
            <input id="fn" ref={nameRef} {...text('fullName')} />
          </div>
          <div style={{ flex: '2 1 220px' }}>
            <label htmlFor="fnbn">Full name (Bangla / বাংলা)</label>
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
                Fill from English name
              </button>
            )}
          </div>
          <div style={{ flex: '1 1 120px' }}>
            <label htmlFor="roll">Roll</label>
            {/* empty rather than 0 on a new record: a prefilled zero has to be
                deleted before every single student is typed in */}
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
          The photo goes on the ID card, and is shrunk to card size as it is picked —
          pick the original from the camera, there is no need to resize it first. It is
          kept with the record, not in the student list, so it costs nothing to the pages
          that do not show it.
        </p>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="cls">Section</label>
            <select id="cls" value={form.classId}
                    disabled={isClassTeacherOnly && !isNew}
                    onChange={(e) => setForm({ ...form, classId: e.target.value })}>
              <option value="">— pick a section —</option>
              {(isClassTeacherOnly
                ? managedClassesFor(access, classes).filter((c) => c.active !== false || c.classId === form.classId)
                : classes.filter((c) => c.active !== false || c.classId === form.classId)
              ).map((c) => (
                <option key={c.classId} value={c.classId}>
                  {c.displayName}{c.active === false ? ' (retired)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 120px' }}>
            <label htmlFor="sess">Session</label>
            <input id="sess" placeholder={activeSession} {...text('session')} />
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="reg">Registration no.</label>
            <input id="reg" {...text('regNo')} />
          </div>
          <div style={{ flex: '1 1 140px' }}>
            <label htmlFor="grp">Group</label>
            <select id="grp" value={form.groupName}
                    onChange={(e) => setForm({ ...form, groupName: e.target.value })}>
              <option value="">— none —</option>
              {groupOptions(form.groupName).map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 140px' }}>
            <label htmlFor="rel">Religion</label>
            <select id="rel" value={form.religion}
                    onChange={(e) => setForm({ ...form, religion: e.target.value })}>
              <option value="">— none —</option>
              {religionOptions(form.religion).map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 180px' }}>
            <label htmlFor="opt">Optional (4th) subject</label>
            <select id="opt" value={form.optionalSubjectId}
                    onChange={(e) => setForm({ ...form, optionalSubjectId: e.target.value })}>
              <option value="">— not recorded —</option>
              {optionalSubjects.map((s) => (
                <option key={s.subjectId} value={s.subjectId}>{s.subjectName}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="priv">Category</label>
            <select id="priv" value={form.privilege}
                    onChange={(e) => setForm({ ...form, privilege: e.target.value })}>
              {privilegeOptions(form.privilege).map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>
        </div>
        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
          <strong>{form.privilege || 'General'}</strong>: {explainPrivilege(form.privilege)}.
          Category changes the monthly tuition this student is charged from now on
          — it is not a discount on one receipt, and it never touches session,
          exam or other fees. Receipts already written are left as they were.
        </p>
        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
          The religion decides which religion paper this student sits. “Other” is a real
          answer — it means neither paper. Left blank, the student is expected to sit
          both, and their result will say it is not finished until this is filled in.
        </p>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 140px' }}>
            <label htmlFor="g">Gender</label>
            <select id="g" value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value })}>
              <option value="">—</option>
              <option value="M">Male</option>
              <option value="F">Female</option>
            </select>
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="dob">Date of birth</label>
            <input id="dob" type="date" {...text('dob')} />
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="adm">Admission date</label>
            <input id="adm" type="date" {...text('admissionDate')} />
          </div>
          <div style={{ flex: '1 1 120px' }}>
            <label htmlFor="bg">Blood group</label>
            <input id="bg" placeholder="B+" {...text('bloodGroup')} />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 220px' }}>
            <label htmlFor="fa">Father's name</label>
            <input id="fa" {...text('fatherName')} />
          </div>
          <div style={{ flex: '1 1 220px' }}>
            <label htmlFor="mo">Mother's name</label>
            <input id="mo" {...text('motherName')} />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 200px' }}>
            <label htmlFor="mob">Guardian's mobile</label>
            <input id="mob" {...text('mobileNo')} />
          </div>
          <div style={{ flex: '1 1 200px' }}>
            <label htmlFor="st">Status</label>
            <select
              id="st"
              value={form.studentStatus}
              onChange={(e) => {
                const nextStatus = e.target.value as StudentEnrollmentStatus;
                setForm({ ...form, studentStatus: nextStatus, status: legacyStatusFor(nextStatus) });
              }}
            >
              {STUDENT_STATUSES.map((st) => (
                <option key={st} value={st}>{st}</option>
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
          New admission (charges Admission fee; uncheck for continuing students)
        </label>

        <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 14 }}>
          <strong>Running</strong> students are counted in fee collection.{' '}
          <strong>Irregular</strong> students stay on the roll but are counted out of fee collection.{' '}
          <strong>Pending</strong> archives undecided students off active lists, registers, and fees while keeping past records.{' '}
          <strong>Left on TC</strong> marks the student as left and counts them out of fee collection and daily registers.
        </p>

        <div className="btn-row" style={{ alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => void save(false)}
            disabled={busy || Boolean(liveRollError) || (isClassTeacherOnly && (!form.classId || !canEditStudentInClass(access, form.classId, classes)))}
          >
            {busy ? 'Saving…' : 'Save student'}
          </button>
          {isNew && (
            <button
              type="button"
              className="ghost"
              onClick={() => void save(true)}
              disabled={busy || Boolean(liveRollError) || (isClassTeacherOnly && (!form.classId || !canEditStudentInClass(access, form.classId, classes)))}
            >
              {busy ? 'Saving…' : 'Save & add another'}
            </button>
          )}
          <Link to={studentId ? `/students/${studentId}` : '/students'}
                style={{ fontSize: 14 }}>
            cancel
          </Link>
        </div>
        {problem && <div className="err">{problem}</div>}
      </div>
    </div>
  );
}
