import { sendEmailVerification } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { type Role, roleLabel, useAuth } from '../auth';
import { SCHOOL_ID, db } from '../firebase';
import { getSettings } from '../data/admin';
import { todayInDhaka } from '../data/attendance';
import {
  type MoneySnapshot,
  type StudentBreakdown,
  type TrendDay,
  attendanceTrend,
  longDate,
  longMonth,
  moneySnapshot,
  percentOf,
  studentBreakdown,
  trendSummary,
} from '../data/dashboard';
import { money } from '../data/fees';
import { type Child, myChildren } from '../data/guardian';
import { type SchoolStats, schoolStats } from '../data/people';
import {
  NOTE_MAX,
  type JoinRequest,
  askForAccess,
  faultInRequest,
  myRequest,
} from '../data/joinrequests';
import {
  bi, fmtNum, schoolNameFor, studentDisplayName, tr, trClassName, trDay,
  trPeriodLabel, useLang, type Lang,
} from '../i18n';

const MONTH_WORDS = new Set([
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
  'september', 'october', 'november', 'december', 'jan', 'feb', 'mar', 'apr',
  'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec',
]);

/**
 * longDate/longMonth come back as English text ("Friday, 1 January 2027",
 * "January 2027"); swap the weekday/month words and the digits for Bangla,
 * leaving the English string untouched in English mode.
 */
function localizeDateText(text: string, lang: Lang): string {
  if (lang === 'en') return text;
  const swapped = text.replace(/(\d)(?:st|nd|rd|th)\b/gi, '$1').replace(/[A-Za-z]+/g, (word) =>
    MONTH_WORDS.has(word.toLowerCase()) ? trPeriodLabel(word, lang) : trDay(word, lang));
  return fmtNum(swapped, lang);
}

/** "Class 8 - A" -> "৮ম শ্রেণি - A"; the section stays as entered. */
function trClassLabel(label: string, lang: Lang): string {
  const idx = label.indexOf(' - ');
  return idx > -1
    ? `${trClassName(label.slice(0, idx), lang)} - ${fmtNum(label.slice(idx + 3), lang)}`
    : trClassName(label, lang);
}

/**
 * The dashboard.
 *
 * Every panel is independent and renders only from figures that actually came
 * back: a teacher cannot read staff or payments, and a refusal has to remove a
 * panel, never produce an error or a zero. A zero on a dashboard is a claim —
 * "nothing was collected today" — and claiming that because the read was
 * denied is worse than showing nothing at all.
 */
