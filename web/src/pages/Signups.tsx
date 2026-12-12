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

/** New first; the rest in the order above, then by name. */
const RANK: Record<SignupStatus, number> = {
  NEW: 0, CONTACTED: 1, ENROLLED: 2, DECLINED: 3,
};

export default function Signups() {
  const { access } = useAuth();
  const isAdmin = access.kind === 'staff' && access.role === 'ADMIN';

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
    reload().catch(() => setProblem('The requests could not be loaded.'));
  }, []);

  async function run(what: string, job: () => Promise<void>) {
    setBusy(true); setProblem('');
    try {
      await job();
      await reload();
    } catch {
      setProblem(`${what} was refused.`);
    } finally {
      setBusy(false);
    }
  }

  const courseName = (id: string) =>
    courses.find((c) => c.courseId === id)?.title ?? 'a course since removed';

  const batchName = (id: string) => {
    if (!id) return '';
    const b = batches.find((x) => x.batchId === id);
    if (!b) return 'a batch since removed';
    return [b.name, daysInWords(b.days), b.time].filter(Boolean).join(' · ');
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
        <h1>Course signups</h1>
        <p style={muted}>
          People who asked for a place from the <Link to="/p">public page</Link>.
          They have no account — this is a list of names and numbers to ring.
          What they can choose from is set in <Link to="/courses">courses</Link>.
        </p>
        {problem ? <p className="bad">{problem}</p> : null}
        <p style={{ marginTop: 10 }}>
          <strong>{rows.length}</strong> request{rows.length === 1 ? '' : 's'}
          {newCount ? <> · <strong>{newCount}</strong> nobody has called yet</> : null}
        </p>
        <label>Show
          <select style={{ width: '100%', marginBottom: 0 }} value={show}
            onChange={(e) => setShow(e.target.value as SignupStatus | 'ALL')}>
            <option value="ALL">Everything</option>
            {STATUSES.map((s) => (
              <option value={s.value} key={s.value}>{SHORT[s.value]}</option>
            ))}
          </select></label>
      </div>

      <div className="card">
        {!shown.length ? (
          <p style={muted}>
            {rows.length
              ? 'Nothing under that heading.'
              : 'No requests yet. They arrive here the moment somebody sends the form.'}
          </p>
        ) : null}

        {shown.map((s) => (
          <div key={s.signupId} style={row}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'baseline' }}>
              <strong style={{ fontSize: 16 }}>{s.name}</strong>
              {s.grade ? <span style={muted}>{s.grade}</span> : null}
              <span style={{ marginLeft: 'auto' }}>
                <a href={`tel:${s.phone}`} style={{ fontWeight: 600 }}>{s.phone}</a>
              </span>
            </div>

            <div style={{ ...muted, fontSize: 13.5, marginTop: 3 }}>
              {courseName(s.courseId)}
              {s.batchId ? <> · wants {batchName(s.batchId)}</> : <> · no batch preference</>}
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
                onChange={(e) => run('Changing the status',
                  () => setSignupStatus(s.signupId, e.target.value as SignupStatus))}>
                {STATUSES.map((o) => (
                  <option value={o.value} key={o.value}>{o.label}</option>
                ))}
              </select>
              {isAdmin ? (
                <button className="ghost" disabled={busy}
                  onClick={() => {
                    if (!window.confirm(
                      `Delete the request from ${s.name}? They would be able to send a new one.`,
                    )) return;
                    run('Deleting the request', () => deleteSignup(s.signupId));
                  }}>
                  Delete
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
