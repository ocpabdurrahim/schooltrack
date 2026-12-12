import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  DAY_CODES,
  dayShort,
  daysInWords,
  deleteBatch,
  deleteCourse,
  listBatches,
  listCourses,
  saveBatch,
  saveCourse,
  type Batch,
  type Course,
} from '../data/publiccourses';

/**
 * What the public page offers, and when it runs.
 *
 * The courses and the batches are edited on ONE screen rather than two
 * because they are never thought about apart: a batch with no course is
 * meaningless and a course with no batch cannot be joined. The batch form
 * names its course in a dropdown, so the pair can be set up in one sitting.
 *
 * Everything written here is readable by the whole internet the moment it is
 * saved -- see publicCourses in firebase/firestore.rules. There is no
 * "publish" step, and that is deliberate: a draft nobody can see is one more
 * state to explain, and the school is typing a prospectus, not a secret. The
 * control for "not yet" is `open`, which keeps the course on the page and
 * takes the signup button off it.
 */

const blankCourse = (): Course => ({
  courseId: '', title: '', titleBn: '', level: '', duration: '',
  summary: '', topics: [], fee: '', order: 0, open: true,
});

const blankBatch = (courseId = ''): Batch => ({
  batchId: '', courseId, name: '', days: [], time: '',
  startDate: '', seats: 0, order: 0, open: true,
});

