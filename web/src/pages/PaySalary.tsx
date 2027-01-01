import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { todayInDhaka } from '../data/attendance';
import { bi, fmtMoney, fmtNum, studentDisplayName, tr, useLang } from '../i18n';
import {
  type SalaryPayment,
  type SalaryStructure,
  computeSalary,
  listStructures,
  paySalaries,
  paymentsForMonth,
  thisMonth,
} from '../data/payroll';

export default function PaySalary() {
  const lang = useLang();
  const { access } = useAuth();
  const navigate = useNavigate();

  const today = todayInDhaka();
  const [month, setMonth] = useState(thisMonth(today));
  const [paidOn, setPaidOn] = useState(today);
  const [method, setMethod] = useState('Bank');
  const [remarks, setRemarks] = useState('');

  const [structures, setStructures] = useState<SalaryStructure[]>([]);
  const [paid, setPaid] = useState<SalaryPayment[]>([]);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let live = true;
    setBusy(true);
    Promise.all([listStructures(), paymentsForMonth(month)])
      .then(([s, p]) => {
        if (!live) return;
        const payable = s.filter((x) => computeSalary(x).net > 0);
        setStructures(payable);
        setPaid(p);
        // everyone not yet paid this month is ticked; the already-paid are not
        const already = new Set(p.map((x) => x.staffId));
        setPicked(Object.fromEntries(payable.map((x) => [x.staffId, !already.has(x.staffId)])));
        setProblem('');
      })
      .catch(() => { if (live) setProblem(bi('Could not read the payroll. Only an administrator may.', 'বেতনের হিসাব পড়া যায়নি। শুধু অ্যাডমিন এটি দেখতে পারেন।', lang)); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [month]);

  const alreadyPaid = (staffId: string) => paid.find((p) => p.staffId === staffId);
  const chosen = structures.filter((s) => picked[s.staffId]);
  const total = chosen.reduce((t, s) => t + computeSalary(s).net, 0);

  async function pay() {
    if (!chosen.length) { setProblem(bi('Nobody is ticked.', 'কাউকে নির্বাচন করা হয়নি।', lang)); return; }
    setBusy(true);
    setProblem('');
    try {
      await paySalaries({
        month, paidOn, method, remarks,
        paidBy: access.kind === 'staff' ? access.email : '',
        structures: chosen,
      });
      navigate(`/payroll/register?month=${month}`);
    } catch {
      setProblem(bi('That was refused. Only an administrator may pay salaries.', 'অনুমতি দেওয়া হয়নি। শুধু অ্যাডমিন বেতন পরিশোধ করতে পারেন।', lang));
      setBusy(false);
    }
  }

  return (
    <div className="wrap">
      <div className="card">
        <h1>{tr('Pay salary', lang)}</h1>
        <h2>{busy ? bi('Working…', 'হিসাব হচ্ছে…', lang) : bi(`${structures.length} on the payroll · ${paid.length} already paid this month`, `বেতন তালিকায় ${fmtNum(structures.length, lang)} জন · এই মাসে ইতিমধ্যে পরিশোধিত ${fmtNum(paid.length, lang)} জন`, lang)}</h2>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="m">{bi('Month', 'মাস', lang)}</label>
            <input id="m" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="d">{bi('Paid on', 'পরিশোধের তারিখ', lang)}</label>
            <input id="d" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
          </div>
          <div style={{ flex: '1 1 140px' }}>
            <label htmlFor="me">{tr('Method', lang)}</label>
            <select id="me" value={method} onChange={(e) => setMethod(e.target.value)}>
              {['Bank', 'Cash', 'bKash', 'Cheque'].map((x) => <option key={x} value={x}>{tr(x, lang)}</option>)}
            </select>
          </div>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="r">{tr('Remarks', lang)}</label>
            <input id="r" value={remarks} onChange={(e) => setRemarks(e.target.value)} />
          </div>
        </div>
        {problem && <div className="err">{problem}</div>}
      </div>

      <div className="card">
        {structures.map((s) => {
          const { gross, totalDeduction, net } = computeSalary(s);
          const done = alreadyPaid(s.staffId);
          return (
            <div key={s.staffId} style={{
              display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap',
              padding: '7px 0', borderBottom: '1px solid var(--line)',
            }}>
              <input type="checkbox" style={{ width: 'auto' }}
                     checked={picked[s.staffId] ?? false}
                     onChange={(e) => setPicked({ ...picked, [s.staffId]: e.target.checked })} />
              <span style={{ flex: '2 1 200px' }}>
                {studentDisplayName(s.staffName, lang)}
                <span style={{ color: 'var(--muted)' }}> · {s.designation ? tr(s.designation, lang) : '—'}</span>
                {done && <span className="pill" style={{ marginLeft: 8 }}>{bi(`paid ${done.paidOn}`, `পরিশোধিত ${fmtNum(done.paidOn, lang)}`, lang)}</span>}
              </span>
              <span style={{ flex: '0 1 110px', color: 'var(--muted)' }}>{fmtMoney(gross, lang)}</span>
              <span style={{ flex: '0 1 100px', color: 'var(--muted)' }}>−{fmtMoney(totalDeduction, lang)}</span>
              <strong style={{ flex: '0 1 110px', textAlign: 'right' }}>{fmtMoney(net, lang)}</strong>
            </div>
          );
        })}

        {!busy && structures.length === 0 && (
          <p style={{ color: 'var(--muted)', margin: 0 }}>
            {bi('Nobody has a salary set yet — do that under Salary structure.', 'এখনো কারো বেতন নির্ধারণ করা হয়নি — বেতন কাঠামোতে গিয়ে নির্ধারণ করুন।', lang)}
          </p>
        )}

        <div className="row" style={{ marginTop: 14 }}>
          <span>{bi(`${chosen.length} to pay`, `${fmtNum(chosen.length, lang)} জনকে পরিশোধ`, lang)}</span>
          <span style={{ fontSize: 20, fontWeight: 700, color: 'var(--ink)' }}>{fmtMoney(total, lang)}</span>
        </div>

        <button onClick={pay} disabled={busy || !chosen.length}>
          {busy ? bi('Paying…', 'পরিশোধ হচ্ছে…', lang) : bi(`Pay ${fmtMoney(total, 'en')}`, `${fmtMoney(total, lang)} পরিশোধ করুন`, lang)}
        </button>
        <p style={{ color: 'var(--muted)', fontSize: 13 }}>
          {bi('One payment per person per month: paying a month that has already been paid corrects that record rather than paying twice. Anyone already paid is shown above and left unticked, so a second run has to be deliberate.', 'প্রতি মাসে প্রতি ব্যক্তির একটি পরিশোধ: ইতিমধ্যে পরিশোধিত মাস আবার পরিশোধ করলে দ্বিতীয়বার টাকা না গিয়ে ওই রেকর্ডটিই সংশোধিত হয়। যাঁরা ইতিমধ্যে পেয়েছেন তাঁদের উপরে দেখানো হয় এবং নির্বাচন ছাড়া রাখা হয়, যাতে দ্বিতীয়বার চালানো ইচ্ছাকৃতই হতে হয়।', lang)}
        </p>
      </div>
    </div>
  );
}
