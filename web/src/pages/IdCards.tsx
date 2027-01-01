import QRCode from 'qrcode';
import { Fragment, useEffect, useState } from 'react';
import { type SchoolSettings, getSettings } from '../data/admin';
import { type SchoolClass, formatClassLabel, listClasses } from '../data/attendance';
import { cardCode } from '../data/documents';
import { PER_SHEET, chunk, mirrored } from '../data/idcards';
import { getStudentPhotos } from '../data/photos';
import { type StudentDetail, findStudents } from '../data/people';
import { bi, fmtNum, schoolAddressFor, schoolNameFor, studentDisplayName, tr, trClassName, useLang } from '../i18n';

/**
 * Printable student ID cards — CR80 PORTRAIT, 54 x 86 mm, the size a lanyard
 * holder takes.
 *
 * The QR on the back carries exactly what the gate scanner parses —
 * SMS-STU-<studentId> — and it is generated from the student number itself,
 * so a card can never be printed with a code that does not resolve. That is
 * also why the student number is handed out by a counter and never reused.
 *
 * Two ways to put them on paper, because schools print these two ways:
 *
 *   sheets — nine fronts to a sheet, then the nine matching backs on the next
 *            sheet. The backs are MIRRORED left-to-right within each row, so
 *            that a duplex printer flipping on the long edge lands each back
 *            behind its own front. Cut after printing.
 *   pairs  — one student per row, front beside back, for cutting and gluing
 *            back-to-back before laminating. Three students to a sheet.
 */

