import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import {
  type ClassRow,
  type GuardianRow,
  type MemberRow,
  listAllClasses,
  listGuardians,
  listMembers,
  removeGuardian,
  removeMember,
  saveClass,
  saveGuardian,
  saveMember,
} from '../data/admin';
import { canRemoveMember, lockoutRisk } from '../data/lockout';
import { type StudentDetail, findStudents, getStudent } from '../data/people';
import { type SchoolClass, listClasses } from '../data/attendance';
import { type Subject, listSubjects, subjectsForClass } from '../data/exams';
import { teachKey, teachParts } from '../data/teaching';
import {
  type JoinRequest,
  declineRequest,
  listJoinRequests,
  removeRequest,
} from '../data/joinrequests';
import { createStaffAccount, sendResetLink } from '../data/staffaccounts';

const ROLES: Record<MemberRow['role'], string> = {
  ADMIN: 'Administrator — everything, including these permissions',
  CLASS_TEACHER: 'Class Teacher — attendance, papers, students & fee collection of their assigned class only',
  TEACHER: 'Teacher — attendance, student lookup, and marks for their own papers',
  ACCOUNTS: 'Accounts — fees and expenses',
  OFFICE: 'Office — student records and documents',
};

const blankMember: MemberRow = { email: '', name: '', role: 'TEACHER', active: true, teaches: [] };
const blankGuardian: GuardianRow = { email: '', name: '', studentIds: [], active: true };
const blankAccount = {
  email: '', name: '', role: 'TEACHER' as MemberRow['role'], password: '',
};

