import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { type SchoolSettings, getSettings } from '../data/admin';
import { bi, fmtMoney, fmtNum, schoolAddressFor, schoolNameFor, studentDisplayName, tr, useLang } from '../i18n';
import { type SalaryPayment, getPayment, monthLabel } from '../data/payroll';

/** One month's payslip, laid out to be printed. APEX page 50's output. */
export default function Payslip() {
  const lang = useLang();
  const { paymentId = '' } = useParams();
  const [p, setP] = useState<SalaryPayment | null>(null);
  const [school, setSchool] = useState<SchoolSettings | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');

  useEffect(() => {
    (async () => {
      try {
        const [got, s] = await Promise.all([getPayment(paymentId), getSettings()]);
        setSchool(s);
        if (!got) { setState('missing'); return; }
        setP(got);
        setState('ready');
      } catch {
        setState('error');
      }
    })();
  }, [paymentId]);

  if (state === 'loading') return <div className="wrap"><div className="card">{tr('Loading…', lang)}</div></div>;
  if (state === 'missing') return (
    <div className="wrap"><div className="card">
      <p style={{ margin: 0 }}>
        {bi('No payslip for that month.', 'ওই মাসের কোনো বেতন স্লিপ নেই।', lang)} <Link to="/payroll/register">{bi('The register', 'রেজিস্টার', lang)}</Link>
      </p>
    </div></div>
  );
  if (state === 'error' || !p) return (
    <div className="wrap"><div className="card"><div className="err">
      {bi('Could not read that payslip. Only an administrator may.', 'বেতন স্লিপটি পড়া যায়নি। শুধু অ্যাডমিন এটি দেখতে পারেন।', lang)}
    </div></div></div>
  );

  const rows: [string, number][] = [
    ['Basic', p.basic],
    ['House rent', p.houseRent],
    ['Medical', p.medical],
    ['Transport', p.transport],
    ['Other allowance', p.otherAllowance],
  ];
  const deductions: [string, number][] = [
    ['Provident fund', p.providentFund],
    ['Tax', p.tax],
    ['Other deduction', p.otherDeduction],
  ];

  return (
    <div className="wrap">
      <div className="card no-print">
        <h1>{bi('Payslip', 'বেতন স্লিপ', lang)} · {studentDisplayName(p.staffName, lang)}</h1>
        <h2>
          {tr(monthLabel(p.month), lang)}
          {' · '}<Link to={`/payroll/register?month=${p.month}`}>{bi('the register', 'রেজিস্টার', lang)}</Link>
        </h2>
        <button onClick={() => window.print()}>{tr('Print', lang)}</button>
        <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 0 }}>
          {bi('Every figure here was copied onto the payment when it was made, so a later rise cannot rewrite this slip.', 'এখানকার প্রতিটি অঙ্ক পরিশোধের সময়ই রেকর্ডে লিখে রাখা হয়েছে, তাই পরে বেতন বাড়লেও এই স্লিপ বদলাবে না।', lang)}
        </p>
      </div>

      <div className="card">
        <div className="print-sheet">
          <div style={{ textAlign: 'center', marginBottom: 16 }}>
            <div style={{ fontSize: 20, fontWeight: 700 }}>
              {schoolNameFor(school?.instituteName, school?.instituteNameBn, lang) || bi('School', 'বিদ্যালয়', lang)}
            </div>
            {schoolAddressFor(school?.address, school?.addressBn, lang) && <div style={{ fontSize: 13 }}>{schoolAddressFor(school?.address, school?.addressBn, lang)}</div>}
            <div style={{ marginTop: 8, fontWeight: 600 }}>
              {bi(`PAYSLIP — ${monthLabel(p.month).toUpperCase()}`, `বেতন স্লিপ — ${tr(monthLabel(p.month), lang)}`, lang)}
            </div>
          </div>

          <div className="row"><span>{bi('Name', 'নাম', lang)}</span><span>{studentDisplayName(p.staffName, lang)}</span></div>
          <div className="row"><span>{bi('Designation', 'পদবি', lang)}</span><span>{p.designation ? tr(p.designation, lang) : '—'}</span></div>
          <div className="row"><span>{bi('Paid on', 'পরিশোধের তারিখ', lang)}</span><span>{fmtNum(p.paidOn, lang)} · {tr(p.method, lang)}</span></div>

          <div style={{ display: 'flex', gap: 24, marginTop: 18, flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 240px' }}>
              <h2>{bi('Earnings', 'আয়', lang)}</h2>
              {rows.filter(([, v]) => v).map(([k, v]) => (
                <div className="row" key={k}><span>{tr(k, lang)}</span><span>{fmtMoney(v, lang)}</span></div>
              ))}
              <div className="row" style={{ fontWeight: 700 }}>
                <span style={{ color: 'var(--ink)' }}>{bi('Gross', 'মোট বেতন', lang)}</span><span>{fmtMoney(p.gross, lang)}</span>
              </div>
            </div>

            <div style={{ flex: '1 1 240px' }}>
              <h2>{bi('Deductions', 'কর্তন', lang)}</h2>
              {deductions.filter(([, v]) => v).map(([k, v]) => (
                <div className="row" key={k}><span>{tr(k, lang)}</span><span>{fmtMoney(v, lang)}</span></div>
              ))}
              {deductions.every(([, v]) => !v) && (
                <div className="row"><span>{bi('None', 'নেই', lang)}</span><span>{fmtNum(0, lang)}</span></div>
              )}
              <div className="row" style={{ fontWeight: 700 }}>
                <span style={{ color: 'var(--ink)' }}>{tr('Total', lang)}</span>
                <span>{fmtMoney(p.totalDeduction, lang)}</span>
              </div>
            </div>
          </div>

          <div className="row" style={{ marginTop: 18, fontSize: 18, fontWeight: 700 }}>
            <span style={{ color: 'var(--ink)' }}>{bi('Net pay', 'নিট বেতন', lang)}</span>
            <span>{fmtMoney(p.net, lang)}</span>
          </div>

          {p.remarks && <p style={{ fontSize: 14 }}>{p.remarks}</p>}

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 56 }}>
            <div style={{ borderTop: '1px solid #000', paddingTop: 4, fontSize: 13 }}>
              {bi('Received by', 'গ্রহণকারী', lang)}
            </div>
            <div style={{ borderTop: '1px solid #000', paddingTop: 4, fontSize: 13 }}>
              {school?.headTeacher ?? bi('Head teacher', 'প্রধান শিক্ষক', lang)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
