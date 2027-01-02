import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { type StaffRow, getSettings, listStaff } from '../data/admin';
import { type SchoolClass, listClasses, listStudents } from '../data/attendance';
import { fileToSlide } from '../data/photoFile';
import { getStaffPhotos } from '../data/photos';
import {
  BLANK_FIGURES,
  countStaff,
  hasDrift,
  publishableStaff,
  staffDrift,
  type CommitteeMember,
  type Figures,
  type PublicStaffMember,
} from '../data/publicfigures';
import { type Exam, listExams } from '../data/exams';
import { getRoutine } from '../data/examops';
import {
  type Notice,
  type PublicExam,
  type PublicSchool,
  type SchoolEvent,
  classesOnShow,
  publishDueText,
  deleteEvent,
  deleteNotice,
  getPublicSchool,
  listEvents,
  listNotices,
  listPublicExams,
  listPublicStaff,
  savePublicStaffList,
  BLANK_PLACE,
  deleteSlide,
  getCommittee,
  getFigures,
  getPlace,
  listSlides,
  savePublicExam,
  savePublicSchool,
  saveCommittee,
  saveFigures,
  savePlace,
  saveSlide,
  type PublicPlace,
  type Slide,
  saveEvent,
  saveNotice,
  syncExamResultsToPublic,
  withdrawExamResults,
} from '../data/publicsite';
import { bi, fmtNum, studentDisplayName, tr, trClassName, trExamName, useLang } from '../i18n';

/**
 * What the school shows the street, and the one place it is decided.
 *
 * Every control here writes to a PUBLIC collection -- anyone on the internet
 * can read what this page puts up, with no account. That is why sharing is
 * its own deliberate act and never a side effect: an exam being published to
 * guardians does NOT put it here, and nothing arrives on the public page
 * except by a button on this screen.
 *
 * ADMIN only, matching the rules.
 */

const blankNotice = (): Notice => ({
  noticeId: '', title: '', body: '', titleBn: '', bodyBn: '', date: new Date().toISOString().slice(0, 10), pinned: false,
});

const blankEvent = (): SchoolEvent => ({
  eventId: '', title: '', date: new Date().toISOString().slice(0, 10),
  endDate: '', place: '', detail: '', titleBn: '', placeBn: '', detailBn: '',
});

const BLANK_SCHOOL: PublicSchool = {
  schoolName: '', schoolNameBn: '', address: '', eiin: '', headTeacher: '',
  sessionLabel: '', phone: '', email: '',
};

