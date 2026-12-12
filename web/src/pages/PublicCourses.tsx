import { batchesOf, daysInWords, type Batch, type Course } from '../data/publiccourses';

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
function longDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

/**
 * The second line of a batch: when it starts and how many seats are left.
 *
 * Both are optional and either can be missing, so this returns the parts that
 * exist joined by a dot rather than a template with holes in it.
 */
function batchDetail(b: Batch): string {
  const bits: string[] = [];
  if (b.startDate) bits.push(`Starts ${longDate(b.startDate)}`);
  if (b.seats > 0) bits.push(`${b.seats} seats`);
  return bits.join(' · ');
}

function BatchRow({ b }: { b: Batch }) {
  const when = [daysInWords(b.days), b.time].filter(Boolean).join(' · ');
  const detail = batchDetail(b);
  return (
    <div className={b.open ? 'pub-batch' : 'pub-batch closed'}>
      <div className="pub-batch-name">
        {b.name}
        {!b.open ? <span className="pub-batch-full">full</span> : null}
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
  const mine = batchesOf(batches, c.courseId);
  return (
    <article className="pub-card pub-course">
      <div className="pub-course-head">
        <div>
          <h3 className="pub-course-title">{c.title}</h3>
          {c.titleBn ? (
            <p className="pub-course-title-bn" lang="bn">{c.titleBn}</p>
          ) : null}
        </div>
        <div className="pub-course-meta">
          {c.duration ? <span className="pub-meta-chip">{c.duration}</span> : null}
          {c.level ? <span className="pub-meta-chip">{c.level}</span> : null}
          {c.fee ? <span className="pub-meta-chip fee">{c.fee}</span> : null}
        </div>
      </div>

      {c.summary ? <p className="pub-course-summary">{c.summary}</p> : null}

      {c.topics.length ? (
        <div className="pub-course-block">
          <h4 className="pub-course-lab">What is covered</h4>
          <ul className="pub-topics">
            {c.topics.map((t) => <li className="pub-topic" key={t}>{t}</li>)}
          </ul>
        </div>
      ) : null}

      {mine.length ? (
        <div className="pub-course-block">
          <h4 className="pub-course-lab">Batches</h4>
          <div className="pub-batches">
            {mine.map((b) => <BatchRow b={b} key={b.batchId} />)}
          </div>
        </div>
      ) : null}

      <div className="pub-course-foot">
        {c.open ? (
          <button type="button" onClick={() => onSignUp(c.courseId)}>
            Sign up for this course
          </button>
        ) : (
          <p className="pub-quiet">
            Not taking students for this course just now.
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
      <h2 className="pub-h2 pub-section-lab" id="pub-courses">Courses</h2>
      {courses.map((c) => (
        <CourseCard c={c} batches={batches} onSignUp={onSignUp} key={c.courseId} />
      ))}
    </section>
  );
}
