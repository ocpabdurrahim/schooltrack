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
 *
 * It is laid out as a landing page -- a hero, one obvious action, then the
 * board -- but with nothing that costs a download: no web font, no photograph,
 * no icon set. On the line this school has, a page that waits on an image is a
 * page that shows nothing, and the one thing a parent came for is a result.
 * See the .pub-* block in styles.css.
 */

/** "4 December 2026" -- the way a notice is dated here, not an ISO string. */
function longDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}

const todayIso = () => new Date().toISOString().slice(0, 10);

/**
 * The date as a noticeboard shows it: the day over the month.
 *
 * Returns null for a date that will not parse, and the caller then leaves the
 * block out rather than printing "NaN" next to a real notice.
 */
function dayMonth(iso: string): { d: string; m: string } | null {
  if (!iso) return null;
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  return {
    d: date.toLocaleDateString(undefined, { day: 'numeric' }),
    m: date.toLocaleDateString(undefined, { month: 'short' }),
  };
}

/** Up to two initials for the mark, so the page has an identity without a logo. */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 'S';
  return words.slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}

function DayBox({ iso, accent }: { iso: string; accent?: boolean }) {
  const dm = dayMonth(iso);
  if (!dm) return <div />;
  return (
    <div className={accent ? 'pub-daybox accent' : 'pub-daybox'} aria-hidden="true">
      <span className="d">{dm.d}</span>
      <span className="m">{dm.m}</span>
    </div>
  );
}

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

  const name = school?.schoolName || 'School noticeboard';
  const nothingYet = !loading && !problem
    && !notices.length && !events.length && !routines.length && !awaited.length;

  // Which column has anything in it. When only one does, the two-column grid
  // would leave half the page empty, so the page falls back to one column.
  const hasMain = notices.length > 0 || routines.length > 0;
  const hasSide = upcoming.length > 0 || past.length > 0;

  const mainCol = (
    <>
      {notices.length ? (
        <section className="pub-card" aria-labelledby="pub-notices">
          <h2 className="pub-h2" id="pub-notices">Notices</h2>
          {notices.map((n) => (
            <article className="pub-item" key={n.noticeId}>
              <DayBox iso={n.date} accent={n.pinned} />
              <div>
                <div className="pub-item-top">
                  <span className="pub-item-title">{n.title}</span>
                  {n.pinned ? <span className="pub-tag">pinned</span> : null}
                </div>
                <div className="pub-item-sub">{longDate(n.date)}</div>
                <div className="pub-item-body">{n.body}</div>
              </div>
            </article>
          ))}
        </section>
      ) : null}

      {routines.map((exam) => (
        <section className="pub-card" key={exam.examId}>
          <h2 className="pub-h2">{exam.examName} {exam.examYear} — routine</h2>
          <div className="pub-table-scroll">
            <table className="pub-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Time</th>
                  <th>Class</th>
                  <th>Subject</th>
                </tr>
              </thead>
              <tbody>
                {[...exam.routine]
                  .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime))
                  .map((r, i) => (
                    <tr key={i}>
                      <td>{longDate(r.date)}</td>
                      <td>{r.startTime}–{r.endTime}</td>
                      <td>{exam.classNames?.[r.classId] ?? r.classId}</td>
                      <td>{r.subjectName}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </>
  );

  const sideCol = (
    <>
      {upcoming.length ? (
        <section className="pub-card" aria-labelledby="pub-upcoming">
          <h2 className="pub-h2" id="pub-upcoming">What is coming up</h2>
          {upcoming.map((e) => (
            <article className="pub-item" key={e.eventId}>
              <DayBox iso={e.date} accent />
              <div>
                <div className="pub-item-title">{e.title}</div>
                <div className="pub-item-sub">
                  {longDate(e.date)}
                  {e.endDate && e.endDate !== e.date ? ` – ${longDate(e.endDate)}` : ''}
                  {e.place ? ` · ${e.place}` : ''}
                </div>
                {e.detail ? <div className="pub-item-body">{e.detail}</div> : null}
              </div>
            </article>
          ))}
        </section>
      ) : null}

      {past.length ? (
        <section className="pub-card" aria-labelledby="pub-earlier">
          <h2 className="pub-h2" id="pub-earlier">Earlier</h2>
          {past.map((e) => (
            <div className="pub-past" key={e.eventId}>
              <span>{e.title}</span>
              <span>{longDate(e.date)}</span>
            </div>
          ))}
        </section>
      ) : null}
    </>
  );

  return (
    <div className="pub">
      <header className="pub-hero">
        <div className="pub-in">
          <div className="pub-bar">
            <div className="pub-mark" aria-hidden="true">{initials(name)}</div>
            <span className="pub-bar-name">Noticeboard</span>
            <span className="pub-bar-right">
              <Link className="pub-btn ghost" to="/login">Sign in</Link>
            </span>
          </div>

          <div className="pub-head">
            <h1>{name}</h1>
            {school?.address ? <p className="pub-addr">{school.address}</p> : null}
            {school?.sessionLabel || school?.eiin ? (
              <div className="pub-chips">
                {school?.sessionLabel ? (
                  <span className="pub-chip">Session {school.sessionLabel}</span>
                ) : null}
                {school?.eiin ? <span className="pub-chip">EIIN {school.eiin}</span> : null}
              </div>
            ) : null}
          </div>

          {canLookUp ? (
            <div className="pub-actions">
              <Link className="pub-btn" to="/p/result">Find my result</Link>
            </div>
          ) : null}
        </div>
      </header>

      <div className="pub-in pub-body">
        {loading ? (
          <div className="pub-card"><p className="pub-quiet">Loading…</p></div>
        ) : null}
        {problem ? (
          <div className="pub-card"><p className="pub-quiet pub-bad">{problem}</p></div>
        ) : null}

        {awaited.length ? (
          <section className="pub-callout" aria-labelledby="pub-due">
            <h2 className="pub-h2" id="pub-due">When results are due</h2>
            {awaited.map((e) => (
              <div className="pub-due" key={e.examId}>
                <strong>{e.examName} {e.examYear}</strong>
                <div className="pub-due-when">{publishDueText(e)}</div>
              </div>
            ))}
            <p className="pub-quiet" style={{ marginTop: 12 }}>
              The results go up here when the school publishes them. Please look
              again on the day.
            </p>
          </section>
        ) : null}

        {nothingYet ? (
          <div className="pub-card">
            <h2 className="pub-h2">Nothing on the board yet</h2>
            <p className="pub-quiet">
              Notices, events and exam routines will appear here as the school
              puts them up.
            </p>
          </div>
        ) : null}

        {hasMain && hasSide ? (
          <div className="pub-grid">
            <main>{mainCol}</main>
            <aside>{sideCol}</aside>
          </div>
        ) : (
          <>{mainCol}{sideCol}</>
        )}
      </div>

      <footer className="pub-foot">
        <div className="pub-in">
          <div className="pub-foot-grid">
            {school?.phone ? (
              <div>
                <div className="pub-foot-lab">Telephone</div>
                <div className="pub-foot-val"><a href={`tel:${school.phone}`}>{school.phone}</a></div>
              </div>
            ) : null}
            {school?.email ? (
              <div>
                <div className="pub-foot-lab">Email</div>
                <div className="pub-foot-val"><a href={`mailto:${school.email}`}>{school.email}</a></div>
              </div>
            ) : null}
            {school?.headTeacher ? (
              <div>
                <div className="pub-foot-lab">Head teacher</div>
                <div className="pub-foot-val">{school.headTeacher}</div>
              </div>
            ) : null}
          </div>
          <div className="pub-foot-end">
            {name}{school?.address ? ` · ${school.address}` : ''}
          </div>
        </div>
      </footer>
    </div>
  );
}
