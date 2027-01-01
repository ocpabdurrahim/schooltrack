import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { todayInDhaka } from '../data/attendance';
import { bi, fmtMoney, fmtNum, studentDisplayName, tr, useLang } from '../i18n';
import {
  type SalaryPayment,
  monthLabel,
  paymentId,
  paymentsForMonth,
  thisMonth,
} from '../data/payroll';

/** The month's payroll, and the way to each payslip. APEX page 51. */
export default function SalaryRegister() {
  const lang = useLang();
  const [params, setParams] = useSearchParams();
  const [month, setMonth] = useState(params.get('month') ?? thisMonth(todayInDhaka()));
  const [rows, setRows] = useState<SalaryPayment[]>([]);
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let live = true;
    setBusy(true);
    paymentsForMonth(month)
      .then((r) => { if (live) { setRows(r.sort((a, b) => a.staffName.localeCompare(b.staffName))); setProblem(''); } })
      .catch(() => { if (live) setProblem(bi('Could not read the register. Only an administrator may.', 'রেজিস্টার পড়া যায়নি। শুধু অ্যাডমিন এটি দেখতে পারেন।', lang)); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [month]);

  const gross = rows.reduce((t, r) => t + r.gross, 0);
  const deductions = rows.reduce((t, r) => t + r.totalDeduction, 0);
  const net = rows.reduce((t, r) => t + r.net, 0);

  return (
    <div className="wrap">
      <div className="card no-print">
        <h1>{tr('Salary register', lang)}</h1>
        <h2>{tr(monthLabel(month), lang)}</h2>

        <label htmlFor="m">{bi('Month', 'মাস', lang)}</label>
        <input id="m" type="month" value={month}
               onChange={(e) => { setMonth(e.target.value); setParams({ month: e.target.value }); }} />

        <button onClick={() => window.print()} disabled={!rows.length}>{tr('Print', lang)}</button>
        {problem && <div className="err">{problem}</div>}
      </div>

      <div className="card">
        <div className="print-sheet">
          <h2 style={{ textAlign: 'center' }}>
            {tr('Salary register', lang)} — {tr(monthLabel(month), lang)}
          </h2>

          {busy && <p>{bi('Working…', 'হিসাব হচ্ছে…', lang)}</p>}
          {!busy && rows.length === 0 && (
            <p style={{ color: 'var(--muted)', margin: 0 }}>
              {bi('Nothing has been paid for this month.', 'এই মাসে কিছুই পরিশোধ করা হয়নি।', lang)}
            </p>
          )}

          {rows.length > 0 && (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--line)', textAlign: 'left' }}>
                  <th style={{ padding: '6px 4px' }}>{bi('Name', 'নাম', lang)}</th>
                  <th style={{ padding: '6px 4px' }}>{bi('Designation', 'পদবি', lang)}</th>
                  <th style={{ padding: '6px 4px', textAlign: 'right' }}>{bi('Gross', 'মোট বেতন', lang)}</th>
                  <th style={{ padding: '6px 4px', textAlign: 'right' }}>{bi('Deductions', 'কর্তন', lang)}</th>
                  <th style={{ padding: '6px 4px', textAlign: 'right' }}>{bi('Net', 'নিট বেতন', lang)}</th>
                  <th style={{ padding: '6px 4px' }} className="no-print">{bi('Payslip', 'বেতন স্লিপ', lang)}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.staffId} style={{ borderBottom: '1px solid var(--line)' }}>
                    <td style={{ padding: '6px 4px' }}>{studentDisplayName(r.staffName, lang)}</td>
                    <td style={{ padding: '6px 4px' }}>{r.designation ? tr(r.designation, lang) : '—'}</td>
                    <td style={{ padding: '6px 4px', textAlign: 'right' }}>{fmtMoney(r.gross, lang)}</td>
                    <td style={{ padding: '6px 4px', textAlign: 'right' }}>{fmtMoney(r.totalDeduction, lang)}</td>
                    <td style={{ padding: '6px 4px', textAlign: 'right', fontWeight: 700 }}>
                      {fmtMoney(r.net, lang)}
                    </td>
                    <td style={{ padding: '6px 4px' }} className="no-print">
                      <Link to={`/payroll/payslip/${paymentId(r.staffId, month)}`}>{bi('open', 'খুলুন', lang)}</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ fontWeight: 700 }}>
                  <td colSpan={2} style={{ padding: '10px 4px' }}>
                    {bi(`${rows.length} paid`, `${fmtNum(rows.length, lang)} জনকে পরিশোধিত`, lang)}
                  </td>
                  <td style={{ padding: '10px 4px', textAlign: 'right' }}>{fmtMoney(gross, lang)}</td>
                  <td style={{ padding: '10px 4px', textAlign: 'right' }}>{fmtMoney(deductions, lang)}</td>
                  <td style={{ padding: '10px 4px', textAlign: 'right' }}>{fmtMoney(net, lang)}</td>
                  <td className="no-print" />
                </tr>
              </tfoot>
            </table>
          )}

          {rows.length > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 56 }}>
              <div style={{ borderTop: '1px solid #000', paddingTop: 4, fontSize: 13 }}>
                {bi('Prepared by', 'প্রস্তুতকারী', lang)}
              </div>
              <div style={{ borderTop: '1px solid #000', paddingTop: 4, fontSize: 13 }}>
                {bi('Head teacher', 'প্রধান শিক্ষক', lang)}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