export default function Noticeboard() {
  const lang = useLang();
  const [school, setSchool] = useState<PublicSchool>(BLANK_SCHOOL);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [events, setEvents] = useState<SchoolEvent[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [shared, setShared] = useState<PublicExam[]>([]);

  const [figures, setFigures] = useState<Figures>(BLANK_FIGURES);
  const [committee, setCommittee] = useState<CommitteeMember[]>([]);
  const [place, setPlace] = useState<PublicPlace>(BLANK_PLACE);
  const [slides, setSlides] = useState<Slide[]>([]);
  const [picture, setPicture] = useState({ jpeg: '', caption: '' });

  // The staff list. `onPage` holds the staffIds currently published, so the
  // tick boxes show what the public page actually has rather than an intention.
  const [staffRows, setStaffRows] = useState<StaffRow[]>([]);
  const [onPage, setOnPage] = useState<Set<string>>(new Set());
  const [withPhotos, setWithPhotos] = useState(true);
  // The published cards themselves, not just their ids, so that the screen can
  // compare their WORDING against the register and say when it has gone stale.
  const [published, setPublished] = useState<PublicStaffMember[]>([]);

  const [notice, setNotice] = useState<Notice>(blankNotice());
  const [event, setEvent] = useState<SchoolEvent>(blankEvent());

  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');
  const [said, setSaid] = useState('');

  async function reload() {
    const [s, n, e, x, f, c, pl, sl, st, ps] = await Promise.all([
      getPublicSchool(), listNotices(), listEvents(), listPublicExams(),
      getFigures(), getCommittee(), getPlace(), listSlides(),
      listStaff(), listPublicStaff(),
    ]);
    setNotices(n); setEvents(e); setShared(x);
    setFigures(f); setCommittee(c); setPlace(pl); setSlides(sl);

    // Only people still working here can be offered, and the ticks start as
    // whatever is actually on the page right now.
    setStaffRows(publishableStaff(st));
    setOnPage(new Set(ps.map((m) => m.staffId)));
    setPublished(ps);
    // The photograph switch reflects the page as it stands, so it cannot
    // silently strip faces off a list somebody published with them.
    if (ps.length) setWithPhotos(ps.some((m) => !!m.jpeg));
    // Spread the stored card over a complete blank: a card written before a
    // field existed (eiin, say) would otherwise leave that input undefined,
    // which React treats as uncontrolled.
    if (s) setSchool({ ...BLANK_SCHOOL, ...s });
    return s;
  }

  useEffect(() => {
    (async () => {
      try {
        const [existing, settings, ex, cl] = await Promise.all([
          reload(), getSettings(), listExams(), listClasses(),
        ]);
        setExams(ex); setClasses(cl);
        // First time through there is no public card yet, so it starts as a
        // copy of what Setup already knows. Nothing is written until Save.
        if (!existing && settings) {
          setSchool((was) => ({
            ...was,
            schoolName: settings.instituteName ?? '',
            schoolNameBn: settings.instituteNameBn ?? '',
            address: settings.address ?? '',
            addressBn: settings.addressBn ?? '',
            eiin: settings.eiin ?? '',
            headTeacher: settings.headTeacher ?? '',
            sessionLabel: settings.sessionLabel ?? '',
          }));
        }
      } catch {
        setProblem(bi('Could not read the noticeboard.', 'নোটিশবোর্ড পড়া যায়নি।', lang));
      } finally {
        setBusy(false);
      }
    })();
  }, []);

  /** One wrapper for every button: says what happened, or why it did not. */
  async function run(what: string, job: () => Promise<string | void>) {
    setBusy(true); setProblem(''); setSaid('');
    try {
      const note = await job();
      await reload();
      setSaid(note || bi(`${what} done.`, `${what} সম্পন্ন হয়েছে।`, lang));
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setProblem(
        msg
          ? bi(`${what} failed: ${msg}`, `${what} ব্যর্থ হয়েছে: ${msg}`, lang)
          : bi(
              `${what} was refused. Only an administrator may change the public page.`,
              `${what}-এর অনুমতি দেওয়া হয়নি। শুধু অ্যাডমিন পাবলিক পেজ বদলাতে পারেন।`,
              lang,
            ),
      );
    } finally {
      setBusy(false);
    }
  }

  /**
   * Count what the school actually holds, and put the totals in the boxes.
   *
   * Nothing is written until Save: this fills the form, it does not publish.
   * The counting happens HERE, signed in as an admin, precisely so that the
   * public page never needs to be able to do it -- see publicfigures.ts.
   *
   * NOT run through run(), and that is the whole point of it having its own
   * body: run() reloads from Firestore when the job finishes, which is right
   * for everything that writes and exactly wrong for this, which only fills
   * the form. Sent through run() it reported "Counted" and then put the
   * stored numbers straight back in the boxes.
   */
  async function countNow() {
    setBusy(true); setProblem(''); setSaid('');
    try {
      const [students, staff, cls] = await Promise.all([
        listStudents(null), listStaff(), listClasses(),
      ]);
      const { teachers, nonTeaching } = countStaff(staff);
      setFigures({
        students: students.length,
        teachers,
        nonTeaching,
        classes: cls.length,
        countedOn: new Date().toISOString().slice(0, 10),
      });
      setSaid(bi('Counted. Nothing is on the public page until you save it.', 'গণনা করা হয়েছে। সংরক্ষণ না করা পর্যন্ত পাবলিক পেজে কিছু যাবে না।', lang));
    } catch {
      setProblem(bi('The records could not be counted just now.', 'এই মুহূর্তে তথ্য গণনা করা যায়নি।', lang));
    } finally {
      setBusy(false);
    }
  }

  /**
   * Put the ticked people on the public page, and take everybody else off.
   *
   * The photographs are fetched HERE, at the moment of publishing, rather than
   * when this screen loads. A staff photograph is up to 120 KB and a school
   * has dozens; somebody who opened this page to write a notice should not pay
   * for all of them. When the switch is off they are never read at all.
   *
   * What is written is built by toPublicStaff() in publicfigures.ts, which
   * names each field it copies. A staff row is never passed through whole --
   * these records hold a national ID number and a bank account.
   */
  async function publishStaff() {
    await run(bi('Saving the staff list', 'শিক্ষক-কর্মচারীর তালিকা সংরক্ষণ', lang), async () => {
      const chosen = staffRows.filter((r) => onPage.has(r.staffId));
      const photos = withPhotos
        ? await getStaffPhotos(chosen.map((r) => r.staffId))
        : {};
      const { published, removed } = await savePublicStaffList(
        chosen.map((r) => ({ staffId: r.staffId, row: r, jpeg: photos[r.staffId] })),
      );
      return removed
        ? bi(
            `${published} shown on the public page, ${removed} taken off it.`,
            `${fmtNum(published, lang)} জন পাবলিক পেজে দেখানো হচ্ছে, ${fmtNum(removed, lang)} জনকে সরিয়ে দেওয়া হয়েছে।`,
            lang,
          )
        : bi(
            `${published} shown on the public page.`,
            `${fmtNum(published, lang)} জন পাবলিক পেজে দেখানো হচ্ছে।`,
            lang,
          );
    });
  }

  async function addPicture() {
    if (!picture.jpeg) throw new Error(bi('no picture', 'কোনো ছবি নেই', lang));
    await saveSlide({
      slideId: '', jpeg: picture.jpeg, caption: picture.caption,
      // on the end, so the order is the order they were added
      order: slides.length ? Math.max(...slides.map((s) => s.order || 0)) + 1 : 1,
    });
    setPicture({ jpeg: '', caption: '' });
  }

  const sharedFor = (examId: string) => shared.find((s) => s.examId === examId);

  /** The due date being edited, per exam, keyed by examId. Seeded from the
   *  public document on first touch so a saved date shows up in the boxes. */
  const [due, setDue] = useState<Record<string, { date: string; time: string }>>({});
  const dueFor = (examId: string) => {
    const saved = sharedFor(examId);
    return due[examId] ?? { date: saved?.publishDate ?? '', time: saved?.publishTime ?? '' };
  };
  const setDueFor = (examId: string, next: { date: string; time: string }) =>
    setDue((was) => ({ ...was, [examId]: next }));

  /** Announce (or clear) when the results are due. Deliberately NOT a
   *  switch: nothing here publishes itself, so the date is a promise to
   *  parents and the school still presses the button on the day. */
  async function saveDue(exam: Exam) {
    const now = sharedFor(exam.examId);
    const { date, time } = dueFor(exam.examId);
    await run(date ? bi('Saving the date', 'তারিখ সংরক্ষণ', lang) : bi('Clearing the date', 'তারিখ মুছে ফেলা', lang), async () => {
      const next = {
        examId: exam.examId,
        examName: exam.examName,
        examYear: exam.examYear,
        routine: now?.routine ?? [],
        resultClassIds: now?.resultClassIds ?? [],
        published: exam.published,
        publishDate: date,
        publishTime: date ? time : '',
        routineShared: now?.routineShared ?? false,
        resultsShared: now?.resultsShared ?? false,
        ...(exam.sortOrder !== undefined ? { sortOrder: exam.sortOrder } : {}),
      };
      await savePublicExam({
        ...next,
        classNames: namesFor(classesOnShow({ ...next, classNames: now?.classNames })),
      });
      return date
        ? bi('The public page now says when the results are due.', 'পাবলিক পেজে এখন ফলাফল প্রকাশের তারিখ দেখানো হচ্ছে।', lang)
        : bi('The date is off the public page.', 'তারিখটি পাবলিক পেজ থেকে সরিয়ে দেওয়া হয়েছে।', lang);
    });
  }

  /** classId -> "Class 9 - A", carried onto the public exam so the public
   *  page never has to read the class list, which is not public. Only for the
   *  classes named by classesOnShow: a dropdown offering a class with nothing
   *  behind it sends a parent away thinking the result is lost. */
  const labelFor = (classId: string) => {
    const c = classes.find((x) => x.classId === classId);
    return c ? `${c.className}${c.section ? ` - ${c.section}` : ''}` : classId;
  };
  const namesFor = (classIds: string[]) =>
    Object.fromEntries(classIds.map((id) => [id, labelFor(id)]));

  async function toggleRoutine(exam: Exam) {
    const now = sharedFor(exam.examId);
    const on = !(now?.routineShared ?? false);
    await run(on ? bi('Sharing the routine', 'রুটিন প্রকাশ', lang) : bi('Taking the routine down', 'রুটিন সরিয়ে ফেলা', lang), async () => {
      const routine = on ? await getRoutine(exam.examId) : (now?.routine ?? []);
      if (on && routine.length === 0) {
        return bi('That exam has no routine yet, so there is nothing to show.', 'ওই পরীক্ষার এখনো কোনো রুটিন নেই, তাই দেখানোর কিছু নেই।', lang);
      }
      const next = {
        examId: exam.examId,
        examName: exam.examName,
        examYear: exam.examYear,
        routine,
        resultClassIds: now?.resultClassIds,
        published: exam.published,
        routineShared: on,
        resultsShared: now?.resultsShared ?? false,
        ...(exam.sortOrder !== undefined ? { sortOrder: exam.sortOrder } : {}),
      };
      await savePublicExam({
        ...next,
        resultClassIds: next.resultClassIds ?? [],
        classNames: namesFor(classesOnShow({ ...next, classNames: now?.classNames })),
      });
      return on ? bi('The routine is on the public page.', 'রুটিনটি পাবলিক পেজে আছে।', lang) : bi('The routine is off the public page.', 'রুটিনটি পাবলিক পেজ থেকে সরিয়ে দেওয়া হয়েছে।', lang);
    });
  }

  function formatShareReport(report: Awaited<ReturnType<typeof syncExamResultsToPublic>>) {
    if (report.skipped.length) {
      const names = report.skipped
        .slice(0, 5)
        .map((s) => bi(
          `${s.fullName} (${s.className}, roll ${s.rollNo})`,
          `${studentDisplayName(s.fullName, lang)} (${trClassName(s.className, lang)}, রোল ${fmtNum(s.rollNo, lang)})`,
          lang,
        ))
        .join('; ');
      return bi(
        `${report.shared} results shared. ${report.skipped.length} could NOT be `
          + `shared, having neither a date of birth nor a registration number: ${names}`
          + `${report.skipped.length > 5 ? ', and others' : ''}. Fill one in and share again.`,
        `${fmtNum(report.shared, lang)}টি ফলাফল প্রকাশ করা হয়েছে। জন্মতারিখ বা রেজিস্ট্রেশন নম্বর কোনোটাই না থাকায় ${fmtNum(report.skipped.length, lang)}টি প্রকাশ করা যায়নি: ${names}`
          + `${report.skipped.length > 5 ? ', এবং অন্যরা' : ''}। যেকোনো একটি পূরণ করে আবার প্রকাশ করুন।`,
        lang,
      );
    }
    return bi(`${report.shared} results are on the public page.`, `${fmtNum(report.shared, lang)}টি ফলাফল পাবলিক পেজে আছে।`, lang);
  }

  async function toggleResults(exam: Exam) {
    const now = sharedFor(exam.examId);
    const on = !(now?.resultsShared ?? false);
    if (on && !window.confirm(
      bi(
        `Put the ${exam.examName} results on the public page?\n\n`
          + 'Anyone who knows a student’s class, roll number and date of birth '
          + '(or registration number) will be able to read that student’s marks '
          + 'without signing in.',
        `${trExamName(exam.examName, lang)}-এর ফলাফল পাবলিক পেজে দেবেন?\n\n`
          + 'যে কেউ কোনো শিক্ষার্থীর শ্রেণি, রোল নম্বর ও জন্মতারিখ '
          + '(বা রেজিস্ট্রেশন নম্বর) জানলে সাইন ইন ছাড়াই তার নম্বর দেখতে পারবে।',
        lang,
      ),
    )) return;

    await run(on ? bi('Sharing the results', 'ফলাফল প্রকাশ', lang) : bi('Taking the results down', 'ফলাফল সরিয়ে ফেলা', lang), async () => {
      if (!on) {
        const gone = await withdrawExamResults(exam.examId);
        const next = {
          examId: exam.examId,
          examName: exam.examName,
          examYear: exam.examYear,
          routine: now?.routine ?? [],
          resultClassIds: [],
          published: exam.published,
          routineShared: now?.routineShared ?? false,
          resultsShared: false,
          ...(exam.sortOrder !== undefined ? { sortOrder: exam.sortOrder } : {}),
        };
        await savePublicExam({ ...next, classNames: namesFor(classesOnShow(next)) });
        return bi(`Taken down. ${gone} result${gone === 1 ? '' : 's'} removed from the public page.`, `সরিয়ে ফেলা হয়েছে। পাবলিক পেজ থেকে ${fmtNum(gone, lang)}টি ফলাফল মুছে ফেলা হয়েছে।`, lang);
      }

      const report = await syncExamResultsToPublic(exam, classes, now);
      return formatShareReport(report);
    });
  }

  async function refreshResults(exam: Exam) {
    const now = sharedFor(exam.examId);
    await run(bi('Updating shared results', 'প্রকাশিত ফলাফল হালনাগাদ', lang), async () => {
      const report = await syncExamResultsToPublic(exam, classes, now);
      return formatShareReport(report);
    });
  }

  const muted = { color: 'var(--muted)' } as const;
  const field = { width: '100%', marginBottom: 8 } as const;
  const row = { borderTop: '1px solid var(--line)', paddingTop: 10, marginTop: 10 } as const;

  // Where the published cards and the register have come apart. Publishing
  // copies the register, so correcting a staff record leaves the public page
  // saying the old thing until somebody presses Save again -- and nothing on
  // this screen used to admit that. Recomputed on every render from state the
  // screen already holds, so it costs no reads.
  const drift = staffDrift(staffRows, published);
  const changedIds = new Set(drift.changed.map((c) => c.staffId));

  // How many will actually go up -- which is NOT onPage.size. `onPage` starts
  // as whoever is published, and somebody who has since left is published but
  // no longer offered, so counting the ticks alone once read "5 of 4". This
  // counts the ticks that match a row, the same filter publishStaff() uses.
  const willShow = staffRows.filter((r) => onPage.has(r.staffId)).length;

  return (
    <div className="wrap">
      <div className="card">
        <h1>{tr('The public page', lang)}</h1>
        <p style={{ ...muted, marginTop: 0 }}>
          {lang === 'bn' ? (
            <>
              এই পর্দার সবকিছু যে কেউ অ্যাকাউন্ট ছাড়াই পড়তে পারে।
              এখানকার বোতাম ছাড়া কিছুই পাবলিক পেজে যায় না।{' '}
              <Link to="/p" target="_blank" rel="noreferrer">সাধারণ মানুষ যেভাবে দেখে সেভাবে দেখুন</Link>।
            </>
          ) : (
            <>
              Everything on this screen can be read by anyone, with no account.
              Nothing reaches the public page except by a button here.{' '}
              <Link to="/p" target="_blank" rel="noreferrer">See it as the public sees it</Link>.
            </>
          )}
        </p>
        {problem ? <p style={{ color: 'var(--bad)' }}>{problem}</p> : null}
        {said ? <p style={{ color: 'var(--accent)' }}>{said}</p> : null}
        {busy ? <p style={muted}>{tr('Working…', lang)}</p> : null}
      </div>

      <div className="card">
        <h2>{bi("The school's own card", 'বিদ্যালয়ের নিজের কার্ড', lang)}</h2>
        <label>{tr('Name', lang)}<input style={field} value={school.schoolName}
          onChange={(e) => setSchool({ ...school, schoolName: e.target.value })} /></label>
        <label>{bi('Name in Bangla', 'বাংলায় নাম', lang)}<input style={field} lang="bn" value={school.schoolNameBn ?? ''}
          placeholder="মঠখোলা বহুমুখী উচ্চ বিদ্যালয়"
          onChange={(e) => setSchool({ ...school, schoolNameBn: e.target.value })} /></label>
        <label>{bi('Address', 'ঠিকানা', lang)}<input style={field} value={school.address}
          onChange={(e) => setSchool({ ...school, address: e.target.value })} /></label>
        <label>{bi('Address in Bangla', 'বাংলায় ঠিকানা', lang)}<input style={field} lang="bn" value={school.addressBn ?? ''}
          placeholder="মঠখোলা, পাকুন্দিয়া, কিশোরগঞ্জ"
          onChange={(e) => setSchool({ ...school, addressBn: e.target.value })} /></label>
        <label>EIIN<input style={field} value={school.eiin}
          onChange={(e) => setSchool({ ...school, eiin: e.target.value })} /></label>
        <label>{bi('Head teacher', 'প্রধান শিক্ষক', lang)}<input style={field} value={school.headTeacher}
          onChange={(e) => setSchool({ ...school, headTeacher: e.target.value })} /></label>
        <label>{tr('Session', lang)}<input style={field} value={school.sessionLabel}
          onChange={(e) => setSchool({ ...school, sessionLabel: e.target.value })} /></label>
        <label>{bi('Telephone', 'টেলিফোন', lang)}<input style={field} value={school.phone}
          onChange={(e) => setSchool({ ...school, phone: e.target.value })} /></label>
        <label>{bi('Email', 'ইমেইল', lang)}<input style={field} value={school.email}
          onChange={(e) => setSchool({ ...school, email: e.target.value })} /></label>
        <button disabled={busy}
                onClick={() => run(bi('Saving the card', 'কার্ড সংরক্ষণ', lang), () => savePublicSchool(school))}>
          {bi('Save the card', 'কার্ড সংরক্ষণ করুন', lang)}
        </button>
      </div>

      <div className="card">
        <h2>{bi('The school in figures', 'সংখ্যায় বিদ্যালয়', lang)}</h2>
        <p style={{ ...muted, fontSize: 13, marginTop: 0 }}>
          {lang === 'bn' ? (
            <>
              এই চারটি সংখ্যা পাবলিক পেজে <strong>অনুলিপি</strong> করা হয়।
              এগুলো সরাসরি গণনা নয়: পাবলিক পেজে সাইন-ইন নেই এবং সেটি যেন
              কখনো নিজে শিক্ষার্থী গুনতে না পারে। "এখনই গুনুন" চাপলে তথ্য থেকে
              ঘরগুলো পূরণ হয়; সংরক্ষণ না করা পর্যন্ত কিছুই প্রকাশ হয় না।
            </>
          ) : (
            <>
              These four numbers are <strong>copied</strong> onto the public page.
              They are not a live count: the public page has no sign-in and must
              never be able to count the children itself. "Count them now" fills
              the boxes from the records; nothing is published until you save.
            </>
          )}
        </p>
        <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))' }}>
          <label>{tr('Students', lang)}<input style={field} type="number" min={0} value={figures.students}
            onChange={(e) => setFigures({ ...figures, students: Number(e.target.value) })} /></label>
          <label>{bi('Teachers', 'শিক্ষক', lang)}<input style={field} type="number" min={0} value={figures.teachers}
            onChange={(e) => setFigures({ ...figures, teachers: Number(e.target.value) })} /></label>
          <label>{bi('Other staff', 'অন্যান্য কর্মচারী', lang)}<input style={field} type="number" min={0} value={figures.nonTeaching}
            onChange={(e) => setFigures({ ...figures, nonTeaching: Number(e.target.value) })} /></label>
          <label>{tr('Classes', lang)}<input style={field} type="number" min={0} value={figures.classes}
            onChange={(e) => setFigures({ ...figures, classes: Number(e.target.value) })} /></label>
        </div>
        <label>{bi('Counted on', 'গণনার তারিখ', lang)}<input style={field} type="date" value={figures.countedOn}
          onChange={(e) => setFigures({ ...figures, countedOn: e.target.value })} /></label>
        <button className="ghost" disabled={busy}
                onClick={countNow}>{bi('Count them now', 'এখনই গুনুন', lang)}</button>
        {' '}
        <button disabled={busy}
                onClick={() => run(bi('Saving the figures', 'সংখ্যাগুলো সংরক্ষণ', lang), () => saveFigures(figures))}>
          {bi('Save the figures', 'সংখ্যাগুলো সংরক্ষণ করুন', lang)}
        </button>
      </div>

      <div className="card">
        <h2>{bi('Managing committee', 'পরিচালনা কমিটি', lang)}</h2>
        <p style={{ ...muted, fontSize: 13, marginTop: 0 }}>
          {bi('Shown on the public page in this order. A row with no name is dropped when you save, so clearing a name is how you remove somebody.', 'পাবলিক পেজে এই ক্রমেই দেখানো হয়। নাম ছাড়া সারি সংরক্ষণের সময় বাদ যায়, তাই কারো নাম মুছে ফেললেই তিনি সরে যাবেন।', lang)}
        </p>
        {committee.map((m, i) => (
          <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
            <label style={{ flex: '2 1 160px' }}>{tr('Name', lang)}<input style={field} value={m.name}
              onChange={(e) => setCommittee(committee.map((r, j) =>
                j === i ? { ...r, name: e.target.value } : r))} /></label>
            <label style={{ flex: '2 1 160px' }}>{bi('Role', 'পদবি', lang)}<input style={field} value={m.role}
              onChange={(e) => setCommittee(committee.map((r, j) =>
                j === i ? { ...r, role: e.target.value } : r))} /></label>
            <button className="ghost" style={{ marginBottom: 8 }} disabled={busy}
              onClick={() => setCommittee(committee.filter((_, j) => j !== i))}>{tr('Remove', lang)}</button>
          </div>
        ))}
        <button className="ghost" disabled={busy}
          onClick={() => setCommittee([...committee, { name: '', role: '' }])}>{bi('Add a member', 'সদস্য যোগ করুন', lang)}</button>
        {' '}
        <button disabled={busy}
          onClick={() => run(bi('Saving the committee', 'কমিটি সংরক্ষণ', lang), () => saveCommittee(committee))}>
          {bi('Save the committee', 'কমিটি সংরক্ষণ করুন', lang)}
        </button>
      </div>

      <div className="card">
        <h2>{bi('Teachers and staff', 'শিক্ষক ও কর্মচারী', lang)}</h2>
        <p style={{ ...muted, fontSize: 13, marginTop: 0 }}>
          {bi('Tick who appears on the public page. Only the name, the Bangla name, the designation and the subject are published — never a phone number, an index number, a pay scale or a bank account. Anyone who has left is not offered at all.', 'পাবলিক পেজে কারা দেখা যাবেন তা টিক দিন। শুধু নাম, বাংলা নাম, পদবি ও বিষয় প্রকাশ করা হয় — ফোন নম্বর, ইনডেক্স নম্বর, বেতন স্কেল বা ব্যাংক হিসাব কখনোই নয়। যারা চলে গেছেন তাঁদের দেখানোই হয় না।', lang)}
        </p>
        <p style={{ ...muted, fontSize: 13 }}>
          {bi('A photograph on a public page can be found by anyone, for as long as it is up. Please ask each person before you put their face on it.', 'পাবলিক পেজের ছবি যতদিন থাকবে, যে কেউ তা খুঁজে পেতে পারে। কারো ছবি দেওয়ার আগে অনুগ্রহ করে তাঁর অনুমতি নিন।', lang)}
        </p>

        <label style={{ display: 'block', margin: '10px 0' }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={withPhotos}
            onChange={(e) => setWithPhotos(e.target.checked)} />
          {' '}{bi('Include photographs', 'ছবিসহ প্রকাশ করুন', lang)}
        </label>

        {staffRows.length === 0 ? (
          <p style={muted}>{bi('No staff records to show.', 'দেখানোর মতো কোনো শিক্ষক-কর্মচারীর তথ্য নেই।', lang)}</p>
        ) : (
          <>
            <div style={{ margin: '10px 0' }}>
              <button className="ghost" disabled={busy}
                onClick={() => setOnPage(new Set(staffRows.map((r) => r.staffId)))}>
                {bi('Tick everyone', 'সবাইকে টিক দিন', lang)}
              </button>
              {' '}
              <button className="ghost" disabled={busy}
                onClick={() => setOnPage(new Set())}>{bi('Tick nobody', 'কারো টিক রাখবেন না', lang)}</button>
            </div>

            <div style={{ display: 'grid', gap: 2 }}>
              {staffRows.map((r) => (
                <label key={r.staffId}
                  style={{ display: 'flex', gap: 8, alignItems: 'baseline', padding: '3px 0' }}>
                  <input type="checkbox" style={{ width: 'auto' }}
                    checked={onPage.has(r.staffId)}
                    onChange={() => setOnPage((was) => {
                      const next = new Set(was);
                      if (next.has(r.staffId)) next.delete(r.staffId);
                      else next.add(r.staffId);
                      return next;
                    })} />
                  <span style={{ flex: '1 1 auto', minWidth: 0 }}>
                    {studentDisplayName(r, lang)}
                    {r.designation ? (
                      <span style={{ ...muted, fontSize: 13 }}> — {tr(r.designation, lang)}</span>
                    ) : null}
                    {changedIds.has(r.staffId) ? (
                      <span className="pub-drift-tag"
                        title={bi('This record has been edited since the list was published.', 'তালিকা প্রকাশের পর এই তথ্য সম্পাদনা করা হয়েছে।', lang)}>
                        {bi('edited', 'সম্পাদিত', lang)}
                      </span>
                    ) : null}
                  </span>
                  <span style={{ ...muted, fontSize: 12 }}>
                    {r.staffType === 'NON_TEACHING' ? bi('Support', 'সহায়ক কর্মী', lang) : bi('Teaching', 'শিক্ষক', lang)}
                  </span>
                </label>
              ))}
            </div>

            <p style={{ ...muted, fontSize: 13 }}>
              {bi(`${willShow} of ${staffRows.length} will be shown.`, `${fmtNum(staffRows.length, lang)} জনের মধ্যে ${fmtNum(willShow, lang)} জনকে দেখানো হবে।`, lang)}
            </p>

            {hasDrift(drift) ? (
              <p className="callout" style={{ display: 'block' }}>
                {lang === 'bn' ? (
                  <>
                    {drift.changed.length > 0 ? (
                      <>
                        <strong>
                          এই তালিকা প্রকাশের পর {drift.changed.length === 1
                            ? 'একটি তথ্য'
                            : `${fmtNum(drift.changed.length, lang)}টি তথ্য`}
                          {' '}সম্পাদনা করা হয়েছে:
                        </strong>
                        {' '}{drift.changed.map((c) => studentDisplayName(c.name, lang)).join(', ')}।{' '}
                        পাবলিক পেজে এখনো পুরোনো লেখাই আছে।
                      </>
                    ) : null}
                    {drift.departed.length > 0 ? (
                      <>
                        {drift.changed.length > 0 ? ' ' : null}
                        <strong>
                          {drift.departed.length === 1
                            ? 'একজন ব্যক্তি'
                            : `${fmtNum(drift.departed.length, lang)} জন ব্যক্তি`}
                          {' '}পাবলিক পেজে আছেন, কিন্তু আর কর্মরত নেই:
                        </strong>
                        {' '}{drift.departed.map((c) => studentDisplayName(c.name, lang)).join(', ')}।
                      </>
                    ) : null}
                    {' '}ঠিক করতে <strong>শিক্ষক-কর্মচারীর তালিকা সংরক্ষণ করুন</strong> চাপুন।
                  </>
                ) : (
                  <>
                    {drift.changed.length > 0 ? (
                      <>
                        <strong>
                          {drift.changed.length === 1
                            ? 'One record has'
                            : `${drift.changed.length} records have`}
                          {' '}been edited since this list was published:
                        </strong>
                        {' '}{drift.changed.map((c) => c.name).join(', ')}.{' '}
                        The public page still shows the old wording.
                      </>
                    ) : null}
                    {drift.departed.length > 0 ? (
                      <>
                        {drift.changed.length > 0 ? ' ' : null}
                        <strong>
                          {drift.departed.length === 1
                            ? 'One person is'
                            : `${drift.departed.length} people are`}
                          {' '}on the public page but no longer on the staff:
                        </strong>
                        {' '}{drift.departed.map((c) => c.name).join(', ')}.
                      </>
                    ) : null}
                    {' '}Press <strong>Save the staff list</strong> to put it right.
                  </>
                )}
              </p>
            ) : null}

            <button disabled={busy} onClick={publishStaff}>
              {bi('Save the staff list', 'শিক্ষক-কর্মচারীর তালিকা সংরক্ষণ করুন', lang)}
            </button>
          </>
        )}
      </div>

      <div className="card">
        <h2>{bi('Where the school is', 'বিদ্যালয়ের অবস্থান', lang)}</h2>
        <p style={{ ...muted, fontSize: 13, marginTop: 0 }}>
          {bi('The address itself comes from the card above. A map link is optional: paste one from Google Maps and the public page will use it, otherwise it searches for the address. It must start with https.', 'ঠিকানাটি উপরের কার্ড থেকেই আসে। মানচিত্রের লিংক ঐচ্ছিক: গুগল ম্যাপস থেকে একটি লিংক বসালে পাবলিক পেজ সেটিই ব্যবহার করবে, নইলে ঠিকানা খুঁজে নেবে। লিংকটি https দিয়ে শুরু হতে হবে।', lang)}
        </p>
        <label>{bi('Landmark', 'নিকটস্থ পরিচিত স্থান', lang)}<input style={field} value={place.landmark}
          placeholder={bi('Beside the union parishad office', 'ইউনিয়ন পরিষদ কার্যালয়ের পাশে', lang)}
          onChange={(e) => setPlace({ ...place, landmark: e.target.value })} /></label>
        <label>{bi('Map link', 'মানচিত্রের লিংক', lang)}<input style={field} value={place.mapUrl}
          placeholder="https://maps.app.goo.gl/..."
          onChange={(e) => setPlace({ ...place, mapUrl: e.target.value })} /></label>
        <button disabled={busy}
          onClick={() => run(bi('Saving the location', 'অবস্থান সংরক্ষণ', lang), () => savePlace(place))}>
          {bi('Save the location', 'অবস্থান সংরক্ষণ করুন', lang)}
        </button>
      </div>

      <div className="card">
        <h2>{bi('Photographs', 'ছবিসমূহ', lang)}</h2>
        <p style={{ ...muted, fontSize: 13, marginTop: 0 }}>
          {bi('These run as a carousel at the top of the public page. Each one is shrunk to fit and stored with the school, so keep the number small: the page is read on a phone on a village line, and every picture is paid for by whoever opens it.', 'এগুলো পাবলিক পেজের উপরে একের পর এক ঘুরে দেখানো হয়। প্রতিটি ছবি ছোট করে বিদ্যালয়ের সাথেই সংরক্ষণ করা হয়, তাই সংখ্যা কম রাখুন: পেজটি গ্রামের ধীর সংযোগে ফোনে পড়া হয়, আর প্রতিটি ছবির খরচ যিনি খোলেন তাঁকেই দিতে হয়।', lang)}
        </p>
        <label>{bi('Picture', 'ছবি', lang)}<input type="file" accept="image/*" style={field}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            setBusy(true); setProblem(''); setSaid('');
            try {
              setPicture({ ...picture, jpeg: await fileToSlide(file) });
            } catch (err) {
              setProblem(err instanceof Error ? err.message : bi('That picture could not be read.', 'ছবিটি পড়া যায়নি।', lang));
            } finally {
              setBusy(false);
            }
          }} /></label>
        {picture.jpeg ? (
          <img src={picture.jpeg} alt="" style={{ width: '100%', borderRadius: 9, marginBottom: 8 }} />
        ) : null}
        <label>{bi('Caption', 'ছবির বর্ণনা', lang)}<input style={field} value={picture.caption}
          placeholder={bi('The school building', 'বিদ্যালয় ভবন', lang)}
          onChange={(e) => setPicture({ ...picture, caption: e.target.value })} /></label>
        <button disabled={busy || !picture.jpeg}
          onClick={() => run(bi('Adding the picture', 'ছবি যোগ করা', lang), addPicture)}>{bi('Add this picture', 'এই ছবিটি যোগ করুন', lang)}</button>

        {slides.map((s) => (
          <div key={s.slideId} style={{ ...row, display: 'flex', gap: 10, alignItems: 'center' }}>
            <img src={s.jpeg} alt="" style={{ width: 96, borderRadius: 7, flex: '0 0 auto' }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div>{s.caption || <span style={muted}>{bi('No caption', 'বর্ণনা নেই', lang)}</span>}</div>
              <div style={{ ...muted, fontSize: 13 }}>{bi(`Position ${s.order}`, `অবস্থান ${fmtNum(s.order, lang)}`, lang)}</div>
            </div>
            <button className="ghost" disabled={busy}
              onClick={() => run(bi('Removing the picture', 'ছবি সরিয়ে ফেলা', lang), () => deleteSlide(s.slideId))}>
              {tr('Remove', lang)}
            </button>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>{bi('Notices', 'নোটিশসমূহ', lang)}</h2>
        <label>{bi('Title', 'শিরোনাম', lang)}<input style={field} value={notice.title}
          onChange={(e) => setNotice({ ...notice, title: e.target.value })} /></label>
        <label>{bi('Dated', 'তারিখ', lang)}<input style={field} type="date" value={notice.date}
          onChange={(e) => setNotice({ ...notice, date: e.target.value })} /></label>
        <label>{bi('Notice', 'নোটিশ', lang)}<textarea style={{ ...field, minHeight: 90 }} value={notice.body}
          onChange={(e) => setNotice({ ...notice, body: e.target.value })} /></label>
        <label>{bi('Title in Bangla (optional)', 'বাংলায় শিরোনাম (ঐচ্ছিক)', lang)}<input style={field} value={notice.titleBn ?? ''}
          onChange={(e) => setNotice({ ...notice, titleBn: e.target.value })} /></label>
        <label>{bi('Notice in Bangla (optional)', 'বাংলায় নোটিশ (ঐচ্ছিক)', lang)}<textarea style={{ ...field, minHeight: 90 }} value={notice.bodyBn ?? ''}
          onChange={(e) => setNotice({ ...notice, bodyBn: e.target.value })} /></label>
        <p style={{ ...muted, fontSize: 13, marginTop: 0 }}>
          {bi('The Bangla version shows when the public page is in Bangla. Leave blank to show the text above in both languages.', 'পাবলিক পেজ বাংলায় থাকলে বাংলা সংস্করণটি দেখাবে। খালি রাখলে উপরের লেখাই দুই ভাষায় দেখাবে।', lang)}
        </p>
        <label style={{ display: 'block', marginBottom: 8 }}>
          <input type="checkbox" checked={notice.pinned}
                 onChange={(e) => setNotice({ ...notice, pinned: e.target.checked })} />
          {' '}{bi('Keep at the top', 'সবার উপরে রাখুন', lang)}
        </label>
        <button disabled={busy || !notice.title.trim()}
                onClick={() => run(bi('Saving the notice', 'নোটিশ সংরক্ষণ', lang), async () => {
                  await saveNotice(notice);
                  setNotice(blankNotice());
                  return bi('The notice is up.', 'নোটিশটি প্রকাশ করা হয়েছে।', lang);
                })}>
          {notice.noticeId ? bi('Save the changes', 'পরিবর্তন সংরক্ষণ করুন', lang) : bi('Put this notice up', 'এই নোটিশটি প্রকাশ করুন', lang)}
        </button>
        {notice.noticeId ? (
          <button style={{ marginLeft: 8 }} onClick={() => setNotice(blankNotice())}>
            {bi('New notice instead', 'বরং নতুন নোটিশ', lang)}
          </button>
        ) : null}

        {notices.map((n) => (
          <div key={n.noticeId} style={row}>
            <strong>{n.title}</strong>{n.pinned ? <span style={muted}>{bi(' · pinned', ' · উপরে রাখা', lang)}</span> : null}
            <div style={{ ...muted, fontSize: 13 }}>{fmtNum(n.date, lang)}</div>
            <button style={{ marginTop: 6 }} onClick={() => setNotice(n)}>{tr('Edit', lang)}</button>
            <button style={{ marginTop: 6, marginLeft: 8 }} disabled={busy}
                    onClick={() => {
                      if (!window.confirm(bi(`Take down "${n.title}"?`, `"${n.title}" সরিয়ে ফেলবেন?`, lang))) return;
                      run(bi('Taking the notice down', 'নোটিশ সরিয়ে ফেলা', lang), () => deleteNotice(n.noticeId));
                    }}>
              {bi('Take down', 'সরিয়ে ফেলুন', lang)}
            </button>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>{bi('Events', 'অনুষ্ঠানসমূহ', lang)}</h2>
        <label>{bi('Title', 'শিরোনাম', lang)}<input style={field} value={event.title}
          onChange={(e) => setEvent({ ...event, title: e.target.value })} /></label>
        <label>{bi('From', 'শুরু', lang)}<input style={field} type="date" value={event.date}
          onChange={(e) => setEvent({ ...event, date: e.target.value })} /></label>
        <label>{bi('To (leave blank for one day)', 'শেষ (এক দিনের হলে খালি রাখুন)', lang)}<input style={field} type="date" value={event.endDate}
          onChange={(e) => setEvent({ ...event, endDate: e.target.value })} /></label>
        <label>{bi('Place', 'স্থান', lang)}<input style={field} value={event.place}
          onChange={(e) => setEvent({ ...event, place: e.target.value })} /></label>
        <label>{bi('Details', 'বিস্তারিত', lang)}<textarea style={{ ...field, minHeight: 70 }} value={event.detail}
          onChange={(e) => setEvent({ ...event, detail: e.target.value })} /></label>
        <label>{bi('Title in Bangla (optional)', 'বাংলায় শিরোনাম (ঐচ্ছিক)', lang)}<input style={field} value={event.titleBn ?? ''}
          onChange={(e) => setEvent({ ...event, titleBn: e.target.value })} /></label>
        <label>{bi('Place in Bangla (optional)', 'বাংলায় স্থান (ঐচ্ছিক)', lang)}<input style={field} value={event.placeBn ?? ''}
          onChange={(e) => setEvent({ ...event, placeBn: e.target.value })} /></label>
        <label>{bi('Details in Bangla (optional)', 'বাংলায় বিস্তারিত (ঐচ্ছিক)', lang)}<textarea style={{ ...field, minHeight: 70 }} value={event.detailBn ?? ''}
          onChange={(e) => setEvent({ ...event, detailBn: e.target.value })} /></label>
        <button disabled={busy || !event.title.trim()}
                onClick={() => run(bi('Saving the event', 'অনুষ্ঠান সংরক্ষণ', lang), async () => {
                  await saveEvent(event);
                  setEvent(blankEvent());
                  return bi('The event is up.', 'অনুষ্ঠানটি প্রকাশ করা হয়েছে।', lang);
                })}>
          {event.eventId ? bi('Save the changes', 'পরিবর্তন সংরক্ষণ করুন', lang) : bi('Put this event up', 'এই অনুষ্ঠানটি প্রকাশ করুন', lang)}
        </button>
        {event.eventId ? (
          <button style={{ marginLeft: 8 }} onClick={() => setEvent(blankEvent())}>
            {bi('New event instead', 'বরং নতুন অনুষ্ঠান', lang)}
          </button>
        ) : null}

        {events.map((e) => (
          <div key={e.eventId} style={row}>
            <strong>{e.title}</strong>
            <div style={{ ...muted, fontSize: 13 }}>
              {fmtNum(e.date, lang)}{e.endDate && e.endDate !== e.date ? ` – ${fmtNum(e.endDate, lang)}` : ''}
              {e.place ? ` · ${e.place}` : ''}
            </div>
            <button style={{ marginTop: 6 }} onClick={() => setEvent(e)}>{tr('Edit', lang)}</button>
            <button style={{ marginTop: 6, marginLeft: 8 }} disabled={busy}
                    onClick={() => {
                      if (!window.confirm(bi(`Take down "${e.title}"?`, `"${e.title}" সরিয়ে ফেলবেন?`, lang))) return;
                      run(bi('Taking the event down', 'অনুষ্ঠান সরিয়ে ফেলা', lang), () => deleteEvent(e.eventId));
                    }}>
              {bi('Take down', 'সরিয়ে ফেলুন', lang)}
            </button>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>{tr('Exams', lang)}</h2>
        <p style={{ ...muted, marginTop: 0 }}>
          {bi("The routine is a timetable and goes up as it is. Results are per student: a family needs the class, the roll number and the student's date of birth or registration number to see one.", 'রুটিন একটি সময়সূচি, যেমন আছে তেমনই প্রকাশ হয়। ফলাফল শিক্ষার্থী অনুযায়ী: দেখতে পরিবারের শ্রেণি, রোল নম্বর ও শিক্ষার্থীর জন্মতারিখ বা রেজিস্ট্রেশন নম্বর লাগবে।', lang)}
        </p>
        {problem ? <p style={{ color: 'var(--bad)' }}>{problem}</p> : null}
        {said ? <p style={{ color: 'var(--accent)' }}>{said}</p> : null}
        {exams.map((x) => {
          const s = sharedFor(x.examId);
          return (
            <div key={x.examId} style={row}>
              <strong>{trExamName(x.examName, lang)} {fmtNum(x.examYear, lang)}</strong>
              <div style={{ ...muted, fontSize: 13, marginBottom: 6 }}>
                {bi('Routine:', 'রুটিন:', lang)} {s?.routineShared ? bi('on the public page', 'পাবলিক পেজে আছে', lang) : bi('not shared', 'প্রকাশ করা হয়নি', lang)}
                {' · '}
                {bi('Results:', 'ফলাফল:', lang)} {s?.resultsShared ? bi('on the public page', 'পাবলিক পেজে আছে', lang) : bi('not shared', 'প্রকাশ করা হয়নি', lang)}
              </div>
              <div style={{ ...muted, fontSize: 13, marginBottom: 6 }}>
                {s?.publishDate
                  ? bi(`Results due: ${publishDueText(s)}`, `ফলাফল প্রকাশ: ${fmtNum(publishDueText(s), lang)}`, lang)
                  : bi('No publication date announced', 'প্রকাশের কোনো তারিখ ঘোষণা করা হয়নি', lang)}
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'end', marginBottom: 8, flexWrap: 'wrap' }}>
                <label style={{ margin: 0 }}>{bi('Results due on', 'ফলাফল প্রকাশের তারিখ', lang)}
                  <input type="date" style={{ ...field, width: 170 }}
                         value={dueFor(x.examId).date}
                         onChange={(ev) => setDueFor(x.examId, { ...dueFor(x.examId), date: ev.target.value })} />
                </label>
                <label style={{ margin: 0 }}>{bi('at', 'সময়', lang)}
                  <input type="time" style={{ ...field, width: 130 }}
                         value={dueFor(x.examId).time}
                         onChange={(ev) => setDueFor(x.examId, { ...dueFor(x.examId), time: ev.target.value })} />
                </label>
                <button disabled={busy} onClick={() => saveDue(x)}>
                  {dueFor(x.examId).date ? bi('Announce it', 'ঘোষণা করুন', lang) : bi('Clear it', 'মুছে ফেলুন', lang)}
                </button>
              </div>
              <button disabled={busy} onClick={() => toggleRoutine(x)}>
                {s?.routineShared ? bi('Take the routine down', 'রুটিন সরিয়ে ফেলুন', lang) : bi('Share the routine', 'রুটিন প্রকাশ করুন', lang)}
              </button>
              <button style={{ marginLeft: 8 }} disabled={busy} onClick={() => toggleResults(x)}>
                {s?.resultsShared ? bi('Take the results down', 'ফলাফল সরিয়ে ফেলুন', lang) : bi('Share the results', 'ফলাফল প্রকাশ করুন', lang)}
              </button>
              {s?.resultsShared && (
                <button
                  style={{ marginLeft: 8 }}
                  className="ghost"
                  disabled={busy}
                  onClick={() => refreshResults(x)}
                >
                  {bi('Refresh shared results', 'প্রকাশিত ফলাফল হালনাগাদ করুন', lang)}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
