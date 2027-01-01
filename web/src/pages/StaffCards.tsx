import QRCode from 'qrcode';
import { Fragment, useEffect, useState } from 'react';
import { type SchoolSettings, type StaffRow, getSettings, listStaff } from '../data/admin';
import { staffCardCode } from '../data/documents';
import { PER_SHEET, chunk, mirrored } from '../data/idcards';
import { getStaffPhotos } from '../data/photos';
import { bi, fmtNum, schoolAddressFor, schoolNameFor, subjectDisplayName, tr, useLang } from '../i18n';

/**
 * Printable STAFF ID cards — the same CR80 portrait card as a student's,
 * 54 x 86 mm, printed the same two ways, laid out by the same code.
 *
 * It is the same card on purpose. Sharing the sheet arithmetic in idcards.ts
 * means the mirroring that makes a duplex print land each back behind its own
 * front is proved once, by the tests that already exist, rather than written
 * out a second time and quietly got wrong for staff only. The colour differs,
 * so a drawer of staff cards is not mistaken for a drawer of children's, and
 * that is the whole of the difference.
 *
 * WHAT THE QR IS, AND IS NOT. It carries SMS-STF-<staffId>, which IDENTIFIES
 * the holder. It is not an attendance code: this app has no staff attendance,
 * and the gate scanner parses SMS-STU-<digits> only, so a staff card waved at
 * the gate is refused rather than marking some child with that number present.
 * That refusal is deliberate and there is a test for it. Nothing on the card
 * says "scan at the gate" for the same reason — a card must not promise
 * something no scanner does.
 */

type Who = 'ALL' | 'TEACHING' | 'NON_TEACHING';

const WHO: Record<Who, string> = {
  ALL: 'Everyone on the staff',
  TEACHING: 'Teaching staff only',
  NON_TEACHING: 'Non-teaching staff only',
};

