import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import LanguageToggle from '../components/LanguageToggle';
import { bi, fmtNum, schoolAddressFor, schoolNameFor, studentDisplayName, subjectDisplayName, tr, trClassName, trExamName, useLang, type Lang } from '../i18n';
import PublicCarousel from './PublicCarousel';
import PublicCourses from './PublicCourses';
import PublicSignupForm from './PublicSignupForm';
import {
  listBatches,
  listCourses,
  type Batch,
  type Course,
} from '../data/publiccourses';
import {
  groupPublicStaff,
  hasFigures,
  mapLink,
  type CommitteeMember,
  type Figures,
  type PublicStaffMember,
} from '../data/publicfigures';
import {
  getCommittee,
  getFigures,
  getPlace,
  listEvents,
  listNotices,
  listPublicExams,
  listPublicStaff,
  listSlides,
  publishDueText,
  resultAwaited,
  getPublicSchool,
  BLANK_PLACE,
  type Notice,
  type PublicExam,
  type PublicPlace,
  type PublicSchool,
  type SchoolEvent,
  type Slide,
} from '../data/publicsite';

/**
 * The school's public page: who the school is, how big it is, where it is,
 * what is on, and the way in to a result.
 *
 * NO SIGN-IN, and no Nav bar either -- it is rendered before the access check
 * in App.tsx, so it paints immediately for someone who has never had an
 * account and never will. A student standing at the gate with a phone is the
 * reader to picture.
 *
 * Everything on it was copied here deliberately by the head teacher. The page
 * cannot reach a student record, a fee or a phone number, because the rules
 * do not let it and the documents do not contain them. That includes the
 * figures in the strip: see the note at the top of publicfigures.ts for why
 * "how many children are there" is a copied total and not a count.
 *
 * It is laid out as a landing page, but with almost nothing that costs a
 * download: no web font, no icon set, no map embed, no third-party script.
 * The only weight is the carousel, which the school fills itself and which is
 * fetched AFTER everything else -- see the second effect below.
 */

/** "4 December 2026" -- the way a notice is dated here, not an ISO string. */
function longDate(iso: string, lang: Lang = 'en'): string {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return fmtNum(iso, lang);
  return d.toLocaleDateString(lang === 'bn' ? 'bn-BD' : undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}

const todayIso = () => new Date().toISOString().slice(0, 10);

/**
 * The date as a noticeboard shows it: the day over the month.
 *
 * Returns null for a date that will not parse, and the caller then leaves the
 * block out rather than printing "NaN" next to a real notice.
 */
function dayMonth(iso: string, lang: Lang = 'en'): { d: string; m: string } | null {
  if (!iso) return null;
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  const locale = lang === 'bn' ? 'bn-BD' : undefined;
  return {
    d: date.toLocaleDateString(locale, { day: 'numeric' }),
    m: date.toLocaleDateString(locale, { month: 'short' }),
  };
}

/** Up to two initials for a mark, so a name has a face without a photograph. */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 'S';
  return words.slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}

function DayBox({ iso, accent }: { iso: string; accent?: boolean }) {
  const lang = useLang();
  const dm = dayMonth(iso, lang);
  if (!dm) return <div />;
  return (
    <div className={accent ? 'pub-daybox accent' : 'pub-daybox'} aria-hidden="true">
      <span className="d">{dm.d}</span>
      <span className="m">{dm.m}</span>
    </div>
  );
}

/**
 * One member of staff, as the street sees them: a face, a name, a job.
 *
 * The photograph is alt="" on purpose. It is not decoration -- it is a real
 * person -- but the name is printed immediately beside it, so giving the image
 * the name as alt text would make a screen reader say it twice. Marking it
 * empty lets the reader hear the name once, from the text.
 *
 * loading="lazy" because a school with thirty staff is thirty photographs, and
 * nobody has scrolled this far when the page first paints.
 */
function StaffCard({ m }: { m: PublicStaffMember }) {
  const lang = useLang();
  return (
    <div className="pub-staff-card">
      {m.jpeg ? (
        <img className="pub-staff-photo" src={m.jpeg} alt="" loading="lazy" decoding="async" />
      ) : (
        <div className="pub-staff-photo pub-staff-noface" aria-hidden="true">
          {initials(m.name)}
        </div>
      )}
      <div className="pub-staff-text">
        <div className="pub-staff-name">{m.name}</div>
        {m.nameBn ? (
          <div className="pub-staff-name-bn" lang="bn">{m.nameBn}</div>
        ) : null}
        {m.designation ? <div className="pub-staff-role">{tr(m.designation, lang)}</div> : null}
        {m.subject ? <div className="pub-staff-subject">{subjectDisplayName(m.subject, lang)}</div> : null}
      </div>
    </div>
  );
}