export default function IdCards() {
  const lang = useLang();
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [classId, setClassId] = useState('');
  const [students, setStudents] = useState<StudentDetail[]>([]);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [faces, setFaces] = useState<Record<string, string>>({});
  const [school, setSchool] = useState<SchoolSettings | null>(null);
  const [layout, setLayout] = useState<'sheets' | 'pairs'>('sheets');
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    Promise.all([listClasses(), getSettings()])
      .then(([c, s]) => {
        setClasses(c);
        setSchool(s);
        setClassId(c[0]?.classId ?? '');
      })
      .catch(() => setProblem(bi('Could not read the class list.', 'শ্রেণি তালিকা পড়া যায়নি।', lang)))
      .finally(() => setBusy(false));
  }, []);

  useEffect(() => {
    if (!classId) return;
    let live = true;
    setBusy(true);
    (async () => {
      try {
        const roll = await findStudents(classId, '');
        if (!live) return;
        setStudents(roll);
        // one QR per student, drawn once and kept as a data URL
        const pairs = await Promise.all(roll.map(async (s) => [
          s.studentId,
          await QRCode.toDataURL(cardCode(s.studentId), { margin: 0, width: 360 }),
        ] as const));
        if (live) setCodes(Object.fromEntries(pairs));

        // The photos come after the codes, and never hold the sheet up: a
        // section half of whose children have had their picture taken should
        // still print, with an empty box for the rest.
        getStudentPhotos(roll.map((x) => x.studentId))
          .then((got) => { if (live) setFaces(got); })
          .catch(() => {});

        setProblem('');
      } catch {
        if (live) setProblem(bi('Could not build the cards.', 'আইডি কার্ড তৈরি করা যায়নি।', lang));
      } finally {
        if (live) setBusy(false);
      }
    })();
    return () => { live = false; };
  }, [classId]);

  const section = classes.find((c) => c.classId === classId);

  // ---------------------------------------------------------------- a card

  const front = (s: StudentDetail | null, key: string) => {
    if (!s) return <div className="idc-card blank" key={key} />;
    return (
      <div className="idc-card" key={key}>
        <div className="idc-head">
          <b>{schoolNameFor(school?.instituteName, school?.instituteNameBn, lang)}</b>
          <span>
            {school?.eiin ? `${bi('EIIN', 'ইআইআইএন', lang)} ${fmtNum(school.eiin, lang)}` : bi('Student identity card', 'শিক্ষার্থী পরিচয়পত্র', lang)}
            {school?.sessionLabel ? ` · ${fmtNum(school.sessionLabel, lang)}` : ''}
          </span>
        </div>

        <div className="idc-body">
          {faces[s.studentId]
            ? <img className="idc-photo" src={faces[s.studentId]} alt="" />
            : <div className="idc-photo">{bi('PHOTO', 'ছবি', lang)}</div>}
          <div className="idc-name">{studentDisplayName(s, lang)}</div>
          <div className="idc-role">{trClassName(formatClassLabel(s.className, s.section), lang)}</div>

          <div className="idc-rows">
            <div><i>{tr('Roll', lang)}</i><b>{fmtNum(s.rollNo, lang)}</b></div>
            {s.regNo && <div><i>{bi('Reg', 'রেজি.', lang)}</i><b>{fmtNum(s.regNo, lang)}</b></div>}
            {s.groupName && <div><i>{tr('Group', lang)}</i><b>{tr(s.groupName, lang)}</b></div>}
            {s.dob && <div><i>{bi('Date of birth', 'জন্ম তারিখ', lang)}</i><b>{fmtNum(s.dob, lang)}</b></div>}
            {s.bloodGroup && <div><i>{bi('Blood', 'রক্ত', lang)}</i><b>{s.bloodGroup}</b></div>}
          </div>
        </div>

        <div className="idc-foot">{cardCode(s.studentId)}</div>
      </div>
    );
  };

  const back = (s: StudentDetail | null, key: string) => {
    if (!s) return <div className="idc-card blank" key={key} />;
    const addr = schoolAddressFor(school?.address, school?.addressBn, lang);
    return (
      <div className="idc-card" key={key}>
        <div className="idc-back-top">{schoolNameFor(school?.instituteName, school?.instituteNameBn, lang)}</div>

        <div className="idc-body" style={{ paddingTop: 0 }}>
          {codes[s.studentId] && (
            <img className="idc-qr" src={codes[s.studentId]} alt={cardCode(s.studentId)} />
          )}
          <div className="idc-code">{cardCode(s.studentId)}</div>

          <div className="idc-note">
            {lang === 'bn' ? (
              <>
                উপস্থিতির জন্য <strong>গেটে স্ক্যান করুন</strong>।
                {s.fatherName && <><br />পিতা: {s.fatherName}</>}
                {s.mobileNo && <><br />মোবাইল: {fmtNum(s.mobileNo, lang)}</>}
                {addr && <><br />{addr}</>}
                <br />কার্ডটি পাওয়া গেলে অনুগ্রহ করে বিদ্যালয় অফিসে জমা দিন।
              </>
            ) : (
              <>
                <strong>Scan at the gate</strong> to mark attendance.
                {s.fatherName && <><br />Father: {s.fatherName}</>}
                {s.mobileNo && <><br />Mobile: {s.mobileNo}</>}
                {addr && <><br />{addr}</>}
                <br />If found, please return it to the school office.
              </>
            )}
          </div>

          <div className="idc-sign">
            <i />
            <span>{school?.headTeacher ?? bi('Head teacher', 'প্রধান শিক্ষক', lang)}</span>
          </div>
        </div>
      </div>
    );
  };

  const sheets = chunk(students, PER_SHEET);

  return (
    <div className="wrap idc-wrap">
      <div className="card no-print">
        <h1>{tr('ID cards', lang)}</h1>
        <h2>
          {section ? trClassName(section.displayName, lang) : bi('Pick a section', 'একটি শাখা নির্বাচন করুন', lang)} · {bi('54 × 86 mm, portrait', '৫৪ × ৮৬ মি.মি., পোর্ট্রেট', lang)}
        </h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 200px' }}>
            <label htmlFor="cl">{tr('Section', lang)}</label>
            <select id="cl" value={classId} onChange={(e) => setClassId(e.target.value)}>
              {classes.map((c) => (
                <option key={c.classId} value={c.classId}>{trClassName(c.displayName, lang)}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 240px' }}>
            <label htmlFor="lay">{bi('Put on paper as', 'কাগজে সাজানোর ধরন', lang)}</label>
            <select id="lay" value={layout}
                    onChange={(e) => setLayout(e.target.value as 'sheets' | 'pairs')}>
              <option value="sheets">{bi('Sheets — 9 a page, backs on the next page', 'শিট — প্রতি পৃষ্ঠায় ৯টি, পরের পৃষ্ঠায় পিছনের অংশ', lang)}</option>
              <option value="pairs">{bi('Pairs — front beside back, 3 a page', 'জোড়া — সামনে-পিছনে পাশাপাশি, প্রতি পৃষ্ঠায় ৩টি', lang)}</option>
            </select>
          </div>
        </div>

        <button onClick={() => window.print()} disabled={busy || !students.length}>
          {bi(
            `Print ${students.length} card${students.length === 1 ? '' : 's'}`,
            `${fmtNum(students.length, lang)}টি কার্ড প্রিন্ট করুন`,
            lang,
          )}
          {students.length > 0 && layout === 'sheets' && bi(
            ` · ${sheets.length * 2} pages`,
            ` · ${fmtNum(sheets.length * 2, lang)} পৃষ্ঠা`,
            lang,
          )}
        </button>

        <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 0 }}>
          {lang === 'bn' ? (
            <>
              {layout === 'sheets'
                ? 'প্রতি পৃষ্ঠায় ৯টি করে কার্ড এবং পরের পৃষ্ঠায় উল্টো দিকের অংশ। উভয় পাশে প্রিন্ট করলে লং-এজ ফ্লিপ করুন অথবা একপাশে প্রিন্ট করে জোড়া মিলিয়ে ল্যামিনেট করুন।'
                : 'প্রতি সারিতে একজন শিক্ষার্থীর সামনের ও পিছনের অংশ পাশাপাশি: কেটে জোড়া লাগিয়ে ল্যামিনেট করুন। প্রতি পৃষ্ঠায় ৩ জন করে।'}
              {' '}প্রিন্টারে A4 কাগজ এবং <strong>১০০% স্কেল</strong> রাখুন — "fit to page" দিলে কার্ড ছোট হয়ে যাবে। কিউআর কোডে <code>SMS-STU-&lt;student number&gt;</code> থাকে যা গেট স্ক্যানারে পড়া হয়। যাদের রেকর্ডে ছবি আছে তা প্রিন্ট হবে; বাকিদের জন্য ল্যামিনেশনের আগে পূরণ করার ফাঁকা ঘর থাকবে।
            </>
          ) : (
            <>
              {layout === 'sheets'
                ? 'Nine to a page, the backs on the page after. Print double-sided, flipping on '
                  + 'the LONG edge — the backs are mirrored to suit that — or print single-sided '
                  + 'and glue each pair back to back before laminating.'
                : 'One student to a row, front beside back: cut both out, glue them back to back '
                  + 'and laminate. Three students to a page.'}
              {' '}Keep the printer at A4 and <strong>100% scale</strong> — "fit to page" shrinks
              the cards and they stop fitting a lanyard holder.
              {' '}The QR carries <code>SMS-STU-&lt;student number&gt;</code>, exactly what the gate
              scanner reads. A student with a photo on their record gets it printed; the rest get an
              empty box to fill in before lamination.
            </>
          )}
        </p>
        {problem && <div className="err">{problem}</div>}
      </div>

      {busy && <div className="card no-print"><p>{tr('Working…', lang)}</p></div>}

      {!busy && students.length === 0 && (
        <div className="card no-print">
          <p style={{ color: 'var(--muted)', margin: 0 }}>{bi('No students in this section.', 'এই শাখায় কোনো শিক্ষার্থী নেই।', lang)}</p>
        </div>
      )}

      {layout === 'sheets'
        ? sheets.map((sheet, i) => (
          <Fragment key={i}>
            <section className="idc-sheet">
              {sheet.map((s) => front(s, `f-${s.studentId}`))}
            </section>
            <section className="idc-sheet">
              {mirrored(sheet).map((s, j) => back(s, s ? `b-${s.studentId}` : `b-pad-${i}-${j}`))}
            </section>
          </Fragment>
        ))
        : students.map((s) => (
          <div className="idc-pair" key={s.studentId}>
            {front(s, `f-${s.studentId}`)}
            {back(s, `b-${s.studentId}`)}
          </div>
        ))}
    </div>
  );
}
