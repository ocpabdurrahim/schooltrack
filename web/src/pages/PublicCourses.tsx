import { batchesOf, daysInWords, type Batch, type Course } from '../data/publiccourses';
import { bi, fmtNum, tr, trDay, useLang, type Lang } from '../i18n';

/**
 * The prospectus, as the street sees it.
 *
 * Rendered only when the school has put a course up, so a school that teaches
 * classes rather than courses never sees an empty heading -- the section
 * simply is not there, the same way the carousel and the committee are not.
 *
 * Topics are PILLS rather than a bulleted list. A syllabus reads well as a
 * list when it is six lines and badly when it is twenty, and a coaching
 * centre's topic list is whatever length the subject happens to be. Pills
 * wrap, so a long one costs height instead of a scrollbar, and they scan at
 * a glance -- which is what somebody deciding whether this is their course
 * is actually doing.
 */

/**
 * "2027-01-01" -> "1 January 2027". Blank for a rolling batch.
 *
 * 'en-GB', not undefined. The reader's own locale sounds like the courteous
 * choice and is the wrong one here: on a browser set to en-US the same call
 * returns "January 4, 2027", and a school in Dhaka does not write dates that
 * way whatever the phone in the reader's hand is set to. The date belongs to
 * the school, so the school's form is the one to pin.
 */
function longDate(iso: string, lang: Lang): string {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return fmtNum(iso, lang);
  const month = d.toLocaleDateString('en-GB', { month: 'long' });
  return bi(
    d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
    `${fmtNum(d.getDate(), lang)} ${tr(month, lang)} ${fmtNum(d.getFullYear(), lang)}`,
    lang,
  );
}

/** Admin-typed chip text ("4 months", "Grade 8 to 12", "1,200 a month"):
 *  Bangla digits plus the handful of words such chips are made of. */
function chipText(text: string, lang: Lang): string {
  if (lang === 'en') return text;
  const bn = text
    .replace(/\bGrade\b/gi, 'শ্রেণি')
    .replace(/\bClass\b/gi, 'শ্রেণি')
    .replace(/\bmonths?\b/gi, 'মাস')
    .replace(/\byears?\b/gi, 'বছর')
    .replace(/\bweeks?\b/gi, 'সপ্তাহ')
    .replace(/\bdays?\b/gi, 'দিন')
    .replace(/\ba month\b/gi, 'প্রতি মাসে')
    .replace(/\bper month\b/gi, 'প্রতি মাসে')
    .replace(/\bto\b/gi, 'থেকে');
  return fmtNum(bn, lang);
}

/** Batch time as typed ("7:00 am - 8:30 am"), digits and am/pm in Bangla. */
function timeText(time: string, lang: Lang): string {
  if (lang === 'en') return time;
  return fmtNum(time.replace(/\bam\b/gi, 'এএম').replace(/\bpm\b/gi, 'পিএম'), lang);
}

/**
 * The second line of a batch: when it starts and how many seats are left.
 *
 * Both are optional and either can be missing, so this returns the parts that
 * exist joined by a dot rather than a template with holes in it.
 */
function batchDetail(b: Batch, lang: Lang): string {
  const bits: string[] = [];
  if (b.startDate) {
    bits.push(bi(`Starts ${longDate(b.startDate, lang)}`, `শুরু ${longDate(b.startDate, lang)}`, lang));
  }
  if (b.seats > 0) bits.push(bi(`${b.seats} seats`, `${fmtNum(b.seats, lang)}টি আসন`, lang));
  return bits.join(' · ');
}

function BatchRow({ b }: { b: Batch }) {
  const lang = useLang();
  const days = bi(daysInWords(b.days), b.days.map((d) => trDay(d, lang)).join(', '), lang);
  const when = [days, b.time ? timeText(b.time, lang) : ''].filter(Boolean).join(' · ');
  const detail = batchDetail(b, lang);
  return (
    <div className={b.open ? 'pub-batch' : 'pub-batch closed'}>
      <div className="pub-batch-name">
        {b.name}
        {!b.open ? <span className="pub-batch-full">{bi('full', 'আসন পূর্ণ', lang)}</span> : null}
      </div>
      {when ? <div className="pub-batch-when">{when}</div> : null}
      {detail ? <div className="pub-batch-detail">{detail}</div> : null}
    </div>
  );
}

function CourseCard({
  c, batches, onSignUp,
}: {
  c: Course;
  batches: Batch[];
  onSignUp: (courseId: string) => void;
}) {
  const lang = useLang();
  const mine = batchesOf(batches, c.courseId);
  return (
    <article className="pub-card pub-course">
      <div className="pub-course-head">
        <div>
          <h3 className="pub-course-title">
            {lang === 'bn' && c.titleBn ? c.titleBn : c.title}
          </h3>
          {c.titleBn ? (
            <p className="pub-course-title-bn" lang={lang === 'bn' ? 'en' : 'bn'}>
              {lang === 'bn' ? c.title : c.titleBn}
            </p>
          ) : null}
        </div>
        <div className="pub-course-meta">
          {c.duration ? <span className="pub-meta-chip">{chipText(c.duration, lang)}</span> : null}
          {c.level ? <span className="pub-meta-chip">{chipText(c.level, lang)}</span> : null}
          {c.fee ? <span className="pub-meta-chip fee">{chipText(c.fee, lang)}</span> : null}
        </div>
      </div>

      {c.summary ? <p className="pub-course-summary">{c.summary}</p> : null}

      {c.topics.length ? (
        <div className="pub-course-block">
          <h4 className="pub-course-lab">{bi('What is covered', 'যা যা শেখানো হবে', lang)}</h4>
          <ul className="pub-topics">
            {c.topics.map((t) => <li className="pub-topic" key={t}>{t}</li>)}
          </ul>
        </div>
      ) : null}

      {mine.length ? (
        <div className="pub-course-block">
          <h4 className="pub-course-lab">{bi('Batches', 'ব্যাচসমূহ', lang)}</h4>
          <div className="pub-batches">
            {mine.map((b) => <BatchRow b={b} key={b.batchId} />)}
          </div>
        </div>
      ) : null}

      <div className="pub-course-foot">
        {c.open ? (
          <button type="button" onClick={() => onSignUp(c.courseId)}>
            {bi('Sign up for this course', 'এই কোর্সে ভর্তির আবেদন করুন', lang)}
          </button>
        ) : (
          <p className="pub-quiet">
            {bi('Not taking students for this course just now.', 'এই মুহূর্তে এই কোর্সে শিক্ষার্থী নেওয়া হচ্ছে না।', lang)}
          </p>
        )}
      </div>
    </article>
  );
}

export default function PublicCourses({
  courses, batches, onSignUp,
}: {
  courses: Course[];
  batches: Batch[];
  onSignUp: (courseId: string) => void;
}) {
  const lang = useLang();
  if (!courses.length) return null;
  return (
    // A card EACH, not one card with rules between the courses. The rules
    // read as a list of things to work through; separate cards read as
    // separate offers, which is what a prospectus is -- and each one can
    // then carry its own sign-up button without that button looking like it
    // belongs to the course below it.
    //
    // The heading sits outside the cards, so it names the group rather than
    // becoming a label on the first course.
    <section aria-labelledby="pub-courses">
      <h2 className="pub-h2 pub-section-lab" id="pub-courses">{tr('Courses', lang)}</h2>
      {courses.map((c) => (
        <CourseCard c={c} batches={batches} onSignUp={onSignUp} key={c.courseId} />
      ))}
    </section>
  );
}
