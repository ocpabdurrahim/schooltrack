import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth';
import { type SchoolSettings, getSettings } from '../data/admin';
import {
  type FeeStatement,
  type Payment,
  currentYear,
  feeReport,
  isPaymentUnpaid,
  money,
  receiptBilledTotal,
} from '../data/fees';
import { type StudentDetail, getStudent } from '../data/people';
import { effectivePrivilege, explainPrivilege } from '../data/privileges';
import { sessionPickYears } from '../data/session';
import { isFeeEligibleStudent, normalStudentStatus } from '../data/studentstatus';
import { bi, fmtMoney, fmtNum, schoolNameFor, studentDisplayName, tr, trClassName, trFeeHead, trPeriodLabel, useLang } from '../i18n';

/**
 * What a child owes and has paid — the fees report a parent opens.
 *
 * The arithmetic is the office's, from the same function the student page and
 * the dues screen use: a monthly fee counted only up to the month the school
 * has reached, a one-time fee once, and an exam fee never predicted. A parent
 * and the office reading different numbers would be worse than no report.
 *
 * Receipts are listed but not linked: the receipt page is for the people who
 * take money. Everything a receipt says is on this page instead.
 */
export default function StudentFees() {
  const lang = useLang();
  const trExplainPriv = (priv: string) => {
    if (lang === 'en') return explainPrivilege(priv);
    if (priv === 'Scholarship' || priv === 'Donor family') return 'বেতন সম্পূর্ণ মওকুফ';
    if (priv === 'Half fee') return 'বেতন ৫০% মওকুফ';
    return 'কোনো ছাড় নেই — পূর্ণ হার';
  };
  const trPriv = (priv: string) => (priv === 'General' ? bi('General', 'সাধারণ', lang) : tr(priv, lang));
  const { studentId = '' } = useParams();
  const { access } = useAuth();
  const mine = access.kind !== 'guardian' || access.studentIds.includes(studentId);

  const [student, setStudent] = useState<StudentDetail | null>(null);
  const [school, setSchool] = useState<SchoolSettings | null>(null);
  const [session, setSession] = useState(currentYear());
  const [statement, setStatement] = useState<FeeStatement | null>(null);
  const [receipts, setReceipts] = useState<Payment[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'forbidden' | 'refused'>('loading');

  useEffect(() => {
    if (!mine) { setState('forbidden'); return; }
    (async () => {
      const [s, settings] = await Promise.all([
        getStudent(studentId).catch(() => null),
        getSettings(),
      ]);
      if (!s) { setState('missing'); return; }
      setStudent(s);
      setSchool(settings);
      setState('ready');
    })();
  }, [studentId, mine]);

  useEffect(() => {
    if (state !== 'ready' || !student) return;
    (async () => {
      const report = await feeReport(student, session);
      if (report === null) { setState('refused'); return; }
      setStatement(report.statement);
      setReceipts(report.receipts.filter(
        (r) => (r.lines ?? []).some((l) => l.sessionYear === session),
      ));
    })();
  }, [student, session, state]);

  if (state === 'forbidden') {
    return (
      <div className="wrap">
        <div className="card">
          <h1>{bi('Not your student', 'আপনার শিক্ষার্থী নয়', lang)}</h1>
          <p className="panel-note">
            {bi('This account may only see the children listed against it. If that is wrong, the school has to add them.', 'এই অ্যাকাউন্ট দিয়ে শুধু এর সাথে যুক্ত সন্তানদের তথ্যই দেখা যাবে। তা ভুল হলে বিদ্যালয়কে তাদের যোগ করতে হবে।', lang)}
          </p>
        </div>
      </div>
    );
  }
  if (state === 'missing') return <div className="wrap"><div className="card">{bi('No such student.', 'এমন কোনো শিক্ষার্থী নেই।', lang)}</div></div>;
  if (state === 'refused') {
    return (
      <div className="wrap">
        <div className="card">
          <h1>{tr('Fees', lang)}</h1>
          <p className="panel-note">
            {bi('Your account may not read the fee records. The head teacher and the accounts user can; a teacher cannot.', 'আপনার অ্যাকাউন্ট দিয়ে ফির হিসাব দেখা যাবে না। প্রধান শিক্ষক ও হিসাবরক্ষক দেখতে পারেন; শিক্ষক পারেন না।', lang)}
          </p>
        </div>
      </div>
    );
  }
  if (state === 'loading' || !statement) {
    return <div className="wrap"><div className="card">{tr('Loading…', lang)}</div></div>;
  }

  const years = sessionPickYears(currentYear(), school?.sessionLabel);

  /** Only shown when this student actually has a waiver: a column of dashes on
   *  every regular student's statement is noise, not information. */
  const privilege = effectivePrivilege(student?.privilege, student?.gender, session, school);
  const waived = (statement?.waived ?? 0) > 0;

  return (
    <div className="wrap">
      <div className="card no-print">
        <h1>{bi('Fees report', 'ফি প্রতিবেদন', lang)}</h1>
        <h2>
          {studentDisplayName(student, lang)} · {trClassName(student?.className ?? '', lang)} - {student?.section} · {tr('Roll', lang)} {fmtNum(student?.rollNo, lang)}
        </h2>
        <label htmlFor="session">{tr('Session', lang)}</label>
        <select id="session" value={session} onChange={(e) => setSession(e.target.value)}>
          {years.map((y) => <option key={y} value={y}>{fmtNum(y, lang)}</option>)}
        </select>
        <button onClick={() => window.print()}>{tr('Print', lang)}</button>
        <Link to={`/students/${studentId}`} style={{ marginLeft: 14, fontSize: 14 }}>
          {bi('Back to the student', 'শিক্ষার্থীর পেজে ফিরে যান', lang)}
        </Link>
      </div>

      <div className="card print-sheet">
        <div style={{ textAlign: 'center', marginBottom: 14 }}>
          <strong style={{ fontSize: 17 }}>{school?.instituteName ? schoolNameFor(school.instituteName, school.instituteNameBn, lang) : 'SchoolTrack'}</strong>
          <div style={{ fontSize: 14, color: 'var(--muted)' }}>{bi(`FEES — SESSION ${session}`, `ফি — শিক্ষাবর্ষ ${fmtNum(session, lang)}`, lang)}</div>
          <div style={{ fontSize: 14, marginTop: 6 }}>
            {studentDisplayName(student, lang)} · {trClassName(student?.className ?? '', lang)} - {student?.section} · {tr('Roll', lang)} {fmtNum(student?.rollNo, lang)}
            {student?.admissionDate ? bi(` · Admitted ${student.admissionDate}`, ` · ভর্তির তারিখ ${fmtNum(student.admissionDate, lang)}`, lang) : ''}
          </div>
        </div>

        <div className="tiles" style={{ marginBottom: 16 }}>
          <div className="tile">
            <div className="tile-value">{fmtMoney(statement.charged, lang)}</div>
            <div className="tile-label">{bi('charged so far', 'এ পর্যন্ত ধার্য', lang)}</div>
          </div>
          <div className="tile">
            <div className="tile-value good">{fmtMoney(statement.paid, lang)}</div>
            <div className="tile-label">{bi('paid', 'পরিশোধিত', lang)}</div>
          </div>
          {statement.discount > 0 && (
            <div className="tile">
              <div className="tile-value">{fmtMoney(statement.discount, lang)}</div>
              <div className="tile-label">{bi('discount', 'ছাড়', lang)}</div>
            </div>
          )}
          <div className="tile">
            <div className={`tile-value ${statement.outstanding > 0 ? 'poor' : 'good'}`}>
              {fmtMoney(statement.outstanding, lang)}
            </div>
            <div className="tile-label">{bi('outstanding', 'বকেয়া', lang)}</div>
          </div>
        </div>

        {student && !isFeeEligibleStudent(student) && (
          <p style={{ color: 'var(--bad)', fontSize: 13, fontWeight: 600, margin: '0 0 8px' }}>
            {bi(`Status: ${normalStudentStatus(student)} — counted out of fee collection.`, `অবস্থা: ${tr(normalStudentStatus(student), lang)} — ফি আদায়ের হিসাবের বাইরে রাখা হয়েছে।`, lang)}
          </p>
        )}

        {student && !isFeeEligibleStudent(student) && (
          <p style={{ color: 'var(--bad)', fontSize: 13, fontWeight: 600, margin: '0 0 8px' }}>
            {bi(`Status: ${normalStudentStatus(student)} — counted out of fee collection (already paid fees remain below).`, `অবস্থা: ${tr(normalStudentStatus(student), lang)} — ফি আদায়ের হিসাবের বাইরে রাখা হয়েছে (ইতিমধ্যে পরিশোধিত ফি নিচে আছে)।`, lang)}
          </p>
        )}

        {waived && (
          <p style={{ color: 'var(--muted)', fontSize: 13, margin: '0 0 8px' }}>
            {trPriv(privilege)} — {trExplainPriv(privilege)}{bi('. The rate below is the one this student is charged; the school’s own card rate is higher by the figure in Waived.', '। নিচের হারই এই শিক্ষার্থীর জন্য ধার্য; বিদ্যালয়ের নির্ধারিত হার মওকুফের পরিমাণে বেশি।', lang)}
          </p>
        )}

        <table className="sheet">
          <thead>
            <tr>
              <th style={{ textAlign: 'left' }}>{bi('Fee', 'ফি খাত', lang)}</th>
              <th>{bi('Rate', 'হার', lang)}</th>
              {waived && <th>{bi('Waived', 'মওকুফ', lang)}</th>}
              <th>{bi('Charged', 'ধার্য', lang)}</th>
              <th>{bi('Paid', 'পরিশোধিত', lang)}</th>
              <th>{bi('Balance', 'অবশিষ্ট', lang)}</th>
            </tr>
          </thead>
          <tbody>
            {statement.lines.map((l) => (
              <tr key={l.feeHeadId}>
                <td style={{ textAlign: 'left' }}>
                  {trFeeHead(l.headName, lang)}
                  {l.frequency === 'MONTHLY' && l.periods > 0 && (
                    <span style={{ color: 'var(--muted)' }}>{bi(` · ${l.periods} month${l.periods === 1 ? '' : 's'}`, ` · ${fmtNum(l.periods, lang)} মাস`, lang)}</span>
                  )}
                  {l.frequency === 'EXAM' && (
                    <span style={{ color: 'var(--muted)' }}>
                      {l.periods > 0
                        ? bi(` × ${l.periods} ${l.periods === 1 ? 'exam' : 'exams'}`, ` × ${fmtNum(l.periods, lang)} পরীক্ষা`, lang)
                        : bi(' · per exam', ' · প্রতি পরীক্ষায়', lang)}
                    </span>
                  )}
                  {l.frequency === 'PER_ABSENCE' && (
                    <span style={{ color: 'var(--muted)' }}>
                      {l.periods > 0
                        ? bi(` × ${l.periods} absent ${l.periods === 1 ? 'day' : 'days'}`, ` × ${fmtNum(l.periods, lang)} দিন অনুপস্থিতি`, lang)
                        : bi(' · per absence day', ' · প্রতি অনুপস্থিতির দিন', lang)}
                    </span>
                  )}
                </td>
                <td>{l.rate === null ? '—' : fmtMoney(l.rate, lang)}</td>
                {waived && (
                  <td style={{ color: l.waived > 0 ? 'var(--good)' : 'var(--muted)' }}>
                    {l.waived > 0 ? fmtMoney(l.waived, lang) : '—'}
                  </td>
                )}
                <td>{fmtMoney(l.charged, lang)}</td>
                <td>
                  {fmtMoney(l.paid, lang)}
                  {l.discount > 0 && (
                    <span style={{ color: 'var(--muted)' }}>{bi(` + ${fmtMoney(l.discount, lang)} disc.`, ` + ${fmtMoney(l.discount, lang)} ছাড়`, lang)}</span>
                  )}
                </td>
                <td className={l.balance > 0 ? 'poor' : undefined}>{fmtMoney(l.balance, lang)}</td>
              </tr>
            ))}
            {statement.lines.length === 0 && (
              <tr>
                <td colSpan={waived ? 6 : 5} style={{ color: 'var(--muted)' }}>
                  {bi('Nothing charged for this session yet.', 'এই শিক্ষাবর্ষে এখনো কিছু ধার্য করা হয়নি।', lang)}
                </td>
              </tr>
            )}
          </tbody>
        </table>

        <h2 style={{ marginTop: 22 }}>{tr('Receipts', lang)}</h2>
        {receipts.length === 0 && (
          <p className="panel-note">{bi('No fees have been paid for this session yet.', 'এই শিক্ষাবর্ষে এখনো কোনো ফি পরিশোধ করা হয়নি।', lang)}</p>
        )}
        {receipts.map((r) => {
          const unpaid = isPaymentUnpaid(r);
          return (
            <div key={r.receiptNo} style={{ marginBottom: 12 }}>
              <div className="row">
                <span style={{ color: 'var(--ink)' }}>
                  <strong>{fmtNum(r.receiptNo, lang)}</strong>
                  {unpaid && (
                    <span className="collect-badge bad" style={{ marginLeft: 8 }}>{tr('UNPAID', lang)}</span>
                  )}
                  <span style={{ color: 'var(--muted)' }}> · {fmtNum(r.paymentDate, lang)} · {tr(r.method, lang)}</span>
                </span>
                <span className="amount" style={{ color: unpaid ? 'var(--bad)' : undefined }}>
                  {unpaid ? bi(`${money(receiptBilledTotal(r))} due`, `${fmtMoney(receiptBilledTotal(r), lang)} বকেয়া`, lang) : fmtMoney(r.totalAmount, lang)}
                </span>
              </div>
              {(r.lines ?? []).filter((l) => l.sessionYear === session).map((l, i) => {
                const disc = unpaid ? (Number(l.pendingDiscount) || 0) : (Number(l.discountAmount) || 0);
                const amt = unpaid
                  ? (l.billedAmount !== undefined ? Number(l.billedAmount) || 0 : Number(l.amountPaid) || 0)
                  : Number(l.amountPaid) || 0;
                return (
                  <div className="row" key={`${r.receiptNo}-${i}`} style={{ paddingLeft: 14 }}>
                    <span>
                      {trFeeHead(l.headName, lang)} <span style={{ color: 'var(--muted)' }}>· {trPeriodLabel(l.periodLabel, lang)}</span>
                    </span>
                    <span>
                      {fmtMoney(amt, lang)}
                      {disc > 0 && (
                        <span style={{ color: 'var(--muted)' }}>{bi(` (discount ${fmtMoney(disc, lang)})`, ` (ছাড় ${fmtMoney(disc, lang)})`, lang)}</span>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          );
        })}

        <p className="panel-note" style={{ marginTop: 18, lineHeight: 1.55 }}>
          {bi('Monthly fees are counted up to this month only, so nothing is shown as owing for months that have not happened. An exam fee is charged once per exam set up for the session. A balance is worked out fee by fee: paying one fee in advance does not settle another. If any of this disagrees with the school’s own ledger, the office’s figure is the one to go by.', 'মাসিক ফি শুধু এই মাস পর্যন্ত ধরা হয়েছে, তাই যে মাস এখনো আসেনি তার জন্য বকেয়া দেখানো হয়নি। পরীক্ষার ফি শিক্ষাবর্ষে নির্ধারিত প্রতিটি পরীক্ষার জন্য একবার ধার্য হয়। অবশিষ্ট হিসাব খাত অনুযায়ী আলাদাভাবে করা হয়: একটি ফি অগ্রিম পরিশোধ করলে অন্যটি মিটে যায় না। এর কোনোটি বিদ্যালয়ের খাতার সাথে না মিললে অফিসের হিসাবই চূড়ান্ত।', lang)}
        </p>
      </div>
    </div>
  );
}