export default function Courses() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [course, setCourse] = useState<Course>(blankCourse());
  /**
   * The topics box keeps its OWN text rather than being derived from
   * course.topics on every keystroke. Splitting and rejoining as the user
   * types eats the empty line they just made with Enter, so the box fights
   * back every time somebody starts a new topic. It is split once, on save.
   */
  const [topicsText, setTopicsText] = useState('');
  const [batch, setBatch] = useState<Batch>(blankBatch());
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [said, setSaid] = useState('');

  async function reload() {
    const [c, b] = await Promise.all([listCourses(), listBatches()]);
    setCourses(c); setBatches(b);
  }

  useEffect(() => { reload().catch(() => setProblem('The courses could not be loaded.')); }, []);

  async function run(what: string, job: () => Promise<string | void>) {
    setBusy(true); setProblem(''); setSaid('');
    try {
      const note = await job();
      await reload();
      setSaid(note || `${what} done.`);
    } catch {
      setProblem(`${what} was refused. Only an administrator may change the public page.`);
    } finally {
      setBusy(false);
    }
  }

  function editCourse(c: Course) {
    setCourse(c);
    setTopicsText(c.topics.join('\n'));
  }

  function newCourse() {
    setCourse(blankCourse());
    setTopicsText('');
  }

  const nameOf = (courseId: string) =>
    courses.find((c) => c.courseId === courseId)?.title ?? 'a course that is gone';

  const muted = { color: 'var(--muted)' } as const;
  const field = { width: '100%', marginBottom: 8 } as const;
  const row = { borderTop: '1px solid var(--line)', paddingTop: 10, marginTop: 10 } as const;

  return (
    <div className="wrap">
      <div className="card">
        <h1>Courses</h1>
        <p style={muted}>
          What the academy teaches, and when. Everything here is on the public
          page as soon as it is saved — <Link to="/p">see it</Link>. People ask
          for a place from that page, and the requests arrive
          in <Link to="/signups">course signups</Link>.
        </p>
        {problem ? <p className="bad">{problem}</p> : null}
        {said ? <p style={{ color: 'var(--accent-ink)' }}>{said}</p> : null}
      </div>

      <div className="card">
        <h2>{course.courseId ? 'Edit this course' : 'Add a course'}</h2>

        <label>Course name<input style={field} value={course.title} maxLength={90}
          onChange={(e) => setCourse({ ...course, title: e.target.value })} /></label>

        <label>Course name in Bangla <span style={muted}>optional</span>
          <input style={field} value={course.titleBn} lang="bn"
            onChange={(e) => setCourse({ ...course, titleBn: e.target.value })} /></label>

        <label>Who it is for
          <input style={field} value={course.level} placeholder="Grade 8 to 12"
            onChange={(e) => setCourse({ ...course, level: e.target.value })} /></label>

        <label>How long it runs
          <input style={field} value={course.duration} placeholder="4 months"
            onChange={(e) => setCourse({ ...course, duration: e.target.value })} /></label>

        <label>Fee <span style={muted}>optional — leave blank to talk about it on the phone</span>
          <input style={field} value={course.fee} placeholder="1,200 a month"
            onChange={(e) => setCourse({ ...course, fee: e.target.value })} /></label>

        <label>In a sentence or two
          <textarea style={{ ...field, minHeight: 70 }} value={course.summary} maxLength={400}
            onChange={(e) => setCourse({ ...course, summary: e.target.value })} /></label>

        <label>What is covered — <span style={muted}>one topic a line</span>
          <textarea style={{ ...field, minHeight: 140 }} value={topicsText}
            onChange={(e) => setTopicsText(e.target.value)} /></label>

        <label>Where it sits in the list
          <input style={field} type="number" min={0} value={course.order}
            onChange={(e) => setCourse({ ...course, order: Number(e.target.value) })} /></label>

        <label style={{ display: 'block', marginBottom: 8 }}>
          <input type="checkbox" checked={course.open}
            onChange={(e) => setCourse({ ...course, open: e.target.checked })} />
          {' '}Taking students
          <span style={{ ...muted, fontSize: 13, display: 'block', marginLeft: 22 }}>
            Unticked, the course still shows on the page but cannot be signed up for.
          </span>
        </label>

        <button disabled={busy || !course.title.trim()}
          onClick={() => run('Saving the course', async () => {
            await saveCourse({
              ...course,
              topics: topicsText.split('\n').map((t) => t.trim()).filter(Boolean),
            });
            newCourse();
            return 'The course is on the page.';
          })}>
          {course.courseId ? 'Save the changes' : 'Add this course'}
        </button>
        {course.courseId ? (
          <button className="ghost" style={{ marginLeft: 8 }} onClick={newCourse}>
            New course instead
          </button>
        ) : null}

        {courses.map((c) => (
          <div key={c.courseId} style={row}>
            <strong>{c.title}</strong>
            {!c.open ? <span style={muted}> · not taking students</span> : null}
            <div style={{ ...muted, fontSize: 13 }}>
              {[c.level, c.duration, `${c.topics.length} topics`].filter(Boolean).join(' · ')}
            </div>
            <button style={{ marginTop: 6 }} onClick={() => editCourse(c)}>Edit</button>
            <button className="ghost" style={{ marginTop: 6, marginLeft: 8 }} disabled={busy}
              onClick={() => {
                const mine = batches.filter((b) => b.courseId === c.courseId).length;
                const also = mine ? ` Its ${mine} batch${mine > 1 ? 'es' : ''} will be left behind.` : '';
                if (!window.confirm(`Take "${c.title}" off the public page?${also}`)) return;
                run('Removing the course', () => deleteCourse(c.courseId));
              }}>
              Remove
            </button>
          </div>
        ))}
        {!courses.length ? (
          <p style={{ ...muted, ...row }}>
            No courses yet. The public page shows no course section until there is one.
          </p>
        ) : null}
      </div>

      <div className="card">
        <h2>{batch.batchId ? 'Edit this batch' : 'Add a batch'}</h2>
        {!courses.length ? (
          <p style={muted}>Add a course first — a batch belongs to one.</p>
        ) : (
          <>
            <label>Course
              <select style={field} value={batch.courseId}
                onChange={(e) => setBatch({ ...batch, courseId: e.target.value })}>
                <option value="">Choose…</option>
                {courses.map((c) => (
                  <option value={c.courseId} key={c.courseId}>{c.title}</option>
                ))}
              </select></label>

            <label>What it is called
              <input style={field} value={batch.name} maxLength={90} placeholder="Morning batch"
                onChange={(e) => setBatch({ ...batch, name: e.target.value })} /></label>

            <div style={{ marginBottom: 8 }}>
              <span style={{ fontSize: 13, color: 'var(--muted)' }}>Days it sits</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 4 }}>
                {DAY_CODES.map((d) => (
                  <label key={d} style={{ margin: 0, color: 'var(--ink)' }}>
                    <input type="checkbox" checked={batch.days.includes(d)}
                      onChange={(e) => setBatch({
                        ...batch,
                        days: e.target.checked
                          ? [...batch.days, d]
                          : batch.days.filter((x) => x !== d),
                      })} />
                    {' '}{dayShort(d)}
                  </label>
                ))}
              </div>
            </div>

            <label>Time
              <input style={field} value={batch.time} placeholder="7:00 am - 8:30 am"
                onChange={(e) => setBatch({ ...batch, time: e.target.value })} /></label>

            <label>Starts <span style={muted}>leave blank if it runs rolling</span>
              <input style={field} type="date" value={batch.startDate}
                onChange={(e) => setBatch({ ...batch, startDate: e.target.value })} /></label>

            <label>Seats <span style={muted}>0 to say nothing about it</span>
              <input style={field} type="number" min={0} value={batch.seats}
                onChange={(e) => setBatch({ ...batch, seats: Number(e.target.value) })} /></label>

            <label>Where it sits in the list
              <input style={field} type="number" min={0} value={batch.order}
                onChange={(e) => setBatch({ ...batch, order: Number(e.target.value) })} /></label>

            <label style={{ display: 'block', marginBottom: 8 }}>
              <input type="checkbox" checked={batch.open}
                onChange={(e) => setBatch({ ...batch, open: e.target.checked })} />
              {' '}Has room
              <span style={{ ...muted, fontSize: 13, display: 'block', marginLeft: 22 }}>
                Unticked, it shows on the page marked full and cannot be chosen on the form.
              </span>
            </label>

            <button disabled={busy || !batch.courseId || !batch.name.trim()}
              onClick={() => run('Saving the batch', async () => {
                await saveBatch(batch);
                setBatch(blankBatch(batch.courseId));
                return 'The batch is on the page.';
              })}>
              {batch.batchId ? 'Save the changes' : 'Add this batch'}
            </button>
            {batch.batchId ? (
              <button className="ghost" style={{ marginLeft: 8 }}
                onClick={() => setBatch(blankBatch(batch.courseId))}>
                New batch instead
              </button>
            ) : null}
          </>
        )}

        {batches.map((b) => (
          <div key={b.batchId} style={row}>
            <strong>{b.name}</strong>
            <span style={muted}> · {nameOf(b.courseId)}</span>
            {!b.open ? <span style={muted}> · full</span> : null}
            <div style={{ ...muted, fontSize: 13 }}>
              {[daysInWords(b.days), b.time].filter(Boolean).join(' · ') || 'no days set'}
            </div>
            <button style={{ marginTop: 6 }} onClick={() => setBatch(b)}>Edit</button>
            <button className="ghost" style={{ marginTop: 6, marginLeft: 8 }} disabled={busy}
              onClick={() => {
                if (!window.confirm(`Take the "${b.name}" batch off the page?`)) return;
                run('Removing the batch', () => deleteBatch(b.batchId));
              }}>
              Remove
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
