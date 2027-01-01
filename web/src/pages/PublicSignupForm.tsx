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
import { bi, fmtNum, trDay, useLang } from '../i18n';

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
  const lang = useLang();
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
        bi(
          'That could not be sent. We may already have a request from this '
          + 'number for this course — if you have not heard from us, please call '
          + 'the academy.',
          'আবেদনটি পাঠানো যায়নি। এই নম্বর থেকে এই কোর্সের জন্য হয়তো আগেই একটি '
          + 'আবেদন এসেছে — আমাদের কাছ থেকে কোনো খবর না পেলে অনুগ্রহ করে '
          + 'একাডেমিতে ফোন করুন।',
          lang,
        ),
      );
    } finally {
      setSending(false);
    }
  }

  if (!open.length) return null;

  if (sent) {
    return (
      <section className="pub-card" id="signup" aria-labelledby="pub-signup-done">
        <h2 className="pub-h2" id="pub-signup-done">{bi('Request sent', 'আবেদন পাঠানো হয়েছে', lang)}</h2>
        <p className="pub-signup-done">
          {bi('Thank you — we have your request. Somebody from the academy will call you on', 'ধন্যবাদ — আপনার আবেদন আমরা পেয়েছি। একাডেমি থেকে কেউ আপনাকে ফোন করবেন', lang)}{' '}
          <strong>{fmtNum(sent, lang)}</strong>{bi('.', ' নম্বরে।', lang)}
        </p>
        <p className="pub-quiet">
          {bi('Nothing is booked yet. Your place is confirmed when the academy speaks to you.', 'এখনো কিছু নিশ্চিত হয়নি। একাডেমি আপনার সঙ্গে কথা বললেই আপনার আসন নিশ্চিত হবে।', lang)}
        </p>
      </section>
    );
  }

  return (
    <section className="pub-card" id="signup" aria-labelledby="pub-signup">
      <h2 className="pub-h2" id="pub-signup">{bi('Sign up for a course', 'কোর্সে ভর্তির আবেদন', lang)}</h2>
      <p className="pub-quiet pub-signup-intro">
        {bi('Leave your name and mobile number and the academy will call you. You do not need an account.', 'আপনার নাম ও মোবাইল নম্বর দিয়ে যান, একাডেমি আপনাকে ফোন করবে। কোনো অ্যাকাউন্টের প্রয়োজন নেই।', lang)}
      </p>

      <form onSubmit={submit} noValidate>
        <div className="pub-form-grid">
          <div>
            <label htmlFor="su-name">{bi('Your name', 'আপনার নাম', lang)}</label>
            <input
              id="su-name" value={name} maxLength={80} autoComplete="name"
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="su-phone">{bi('Mobile number', 'মোবাইল নম্বর', lang)}</label>
            <input
              id="su-phone" value={phone} inputMode="tel" autoComplete="tel"
              placeholder={fmtNum('01712345678', lang)}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="su-course">{bi('Course', 'কোর্স', lang)}</label>
            <select
              id="su-course" value={courseId}
              onChange={(e) => chooseCourse(e.target.value)}
            >
              <option value="">{bi('Choose…', 'বেছে নিন…', lang)}</option>
              {open.map((c) => (
                <option value={c.courseId} key={c.courseId}>{lang === 'bn' && c.titleBn ? c.titleBn : c.title}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="su-batch">{bi('Batch you would prefer', 'পছন্দের ব্যাচ', lang)}</label>
            <select
              id="su-batch" value={batchId} disabled={!mine.length}
              onChange={(e) => setBatchId(e.target.value)}
            >
              <option value="">
                {mine.length ? bi('No preference', 'কোনো পছন্দ নেই', lang) : bi('Choose a course first', 'আগে একটি কোর্স বেছে নিন', lang)}
              </option>
              {mine.map((b) => (
                <option value={b.batchId} key={b.batchId}>
                  {[b.name, bi(daysInWords(b.days), b.days.map((d) => trDay(d, lang)).join(', '), lang), b.time ? fmtNum(b.time.replace(/\bam\b/gi, 'এএম').replace(/\bpm\b/gi, 'পিএম'), lang) : ''].filter(Boolean).join(' · ')}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="su-grade">{bi('Class or year', 'শ্রেণি বা বর্ষ', lang)} <span className="pub-opt">{bi('optional', 'ঐচ্ছিক', lang)}</span></label>
            <input
              id="su-grade" value={grade} maxLength={40} placeholder={bi('Grade 9', '৯ম শ্রেণি', lang)}
              onChange={(e) => setGrade(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="su-email">{bi('Email', 'ইমেইল', lang)} <span className="pub-opt">{bi('optional', 'ঐচ্ছিক', lang)}</span></label>
            <input
              id="su-email" value={email} type="email" maxLength={120}
              autoComplete="email"
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        </div>

        <label htmlFor="su-note">
          {bi('Anything we should know', 'আমাদের জানার মতো কিছু থাকলে', lang)} <span className="pub-opt">{bi('optional', 'ঐচ্ছিক', lang)}</span>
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
          {sending ? bi('Sending…', 'পাঠানো হচ্ছে…', lang) : bi('Send my request', 'আমার আবেদন পাঠান', lang)}
        </button>

        <p className="pub-quiet pub-signup-privacy">
          {bi('Your name and number go to the academy so it can call you about this course. They are not shown on this page and nobody else can read them.', 'আপনার নাম ও নম্বর একাডেমির কাছে যাবে, যাতে এই কোর্স সম্পর্কে আপনাকে ফোন করা যায়। এগুলো এই পৃষ্ঠায় দেখানো হয় না এবং অন্য কেউ পড়তে পারে না।', lang)}
        </p>
      </form>
    </section>
  );
}
