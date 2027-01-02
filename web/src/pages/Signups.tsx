import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import {
  daysInWords,
  deleteSignup,
  listBatches,
  listCourses,
  listSignups,
  setSignupStatus,
  type Batch,
  type Course,
  type Signup,
  type SignupStatus,
} from '../data/publiccourses';
import { bi, fmtNum, tr, trDay, useLang, type Lang } from '../i18n';
import { isAdminRole } from '../data/roles';

/**
 * People who asked for a place, from the public page.
 *
 * This is the only screen in the app that shows a phone number belonging to
 * somebody who has no account and may never become a student. The rules keep
 * the collection closed to everybody but ADMIN and OFFICE; this screen is
 * where that reach is actually spent, so it is worth being plain that every
 * row here is a stranger's name and number, given for one purpose.
 *
 * The number is a tel: link. On the office's desktop that does nothing much;
 * on the phone somebody is actually holding, it dials -- which is the entire
 * job this screen exists to make easy.
 */

const STATUSES: { value: SignupStatus; label: string }[] = [
  { value: 'NEW', label: 'New — nobody has called yet' },
  { value: 'CONTACTED', label: 'Contacted — we have spoken to them' },
  { value: 'ENROLLED', label: 'Enrolled — they joined' },
  { value: 'DECLINED', label: 'Declined — they are not coming' },
];

const SHORT: Record<SignupStatus, string> = {
  NEW: 'New', CONTACTED: 'Contacted', ENROLLED: 'Enrolled', DECLINED: 'Declined',
};

const SHORT_BN: Record<SignupStatus, string> = {
  NEW: 'নতুন', CONTACTED: 'যোগাযোগ হয়েছে', ENROLLED: 'ভর্তি হয়েছে', DECLINED: 'আসবে না',
};

const LABEL_BN: Record<SignupStatus, string> = {
  NEW: 'নতুন — এখনো কেউ ফোন করেনি',
  CONTACTED: 'যোগাযোগ হয়েছে — কথা হয়েছে',
  ENROLLED: 'ভর্তি হয়েছে — যোগ দিয়েছে',
  DECLINED: 'আসবে না — ভর্তি হবে না',
};

function daysText(days: string[], lang: Lang): string {
  return bi(daysInWords(days), days.map((d) => trDay(d, lang)).join(', '), lang);
}

function timeText(time: string, lang: Lang): string {
  if (lang === 'en') return time;
  return fmtNum(time.replace(/\bam\b/gi, 'এএম').replace(/\bpm\b/gi, 'পিএম'), lang);
}

/** New first; the rest in the order above, then by name. */
const RANK: Record<SignupStatus, number> = {
  NEW: 0, CONTACTED: 1, ENROLLED: 2, DECLINED: 3,
};

