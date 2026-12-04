import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  listEvents,
  listNotices,
  listPublicExams,
  publishDueText,
  resultAwaited,
  getPublicSchool,
  type Notice,
  type PublicExam,
  type PublicSchool,
  type SchoolEvent,
} from '../data/publicsite';

/**
 * The school's public page: notices, events, exam routines, and the way in to
 * a result.
 *
 * NO SIGN-IN, and no Nav bar either -- it is rendered before the access check
 * in App.tsx, so it paints immediately for someone who has never had an
 * account and never will. A student standing at the gate with a phone is the
 * reader to picture.
 *
 * Everything on it was copied here deliberately by the head teacher. The page
 * cannot reach a student record, a fee or a phone number, because the rules
 * do not let it and the documents do not contain them.
 */

/** "4 December 2026" -- the way a notice is dated here, not an ISO string. */
function longDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}

const todayIso = () => new Date().toISOString().slice(0, 10);

export default function PublicHome() {
  const [school, setSchool] = useState<PublicSchool | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [events, setEvents] = useState<SchoolEvent[]>([]);
  const [exams, setExams] = useState<PublicExam[]>([]);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [s, n, e, x] = await Promise.all([
          getPublicSchool(), listNotices(), listEvents(), listPublicExams(),
        ]);
        if (!live) return;
        setSchool(s); setNotices(n); setEvents(e); setExams(x);
      } catch {
        // One message, not a stack trace: the reader can do nothing about it
        // either way, and this page has no sign-in to blame.
        if (live) setProblem('The noticeboard could not be loaded just now.');
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => { live = false; };
  }, []);

  const today = todayIso();
  const upcoming = events.filter((e) => (e.endDate || e.date) >= today);
  const past = events.filter((e) => (e.endDate || e.date) < today).reverse();
  const routines = exams.filter((e) => e.routineShared && e.routine?.length);
  // Shared is not enough: an unpublished exam answers nothing, so offering
  // the button would walk a parent into an empty page.
  const canLookUp = exams.some((e) => e.resultsShared && e.published === true);
  const awaited = exams
    .filter(resultAwaited)
    .sort((a, b) => (a.publishDate ?? '').localeCompare(b.publishDate ?? ''));

  const muted = { color: 'var(--muted)' } as const;

  return (
    <div className="wrap">
      <div className="card">
        <h1 style={{ marginBottom: 4 }}>{school?.schoolName || 'School noticeboard'}</h1>
        {school?.address ? <div style={muted}>{school.address}</div> : null}
        {school?.sessionLabel ? (
          <div style={{ ...muted, marginTop: 2 }}>Session {school.sessionLabel}</div>
        ) : null}
        {canLookUp ? (
          <p style={{ marginTop: 14, marginBottom: 0 }}>
            <Link to="/p/result">
              <button style={{ width: '100%' }}>Find my result</button>
            </Link>
          </p>
        ) : null}
      </div>

      {loading ? <div className="card">Loading…</div> : null}
      {problem ? <div className="card" style={{ color: 'var(--bad)' }}>{problem}</div> : null}

      {awaited.length ? (
        <div className="card">
          <h2>When results are due</h2>
          {awaited.map((e) => (
            <div key={e.examId} style={{
              borderTop: '1px solid var(--line)', paddingTop: 10, marginTop: 10,
            }}>
              <strong>{e.examName} {e.examYear}</strong>
              <div style={{ marginTop: 2 }}>{publishDueText(e)}</div>
            </div>
          ))}
          <p style={{ ...muted, fontSize: 13, marginBottom: 0, marginTop: 10 }}>
            The results go up here when the school publishes them. Please look
            again on the day.
          </p>
        </div>
      ) : null}

      {!loading && !problem && !notices.length && !events.length && !routines.length && !awaited.length ? (
        <div className="card">
          <h2>Nothing on the board yet</h2>
          <p style={{ ...muted, marginBottom: 0 }}>
            Notices, events and exam routines will appear here as the school
            puts them up.
          </p>
        </div>
      ) : null}

      {notices.length ? (
        <div className="card">
          <h2>Notices</h2>
          {notices.map((n) => (
            <div key={n.noticeId} style={{ borderTop: '1px solid var(--line)', paddingTop: 10, marginTop: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <strong>{n.title}</strong>
                {n.pinned ? <span style={{ ...muted, fontSize: 12 }}>pinned</span> : null}
              </div>
              <div style={{ ...muted, fontSize: 13 }}>{longDate(n.date)}</div>
              {/* whiteSpace keeps the head teacher's own line breaks */}
              <div style={{ whiteSpace: 'pre-wrap', marginTop: 6 }}>{n.body}</div>
            </div>
          ))}
        </div>
      ) : null}

      {upcoming.length ? (
        <div className="card">
          <h2>What is coming up</h2>
          {upcoming.map((e) => (
            <div key={e.eventId} style={{ borderTop: '1px solid var(--line)', paddingTop: 10, marginTop: 10 }}>
              <strong>{e.title}</strong>
              <div style={{ ...muted, fontSize: 13 }}>
                {longDate(e.date)}
                {e.endDate && e.endDate !== e.date ? ` – ${longDate(e.endDate)}` : ''}
                {e.place ? ` · ${e.place}` : ''}
              </div>
              {e.detail ? <div style={{ whiteSpace: 'pre-wrap', marginTop: 6 }}>{e.detail}</div> : null}
            </div>
          ))}
        </div>
      ) : null}

      {routines.map((exam) => (
        <div className="card" key={exam.examId}>
          <h2>{exam.examName} {exam.examYear} — routine</h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ textAlign: 'left', ...muted, fontSize: 12 }}>
                  <th style={{ padding: '6px 4px' }}>Date</th>
                  <th style={{ padding: '6px 4px' }}>Time</th>
                  <th style={{ padding: '6px 4px' }}>Class</th>
                  <th style={{ padding: '6px 4px' }}>Subject</th>
                </tr>
              </thead>
              <tbody>
                {[...exam.routine]
                  .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime))
                  .map((r, i) => (
                    <tr key={i} style={{ borderTop: '1px solid var(--line)' }}>
                      <td style={{ padding: '6px 4px' }}>{longDate(r.date)}</td>
                      <td style={{ padding: '6px 4px' }}>{r.startTime}–{r.endTime}</td>
                      <td style={{ padding: '6px 4px' }}>
                        {exam.classNames?.[r.classId] ?? r.classId}
                      </td>
                      <td style={{ padding: '6px 4px' }}>{r.subjectName}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      {past.length ? (
        <div className="card">
          <h2>Earlier</h2>
          {past.map((e) => (
            <div key={e.eventId} style={{ ...muted, borderTop: '1px solid var(--line)', paddingTop: 8, marginTop: 8 }}>
              {e.title} · {longDate(e.date)}
            </div>
          ))}
        </div>
      ) : null}

      <div className="card">
        <div style={{ ...muted, fontSize: 13 }}>
          {school?.phone ? <div>Telephone: {school.phone}</div> : null}
          {school?.email ? <div>Email: {school.email}</div> : null}
          {school?.headTeacher ? <div>Head teacher: {school.headTeacher}</div> : null}
          <div style={{ marginTop: 10 }}>
            <Link to="/login">Staff and guardians sign in here</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
