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
import { bi, fmtNum, tr, trDay, useLang, type Lang } from '../i18n';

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

function daysText(days: string[], lang: Lang): string {
  return bi(daysInWords(days), days.map((d) => trDay(d, lang)).join(', '), lang);
}

function timeText(time: string, lang: Lang): string {
  if (lang === 'en') return time;
  return fmtNum(time.replace(/\bam\b/gi, 'এএম').replace(/\bpm\b/gi, 'পিএম'), lang);
}

const blankBatch = (courseId = ''): Batch => ({
  batchId: '', courseId, name: '', days: [], time: '',
  startDate: '', seats: 0, order: 0, open: true,
});

export default function Courses() {
  const lang = useLang();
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

  useEffect(() => { reload().catch(() => setProblem(bi('The courses could not be loaded.', 'কোর্সগুলো লোড করা যায়নি।', lang))); }, []);

  async function run(done: string, refused: string, job: () => Promise<string | void>) {
    setBusy(true); setProblem(''); setSaid('');
    try {
      const note = await job();
      await reload();
      setSaid(note || done);
    } catch {
      setProblem(refused);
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
    courses.find((c) => c.courseId === courseId)?.title
    ?? bi('a course that is gone', 'মুছে ফেলা একটি কোর্স', lang);

  const muted = { color: 'var(--muted)' } as const;
  const field = { width: '100%', marginBottom: 8 } as const;
  const row = { borderTop: '1px solid var(--line)', paddingTop: 10, marginTop: 10 } as const;

  return (
    <div className="wrap">
      <div className="card">
        <h1>{tr('Courses', lang)}</h1>
        {lang === 'bn' ? (
          <p style={muted}>
            একাডেমি কী শেখায় এবং কখন। এখানে যা সংরক্ষণ করা হয় তা সঙ্গে সঙ্গে সর্বজনীন
            পৃষ্ঠায় চলে যায় — <Link to="/p">দেখুন</Link>। ওই পৃষ্ঠা থেকে লোকজন
            আসনের জন্য আবেদন করেন, আর আবেদনগুলো আসে
            <Link to="/signups">কোর্স আবেদন</Link> পৃষ্ঠায়।
          </p>
        ) : (
          <p style={muted}>
            What the academy teaches, and when. Everything here is on the public
            page as soon as it is saved — <Link to="/p">see it</Link>. People ask
            for a place from that page, and the requests arrive
            in <Link to="/signups">course signups</Link>.
          </p>
        )}
        {problem ? <p className="bad">{problem}</p> : null}
        {said ? <p style={{ color: 'var(--accent-ink)' }}>{said}</p> : null}
      </div>

      <div className="card">
        <h2>{course.courseId ? bi('Edit this course', 'এই কোর্স সম্পাদনা করুন', lang) : bi('Add a course', 'কোর্স যোগ করুন', lang)}</h2>

        <label>{bi('Course name', 'কোর্সের নাম', lang)}<input style={field} value={course.title} maxLength={90}
          onChange={(e) => setCourse({ ...course, title: e.target.value })} /></label>

        <label>{bi('Course name in Bangla', 'বাংলায় কোর্সের নাম', lang)} <span style={muted}>{bi('optional', 'ঐচ্ছিক', lang)}</span>
          <input style={field} value={course.titleBn} lang="bn"
            onChange={(e) => setCourse({ ...course, titleBn: e.target.value })} /></label>

        <label>{bi('Who it is for', 'কারা করতে পারবে', lang)}
          <input style={field} value={course.level} placeholder={bi('Grade 8 to 12', '৮ম থেকে ১২শ শ্রেণি', lang)}
            onChange={(e) => setCourse({ ...course, level: e.target.value })} /></label>

        <label>{bi('How long it runs', 'কতদিন চলবে', lang)}
          <input style={field} value={course.duration} placeholder={bi('4 months', '৪ মাস', lang)}
            onChange={(e) => setCourse({ ...course, duration: e.target.value })} /></label>

        <label>{bi('Fee', 'ফি', lang)} <span style={muted}>{bi('optional — leave blank to talk about it on the phone', 'ঐচ্ছিক — ফোনে আলোচনা করতে চাইলে খালি রাখুন', lang)}</span>
          <input style={field} value={course.fee} placeholder={bi('1,200 a month', 'মাসে ১,২০০ টাকা', lang)}
            onChange={(e) => setCourse({ ...course, fee: e.target.value })} /></label>

        <label>{bi('In a sentence or two', 'এক-দুই বাক্যে বিবরণ', lang)}
          <textarea style={{ ...field, minHeight: 70 }} value={course.summary} maxLength={400}
            onChange={(e) => setCourse({ ...course, summary: e.target.value })} /></label>

        <label>{bi('What is covered', 'যা যা শেখানো হবে', lang)} — <span style={muted}>{bi('one topic a line', 'প্রতি লাইনে একটি বিষয়', lang)}</span>
          <textarea style={{ ...field, minHeight: 140 }} value={topicsText}
            onChange={(e) => setTopicsText(e.target.value)} /></label>

        <label>{bi('Where it sits in the list', 'তালিকায় ক্রম', lang)}
          <input style={field} type="number" min={0} value={course.order}
            onChange={(e) => setCourse({ ...course, order: Number(e.target.value) })} /></label>

        <label style={{ display: 'block', marginBottom: 8 }}>
          <input type="checkbox" checked={course.open}
            onChange={(e) => setCourse({ ...course, open: e.target.checked })} />
          {' '}{bi('Taking students', 'শিক্ষার্থী নেওয়া হচ্ছে', lang)}
          <span style={{ ...muted, fontSize: 13, display: 'block', marginLeft: 22 }}>
            {bi('Unticked, the course still shows on the page but cannot be signed up for.', 'টিক না দিলে কোর্সটি পৃষ্ঠায় দেখাবে, কিন্তু আবেদন করা যাবে না।', lang)}
          </span>
        </label>

        <button disabled={busy || !course.title.trim()}
          onClick={() => run(
            bi('Saving the course done.', 'কোর্স সংরক্ষণ করা হয়েছে।', lang),
            bi('Saving the course was refused. Only an administrator may change the public page.', 'কোর্স সংরক্ষণ করা যায়নি। শুধু অ্যাডমিন সর্বজনীন পৃষ্ঠা বদলাতে পারেন।', lang),
            async () => {
            await saveCourse({
              ...course,
              topics: topicsText.split('\n').map((t) => t.trim()).filter(Boolean),
            });
            newCourse();
            return bi('The course is on the page.', 'কোর্সটি পৃষ্ঠায় প্রকাশিত হয়েছে।', lang);
          })}>
          {course.courseId ? bi('Save the changes', 'পরিবর্তন সংরক্ষণ করুন', lang) : bi('Add this course', 'এই কোর্স যোগ করুন', lang)}
        </button>
        {course.courseId ? (
          <button className="ghost" style={{ marginLeft: 8 }} onClick={newCourse}>
            {bi('New course instead', 'বরং নতুন কোর্স', lang)}
          </button>
        ) : null}

        {courses.map((c) => (
          <div key={c.courseId} style={row}>
            <strong>{c.title}</strong>
            {!c.open ? <span style={muted}> · {bi('not taking students', 'শিক্ষার্থী নেওয়া হচ্ছে না', lang)}</span> : null}
            <div style={{ ...muted, fontSize: 13 }}>
              {[c.level ? fmtNum(c.level, lang) : c.level, c.duration ? fmtNum(c.duration, lang) : c.duration, bi(`${c.topics.length} topics`, `${fmtNum(c.topics.length, lang)}টি বিষয়`, lang)].filter(Boolean).join(' · ')}
            </div>
            <button style={{ marginTop: 6 }} onClick={() => editCourse(c)}>{tr('Edit', lang)}</button>
            <button className="ghost" style={{ marginTop: 6, marginLeft: 8 }} disabled={busy}
              onClick={() => {
                const mine = batches.filter((b) => b.courseId === c.courseId).length;
                const also = mine
                  ? bi(` Its ${mine} batch${mine > 1 ? 'es' : ''} will be left behind.`, ` এর ${fmtNum(mine, lang)}টি ব্যাচ রয়ে যাবে।`, lang)
                  : '';
                if (!window.confirm(bi(`Take "${c.title}" off the public page?${also}`, `"${c.title}" সর্বজনীন পৃষ্ঠা থেকে সরিয়ে ফেলবেন?${also}`, lang))) return;
                run(
                  bi('Removing the course done.', 'কোর্স সরানো হয়েছে।', lang),
                  bi('Removing the course was refused. Only an administrator may change the public page.', 'কোর্স সরানো যায়নি। শুধু অ্যাডমিন সর্বজনীন পৃষ্ঠা বদলাতে পারেন।', lang),
                  () => deleteCourse(c.courseId),
                );
              }}>
              {tr('Remove', lang)}
            </button>
          </div>
        ))}
        {!courses.length ? (
          <p style={{ ...muted, ...row }}>
            {bi('No courses yet. The public page shows no course section until there is one.', 'এখনো কোনো কোর্স নেই। একটি কোর্স না থাকলে সর্বজনীন পৃষ্ঠায় কোর্সের অংশ দেখাবে না।', lang)}
          </p>
        ) : null}
      </div>

      <div className="card">
        <h2>{batch.batchId ? bi('Edit this batch', 'এই ব্যাচ সম্পাদনা করুন', lang) : bi('Add a batch', 'ব্যাচ যোগ করুন', lang)}</h2>
        {!courses.length ? (
          <p style={muted}>{bi('Add a course first — a batch belongs to one.', 'আগে একটি কোর্স যোগ করুন — ব্যাচ কোনো না কোনো কোর্সের অধীনে থাকে।', lang)}</p>
        ) : (
          <>
            <label>{bi('Course', 'কোর্স', lang)}
              <select style={field} value={batch.courseId}
                onChange={(e) => setBatch({ ...batch, courseId: e.target.value })}>
                <option value="">{bi('Choose…', 'বেছে নিন…', lang)}</option>
                {courses.map((c) => (
                  <option value={c.courseId} key={c.courseId}>{c.title}</option>
                ))}
              </select></label>

            <label>{bi('What it is called', 'ব্যাচের নাম', lang)}
              <input style={field} value={batch.name} maxLength={90} placeholder={bi('Morning batch', 'সকালের ব্যাচ', lang)}
                onChange={(e) => setBatch({ ...batch, name: e.target.value })} /></label>

            <div style={{ marginBottom: 8 }}>
              <span style={{ fontSize: 13, color: 'var(--muted)' }}>{bi('Days it sits', 'যে দিনগুলোতে ক্লাস হয়', lang)}</span>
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
                    {' '}{bi(dayShort(d), trDay(d, lang), lang)}
                  </label>
                ))}
              </div>
            </div>

            <label>{bi('Time', 'সময়', lang)}
              <input style={field} value={batch.time} placeholder={bi('7:00 am - 8:30 am', 'সকাল ৭:০০ - ৮:৩০', lang)}
                onChange={(e) => setBatch({ ...batch, time: e.target.value })} /></label>

            <label>{bi('Starts', 'শুরু', lang)} <span style={muted}>{bi('leave blank if it runs rolling', 'চলমান থাকলে খালি রাখুন', lang)}</span>
              <input style={field} type="date" value={batch.startDate}
                onChange={(e) => setBatch({ ...batch, startDate: e.target.value })} /></label>

            <label>{bi('Seats', 'আসন সংখ্যা', lang)} <span style={muted}>{bi('0 to say nothing about it', 'উল্লেখ না করতে চাইলে ০', lang)}</span>
              <input style={field} type="number" min={0} value={batch.seats}
                onChange={(e) => setBatch({ ...batch, seats: Number(e.target.value) })} /></label>

            <label>{bi('Where it sits in the list', 'তালিকায় ক্রম', lang)}
              <input style={field} type="number" min={0} value={batch.order}
                onChange={(e) => setBatch({ ...batch, order: Number(e.target.value) })} /></label>

            <label style={{ display: 'block', marginBottom: 8 }}>
              <input type="checkbox" checked={batch.open}
                onChange={(e) => setBatch({ ...batch, open: e.target.checked })} />
              {' '}{bi('Has room', 'আসন খালি আছে', lang)}
              <span style={{ ...muted, fontSize: 13, display: 'block', marginLeft: 22 }}>
                {bi('Unticked, it shows on the page marked full and cannot be chosen on the form.', 'টিক না দিলে পৃষ্ঠায় আসন পূর্ণ হিসেবে দেখাবে এবং ফর্মে বেছে নেওয়া যাবে না।', lang)}
              </span>
            </label>

            <button disabled={busy || !batch.courseId || !batch.name.trim()}
              onClick={() => run(
                bi('Saving the batch done.', 'ব্যাচ সংরক্ষণ করা হয়েছে।', lang),
                bi('Saving the batch was refused. Only an administrator may change the public page.', 'ব্যাচ সংরক্ষণ করা যায়নি। শুধু অ্যাডমিন সর্বজনীন পৃষ্ঠা বদলাতে পারেন।', lang),
                async () => {
                await saveBatch(batch);
                setBatch(blankBatch(batch.courseId));
                return bi('The batch is on the page.', 'ব্যাচটি পৃষ্ঠায় প্রকাশিত হয়েছে।', lang);
              })}>
              {batch.batchId ? bi('Save the changes', 'পরিবর্তন সংরক্ষণ করুন', lang) : bi('Add this batch', 'এই ব্যাচ যোগ করুন', lang)}
            </button>
            {batch.batchId ? (
              <button className="ghost" style={{ marginLeft: 8 }}
                onClick={() => setBatch(blankBatch(batch.courseId))}>
                {bi('New batch instead', 'বরং নতুন ব্যাচ', lang)}
              </button>
            ) : null}
          </>
        )}

        {batches.map((b) => (
          <div key={b.batchId} style={row}>
            <strong>{b.name}</strong>
            <span style={muted}> · {nameOf(b.courseId)}</span>
            {!b.open ? <span style={muted}> · {bi('full', 'আসন পূর্ণ', lang)}</span> : null}
            <div style={{ ...muted, fontSize: 13 }}>
              {[daysText(b.days, lang), b.time ? timeText(b.time, lang) : ''].filter(Boolean).join(' · ') || bi('no days set', 'কোনো দিন নির্ধারিত নেই', lang)}
            </div>
            <button style={{ marginTop: 6 }} onClick={() => setBatch(b)}>{tr('Edit', lang)}</button>
            <button className="ghost" style={{ marginTop: 6, marginLeft: 8 }} disabled={busy}
              onClick={() => {
                if (!window.confirm(bi(`Take the "${b.name}" batch off the page?`, `"${b.name}" ব্যাচটি পৃষ্ঠা থেকে সরিয়ে ফেলবেন?`, lang))) return;
                run(
                  bi('Removing the batch done.', 'ব্যাচ সরানো হয়েছে।', lang),
                  bi('Removing the batch was refused. Only an administrator may change the public page.', 'ব্যাচ সরানো যায়নি। শুধু অ্যাডমিন সর্বজনীন পৃষ্ঠা বদলাতে পারেন।', lang),
                  () => deleteBatch(b.batchId),
                );
              }}>
              {tr('Remove', lang)}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