export default function StaffCards() {
  const lang = useLang();
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [faces, setFaces] = useState<Record<string, string>>({});
  const [school, setSchool] = useState<SchoolSettings | null>(null);
  const [who, setWho] = useState<Who>('ALL');
  const [layout, setLayout] = useState<'sheets' | 'pairs'>('sheets');
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');

  const whoLabel: Record<Who, string> = {
    ALL: bi(WHO.ALL, 'সকল শিক্ষক ও কর্মচারী', lang),
    TEACHING: bi(WHO.TEACHING, 'শুধু শিক্ষকমণ্ডলী', lang),
    NON_TEACHING: bi(WHO.NON_TEACHING, 'শুধু কর্মচারীবৃন্দ', lang),
  };

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [people, settings] = await Promise.all([listStaff(), getSettings()]);
        if (!live) return;
        setSchool(settings);

        // Somebody who has LEFT keeps their record -- the salary register
        // points at it -- but printing them a card would be absurd.
        const here = people.filter((p) => p.staffStatus !== 'LEFT');
        setStaff(here);

        const pairs = await Promise.all(here.map(async (p) => [
          p.staffId,
          await QRCode.toDataURL(staffCardCode(p.staffId), { margin: 0, width: 360 }),
        ] as const));
        if (live) setCodes(Object.fromEntries(pairs));

        // After the codes, and never holding the sheet up: a staffroom where
        // half have had their picture taken should still print, the rest with
        // an empty box to fill in before lamination.
        getStaffPhotos(here.map((p) => p.staffId))
          .then((got) => { if (live) setFaces(got); })
          .catch(() => {});

        setProblem('');
      } catch {
        if (live) {
          setProblem(bi(
            'Could not read the staff list. Only an administrator or the office may print these.',
            'শিক্ষক ও কর্মচারীদের তালিকা পড়া যায়নি। কেবল অ্যাডমিন বা অফিস এটি প্রিন্ট করতে পারেন।',
            lang,
          ));
        }
      } finally {
        if (live) setBusy(false);
      }
    })();
    return () => { live = false; };
  }, []);

  const shown = staff.filter((p) => (who === 'ALL' ? true : (p.staffType ?? '') === who));
  const schoolTitle = schoolNameFor(school?.instituteName, school?.instituteNameBn, lang);
  const schoolAddr = schoolAddressFor(school?.address, school?.addressBn, lang);

  // ---------------------------------------------------------------- a card

  const front = (p: StaffRow | null, key: string) => {
    if (!p) return <div className="idc-card blank" key={key} />;
    return (
      <div className="idc-card" key={key}>
        <div className="idc-head">
          <b>{schoolTitle}</b>
          <span>
            {school?.eiin
              ? `${bi('EIIN', 'ইআইআইএন', lang)} ${fmtNum(school.eiin, lang)}`
              : bi('Staff identity card', 'শিক্ষক/কর্মচারী পরিচয়পত্র', lang)}
            {school?.sessionLabel ? ` · ${fmtNum(school.sessionLabel, lang)}` : ''}
          </span>
        </div>

        <div className="idc-body">
          {faces[p.staffId]
            ? <img className="idc-photo" src={faces[p.staffId]} alt="" />
            : <div className="idc-photo">{bi('PHOTO', 'ছবি', lang)}</div>}
          <div className="idc-name">{lang === 'bn' && p.fullNameBn ? p.fullNameBn : p.fullName}</div>
          {p.designation && <div className="idc-role">{p.designation}</div>}

          <div className="idc-rows">
            {p.indexNo && <div><i>{bi('Index', 'ইনডেক্স', lang)}</i><b>{p.indexNo}</b></div>}
            {p.subjectName && <div><i>{tr('Subject', lang)}</i><b>{subjectDisplayName(p.subjectName, lang)}</b></div>}
            {p.mobileNo && <div><i>{tr('Mobile', lang)}</i><b>{fmtNum(p.mobileNo, lang)}</b></div>}
            {p.joinDate && <div><i>{bi('Joined', 'যোগদান', lang)}</i><b>{fmtNum(p.joinDate, lang)}</b></div>}
            {p.bloodGroup && <div><i>{bi('Blood', 'রক্তের গ্রুপ', lang)}</i><b>{p.bloodGroup}</b></div>}
          </div>
        </div>

        <div className="idc-foot">{staffCardCode(p.staffId)}</div>
      </div>
    );
  };

  const back = (p: StaffRow | null, key: string) => {
    if (!p) return <div className="idc-card blank" key={key} />;
    return (
      <div className="idc-card" key={key}>
        <div className="idc-back-top">{schoolTitle}</div>

        <div className="idc-body" style={{ paddingTop: 0 }}>
          {codes[p.staffId] && (
            <img className="idc-qr" src={codes[p.staffId]} alt={staffCardCode(p.staffId)} />
          )}
          <div className="idc-code">{staffCardCode(p.staffId)}</div>

          <div className="idc-note">
            <strong>{bi('Staff identity card', 'শিক্ষক/কর্মচারী পরিচয়পত্র', lang)}</strong>
            {p.staffStatus === 'ON_LEAVE' && <><br />{bi('On leave', 'ছুটিতে', lang)}</>}
            {p.mobileNo && <><br />{bi('Mobile', 'মোবাইল', lang)}: {fmtNum(p.mobileNo, lang)}</>}
            {schoolAddr && <><br />{schoolAddr}</>}
            <br />{bi(
              'If found, please return it to the school office.',
              'কার্ডটি পাওয়া গেলে অনুগ্রহ করে বিদ্যালয় অফিসে জমা দিন।',
              lang,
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

  const sheets = chunk(shown, PER_SHEET);

  return (
    <div className="wrap idc-wrap staff">
      <div className="card no-print">
        <h1>{tr('Staff ID cards', lang)}</h1>
        <h2>{whoLabel[who]} · {fmtNum('54 × 86', lang)} {bi('mm, portrait', 'মিমি, পোর্ট্রেট', lang)}</h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 200px' }}>
            <label htmlFor="who">{bi('Who', 'কাদের কার্ড', lang)}</label>
            <select id="who" value={who} onChange={(e) => setWho(e.target.value as Who)}>
              {Object.keys(WHO).map((k) => <option key={k} value={k}>{whoLabel[k as Who]}</option>)}
            </select>
          </div>
          <div style={{ flex: '1 1 240px' }}>
            <label htmlFor="lay">{bi('Put on paper as', 'কাগজে বিন্যাস', lang)}</label>
            <select id="lay" value={layout}
                    onChange={(e) => setLayout(e.target.value as 'sheets' | 'pairs')}>
              <option value="sheets">
                {bi('Sheets — 9 a page, backs on the next page', 'শিট — প্রতি পৃষ্ঠায় ৯টি, পেছনের অংশ পরের পৃষ্ঠায়', lang)}
              </option>
              <option value="pairs">
                {bi('Pairs — front beside back, 3 a page', 'জোড়া — সামনে ও পেছনে পাশাপাশি, প্রতি পৃষ্ঠায় ৩টি', lang)}
              </option>
            </select>
          </div>
        </div>

        <button onClick={() => window.print()} disabled={busy || !shown.length}>
          {bi(
            `Print ${shown.length} card${shown.length === 1 ? '' : 's'}`,
            `${fmtNum(shown.length, lang)}টি কার্ড প্রিন্ট করুন`,
            lang,
          )}
          {shown.length > 0 && layout === 'sheets' && (
            ` · ${fmtNum(sheets.length * 2, lang)} ${bi('pages', 'পৃষ্ঠা', lang)}`
          )}
        </button>

        <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 0 }}>
          {layout === 'sheets'
            ? bi(
              'Nine to a page, the backs on the page after. Print double-sided, flipping on the LONG edge — the backs are mirrored to suit that — or print single-sided and glue each pair back to back before laminating.',
              'প্রতি পৃষ্ঠায় ৯টি কার্ড, আর পেছনের অংশ পরের পৃষ্ঠায়। লম্বা ধার (long edge) ধরে উভয় পাশে প্রিন্ট করুন — পেছনের অংশ সেভাবেই উল্টানো রয়েছে — অথবা একপাশে প্রিন্ট করে জোড়ায় আঠা দিয়ে ল্যামিনেট করুন।',
              lang,
            )
            : bi(
              'One person to a row, front beside back: cut both out, glue them back to back and laminate. Three to a page.',
              'প্রতি সারিতে একজন, সামনে ও পেছনের অংশ পাশাপাশি: দুটি কেটে একসাথে আঠা দিয়ে ল্যামিনেট করুন। প্রতি পৃষ্ঠায় ৩টি কার্ড।',
              lang,
            )}
          {' '}
          {lang === 'bn' ? (
            <>প্রিন্টারে A4 কাগজ ও <strong>১০০% স্কেল</strong> রাখুন — &ldquo;fit to page&rdquo; দিলে কার্ড ছোট হয়ে ল্যানইয়ার্ড হোল্ডারে আঁটবে না।</>
          ) : (
            <>Keep the printer at A4 and <strong>100% scale</strong> — &quot;fit to page&quot; shrinks the cards and they stop fitting a lanyard holder.</>
          )}
        </p>
        <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 0 }}>
          {lang === 'bn' ? (
            <>কিউআর কোডে <code>SMS-STF-&lt;staff number&gt;</code> থাকে, যা <strong>কার্ডধারীর পরিচয় শনাক্ত করে</strong>। এটি উপস্থিতির কোড নয়: গেট স্ক্যানার শুধু শিক্ষার্থীর কার্ড পড়ে, তাই শিক্ষকের কার্ড স্ক্যান করলে তা গৃহীত হবে না। চাকরি ছেড়ে দেওয়া কর্মীদের কার্ড বাদ রাখা হয়েছে; যাদের রেকর্ডে ছবি আছে তা প্রিন্ট হবে, বাকিদের জন্য ফাঁকা ঘর থাকবে।</>
          ) : (
            <>The QR carries <code>SMS-STF-&lt;staff number&gt;</code>, which <strong>identifies the holder</strong>. It is not an attendance code: the gate scanner reads student cards only, so a staff card waved at it is refused rather than marking a child present. Anyone who has left is left out; whoever has a photograph on their record gets it printed, the rest get an empty box.</>
          )}
        </p>
        {problem && <div className="err">{problem}</div>}
      </div>

      {busy && <div className="card no-print"><p>{tr('Working…', lang)}</p></div>}

      {!busy && shown.length === 0 && (
        <div className="card no-print">
          <p style={{ color: 'var(--muted)', margin: 0 }}>
            {staff.length === 0
              ? bi(
                'No staff records yet. Add them under Setup → Staff.',
                'এখনো কোনো শিক্ষক বা কর্মচারীর তথ্য নেই। সেটআপ → শিক্ষক ও কর্মচারী থেকে যোগ করুন।',
                lang,
              )
              : bi('Nobody on the staff matches that.', 'এই শ্রেণিতে কোনো শিক্ষক বা কর্মচারী নেই।', lang)}
          </p>
        </div>
      )}

      {layout === 'sheets'
        ? sheets.map((sheet, i) => (
          <Fragment key={i}>
            <section className="idc-sheet">
              {sheet.map((p) => front(p, `f-${p.staffId}`))}
            </section>
            <section className="idc-sheet">
              {mirrored(sheet).map((p, j) => back(p, p ? `b-${p.staffId}` : `b-pad-${i}-${j}`))}
            </section>
          </Fragment>
        ))
        : shown.map((p) => (
          <div className="idc-pair" key={p.staffId}>
            {front(p, `f-${p.staffId}`)}
            {back(p, `b-${p.staffId}`)}
          </div>
        ))}
    </div>
  );
}
