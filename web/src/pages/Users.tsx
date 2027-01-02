import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { roleLabel, useAuth } from '../auth';
import { bi, fmtNum, studentDisplayName, subjectDisplayName, tr, trClassName, useLang } from '../i18n';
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
  HEAD_TEACHER: 'Head Teacher — administrator, but cannot remove any user',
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
  const lang = useLang();
  const { user, access } = useAuth();
  const [members, setMembers] = useState<MemberRow[]>([]);

  const roleLabels: Record<MemberRow['role'], string> = {
    ADMIN: bi(ROLES.ADMIN, 'অ্যাডমিন — এই অনুমতিগুলোসহ বিদ্যালয়ের সব কিছু', lang),
    HEAD_TEACHER: bi(ROLES.HEAD_TEACHER, 'প্রধান শিক্ষক — অ্যাডমিন, কিন্তু কোনো ব্যবহারকারীকে সরাতে পারবেন না', lang),
    CLASS_TEACHER: bi(ROLES.CLASS_TEACHER, 'শ্রেণি শিক্ষক — কেবল নির্ধারিত শ্রেণির উপস্থিতি, নম্বর, শিক্ষার্থী ও ফি আদায়', lang),
    TEACHER: bi(ROLES.TEACHER, 'শিক্ষক — উপস্থিতি, শিক্ষার্থী দেখা এবং নিজের নির্ধারিত বিষয়ের নম্বর এন্ট্রি', lang),
    ACCOUNTS: bi(ROLES.ACCOUNTS, 'হিসাবরক্ষক — ফি আদায় ও আয়-ব্যয়', lang),
    OFFICE: bi(ROLES.OFFICE, 'অফিস সহকারী — শিক্ষার্থীর তথ্য ও কাগজপত্র', lang),
  };

  const classLabel = (c: { className: string; section?: string; displayName: string }) => {
    if (lang === 'en') return c.displayName;
    const base = trClassName(c.className, 'bn');
    return c.section ? `${base} - ${c.section}` : base;
  };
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
  const subjectName = (id: string) => {
    const sub = subjects.find((x) => x.subjectId === id);
    return sub ? subjectDisplayName(sub, lang) : id;
  };
  const className = (id: string) => {
    const cls = classes.find((c) => c.classId === id);
    return cls ? classLabel(cls) : id;
  };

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
      setProblem(bi('Could not update class assignment.', 'শ্রেণি নির্ধারণ হালনাগাদ করা যায়নি।', lang));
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

  const refused = bi(
    'That save was refused. Only an administrator may change who can sign in.',
    'সংরক্ষণ সম্ভব হয়নি। কে সাইন-ইন করতে পারবেন তা কেবল অ্যাডমিন পরিবর্তন করতে পারেন।',
    lang,
  );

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
    if (!email.includes('@')) {
      setProblem(bi('A member needs the email they sign in with.', 'সদস্যের সাইন-ইন করার ইমেইল দিন।', lang));
      return;
    }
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
    if (!g.email.includes('@')) {
      setProblem(bi('A parent needs the email they sign in with.', 'অভিভাবকের সাইন-ইন করার ইমেইল দিন।', lang));
      return;
    }
    if (!g.studentIds.length) {
      setProblem(bi(
        'Link at least one student, or the parent sees nothing.',
        'অন্তত একজন শিক্ষার্থী যুক্ত করুন, নতুবা অভিভাবক কিছুই দেখতে পাবেন না।',
        lang,
      ));
      return;
    }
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
    if (!address.includes('@')) {
      setAccErr(bi('A staff account needs the email they will sign in with.', 'স্টাফ অ্যাকাউন্টের জন্য সাইন-ইন ইমেইল দিন।', lang));
      return;
    }
    if (!name) {
      setAccErr(bi('Give the person a name, so the list below means something.', 'ব্যক্তির নাম দিন, যাতে তালিকায় চেনা যায়।', lang));
      return;
    }
    if (newAcc.password.length < 6) {
      setAccErr(bi('Pick a password of at least six characters.', 'কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড দিন।', lang));
      return;
    }

    setBusy(true); setAccErr(''); setAccNote('');
    try {
      await createStaffAccount({ email: address, password: newAcc.password });
    } catch (e: unknown) {
      const msg = (e as Error).message ?? '';
      setAccErr(lang === 'bn'
        ? (/already|in use/i.test(msg)
          ? 'এই ইমেইল দিয়ে ইতোমধ্যে একটি অ্যাকাউন্ট আছে।'
          : /password/i.test(msg)
            ? 'পাসওয়ার্ডটি গ্রহণ করা হয়নি — কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড দিন।'
            : /email/i.test(msg)
              ? 'ইমেইল ঠিকানাটি সঠিক নয়।'
              : 'অ্যাকাউন্ট তৈরি করা যায়নি। আবার চেষ্টা করুন।')
        : msg);
      setBusy(false);
      return;
    }
    try {
      await saveMember({ email: address, name, role: newAcc.role, active: true, teaches: [] });
      setAccNote(bi(
        `Account made for ${address}. Hand that password over -- they can change it themselves from "Forgot your password?" on the sign-in page.`,
        `${address}-এর জন্য অ্যাকাউন্ট তৈরি হয়েছে। এই পাসওয়ার্ডটি তাঁকে দিয়ে দিন — সাইন-ইন পাতার "পাসওয়ার্ড ভুলে গেছেন?" থেকে তিনি নিজেই তা পরিবর্তন করতে পারবেন।`,
        lang,
      ));
      setNewAcc({ ...blankAccount });
      await load();
    } catch {
      setAccErr(bi(
        'The sign-in account was made, but the staff record was refused. Add that email in the staff list below to finish the job.',
        'সাইন-ইন অ্যাকাউন্ট তৈরি হয়েছে, কিন্তু স্টাফ অ্যাক্সেস রেকর্ড সংরক্ষণ করা যায়নি। নিচের স্টাফ অ্যাক্সেস তালিকায় ওই ইমেইলটি যোগ করে কাজটি সম্পন্ন করুন।',
        lang,
      ));
      setBusy(false);
    }
  }

  /** Nobody can set another person's password, so send them the link. */
  async function resetFor(email: string) {
    setBusy(true); setAccErr(''); setAccNote('');
    try {
      await sendResetLink(email);
      setAccNote(bi(
        `A link to choose a new password is on its way to ${email}.`,
        `নতুন পাসওয়ার্ড সেট করার লিংক ${email} ঠিকানায় পাঠানো হয়েছে।`,
        lang,
      ));
    } catch {
      setAccErr(bi(
        `That reset link could not be sent to ${email}.`,
        `${email} ঠিকানায় রিসেট লিংক পাঠানো যায়নি।`,
        lang,
      ));
    }
    setBusy(false);
  }

  const currentEmail = (access.kind === 'staff' ? access.email : user?.email ?? '').toLowerCase();

  async function removeStaffAccess(row: MemberRow) {
    setStaffErr(''); setProblem('');
    const check = canRemoveMember(members, row.email, currentEmail);
    if (!check.ok) {
      if (lang === 'bn') {
        const isSelf = currentEmail && row.email.trim().toLowerCase() === currentEmail;
        setStaffErr(
          isSelf
            ? 'এই অ্যাকাউন্ট দিয়ে সাইন-ইন থাকা অবস্থায় আপনি নিজের অ্যাক্সেস মুছতে পারবেন না।'
            : 'আগে আরেকজন সক্রিয় অ্যাডমিন যোগ করুন — শেষ অ্যাডমিনকে মুছে ফেললে সবাই লক হয়ে যাবেন।',
        );
      } else {
        setStaffErr(check.reason);
      }
      return;
    }
    if (!window.confirm(bi(
      `Remove ${row.name} (${row.email}) from who can sign in?`,
      `${row.name} (${row.email})-কে সাইন-ইন তালিকা থেকে সরিয়ে দেবেন?`,
      lang,
    ))) return;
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
    if (!window.confirm(bi(
      `Remove ${row.name} (${row.email}) from parent access?`,
      `${row.name} (${row.email})-কে অভিভাবক অ্যাক্সেস থেকে সরিয়ে দেবেন?`,
      lang,
    ))) return;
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

  const riskWarningBn = risk.admins === 0
    ? 'কোনো সক্রিয় অ্যাডমিন নেই। কে সাইন-ইন করতে পারবেন তা কেউ পরিবর্তন করতে পারবেন না। এখনই কাউকে অ্যাডমিন করুন।'
    : 'মাত্র একজন অ্যাডমিন রয়েছেন। সেই অ্যাকাউন্টের পাসওয়ার্ড হারালে বা লক হলে কেউ বিদ্যালয়ে প্রবেশ করতে বা কাউকে অনুমতি দিতে পারবেন না। বিশ্বস্ত দ্বিতীয় একজন অ্যাডমিন (যেমন প্রধান শিক্ষক) যোগ করুন।';

  return (
    <div className="wrap">
      <div className="card">
        <h1>{tr('Who can sign in', lang)}</h1>
        <h2>
          {bi(
            'Signing in grants nothing on its own. Access comes from the records below, and only an administrator can write them.',
            'শুধু সাইন-ইন করলেই কোনো অনুমতি পাওয়া যায় না। নিচের তালিকা থেকেই অ্যাক্সেস নির্ধারিত হয়, এবং কেবল অ্যাডমিনই তা লিখতে পারেন।',
            lang,
          )}
        </h2>
        <p style={{ color: 'var(--muted)', fontSize: 13, margin: 0 }}>
          {bi(
            'You make the account below and hand the password over — there is no sign-up on the sign-in page, so nobody can let themselves in. Afterwards nobody can set a password for anybody else: send them a reset link and they choose their own.',
            'নিচে থেকে অ্যাকাউন্ট তৈরি করে পাসওয়ার্ড দিয়ে দিন — সাইন-ইন পাতায় আলাদা কোনো নিবন্ধনের ব্যবস্থা নেই, তাই কেউ নিজে থেকে ঢুকতে পারেন না। পরবর্তীতে কেউ অন্যের পাসওয়ার্ড বদলাতে পারবেন না: রিসেট লিংক পাঠালে তিনি নিজেই নতুন পাসওয়ার্ড ঠিক করে নেবেন।',
            lang,
          )}
        </p>
      </div>

      {!!waiting.length && (
        <div className="card">
          <h1>{bi('Waiting for approval', 'অনুমোদনের অপেক্ষায়', lang)}</h1>
          <h2>
            {bi(
              `${waiting.length} ${waiting.length === 1 ? 'person has' : 'people have'} asked to be let in`,
              `${fmtNum(waiting.length, lang)} জন প্রবেশের আবেদন করেছেন`,
              lang,
            )}
          </h2>
          <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 0 }}>
            {bi(
              'They made their own account and confirmed the address shown, which is why it does not have to be retyped. Asking granted them nothing — approving is what grants access. A teacher starts with no papers, so set those below once they are in.',
              'তারা নিজেরাই অ্যাকাউন্ট খুলে প্রদর্শিত ইমেইল নিশ্চিত করেছেন। আবেদন করলেই অ্যাক্সেস মেলে না — অনুমোদন দিলে তবেই অনুমতি কার্যকর হয়। নতুন শিক্ষকের শুরুতে কোনো বিষয় নির্ধারিত থাকে না, অনুমোদনের পর নিচে থেকে বিষয় দিন।',
              lang,
            )}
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
                        aria-label={bi(`Role for ${r.name}`, `${r.name}-এর ভূমিকা`, lang)}
                        onChange={(e) => setAsRole({
                          ...asRole, [r.email]: e.target.value as MemberRow['role'],
                        })}>
                  {Object.keys(ROLES).map((k) => (
                    <option key={k} value={k}>{tr(roleLabel(k), lang)}</option>
                  ))}
                </select>
                <button onClick={() => approve(r)} disabled={busy}>{bi('Approve', 'অনুমোদন', lang)}</button>
                <button className="link" onClick={() => decline(r)} disabled={busy}>{bi('decline', 'প্রত্যাখ্যান', lang)}</button>
              </span>
            </div>
          ))}
        </div>
      )}

      {!!declined.length && (
        <div className="card">
          <h1>{bi('Turned down', 'প্রত্যাখ্যাত আবেদন', lang)}</h1>
          <h2>{bi(`${declined.length} kept on file`, `${fmtNum(declined.length, lang)}টি নথিতে সংরক্ষিত`, lang)}</h2>
          <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 0 }}>
            {bi(
              'Kept so the same person asking again is visible rather than new. They can ask once more, which puts them back in the queue above.',
              'সংরক্ষণ করা হয়েছে যাতে একই ব্যক্তি আবার আবেদন করলে চেনা যায়। তারা পুনরায় আবেদন করলে ওপরের তালিকায় ফিরে আসবে।',
              lang,
            )}
          </p>
          {declined.map((r) => (
            <div className="row" key={r.email}>
              <span style={{ color: 'var(--muted)' }}>
                {r.name} · {r.email}
              </span>
              <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button onClick={() => approve(r)} disabled={busy}>{bi('Approve after all', 'অনুমোদন দিন', lang)}</button>
                <button className="link" onClick={() => forget(r)} disabled={busy}>{bi('forget', 'মুছুন', lang)}</button>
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
        <h1>{bi('Add a staff member', 'নতুন স্টাফ অ্যাকাউন্ট তৈরি', lang)}</h1>
        <h2>{bi('Makes the sign-in account and the access record together', 'একসাথে সাইন-ইন অ্যাকাউন্ট ও অ্যাক্সেস রেকর্ড তৈরি করে', lang)}</h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 240px' }}>
            <label htmlFor="ne">{bi('Email', 'ইমেইল', lang)}</label>
            <input id="ne" type="email" autoComplete="off" value={newAcc.email}
                   onChange={(e) => setNewAcc({ ...newAcc, email: e.target.value })} />
          </div>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="nn">{tr('Name', lang)}</label>
            <input id="nn" value={newAcc.name}
                   onChange={(e) => setNewAcc({ ...newAcc, name: e.target.value })} />
          </div>
        </div>

        <label htmlFor="nr">{bi('Role', 'ভূমিকা / পদ', lang)}</label>
        <select id="nr" value={newAcc.role}
                onChange={(e) => setNewAcc({ ...newAcc, role: e.target.value as MemberRow['role'] })}>
          {Object.entries(roleLabels).map(([key, label]) => (
            <option key={key} value={key}>{label}</option>
          ))}
        </select>

        {/* type="text", not "password": whoever fills this in is reading it
            out to the person it belongs to, and a row of dots cannot be read
            out. It is on screen for a moment in a page only an administrator
            can open. */}
        <label htmlFor="np">{bi('Password to give them', 'তাঁদের দেওয়ার জন্য পাসওয়ার্ড', lang)}</label>
        <input id="np" type="text" autoComplete="off" value={newAcc.password}
               placeholder={bi('at least six characters', 'কমপক্ষে ৬ অক্ষর', lang)}
               onChange={(e) => setNewAcc({ ...newAcc, password: e.target.value })} />

        <button onClick={createAccount} disabled={busy}>{bi('Create the account', 'অ্যাকাউন্ট তৈরি করুন', lang)}</button>

        {accErr && <div className="err">{accErr}</div>}
        {accNote && (
          <div style={{ color: 'var(--accent)', fontSize: 14, marginTop: 10 }}>{accNote}</div>
        )}

        <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 12 }}>
          {lang === 'bn' ? (
            <>নতুন শিক্ষকের শুরুতে কোনো বিষয় নির্ধারিত থাকে না, তাই নিচের স্টাফ অ্যাক্সেস তালিকা থেকে বিষয় না দেওয়া পর্যন্ত তিনি নম্বর এন্ট্রি করতে পারবেন না। পরে কেউ অন্যের পাসওয়ার্ড বদলাতে পারবেন না — <em>রিসেট লিংক</em> ব্যবহার করলে তিনি নিজেই নিজের পাসওয়ার্ড ঠিক করে নিতে পারবেন।</>
          ) : (
            <>A teacher starts with no papers and can enter no marks until given some
              in the staff list below. Nobody can set a password for somebody else
              afterwards -- use <em>reset link</em> and they choose their own.</>
          )}
        </p>
      </div>

      <div className="card">
        <h1>{bi('Staff access', 'স্টাফ অ্যাক্সেস', lang)}</h1>
        <h2>
          {busy
            ? tr('Working…', lang)
            : bi(`${members.length} account${members.length === 1 ? '' : 's'}`, `${fmtNum(members.length, lang)}টি অ্যাকাউন্ট`, lang)}
        </h2>

        {/*
          Shown here rather than on the dashboard because the fix is on this
          page: whoever reads it can act on it without going anywhere.
        */}
        {!busy && risk.atRisk && (
          <p className="callout bad" style={{ marginTop: 0 }}>
            <strong>
              {risk.admins === 1
                ? bi('Only one person can get in.', 'মাত্র একজন প্রবেশ করতে পারছেন।', lang)
                : bi('Nobody can grant access.', 'কেউ অ্যাক্সেস দিতে পারছেন না।', lang)}
            </strong>{' '}
            {lang === 'bn' ? riskWarningBn : risk.warning}
          </p>
        )}

        {members.map((row) => {
          const rowClasses = row.role === 'CLASS_TEACHER'
            ? allClasses
              .filter((c) => (c.classTeacher ?? '').trim().toLowerCase() === row.email.toLowerCase())
              .map((c) => classLabel(c))
            : [];
          const roleText = tr(roleLabel(row.role), lang);
          return (
            <div className="row" key={row.email}>
              <span style={{ color: 'var(--ink)' }}>
                {row.name}
                <span style={{ color: 'var(--muted)', marginLeft: 10 }}>{row.email}</span>
              </span>
              <span>
                <span className={row.active ? 'pill' : 'pill none'} style={{ marginRight: 10 }}>
                  {row.active
                    ? (rowClasses.length ? `${roleText} · ${rowClasses.join(', ')}` : roleText)
                    : bi('off', 'নিষ্ক্রিয়', lang)}
                </span>
                <button className="link"
                        onClick={() => { setM({ ...row, teaches: row.teaches ?? [] }); setAssignClassId(''); setProblem(''); setStaffErr(''); }}>
                  {tr('edit', lang)}
                </button>
                <button className="link" style={{ marginLeft: 10 }} disabled={busy}
                        onClick={() => resetFor(row.email)}>{bi('reset link', 'রিসেট লিংক', lang)}</button>
                {access.kind === 'staff' && access.role === 'ADMIN' && (
                  <button className="link" style={{ marginLeft: 10, color: 'var(--bad)' }} disabled={busy}
                          onClick={() => removeStaffAccess(row)}>{tr('remove', lang)}</button>
                )}
              </span>
            </div>
          );
        })}
        {staffErr && <div className="err" style={{ marginTop: 8 }}>{staffErr}</div>}

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 240px' }}>
            <label htmlFor="me">{bi('Email', 'ইমেইল', lang)}</label>
            <input id="me" autoComplete="off" value={m.email}
                   onChange={(e) => setM({ ...m, email: e.target.value })} />
          </div>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="mn">{tr('Name', lang)}</label>
            <input id="mn" value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} />
          </div>
        </div>

        <label htmlFor="mr">{bi('Role', 'ভূমিকা / পদ', lang)}</label>
        <select id="mr" value={m.role}
                onChange={(e) => setM({ ...m, role: e.target.value as MemberRow['role'] })}>
          {Object.entries(roleLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>

        {(m.role === 'TEACHER' || m.role === 'CLASS_TEACHER') && (
          <div style={{ marginTop: 14 }}>
            {m.role === 'CLASS_TEACHER' && (
              <div style={{ marginBottom: 16 }}>
                <label>{bi('Assigned class(es) as Class Teacher', 'শ্রেণি শিক্ষক হিসেবে নির্ধারিত শ্রেণি', lang)}</label>
                <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 0 }}>
                  {lang === 'bn' ? (
                    <>একজন শ্রেণি শিক্ষক কেবল নিচে নির্ধারিত শ্রেণিতে (অথবা <Link to="/classes">শ্রেণি ও শাখা</Link> পাতায় নির্ধারিত শ্রেণিতে) হাজিরা নিতে এবং শিক্ষার্থী যোগ বা সম্পাদনা করতে পারবেন।</>
                  ) : (
                    <>A Class Teacher can mark attendance and add or edit students ONLY in the class(es)
                      assigned below (or on <Link to="/classes">Classes and sections</Link>).</>
                  )}
                </p>
                {!memberEmail.includes('@') ? (
                  <p style={{ color: 'var(--muted)', fontSize: 13 }}>
                    {bi('Enter the staff member’s email above first.', 'আগে ওপরের ঘরে শিক্ষকের ইমেইল লিখুন।', lang)}
                  </p>
                ) : (
                  <>
                    {assignedClasses.length === 0 ? (
                      <p style={{ color: 'var(--muted)', fontSize: 13 }}>
                        {bi('No class assigned yet.', 'এখনো কোনো শ্রেণি নির্ধারিত নেই।', lang)}
                      </p>
                    ) : (
                      assignedClasses.map((c) => (
                        <div className="row" key={c.classId}>
                          <span style={{ color: 'var(--ink)' }}>{classLabel(c)}</span>
                          <button
                            type="button"
                            className="link"
                            disabled={busy}
                            onClick={() => void assignAsClassTeacher(c, '')}
                          >
                            {bi('unassign', 'বাদ দিন', lang)}
                          </button>
                        </div>
                      ))
                    )}
                    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end' }}>
                      <div style={{ flex: '1 1 200px' }}>
                        <label htmlFor="ac">{bi('Assign class', 'শ্রেণি নির্ধারণ করুন', lang)}</label>
                        <select
                          id="ac"
                          value={assignClassId}
                          onChange={(e) => setAssignClassId(e.target.value)}
                        >
                          <option value="">{bi('Choose…', 'নির্বাচন করুন…', lang)}</option>
                          {allClasses
                            .filter((c) => c.active !== false)
                            .map((c) => (
                              <option key={c.classId} value={c.classId}>
                                {classLabel(c)}{c.classTeacher ? bi(` (currently ${c.classTeacher})`, ` (বর্তমানে ${c.classTeacher})`, lang) : ''}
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
                        {bi('Assign class', 'শ্রেণি দিন', lang)}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            <label>{bi('Papers this teacher may enter marks for', 'যেসব বিষয়ের নম্বর এই শিক্ষক এন্ট্রি করতে পারবেন', lang)}</label>
            <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 0 }}>
              {bi(
                'Marks only. Attendance and student lookup come with the role. A teacher with no paper here can enter no marks at all — which is what a brand-new account should be.',
                'শুধু নম্বর এন্ট্রির জন্য। উপস্থিতি ও শিক্ষার্থী দেখার অনুমতি ভূমিকা অনুযায়ী স্বয়ংক্রিয়ভাবে আসে। এখানে কোনো বিষয় না থাকলে তিনি কোনো নম্বর এন্ট্রি করতে পারবেন না — নতুন অ্যাকাউন্টের ক্ষেত্রে শুরুতে এমনই থাকা উচিত।',
                lang,
              )}
            </p>

            {(m.teaches ?? []).length === 0 ? (
              <p style={{ color: 'var(--muted)', fontSize: 13 }}>{bi('No papers yet.', 'এখনো কোনো বিষয় নেই।', lang)}</p>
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
                    <button className="link" onClick={() => removePaper(key)}>{tr('remove', lang)}</button>
                  </div>
                );
              })
            )}

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end' }}>
              <div style={{ flex: '1 1 180px' }}>
                <label htmlFor="tc">{tr('Class', lang)}</label>
                <select id="tc" value={pickClass}
                        onChange={(e) => { setPickClass(e.target.value); setPickSubject(''); }}>
                  <option value="">{bi('Choose…', 'নির্বাচন করুন…', lang)}</option>
                  {classes.map((c) => (
                    <option key={c.classId} value={c.classId}>{classLabel(c)}</option>
                  ))}
                </select>
              </div>
              <div style={{ flex: '2 1 220px' }}>
                <label htmlFor="ts">{tr('Subject', lang)}</label>
                <select id="ts" value={pickSubject} disabled={!pickClass}
                        onChange={(e) => setPickSubject(e.target.value)}>
                  <option value="">{bi('Choose…', 'নির্বাচন করুন…', lang)}</option>
                  {offerable.map((x) => (
                    <option key={x.subjectId} value={x.subjectId}>{subjectDisplayName(x, lang)}</option>
                  ))}
                </select>
              </div>
              <button onClick={addPaper} disabled={!pickClass || !pickSubject}>{bi('Add paper', 'বিষয় যোগ করুন', lang)}</button>
            </div>
          </div>
        )}

        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={m.active}
                 onChange={(e) => setM({ ...m, active: e.target.checked })} />
          {bi('Can sign in', 'সাইন-ইন করতে পারবেন', lang)}
        </label>

        <button onClick={saveM} disabled={busy}>{bi('Save staff access', 'স্টাফ অ্যাক্সেস সংরক্ষণ করুন', lang)}</button>
        <p style={{ color: 'var(--muted)', fontSize: 13 }}>
          {lang === 'bn' ? (
            <>সাময়িকভাবে প্রবেশ বন্ধ রাখতে “সাইন-ইন করতে পারবেন” টিকটি তুলে দিন, অথবা পুরোনো রেকর্ডে নাম রেখে তালিকা থেকে সরাতে <strong>মুছুন</strong> ব্যবহার করুন।</>
          ) : (
            <>Untick “can sign in” to pause access temporarily, or use <strong>remove</strong> to
              take someone off this list while keeping their name on past records.</>
          )}
        </p>
      </div>

      <div className="card">
        <h1>{bi('Parent access', 'অভিভাবক অ্যাক্সেস', lang)}</h1>
        <h2>
          {busy
            ? tr('Working…', lang)
            : bi(`${guardians.length} parent${guardians.length === 1 ? '' : 's'}`, `${fmtNum(guardians.length, lang)} জন অভিভাবক`, lang)}
        </h2>

        {guardians.map((row) => (
          <div className="row" key={row.email}>
            <span style={{ color: 'var(--ink)' }}>
              {row.name}
              <span style={{ color: 'var(--muted)', marginLeft: 10 }}>{row.email}</span>
            </span>
            <span>
              <span className={row.active ? 'pill' : 'pill none'} style={{ marginRight: 10 }}>
                {bi(`${row.studentIds.length} linked`, `${fmtNum(row.studentIds.length, lang)} জন যুক্ত`, lang)}
              </span>
              <button className="link" onClick={() => editGuardian(row)}>{tr('edit', lang)}</button>
              {access.kind === 'staff' && access.role === 'ADMIN' && (
                <button className="link" style={{ marginLeft: 10, color: 'var(--bad)' }} disabled={busy}
                        onClick={() => removeParentAccess(row)}>{tr('remove', lang)}</button>
              )}
            </span>
          </div>
        ))}

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 240px' }}>
            <label htmlFor="ge">{bi('Email', 'ইমেইল', lang)}</label>
            <input id="ge" autoComplete="off" value={g.email}
                   onChange={(e) => setG({ ...g, email: e.target.value })} />
          </div>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="gn">{tr('Name', lang)}</label>
            <input id="gn" value={g.name} onChange={(e) => setG({ ...g, name: e.target.value })} />
          </div>
        </div>

        <label htmlFor="kid">{bi('Children', 'সন্তান / শিক্ষার্থীবৃন্দ', lang)}</label>
        {children.map((c) => (
          <div className="row" key={c.studentId}>
            <span style={{ color: 'var(--ink)' }}>
              {studentDisplayName(c, lang)}
              <span style={{ color: 'var(--muted)', marginLeft: 10 }}>
                {trClassName(c.className, lang)} {c.section} · {tr('Roll', lang)} {fmtNum(c.rollNo, lang)}
              </span>
            </span>
            <button className="link" onClick={() => removeChild(c.studentId)}>{tr('remove', lang)}</button>
          </div>
        ))}

        <input id="kid" placeholder={bi('search a student by name or roll', 'নাম বা রোল দিয়ে শিক্ষার্থী খুঁজুন', lang)} value={search}
               autoComplete="off" onChange={(e) => setSearch(e.target.value)} />
        {found.map((s) => (
          <div className="row" key={s.studentId}>
            <span style={{ color: 'var(--ink)' }}>
              {studentDisplayName(s, lang)}
              <span style={{ color: 'var(--muted)', marginLeft: 10 }}>
                {trClassName(s.className, lang)} {s.section} · {tr('Roll', lang)} {fmtNum(s.rollNo, lang)}
              </span>
            </span>
            <button className="link" onClick={() => addChild(s)}>{tr('Add', lang)}</button>
          </div>
        ))}

        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={g.active}
                 onChange={(e) => setG({ ...g, active: e.target.checked })} />
          {bi('Can sign in', 'সাইন-ইন করতে পারবেন', lang)}
        </label>

        <button onClick={saveG} disabled={busy}>{bi('Save parent access', 'অভিভাবক অ্যাক্সেস সংরক্ষণ করুন', lang)}</button>
        <p style={{ color: 'var(--muted)', fontSize: 13 }}>
          {bi(
            'A parent sees exactly the children listed here and nothing else — the list on this record is the only thing that decides it.',
            'একজন অভিভাবক কেবল এখানে যুক্ত শিক্ষার্থীর তথ্যই দেখতে পারবেন, আর কিছু নয় — এই তালিকাই তা নির্ধারণ করে।',
            lang,
          )}
        </p>
        {problem && <div className="err">{problem}</div>}
      </div>
    </div>
  );
}
