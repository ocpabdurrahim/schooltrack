import { useEffect, useState } from 'react';
import { useAuth } from '../auth';
import { todayInDhaka } from '../data/attendance';
import {
  type Expense,
  type ExpenseHead,
  expenseBreakdown,
  expensesBetween,
  listExpenseHeads,
  recordExpense,
  saveExpenseHead,
} from '../data/expenses';
import { bi, fmtMoney, fmtNum, tr, useLang } from '../i18n';
import { isAdminRole } from '../data/roles';

export default function Expenses() {
  const lang = useLang();
  const { access } = useAuth();
  const admin = access.kind === 'staff' && isAdminRole(access.role);
  const today = todayInDhaka();

  const [heads, setHeads] = useState<ExpenseHead[]>([]);
  const [headForm, setHeadForm] = useState({ headCode: '', headName: '', active: true, sortOrder: 0 });

  const [headId, setHeadId] = useState('');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(today);
  const [paidTo, setPaidTo] = useState('');
  const [method, setMethod] = useState('Cash');
  const [remarks, setRemarks] = useState('');

  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [rows, setRows] = useState<Expense[]>([]);
  const [busy, setBusy] = useState(true);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');

  const loadHeads = () =>
    listExpenseHeads()
      .then((h) => { setHeads(h); if (!headId && h.length) setHeadId(h[0].expenseHeadId); })
      .catch(() => setProblem(bi('Could not read the expense heads. Only the head and accounts may.', 'ব্যয়ের খাত পড়া যায়নি। শুধু প্রধান শিক্ষক ও হিসাবরক্ষক এটি দেখতে পারেন।', lang)));

  useEffect(() => { loadHeads().finally(() => setBusy(false)); }, []);

  useEffect(() => {
    let live = true;
    expensesBetween(from, to)
      .then((r) => { if (live) setRows(r); })
      .catch(() => { if (live) setProblem(bi('Could not read the expenses.', 'ব্যয়ের হিসাব পড়া যায়নি।', lang)); });
    return () => { live = false; };
  }, [from, to, note]);

  const head = heads.find((h) => h.expenseHeadId === headId);
  const sum = expenseBreakdown(rows);

  async function addHead() {
    if (!headForm.headCode.trim() || !headForm.headName.trim()) {
      setProblem(bi('An expense head needs a code and a name.', 'ব্যয়ের খাতের জন্য কোড ও নাম দুটোই লাগবে।', lang));
      return;
    }
    setBusy(true); setProblem('');
    try {
      await saveExpenseHead({ ...headForm, sortOrder: (heads.at(-1)?.sortOrder ?? 0) + 1 });
      setHeadForm({ headCode: '', headName: '', active: true, sortOrder: 0 });
      await loadHeads();
    } catch {
      setProblem(bi('That was refused. Only an administrator may change the expense heads.', 'অনুমতি দেওয়া হয়নি। শুধু অ্যাডমিন ব্যয়ের খাত বদলাতে পারেন।', lang));
    }
    setBusy(false);
  }

  async function record() {
    if (!head) { setProblem(bi('Pick an expense head.', 'ব্যয়ের একটি খাত বেছে নিন।', lang)); return; }
    if (!(Number(amount) > 0)) { setProblem(bi('Enter an amount.', 'পরিমাণ লিখুন।', lang)); return; }
    setBusy(true); setProblem(''); setNote('');
    try {
      const voucherNo = await recordExpense({
        head,
        amount: Number(amount),
        expenseDate,
        paidTo,
        method,
        remarks,
        enteredBy: access.kind === 'staff' ? access.email : '',
      });
      setAmount(''); setPaidTo(''); setRemarks('');
      setNote(bi(`Recorded as ${voucherNo}.`, `${fmtNum(voucherNo, lang)} হিসেবে নথিভুক্ত হয়েছে।`, lang));
    } catch {
      setProblem(bi('That was refused. Only the head or the accounts user may record an expense.', 'অনুমতি দেওয়া হয়নি। শুধু প্রধান শিক্ষক বা হিসাবরক্ষক ব্যয় নথিভুক্ত করতে পারেন।', lang));
    }
    setBusy(false);
  }

  return (
    <div className="wrap">
      <div className="card">
        <h1>{tr('Expenses', lang)}</h1>
        <h2>{bi('What the school spends, and on what', 'বিদ্যালয় কোথায় কত খরচ করে', lang)}</h2>
        {problem && <div className="err">{problem}</div>}
        {note && <div style={{ color: 'var(--accent)', fontSize: 14 }}>{note}</div>}
      </div>

      <div className="card">
        <h2>{bi('Record a payment', 'পরিশোধ নথিভুক্ত করুন', lang)}</h2>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="h">{bi('Head', 'খাত', lang)}</label>
            <select id="h" value={headId} onChange={(e) => setHeadId(e.target.value)}>
              {heads.filter((h) => h.active !== false).map((h) => (
                <option key={h.expenseHeadId} value={h.expenseHeadId}>{tr(h.headName, lang)}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 120px' }}>
            <label htmlFor="a">{bi('Amount', 'পরিমাণ', lang)}</label>
            <input id="a" type="number" inputMode="decimal" value={amount}
                   onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="d">{tr('Date', lang)}</label>
            <input id="d" type="date" value={expenseDate}
                   onChange={(e) => setExpenseDate(e.target.value)} />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="pt">{bi('Paid to', 'যাকে দেওয়া হয়েছে', lang)}</label>
            <input id="pt" value={paidTo} onChange={(e) => setPaidTo(e.target.value)} />
          </div>
          <div style={{ flex: '1 1 140px' }}>
            <label htmlFor="me">{tr('Method', lang)}</label>
            <select id="me" value={method} onChange={(e) => setMethod(e.target.value)}>
              {['Cash', 'bKash', 'Bank', 'Cheque'].map((x) => <option key={x} value={x}>{tr(x, lang)}</option>)}
            </select>
          </div>
          <div style={{ flex: '2 1 200px' }}>
            <label htmlFor="rm">{tr('Remarks', lang)}</label>
            <input id="rm" value={remarks} onChange={(e) => setRemarks(e.target.value)} />
          </div>
        </div>

        <button onClick={record} disabled={busy || !heads.length}>{bi('Record expense', 'ব্যয় নথিভুক্ত করুন', lang)}</button>
        {!heads.length && !busy && (
          <p style={{ color: 'var(--muted)', fontSize: 13 }}>
            {bi(`No expense heads yet${admin ? ' — add one below.' : '; an administrator has to add them.'}`, admin ? 'এখনো কোনো ব্যয়ের খাত নেই — নিচে একটি যোগ করুন।' : 'এখনো কোনো ব্যয়ের খাত নেই; অ্যাডমিনকে যোগ করতে হবে।', lang)}
          </p>
        )}
        <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 0 }}>
          {bi('The voucher number is given as the entry is written, in one transaction. An expense is never deleted: one entered wrongly is corrected by another entry, so the ledger still adds up to what was actually spent.', 'এন্ট্রি লেখার সময়ই এক লেনদেনে ভাউচার নম্বর দেওয়া হয়। ব্যয় কখনো মুছে ফেলা হয় না: ভুল এন্ট্রি আরেকটি এন্ট্রি দিয়ে সংশোধন করা হয়, যাতে খতিয়ান প্রকৃত খরচের সঙ্গেই মেলে।', lang)}
        </p>
      </div>

      <div className="card">
        <h2>{from === to ? bi(`Spent on ${from}`, `${fmtNum(from, lang)} তারিখে ব্যয়`, lang) : bi(`Spent from ${from} to ${to}`, `${fmtNum(from, lang)} থেকে ${fmtNum(to, lang)} পর্যন্ত ব্যয়`, lang)}</h2>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="f">{bi('From', 'শুরু', lang)}</label>
            <input id="f" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div style={{ flex: '1 1 160px' }}>
            <label htmlFor="t">{bi('To', 'শেষ', lang)}</label>
            <input id="t" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>

        <div className="tiles" style={{ marginTop: 14 }}>
          <div className="tile">
            <div className="tile-value">{fmtMoney(sum.total, lang)}</div>
            <div className="tile-label">{bi('spent', 'ব্যয় হয়েছে', lang)}</div>
          </div>
          <div className="tile">
            <div className="tile-value">{fmtNum(sum.count, lang)}</div>
            <div className="tile-label">{bi('vouchers', 'ভাউচার', lang)}</div>
          </div>
        </div>

        {sum.byHead.length > 0 && (
          <>
            <h2 style={{ marginTop: 18 }}>{bi('By head', 'খাত অনুযায়ী', lang)}</h2>
            {sum.byHead.map((h) => (
              <div className="row" key={h.expenseHeadId}>
                <span>{tr(h.headName, lang)}</span><span>{fmtMoney(h.amount, lang)}</span>
              </div>
            ))}
          </>
        )}
      </div>

      <div className="card">
        <h2>{bi('Vouchers', 'ভাউচারসমূহ', lang)}</h2>
        {rows.length === 0 && (
          <p style={{ color: 'var(--muted)', margin: 0 }}>{bi('Nothing was spent in this period.', 'এই সময়ে কোনো ব্যয় হয়নি।', lang)}</p>
        )}
        {rows.map((e) => (
          <div className="row" key={fmtNum(e.voucherNo, lang)}>
            <span style={{ color: 'var(--ink)' }}>
              {e.voucherNo}
              <span style={{ color: 'var(--muted)', marginLeft: 10 }}>
                {tr(e.headName, lang)}{e.paidTo ? ` · ${e.paidTo}` : ''}
              </span>
            </span>
            <span>
              <span style={{ color: 'var(--muted)', marginRight: 12 }}>
                {fmtNum(e.expenseDate, lang)} · {tr(e.method, lang)}
              </span>
              <strong>{fmtMoney(e.amount, lang)}</strong>
            </span>
          </div>
        ))}
      </div>

      {admin && (
        <div className="card">
          <h2>{bi('Expense heads', 'ব্যয়ের খাতসমূহ', lang)}</h2>
          {heads.map((h) => (
            <div className="row" key={h.expenseHeadId}>
              <span style={{ color: 'var(--ink)' }}>
                {tr(h.headName, lang)}
                <span style={{ color: 'var(--muted)', marginLeft: 10 }}>{h.headCode}</span>
              </span>
              <span>
                {h.active === false && <span className="pill none">{bi('off', 'বন্ধ', lang)}</span>}
                <button className="link" style={{ marginLeft: 10 }}
                        onClick={() => setHeadForm(h)}>{tr('edit', lang)}</button>
              </span>
            </div>
          ))}

          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 140px' }}>
              <label htmlFor="hc">{tr('Code', lang)}</label>
              <input id="hc" placeholder="REPAIR" value={headForm.headCode}
                     onChange={(e) => setHeadForm({ ...headForm, headCode: e.target.value })} />
            </div>
            <div style={{ flex: '2 1 200px' }}>
              <label htmlFor="hn">{bi('Name', 'নাম', lang)}</label>
              <input id="hn" placeholder={bi('Repair and maintenance', 'মেরামত ও রক্ষণাবেক্ষণ', lang)} value={headForm.headName}
                     onChange={(e) => setHeadForm({ ...headForm, headName: e.target.value })} />
            </div>
          </div>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={headForm.active}
                   onChange={(e) => setHeadForm({ ...headForm, active: e.target.checked })} />
            {bi('In use', 'ব্যবহারে আছে', lang)}
          </label>
          <button onClick={addHead} disabled={busy}>{bi('Save head', 'খাত সংরক্ষণ করুন', lang)}</button>
        </div>
      )}
    </div>
  );
}
