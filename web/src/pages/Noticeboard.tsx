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
  noticeId: '', title: '', body: '', date: new Date().toISOString().slice(0, 10), pinned: false,
});

const blankEvent = (): SchoolEvent => ({
  eventId: '', title: '', date: new Date().toISOString().slice(0, 10),
  endDate: '', place: '', detail: '',
});

const BLANK_SCHOOL: PublicSchool = {
  schoolName: '', schoolNameBn: '', address: '', eiin: '', headTeacher: '',
  sessionLabel: '', phone: '', email: '',
};

export default function Noticeboard() {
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
        setProblem('Could not read the noticeboard.');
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
      setSaid(note || `${what} done.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setProblem(
        msg
          ? `${what} failed: ${msg}`
          : `${what} was refused. Only an administrator may change the public page.`,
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
      setSaid('Counted. Nothing is on the public page until you save it.');
    } catch {
      setProblem('The records could not be counted just now.');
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
    await run('Saving the staff list', async () => {
      const chosen = staffRows.filter((r) => onPage.has(r.staffId));
      const photos = withPhotos
        ? await getStaffPhotos(chosen.map((r) => r.staffId))
        : {};
      const { published, removed } = await savePublicStaffList(
        chosen.map((r) => ({ staffId: r.staffId, row: r, jpeg: photos[r.staffId] })),
      );
      return removed
        ? `${published} shown on the public page, ${removed} taken off it.`
        : `${published} shown on the public page.`;
    });
  }

  async function addPicture() {
    if (!picture.jpeg) throw new Error('no picture');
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
    await run(date ? 'Saving the date' : 'Clearing the date', async () => {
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
        ? 'The public page now says when the results are due.'
        : 'The date is off the public page.';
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
    await run(on ? 'Sharing the routine' : 'Taking the routine down', async () => {
      const routine = on ? await getRoutine(exam.examId) : (now?.routine ?? []);
      if (on && routine.length === 0) {
        return 'That exam has no routine yet, so there is nothing to show.';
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
      return on ? 'The routine is on the public page.' : 'The routine is off the public page.';
    });
  }

  function formatShareReport(report: Awaited<ReturnType<typeof syncExamResultsToPublic>>) {
    if (report.skipped.length) {
      const names = report.skipped
        .slice(0, 5)
        .map((s) => `${s.fullName} (${s.className}, roll ${s.rollNo})`)
        .join('; ');
      return `${report.shared} results shared. ${report.skipped.length} could NOT be ` +
        `shared, having neither a date of birth nor a registration number: ${names}` +
        `${report.skipped.length > 5 ? ', and others' : ''}. Fill one in and share again.`;
    }
    return `${report.shared} results are on the public page.`;
  }

  async function toggleResults(exam: Exam) {
    const now = sharedFor(exam.examId);
    const on = !(now?.resultsShared ?? false);
    if (on && !window.confirm(
      `Put the ${exam.examName} results on the public page?\n\n` +
      'Anyone who knows a student’s class, roll number and date of birth ' +
      '(or registration number) will be able to read that student’s marks ' +
      'without signing in.',
    )) return;

    await run(on ? 'Sharing the results' : 'Taking the results down', async () => {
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
        return `Taken down. ${gone} result${gone === 1 ? '' : 's'} removed from the public page.`;
      }

      const report = await syncExamResultsToPublic(exam, classes, now);
      return formatShareReport(report);
    });
  }

  async function refreshResults(exam: Exam) {
    const now = sharedFor(exam.examId);
    await run('Updating shared results', async () => {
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
        <h1>The public page</h1>
        <p style={{ ...muted, marginTop: 0 }}>
          Everything on this screen can be read by anyone, with no account.
          Nothing reaches the public page except by a button here.{' '}
          <Link to="/p" target="_blank" rel="noreferrer">See it as the public sees it</Link>.
        </p>
        {problem ? <p style={{ color: 'var(--bad)' }}>{problem}</p> : null}
        {said ? <p style={{ color: 'var(--accent)' }}>{said}</p> : null}
        {busy ? <p style={muted}>Working…</p> : null}
      </div>

      <div className="card">
        <h2>The school's own card</h2>
        <label>Name<input style={field} value={school.schoolName}
          onChange={(e) => setSchool({ ...school, schoolName: e.target.value })} /></label>
        <label>Name in Bangla<input style={field} lang="bn" value={school.schoolNameBn ?? ''}
          placeholder="মঠখোলা বহুমুখী উচ্চ বিদ্যালয়"
          onChange={(e) => setSchool({ ...school, schoolNameBn: e.target.value })} /></label>
        <label>Address<input style={field} value={school.address}
          onChange={(e) => setSchool({ ...school, address: e.target.value })} /></label>
        <label>Address in Bangla<input style={field} lang="bn" value={school.addressBn ?? ''}
          placeholder="মঠখোলা, পাকুন্দিয়া, কিশোরগঞ্জ"
          onChange={(e) => setSchool({ ...school, addressBn: e.target.value })} /></label>
        <label>EIIN<input style={field} value={school.eiin}
          onChange={(e) => setSchool({ ...school, eiin: e.target.value })} /></label>
        <label>Head teacher<input style={field} value={school.headTeacher}
          onChange={(e) => setSchool({ ...school, headTeacher: e.target.value })} /></label>
        <label>Session<input style={field} value={school.sessionLabel}
          onChange={(e) => setSchool({ ...school, sessionLabel: e.target.value })} /></label>
        <label>Telephone<input style={field} value={school.phone}
          onChange={(e) => setSchool({ ...school, phone: e.target.value })} /></label>
        <label>Email<input style={field} value={school.email}
          onChange={(e) => setSchool({ ...school, email: e.target.value })} /></label>
        <button disabled={busy}
                onClick={() => run('Saving the card', () => savePublicSchool(school))}>
          Save the card
        </button>
      </div>

      <div className="card">
        <h2>The school in figures</h2>
        <p style={{ ...muted, fontSize: 13, marginTop: 0 }}>
          These four numbers are <strong>copied</strong> onto the public page.
          They are not a live count: the public page has no sign-in and must
          never be able to count the children itself. "Count them now" fills
          the boxes from the records; nothing is published until you save.
        </p>
        <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))' }}>
          <label>Students<input style={field} type="number" min={0} value={figures.students}
            onChange={(e) => setFigures({ ...figures, students: Number(e.target.value) })} /></label>
          <label>Teachers<input style={field} type="number" min={0} value={figures.teachers}
            onChange={(e) => setFigures({ ...figures, teachers: Number(e.target.value) })} /></label>
          <label>Other staff<input style={field} type="number" min={0} value={figures.nonTeaching}
            onChange={(e) => setFigures({ ...figures, nonTeaching: Number(e.target.value) })} /></label>
          <label>Classes<input style={field} type="number" min={0} value={figures.classes}
            onChange={(e) => setFigures({ ...figures, classes: Number(e.target.value) })} /></label>
        </div>
        <label>Counted on<input style={field} type="date" value={figures.countedOn}
          onChange={(e) => setFigures({ ...figures, countedOn: e.target.value })} /></label>
        <button className="ghost" disabled={busy}
                onClick={countNow}>Count them now</button>
        {' '}
        <button disabled={busy}
                onClick={() => run('Saving the figures', () => saveFigures(figures))}>
          Save the figures
        </button>
      </div>

      <div className="card">
        <h2>Managing committee</h2>
        <p style={{ ...muted, fontSize: 13, marginTop: 0 }}>
          Shown on the public page in this order. A row with no name is dropped
          when you save, so clearing a name is how you remove somebody.
        </p>
        {committee.map((m, i) => (
          <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
            <label style={{ flex: '2 1 160px' }}>Name<input style={field} value={m.name}
              onChange={(e) => setCommittee(committee.map((r, j) =>
                j === i ? { ...r, name: e.target.value } : r))} /></label>
            <label style={{ flex: '2 1 160px' }}>Role<input style={field} value={m.role}
              onChange={(e) => setCommittee(committee.map((r, j) =>
                j === i ? { ...r, role: e.target.value } : r))} /></label>
            <button className="ghost" style={{ marginBottom: 8 }} disabled={busy}
              onClick={() => setCommittee(committee.filter((_, j) => j !== i))}>Remove</button>
          </div>
        ))}
        <button className="ghost" disabled={busy}
          onClick={() => setCommittee([...committee, { name: '', role: '' }])}>Add a member</button>
        {' '}
        <button disabled={busy}
          onClick={() => run('Saving the committee', () => saveCommittee(committee))}>
          Save the committee
        </button>
      </div>

      <div className="card">
        <h2>Teachers and staff</h2>
        <p style={{ ...muted, fontSize: 13, marginTop: 0 }}>
          Tick who appears on the public page. Only the name, the Bangla name,
          the designation and the subject are published — never a phone number,
          an index number, a pay scale or a bank account. Anyone who has left
          is not offered at all.
        </p>
        <p style={{ ...muted, fontSize: 13 }}>
          A photograph on a public page can be found by anyone, for as long as
          it is up. Please ask each person before you put their face on it.
        </p>

        <label style={{ display: 'block', margin: '10px 0' }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={withPhotos}
            onChange={(e) => setWithPhotos(e.target.checked)} />
          {' '}Include photographs
        </label>

        {staffRows.length === 0 ? (
          <p style={muted}>No staff records to show.</p>
        ) : (
          <>
            <div style={{ margin: '10px 0' }}>
              <button className="ghost" disabled={busy}
                onClick={() => setOnPage(new Set(staffRows.map((r) => r.staffId)))}>
                Tick everyone
              </button>
              {' '}
              <button className="ghost" disabled={busy}
                onClick={() => setOnPage(new Set())}>Tick nobody</button>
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
                    {r.fullName}
                    {r.designation ? (
                      <span style={{ ...muted, fontSize: 13 }}> — {r.designation}</span>
                    ) : null}
                    {changedIds.has(r.staffId) ? (
                      <span className="pub-drift-tag"
                        title="This record has been edited since the list was published.">
                        edited
                      </span>
                    ) : null}
                  </span>
                  <span style={{ ...muted, fontSize: 12 }}>
                    {r.staffType === 'NON_TEACHING' ? 'Support' : 'Teaching'}
                  </span>
                </label>
              ))}
            </div>

            <p style={{ ...muted, fontSize: 13 }}>
              {willShow} of {staffRows.length} will be shown.
            </p>

            {hasDrift(drift) ? (
              <p className="callout" style={{ display: 'block' }}>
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
              </p>
            ) : null}

            <button disabled={busy} onClick={publishStaff}>
              Save the staff list
            </button>
          </>
        )}
      </div>

      <div className="card">
        <h2>Where the school is</h2>
        <p style={{ ...muted, fontSize: 13, marginTop: 0 }}>
          The address itself comes from the card above. A map link is optional:
          paste one from Google Maps and the public page will use it, otherwise
          it searches for the address. It must start with https.
        </p>
        <label>Landmark<input style={field} value={place.landmark}
          placeholder="Beside the union parishad office"
          onChange={(e) => setPlace({ ...place, landmark: e.target.value })} /></label>
        <label>Map link<input style={field} value={place.mapUrl}
          placeholder="https://maps.app.goo.gl/..."
          onChange={(e) => setPlace({ ...place, mapUrl: e.target.value })} /></label>
        <button disabled={busy}
          onClick={() => run('Saving the location', () => savePlace(place))}>
          Save the location
        </button>
      </div>

      <div className="card">
        <h2>Photographs</h2>
        <p style={{ ...muted, fontSize: 13, marginTop: 0 }}>
          These run as a carousel at the top of the public page. Each one is
          shrunk to fit and stored with the school, so keep the number small:
          the page is read on a phone on a village line, and every picture is
          paid for by whoever opens it.
        </p>
        <label>Picture<input type="file" accept="image/*" style={field}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            setBusy(true); setProblem(''); setSaid('');
            try {
              setPicture({ ...picture, jpeg: await fileToSlide(file) });
            } catch (err) {
              setProblem(err instanceof Error ? err.message : 'That picture could not be read.');
            } finally {
              setBusy(false);
            }
          }} /></label>
        {picture.jpeg ? (
          <img src={picture.jpeg} alt="" style={{ width: '100%', borderRadius: 9, marginBottom: 8 }} />
        ) : null}
        <label>Caption<input style={field} value={picture.caption}
          placeholder="The school building"
          onChange={(e) => setPicture({ ...picture, caption: e.target.value })} /></label>
        <button disabled={busy || !picture.jpeg}
          onClick={() => run('Adding the picture', addPicture)}>Add this picture</button>

        {slides.map((s) => (
          <div key={s.slideId} style={{ ...row, display: 'flex', gap: 10, alignItems: 'center' }}>
            <img src={s.jpeg} alt="" style={{ width: 96, borderRadius: 7, flex: '0 0 auto' }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div>{s.caption || <span style={muted}>No caption</span>}</div>
              <div style={{ ...muted, fontSize: 13 }}>Position {s.order}</div>
            </div>
            <button className="ghost" disabled={busy}
              onClick={() => run('Removing the picture', () => deleteSlide(s.slideId))}>
              Remove
            </button>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>Notices</h2>
        <label>Title<input style={field} value={notice.title}
          onChange={(e) => setNotice({ ...notice, title: e.target.value })} /></label>
        <label>Dated<input style={field} type="date" value={notice.date}
          onChange={(e) => setNotice({ ...notice, date: e.target.value })} /></label>
        <label>Notice<textarea style={{ ...field, minHeight: 90 }} value={notice.body}
          onChange={(e) => setNotice({ ...notice, body: e.target.value })} /></label>
        <label style={{ display: 'block', marginBottom: 8 }}>
          <input type="checkbox" checked={notice.pinned}
                 onChange={(e) => setNotice({ ...notice, pinned: e.target.checked })} />
          {' '}Keep at the top
        </label>
        <button disabled={busy || !notice.title.trim()}
                onClick={() => run('Saving the notice', async () => {
                  await saveNotice(notice);
                  setNotice(blankNotice());
                  return 'The notice is up.';
                })}>
          {notice.noticeId ? 'Save the changes' : 'Put this notice up'}
        </button>
        {notice.noticeId ? (
          <button style={{ marginLeft: 8 }} onClick={() => setNotice(blankNotice())}>
            New notice instead
          </button>
        ) : null}

        {notices.map((n) => (
          <div key={n.noticeId} style={row}>
            <strong>{n.title}</strong>{n.pinned ? <span style={muted}> · pinned</span> : null}
            <div style={{ ...muted, fontSize: 13 }}>{n.date}</div>
            <button style={{ marginTop: 6 }} onClick={() => setNotice(n)}>Edit</button>
            <button style={{ marginTop: 6, marginLeft: 8 }} disabled={busy}
                    onClick={() => {
                      if (!window.confirm(`Take down "${n.title}"?`)) return;
                      run('Taking the notice down', () => deleteNotice(n.noticeId));
                    }}>
              Take down
            </button>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>Events</h2>
        <label>Title<input style={field} value={event.title}
          onChange={(e) => setEvent({ ...event, title: e.target.value })} /></label>
        <label>From<input style={field} type="date" value={event.date}
          onChange={(e) => setEvent({ ...event, date: e.target.value })} /></label>
        <label>To (leave blank for one day)<input style={field} type="date" value={event.endDate}
          onChange={(e) => setEvent({ ...event, endDate: e.target.value })} /></label>
        <label>Place<input style={field} value={event.place}
          onChange={(e) => setEvent({ ...event, place: e.target.value })} /></label>
        <label>Details<textarea style={{ ...field, minHeight: 70 }} value={event.detail}
          onChange={(e) => setEvent({ ...event, detail: e.target.value })} /></label>
        <button disabled={busy || !event.title.trim()}
                onClick={() => run('Saving the event', async () => {
                  await saveEvent(event);
                  setEvent(blankEvent());
                  return 'The event is up.';
                })}>
          {event.eventId ? 'Save the changes' : 'Put this event up'}
        </button>
        {event.eventId ? (
          <button style={{ marginLeft: 8 }} onClick={() => setEvent(blankEvent())}>
            New event instead
          </button>
        ) : null}

        {events.map((e) => (
          <div key={e.eventId} style={row}>
            <strong>{e.title}</strong>
            <div style={{ ...muted, fontSize: 13 }}>
              {e.date}{e.endDate && e.endDate !== e.date ? ` – ${e.endDate}` : ''}
              {e.place ? ` · ${e.place}` : ''}
            </div>
            <button style={{ marginTop: 6 }} onClick={() => setEvent(e)}>Edit</button>
            <button style={{ marginTop: 6, marginLeft: 8 }} disabled={busy}
                    onClick={() => {
                      if (!window.confirm(`Take down "${e.title}"?`)) return;
                      run('Taking the event down', () => deleteEvent(e.eventId));
                    }}>
              Take down
            </button>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>Exams</h2>
        <p style={{ ...muted, marginTop: 0 }}>
          The routine is a timetable and goes up as it is. Results are per
          student: a family needs the class, the roll number and the student's
          date of birth or registration number to see one.
        </p>
        {problem ? <p style={{ color: 'var(--bad)' }}>{problem}</p> : null}
        {said ? <p style={{ color: 'var(--accent)' }}>{said}</p> : null}
        {exams.map((x) => {
          const s = sharedFor(x.examId);
          return (
            <div key={x.examId} style={row}>
              <strong>{x.examName} {x.examYear}</strong>
              <div style={{ ...muted, fontSize: 13, marginBottom: 6 }}>
                Routine: {s?.routineShared ? 'on the public page' : 'not shared'}
                {' · '}
                Results: {s?.resultsShared ? 'on the public page' : 'not shared'}
              </div>
              <div style={{ ...muted, fontSize: 13, marginBottom: 6 }}>
                {s?.publishDate
                  ? `Results due: ${publishDueText(s)}`
                  : 'No publication date announced'}
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'end', marginBottom: 8, flexWrap: 'wrap' }}>
                <label style={{ margin: 0 }}>Results due on
                  <input type="date" style={{ ...field, width: 170 }}
                         value={dueFor(x.examId).date}
                         onChange={(ev) => setDueFor(x.examId, { ...dueFor(x.examId), date: ev.target.value })} />
                </label>
                <label style={{ margin: 0 }}>at
                  <input type="time" style={{ ...field, width: 130 }}
                         value={dueFor(x.examId).time}
                         onChange={(ev) => setDueFor(x.examId, { ...dueFor(x.examId), time: ev.target.value })} />
                </label>
                <button disabled={busy} onClick={() => saveDue(x)}>
                  {dueFor(x.examId).date ? 'Announce it' : 'Clear it'}
                </button>
              </div>
              <button disabled={busy} onClick={() => toggleRoutine(x)}>
                {s?.routineShared ? 'Take the routine down' : 'Share the routine'}
              </button>
              <button style={{ marginLeft: 8 }} disabled={busy} onClick={() => toggleResults(x)}>
                {s?.resultsShared ? 'Take the results down' : 'Share the results'}
              </button>
              {s?.resultsShared && (
                <button
                  style={{ marginLeft: 8 }}
                  className="ghost"
                  disabled={busy}
                  onClick={() => refreshResults(x)}
                >
                  Refresh shared results
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