/** One figure in the strip. Left out entirely when it is zero. */
function Stat({ n, label }: { n: number; label: string }) {
  const lang = useLang();
  if (n <= 0) return null;
  return (
    <div className="pub-stat">
      <span className="pub-stat-n">{fmtNum(n.toLocaleString(), lang)}</span>
      <span className="pub-stat-l">{label}</span>
    </div>
  );
}

export default function PublicHome() {
  const lang = useLang();
  const [school, setSchool] = useState<PublicSchool | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [events, setEvents] = useState<SchoolEvent[]>([]);
  const [exams, setExams] = useState<PublicExam[]>([]);
  const [figures, setFigures] = useState<Figures | null>(null);
  const [committee, setCommittee] = useState<CommitteeMember[]>([]);
  const [place, setPlace] = useState<PublicPlace>(BLANK_PLACE);
  const [slides, setSlides] = useState<Slide[]>([]);
  const [staff, setStaff] = useState<PublicStaffMember[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  /** Which course the signup form arrives already set to. */
  const [wants, setWants] = useState('');
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [s, n, e, x, f, c, pl, co, ba] = await Promise.all([
          getPublicSchool(), listNotices(), listEvents(), listPublicExams(),
          getFigures(), getCommittee(), getPlace(),
          listCourses(), listBatches(),
        ]);
        if (!live) return;
        setSchool(s); setNotices(n); setEvents(e); setExams(x);
        setFigures(f); setCommittee(c); setPlace(pl);
        setCourses(co); setBatches(ba);
      } catch {
        // One message, not a stack trace: the reader can do nothing about it
        // either way, and this page has no sign-in to blame.
        if (live) setProblem(bi('The noticeboard could not be loaded just now.', 'নোটিশবোর্ডটি এখন লোড করা যায়নি।', lang));
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => { live = false; };
  }, []);

  /**
   * The photographs, fetched on their own and only after the rest.
   *
   * Each slide carries its picture inside the document, and so does each
   * published member of staff, so these two are by far the heaviest reads on
   * the page -- and they are also the ones nobody is waiting for. Keeping them
   * out of the Promise.all above means the name, the notices and the result
   * button are on screen while the pictures are still coming, and a slow line
   * costs the reader the faces rather than the page.
   *
   * A failure here is swallowed on purpose: no carousel and no staff list is
   * not a broken page.
   */
  useEffect(() => {
    let live = true;
    listSlides()
      .then((rows) => { if (live) setSlides(rows); })
      .catch(() => { /* no pictures is not an error worth a message */ });
    listPublicStaff()
      .then((rows) => { if (live) setStaff(rows); })
      .catch(() => { /* nor is an empty staff list */ });
    return () => { live = false; };
  }, []);

  /**
   * Choosing a course from its card fills the form in AND goes to it.
   *
   * Without the second half the button looks broken. The form is several
   * screens below the card on a phone, so a reader who presses "Sign up for
   * this course" sees nothing happen at all -- the state changed somewhere
   * they cannot see. Focus follows the scroll for the same reason, one step
   * further on: a reader on a keyboard or a screen reader gets no benefit
   * from a view that moved without their caret.
   */
  function wantCourse(courseId: string) {
    setWants(courseId);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('signup')?.scrollIntoView({
      behavior: reduce ? 'auto' : 'smooth',
      block: 'start',
    });
    // Only when it is empty: moving the caret out of a half-typed name
    // because they tapped a second course would lose their place.
    const name = document.getElementById('su-name') as HTMLInputElement | null;
    if (name && !name.value) name.focus({ preventScroll: true });
  }

  const today = todayIso();
  const upcoming = events.filter((e) => (e.endDate || e.date) >= today);
  const past = events.filter((e) => (e.endDate || e.date) < today).reverse();
  const routines = exams.filter((e) => e.routineShared && e.routine?.length);
  const people = groupPublicStaff(staff);
  // Shared is not enough: an unpublished exam answers nothing, so offering
  // the button would walk a parent into an empty page.
  const canLookUp = exams.some((e) => e.resultsShared && e.published === true);
  const awaited = exams
    .filter(resultAwaited)
    .sort((a, b) => (a.publishDate ?? '').localeCompare(b.publishDate ?? ''));

  const name = school?.schoolName || bi('School noticeboard', 'বিদ্যালয়ের নোটিশবোর্ড', lang);
  const displayName = school?.schoolName
    ? schoolNameFor(school.schoolName, school.schoolNameBn, lang)
    : name;
  const address = schoolAddressFor(school?.address, school?.addressBn, lang);
  const where = mapLink(place.mapUrl, school?.address ?? '');
  const showFigures = !!figures && hasFigures(figures);
  const nothingYet = !loading && !problem
    && !notices.length && !events.length && !routines.length && !awaited.length
    && !slides.length && !showFigures && !committee.length
    && !courses.length;

  // Which column has anything in it. When only one does, the two-column grid
  // would leave half the page empty, so the page falls back to one column.
  const hasMain = notices.length > 0 || routines.length > 0;
  const hasSide = upcoming.length > 0 || past.length > 0;

  const mainCol = (
    <>
      {notices.length ? (
        <section className="pub-card" aria-labelledby="pub-notices">
          <h2 className="pub-h2" id="pub-notices">{bi('Notices', 'নোটিশসমূহ', lang)}</h2>
          {notices.map((n) => (
            <article className="pub-item" key={n.noticeId}>
              <DayBox iso={n.date} accent={n.pinned} />
              <div>
                <div className="pub-item-top">
                  <span className="pub-item-title">{fmtNum(lang === 'bn' && n.titleBn ? n.titleBn : tr(n.title, lang), lang)}</span>
                  {n.pinned ? <span className="pub-tag">{bi('pinned', 'গুরুত্বপূর্ণ', lang)}</span> : null}
                </div>
                <div className="pub-item-sub">{longDate(n.date, lang)}</div>
                <div className="pub-item-body">{lang === 'bn' && n.bodyBn ? n.bodyBn : n.body}</div>
              </div>
            </article>
          ))}
        </section>
      ) : null}

      {routines.map((exam) => (
        <section className="pub-card" key={exam.examId}>
          <h2 className="pub-h2">{trExamName(`${exam.examName} ${exam.examYear}`, lang)} — {tr('Exam routine', lang)}</h2>
          <div className="pub-table-scroll">
            <table className="pub-table">
              <thead>
                <tr>
                  <th>{tr('Date', lang)}</th>
                  <th>{bi('Time', 'সময়', lang)}</th>
                  <th>{tr('Class', lang)}</th>
                  <th>{tr('Subject', lang)}</th>
                </tr>
              </thead>
              <tbody>
                {[...exam.routine]
                  .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime))
                  .map((r, i) => (
                    <tr key={i}>
                      <td>{fmtNum(longDate(r.date, lang), lang)}</td>
                      <td>{fmtNum(`${r.startTime}–${r.endTime}`, lang)}</td>
                      <td>{trClassName(exam.classNames?.[r.classId] ?? r.classId, lang)}</td>
                      <td>{subjectDisplayName(r.subjectName, lang)}</td>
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
          <h2 className="pub-h2" id="pub-upcoming">{bi('What is coming up', 'আসন্ন অনুষ্ঠান', lang)}</h2>
          {upcoming.map((e) => (
            <article className="pub-item" key={e.eventId}>
              <DayBox iso={e.date} accent />
              <div>
                <div className="pub-item-title">{fmtNum(lang === 'bn' && e.titleBn ? e.titleBn : tr(e.title, lang), lang)}</div>
                <div className="pub-item-sub">
                  {longDate(e.date, lang)}
                  {e.endDate && e.endDate !== e.date ? ` – ${longDate(e.endDate, lang)}` : ''}
                  {(lang === 'bn' && e.placeBn) || e.place ? ` · ${lang === 'bn' && e.placeBn ? e.placeBn : e.place}` : ''}
                </div>
                {(lang === 'bn' && e.detailBn) || e.detail ? <div className="pub-item-body">{lang === 'bn' && e.detailBn ? e.detailBn : e.detail}</div> : null}
              </div>
            </article>
          ))}
        </section>
      ) : null}

      {past.length ? (
        <section className="pub-card" aria-labelledby="pub-earlier">
          <h2 className="pub-h2" id="pub-earlier">{bi('Earlier', 'পূর্বের অনুষ্ঠান', lang)}</h2>
          {past.map((e) => (
            <div className="pub-past" key={e.eventId}>
              <span>{fmtNum(lang === 'bn' && e.titleBn ? e.titleBn : tr(e.title, lang), lang)}</span>
              <span>{longDate(e.date, lang)}</span>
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
            <span className="pub-bar-name">{bi('Noticeboard', 'নোটিশবোর্ড', lang)}</span>
            <span className="pub-bar-right" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <LanguageToggle />
              <Link className="pub-btn ghost small" to="/login">{tr('Sign in', lang)}</Link>
            </span>
          </div>

          <div className="pub-head">
            <div className="pub-head-text">
              <h1>{displayName}</h1>
              {/* lang="bn" so the browser picks a Bengali face and a screen
                  reader switches language, rather than reading Bangla as
                  though it were English. */}
              {lang === 'en' && school?.schoolNameBn ? (
                <p className="pub-name-bn" lang="bn">{school.schoolNameBn}</p>
              ) : null}
              {address ? <p className="pub-addr">{address}</p> : null}
              {school?.sessionLabel || school?.eiin ? (
                <div className="pub-chips">
                  {school?.sessionLabel ? (
                    <span className="pub-chip">{tr(`Session ${school.sessionLabel}`, lang)}</span>
                  ) : null}
                  {school?.eiin ? <span className="pub-chip">EIIN {fmtNum(school.eiin, lang)}</span> : null}
                </div>
              ) : null}
            </div>

            {canLookUp || courses.length ? (
              <div className="pub-head-cta">
                {canLookUp ? (
                  <Link className="pub-btn" to="/p/result">{bi('Find my result', 'ফলাফল দেখুন', lang)}</Link>
                ) : null}
                {courses.some((c) => c.open) ? (
                  <a
                    className={canLookUp ? 'pub-btn ghost' : 'pub-btn'}
                    href="#signup"
                  >
                    {bi('Sign up for a course', 'কোর্সে আবেদন করুন', lang)}
                  </a>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </header>

      <div className="pub-in pub-body">
        <PublicCarousel slides={slides} />

        <PublicCourses courses={courses} batches={batches} onSignUp={wantCourse} />

        {showFigures && figures ? (
          <section className="pub-stats-card" aria-labelledby="pub-figures">
            <h2 className="pub-h2" id="pub-figures">{bi('The school in figures', 'সংখ্যায় বিদ্যালয়', lang)}</h2>
            <div className="pub-stats">
              <Stat n={figures.students} label={tr('Students', lang)} />
              <Stat n={figures.teachers} label={bi('Teachers', 'শিক্ষক', lang)} />
              <Stat n={figures.nonTeaching} label={bi('Other staff', 'অন্যান্য কর্মচারী', lang)} />
              <Stat n={figures.classes} label={tr('Classes', lang)} />
            </div>
            {figures.countedOn ? (
              <p className="pub-quiet pub-counted">
                {bi(`Counted on ${longDate(figures.countedOn)}.`, `${longDate(figures.countedOn, lang)} তারিখে গণনা করা হয়েছে।`, lang)}
              </p>
            ) : null}
          </section>
        ) : null}

        {loading ? (
          <div className="pub-card"><p className="pub-quiet">{tr('Loading…', lang)}</p></div>
        ) : null}
        {problem ? (
          <div className="pub-card"><p className="pub-quiet pub-bad">{problem}</p></div>
        ) : null}

        {awaited.length ? (
          <section className="pub-callout" aria-labelledby="pub-due">
            <h2 className="pub-h2" id="pub-due">{bi('When results are due', 'ফলাফল প্রকাশের তারিখ', lang)}</h2>
            {awaited.map((e) => (
              <div className="pub-due" key={e.examId}>
                <strong>{trExamName(`${e.examName} ${e.examYear}`, lang)}</strong>
                <div className="pub-due-when">{publishDueText(e)}</div>
              </div>
            ))}
            <p className="pub-quiet" style={{ marginTop: 12 }}>
              {bi(
                'The results go up here when the school publishes them. Please look again on the day.',
                'বিদ্যালয় ফলাফল প্রকাশ করলে এখানেই দেখা যাবে। অনুগ্রহ করে ওই দিন আবার দেখুন।',
                lang,
              )}
            </p>
          </section>
        ) : null}

        <PublicSignupForm
          courses={courses}
          batches={batches}
          courseId={wants}
          onCourseChange={setWants}
        />

        {nothingYet ? (
          <div className="pub-card">
            <h2 className="pub-h2">{bi('Nothing on the board yet', 'বোর্ডে এখনো কিছু নেই', lang)}</h2>
            <p className="pub-quiet">
              {bi(
                'Notices, events and exam routines will appear here as the school puts them up.',
                'বিদ্যালয় নোটিশ, অনুষ্ঠান ও পরীক্ষার রুটিন প্রকাশ করলে সেগুলো এখানে দেখা যাবে।',
                lang,
              )}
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

        {people.teaching.length || people.nonTeaching.length ? (
          <section className="pub-card" aria-labelledby="pub-staff">
            <h2 className="pub-h2" id="pub-staff">{bi('Teachers and staff', 'শিক্ষক ও কর্মচারী', lang)}</h2>
            {people.teaching.length ? (
              <>
                <h3 className="pub-h3">{bi('Teaching staff', 'শিক্ষকমণ্ডলী', lang)}</h3>
                <div className="pub-staff">
                  {people.teaching.map((m) => <StaffCard key={m.staffId} m={m} />)}
                </div>
              </>
            ) : null}
            {people.nonTeaching.length ? (
              <>
                <h3 className="pub-h3">{bi('Office and support staff', 'অফিস ও সহায়ক কর্মচারী', lang)}</h3>
                <div className="pub-staff">
                  {people.nonTeaching.map((m) => <StaffCard key={m.staffId} m={m} />)}
                </div>
              </>
            ) : null}
          </section>
        ) : null}

        {committee.length ? (
          <section className="pub-card" aria-labelledby="pub-committee">
            <h2 className="pub-h2" id="pub-committee">{bi('Managing committee', 'ব্যবস্থাপনা কমিটি', lang)}</h2>
            <div className="pub-people">
              {committee.map((m, i) => (
                <div className="pub-person" key={`${m.name}-${i}`}>
                  <div className="pub-person-mark" aria-hidden="true">{initials(m.name)}</div>
                  <div>
                    <div className="pub-person-name">{studentDisplayName(m.name, lang)}</div>
                    {m.role ? <div className="pub-person-role">{tr(m.role, lang)}</div> : null}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {address || place.landmark ? (
          <section className="pub-card" aria-labelledby="pub-where">
            <h2 className="pub-h2" id="pub-where">{bi('Where the school is', 'বিদ্যালয়ের অবস্থান', lang)}</h2>
            <div className="pub-where">
              <div>
                {address ? <div className="pub-where-line">{address}</div> : null}
                {place.landmark ? (
                  <div className="pub-item-sub">{place.landmark}</div>
                ) : null}
              </div>
              {where ? (
                /* An ordinary link, not an embedded map: an iframe here would
                   pull a third-party script onto a page that has none, and
                   this opens whatever map app the phone already has. */
                <a className="pub-btn ghost dark" href={where}
                   target="_blank" rel="noreferrer noopener">
                  {bi('Open in Maps', 'ম্যাপে খুলুন', lang)}
                </a>
              ) : null}
            </div>
          </section>
        ) : null}
      </div>

      <footer className="pub-foot">
        <div className="pub-in">
          <div className="pub-foot-grid">
            {school?.phone ? (
              <div>
                <div className="pub-foot-lab">{bi('Telephone', 'টেলিফোন', lang)}</div>
                <div className="pub-foot-val"><a href={`tel:${school.phone}`}>{fmtNum(school.phone, lang)}</a></div>
              </div>
            ) : null}
            {school?.email ? (
              <div>
                <div className="pub-foot-lab">{bi('Email', 'ইমেইল', lang)}</div>
                <div className="pub-foot-val"><a href={`mailto:${school.email}`}>{school.email}</a></div>
              </div>
            ) : null}
            {school?.headTeacher ? (
              <div>
                <div className="pub-foot-lab">{bi('Head teacher', 'প্রধান শিক্ষক', lang)}</div>
                <div className="pub-foot-val">{school.headTeacher}</div>
              </div>
            ) : null}
          </div>
          <div className="pub-foot-end">
            {displayName}{address ? ` · ${address}` : ''}
          </div>
        </div>
      </footer>
    </div>
  );
}
