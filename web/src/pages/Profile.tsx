import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { roleLabel, useAuth } from '../auth';
import {
  type StaffRow,
  getMyStaffProfile,
  saveMyMemberName,
  saveMyStaffProfile,
} from '../data/admin';
import { type SchoolClass, listClasses } from '../data/attendance';
import { isClassTeacherOf, managedClassesFor } from '../data/classteacher';
import { type Subject, listSubjects } from '../data/exams';
import { fileToCardPhoto } from '../data/photoFile';
import { deleteStaffPhoto, getStaffPhoto, saveStaffPhoto } from '../data/photos';
import { payLine } from '../data/staffscale';
import { teachParts } from '../data/teaching';
import { bi, fmtNum, subjectDisplayName, tr, trClassName, useLang } from '../i18n';

type ProfileForm = {
  fullName: string;
  fullNameBn: string;
  subjectName: string;
  mobileNo: string;
  dob: string;
  gender: string;
  bloodGroup: string;
  homeDistrict: string;
  address: string;
  nid: string;
  bankAccount: string;
};

const emptyProfile: ProfileForm = {
  fullName: '',
  fullNameBn: '',
  subjectName: '',
  mobileNo: '',
  dob: '',
  gender: '',
  bloodGroup: '',
  homeDistrict: '',
  address: '',
  nid: '',
  bankAccount: '',
};

/**
 * Signed-in staff member's own profile: displays their role, assigned class(es),
 * assigned mark-entry papers, editable account display name, and (when linked
 * by email on the Staff register) editable personal/contact profile & photo.
 */