export default function Home() {
  const { access } = useAuth();
  const lang = useLang();
  const staff = access.kind === 'staff';
  const today = todayInDhaka();

  const [school, setSchool] = useState('');
  const [schoolBn, setSchoolBn] = useState('');
  const [session, setSession] = useState('');
  const [stats, setStats] = useState<SchoolStats | null>(null);
  const [breakdown, setBreakdown] = useState<StudentBreakdown | null>(null);
  const [trend, setTrend] = useState<TrendDay[] | null>(null);
  const [cash, setCash] = useState<MoneySnapshot | null>(null);
  const [children, setChildren] = useState<Child[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        // The name shown everywhere comes from settings/school, which an
        // administrator can edit in the app. The school document itself is
        // writable only by the app owner, so it is the fallback, not the source.
        const [s, settings] = await Promise.all([
          getDoc(doc(db, 'schools', SCHOOL_ID)),
          getSettings(),
        ]);
        setSchool(settings?.instituteName ?? (s.data()?.name as string) ?? SCHOOL_ID);
        setSchoolBn(settings?.instituteNameBn ?? '');
        setSession(settings?.sessionLabel ?? '');
      } catch {
        setProblem(true);
      }

      if (staff) {
        // Started together: the counts answer in one round of aggregation
        // queries while the month's payments are still being read.
        try { setStats(await schoolStats()); } catch { /* panel simply absent */ }
        void studentBreakdown().then(setBreakdown).catch(() => setBreakdown(null));
        void attendanceTrend(7).then(setTrend).catch(() => setTrend(null));
        void moneySnapshot().then(setCash).catch(() => setCash(null));
      }
      if (access.kind === 'guardian') {
        try { setChildren(await myChildren(access.studentIds)); } catch { setChildren([]); }
      }
      setLoading(false);
    })();
  }, [staff, access]);

  const role: Role | null = access.kind === 'staff' ? access.role : null;
  const money$ = role === 'ADMIN' || role === 'ACCOUNTS';
  const canCollect = money$ || role === 'CLASS_TEACHER';
  const records = role === 'ADMIN' || role === 'OFFICE';
  const classTeacher = role === 'CLASS_TEACHER';
  const admin = role === 'ADMIN';

  return (
    <div className="wrap">
      <div className="dash">
        <header className="hero">
          <div className="hero-mark" aria-hidden="true">{initialsOf(school || 'School')}</div>
          <div>
            <h1 className={school ? undefined : 'skeleton'}>
              {school ? schoolNameFor(school, schoolBn, lang) : bi('Loading the school', 'বিদ্যালয়ের তথ্য লোড হচ্ছে', lang)}
            </h1>
            <p className="hero-sub">
              {session && <>{fmtNum(tr(session, lang), lang)} · </>}{localizeDateText(longDate(today), lang)}
            </p>
          </div>
          <div className="hero-me">
            {access.kind === 'staff' && <span className="chip">{tr(roleLabel(access.role), lang)}</span>}
            {access.kind === 'guardian' && (
              <span className="chip">
                {tr('Guardian', lang)} · {fmtNum(access.studentIds.length, lang)} {bi(
                  `student${access.studentIds.length === 1 ? '' : 's'}`,
                  'জন শিক্ষার্থী',
                  lang,
                )}
              </span>
            )}
            {access.kind === 'none' && <span className="chip">{tr('No access', lang)}</span>}
            <span className="hero-who">
              {'name' in access ? access.name : 'email' in access ? access.email : ''}
            </span>
            {access.kind === 'staff' && (
              <Link className="panel-link" to="/profile">{tr('My profile →', lang)}</Link>
            )}
            {/* Sign out lives in the bar now, on every page rather than this one */}
          </div>
        </header>

        {access.kind === 'none' && <AskForAccess email={access.email} />}

        {staff && (
          <>
            <div className="dash-grid two">
              <AttendanceToday stats={stats} loading={loading && !stats} />
              <section className="panel">
                <div className="panel-head">
                  <h2>{bi('The school', 'বিদ্যালয় সংক্ষিপ্ত চিত্র', lang)}</h2>
                  {(records || classTeacher) && (
                    <Link className="panel-link" to="/students/new">
                      {bi('Add student →', 'নতুন শিক্ষার্থী →', lang)}
                    </Link>
                  )}
                </div>
                <div className="stats">
                  <Stat label={tr('Students', lang)} value={stats?.students ?? null}
                        display={stats?.students != null ? fmtNum(stats.students, lang) : null}
                        icon={<IconStudents />}
                        to="/students" foot={bi('on the roll', 'তালিকাভুক্ত', lang)}
                        loading={loading && !stats} />
                  <Stat label={tr('Staff', lang)} value={stats?.staff ?? null}
                        display={stats?.staff != null ? fmtNum(stats.staff, lang) : null}
                        icon={<IconStaff />} tone="blue"
                        to={admin ? '/staff' : undefined}
                        foot={bi('teaching and office', 'শিক্ষক ও কর্মচারী', lang)}
                        loading={loading && !stats} />
                  <Stat label={bi('Sections', 'শাখা', lang)} value={stats?.classes ?? null}
                        display={stats?.classes != null ? fmtNum(stats.classes, lang) : null}
                        icon={<IconClasses />} tone="amber"
                        to={admin ? '/classes' : undefined}
                        foot={tr('Classes and sections', lang)}
                        loading={loading && !stats} />
                  {money$ && (
                    <Stat label={bi("Today's fees", 'আজকের আদায়', lang)}
                          value={cash ? Number(cash.collectedToday) : null}
                          display={cash ? fmtNum(money(cash.collectedToday), lang) : null}
                          icon={<IconMoney />} to="/fees/receipts"
                          foot={cash
                            ? bi(
                                `${cash.receipts} receipt${cash.receipts === 1 ? '' : 's'} this month`,
                                `এই মাসে ${fmtNum(cash.receipts, lang)}টি রসিদ`,
                                lang,
                              )
                            : tr('Collected', lang)}
                          loading={loading && !cash} />
                  )}
                </div>
              </section>
            </div>

            <StudentDetailsPanel breakdown={breakdown} loading={loading && !breakdown} />

            <Trend days={trend} today={today} loading={loading && !trend} />

            {money$ && cash && <Money cash={cash} />}

            <section className="panel">
              <div className="panel-head"><h2>{bi('Go straight to', 'সরাসরি যান', lang)}</h2></div>
              <nav className="actions">
                <Action to="/profile" label={bi('My profile', 'আমার প্রোফাইল', lang)} icon={<IconStaff />} />
                {(records || classTeacher) && (
                  <Action to="/students/new" label={bi('Add student', 'নতুন শিক্ষার্থী', lang)} icon={<IconStudents />} />
                )}
                <Action to="/attendance" label={bi('Mark attendance', 'উপস্থিতি নিন', lang)} icon={<IconCheck />} />
                <Action to="/scan" label={tr('Scan ID cards', lang)} icon={<IconScan />} />
                <Action to="/attendance/monthly" label={tr('Monthly sheet', lang)} icon={<IconSheet />} />
                {canCollect && <Action to="/fees/collect" label={tr('Collect a fee', lang)} icon={<IconMoney />} />}
                {canCollect && <Action to="/fees/dues" label={tr('Dues', lang)} icon={<IconDues />} />}
                <Action to="/marks" label={tr('Enter marks', lang)} icon={<IconMarks />} />
                <Action to="/subjects" label={tr('Subjects', lang)} icon={<IconSheet />} />
                <Action to="/routine" label={tr('Class routine', lang)} icon={<IconSheet />} />
                <Action to="/results" label={tr('Results', lang)} icon={<IconResults />} />
                {records && <Action to="/certificates" label={tr('Certificates', lang)} icon={<IconCert />} />}
                {admin && <Action to="/payroll/pay" label={tr('Pay salary', lang)} icon={<IconPayroll />} />}
                {admin && <Action to="/setup" label={tr('Setup', lang)} icon={<IconSetup />} />}
              </nav>
            </section>
          </>
        )}

        {children && children.length === 0 && (
          <section className="panel">
            <div className="panel-head"><h2>{bi('My children', 'আমার সন্তান', lang)}</h2></div>
            <p className="panel-note">
              {bi(
                'No student records are linked to this account yet.',
                'এই অ্যাকাউন্টের সাথে এখনো কোনো শিক্ষার্থীর তথ্য যুক্ত হয়নি।',
                lang,
              )}
            </p>
          </section>
        )}

        {children && children.length > 0 && (
          <div className="dash-grid">
            {children.map(({ student, month }) => (
              <section className="panel" key={student.studentId}>
                <div className="panel-head">
                  <h2>{studentDisplayName(student, lang)}</h2>
                  <Link className="panel-link" to={`/students/${student.studentId}/attendance`}>
                    {bi('Attendance report →', 'উপস্থিতির প্রতিবেদন →', lang)}
                  </Link>
                </div>
                <div className="ring-wrap">
                  <Ring percent={month.percent} />
                  <div className="ring-side">
                    <div className="legend"><i className="dot-p" />{tr('Present', lang)}<b>{fmtNum(month.present, lang)}</b></div>
                    <div className="legend">
                      <i className="dot-a" />{tr('Absent', lang)}<b>{fmtNum(Math.max(0, month.marked - month.present), lang)}</b>
                    </div>
                    <p className="panel-note">
                      {trClassName(student.className, lang)} - {fmtNum(student.section, lang)} · {tr('Roll', lang)} {fmtNum(student.rollNo, lang)}
                      <br />
                      {month.marked === 0
                        ? bi('No days marked this month yet.', 'এই মাসে এখনো হাজিরা নেওয়া হয়নি।', lang)
                        : bi(
                            `${month.marked} day${month.marked === 1 ? '' : 's'} marked this month.`,
                            `এই মাসে ${fmtNum(month.marked, lang)} দিনের হাজিরা নেওয়া হয়েছে।`,
                            lang,
                          )}
                      <br />
                      <Link to={`/students/${student.studentId}/results`}>{bi('Results report →', 'ফলাফল দেখুন →', lang)}</Link>
                      <br />
                      <Link to={`/students/${student.studentId}/fees`}>{bi('Fees report →', 'ফি বিবরণী →', lang)}</Link>
                      <br />
                      <Link to={`/routine?classId=${encodeURIComponent(student.classId)}`}>{tr('Class routine', lang)} →</Link>
                      <br />
                      <Link to={`/students/${student.studentId}`}>{bi('Student details →', 'শিক্ষার্থীর তথ্য →', lang)}</Link>
                    </p>
                  </div>
                </div>
              </section>
            ))}
          </div>
        )}

        {problem && (
          <div className="callout bad">
            {bi(
              'Could not read the school record — your account may have no access yet.',
              'বিদ্যালয়ের তথ্য পড়া যায়নি — এই অ্যাকাউন্টে এখনো অ্যাক্সেস নাও থাকতে পারে।',
              lang,
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------------
   today's attendance
   -------------------------------------------------------------------------- */

/**
 * faultInRequest (data layer) reports in English; map its faults to Bangla by
 * what they are about, and pass anything unrecognised through unchanged.
 */
function faultBn(fault: string): string {
  const f = fault.toLowerCase();
  if (f.includes('long') || f.includes('character')) {
    return `নোটটি সংক্ষিপ্ত রাখুন (সর্বোচ্চ ${fmtNum(NOTE_MAX, 'bn')} অক্ষর)।`;
  }
  if (f.includes('name')) return 'আপনার নাম লিখুন।';
  if (f.includes('note')) return 'নোটটি আরেকটু সংক্ষেপে লিখুন।';
  return fault;
}

/**
 * The panel somebody sees when their sign-in worked and nothing else did.
 *
 * It lets them leave a note asking to be let in. That is all it does: the
 * note grants nothing, and access still comes only from members/{email},
 * which an administrator writes. The point is to spare the school the step
 * of collecting addresses on paper — the teacher types their own, correctly,
 * and having confirmed it they have proved it is theirs.
 */
function AskForAccess({ email }: { email: string }) {
  const lang = useLang();
  const { user } = useAuth();
  /**
   * An unconfirmed address cannot write the request at all — the rules
   * require email_verified, which is what stops a stranger filling the
   * queue with addresses that are not theirs. So the form has to say that
   * plainly rather than report a refusal as a network fault.
   */
  const confirmed = user?.emailVerified ?? false;
  const [sent, setSent] = useState(false);
  const [mine, setMine] = useState<JoinRequest | null>(null);
  const [asked, setAsked] = useState(false);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    myRequest(email).then((r) => { if (alive) { setMine(r); setAsked(true); } });
    return () => { alive = false; };
  }, [email]);

  async function send() {
    const fault = faultInRequest({ name, note });
    if (fault) { setProblem(lang === 'bn' ? faultBn(fault) : fault); return; }
    setProblem('');
    setSaving(true);
    try {
      await askForAccess(email, name, note);
      setMine({ email, name: name.trim(), note: note.trim(), status: 'PENDING' });
    } catch {
      setProblem(bi(
        'That could not be sent. Check your connection and try again.',
        'পাঠানো যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।',
        lang,
      ));
    } finally {
      setSaving(false);
    }
  }

  const waiting = mine?.status === 'PENDING';
  const turnedDown = mine?.status === 'DECLINED';

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{waiting ? bi('Waiting for approval', 'অনুমোদনের অপেক্ষায়', lang) : bi('No access record', 'অ্যাক্সেসের তথ্য নেই', lang)}</h2>
      </div>

      {waiting ? (
        <p className="panel-note" style={{ fontSize: 15, lineHeight: 1.55 }}>
          {bi(
            'Your request has been passed to the school office. Until an administrator approves it, ',
            'আপনার অনুরোধ বিদ্যালয়ের অফিসে পৌঁছে গেছে। অ্যাডমিন অনুমোদন না করা পর্যন্ত ',
            lang,
          )}
          <strong>{email}</strong>
          {bi(
            ' can see nothing here — approval is what grants access, not signing in. You can close this page; sign in again later to check.',
            ' দিয়ে এখানে কিছু দেখা যাবে না — সাইন ইন নয়, অনুমোদনই অ্যাক্সেস দেয়। এই পেজটি বন্ধ করতে পারেন; পরে আবার সাইন ইন করে দেখুন।',
            lang,
          )}
        </p>
      ) : (
        <>
          <p className="panel-note" style={{ fontSize: 15, lineHeight: 1.55 }}>
            {bi(
              'Your sign-in worked, but nobody has been given access to this school under ',
              'আপনার সাইন ইন হয়েছে, কিন্তু ',
              lang,
            )}
            <strong>{email}</strong>
            {bi(
              '. Signing in by itself grants nothing.',
              ' ঠিকানায় এই বিদ্যালয়ে কাউকে অ্যাক্সেস দেওয়া হয়নি। শুধু সাইন ইন করলেই অ্যাক্সেস পাওয়া যায় না।',
              lang,
            )}
            {turnedDown
              ? bi(
                  ' A previous request was turned down. If that was a mistake, say a little more and ask again.',
                  ' আগের একটি অনুরোধ প্রত্যাখ্যান করা হয়েছিল। সেটি ভুল হয়ে থাকলে আরেকটু বিস্তারিত লিখে আবার অনুরোধ করুন।',
                  lang,
                )
              : bi(
                  ' If you teach here, leave your name below and an administrator can let you in.',
                  ' আপনি এখানে শিক্ষকতা করলে নিচে আপনার নাম লিখুন, অ্যাডমিন আপনাকে অ্যাক্সেস দিতে পারবেন।',
                  lang,
                )}
          </p>

          {asked && !confirmed && (
            <p className="callout" style={{ marginTop: 0 }}>
              <strong>{bi('Confirm your email address first.', 'আগে আপনার ইমেইল ঠিকানা নিশ্চিত করুন।', lang)}</strong>{' '}
              {bi(
                'Asking to be let in is the one thing that still needs a confirmed address, so the school can be sure the request is yours. Send a link to ',
                'অ্যাক্সেসের অনুরোধের জন্যই নিশ্চিত ইমেইল ঠিকানা লাগে, যাতে বিদ্যালয় নিশ্চিত হতে পারে অনুরোধটি আপনারই। ',
                lang,
              )}
              <strong>{email}</strong>
              {bi(
                ', open it, then come back and reload this page.',
                ' ঠিকানায় একটি লিংক পাঠান, সেটি খুলুন, তারপর ফিরে এসে এই পেজটি রিলোড করুন।',
                lang,
              )}{' '}
              {sent ? (
                <em>{bi('Sent — check the inbox, and the spam folder.', 'পাঠানো হয়েছে — ইনবক্স ও স্প্যাম ফোল্ডার দেখুন।', lang)}</em>
              ) : (
                <button className="link" onClick={() => {
                  if (user) sendEmailVerification(user).catch(() => {});
                  setSent(true);
                }}>{bi('Send me the link', 'আমাকে লিংকটি পাঠান', lang)}</button>
              )}
            </p>
          )}

          {asked && confirmed && (
            <div style={{ maxWidth: 480 }}>
              <label htmlFor="jn">{bi('Your name', 'আপনার নাম', lang)}</label>
              <input id="jn" value={name} autoComplete="name"
                     onChange={(e) => { setName(e.target.value); setProblem(''); }} />

              <label htmlFor="jt" style={{ marginTop: 12, display: 'block' }}>
                {bi('What do you teach?', 'আপনি কোন বিষয় পড়ান?', lang)}
              </label>
              <textarea id="jt" rows={3} value={note} maxLength={NOTE_MAX}
                        placeholder={bi('English, Class 8 and 9', 'ইংরেজি, ৮ম ও ৯ম শ্রেণি', lang)}
                        onChange={(e) => { setNote(e.target.value); setProblem(''); }} />
              <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 4 }}>
                {bi(
                  'So the office knows which papers to give you. Optional.',
                  'যাতে অফিস জানে আপনাকে কোন কাগজপত্র দিতে হবে। ঐচ্ছিক।',
                  lang,
                )}
              </p>

              {problem && <p className="bad" style={{ marginTop: 10 }}>{problem}</p>}

              <button style={{ marginTop: 12 }} onClick={send} disabled={saving}>
                {saving
                  ? bi('Sending…', 'পাঠানো হচ্ছে…', lang)
                  : turnedDown
                    ? bi('Ask again', 'আবার অনুরোধ করুন', lang)
                    : bi('Ask for access', 'অ্যাক্সেসের অনুরোধ করুন', lang)}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function StudentDetailsPanel({
  breakdown,
  loading,
}: {
  breakdown: StudentBreakdown | null;
  loading: boolean;
}) {
  const lang = useLang();
  if (loading) {
    return (
      <section className="panel">
        <div className="panel-head"><h2>{bi('Student details', 'শিক্ষার্থীদের বিবরণ', lang)}</h2></div>
        <div className="skeleton" style={{ height: 120 }} />
      </section>
    );
  }
  if (!breakdown || breakdown.classes.length === 0) return null;

  const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);
  const groupLabel = (name: string) =>
    name === 'Unassigned' ? bi('Unassigned', 'বিভাগহীন', lang) : tr(name, lang);

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{bi('Student details · class, gender & group', 'শিক্ষার্থীদের বিবরণ · শ্রেণি, ছাত্র-ছাত্রী ও বিভাগ', lang)}</h2>
        <Link className="panel-link" to="/students">
          {bi('All students →', 'সকল শিক্ষার্থী →', lang)}
        </Link>
      </div>

      <div className="stats">
        <Stat
          label={bi('Total students', 'মোট শিক্ষার্থী', lang)}
          value={breakdown.overall.total}
          display={fmtNum(breakdown.overall.total, lang)}
          icon={<IconStudents />}
          to="/students"
          foot={bi('active on roll', 'তালিকাভুক্ত সক্রিয়', lang)}
        />
        <Stat
          label={bi('Boys', 'ছাত্র', lang)}
          value={breakdown.overall.boys}
          display={fmtNum(breakdown.overall.boys, lang)}
          icon={<IconStaff />}
          tone="blue"
          to="/students"
          foot={`${fmtNum(pct(breakdown.overall.boys, breakdown.overall.total), lang)}% ${bi('of students', 'মোটের মধ্যে', lang)}`}
        />
        <Stat
          label={bi('Girls', 'ছাত্রী', lang)}
          value={breakdown.overall.girls}
          display={fmtNum(breakdown.overall.girls, lang)}
          icon={<IconStaff />}
          tone="amber"
          to="/students"
          foot={`${fmtNum(pct(breakdown.overall.girls, breakdown.overall.total), lang)}% ${bi('of students', 'মোটের মধ্যে', lang)}`}
        />
        {breakdown.overall.other > 0 && (
          <Stat
            label={bi('Not specified', 'অনির্ধারিত', lang)}
            value={breakdown.overall.other}
            display={fmtNum(breakdown.overall.other, lang)}
            icon={<IconStaff />}
            to="/students"
            foot={bi('gender missing', 'লিঙ্গ উল্লেখ নেই', lang)}
          />
        )}
      </div>

      <div className="dash-class-grid">
        {breakdown.classes.map((cls) => (
          <Link className="stat dash-class-card" key={cls.className} to={`/students?grade=${encodeURIComponent(cls.className)}`}>
            <div className="dash-class-head">
              <span className="dash-class-name">{trClassName(cls.className, lang)}</span>
              <span className="dash-class-total">{fmtNum(cls.counts.total, lang)}</span>
            </div>

            <div className="dash-gender-pills">
              <span className="dash-pill dash-pill-boy">
                {bi('Boys', 'ছাত্র', lang)}: {fmtNum(cls.counts.boys, lang)}
              </span>
              <span className="dash-pill dash-pill-girl">
                {bi('Girls', 'ছাত্রী', lang)}: {fmtNum(cls.counts.girls, lang)}
              </span>
              {cls.counts.other > 0 && (
                <span className="dash-pill dash-pill-other">
                  {bi('Other', 'অন্যান্য', lang)}: {fmtNum(cls.counts.other, lang)}
                </span>
              )}
            </div>

            {cls.hasGroups && cls.groups.length > 0 && (
              <div className="dash-group-list">
                <div className="dash-group-title">{bi('By group', 'বিভাগভিত্তিক', lang)}</div>
                {cls.groups.map((grp) => (
                  <div className="dash-group-row" key={grp.groupName}>
                    <span className="dash-group-name">{groupLabel(grp.groupName)}</span>
                    <span className="dash-group-nums">
                      <b>{fmtNum(grp.counts.total, lang)}</b>
                      {' '}
                      ({fmtNum(grp.counts.boys, lang)}{bi('B', ' ছাত্র', lang)} · {fmtNum(grp.counts.girls, lang)}{bi('G', ' ছাত্রী', lang)}
                      {grp.counts.other > 0 ? ` · ${fmtNum(grp.counts.other, lang)}` : ''})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Link>
        ))}
      </div>
    </section>
  );
}

function AttendanceToday({ stats, loading }: { stats: SchoolStats | null; loading: boolean }) {
  const lang = useLang();
  if (loading) {
    return (
      <section className="panel">
        <div className="panel-head"><h2>{bi('Attendance today', 'আজকের উপস্থিতি', lang)}</h2></div>
        <div className="ring-wrap">
          <div className="ring-box skeleton" />
          <div className="ring-side">
            <div className="skeleton" style={{ height: 16 }} />
            <div className="skeleton" style={{ height: 16 }} />
            <div className="skeleton" style={{ height: 16 }} />
          </div>
        </div>
      </section>
    );
  }
  if (!stats) return null;

  const marked = stats.markedToday ?? 0;
  const present = stats.presentToday ?? 0;
  const absent = Math.max(0, marked - present);
  const percent = percentOf(present, marked);
  // Unmarked is the rest of the roll — known only when the student count came
  // back, and never counted as absent.
  const unmarked = stats.students === null ? null : Math.max(0, stats.students - marked);

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{bi('Attendance today', 'আজকের উপস্থিতি', lang)}</h2>
        <Link className="panel-link" to="/attendance">{bi('Register →', 'হাজিরা খাতা →', lang)}</Link>
      </div>

      {!stats.takenToday && marked === 0 ? (
        <div className="callout">
          <span>
            {bi('Not taken yet today. ', 'আজ এখনো হাজিরা নেওয়া হয়নি। ', lang)}
            <Link to="/scan">{bi('Scan cards', 'কার্ড স্ক্যান করুন', lang)}</Link>
            {bi(' or ', ' অথবা ', lang)}
            <Link to="/attendance">{bi('mark the register', 'হাজিরা খাতায় উপস্থিতি নিন', lang)}</Link>
            {bi('.', '।', lang)}
          </span>
        </div>
      ) : (
        <div className="ring-wrap">
          <Ring percent={percent} />
          <div className="ring-side">
            <div className="legend"><i className="dot-p" />{tr('Present', lang)}<b>{fmtNum(present, lang)}</b></div>
            <div className="legend"><i className="dot-a" />{tr('Absent', lang)}<b>{fmtNum(absent, lang)}</b></div>
            {unmarked !== null && (
              <div className="legend">
                <i className="dot-u" />{bi('Not marked', 'হাজিরা বাকি', lang)}<b>{fmtNum(unmarked, lang)}</b>
              </div>
            )}
            {unmarked !== null && unmarked > 0 && (
              <p className="panel-note">
                {bi(
                  `${unmarked} student${unmarked === 1 ? '' : 's'} still to mark — `,
                  `আরও ${fmtNum(unmarked, lang)} জন শিক্ষার্থীর হাজিরা বাকি — `,
                  lang,
                )}
                <Link to="/attendance">{bi('finish the register', 'হাজিরা শেষ করুন', lang)}</Link>
                {bi('.', '।', lang)}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

/** A donut. 0% draws nothing, and "no marks at all" draws no figure either. */
function Ring({ percent }: { percent: number | null }) {
  const lang = useLang();
  const R = 52;
  const C = 2 * Math.PI * R;
  const shown = percent ?? 0;
  const poor = percent !== null && percent < 75;

  return (
    <div className="ring-box">
      <svg className="ring" viewBox="0 0 128 128" role="img"
           aria-label={percent === null
             ? bi('Nothing marked yet', 'এখনো হাজিরা নেওয়া হয়নি', lang)
             : bi(`${percent} percent present`, `${fmtNum(percent, lang)} শতাংশ উপস্থিত`, lang)}>
        <circle className="ring-track" cx="64" cy="64" r={R} />
        <circle className={`ring-value${poor ? ' poor' : ''}`} cx="64" cy="64" r={R}
                strokeDasharray={`${(C * shown) / 100} ${C}`} />
      </svg>
      <div className="ring-mid">
        <div style={{ textAlign: 'center' }}>
          <div className={`ring-pct${poor ? ' poor' : ' good'}`}>
            {percent === null ? '—' : `${fmtNum(percent, lang)}%`}
          </div>
          <div className="ring-cap">{bi('present', 'উপস্থিত', lang)}</div>
        </div>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------------
   the last seven days
   -------------------------------------------------------------------------- */

function Trend({ days, today, loading }: { days: TrendDay[] | null; today: string; loading: boolean }) {
  const lang = useLang();
  if (loading) {
    return (
      <section className="panel">
        <div className="panel-head"><h2>{bi('Last seven days', 'গত সাত দিন', lang)}</h2></div>
        <div className="skeleton" style={{ height: 132 }} />
      </section>
    );
  }
  if (!days) return null;

  const { average, taken, working, missed } = trendSummary(days);

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{bi('Last seven days', 'গত সাত দিন', lang)}</h2>
        <Link className="panel-link" to="/attendance/low">{bi('Low attendance →', 'কম উপস্থিতি →', lang)}</Link>
      </div>

      <div className="bars">
        {days.map((d) => {
          const label = d.date.slice(8);
          const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][
            new Date(Date.UTC(+d.date.slice(0, 4), +d.date.slice(5, 7) - 1, +label)).getUTCDay()];
          const kind = d.kind === 'holiday' ? 'holiday'
            : d.kind === 'weekend' ? 'off'
              : d.marked === 0 ? 'none' : '';
          const taken = d.marked > 0
            ? bi(
                `${d.present} present of ${d.marked} marked`,
                `${fmtNum(d.marked, lang)} জনের হাজিরার মধ্যে ${fmtNum(d.present, lang)} জন উপস্থিত`,
                lang,
              )
            : bi('nothing marked', 'হাজিরা নেওয়া হয়নি', lang);
          const kindLabel = d.kind === 'holiday'
            ? bi('holiday', 'ছুটির দিন', lang)
            : d.kind === 'weekend'
              ? bi('weekend', 'সাপ্তাহিক ছুটি', lang)
              : d.kind;
          const title = d.kind !== 'working'
            ? `${fmtNum(d.date, lang)} — ${kindLabel}${d.marked > 0 ? `, ${taken}` : ''}`
            : `${fmtNum(d.date, lang)} — ${taken}`;
          return (
            <div className="bar-col" key={d.date} title={title}>
              {/* a weekend or holiday draws no bar, so a figure floating above
                  one would be a percentage of nothing visible */}
              {d.kind === 'working' && d.percent !== null && <span className="bar-pct">{fmtNum(d.percent, lang)}%</span>}
              <div className={`bar ${kind}${d.date === today && !kind ? ' today' : ''}`}
                   style={d.percent !== null ? { height: `${Math.max(4, d.percent)}%` } : undefined} />
              <span className="bar-cap"><b>{trDay(weekday, lang)}</b>{fmtNum(label, lang)}</span>
            </div>
          );
        })}
      </div>

      <p className="panel-note" style={{ marginTop: 12 }}>
        {average === null
          ? bi(
              'Nothing has been marked in the last seven days.',
              'গত সাত দিনে কোনো হাজিরা নেওয়া হয়নি।',
              lang,
            )
          : <>
              <strong className={average >= 75 ? 'good' : 'poor'}>
                {bi(`${average}% present`, `${fmtNum(average, lang)}% উপস্থিত`, lang)}
              </strong>
              {bi(
                ` across ${taken} of ${working} working day${working === 1 ? '' : 's'}`,
                ` — ${fmtNum(working, lang)}টি কার্যদিবসের মধ্যে ${fmtNum(taken, lang)} দিনের হিসাব`,
                lang,
              )}
              {missed.length > 0 && (
                <>
                  {bi(
                    ` · nothing marked on ${missed.map((d) => d.slice(8)).join(', ')}`,
                    ` · ${missed.map((d) => fmtNum(d.slice(8), lang)).join(', ')} তারিখে হাজিরা নেওয়া হয়নি`,
                    lang,
                  )}
                </>
              )}
            </>}
      </p>
    </section>
  );
}

/* --------------------------------------------------------------------------
   money
   -------------------------------------------------------------------------- */

function Money({ cash }: { cash: MoneySnapshot }) {
  const lang = useLang();
  const bar = (n: number, of: number) => `${of <= 0 ? 0 : Math.round((n / of) * 100)}%`;
  const scale = Math.max(cash.collectedMonth, cash.spentMonth ?? 0);

  return (
    <div className="dash-grid two">
      <section className="panel">
        <div className="panel-head">
          <h2>{localizeDateText(longMonth(cash.month), lang)}</h2>
          <Link className="panel-link" to="/reports/income-expense">{bi('Full report →', 'পূর্ণ প্রতিবেদন →', lang)}</Link>
        </div>

        <div className="list">
          <div className="list-row">
            <div style={{ flex: 1 }}>
              <div className="list-main">{tr('Collected', lang)}</div>
              <div style={{ height: 8, borderRadius: 4, background: 'var(--line-soft)', marginTop: 6 }}>
                <div style={{ height: 8, borderRadius: 4, background: 'var(--accent)', width: bar(cash.collectedMonth, scale) }} />
              </div>
            </div>
            <div className="amount good">{fmtNum(money(cash.collectedMonth), lang)}</div>
          </div>

          {cash.spentMonth !== null && (
            <div className="list-row">
              <div style={{ flex: 1 }}>
                <div className="list-main">{bi('Spent', 'ব্যয়', lang)}</div>
                <div style={{ height: 8, borderRadius: 4, background: 'var(--line-soft)', marginTop: 6 }}>
                  <div style={{ height: 8, borderRadius: 4, background: 'var(--warn)', width: bar(cash.spentMonth, scale) }} />
                </div>
              </div>
              <div className="amount" style={{ color: 'var(--warn)' }}>{fmtNum(money(cash.spentMonth), lang)}</div>
            </div>
          )}

          {cash.net !== null && (
            <div className="list-row">
              <div className="list-main">
                {bi('Net', 'নিট', lang)}
                <div className="list-sub">
                  {bi(
                    'collected, not charged — dues are not income',
                    'আদায়কৃত টাকার হিসাব, ধার্য টাকার নয় — বকেয়া আয় নয়',
                    lang,
                  )}
                </div>
              </div>
              <div className={`amount ${cash.net >= 0 ? 'good' : 'poor'}`}>{fmtNum(money(cash.net), lang)}</div>
            </div>
          )}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>{bi('Latest receipts', 'সাম্প্রতিক রসিদ', lang)}</h2>
          <Link className="panel-link" to="/fees/receipts">{bi('All →', 'সব →', lang)}</Link>
        </div>
        {cash.latest.length === 0 && (
          <p className="panel-note">
            {bi('No fees collected this month yet.', 'এই মাসে এখনো কোনো ফি আদায় হয়নি।', lang)}
          </p>
        )}
        <div className="list">
          {cash.latest.map((p) => (
            <div className="list-row" key={p.receiptNo}>
              <div>
                <div className="list-main">
                  <Link to={`/fees/receipts/${p.receiptNo}`}>{studentDisplayName(p.studentName, lang)}</Link>
                </div>
                <div className="list-sub">{trClassLabel(p.classLabel, lang)} · {tr('Roll', lang)} {fmtNum(p.rollNo, lang)} · {fmtNum(p.paymentDate, lang)}</div>
              </div>
              <div className="amount">{fmtNum(money(p.totalAmount), lang)}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

/* --------------------------------------------------------------------------
   small pieces
   -------------------------------------------------------------------------- */

function Stat({ label, value, display, icon, foot, to, tone, loading }: {
  label: string;
  value: number | null;
  display?: string | null;
  icon: ReactNode;
  foot?: string;
  to?: string;
  tone?: 'blue' | 'amber';
  loading?: boolean;
}) {
  const lang = useLang();
  if (!loading && value === null) return null;   // denied or absent: no tile at all

  const body = (
    <>
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        <span className={`stat-ico${tone ? ` ${tone}` : ''}`} aria-hidden="true">{icon}</span>
      </div>
      <div className={`stat-value${loading ? ' skeleton' : ''}`}>
        {loading ? fmtNum('000', lang) : display ?? (value === null ? value : fmtNum(value, lang))}
      </div>
      {foot && <div className="stat-foot">{foot}</div>}
    </>
  );

  return to && !loading
    ? <Link className="stat" to={to}>{body}</Link>
    : <div className="stat">{body}</div>;
}

function Action({ to, label, icon }: { to: string; label: string; icon: ReactNode }) {
  return (
    <Link className="action" to={to}>
      <i aria-hidden="true">{icon}</i>{label}
    </Link>
  );
}

/** "Matkhola ML High School" → "MM". Two letters fit the square; three crowd it. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w));
  if (words.length === 0) return 'S';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

/* --------------------------------------------------------------------------
   icons — drawn here rather than pulled from a package, so the app ships one
   bundle and works with no network at all
   -------------------------------------------------------------------------- */

const svg = {
  width: 17, height: 17, viewBox: '0 0 24 24', fill: 'none',
  stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const, 'aria-hidden': true,
};

const IconStudents = () => (
  <svg {...svg}><path d="M12 3 2 8l10 5 10-5-10-5Z" /><path d="M6 10.5V17c0 1.7 2.7 3 6 3s6-1.3 6-3v-6.5" /></svg>
);
const IconStaff = () => (
  <svg {...svg}><circle cx="12" cy="8" r="3.4" /><path d="M4.5 20c0-3.6 3.4-5.6 7.5-5.6s7.5 2 7.5 5.6" /></svg>
);
const IconClasses = () => (
  <svg {...svg}><rect x="3" y="4" width="18" height="14" rx="2" /><path d="M8 20h8M7 9h7M7 13h4" /></svg>
);
const IconMoney = () => (
  <svg {...svg}><rect x="2.5" y="6" width="19" height="12" rx="2.5" /><circle cx="12" cy="12" r="2.6" /><path d="M6 12h.01M18 12h.01" /></svg>
);
const IconCheck = () => (
  <svg {...svg}><path d="M20 6 9 17l-5-5" /></svg>
);
const IconScan = () => (
  <svg {...svg}><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" /><path d="M4 12h16" /></svg>
);
const IconSheet = () => (
  <svg {...svg}><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></svg>
);
const IconDues = () => (
  <svg {...svg}><path d="M12 3v18M12 3 7 8M12 3l5 5" /><path d="M5 21h14" /></svg>
);
const IconMarks = () => (
  <svg {...svg}><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4 11.5-11.5Z" /></svg>
);
const IconResults = () => (
  <svg {...svg}><path d="M5 20V10M12 20V4M19 20v-6" /></svg>
);
const IconCert = () => (
  <svg {...svg}><circle cx="12" cy="10" r="5.2" /><path d="M9 14.6 8 21l4-2 4 2-1-6.4" /></svg>
);
const IconPayroll = () => (
  <svg {...svg}><rect x="3.5" y="4" width="17" height="16" rx="2" /><path d="M8 9h8M8 13h5M8 17h3" /></svg>
);
const IconSetup = () => (
  <svg {...svg}><circle cx="12" cy="12" r="3" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.2 5.2l2.1 2.1M16.7 16.7l2.1 2.1M18.8 5.2l-2.1 2.1M7.3 16.7l-2.1 2.1" /></svg>
);