export default function Signups() {
  const lang = useLang();
  const { access } = useAuth();
  const isAdmin = access.kind === 'staff' && isAdminRole(access.role);

  const [rows, setRows] = useState<Signup[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [show, setShow] = useState<SignupStatus | 'ALL'>('ALL');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  async function reload() {
    const [s, c, b] = await Promise.all([listSignups(), listCourses(), listBatches()]);
    setRows(s); setCourses(c); setBatches(b);
  }

  useEffect(() => {
    reload().catch(() => setProblem(bi('The requests could not be loaded.', 'আবেদনগুলো লোড করা যায়নি।', lang)));
  }, []);

  async function run(refused: string, job: () => Promise<void>) {
    setBusy(true); setProblem('');
    try {
      await job();
      await reload();
    } catch {
      setProblem(refused);
    } finally {
      setBusy(false);
    }
  }

  const courseName = (id: string) => {
    const c = courses.find((x) => x.courseId === id);
    if (!c) return bi('a course since removed', 'মুছে ফেলা একটি কোর্স', lang);
    return lang === 'bn' && c.titleBn ? c.titleBn : c.title;
  };

  const batchName = (id: string) => {
    if (!id) return '';
    const b = batches.find((x) => x.batchId === id);
    if (!b) return bi('a batch since removed', 'মুছে ফেলা একটি ব্যাচ', lang);
    return [b.name, daysText(b.days, lang), b.time ? timeText(b.time, lang) : ''].filter(Boolean).join(' · ');
  };

  const sorted = useMemo(
    () => [...rows].sort((a, b) => RANK[a.status] - RANK[b.status] || a.name.localeCompare(b.name)),
    [rows],
  );
  const shown = show === 'ALL' ? sorted : sorted.filter((r) => r.status === show);
  const newCount = rows.filter((r) => r.status === 'NEW').length;

  const muted = { color: 'var(--muted)' } as const;
  const row = { borderTop: '1px solid var(--line)', paddingTop: 12, marginTop: 12 } as const;

  return (
    <div className="wrap">
      <div className="card">
        <h1>{tr('Course signups', lang)}</h1>
        {lang === 'bn' ? (
          <p style={muted}>
            <Link to="/p">সর্বজনীন পৃষ্ঠা</Link> থেকে যারা আসনের জন্য আবেদন করেছেন।
            তাঁদের কোনো অ্যাকাউন্ট নেই — এটি ফোন করার জন্য নাম ও নম্বরের তালিকা।
            তাঁরা যা বেছে নিতে পারবেন তা <Link to="/courses">কোর্স</Link> পৃষ্ঠায় নির্ধারিত হয়।
          </p>
        ) : (
          <p style={muted}>
            People who asked for a place from the <Link to="/p">public page</Link>.
            They have no account — this is a list of names and numbers to ring.
            What they can choose from is set in <Link to="/courses">courses</Link>.
          </p>
        )}
        {problem ? <p className="bad">{problem}</p> : null}
        <p style={{ marginTop: 10 }}>
          <strong>{fmtNum(rows.length, lang)}</strong>{' '}
          {bi(`request${rows.length === 1 ? '' : 's'}`, 'টি আবেদন', lang)}
          {newCount ? <> · <strong>{fmtNum(newCount, lang)}</strong> {bi('nobody has called yet', 'জনকে এখনো ফোন করা হয়নি', lang)}</> : null}
        </p>
        <label>{bi('Show', 'দেখান', lang)}
          <select style={{ width: '100%', marginBottom: 0 }} value={show}
            onChange={(e) => setShow(e.target.value as SignupStatus | 'ALL')}>
            <option value="ALL">{bi('Everything', 'সবগুলো', lang)}</option>
            {STATUSES.map((s) => (
              <option value={s.value} key={s.value}>{bi(SHORT[s.value], SHORT_BN[s.value], lang)}</option>
            ))}
          </select></label>
      </div>

      <div className="card">
        {!shown.length ? (
          <p style={muted}>
            {rows.length
              ? bi('Nothing under that heading.', 'এই শিরোনামের অধীনে কিছু নেই।', lang)
              : bi('No requests yet. They arrive here the moment somebody sends the form.', 'এখনো কোনো আবেদন নেই। কেউ ফর্ম পাঠালেই এখানে এসে পৌঁছাবে।', lang)}
          </p>
        ) : null}

        {shown.map((s) => (
          <div key={s.signupId} style={row}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'baseline' }}>
              <strong style={{ fontSize: 16 }}>{s.name}</strong>
              {s.grade ? <span style={muted}>{fmtNum(s.grade, lang)}</span> : null}
              <span style={{ marginLeft: 'auto' }}>
                <a href={`tel:${s.phone}`} style={{ fontWeight: 600 }}>{fmtNum(s.phone, lang)}</a>
              </span>
            </div>

            <div style={{ ...muted, fontSize: 13.5, marginTop: 3 }}>
              {courseName(s.courseId)}
              {s.batchId ? <> · {bi('wants', 'চান', lang)} {batchName(s.batchId)}</> : <> · {bi('no batch preference', 'কোনো ব্যাচ পছন্দ নেই', lang)}</>}
            </div>
            {s.email ? (
              <div style={{ ...muted, fontSize: 13 }}>
                <a href={`mailto:${s.email}`}>{s.email}</a>
              </div>
            ) : null}
            {s.note ? (
              <p style={{ margin: '7px 0 0', whiteSpace: 'pre-wrap', color: 'var(--ink-soft)' }}>
                {s.note}
              </p>
            ) : null}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              <select style={{ flex: '1 1 240px', marginBottom: 0 }} value={s.status} disabled={busy}
                onChange={(e) => run(bi('Changing the status was refused.', 'অবস্থা পরিবর্তন করা যায়নি।', lang),
                  () => setSignupStatus(s.signupId, e.target.value as SignupStatus))}>
                {STATUSES.map((o) => (
                  <option value={o.value} key={o.value}>{bi(o.label, LABEL_BN[o.value], lang)}</option>
                ))}
              </select>
              {isAdmin ? (
                <button className="ghost" disabled={busy}
                  onClick={() => {
                    if (!window.confirm(
                      bi(
                        `Delete the request from ${s.name}? They would be able to send a new one.`,
                        `${s.name}-এর আবেদন মুছে ফেলবেন? তিনি আবার নতুন আবেদন পাঠাতে পারবেন।`,
                        lang,
                      ),
                    )) return;
                    run(bi('Deleting the request was refused.', 'আবেদনটি মোছা যায়নি।', lang), () => deleteSignup(s.signupId));
                  }}>
                  {tr('Delete', lang)}
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
