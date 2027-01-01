import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { formatClassLabel, todayInDhaka } from '../data/attendance';
import {
  CONDUCTS,
  DOCUMENT_TYPES,
  type DocumentType,
  type IssuedDocument,
  classLabelFor,
  conductLabelFor,
  issueDocument,
  listDocuments,
  typeLabel,
} from '../data/documents';
import { type StudentDetail, findStudents } from '../data/people';
import { bi, fmtNum, studentDisplayName, tr, trClassName, useLang } from '../i18n';

export default function Certificates() {
  const lang = useLang();
  const { access } = useAuth();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [found, setFound] = useState<StudentDetail[]>([]);
  const [student, setStudent] = useState<StudentDetail | null>(null);

  const [type, setType] = useState<DocumentType>('TESTIMONIAL');
  const [issueDate, setIssueDate] = useState(todayInDhaka());
  const [dateOfLeaving, setDateOfLeaving] = useState('');
  const [reason, setReason] = useState('');
  const [conduct, setConduct] = useState(CONDUCTS[0]);
  const [remarks, setRemarks] = useState('');

  const [register, setRegister] = useState<IssuedDocument[]>([]);
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');

  const load = () =>
    listDocuments()
      .then(setRegister)
      .catch(() => setProblem('Could not read the register. Only the head and the office may.'))
      .finally(() => setBusy(false));

  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (search.trim().length < 2) { setFound([]); return; }
    let live = true;
    const t = setTimeout(() => {
      findStudents(null, search, true)
        .then((r) => { if (live) setFound(r.slice(0, 8)); })
        .catch(() => { if (live) setFound([]); });
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [search]);

  async function issue() {
    if (!student) { setProblem('Find the student first.'); return; }
    if (type === 'TRANSFER' && !dateOfLeaving) {
      setProblem('A transfer certificate needs the date the student left.');
      return;
    }
    setBusy(true);
    setProblem('');
    try {
      const serialNo = await issueDocument({
        type,
        student,
        issueDate,
        issuedBy: access.kind === 'staff' ? access.email : '',
        dateOfLeaving: type === 'TRANSFER' ? dateOfLeaving : undefined,
        reason: type === 'TRANSFER' ? reason : undefined,
        conduct: type === 'TRANSFER' ? undefined : conduct,
        remarks,
      });
      navigate(`/certificates/${serialNo}`);
    } catch {
      setProblem('That was refused. Only the head or the office may issue a certificate.');
      setBusy(false);
    }
  }

  return (
    <div className="wrap">
      <div className="card">
        <h1>{tr('Certificates', lang)}</h1>
        <h2>
          {student
            ? `${studentDisplayName(student, lang)} · ${formatClassLabel(trClassName(student.className, lang), student.section)} · ${tr('Roll', lang)} ${fmtNum(student.rollNo, lang)}`
            : bi('Find the student first', 'প্রথমে শিক্ষার্থী খুঁজুন', lang)}
        </h2>

        <label htmlFor="q">{tr('Student', lang)}</label>
        <input id="q" autoComplete="off"
               placeholder={bi('name, roll or student number', 'নাম, রোল বা শিক্ষার্থী আইডি', lang)}
               value={search} onChange={(e) => setSearch(e.target.value)} />
        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '6px 0 0' }}>
          {bi(
            'Students who have left are included — a transfer certificate is usually asked for after they have gone.',
            'বিদ্যালয় ত্যাগ করা শিক্ষার্থীরাও তালিকায় রয়েছে — সাধারণত ছাড়পত্র বিদ্যালয় ত্যাগের পরেই চাওয়া হয়।',
            lang,
          )}
        </p>
        {found.map((s) => (
          <div className="row" key={s.studentId}>
            <span style={{ color: 'var(--ink)' }}>
              {studentDisplayName(s, lang)}
              <span style={{ color: 'var(--muted)', marginLeft: 10 }}>
                {formatClassLabel(trClassName(s.className, lang), s.section)} · {tr('Roll', lang)} {fmtNum(s.rollNo, lang)}
              </span>
              {s.status === 'I' && <span className="pill none" style={{ marginLeft: 8 }}>{bi('left', 'ত্যাগ করেছে', lang)}</span>}
            </span>
            <button className="link" onClick={() => { setStudent(s); setSearch(''); setFound([]); }}>
              {bi('choose', 'নির্বাচন করুন', lang)}
            </button>
          </div>
        ))}
        {problem && <div className="err">{problem}</div>}
      </div>

      {student && (
        <div className="card">
          <h2>{bi('Issue', 'সনদ ইস্যু করুন', lang)}</h2>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ flex: '2 1 220px' }}>
              <label htmlFor="ty">{bi('Certificate', 'সনদের ধরন', lang)}</label>
              <select id="ty" value={type} onChange={(e) => setType(e.target.value as DocumentType)}>
                {DOCUMENT_TYPES.map((d) => (
                  <option key={d.type} value={d.type}>{typeLabel(d.type, lang)}</option>
                ))}
              </select>
            </div>
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="id">{bi('Issue date', 'ইস্যুর তারিখ', lang)}</label>
              <input id="id" type="date" value={issueDate}
                     onChange={(e) => setIssueDate(e.target.value)} />
            </div>
          </div>

          {type === 'TRANSFER' ? (
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 160px' }}>
                <label htmlFor="dl">{bi('Date of leaving', 'বিদ্যালয় ত্যাগের তারিখ', lang)}</label>
                <input id="dl" type="date" value={dateOfLeaving}
                       onChange={(e) => setDateOfLeaving(e.target.value)} />
              </div>
              <div style={{ flex: '2 1 220px' }}>
                <label htmlFor="rs">{bi('Reason', 'কারণ', lang)}</label>
                <input id="rs" placeholder={bi('guardian transferred', 'অভিভাবকের বদলি', lang)} value={reason}
                       onChange={(e) => setReason(e.target.value)} />
              </div>
            </div>
          ) : (
            <>
              <label htmlFor="cd">{bi('Conduct', 'আচার-আচরণ', lang)}</label>
              <select id="cd" value={conduct} onChange={(e) => setConduct(e.target.value)}>
                {CONDUCTS.map((c) => <option key={c} value={c}>{conductLabelFor(c, lang)}</option>)}
              </select>
            </>
          )}

          <label htmlFor="rm">{bi('Remarks', 'মন্তব্য', lang)}</label>
          <input id="rm" value={remarks} onChange={(e) => setRemarks(e.target.value)} />

          <button onClick={issue} disabled={busy}>
            {busy
              ? bi('Issuing…', 'ইস্যু হচ্ছে…', lang)
              : bi(`Issue ${typeLabel(type).toLowerCase()}`, `${typeLabel(type, 'bn')} ইস্যু করুন`, lang)}
          </button>
          <p style={{ color: 'var(--muted)', fontSize: 13 }}>
            {bi(
              "The certificate is recorded in the register with a serial number before it is printed, and the student's class and parents' names are copied onto it as they are today — a transfer certificate must keep saying Class 8 even after the roll is promoted.",
              'প্রিন্টের আগে সনদটি ক্রমিক নম্বরসহ রেজিস্টারে সংরক্ষণ করা হয় এবং শিক্ষার্থীর আজকের শ্রেণি ও পিতা-মাতার নাম অপরিবর্তনীয়ভাবে নথিতে যুক্ত হয়।',
              lang,
            )}
          </p>
        </div>
      )}

      <div className="card">
        <h2>
          {busy
            ? bi('Working…', 'কাজ চলছে…', lang)
            : bi(`Register · ${register.length} issued`, `রেজিস্টার · ${fmtNum(register.length, lang)}টি ইস্যুকৃত`, lang)}
        </h2>
        {!busy && register.length === 0 && (
          <p style={{ color: 'var(--muted)', margin: 0 }}>{bi('Nothing has been issued yet.', 'এখনও কোনো সনদ ইস্যু করা হয়নি।', lang)}</p>
        )}
        {register.map((d) => (
          <div className="row" key={d.serialNo}>
            <span style={{ color: 'var(--ink)' }}>
              <Link to={`/certificates/${d.serialNo}`}>{d.serialNo}</Link>
              <span style={{ color: 'var(--muted)', marginLeft: 10 }}>
                {studentDisplayName(d.studentName, d.studentNameBn, lang)} · {classLabelFor(d.classLabel, lang)}
              </span>
            </span>
            <span>
              <span style={{ color: 'var(--muted)', marginRight: 12 }}>{typeLabel(d.type, lang)}</span>
              {fmtNum(d.issueDate, lang)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
