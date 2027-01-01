import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { type SchoolSettings, getSettings } from '../data/admin';
import { type SchoolClass, listClasses } from '../data/attendance';
import {
  type IssuedDocument,
  classLabelFor,
  conductLabelFor,
  deleteDocument,
  getDocument,
  typeLabel,
} from '../data/documents';
import { getStudent } from '../data/people';
import {
  bi,
  fmtNum,
  schoolAddressFor,
  schoolNameFor,
  studentDisplayName,
  useLang,
} from '../i18n';

/** The printed certificate itself. One layout, three wordings (EN / BN). */
export default function Certificate() {
  const lang = useLang();
  const navigate = useNavigate();
  const { serialNo = '' } = useParams();
  const [d, setD] = useState<IssuedDocument | null>(null);
  const [fallbackBnName, setFallbackBnName] = useState<string | undefined>(undefined);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [school, setSchool] = useState<SchoolSettings | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteErr, setDeleteErr] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const [got, s, cls] = await Promise.all([
          getDocument(serialNo),
          getSettings(),
          listClasses().catch(() => [] as SchoolClass[]),
        ]);
        setSchool(s);
        setClasses(cls);
        if (!got) { setState('missing'); return; }
        setD(got);
        setState('ready');
        if (!got.studentNameBn && got.studentId) {
          getStudent(got.studentId)
            .then((stu) => { if (stu?.fullNameBn) setFallbackBnName(stu.fullNameBn); })
            .catch(() => { /* optional fallback */ });
        }
      } catch {
        setState('error');
      }
    })();
  }, [serialNo]);

  if (state === 'loading') return <div className="wrap"><div className="card">{bi('Loading…', 'লোড হচ্ছে…', lang)}</div></div>;
  if (state === 'missing') return (
    <div className="wrap"><div className="card">
      <p style={{ margin: 0 }}>
        {bi(`No certificate ${serialNo}.`, `সনদ ${serialNo} পাওয়া যায়নি।`, lang)}{' '}
        <Link to="/certificates">{bi('The register', 'রেজিস্টার', lang)}</Link>
      </p>
    </div></div>
  );
  if (state === 'error' || !d) return (
    <div className="wrap"><div className="card"><div className="err">
      {bi(
        'Could not read that certificate. Only the head and the office may.',
        'সনদটি পড়া যায়নি। শুধুমাত্র প্রধান শিক্ষক এবং অফিস দেখতে পারবেন।',
        lang,
      )}
    </div></div></div>
  );

  const displayName = studentDisplayName(d.studentName, d.studentNameBn ?? fallbackBnName, lang);
  const displayFather = d.fatherName
    ? studentDisplayName(d.fatherName, undefined, lang)
    : '—';
  const displayMother = d.motherName
    ? studentDisplayName(d.motherName, undefined, lang)
    : '—';
  const displayClass = classLabelFor(d.classLabel, lang, classes, d.type === 'TESTIMONIAL');
  const displayRoll = fmtNum(d.rollNo, lang);
  const displayReg = d.regNo ? fmtNum(d.regNo, lang) : '';
  const displayDob = d.dob ? fmtNum(d.dob, lang) : '';
  const displayLeaving = d.dateOfLeaving ? fmtNum(d.dateOfLeaving, lang) : '—';
  const displayConduct = conductLabelFor(d.conduct, lang);
  const name = <strong>{displayName}</strong>;
  const pronoun = 'he/she';

  async function handleDelete() {
    if (!d || d.type !== 'TESTIMONIAL') return;
    setDeleting(true);
    setDeleteErr('');
    try {
      await deleteDocument(d.serialNo);
      navigate('/certificates');
    } catch {
      setDeleteErr(
        bi(
          'Could not delete this testimonial. Only the head or office may delete testimonials.',
          'প্রশংসাপত্রটি মুছা যায়নি। শুধুমাত্র প্রধান শিক্ষক বা অফিস এটি মুছতে পারবেন।',
          lang,
        ),
      );
      setDeleting(false);
    }
  }

  return (
    <div className="wrap">
      <div className="card no-print">
        <h1>{typeLabel(d.type, lang)} · {d.serialNo}</h1>
        <h2>
          <Link to="/certificates">{bi('the register', 'রেজিস্টার', lang)}</Link>
          {' · '}<Link to={`/students/${d.studentId}`}>{displayName}</Link>
        </h2>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <button onClick={() => window.print()}>{bi('Print', 'প্রিন্ট করুন', lang)}</button>
          {d.type === 'TESTIMONIAL' && !confirmDelete && (
            <button
              type="button"
              className="link"
              style={{ color: '#b42318' }}
              onClick={() => setConfirmDelete(true)}
            >
              {bi('Delete testimonial', 'প্রশংসাপত্র মুছুন', lang)}
            </button>
          )}
        </div>
        {d.type === 'TESTIMONIAL' && confirmDelete && (
          <div className="callout bad" style={{ marginTop: 12 }}>
            <p style={{ marginTop: 0 }}>
              {bi(
                `Delete testimonial ${d.serialNo} for ${displayName}? This cannot be undone.`,
                `${displayName}-এর প্রশংসাপত্র (${d.serialNo}) মুছে ফেলবেন? এটি আর ফিরিয়ে আনা যাবে না।`,
                lang,
              )}
            </p>
            <button type="button" onClick={handleDelete} disabled={deleting}>
              {deleting ? bi('Deleting…', 'মুছা হচ্ছে…', lang) : bi('Yes, delete', 'হ্যাঁ, মুছুন', lang)}
            </button>
            <button
              type="button"
              className="link"
              style={{ marginLeft: 12 }}
              disabled={deleting}
              onClick={() => setConfirmDelete(false)}
            >
              {bi('Cancel', 'বাতিল', lang)}
            </button>
          </div>
        )}
        {deleteErr && <div className="err">{deleteErr}</div>}
        <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 0 }}>
          {bi(
            `This is a record of what was issued, not a live view of the student: the class, roll and parents' names are as they were on ${d.issueDate}.`,
            `এটি ইস্যুকৃত সনদের সংরক্ষিত নথি, শিক্ষার্থীর বর্তমান তথ্য নয়: ${fmtNum(d.issueDate, lang)} তারিখের শ্রেণি, রোল ও অভিভাবকের নাম অনুযায়ী সংরক্ষিত।`,
            lang,
          )}
        </p>
      </div>

      <div className="card">
        <div className="print-sheet" style={{ minHeight: 520 }}>
          <div style={{ textAlign: 'center', marginBottom: 20 }}>
            <div style={{ fontSize: 24, fontWeight: 700 }}>
              {schoolNameFor(school?.instituteName, school?.instituteNameBn, lang) || bi('School', 'বিদ্যালয়', lang)}
            </div>
            {(school?.address || school?.addressBn) && (
              <div style={{ fontSize: 14 }}>{schoolAddressFor(school?.address, school?.addressBn, lang)}</div>
            )}
            {school?.eiin && (
              <div style={{ fontSize: 13 }}>
                {bi(`EIIN: ${school.eiin}`, `ইআইআইএন: ${fmtNum(school.eiin, lang)}`, lang)}
              </div>
            )}
            <div style={{
              marginTop: 18, fontWeight: 700, fontSize: 18,
              letterSpacing: lang === 'bn' ? 0 : 2,
              textTransform: lang === 'bn' ? 'none' : 'uppercase',
            }}>
              {typeLabel(d.type, lang)}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
            <span>{bi('Serial:', 'ক্রমিক নং:', lang)} <strong>{d.serialNo}</strong></span>
            <span>{bi('Date:', 'তারিখ:', lang)} {fmtNum(d.issueDate, lang)}</span>
          </div>

          <div style={{ marginTop: 24, fontSize: 16, lineHeight: 2 }}>
            {d.type === 'TRANSFER' && (
              lang === 'bn' ? (
                <p>
                  এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, {name}, পিতা:{' '}
                  <strong>{displayFather}</strong>, মাতা:{' '}
                  <strong>{displayMother}</strong>, অত্র প্রতিষ্ঠানের{' '}
                  <strong>{displayClass}</strong>-এর একজন শিক্ষার্থী ছিল, যার রোল নং{' '}
                  <strong>{displayRoll}</strong>
                  {displayReg ? <>, রেজিস্ট্রেশন নং <strong>{displayReg}</strong></> : null}।
                  {' '}সে গত <strong>{displayLeaving}</strong> তারিখে
                  {d.reason ? <> (<strong>{d.reason}</strong> কারণে)</> : null} অত্র প্রতিষ্ঠান
                  ত্যাগ করেছে। প্রতিষ্ঠানের সকল পাওনা পরিশোধ করা হয়েছে। আমি তার জীবনের
                  সার্বিক মঙ্গল ও সাফল্য কামনা করছি।
                </p>
              ) : (
                <p>
                  This is to certify that {name}, son/daughter of{' '}
                  <strong>{displayFather}</strong> and{' '}
                  <strong>{displayMother}</strong>, was a student of this
                  institution in <strong>{displayClass}</strong>, roll{' '}
                  <strong>{displayRoll}</strong>
                  {displayReg ? <>, registration number <strong>{displayReg}</strong></> : null}.
                  {' '}{pronoun === 'he/she' ? 'He/She' : ''} left this institution on{' '}
                  <strong>{displayLeaving}</strong>
                  {d.reason ? <> on account of <strong>{d.reason}</strong></> : null}.
                  All dues to the institution have been paid. I wish every success in life.
                </p>
              )
            )}

            {d.type === 'TESTIMONIAL' && (
              lang === 'bn' ? (
                <p>
                  এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, {name}, পিতা:{' '}
                  <strong>{displayFather}</strong>, মাতা:{' '}
                  <strong>{displayMother}</strong>, অত্র প্রতিষ্ঠানের{' '}
                  <strong>{displayClass}</strong>-এর একজন শিক্ষার্থী ছিল, যার রোল নং{' '}
                  <strong>{displayRoll}</strong>
                  {displayDob ? <>, জন্ম তারিখ: <strong>{displayDob}</strong></> : null}।
                  {' '}বিদ্যালয়ের নথিপত্র অনুযায়ী তার আচার-আচরণ{' '}
                  <strong>{displayConduct}</strong> ছিল। আমি তার জীবনের সার্বিক মঙ্গল ও
                  উত্তরোত্তর সাফল্য কামনা করছি।
                </p>
              ) : (
                <p>
                  This is to certify that {name}, son/daughter of{' '}
                  <strong>{displayFather}</strong> and{' '}
                  <strong>{displayMother}</strong>, was a student of this
                  institution in <strong>{displayClass}</strong>, roll{' '}
                  <strong>{displayRoll}</strong>
                  {displayDob ? <>, born on <strong>{displayDob}</strong></> : null}.
                  {' '}According to the records of this institution, conduct was{' '}
                  <strong>{displayConduct}</strong>. I wish every success in life.
                </p>
              )
            )}

            {d.type === 'CHARACTER' && (
              lang === 'bn' ? (
                <p>
                  এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, {name}, পিতা:{' '}
                  <strong>{displayFather}</strong>, অত্র প্রতিষ্ঠানের{' '}
                  <strong>{displayClass}</strong>-এর একজন শিক্ষার্থী। তার নৈতিক চরিত্র{' '}
                  <strong>{displayConduct}</strong>। আমার জানামতে সে প্রতিষ্ঠানের শৃঙ্খলা
                  পরিপন্থী কোনো কর্মকাণ্ডে জড়িত ছিল না।
                </p>
              ) : (
                <p>
                  This is to certify that {name}, son/daughter of{' '}
                  <strong>{displayFather}</strong>, a student of{' '}
                  <strong>{displayClass}</strong> of this institution, bears a{' '}
                  <strong>{d.conduct?.toLowerCase()}</strong> moral character.
                  {' '}To the best of my knowledge {pronoun === 'he/she' ? 'he/she' : ''} was
                  not involved in any activity against the discipline of the institution.
                </p>
              )
            )}

            {d.remarks && (
              <p style={{ fontSize: 15 }}>
                {lang === 'bn' ? <>মন্তব্য: {d.remarks}</> : d.remarks}
              </p>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 70 }}>
            <div style={{ borderTop: '1px solid #000', paddingTop: 6, fontSize: 14, textAlign: 'center', minWidth: 160 }}>
              {bi('Head Teacher', 'প্রধান শিক্ষক', lang)}<br />
              <span style={{ fontSize: 12 }}>
                {schoolNameFor(school?.instituteName, school?.instituteNameBn, lang)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