export default function Users() {
  const { user, access } = useAuth();
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [guardians, setGuardians] = useState<GuardianRow[]>([]);
  const [m, setM] = useState<MemberRow>({ ...blankMember });
  const [g, setG] = useState<GuardianRow>({ ...blankGuardian });
  const [children, setChildren] = useState<StudentDetail[]>([]);
  const [search, setSearch] = useState('');
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [allClasses, setAllClasses] = useState<ClassRow[]>([]);
  const [assignClassId, setAssignClassId] = useState('');
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [pickClass, setPickClass] = useState('');
  const [pickSubject, setPickSubject] = useState('');
  const [found, setFound] = useState<StudentDetail[]>([]);
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [asRole, setAsRole] = useState<Record<string, MemberRow['role']>>({});
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');
  const [staffErr, setStaffErr] = useState('');
  const [newAcc, setNewAcc] = useState({ ...blankAccount });
  // Messages for the new-account card keep their own state: `problem`
  // renders at the foot of the page, which is nowhere near this button.
  const [accErr, setAccErr] = useState('');
  const [accNote, setAccNote] = useState('');

  /**
   * Whether anybody could still get into this school if this account
   * were lost. Recomputed from the list on screen, so switching the
   * second administrator off brings the warning straight back.
   */
  const risk = lockoutRisk(members);

  // Somebody already given access does not belong in the queue, however they
  // got in — approved here, or typed in by hand while the request sat waiting.
  const known = new Set(members.map((x) => x.email));
  const pending = requests.filter((r) => !known.has(r.email));
  const waiting = pending.filter((r) => r.status === 'PENDING');
  const declined = pending.filter((r) => r.status === 'DECLINED');

  const load = () =>
    Promise.all([
      listMembers().catch(() => [] as MemberRow[]),
      listGuardians().catch(() => [] as GuardianRow[]),
      listJoinRequests().catch(() => [] as JoinRequest[]),
    ])
      .then(([ms, gs, rs]) => { setMembers(ms); setGuardians(gs); setRequests(rs); })
      .finally(() => setBusy(false));

  useEffect(() => { load(); }, []);

  // Only an administrator reaches this page, so both lists are readable.
  useEffect(() => {
    Promise.all([
      listClasses().catch(() => []),
      listAllClasses().catch(() => [] as ClassRow[]),
      listSubjects().catch(() => []),
    ])
      .then(([cs, acs, ss]) => { setClasses(cs); setAllClasses(acs); setSubjects(ss); });
  }, []);

  const pickedClass = classes.find((c) => c.classId === pickClass);
  // A class is only offered the subjects it actually sits.
  const offerable = pickedClass
    ? subjectsForClass(subjects, pickedClass.className)
    : [];
  const subjectName = (id: string) =>
    subjects.find((x) => x.subjectId === id)?.subjectName ?? id;
  const className = (id: string) =>
    classes.find((c) => c.classId === id)?.displayName ?? id;

  function addPaper() {
    if (!pickClass || !pickSubject) return;
    const key = teachKey(pickClass, pickSubject);
    if ((m.teaches ?? []).includes(key)) return;
    setM({ ...m, teaches: [...(m.teaches ?? []), key] });
    setPickSubject('');
  }

  const removePaper = (key: string) =>
    setM({ ...m, teaches: (m.teaches ?? []).filter((k) => k !== key) });

  const memberEmail = m.email.trim().toLowerCase();
  const assignedClasses = memberEmail
    ? allClasses.filter((c) => (c.classTeacher ?? '').trim().toLowerCase() === memberEmail)
    : [];

  async function assignAsClassTeacher(cls: ClassRow, teacherEmail: string) {
    setBusy(true);
    setProblem('');
    try {
      if (teacherEmail && m.email.trim()) {
        await saveMember({ ...m, email: teacherEmail, name: m.name.trim() || teacherEmail, role: 'CLASS_TEACHER' });
      }
      await saveClass({ ...cls, classTeacher: teacherEmail });
      setAllClasses(await listAllClasses());
      setAssignClassId('');
      await load();
    } catch {
      setProblem('Could not update class assignment.');
    } finally {
      setBusy(false);
    }
  }

  // the child picker searches only when asked, so typing an email never costs reads
  useEffect(() => {
    if (search.trim().length < 2) { setFound([]); return; }
    let live = true;
    const t = setTimeout(() => {
      findStudents(null, search)
        .then((r) => { if (live) setFound(r.slice(0, 8)); })
        .catch(() => { if (live) setFound([]); });
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [search]);

  async function editGuardian(row: GuardianRow) {
    setG(row);
    setProblem('');
    const kids = await Promise.all(row.studentIds.map((id) => getStudent(id).catch(() => null)));
    setChildren(kids.filter(Boolean) as StudentDetail[]);
  }

  function addChild(s: StudentDetail) {
    if (g.studentIds.includes(s.studentId)) return;
    setG({ ...g, studentIds: [...g.studentIds, s.studentId] });
    setChildren([...children, s]);
    setSearch('');
    setFound([]);
  }

  function removeChild(id: string) {
    setG({ ...g, studentIds: g.studentIds.filter((x) => x !== id) });
    setChildren(children.filter((c) => c.studentId !== id));
  }

  const refused =
    'That save was refused. Only an administrator may change who can sign in.';

  /**
   * Approving is just writing the member record — the same write the form
   * below does, with the address already typed by the person it belongs to.
   * The request is then thrown away: it has done its job, and leaving it
   * would only invite a second approval later.
   *
   * A teacher arrives with NO papers, so they can enter no marks until an
   * administrator gives them some. A brand-new account granting marks for
   * the whole school because somebody pressed Approve would be the wrong way
   * round.
   */
  async function approve(r: JoinRequest) {
    const role = asRole[r.email] ?? 'TEACHER';
    setBusy(true); setProblem('');
    try {
      await saveMember({ email: r.email, name: r.name, role, active: true, teaches: [] });
      await removeRequest(r.email);
      await load();
    } catch { setProblem(refused); setBusy(false); }
  }

  /** Removed entirely, so the next ask arrives as a new one. */
  async function forget(r: JoinRequest) {
    setBusy(true); setProblem('');
    try {
      await removeRequest(r.email);
      await load();
    } catch { setProblem(refused); setBusy(false); }
  }

  async function decline(r: JoinRequest) {
    setBusy(true); setProblem('');
    try {
      await declineRequest(r.email);
      await load();
    } catch { setProblem(refused); setBusy(false); }
  }

  async function saveM() {
    const email = m.email.trim().toLowerCase();
    if (!email.includes('@')) { setProblem('A member needs the email they sign in with.'); return; }
    setBusy(true); setProblem('');
    try {
      await saveMember(m);
      if (m.role === 'CLASS_TEACHER' && assignClassId) {
        const target = allClasses.find((c) => c.classId === assignClassId);
        if (target) {
          await saveClass({ ...target, classTeacher: email });
          setAllClasses(await listAllClasses());
          setAssignClassId('');
        }
      }
      setM({ ...blankMember });
      await load();
    } catch { setProblem(refused); setBusy(false); }
  }

  async function saveG() {
    if (!g.email.includes('@')) { setProblem('A parent needs the email they sign in with.'); return; }
    if (!g.studentIds.length) { setProblem('Link at least one student, or the parent sees nothing.'); return; }
    setBusy(true); setProblem('');
    try {
      await saveGuardian(g);
      setG({ ...blankGuardian });
      setChildren([]);
      await load();
    } catch { setProblem(refused); setBusy(false); }
  }

  /**
   * The sign-in account and the access record, in that order.
   *
   * An account on its own grants nothing, so failing halfway leaves someone
   * who can sign in and see no school -- untidy, recoverable. The other way
   * round would leave a staff record for an address nobody can sign in as,
   * which LOOKS like access and is not.
   */
  async function createAccount() {
    const address = newAcc.email.trim().toLowerCase();
    const name = newAcc.name.trim();
    if (!address.includes('@')) { setAccErr('A staff account needs the email they will sign in with.'); return; }
    if (!name) { setAccErr('Give the person a name, so the list below means something.'); return; }
    if (newAcc.password.length < 6) { setAccErr('Pick a password of at least six characters.'); return; }

    setBusy(true); setAccErr(''); setAccNote('');
    try {
      await createStaffAccount({ email: address, password: newAcc.password });
    } catch (e: unknown) {
      setAccErr((e as Error).message);
      setBusy(false);
      return;
    }
    try {
      await saveMember({ email: address, name, role: newAcc.role, active: true, teaches: [] });
      setAccNote(`Account made for ${address}. Hand that password over -- they can `
                 + 'change it themselves from "Forgot your password?" on the sign-in page.');
      setNewAcc({ ...blankAccount });
      await load();
    } catch {
      setAccErr('The sign-in account was made, but the staff record was refused. '
                + 'Add that email in the staff list below to finish the job.');
      setBusy(false);
    }
  }

  /** Nobody can set another person's password, so send them the link. */
  async function resetFor(email: string) {
    setBusy(true); setAccErr(''); setAccNote('');
    try {
      await sendResetLink(email);
      setAccNote(`A link to choose a new password is on its way to ${email}.`);
    } catch {
      setAccErr(`That reset link could not be sent to ${email}.`);
    }
    setBusy(false);
  }

  const currentEmail = (access.kind === 'staff' ? access.email : user?.email ?? '').toLowerCase();

  async function removeStaffAccess(row: MemberRow) {
    setStaffErr(''); setProblem('');
    const check = canRemoveMember(members, row.email, currentEmail);
    if (!check.ok) {
      setStaffErr(check.reason);
      return;
    }
    if (!window.confirm(`Remove ${row.name} (${row.email}) from who can sign in?`)) return;
    setBusy(true);
    try {
      await removeMember(row.email);
      if (m.email.trim().toLowerCase() === row.email.toLowerCase()) setM({ ...blankMember });
      await load();
    } catch {
      setStaffErr(refused);
      setBusy(false);
    }
  }

  async function removeParentAccess(row: GuardianRow) {
    setProblem('');
    if (!window.confirm(`Remove ${row.name} (${row.email}) from parent access?`)) return;
    setBusy(true);
    try {
      await removeGuardian(row.email);
      if (g.email.trim().toLowerCase() === row.email.toLowerCase()) {
        setG({ ...blankGuardian });
        setChildren([]);
      }
      await load();
    } catch {
      setProblem(refused);
      setBusy(false);
    }
  }

  return (
    <div className="wrap">
      <div className="card">
        <h1>Who can sign in</h1>
        <h2>
          Signing in grants nothing on its own. Access comes from the records below,
          and only an administrator can write them.
        </h2>
        <p style={{ color: 'var(--muted)', fontSize: 13, margin: 0 }}>
          You make the account below and hand the password over — there is no
          sign-up on the sign-in page, so nobody can let themselves in. Afterwards
          nobody can set a password for anybody else: send them a reset link and
          they choose their own.
        </p>
      </div>

      {!!waiting.length && (
        <div className="card">
          <h1>Waiting for approval</h1>
          <h2>
            {waiting.length} {waiting.length === 1 ? 'person has' : 'people have'} asked
            to be let in
          </h2>
          <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 0 }}>
            They made their own account and confirmed the address shown, which is
            why it does not have to be retyped. Asking granted them nothing —
            approving is what grants access. A teacher starts with no papers, so
            set those below once they are in.
          </p>

          {waiting.map((r) => (
            <div className="row" key={r.email}>
              <span style={{ color: 'var(--ink)' }}>
                <strong>{r.name}</strong>
                <span style={{ color: 'var(--muted)' }}> · {r.email}</span>
                {r.note && (
                  <span style={{ display: 'block', color: 'var(--muted)', fontSize: 13 }}>
                    {r.note}
                  </span>
                )}
              </span>
              <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <select value={asRole[r.email] ?? 'TEACHER'} disabled={busy}
                        aria-label={`Role for ${r.name}`}
                        onChange={(e) => setAsRole({
                          ...asRole, [r.email]: e.target.value as MemberRow['role'],
                        })}>
                  {Object.keys(ROLES).map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
                <button onClick={() => approve(r)} disabled={busy}>Approve</button>
                <button className="link" onClick={() => decline(r)} disabled={busy}>decline</button>
              </span>
            </div>
          ))}
        </div>
      )}

      {!!declined.length && (
        <div className="card">
          <h1>Turned down</h1>
          <h2>{declined.length} kept on file</h2>
          <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 0 }}>
            Kept so the same person asking again is visible rather than new.
            They can ask once more, which puts them back in the queue above.
          </p>
          {declined.map((r) => (
            <div className="row" key={r.email}>
              <span style={{ color: 'var(--muted)' }}>
                {r.name} · {r.email}
              </span>
              <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button onClick={() => approve(r)} disabled={busy}>Approve after all</button>
                <button className="link" onClick={() => forget(r)} disabled={busy}>forget</button>
              </span>
            </div>
          ))}
        </div>
      )}

      {/*
        An administrator makes the account here and reads the password out.
        Staff cannot make their own -- the sign-in page has no sign-up -- for
        the reason the old join queue kept proving: a school already knows
        who its teachers are, and every stranger's row was declined.
      */}
      <div className="card">
        <h1>Add a staff member</h1>
        <h2>Makes the sign-in account and the access record together</h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 240px' }}>
            <label htmlFor="ne">Email</label>
            <input id="ne" type="email" autoComplete="off" value={newAcc.email}
                   onChange={(e) => setNewAcc({ ...newAcc, email: e.target.value })} />
          </div>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="nn">Name</label>
            <input id="nn" value={newAcc.name}
                   onChange={(e) => setNewAcc({ ...newAcc, name: e.target.value })} />
          </div>
        </div>

        <label htmlFor="nr">Role</label>
        <select id="nr" value={newAcc.role}
                onChange={(e) => setNewAcc({ ...newAcc, role: e.target.value as MemberRow['role'] })}>
          {Object.entries(ROLES).map(([key, label]) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </select>

        {/* type="text", not "password": whoever fills this in is reading it
            out to the person it belongs to, and a row of dots cannot be read
            out. It is on screen for a moment in a page only an administrator
            can open. */}
        <label htmlFor="np">Password to give them</label>
        <input id="np" type="text" autoComplete="off" value={newAcc.password}
               placeholder="at least six characters"
               onChange={(e) => setNewAcc({ ...newAcc, password: e.target.value })} />

        <button onClick={createAccount} disabled={busy}>Create the account</button>

        {accErr && <div className="err">{accErr}</div>}
        {accNote && (
          <div style={{ color: 'var(--accent)', fontSize: 14, marginTop: 10 }}>{accNote}</div>
        )}

        <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 12 }}>
          A teacher starts with no papers and can enter no marks until given some
          in the staff list below. Nobody can set a password for somebody else
          afterwards -- use <em>reset link</em> and they choose their own.
        </p>
      </div>

      <div className="card">
        <h1>Staff access</h1>
        <h2>{busy ? 'Working…' : `${members.length} account${members.length === 1 ? '' : 's'}`}</h2>

        {/*
          Shown here rather than on the dashboard because the fix is on this
          page: whoever reads it can act on it without going anywhere.
        */}
        {!busy && risk.atRisk && (
          <p className="callout bad" style={{ marginTop: 0 }}>
            <strong>
              {risk.admins === 1 ? 'Only one person can get in.' : 'Nobody can grant access.'}
            </strong>{' '}
            {risk.warning}
          </p>
        )}

        {members.map((row) => {
          const rowClasses = row.role === 'CLASS_TEACHER'
            ? allClasses
              .filter((c) => (c.classTeacher ?? '').trim().toLowerCase() === row.email.toLowerCase())
              .map((c) => c.displayName)
            : [];
          return (
            <div className="row" key={row.email}>
              <span style={{ color: 'var(--ink)' }}>
                {row.name}
                <span style={{ color: 'var(--muted)', marginLeft: 10 }}>{row.email}</span>
              </span>
              <span>
                <span className={row.active ? 'pill' : 'pill none'} style={{ marginRight: 10 }}>
                  {row.active
                    ? (rowClasses.length ? `${row.role} · ${rowClasses.join(', ')}` : row.role)
                    : 'off'}
                </span>
                <button className="link"
                        onClick={() => { setM({ ...row, teaches: row.teaches ?? [] }); setAssignClassId(''); setProblem(''); setStaffErr(''); }}>edit</button>
                <button className="link" style={{ marginLeft: 10 }} disabled={busy}
                        onClick={() => resetFor(row.email)}>reset link</button>
                <button className="link" style={{ marginLeft: 10, color: 'var(--bad)' }} disabled={busy}
                        onClick={() => removeStaffAccess(row)}>remove</button>
              </span>
            </div>
          );
        })}
        {staffErr && <div className="err" style={{ marginTop: 8 }}>{staffErr}</div>}

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 240px' }}>
            <label htmlFor="me">Email</label>
            <input id="me" autoComplete="off" value={m.email}
                   onChange={(e) => setM({ ...m, email: e.target.value })} />
          </div>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="mn">Name</label>
            <input id="mn" value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} />
          </div>
        </div>

        <label htmlFor="mr">Role</label>
        <select id="mr" value={m.role}
                onChange={(e) => setM({ ...m, role: e.target.value as MemberRow['role'] })}>
          {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>

        {(m.role === 'TEACHER' || m.role === 'CLASS_TEACHER') && (
          <div style={{ marginTop: 14 }}>
            {m.role === 'CLASS_TEACHER' && (
              <div style={{ marginBottom: 16 }}>
                <label>Assigned class(es) as Class Teacher</label>
                <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 0 }}>
                  A Class Teacher can mark attendance and add or edit students ONLY in the class(es)
                  assigned below (or on <Link to="/classes">Classes and sections</Link>).
                </p>
                {!memberEmail.includes('@') ? (
                  <p style={{ color: 'var(--muted)', fontSize: 13 }}>Enter the staff member’s email above first.</p>
                ) : (
                  <>
                    {assignedClasses.length === 0 ? (
                      <p style={{ color: 'var(--muted)', fontSize: 13 }}>No class assigned yet.</p>
                    ) : (
                      assignedClasses.map((c) => (
                        <div className="row" key={c.classId}>
                          <span style={{ color: 'var(--ink)' }}>{c.displayName}</span>
                          <button
                            type="button"
                            className="link"
                            disabled={busy}
                            onClick={() => void assignAsClassTeacher(c, '')}
                          >
                            unassign
                          </button>
                        </div>
                      ))
                    )}
                    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end' }}>
                      <div style={{ flex: '1 1 200px' }}>
                        <label htmlFor="ac">Assign class</label>
                        <select
                          id="ac"
                          value={assignClassId}
                          onChange={(e) => setAssignClassId(e.target.value)}
                        >
                          <option value="">Choose…</option>
                          {allClasses
                            .filter((c) => c.active !== false)
                            .map((c) => (
                              <option key={c.classId} value={c.classId}>
                                {c.displayName}{c.classTeacher ? ` (currently ${c.classTeacher})` : ''}
                              </option>
                            ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        disabled={busy || !assignClassId}
                        onClick={() => {
                          const target = allClasses.find((c) => c.classId === assignClassId);
                          if (target) void assignAsClassTeacher(target, memberEmail);
                        }}
                      >
                        Assign class
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            <label>Papers this teacher may enter marks for</label>
            <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 0 }}>
              Marks only. Attendance and student lookup come with the role. A
              teacher with no paper here can enter no marks at all — which is
              what a brand-new account should be.
            </p>

            {(m.teaches ?? []).length === 0 ? (
              <p style={{ color: 'var(--muted)', fontSize: 13 }}>No papers yet.</p>
            ) : (
              (m.teaches ?? []).map((key) => {
                const { classId, subjectId } = teachParts(key);
                return (
                  <div className="row" key={key}>
                    <span style={{ color: 'var(--ink)' }}>
                      {className(classId)}
                      <span style={{ color: 'var(--muted)', marginLeft: 10 }}>
                        {subjectName(subjectId)}
                      </span>
                    </span>
                    <button className="link" onClick={() => removePaper(key)}>remove</button>
                  </div>
                );
              })
            )}

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end' }}>
              <div style={{ flex: '1 1 180px' }}>
                <label htmlFor="tc">Class</label>
                <select id="tc" value={pickClass}
                        onChange={(e) => { setPickClass(e.target.value); setPickSubject(''); }}>
                  <option value="">Choose…</option>
                  {classes.map((c) => (
                    <option key={c.classId} value={c.classId}>{c.displayName}</option>
                  ))}
                </select>
              </div>
              <div style={{ flex: '2 1 220px' }}>
                <label htmlFor="ts">Subject</label>
                <select id="ts" value={pickSubject} disabled={!pickClass}
                        onChange={(e) => setPickSubject(e.target.value)}>
                  <option value="">Choose…</option>
                  {offerable.map((x) => (
                    <option key={x.subjectId} value={x.subjectId}>{x.subjectName}</option>
                  ))}
                </select>
              </div>
              <button onClick={addPaper} disabled={!pickClass || !pickSubject}>Add paper</button>
            </div>
          </div>
        )}

        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={m.active}
                 onChange={(e) => setM({ ...m, active: e.target.checked })} />
          Can sign in
        </label>

        <button onClick={saveM} disabled={busy}>Save staff access</button>
        <p style={{ color: 'var(--muted)', fontSize: 13 }}>
          Untick “can sign in” to pause access temporarily, or use <strong>remove</strong> to
          take someone off this list while keeping their name on past records.
        </p>
      </div>

      <div className="card">
        <h1>Parent access</h1>
        <h2>{busy ? 'Working…' : `${guardians.length} parent${guardians.length === 1 ? '' : 's'}`}</h2>

        {guardians.map((row) => (
          <div className="row" key={row.email}>
            <span style={{ color: 'var(--ink)' }}>
              {row.name}
              <span style={{ color: 'var(--muted)', marginLeft: 10 }}>{row.email}</span>
            </span>
            <span>
              <span className={row.active ? 'pill' : 'pill none'} style={{ marginRight: 10 }}>
                {row.studentIds.length} linked
              </span>
              <button className="link" onClick={() => editGuardian(row)}>edit</button>
              <button className="link" style={{ marginLeft: 10, color: 'var(--bad)' }} disabled={busy}
                      onClick={() => removeParentAccess(row)}>remove</button>
            </span>
          </div>
        ))}

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 240px' }}>
            <label htmlFor="ge">Email</label>
            <input id="ge" autoComplete="off" value={g.email}
                   onChange={(e) => setG({ ...g, email: e.target.value })} />
          </div>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="gn">Name</label>
            <input id="gn" value={g.name} onChange={(e) => setG({ ...g, name: e.target.value })} />
          </div>
        </div>

        <label htmlFor="kid">Children</label>
        {children.map((c) => (
          <div className="row" key={c.studentId}>
            <span style={{ color: 'var(--ink)' }}>
              {c.fullName}
              <span style={{ color: 'var(--muted)', marginLeft: 10 }}>
                {c.className} {c.section} · roll {c.rollNo}
              </span>
            </span>
            <button className="link" onClick={() => removeChild(c.studentId)}>remove</button>
          </div>
        ))}

        <input id="kid" placeholder="search a student by name or roll" value={search}
               autoComplete="off" onChange={(e) => setSearch(e.target.value)} />
        {found.map((s) => (
          <div className="row" key={s.studentId}>
            <span style={{ color: 'var(--ink)' }}>
              {s.fullName}
              <span style={{ color: 'var(--muted)', marginLeft: 10 }}>
                {s.className} {s.section} · roll {s.rollNo}
              </span>
            </span>
            <button className="link" onClick={() => addChild(s)}>add</button>
          </div>
        ))}

        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={g.active}
                 onChange={(e) => setG({ ...g, active: e.target.checked })} />
          Can sign in
        </label>

        <button onClick={saveG} disabled={busy}>Save parent access</button>
        <p style={{ color: 'var(--muted)', fontSize: 13 }}>
          A parent sees exactly the children listed here and nothing else — the list on
          this record is the only thing that decides it.
        </p>
        {problem && <div className="err">{problem}</div>}
      </div>
    </div>
  );
}
