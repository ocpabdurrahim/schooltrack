import { useEffect, useState } from 'react';
import { type StaffRow, listStaff } from '../data/admin';
import { todayInDhaka } from '../data/attendance';
import { bi, fmtMoney, fmtNum, studentDisplayName, tr, useLang } from '../i18n';
import {
  type SalaryStructure as Structure,
  applyIncrement,
  computeSalary,
  dueForIncrement,
  emptyStructure,
  listStructures,
  saveStructure,
} from '../data/payroll';

const FIELDS: { key: keyof Structure; label: string; deduction?: boolean }[] = [
  { key: 'basic', label: 'Basic' },
  { key: 'houseRent', label: 'House rent' },
  { key: 'medical', label: 'Medical' },
  { key: 'transport', label: 'Transport' },
  { key: 'otherAllowance', label: 'Other allowance' },
  { key: 'providentFund', label: 'Provident fund', deduction: true },
  { key: 'tax', label: 'Tax', deduction: true },
  { key: 'otherDeduction', label: 'Other deduction', deduction: true },
];

export default function SalaryStructure() {
  const lang = useLang();
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [structures, setStructures] = useState<Structure[]>([]);
  const [editing, setEditing] = useState<Structure | null>(null);
  const [busy, setBusy] = useState(true);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');

  const today = todayInDhaka();

  const load = async () => {
    const [st, structs] = await Promise.all([listStaff(), listStructures()]);
    setStaff(st.filter((s) => s.staffStatus !== 'LEFT'));
    setStructures(structs);
    setBusy(false);
  };

  useEffect(() => {
    load().catch(() => {
      setProblem(bi('Could not read the payroll. Only an administrator may.', 'বেতনের হিসাব পড়া যায়নি। শুধু অ্যাডমিন এটি দেখতে পারেন।', lang));
      setBusy(false);
    });
  }, []);

  const structureFor = (s: StaffRow) =>
    structures.find((x) => x.staffId === s.staffId)
    ?? { ...emptyStructure(s.staffId, s.fullName), designation: s.designation };

  async function save(s: Structure) {
    setBusy(true); setProblem(''); setNote('');
    try {
      await saveStructure(s);
      setEditing(null);
      await load();
      setNote(bi(`${s.staffName}'s salary saved.`, `${studentDisplayName(s.staffName, lang)}-এর বেতন সংরক্ষিত হয়েছে।`, lang));
    } catch {
      setProblem(bi('That save was refused. Only an administrator may set salaries.', 'সংরক্ষণের অনুমতি দেওয়া হয়নি। শুধু অ্যাডমিন বেতন নির্ধারণ করতে পারেন।', lang));
      setBusy(false);
    }
  }

  async function giveIncrement(s: Structure) {
    await save(applyIncrement(s, today));
  }

  const due = staff.filter((s) => dueForIncrement(structureFor(s), today));

  return (
    <div className="wrap">
      <div className="card">
        <h1>{tr('Salary structure', lang)}</h1>
        <h2>{bi('What each member of staff is paid each month', 'প্রতি মাসে প্রত্যেক কর্মী কত পান', lang)}</h2>
        {problem && <div className="err">{problem}</div>}
        {note && <div style={{ color: 'var(--accent)', fontSize: 14 }}>{note}</div>}
      </div>

      {due.length > 0 && (
        <div className="card">
          <h2>{bi('Annual increment due', 'বার্ষিক ইনক্রিমেন্ট প্রাপ্য', lang)}</h2>
          {due.map((s) => {
            const st = structureFor(s);
            return (
              <div className="row" key={s.staffId}>
                <span style={{ color: 'var(--ink)' }}>
                  {studentDisplayName(s.fullName, lang)}
                  <span style={{ color: 'var(--muted)', marginLeft: 10 }}>
                    {st.lastIncrementDate ? bi(`last ${st.lastIncrementDate}`, `শেষ ${fmtNum(st.lastIncrementDate, lang)}`, lang) : bi('never given', 'কখনো দেওয়া হয়নি', lang)}
                  </span>
                </span>
                <span>
                  <span style={{ color: 'var(--muted)', marginRight: 12 }}>
                    +{fmtMoney(st.incrementAmount, lang)}
                  </span>
                  <button className="link" onClick={() => giveIncrement(st)}>{bi('give it', 'দিন', lang)}</button>
                </span>
              </div>
            );
          })}
          <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 0 }}>
            {bi('Due twelve months after the last one, not every January — staff join in different months, and a January-for-everyone rule gives someone who joined in November a thirteen-month first year.', 'শেষ ইনক্রিমেন্টের বারো মাস পরে প্রাপ্য, প্রতি জানুয়ারিতে নয় — কর্মীরা বিভিন্ন মাসে যোগ দেন, আর সবার জন্য জানুয়ারির নিয়মে নভেম্বরে যোগ দেওয়া কারো প্রথম বছর তেরো মাসের হয়ে যায়।', lang)}
          </p>
        </div>
      )}

      <div className="card">
        <h2>{busy ? bi('Working…', 'হিসাব হচ্ছে…', lang) : bi(`${staff.length} on the payroll`, `বেতন তালিকায় ${fmtNum(staff.length, lang)} জন`, lang)}</h2>
        {staff.map((s) => {
          const st = structureFor(s);
          const { gross, net } = computeSalary(st);
          return (
            <div className="row" key={s.staffId}>
              <span style={{ color: 'var(--ink)' }}>
                {studentDisplayName(s.fullName, lang)}
                <span style={{ color: 'var(--muted)', marginLeft: 10 }}>{s.designation ? tr(s.designation, lang) : ''}</span>
              </span>
              <span>
                <span style={{ color: 'var(--muted)', marginRight: 12 }}>
                  {gross ? bi(`gross ${fmtMoney(gross, 'en')}`, `মোট ${fmtMoney(gross, lang)}`, lang) : bi('no salary set', 'বেতন নির্ধারিত নয়', lang)}
                </span>
                <strong>{net ? fmtMoney(net, lang) : '—'}</strong>
                <button className="link" style={{ marginLeft: 12 }}
                        onClick={() => { setEditing(st); setProblem(''); }}>{tr('edit', lang)}</button>
              </span>
            </div>
          );
        })}
        {!busy && staff.length === 0 && (
          <p style={{ color: 'var(--muted)', margin: 0 }}>
            {bi('No staff yet — add them under Staff first.', 'এখনো কোনো কর্মী নেই — আগে কর্মী তালিকায় যোগ করুন।', lang)}
          </p>
        )}
      </div>

      {editing && (
        <div className="card">
          <h2>{studentDisplayName(editing.staffName, lang)}</h2>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {FIELDS.map((f) => (
              <div key={f.key} style={{ flex: '1 1 150px' }}>
                <label htmlFor={f.key}>
                  {tr(f.label, lang)}{f.deduction ? ' (−)' : ''}
                </label>
                <input id={f.key} type="number" inputMode="decimal"
                       value={String(editing[f.key] ?? 0)}
                       onChange={(e) => setEditing({ ...editing, [f.key]: Number(e.target.value) })} />
              </div>
            ))}
            <div style={{ flex: '1 1 150px' }}>
              <label htmlFor="inc">{bi('Annual increment', 'বার্ষিক ইনক্রিমেন্ট', lang)}</label>
              <input id="inc" type="number" inputMode="decimal" value={editing.incrementAmount}
                     onChange={(e) => setEditing({ ...editing, incrementAmount: Number(e.target.value) })} />
            </div>
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="lastinc">{bi('Last increment', 'শেষ ইনক্রিমেন্ট', lang)}</label>
              <input id="lastinc" type="date" value={editing.lastIncrementDate ?? ''}
                     onChange={(e) => setEditing({ ...editing, lastIncrementDate: e.target.value })} />
            </div>
          </div>

          <div className="tiles" style={{ marginTop: 16 }}>
            <div className="tile">
              <div className="tile-value">{fmtMoney(computeSalary(editing).gross, lang)}</div>
              <div className="tile-label">{bi('gross', 'মোট বেতন', lang)}</div>
            </div>
            <div className="tile">
              <div className="tile-value">{fmtMoney(computeSalary(editing).totalDeduction, lang)}</div>
              <div className="tile-label">{bi('deductions', 'কর্তন', lang)}</div>
            </div>
            <div className="tile">
              <div className="tile-value">{fmtMoney(computeSalary(editing).net, lang)}</div>
              <div className="tile-label">{bi('net', 'নিট বেতন', lang)}</div>
            </div>
          </div>

          <button onClick={() => save(editing)} disabled={busy}>{bi('Save salary', 'বেতন সংরক্ষণ করুন', lang)}</button>
          <button className="link" style={{ marginLeft: 14 }}
                  onClick={() => setEditing(null)}>{tr('Cancel', lang)}</button>
          <p style={{ color: 'var(--muted)', fontSize: 13 }}>
            {bi('Allowances are amounts, not percentages of the basic. A percentage would quietly rewrite what someone was paid last year the moment their basic changed.', 'ভাতাগুলো নির্দিষ্ট পরিমাণ, মূল বেতনের শতকরা হার নয়। শতকরা হলে মূল বেতন বদলালেই গত বছর কেউ কত পেয়েছিলেন তা নীরবে বদলে যেত।', lang)}
          </p>
        </div>
      )}
    </div>
  );
}
