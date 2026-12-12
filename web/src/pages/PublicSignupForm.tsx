import { useMemo, useState } from 'react';
import {
  askToJoin,
  batchesOf,
  daysInWords,
  faultInSignup,
  normalisePhone,
  SIGNUP_NOTE_MAX,
  type Batch,
  type Course,
} from '../data/publiccourses';

/**
 * The form a student fills in to ask for a place.
 *
 * The only thing on this page that WRITES. See the long note at the top of
 * firebase/firestore.rules above courseSignups for what keeps an open
 * endpoint honest; what matters here is that every limit this form enforces
 * is enforced again by the database, so a refusal is never a surprise and a
 * bypass is never a hole.
 *
 * It asks for a mobile number and not an email address as the required
 * contact, because that is how a coaching centre actually reaches a student
 * here -- and because the number doubles as the document's address, which is
 * what caps one request per course per person.
 */
export default function PublicSignupForm({
  courses, batches, courseId, onCourseChange,
}: {
  courses: Course[];
  batches: Batch[];
  /** Chosen by the course card above, so the form arrives already filled in. */
  courseId: string;
  onCourseChange: (courseId: string) => void;
}) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [batchId, setBatchId] = useState('');
  const [grade, setGrade] = useState('');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState('');
  const [sent, setSent] = useState('');

  const open = useMemo(() => courses.filter((c) => c.open), [courses]);
  // Batches of the chosen course only. A batch belonging to another course
  // would be a choice the school cannot honour.
  const mine = useMemo(
    () => batchesOf(batches, courseId).filter((b) => b.open),
    [batches, courseId],
  );

  function chooseCourse(id: string) {
    onCourseChange(id);
    setBatchId('');   // last course's batch cannot apply to this one
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setProblem('');
    const fault = faultInSignup({ name, phone, email, courseId, note });
    if (fault) { setProblem(fault); return; }
    setSending(true);
    try {
      await askToJoin({ name, phone, email, courseId, batchId, grade, note });
      setSent(normalisePhone(phone));
    } catch {
      // The rules refuse a second request for the same number and course,
      // and this page cannot read the collection back to tell that apart
      // from any other denial -- so it says both plainly rather than
      // guessing at one. See courseSignups in firestore.rules.
      setProblem(
        'That could not be sent. We may already have a request from this '
        + 'number for this course — if you have not heard from us, please call '
        + 'the academy.',
      );
    } finally {
      setSending(false);
    }
  }

  if (!open.length) return null;

  if (sent) {
    return (
      <section className="pub-card" id="signup" aria-labelledby="pub-signup-done">
        <h2 className="pub-h2" id="pub-signup-done">Request sent</h2>
        <p className="pub-signup-done">
          Thank you — we have your request. Somebody from the academy will call
          you on <strong>{sent}</strong>.
        </p>
        <p className="pub-quiet">
          Nothing is booked yet. Your place is confirmed when the academy
          speaks to you.
        </p>
      </section>
    );
  }

  return (
    <section className="pub-card" id="signup" aria-labelledby="pub-signup">
      <h2 className="pub-h2" id="pub-signup">Sign up for a course</h2>
      <p className="pub-quiet pub-signup-intro">
        Leave your name and mobile number and the academy will call you. You do
        not need an account.
      </p>

      <form onSubmit={submit} noValidate>
        <div className="pub-form-grid">
          <div>
            <label htmlFor="su-name">Your name</label>
            <input
              id="su-name" value={name} maxLength={80} autoComplete="name"
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="su-phone">Mobile number</label>
            <input
              id="su-phone" value={phone} inputMode="tel" autoComplete="tel"
              placeholder="01712345678"
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="su-course">Course</label>
            <select
              id="su-course" value={courseId}
              onChange={(e) => chooseCourse(e.target.value)}
            >
              <option value="">Choose…</option>
              {open.map((c) => (
                <option value={c.courseId} key={c.courseId}>{c.title}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="su-batch">Batch you would prefer</label>
            <select
              id="su-batch" value={batchId} disabled={!mine.length}
              onChange={(e) => setBatchId(e.target.value)}
            >
              <option value="">
                {mine.length ? 'No preference' : 'Choose a course first'}
              </option>
              {mine.map((b) => (
                <option value={b.batchId} key={b.batchId}>
                  {[b.name, daysInWords(b.days), b.time].filter(Boolean).join(' · ')}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="su-grade">Class or year <span className="pub-opt">optional</span></label>
            <input
              id="su-grade" value={grade} maxLength={40} placeholder="Grade 9"
              onChange={(e) => setGrade(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="su-email">Email <span className="pub-opt">optional</span></label>
            <input
              id="su-email" value={email} type="email" maxLength={120}
              autoComplete="email"
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        </div>

        <label htmlFor="su-note">
          Anything we should know <span className="pub-opt">optional</span>
        </label>
        <textarea
          id="su-note" value={note} rows={3} maxLength={SIGNUP_NOTE_MAX}
          onChange={(e) => setNote(e.target.value)}
        />

        {/* aria-live so a reader hears the refusal without hunting for it. */}
        <p className="pub-form-problem" role="status" aria-live="polite">
          {problem ? <span className="pub-bad">{problem}</span> : null}
        </p>

        <button type="submit" disabled={sending} className="pub-form-send">
          {sending ? 'Sending…' : 'Send my request'}
        </button>

        <p className="pub-quiet pub-signup-privacy">
          Your name and number go to the academy so it can call you about this
          course. They are not shown on this page and nobody else can read them.
        </p>
      </form>
    </section>
  );
}
