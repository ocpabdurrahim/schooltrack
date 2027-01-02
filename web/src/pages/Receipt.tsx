import { isAdminRole } from '../data/roles';
import { Fragment, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../auth';
import { type SchoolSettings, getSettings } from '../data/admin';
import { todayInDhaka } from '../data/attendance';
import {
  type Payment,
  deletePayment,
  getPayment,
  isPaymentUnpaid,
  markReceiptPaid,
  receiptBilledTotal,
} from '../data/fees';
import { type StudentDetail, getStudent } from '../data/people';
import { normalPrivilege } from '../data/privileges';
import { summarizeChallanLines, takaInWords } from '../data/words';
import {
  bi,
  fmtMoney,
  fmtNum,
  schoolAddressFor,
  schoolNameFor,
  studentDisplayName,
  tr,
  trClassName,
  trFeeHead,
  trPeriodLabel,
  useLang,
} from '../i18n';

type ViewTab = 'challan' | 'detail';

const BN_0_99 = [
  'শূন্য', 'এক', 'দুই', 'তিন', 'চার', 'পাঁচ', 'ছয়', 'সাত', 'আট', 'নয়',
  'দশ', 'এগারো', 'বারো', 'তেরো', 'চৌদ্দ', 'পনেরো', 'ষোলো', 'সতেরো', 'আঠারো', 'উনিশ',
  'বিশ', 'একুশ', 'বাইশ', 'তেইশ', 'চব্বিশ', 'পঁচিশ', 'ছাব্বিশ', 'সাতাশ', 'আটাশ', 'ঊনত্রিশ',
  'ত্রিশ', 'একত্রিশ', 'বত্রিশ', 'তেত্রিশ', 'চৌত্রিশ', 'পঁয়ত্রিশ', 'ছত্রিশ', 'সাঁইত্রিশ', 'আটত্রিশ', 'ঊনচল্লিশ',
  'চল্লিশ', 'একচল্লিশ', 'বিয়াল্লিশ', 'তেতাল্লিশ', 'চুয়াল্লিশ', 'পঁয়তাল্লিশ', 'ছেচল্লিশ', 'সাতচল্লিশ', 'আটচল্লিশ', 'ঊনপঞ্চাশ',
  'পঞ্চাশ', 'একান্ন', 'বাহান্ন', 'তিপ্পান্ন', 'চুয়ান্ন', 'পঞ্চান্ন', 'ছাপ্পান্ন', 'সাতান্ন', 'আটান্ন', 'ঊনষাট',
  'ষাট', 'একষট্টি', 'বাষট্টি', 'তেষট্টি', 'চৌষট্টি', 'পঁয়ষট্টি', 'ছেষট্টি', 'সাতষট্টি', 'আটষট্টি', 'ঊনসত্তর',
  'সত্তর', 'একাত্তর', 'বাহাত্তর', 'তিয়াত্তর', 'চুয়াত্তর', 'পঁচাত্তর', 'ছিয়াত্তর', 'সাতাত্তর', 'আটাত্তর', 'ঊনআশি',
  'আশি', 'একাশি', 'বিরাশি', 'তিরাশি', 'চুরাশি', 'পঁচাশি', 'ছিয়াশি', 'সাতাশি', 'আটাশি', 'ঊননব্বই',
  'নব্বই', 'একানব্বই', 'বিরানব্বই', 'তিরানব্বই', 'চুরানব্বই', 'পঁচানব্বই', 'ছিয়ানব্বই', 'সাতানব্বই', 'আটানব্বই', 'নিরানব্বই',
];

function underThousandBn(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (h > 0) parts.push(`${BN_0_99[h]} শত`);
  if (rest > 0) parts.push(BN_0_99[rest]);
  return parts.join(' ');
}

function takaInWordsBn(amount: number): string {
  if (!Number.isFinite(amount) || amount < 0) return 'শূন্য টাকা মাত্র';
  const whole = Math.floor(amount + 1e-6);
  const paisa = Math.round((amount - whole) * 100);

  const wordsForInt = (n: number): string => {
    if (n === 0) return 'শূন্য';
    const crore = Math.floor(n / 10_000_000);
    const lakh = Math.floor((n % 10_000_000) / 100_000);
    const thousand = Math.floor((n % 100_000) / 1_000);
    const rem = n % 1_000;
    const parts: string[] = [];
    if (crore) parts.push(`${wordsForInt(crore)} কোটি`);
    if (lakh) parts.push(`${BN_0_99[lakh]} লক্ষ`);
    if (thousand) parts.push(`${BN_0_99[thousand]} হাজার`);
    if (rem) parts.push(underThousandBn(rem));
    return parts.join(' ');
  };

  const main = `${wordsForInt(whole)} টাকা`;
  return paisa > 0 ? `${main} ${BN_0_99[paisa]} পয়সা মাত্র` : `${main} মাত্র`;
}

function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

/** One receipt, rendered as an A4 Landscape 3-part challan and detailed ledger view. */
export default function Receipt() {
  const { receiptNo = '' } = useParams();
  const navigate = useNavigate();
  const { access } = useAuth();
  const lang = useLang();
  const [p, setP] = useState<Payment | null>(null);
  const [school, setSchool] = useState<SchoolSettings | null>(null);
  const [student, setStudent] = useState<StudentDetail | null>(null);
  const [tab, setTab] = useState<ViewTab>('challan');
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');

  // Mark-as-paid and delete controls
  const [showPayBox, setShowPayBox] = useState(false);
  const [payMethod, setPayMethod] = useState('Cash');
  const [payDate, setPayDate] = useState(todayInDhaka());
  const [payRemarks, setPayRemarks] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [actionErr, setActionErr] = useState('');

  const trClassLabel = (lbl: string) => {
    const idx = lbl.indexOf(' - ');
    return idx > -1 ? `${trClassName(lbl.slice(0, idx), lang)} - ${lbl.slice(idx + 3)}` : trClassName(lbl, lang);
  };
  const trMethod = (m: string) => (m === 'Cheque' ? bi('Cheque', 'চেক', lang) : tr(m, lang));
  const trPriv = (priv: string) => (priv === 'General' ? bi('General', 'সাধারণ', lang) : tr(priv, lang));
  const trPeriodText = (raw: string) => {
    if (!raw) return '';
    if (lang === 'en') return raw;
    if (raw.includes(' .. ')) {
      const m = raw.match(/^(.*?) \.\. (.*?) \((\d+)\)$/);
      if (m) return `${trPeriodLabel(m[1], lang)} .. ${trPeriodLabel(m[2], lang)} (${fmtNum(m[3], lang)})`;
    }
    if (raw.includes(', ')) {
      return raw.split(', ').map((part) => trPeriodLabel(part, lang)).join(', ');
    }
    return trPeriodLabel(raw, lang);
  };

  const COPY_DEFS = [
    {
      key: 'student',
      banner: bi('[ 1. Student Copy ]', '[ ১. শিক্ষার্থী কপি ]', lang),
      sub: bi('To be kept by student / guardian', 'শিক্ষার্থী / অভিভাবকের নিকট সংরক্ষণীয়', lang),
      badgeClass: 'challan-badge-student',
      note: bi(
        '• Student / Guardian: Please preserve this stamped copy carefully as official proof of fee payment.',
        '• শিক্ষার্থী / অভিভাবক: ফি পরিশোধের দাপ্তরিক প্রমাণ হিসেবে সিলমোহরযুক্ত এই কপিটি যত্নসহকারে সংরক্ষণ করুন।',
        lang,
      ),
    },
    {
      key: 'school',
      banner: bi('[ 2. School Copy ]', '[ ২. বিদ্যালয় কপি ]', lang),
      sub: bi('To be kept in school accounts register', 'বিদ্যালয়ের হিসাব রেজিস্টারে সংরক্ষণীয়', lang),
      badgeClass: 'challan-badge-school',
      note: bi(
        '• School office: File this copy in the fee accounts ledger against the sequential receipt register.',
        '• বিদ্যালয় অফিস: ধারাবাহিক রসিদ রেজিস্টার অনুযায়ী হিসাব খাতায় এই কপিটি সংরক্ষণ করুন।',
        lang,
      ),
    },
    {
      key: 'bank',
      banner: bi('[ 3. Bank / Office Copy ]', '[ ৩. ব্যাংক / অফিস কপি ]', lang),
      sub: bi('To be kept at bank or office upon deposit', 'টাকা জমার পর ব্যাংক বা অফিসে সংরক্ষণীয়', lang),
      badgeClass: 'challan-badge-bank',
      note: bi(
        '• Bank / Office cashier: Receive deposit, seal all 3 copies, retain this copy and return student & school copies.',
        '• ব্যাংক / অফিস ক্যাশিয়ার: টাকা গ্রহণ করে ৩টি কপিতে সিল দিন, এই কপি সংরক্ষণ করুন এবং শিক্ষার্থী ও বিদ্যালয়ের কপি ফেরত দিন।',
        lang,
      ),
    },
  ] as const;

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [got, s] = await Promise.all([getPayment(receiptNo), getSettings()]);
        if (!live) return;
        setSchool(s);
        if (!got) {
          setState('missing');
          return;
        }
        setP(got);
        setPayMethod(got.method || 'Cash');
        setPayRemarks(got.remarks ?? '');
        setState('ready');
        getStudent(got.studentId)
          .then((st) => { if (live && st) setStudent(st); })
          .catch(() => {});
      } catch {
        if (live) setState('error');
      }
    })();
    return () => { live = false; };
  }, [receiptNo]);

  // Landscape A4 whenever the 3-Part Challan is active; Portrait for Detailed view.
  useEffect(() => {
    if (tab !== 'challan') return undefined;
    const style = document.createElement('style');
    style.textContent = '@page { size: A4 landscape; margin: 5mm 6mm; }';
    document.head.appendChild(style);
    return () => { document.head.removeChild(style); };
  }, [tab]);

  if (state === 'loading') return <div className="wrap"><div className="card">{tr('Loading…', lang)}</div></div>;
  if (state === 'missing') {
    return (
      <div className="wrap"><div className="card">
        <p style={{ margin: 0 }}>
          {bi(`No receipt ${receiptNo}.`, `${fmtNum(receiptNo, lang)} নং রসিদ পাওয়া যায়নি।`, lang)}{' '}
          <Link to="/fees/receipts">{bi('All receipts', 'সকল রসিদ', lang)}</Link>
        </p>
      </div></div>
    );
  }
  const unpaid = isPaymentUnpaid(p);
  const canDeleteReceipt = access.kind === 'staff' && (
    isAdminRole(access.role) ||
    access.role === 'ACCOUNTS' ||
    (unpaid && access.role === 'CLASS_TEACHER')
  );
  if (state === 'error' || !p) {
    return (
      <div className="wrap"><div className="card"><div className="err">
        {bi(
          "Could not read that receipt. Only authorized staff or the student's guardian may.",
          'রসিদটি পড়া যায়নি। কেবল অনুমোদিত কর্মচারী বা শিক্ষার্থীর অভিভাবক এটি দেখতে পারবেন।',
          lang,
        )}
      </div></div></div>
    );
  }
  const billedTotal = receiptBilledTotal(p);
  const totalGross = Math.round(p.lines.reduce((t, l) => t + (Number(l.grossAmount) || 0), 0) * 100) / 100;
  const discount = Math.round(
    p.lines.reduce(
      (t, l) => t + (unpaid ? (Number(l.pendingDiscount) || 0) : (Number(l.discountAmount) || 0)),
      0,
    ) * 100,
  ) / 100;
  const challanItems = summarizeChallanLines(p.lines);
  const sessions = [...new Set(p.lines.map((l) => l.sessionYear).filter(Boolean))];
  const sessionText = sessions.length ? sessions.join(', ') : (school?.sessionLabel ?? p.paymentDate.slice(0, 4));
  const displaySchoolName = schoolNameFor(school?.instituteName, school?.instituteNameBn, lang) || tr('School', lang);
  const displaySchoolAddress = schoolAddressFor(school?.address, school?.addressBn, lang);
  const subParts = [
    displaySchoolAddress,
    school?.eiin ? `${bi('EIIN', 'ইআইআইএন', lang)}: ${fmtNum(school.eiin, lang)}` : '',
  ].filter(Boolean);
  const targetAmount = unpaid ? billedTotal : p.totalAmount;
  const words = lang === 'bn' ? takaInWordsBn(targetAmount) : takaInWords(targetAmount);
  const displayStudentName = studentDisplayName(student ?? p.studentName, lang);

  function printChallan() {
    if (tab !== 'challan') {
      setTab('challan');
      setTimeout(() => window.print(), 60);
    } else {
      window.print();
    }
  }

  async function handleMarkPaid() {
    if (!p || !unpaid) return;
    setBusyAction(true);
    setActionErr('');
    try {
      const updated = await markReceiptPaid({
        receiptNo: p.receiptNo,
        method: payMethod,
        paymentDate: payDate,
        remarks: payRemarks,
        paidBy: access.kind === 'staff' ? access.email : '',
      });
      setP(updated);
      setShowPayBox(false);
    } catch {
      setActionErr(bi(
        'Could not mark receipt as paid. Ensure you have permission and rules are deployed.',
        'রসিদটি পরিশোধিত হিসেবে চিহ্নিত করা যায়নি। আপনার অনুমতি রয়েছে কিনা দেখুন।',
        lang,
      ));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDelete() {
    if (!p) return;
    setBusyAction(true);
    setActionErr('');
    try {
      await deletePayment(p.receiptNo);
      navigate('/fees/receipts', { replace: true });
    } catch {
      setActionErr(bi(
        'Could not delete receipt. Ensure you have permission and rules are deployed.',
        'রসিদটি মুছে ফেলা যায়নি। আপনার অনুমতি রয়েছে কিনা দেখুন।',
        lang,
      ));
      setBusyAction(false);
    }
  }

  return (
    <div className={`wrap ${tab === 'challan' ? 'challan-wide' : ''}`}>
      {/* Screen Header & View Switcher */}
      <div className="collect-head no-print">
        <div>
          <Link to="/fees/receipts" className="collect-back">
            {bi('← All receipts', '← সকল রসিদ', lang)}
          </Link>
          <h1>{tr('Fee Receipt & 3-Part Challan', lang)}</h1>
          <p className="collect-head-sub">
            {bi('Receipt', 'রসিদ', lang)} <strong>{fmtNum(p.receiptNo, lang)}</strong> ·{' '}
            <Link to={`/students/${p.studentId}`}>{displayStudentName}</Link> ({trClassLabel(p.classLabel)} · {tr('Roll', lang)} {fmtNum(p.rollNo, lang)}) ·{' '}
            <span className={`collect-badge ${unpaid ? 'bad' : 'accent'}`}>
              {unpaid ? tr('UNPAID CHALLAN', lang) : tr('PAID', lang)}
            </span>
          </p>
          {p.receiptNo.startsWith('OFFLINE-') && (
            <p className="hint" style={{ marginTop: 4, color: 'var(--warn-ink, #7a4b00)' }}>
              {bi(
                'Saved offline — official receipt number will be assigned automatically once synced online.',
                'অফলাইনে সংরক্ষিত — অনলাইনে সিঙ্ক হলে স্বয়ংক্রিয়ভাবে দাপ্তরিক রসিদ নম্বর নির্ধারিত হবে।',
                lang,
              )}
            </p>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {unpaid && (
            <button
              type="button"
              style={{ marginTop: 0 }}
              onClick={() => { setConfirmDelete(false); setShowPayBox((v) => !v); }}
              disabled={busyAction}
            >
              {bi('Collect / Mark Paid', 'আদায় / পরিশোধিত করুন', lang)}
            </button>
          )}
          <button type="button" style={{ marginTop: 0 }} className={unpaid ? 'ghost' : undefined} onClick={printChallan}>
            {bi('Print 3-Part Challan', '৩-অংশের চালান প্রিন্ট', lang)}
          </button>
          {tab === 'detail' && (
            <button type="button" className="ghost" style={{ marginTop: 0 }} onClick={() => window.print()}>
              {bi('Print Detailed Receipt', 'বিস্তারিত রসিদ প্রিন্ট', lang)}
            </button>
          )}
          <Link to="/fees/collect" className="collect-btn-outline">
            {bi('Collect Another', 'আরেকটি ফি আদায়', lang)}
          </Link>
          {canDeleteReceipt && (
            <button
              type="button"
              className="collect-btn-outline danger"
              style={{ marginTop: 0 }}
              onClick={() => { setShowPayBox(false); setConfirmDelete((v) => !v); }}
              disabled={busyAction}
            >
              {unpaid ? bi('Delete Unpaid Receipt', 'অপরিশোধিত রসিদ মুছুন', lang) : tr('Delete', lang)}
            </button>
          )}
        </div>
      </div>

      {actionErr && <div className="err no-print" style={{ marginBottom: 12 }}>{actionErr}</div>}

      {showPayBox && unpaid && (
        <div className="challan-action-panel pay no-print">
          <div style={{ fontWeight: 700, marginBottom: 10, color: 'var(--accent-ink)' }}>
            {bi(
              `Collect Payment for Unpaid Challan ${p.receiptNo} (Net Payable: ৳${fmtMoney(billedTotal, lang)})`,
              `অপরিশোধিত চালান ${fmtNum(p.receiptNo, lang)}-এর টাকা আদায় (প্রদেয়: ৳${fmtMoney(billedTotal, lang)})`,
              lang,
            )}
          </div>
          <div className="collect-grid-pay">
            <div className="collect-field">
              <label htmlFor="rcpt-pm">{bi('Payment Method', 'পরিশোধের মাধ্যম', lang)}</label>
              <select id="rcpt-pm" value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                {['Cash', 'bKash', 'Nagad', 'Bank', 'Card'].map((x) => (
                  <option key={x} value={x}>{trMethod(x)}</option>
                ))}
              </select>
            </div>
            <div className="collect-field">
              <label htmlFor="rcpt-pd">{bi('Payment Date', 'পরিশোধের তারিখ', lang)}</label>
              <input id="rcpt-pd" type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} />
            </div>
            <div className="collect-field">
              <label htmlFor="rcpt-pr">{bi('Remarks / Transaction Ref (Optional)', 'মন্তব্য / লেনদেন নম্বর (ঐচ্ছিক)', lang)}</label>
              <input
                id="rcpt-pr"
                placeholder={bi('e.g. Bank slip or TrxID', 'যেমন: ব্যাংক স্লিপ বা TrxID', lang)}
                value={payRemarks}
                onChange={(e) => setPayRemarks(e.target.value)}
              />
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 12 }}>
            <button
              type="button"
              className="ghost"
              style={{ marginTop: 0 }}
              onClick={() => setShowPayBox(false)}
              disabled={busyAction}
            >
              {tr('Cancel', lang)}
            </button>
            <button
              type="button"
              style={{ marginTop: 0 }}
              onClick={handleMarkPaid}
              disabled={busyAction}
            >
              {busyAction
                ? bi('Saving Payment…', 'সংরক্ষণ হচ্ছে…', lang)
                : bi(`Confirm Paid (৳${fmtMoney(billedTotal, lang)})`, `পরিশোধ নিশ্চিত করুন (৳${fmtMoney(billedTotal, lang)})`, lang)}
            </button>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div className="challan-action-panel danger no-print">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <strong style={{ color: 'var(--bad)' }}>
                {bi(`Delete ${p.receiptNo}?`, `${fmtNum(p.receiptNo, lang)} মুছে ফেলবেন?`, lang)}
              </strong>
              <div style={{ fontSize: 13, color: 'var(--ink-soft)', marginTop: 2 }}>
                {bi(
                  `This permanently removes the ${unpaid ? 'unpaid challan' : 'paid receipt'} for ${p.studentName} from Firestore.`,
                  `এতে ${displayStudentName}-এর ${unpaid ? 'অপরিশোধিত চালানটি' : 'পরিশোধিত রসিদটি'} স্থায়ীভাবে মুছে যাবে।`,
                  lang,
                )}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="ghost"
                style={{ marginTop: 0 }}
                onClick={() => setConfirmDelete(false)}
                disabled={busyAction}
              >
                {tr('Cancel', lang)}
              </button>
              <button
                type="button"
                className="collect-btn-sm danger"
                style={{ padding: '8px 14px', fontSize: 13.5, background: '#fff' }}
                onClick={handleDelete}
                disabled={busyAction}
              >
                {busyAction ? bi('Deleting…', 'মুছে ফেলা হচ্ছে…', lang) : bi('Confirm Delete', 'নিশ্চিত মুছুন', lang)}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="challan-tabs no-print">
        <button
          type="button"
          className={`challan-tab ${tab === 'challan' ? 'active' : ''}`}
          onClick={() => setTab('challan')}
        >
          {bi('3-Part Bank Challan (Print View)', '৩-অংশের ব্যাংক চালান (প্রিন্ট ভিউ)', lang)}
        </button>
        <button
          type="button"
          className={`challan-tab ${tab === 'detail' ? 'active' : ''}`}
          onClick={() => setTab('detail')}
        >
          {bi('Detailed Ledger & Line Items', 'বিস্তারিত খাত ও হিসাব', lang)}
        </button>
      </div>

      {tab === 'challan' && (
        <>
          <div className="challan-info-banner no-print">
            <span>
              <strong>{bi('A4 Landscape 3-Column Challan:', 'A4 আড়াআড়ি ৩-কলাম চালান:', lang)}</strong>{' '}
              {bi(
                'Formatted with 3 identical copies for Bank / Office, Student, and School.',
                'ব্যাংক / অফিস, শিক্ষার্থী এবং বিদ্যালয়ের জন্য ৩টি অভিন্ন কপিতে বিন্যস্ত।',
                lang,
              )}
            </span>
            <span className="collect-badge">{bi('A4 Landscape Layout', 'A4 আড়াআড়ি লেআউট', lang)}</span>
          </div>

          <div className="challan-wrapper">
            <div className="challan-row-container">
              {COPY_DEFS.map((copy, idx) => (
                <Fragment key={copy.key}>
                  <div className="challan-copy-column">
                    <div className="challan-col-box">
                      <div>
                        {/* Header */}
                        <div className="challan-header">
                          <div className="challan-school-name">
                            {displaySchoolName}
                          </div>
                          {subParts.length > 0 && (
                            <div className="challan-school-sub">{subParts.join(' · ')}</div>
                          )}
                          <div className="challan-title-bar">
                            <span>{bi('FEE DEPOSIT CHALLAN', 'ফি জমার চালান', lang)}</span>
                            <span className="challan-session-badge">
                              {tr('Session', lang)}: {fmtNum(sessionText, lang)}
                            </span>
                          </div>
                        </div>

                        {/* Copy Badge Banner */}
                        <div className={`challan-badge-banner ${copy.badgeClass}`}>
                          <span>{copy.banner}</span>
                          <span className="challan-badge-sub">{copy.sub}</span>
                        </div>

                        {/* Meta Card */}
                        <div className="challan-meta-card">
                          <div className="challan-meta-row">
                            <span>
                              <strong className="challan-meta-label">{bi('Receipt:', 'রসিদ নং:', lang)}</strong>{' '}
                              <span className="challan-mono">{fmtNum(p.receiptNo, lang)}</span>
                            </span>
                            <span>
                              <strong className="challan-meta-label">{bi('Date:', 'তারিখ:', lang)}</strong>{' '}
                              {fmtNum(formatDate(p.paymentDate), lang)}
                            </span>
                          </div>
                          <div className="challan-meta-row">
                            <span>
                              <strong className="challan-meta-label">{bi('Method:', 'মাধ্যম:', lang)}</strong>{' '}
                              {trMethod(p.method)}
                            </span>
                            <span>
                              <strong className="challan-meta-label">{bi('Status:', 'অবস্থা:', lang)}</strong>{' '}
                              <span className={unpaid ? 'challan-unpaid-pill' : 'challan-paid-pill'}>
                                {unpaid ? tr('UNPAID', lang) : tr('PAID', lang)}
                              </span>
                            </span>
                          </div>
                          <div className="challan-meta-divider" />
                          <div className="challan-meta-row">
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              <strong>{bi('Student:', 'শিক্ষার্থী:', lang)}</strong>{' '}
                              <strong>{displayStudentName}</strong>
                            </span>
                            {student?.regNo && (
                              <span className="challan-reg-pill">{fmtNum(student.regNo, lang)}</span>
                            )}
                          </div>
                          <div className="challan-meta-row">
                            <span>
                              <strong>{bi('Class:', 'শ্রেণি:', lang)}</strong> {trClassLabel(p.classLabel)} ({tr('Roll', lang)}:{' '}
                              <strong>{fmtNum(p.rollNo, lang)}</strong>)
                            </span>
                            {student?.groupName && (
                              <span style={{ color: '#475569' }}>{tr(student.groupName, lang)}</span>
                            )}
                          </div>
                        </div>

                        {/* Fee Particulars Table */}
                        <table className="challan-items-table">
                          <thead>
                            <tr>
                              <th>{bi('Fee Particulars', 'ফি-এর বিবরণ', lang)}</th>
                              <th style={{ textAlign: 'right', width: '32%' }}>{bi('Amount (৳)', 'টাকা (৳)', lang)}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {challanItems.map((item, i) => (
                              <tr key={`${item.feeHeadId}-${i}`}>
                                <td>
                                  <strong>{trFeeHead(item.headName, lang)}</strong>
                                  {item.periodSummary && (
                                    <div className="challan-item-period">{trPeriodText(item.periodSummary)}</div>
                                  )}
                                </td>
                                <td style={{ textAlign: 'right', fontWeight: 700, verticalAlign: 'middle' }}>
                                  ৳{fmtMoney(unpaid ? item.billedAmount : item.amountPaid, lang)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>

                        {/* Summary & Amount in Words */}
                        <div className="challan-summary">
                          <div className="challan-sum-row">
                            <span style={{ color: '#64748b' }}>{bi('Total Gross:', 'মোট ধার্য:', lang)}</span>
                            <strong>৳{fmtMoney(totalGross, lang)}</strong>
                          </div>
                          {discount > 0 && (
                            <div className="challan-sum-row" style={{ color: 'var(--accent-ink)' }}>
                              <span>{bi('Discount Allowed:', 'ছাড়:', lang)}</span>
                              <strong>-৳{fmtMoney(discount, lang)}</strong>
                            </div>
                          )}
                          {unpaid ? (
                            <>
                              <div className="challan-sum-row">
                                <span style={{ color: '#64748b' }}>{bi('Paid to Date:', 'এ পর্যন্ত পরিশোধিত:', lang)}</span>
                                <strong>৳{fmtMoney(0, lang)}</strong>
                              </div>
                              <div className="challan-sum-row challan-sum-highlight" style={{ color: 'var(--bad)' }}>
                                <span>{bi('Net Payable / Due:', 'প্রদেয় / বকেয়া:', lang)}</span>
                                <span>৳{fmtMoney(billedTotal, lang)}</span>
                              </div>
                              <div className="challan-words">
                                <strong>{bi('In Words (Payable):', 'কথায় (প্রদেয়):', lang)}</strong> {words}
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="challan-sum-row challan-sum-highlight">
                                <span>{bi('Total Paid:', 'মোট পরিশোধিত:', lang)}</span>
                                <span>৳{fmtMoney(p.totalAmount, lang)}</span>
                              </div>
                              <div className="challan-words">
                                <strong>{bi('In Words:', 'কথায়:', lang)}</strong> {words}
                              </div>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Bottom Signatures & Instructions */}
                      <div>
                        <div className="challan-signatures">
                          <div className="challan-sig-col">
                            <div className="challan-sig-line">{bi('Depositor / Student', 'জমাদানকারী / শিক্ষার্থী', lang)}</div>
                          </div>
                          <div className="challan-sig-col">
                            <div className="challan-sig-line">{bi('Bank / Cashier & Seal', 'ব্যাংক / ক্যাশিয়ার ও সিল', lang)}</div>
                          </div>
                          <div className="challan-sig-col">
                            <div className="challan-sig-line">{bi('School Accounts', 'বিদ্যালয় হিসাব শাখা', lang)}</div>
                          </div>
                        </div>
                        <div className="challan-instruction">{copy.note}</div>
                      </div>
                    </div>
                  </div>

                  {idx < COPY_DEFS.length - 1 && (
                    <div className="challan-divider-col">
                      <span className="challan-scissor">✂</span>
                      <div className="challan-cut-line" />
                      <span className="challan-scissor">✂</span>
                    </div>
                  )}
                </Fragment>
              ))}
            </div>
          </div>
        </>
      )}

      {tab === 'detail' && (
        <div className="card">
          <div className="print-sheet">
            <div style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
              gap: 14, flexWrap: 'wrap', paddingBottom: 14, borderBottom: '1px solid var(--line)',
            }}>
              <div>
                <h2 style={{ fontSize: 20, margin: '0 0 4px', color: 'var(--ink)' }}>
                  {displaySchoolName}
                </h2>
                {subParts.length > 0 && (
                  <div style={{ fontSize: 13, color: 'var(--muted)' }}>{subParts.join(' · ')}</div>
                )}
                <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 2 }}>
                  {bi('Official Fee Receipt', 'দাপ্তরিক ফি রসিদ', lang)} · {tr('Session', lang)}:{' '}
                  <strong>{fmtNum(sessionText, lang)}</strong>
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className="challan-mono" style={{ fontSize: 16 }}>{fmtNum(p.receiptNo, lang)}</div>
                <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                  {tr('Date', lang)}: <strong>{fmtNum(formatDate(p.paymentDate), lang)}</strong>
                </div>
                <span className={`collect-badge ${unpaid ? 'bad' : 'accent'}`} style={{ marginTop: 6 }}>
                  {unpaid ? tr('UNPAID', lang) : tr('PAID', lang)}
                </span>
              </div>
            </div>

            <div className="receipt-detail-grid">
              <div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('Student', lang)}</div>
                <strong>{displayStudentName}</strong>
                <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                  {trClassLabel(p.classLabel)} · {tr('Roll', lang)} {fmtNum(p.rollNo, lang)}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                  {bi('Registration & Privilege', 'রেজিস্ট্রেশন ও সুবিধা', lang)}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                  {student?.regNo && <span className="collect-badge">{fmtNum(student.regNo, lang)}</span>}
                  <span className="collect-badge info">
                    {student ? trPriv(normalPrivilege(student.privilege)) : tr('Student', lang)}
                  </span>
                </div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>{bi('Payment Method', 'পরিশোধের মাধ্যম', lang)}</div>
                <strong>{trMethod(p.method)}</strong>
                {p.remarks && (
                  <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{p.remarks}</div>
                )}
              </div>
              <div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                  {unpaid ? bi('Net Payable (Unpaid)', 'প্রদেয় (অপরিশোধিত)', lang) : tr('Amount Paid', lang)}
                </div>
                <div style={{ fontSize: 20, fontWeight: 800, color: unpaid ? 'var(--bad)' : 'var(--accent)' }}>
                  ৳{fmtMoney(unpaid ? billedTotal : p.totalAmount, lang)}
                </div>
              </div>
            </div>

            <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10 }}>
              <thead>
                <tr style={{ borderBottom: '1.5px solid var(--line)', textAlign: 'left' }}>
                  <th style={{ padding: '7px 4px' }}>{bi('Fee Particulars', 'ফি-এর বিবরণ', lang)}</th>
                  <th style={{ padding: '7px 4px' }}>{bi('Period', 'সময়কাল', lang)}</th>
                  <th style={{ padding: '7px 4px', textAlign: 'right' }}>{bi('Gross (৳)', 'ধার্য (৳)', lang)}</th>
                  <th style={{ padding: '7px 4px', textAlign: 'right' }}>{bi('Discount (৳)', 'ছাড় (৳)', lang)}</th>
                  <th style={{ padding: '7px 4px', textAlign: 'right' }}>
                    {unpaid ? bi('Payable (৳)', 'প্রদেয় (৳)', lang) : bi('Paid (৳)', 'পরিশোধিত (৳)', lang)}
                  </th>
                </tr>
              </thead>
              <tbody>
                {p.lines.map((l, i) => {
                  const lineDisc = unpaid ? (Number(l.pendingDiscount) || 0) : (Number(l.discountAmount) || 0);
                  const lineVal = unpaid
                    ? (l.billedAmount !== undefined ? Number(l.billedAmount) || 0 : Number(l.amountPaid) || 0)
                    : Number(l.amountPaid) || 0;
                  return (
                    <tr key={`${l.feeHeadId}-${l.periodLabel}-${i}`}
                        style={{ borderBottom: '1px solid var(--line-soft)' }}>
                      <td style={{ padding: '7px 4px', fontWeight: 600 }}>{trFeeHead(l.headName, lang)}</td>
                      <td style={{ padding: '7px 4px', color: 'var(--muted)' }}>{trPeriodText(l.periodLabel)}</td>
                      <td style={{ padding: '7px 4px', textAlign: 'right' }}>৳{fmtMoney(l.grossAmount, lang)}</td>
                      <td style={{ padding: '7px 4px', textAlign: 'right' }}>
                        {lineDisc ? `৳${fmtMoney(lineDisc, lang)}` : '—'}
                      </td>
                      <td style={{ padding: '7px 4px', textAlign: 'right', fontWeight: 700 }}>
                        ৳{fmtMoney(lineVal, lang)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={4} style={{ padding: '10px 4px 4px', textAlign: 'right', color: 'var(--muted)' }}>
                    {bi('Total Gross', 'মোট ধার্য', lang)}
                  </td>
                  <td style={{ padding: '10px 4px 4px', textAlign: 'right', fontWeight: 600 }}>
                    ৳{fmtMoney(totalGross, lang)}
                  </td>
                </tr>
                {discount > 0 && (
                  <tr>
                    <td colSpan={4} style={{ padding: '4px', textAlign: 'right', color: 'var(--accent-ink)' }}>
                      {bi('Discount Allowed', 'ছাড়', lang)}
                    </td>
                    <td style={{ padding: '4px', textAlign: 'right', fontWeight: 600, color: 'var(--accent-ink)' }}>
                      -৳{fmtMoney(discount, lang)}
                    </td>
                  </tr>
                )}
                <tr>
                  <td colSpan={4} style={{ padding: '8px 4px', textAlign: 'right', fontWeight: 800, fontSize: 15 }}>
                    {unpaid
                      ? bi('Net Payable / Due (Paid: ৳0)', 'প্রদেয় / বকেয়া (পরিশোধিত: ৳০)', lang)
                      : bi('Total Paid', 'মোট পরিশোধিত', lang)}
                  </td>
                  <td style={{
                    padding: '8px 4px', textAlign: 'right', fontWeight: 800, fontSize: 16,
                    color: unpaid ? 'var(--bad)' : undefined,
                  }}>
                    ৳{fmtMoney(unpaid ? billedTotal : p.totalAmount, lang)}
                  </td>
                </tr>
              </tfoot>
            </table>

            <div style={{ fontSize: 13, color: 'var(--muted)', fontStyle: 'italic', marginTop: 6 }}>
              <strong>{unpaid ? bi('In Words (Payable):', 'কথায় (প্রদেয়):', lang) : bi('In Words:', 'কথায়:', lang)}</strong> {words}
            </div>

            <div className="row" style={{ marginTop: 14 }}>
              <span>{bi('Received by', 'আদায়কারী', lang)}</span>
              <span>{p.createdBy}</span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 44 }}>
              <div style={{ borderTop: '1px solid #000', paddingTop: 4, fontSize: 13 }}>
                {bi("Payer's signature", 'জমাদানকারীর স্বাক্ষর', lang)}
              </div>
              <div style={{ borderTop: '1px solid #000', paddingTop: 4, fontSize: 13 }}>
                {bi('Accountant', 'হিসাবরক্ষক', lang)}
              </div>
            </div>
          </div>
        </div>
      )}

      <p className="no-print" style={{ color: 'var(--muted)', fontSize: 12.5, marginTop: 12 }}>
        {unpaid
          ? bi(
            'This challan is currently UNPAID and does not reduce dues or appear in collected totals until marked Paid. Authorized staff can mark it Paid or delete it.',
            'এই চালানটি বর্তমানে অপরিশোধিত এবং পরিশোধিত হিসেবে চিহ্নিত না হওয়া পর্যন্ত বকেয়া কমবে না বা আদায় হিসাবে যুক্ত হবে না। অনুমোদিত কর্মচারী এটি পরিশোধিত করতে বা মুছতে পারেন।',
            lang,
          )
          : bi(
            'Paid receipts remain locked against edits to preserve audit integrity. Authorized Admin/Accounts staff may delete a receipt if issued in error.',
            'হিসাবের স্বচ্ছতা বজায় রাখতে পরিশোধিত রসিদ সম্পাদনার জন্য বন্ধ থাকে। ভুলবশত ইস্যু হলে অনুমোদিত অ্যাডমিন/হিসাবরক্ষক এটি মুছতে পারেন।',
            lang,
          )}
      </p>
    </div>
  );
}
