import { useEffect, useState } from 'react';
import { todayInDhaka } from '../data/attendance';
import { type MonthSummary, incomeExpense, lastMonths } from '../data/expenses';
import { bi, fmtMoney, fmtNum, tr, useLang } from '../i18n';
import { monthLabel } from '../data/payroll';

/**
 * Income against expense, month by month — the figure the head teacher
 * actually asks for. APEX page 1's strip, given a page of its own.
 *
 * Income is what was COLLECTED, never what was charged: dues are a hope, and
 * setting them beside real spending would make the school look solvent on
 * money nobody has handed over.
 */
export default function IncomeExpense() {
  const lang = useLang();
  const today = todayInDhaka();
  const [count, setCount] = useState(6);
  const [rows, setRows] = useState<MonthSummary[]>([]);
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let live = true;
    setBusy(true);
    incomeExpense(lastMonths(today, count))
      .then((r) => { if (live) { setRows(r); setProblem(''); } })
      .catch(() => { if (live) setProblem(bi('Could not build the report. Only the head and accounts may.', 'প্রতিবেদন তৈরি করা যায়নি। শুধু প্রধান শিক্ষক ও হিসাবরক্ষক এটি দেখতে পারেন।', lang)); })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [count]);

  const income = rows.reduce((t, r) => t + r.income, 0);
  const expense = rows.reduce((t, r) => t + r.expense, 0);
  // null all the way through when payroll is not this user's to read, so the
  // screen can say "not shown" instead of printing a confident zero.
  const salaryShown = rows.some((r) => r.salary !== null);
  const salary = rows.reduce((t, r) => t + (r.salary ?? 0), 0);
  const net = income - expense - salary;
  const spentPerMonth = (r: MonthSummary) => r.expense + (r.salary ?? 0);
  const peak = Math.max(1, ...rows.map((r) => Math.max(r.income, spentPerMonth(r))));

  return (
    <div className="wrap">
      <div className="card no-print">
        <h1>{tr('Income and expense', lang)}</h1>
        <h2>{bi('Fees collected against money spent', 'আদায়কৃত ফি বনাম ব্যয়', lang)}</h2>

        <label htmlFor="n">{bi('Months', 'মাসের সংখ্যা', lang)}</label>
        <select id="n" style={{ width: 'auto' }} value={count}
                onChange={(e) => setCount(Number(e.target.value))}>
          {[3, 6, 12].map((x) => <option key={x} value={x}>{fmtNum(x, lang)}</option>)}
        </select>

        <button onClick={() => window.print()} disabled={!rows.length}>{tr('Print', lang)}</button>
        {problem && <div className="err">{problem}</div>}
      </div>

      <div className="card">
        <div className="print-sheet">
          <h2 style={{ textAlign: 'center' }}>
            {tr('Income and expense', lang)} — {rows.length ? bi(`${monthLabel(rows[0].month)} to ${monthLabel(rows[rows.length - 1].month)}`, `${tr(monthLabel(rows[0].month), lang)} থেকে ${tr(monthLabel(rows[rows.length - 1].month), lang)}`, lang) : ''}
          </h2>

          <div className="tiles">
            <div className="tile">
              <div className="tile-value" style={{ color: 'var(--accent)' }}>{fmtMoney(income, lang)}</div>
              <div className="tile-label">{bi('collected', 'আদায় হয়েছে', lang)}</div>
            </div>
            <div className="tile">
              <div className="tile-value" style={{ color: 'var(--bad)' }}>{fmtMoney(expense, lang)}</div>
              <div className="tile-label">{bi('on vouchers', 'ভাউচারে ব্যয়', lang)}</div>
            </div>
            <div className="tile">
              <div className="tile-value" style={{ color: salaryShown ? 'var(--bad)' : 'var(--muted)' }}>
                {salaryShown ? fmtMoney(salary, lang) : '—'}
              </div>
              <div className="tile-label">{salaryShown ? bi('on salaries', 'বেতনে ব্যয়', lang) : bi('salaries not shown', 'বেতন দেখানো হয়নি', lang)}</div>
            </div>
            <div className="tile">
              <div className="tile-value" style={{ color: net < 0 ? 'var(--bad)' : 'var(--ink)' }}>
                {fmtMoney(net, lang)}
              </div>
              <div className="tile-label">{net < 0 ? bi('short', 'ঘাটতি', lang) : bi('left', 'অবশিষ্ট', lang)}</div>
            </div>
          </div>

          {busy && <p style={{ marginTop: 16 }}>{bi('Working…', 'হিসাব হচ্ছে…', lang)}</p>}

          {!busy && rows.map((r) => (
            <div key={r.month} style={{ marginTop: 16 }}>
              <div className="row" style={{ borderBottom: 0, paddingBottom: 2 }}>
                <span style={{ color: 'var(--ink)' }}>{tr(monthLabel(r.month), lang)}</span>
                <span>
                  <span style={{ color: 'var(--accent)' }}>{fmtMoney(r.income, lang)}</span>
                  {' − '}
                  <span style={{ color: 'var(--bad)' }}>{fmtMoney(spentPerMonth(r), lang)}</span>
                  {r.salary !== null && r.salary > 0 && (
                    <span style={{ color: 'var(--muted)', fontSize: 12 }}>
                      {' '}{bi(`(incl. ${fmtMoney(r.salary, 'en')} salary)`, `(বেতন ${fmtMoney(r.salary, lang)}সহ)`, lang)}
                    </span>
                  )}
                  {' = '}
                  <strong style={{ color: r.net < 0 ? 'var(--bad)' : 'var(--ink)' }}>
                    {fmtMoney(r.net, lang)}
                  </strong>
                </span>
              </div>

              {/* two bars, drawn to the same scale so the months compare */}
              <div style={{ height: 8, background: '#e6f4ea', borderRadius: 4, overflow: 'hidden' }}>
                <div style={{
                  width: `${(r.income / peak) * 100}%`, height: '100%', background: 'var(--accent)',
                }} />
              </div>
              <div style={{ height: 8, background: '#fdecea', borderRadius: 4, marginTop: 3, overflow: 'hidden' }}>
                <div style={{
                  width: `${(spentPerMonth(r) / peak) * 100}%`, height: '100%', background: 'var(--bad)',
                }} />
              </div>
            </div>
          ))}

          <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 20, marginBottom: 0 }}>
            {bi('Income is what was actually collected in the month, not what was billed — unpaid dues are not income. Salaries are counted in the month they were paid, not the month they were earned, so that both sides of a month are money that actually moved. They come straight from the payroll screen: do not enter a salary as an expense voucher as well, or it will be counted twice.', 'আয় মানে ওই মাসে প্রকৃতপক্ষে আদায় হওয়া অর্থ, ধার্য করা অর্থ নয় — অপরিশোধিত বকেয়া আয় নয়। বেতন যে মাসে পরিশোধ করা হয়েছে সেই মাসেই ধরা হয়, যে মাসের জন্য প্রাপ্য সেই মাসে নয়, যাতে মাসের দুই দিকই প্রকৃত অর্থের চলাচল হয়। বেতন সরাসরি বেতন-পরিশোধের পর্দা থেকে আসে: বেতনকে ব্যয়ের ভাউচার হিসেবেও লিখবেন না, তাহলে তা দুইবার গণনা হবে।', lang)}
            {!salaryShown && (
              <>
                {' '}
                {bi('Salaries are not included in these figures, because what each member of staff is paid is the head teacher\'s to see. The totals above are fees against vouchers only.', 'এই হিসাবে বেতন অন্তর্ভুক্ত নয়, কারণ প্রত্যেক কর্মীর বেতন প্রধান শিক্ষকেরই দেখার বিষয়। উপরের মোট শুধু ফি বনাম ভাউচার।', lang)}
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
