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
              'Could not read your Staff record (permission denied). Make sure the updated Firestore rules have been deployed.',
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
        if (live) setProblem('Could not load your profile.');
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
          <h1>My profile</h1>
          <p className="muted">Sign in with a staff account to view your profile.</p>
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
    if (!trimmed) { setProblem('Display name cannot be empty.'); return; }
    setNameSaving(true);
    setProblem('');
    setNameNote('');
    try {
      await saveMyMemberName(staffEmail, trimmed);
      setNameNote('Display name updated.');
    } catch {
      setProblem('Could not update your display name.');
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
      setProblem(e instanceof Error ? e.message : 'That photo could not be read.');
    } finally {
      setPhotoBusy(false);
      if (pick.current) pick.current.value = '';
    }
  }

  async function saveProfile() {
    if (!staffDoc) return;
    if (!form.fullName.trim()) {
      setProblem('Full name cannot be empty.');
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
      setNote('Profile updated.');
    } catch {
      setProblem('Could not save your profile changes.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="wrap">
      <div className="card">
        <h1>My profile</h1>
        <h2>{access.email} · <span className="pill">{roleLabel(access.role)}</span></h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 10 }}>
          <div style={{ flex: '2 1 240px' }}>
            <label htmlFor="my-name">Display name</label>
            <input
              id="my-name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </div>
          <button type="button" onClick={saveAccountName} disabled={nameSaving || busy}>
            {nameSaving ? 'Saving…' : 'Update display name'}
          </button>
        </div>
        {nameNote && <p className="good" style={{ marginTop: 8 }}>{nameNote}</p>}

        {(access.role === 'TEACHER' || access.role === 'CLASS_TEACHER') && (
          <div style={{ marginTop: 16 }}>
            <div className="row">
              <span>Assigned class(es)</span>
              <span>
                {assignedRegisters.length > 0
                  ? assignedRegisters.map((c) => c.displayName).join(', ')
                  : 'None yet'}
              </span>
            </div>
            {access.role === 'CLASS_TEACHER' && studentEditableClasses.length > 0 && (
              <p className="muted small" style={{ marginTop: 6 }}>
                As Class Teacher you can take attendance and add/edit students in{' '}
                <strong>{studentEditableClasses.map((c) => c.displayName).join(', ')}</strong>.{' '}
                <Link to="/students/new">Add student →</Link>
              </p>
            )}
            <div className="row" style={{ marginTop: 6 }}>
              <span>Assigned papers (marks)</span>
              <span>
                {access.teaches.length > 0
                  ? access.teaches.map((k) => {
                    const p = teachParts(k);
                    return `${classNameOf(p.classId)} (${subjectNameOf(p.subjectId)})`;
                  }).join(', ')
                  : 'None assigned'}
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <h2>Staff record &amp; personal details</h2>
        {busy ? (
          <p className="muted">Loading staff details…</p>
        ) : staffLoadErr ? (
          <div className="err">{staffLoadErr}</div>
        ) : !staffDoc ? (
          <p className="muted" style={{ marginBottom: 0 }}>
            Your sign-in email (<code>{access.email}</code>) is not linked to an entry on the
            Staff register yet. Ask an administrator to add this email to your Staff record
            so you can view your service info and update your personal details and photo here.
          </p>
        ) : (
          <>
            <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'flex-start', marginBottom: 14 }}>
              <div>
                <label htmlFor="sp-photo">Photo</label>
                <div style={{
                  width: 92, height: 115, borderRadius: 8,
                  border: '1px dashed var(--line)', overflow: 'hidden',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: 'var(--muted)', fontSize: 12,
                }}>
                  {photo
                    ? <img src={photo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    : <span>{photoBusy ? '…' : 'none'}</span>}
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
                    {photo ? 'change' : 'choose'}
                  </button>
                  {photo && (
                    <button type="button" className="link" onClick={() => { setPhoto(null); setPhotoChanged(true); }}>
                      remove
                    </button>
                  )}
                </div>
              </div>

              <div style={{ flex: '2 1 260px' }}>
                {staffDoc.designation && <div className="row"><span>Designation</span><span>{staffDoc.designation}</span></div>}
                {staffDoc.indexNo && <div className="row"><span>Index number</span><span>{staffDoc.indexNo}</span></div>}
                {staffDoc.pdsId && <div className="row"><span>PDS ID</span><span>{staffDoc.pdsId}</span></div>}
                {staffDoc.joinDate && <div className="row"><span>Joined</span><span>{staffDoc.joinDate}</span></div>}
                {payLine(staffDoc) && <div className="row"><span>Pay scale</span><span>{payLine(staffDoc)}</span></div>}
                <div className="row"><span>Status</span><span>{staffDoc.staffStatus}</span></div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ flex: '2 1 220px' }}>
                <label htmlFor="pf-fn">Full name</label>
                <input id="pf-fn" {...text('fullName')} />
              </div>
              <div style={{ flex: '2 1 220px' }}>
                <label htmlFor="pf-bn">Name in Bangla</label>
                <input id="pf-bn" {...text('fullNameBn')} />
              </div>
              <div style={{ flex: '1 1 180px' }}>
                <label htmlFor="pf-sub">Subject taught</label>
                <input id="pf-sub" {...text('subjectName')} />
              </div>
            </div>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 160px' }}>
                <label htmlFor="pf-mob">Mobile</label>
                <input id="pf-mob" {...text('mobileNo')} />
              </div>
              <div style={{ flex: '1 1 160px' }}>
                <label htmlFor="pf-dob">Date of birth</label>
                <input id="pf-dob" type="date" {...text('dob')} />
              </div>
              <div style={{ flex: '1 1 130px' }}>
                <label htmlFor="pf-gen">Gender</label>
                <select
                  id="pf-gen"
                  value={form.gender}
                  onChange={(e) => setForm({ ...form, gender: e.target.value })}
                >
                  <option value="">—</option>
                  <option value="M">Male</option>
                  <option value="F">Female</option>
                </select>
              </div>
              <div style={{ flex: '1 1 110px' }}>
                <label htmlFor="pf-bg">Blood group</label>
                <input id="pf-bg" placeholder="B+" {...text('bloodGroup')} />
              </div>
            </div>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 180px' }}>
                <label htmlFor="pf-hd">Home district</label>
                <input id="pf-hd" {...text('homeDistrict')} />
              </div>
              <div style={{ flex: '2 1 260px' }}>
                <label htmlFor="pf-addr">Address</label>
                <input id="pf-addr" {...text('address')} />
              </div>
            </div>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 180px' }}>
                <label htmlFor="pf-nid">NID number</label>
                <input id="pf-nid" {...text('nid')} />
              </div>
              <div style={{ flex: '1 1 200px' }}>
                <label htmlFor="pf-bank">Bank account</label>
                <input id="pf-bank" {...text('bankAccount')} />
              </div>
            </div>

            <div className="btn-row" style={{ marginTop: 14 }}>
              <button type="button" onClick={saveProfile} disabled={saving}>
                {saving ? 'Saving…' : 'Save profile'}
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