export default function Profile() {
  const lang = useLang();
  const { access } = useAuth();
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [displayName, setDisplayName] = useState('');
  const [nameSaving, setNameSaving] = useState(false);
  const [nameNote, setNameNote] = useState('');

  const [staffDoc, setStaffDoc] = useState<StaffRow | null>(null);
  const [form, setForm] = useState<ProfileForm>(emptyProfile);
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoChanged, setPhotoChanged] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const pick = useRef<HTMLInputElement>(null);

  const [busy, setBusy] = useState(true);
  const [staffLoadErr, setStaffLoadErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');

  useEffect(() => {
    if (access.kind !== 'staff') {
      setBusy(false);
      return;
    }
    setDisplayName(access.name);
    setStaffLoadErr('');
    let live = true;
    (async () => {
      try {
        const [cs, ss] = await Promise.all([
          listClasses().catch(() => [] as SchoolClass[]),
          listSubjects().catch(() => [] as Subject[]),
        ]);
        let prof: StaffRow | null = null;
        try {
          prof = await getMyStaffProfile(access.email);
        } catch {
          if (live) {
            setStaffLoadErr(
              bi(
                'Could not read your Staff record (permission denied). Make sure the updated Firestore rules have been deployed.',
                'আপনার কর্মী রেকর্ড পড়া যায়নি (অনুমতি নেই)। হালনাগাদ করা Firestore নিয়ম প্রকাশিত হয়েছে কি না নিশ্চিত করুন।',
                lang,
              ),
            );
          }
        }
        if (!live) return;
        setClasses(cs);
        setSubjects(ss);
        setStaffDoc(prof);
        if (prof) {
          setForm({
            fullName: prof.fullName ?? '',
            fullNameBn: prof.fullNameBn ?? '',
            subjectName: prof.subjectName ?? '',
            mobileNo: prof.mobileNo ?? '',
            dob: prof.dob ?? '',
            gender: prof.gender ?? '',
            bloodGroup: prof.bloodGroup ?? '',
            homeDistrict: prof.homeDistrict ?? '',
            address: prof.address ?? '',
            nid: prof.nid ?? '',
            bankAccount: prof.bankAccount ?? '',
          });
          getStaffPhoto(prof.staffId)
            .then((img) => { if (live) setPhoto(img); })
            .catch(() => {});
        }
      } catch {
        if (live) setProblem(bi('Could not load your profile.', 'আপনার প্রোফাইল লোড করা যায়নি।', lang));
      } finally {
        if (live) setBusy(false);
      }
    })();
    return () => { live = false; };
  }, [access]);

  if (access.kind !== 'staff') {
    return (
      <div className="wrap">
        <div className="card">
          <h1>{bi('My profile', 'আমার প্রোফাইল', lang)}</h1>
          <p className="muted">{bi('Sign in with a staff account to view your profile.', 'আপনার প্রোফাইল দেখতে কর্মী অ্যাকাউন্ট দিয়ে সাইন ইন করুন।', lang)}</p>
        </div>
      </div>
    );
  }

  const staffEmail = access.email;
  const assignedRegisters = classes.filter((c) => isClassTeacherOf(access, c));
  const studentEditableClasses = access.role === 'CLASS_TEACHER'
    ? managedClassesFor(access, classes)
    : [];

  const classNameOf = (id: string) => classes.find((c) => c.classId === id)?.displayName ?? id;
  const subjectNameOf = (id: string) => subjects.find((s) => s.subjectId === id)?.subjectName ?? id;

  const text = (k: keyof ProfileForm) => ({
    value: form[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value }),
  });

  async function saveAccountName() {
    const trimmed = displayName.trim();
    if (!trimmed) { setProblem(bi('Display name cannot be empty.', 'প্রদর্শিত নাম খালি রাখা যাবে না।', lang)); return; }
    setNameSaving(true);
    setProblem('');
    setNameNote('');
    try {
      await saveMyMemberName(staffEmail, trimmed);
      setNameNote(bi('Display name updated.', 'প্রদর্শিত নাম হালনাগাদ হয়েছে।', lang));
    } catch {
      setProblem(bi('Could not update your display name.', 'আপনার প্রদর্শিত নাম হালনাগাদ করা যায়নি।', lang));
    } finally {
      setNameSaving(false);
    }
  }

  async function choosePhoto(file: File | undefined) {
    if (!file) return;
    setPhotoBusy(true);
    setProblem('');
    try {
      setPhoto(await fileToCardPhoto(file));
      setPhotoChanged(true);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : bi('That photo could not be read.', 'ছবিটি পড়া যায়নি।', lang));
    } finally {
      setPhotoBusy(false);
      if (pick.current) pick.current.value = '';
    }
  }

  async function saveProfile() {
    if (!staffDoc) return;
    if (!form.fullName.trim()) {
      setProblem(bi('Full name cannot be empty.', 'পুরো নাম খালি রাখা যাবে না।', lang));
      return;
    }
    setSaving(true);
    setProblem('');
    setNote('');
    try {
      await saveMyStaffProfile(staffDoc.staffId, form);
      if (photoChanged) {
        if (photo) await saveStaffPhoto(staffDoc.staffId, photo, staffEmail);
        else await deleteStaffPhoto(staffDoc.staffId);
        setPhotoChanged(false);
      }
      setNote(bi('Profile updated.', 'প্রোফাইল হালনাগাদ হয়েছে।', lang));
    } catch {
      setProblem(bi('Could not save your profile changes.', 'আপনার প্রোফাইলের পরিবর্তন সংরক্ষণ করা যায়নি।', lang));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="wrap">
      <div className="card">
        <h1>{bi('My profile', 'আমার প্রোফাইল', lang)}</h1>
        <h2>{access.email} · <span className="pill">{tr(roleLabel(access.role), lang)}</span></h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 10 }}>
          <div style={{ flex: '2 1 240px' }}>
            <label htmlFor="my-name">{bi('Display name', 'প্রদর্শিত নাম', lang)}</label>
            <input
              id="my-name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </div>
          <button type="button" onClick={saveAccountName} disabled={nameSaving || busy}>
            {nameSaving ? tr('Saving…', lang) : bi('Update display name', 'প্রদর্শিত নাম হালনাগাদ করুন', lang)}
          </button>
        </div>
        {nameNote && <p className="good" style={{ marginTop: 8 }}>{nameNote}</p>}

        {(access.role === 'TEACHER' || access.role === 'CLASS_TEACHER') && (
          <div style={{ marginTop: 16 }}>
            <div className="row">
              <span>{bi('Assigned class(es)', 'নির্ধারিত শ্রেণি', lang)}</span>
              <span>
                {assignedRegisters.length > 0
                  ? assignedRegisters.map((c) => trClassName(c.displayName, lang)).join(', ')
                  : bi('None yet', 'এখনো কোনোটি নয়', lang)}
              </span>
            </div>
            {access.role === 'CLASS_TEACHER' && studentEditableClasses.length > 0 && (
              <p className="muted small" style={{ marginTop: 6 }}>
                {bi('As Class Teacher you can take attendance and add/edit students in', 'শ্রেণি শিক্ষক হিসেবে আপনি হাজিরা নিতে এবং শিক্ষার্থী যোগ/সম্পাদনা করতে পারবেন', lang)}{' '}
                <strong>{studentEditableClasses.map((c) => trClassName(c.displayName, lang)).join(', ')}</strong>{bi('.', ' শ্রেণিতে।', lang)}{' '}
                <Link to="/students/new">{bi('Add student →', 'শিক্ষার্থী যোগ করুন →', lang)}</Link>
              </p>
            )}
            <div className="row" style={{ marginTop: 6 }}>
              <span>{bi('Assigned papers (marks)', 'নির্ধারিত পত্র (নম্বর)', lang)}</span>
              <span>
                {access.teaches.length > 0
                  ? access.teaches.map((k) => {
                    const p = teachParts(k);
                    return `${trClassName(classNameOf(p.classId), lang)} (${subjectDisplayName(subjectNameOf(p.subjectId), lang)})`;
                  }).join(', ')
                  : bi('None assigned', 'কোনোটি নির্ধারিত নেই', lang)}
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <h2>{bi('Staff record & personal details', 'কর্মী রেকর্ড ও ব্যক্তিগত তথ্য', lang)}</h2>
        {busy ? (
          <p className="muted">{bi('Loading staff details…', 'কর্মীর তথ্য লোড হচ্ছে…', lang)}</p>
        ) : staffLoadErr ? (
          <div className="err">{staffLoadErr}</div>
        ) : !staffDoc ? (
          <p className="muted" style={{ marginBottom: 0 }}>
            {bi('Your sign-in email', 'আপনার সাইন-ইন ইমেইল', lang)} (<code>{access.email}</code>){' '}
            {bi('is not linked to an entry on the Staff register yet. Ask an administrator to add this email to your Staff record so you can view your service info and update your personal details and photo here.', 'এখনো কর্মী রেজিস্টারের কোনো এন্ট্রির সঙ্গে যুক্ত নয়। অ্যাডমিনকে আপনার কর্মী রেকর্ডে এই ইমেইল যোগ করতে বলুন, যাতে আপনি এখানে আপনার চাকরির তথ্য দেখতে এবং ব্যক্তিগত তথ্য ও ছবি হালনাগাদ করতে পারেন।', lang)}
          </p>
        ) : (
          <>
            <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'flex-start', marginBottom: 14 }}>
              <div>
                <label htmlFor="sp-photo">{bi('Photo', 'ছবি', lang)}</label>
                <div style={{
                  width: 92, height: 115, borderRadius: 8,
                  border: '1px dashed var(--line)', overflow: 'hidden',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: 'var(--muted)', fontSize: 12,
                }}>
                  {photo
                    ? <img src={photo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    : <span>{photoBusy ? '…' : bi('none', 'নেই', lang)}</span>}
                </div>
                <input
                  ref={pick}
                  id="sp-photo"
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => choosePhoto(e.target.files?.[0])}
                />
                <div style={{ display: 'flex', gap: 10, marginTop: 6, fontSize: 13 }}>
                  <button type="button" className="link" onClick={() => pick.current?.click()} disabled={photoBusy}>
                    {photo ? bi('change', 'পরিবর্তন করুন', lang) : bi('choose', 'বেছে নিন', lang)}
                  </button>
                  {photo && (
                    <button type="button" className="link" onClick={() => { setPhoto(null); setPhotoChanged(true); }}>
                      {tr('remove', lang)}
                    </button>
                  )}
                </div>
              </div>

              <div style={{ flex: '2 1 260px' }}>
                {staffDoc.designation && <div className="row"><span>{bi('Designation', 'পদবি', lang)}</span><span>{tr(staffDoc.designation, lang)}</span></div>}
                {staffDoc.indexNo && <div className="row"><span>{bi('Index number', 'ইনডেক্স নম্বর', lang)}</span><span>{fmtNum(staffDoc.indexNo, lang)}</span></div>}
                {staffDoc.pdsId && <div className="row"><span>{bi('PDS ID', 'PDS আইডি', lang)}</span><span>{fmtNum(staffDoc.pdsId, lang)}</span></div>}
                {staffDoc.joinDate && <div className="row"><span>{bi('Joined', 'যোগদানের তারিখ', lang)}</span><span>{fmtNum(staffDoc.joinDate, lang)}</span></div>}
                {payLine(staffDoc) && <div className="row"><span>{bi('Pay scale', 'বেতন স্কেল', lang)}</span><span>{fmtNum(payLine(staffDoc), lang)}</span></div>}
                <div className="row"><span>{tr('Status', lang)}</span><span>{tr(staffDoc.staffStatus, lang)}</span></div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ flex: '2 1 220px' }}>
                <label htmlFor="pf-fn">{bi('Full name', 'পুরো নাম', lang)}</label>
                <input id="pf-fn" {...text('fullName')} />
              </div>
              <div style={{ flex: '2 1 220px' }}>
                <label htmlFor="pf-bn">{bi('Name in Bangla', 'বাংলায় নাম', lang)}</label>
                <input id="pf-bn" {...text('fullNameBn')} />
              </div>
              <div style={{ flex: '1 1 180px' }}>
                <label htmlFor="pf-sub">{bi('Subject taught', 'যে বিষয় পড়ান', lang)}</label>
                <input id="pf-sub" {...text('subjectName')} />
              </div>
            </div>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 160px' }}>
                <label htmlFor="pf-mob">{tr('Mobile', lang)}</label>
                <input id="pf-mob" {...text('mobileNo')} />
              </div>
              <div style={{ flex: '1 1 160px' }}>
                <label htmlFor="pf-dob">{bi('Date of birth', 'জন্ম তারিখ', lang)}</label>
                <input id="pf-dob" type="date" {...text('dob')} />
              </div>
              <div style={{ flex: '1 1 130px' }}>
                <label htmlFor="pf-gen">{tr('Gender', lang)}</label>
                <select
                  id="pf-gen"
                  value={form.gender}
                  onChange={(e) => setForm({ ...form, gender: e.target.value })}
                >
                  <option value="">—</option>
                  <option value="M">{tr('Male', lang)}</option>
                  <option value="F">{tr('Female', lang)}</option>
                </select>
              </div>
              <div style={{ flex: '1 1 110px' }}>
                <label htmlFor="pf-bg">{tr('Blood Group', lang)}</label>
                <input id="pf-bg" placeholder="B+" {...text('bloodGroup')} />
              </div>
            </div>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 180px' }}>
                <label htmlFor="pf-hd">{bi('Home district', 'নিজ জেলা', lang)}</label>
                <input id="pf-hd" {...text('homeDistrict')} />
              </div>
              <div style={{ flex: '2 1 260px' }}>
                <label htmlFor="pf-addr">{bi('Address', 'ঠিকানা', lang)}</label>
                <input id="pf-addr" {...text('address')} />
              </div>
            </div>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 180px' }}>
                <label htmlFor="pf-nid">{bi('NID number', 'জাতীয় পরিচয়পত্র নম্বর', lang)}</label>
                <input id="pf-nid" {...text('nid')} />
              </div>
              <div style={{ flex: '1 1 200px' }}>
                <label htmlFor="pf-bank">{bi('Bank account', 'ব্যাংক হিসাব', lang)}</label>
                <input id="pf-bank" {...text('bankAccount')} />
              </div>
            </div>

            <div className="btn-row" style={{ marginTop: 14 }}>
              <button type="button" onClick={saveProfile} disabled={saving}>
                {saving ? tr('Saving…', lang) : bi('Save profile', 'প্রোফাইল সংরক্ষণ করুন', lang)}
              </button>
            </div>
          </>
        )}

        {note && <div className="good" style={{ marginTop: 10 }}>{note}</div>}
        {problem && <div className="err" style={{ marginTop: 10 }}>{problem}</div>}
      </div>
    </div>
  );
}
